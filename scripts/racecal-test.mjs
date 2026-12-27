/**
 * Uji end-to-end Jadwal lomba: daftar lomba terpisah dari program, isian, pengingat di Beranda,
 * hapus, aksi cepat, cadangan — Pixel 7. Data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/racecal-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/racecal'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const errors = []
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap

async function open(clock, viewport) {
  const page = await context.newPage()
  if (viewport) await page.setViewportSize(viewport)
  await page.clock.setFixedTime(new Date(clock))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  await page.goto(`${BASE}/`)
  await page.locator('[data-home-readiness]').waitFor()
  return page
}

const idb = (page, fn, arg) => page.evaluate(
  ([src, arg]) => new Promise((res) => {
    const r = indexedDB.open('running-analysis-studio')
    r.onsuccess = () => {
      const db = r.result
      const f = new Function('db', 'arg', 'res', src)
      f(db, arg, (v) => { db.close(); res(v) })
    }
  }),
  [fn, arg],
)
const table = (page, name) => idb(page, `const q = db.transaction(arg).objectStore(arg).getAll(); q.onsuccess = () => res(q.result)`, name)
const shot = (page, n) => page.screenshot({ path: `${outDir}/${n}.png`, fullPage: true })

const page = await open('2026-12-21T07:00:00+07:00')
check('Beranda tanpa lomba: kartu lomba tidak tampil', (await page.locator('[data-home-race]').count()) === 0)

// aksi cepat → Jadwal lomba
await page.locator('[data-quick-actions]').click()
await page.getByRole('button', { name: /Jadwal lomba/ }).click()
await page.locator('[data-race-calendar]').waitFor()
check('aksi cepat "Jadwal lomba" membuka daftar', page.url().endsWith('#training/plan/races') && (await page.locator('[data-race-empty]').count()) === 1)

// tambah lomba: validasi dulu
await page.locator('[data-race-add]').click()
const sheet = page.locator('[data-race-sheet]')
await sheet.waitFor()
await sheet.locator('[data-race-save]').click()
check('isian kosong → pesan wajib nama & tanggal', /Nama lomba wajib/.test(await sheet.locator('[data-race-errors]').innerText()) && /Tanggal lomba wajib/.test(await sheet.locator('[data-race-errors]').innerText()))
await sheet.locator('[data-race-name]').fill('Lari Pagi 10K')
await sheet.locator('[data-race-date]').fill('2026-12-26')
await sheet.locator('[data-race-time]').fill('05:30')
await sheet.locator('[data-race-location]').fill('Taman Kota')
await sheet.getByRole('button', { name: '10K' }).click()
await shot(page, '01-isian')
await sheet.locator('[data-race-save]').click()
await sheet.waitFor({ state: 'detached' })

// lomba kedua (half, belum daftar)
await page.locator('[data-race-add]').click()
await sheet.locator('[data-race-name]').fill('Half Kota')
await sheet.locator('[data-race-date]').fill('2027-02-14')
await sheet.getByRole('button', { name: 'Half' }).click()
await sheet.locator('[data-race-target]').fill('2:05:00')
await sheet.locator('[data-race-save]').click()
await sheet.waitFor({ state: 'detached' })

const rows = page.locator('[data-race-upcoming] [data-race-row]')
check('daftar: 2 lomba urut tanggal', (await rows.count()) === 2 && /Lari Pagi 10K/.test(await rows.nth(0).innerText()) && /Half Kota/.test(await rows.nth(1).innerText()))
const r1 = await rows.nth(0).innerText()
check('baris: hari lagi, start, lokasi, status daftar, pengingat minggu lomba', /^5\s/.test(r1) && /start 05:30/.test(r1) && /Taman Kota/.test(r1) && /Belum daftar/.test(r1) && /Minggu lomba/.test(r1), r1.replace(/\n/g, ' | '))
check('baris half: target 2:05:00, badge belum daftar tanpa pengingat dobel', /target 2:05:00/.test(await rows.nth(1).innerText()) && (await rows.nth(1).locator('[data-race-reminder]').count()) === 0 && /Belum daftar/.test(await rows.nth(1).innerText()))
const saved = await idb(page, `const q = db.transaction('settings').objectStore('settings').get('raceCalendar'); q.onsuccess = () => res(q.result?.value ?? null)`)
check('tersimpan di settings raceCalendar', Array.isArray(saved) && saved.length === 2 && saved[0].startTime === '05:30' && saved[1].targetSec === 7500)
await shot(page, '02-daftar')

// ubah: tandai sudah daftar
await rows.nth(0).locator('[data-race-edit]').click()
await sheet.waitFor()
await sheet.locator('[data-race-reg="true"]').click()
await sheet.locator('[data-race-save]').click()
await sheet.waitFor({ state: 'detached' })
check('ubah: "Sudah daftar"', (await rows.nth(0).locator('[data-race-registered]').getAttribute('data-race-registered')) === 'true')

// Beranda: kartu lomba berikutnya dari jadwal lomba
await page.goto(`${BASE}/`)
const chip = page.locator('[data-home-race]')
await chip.waitFor()
const ct = await chip.innerText()
check('Beranda: lomba berikutnya dari jadwal lomba (5 hari lagi · start 05:30)', (await chip.getAttribute('data-race-source')) === 'calendar' && /Lari Pagi 10K · 10 km/.test(ct) && /5 hari lagi/.test(ct) && /start 05:30/.test(ct), ct.replace(/\n/g, ' | '))
check('Beranda: pengingat minggu lomba', /Minggu lomba/.test(await chip.locator('[data-home-race-reminder]').innerText()))
check('Beranda (13C): lomba Jadwal lomba ≤ 14 hari → tautan ke halaman lomba', (await chip.locator('[data-home-race-plan]').count()) === 1 && /^#training\/plan\/race\//.test(await chip.getAttribute('href')), await chip.getAttribute('href'))
await chip.locator('xpath=ancestor-or-self::*[1]').screenshot({ path: `${outDir}/03-beranda.png` })

// H-1
await page.clock.setFixedTime(new Date('2026-12-25T07:00:00+07:00'))
await page.reload()
await chip.waitFor()
check('H-1: "Besok — siapkan perlengkapan"', /1 hari lagi/.test(await chip.innerText()) && /Besok/.test(await chip.innerText()))

// tap → halaman lomba (13C: lomba Jadwal lomba ≤ 14 hari); kembali → Jadwal lomba; pintasan di tab Jadwal
await chip.click()
await page.locator('[data-race-plan][data-race-source="calendar"]').waitFor()
check('tap kartu → halaman lomba (13C), tombol kembali ke Jadwal lomba', /#training\/plan\/race\//.test(page.url()) && (await page.locator('[data-race-back]').getAttribute('href')) === '#training/plan/races', page.url())
await page.goto(`${BASE}/#training/plan`)
const sc = page.locator('[data-race-calendar-shortcut]')
await sc.waitFor()
check('pintasan (chip 14T) di Latihan › Jadwal: jumlah & terdekat', /2 lomba · H-1 Lari Pagi 10K/.test(await sc.innerText()) && /2 lomba · terdekat Lari Pagi 10K 1 hari lagi/.test(await sc.getAttribute('title')), await sc.innerText())

// setelah lewat → masuk "Sudah lewat", Beranda pindah ke half
await page.clock.setFixedTime(new Date('2026-12-28T07:00:00+07:00'))
await page.goto(`${BASE}/#training/plan/races`)
await page.reload()
await page.locator('[data-race-past] [data-race-row]').first().waitFor()
check('lomba lewat masuk "Sudah lewat"', (await page.locator('[data-race-past] [data-race-row]').count()) === 1 && (await page.locator('[data-race-upcoming] [data-race-row]').count()) === 1)
await page.goto(`${BASE}/`)
await chip.waitFor()
check('Beranda pindah ke lomba berikutnya (Half Kota)', /Half Kota/.test(await chip.innerText()))

// hapus (konfirmasi)
await page.goto(`${BASE}/#training/plan/races`)
await page.locator('[data-race-upcoming] [data-race-edit]').click()
await sheet.locator('[data-race-delete]').click()
await sheet.locator('[data-race-delete-confirm]').click()
await sheet.waitFor({ state: 'detached' })
check('hapus dengan konfirmasi', (await page.locator('[data-race-upcoming] [data-race-row]').count()) === 0 && (await page.locator('[data-race-past] [data-race-row]').count()) === 1)

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
