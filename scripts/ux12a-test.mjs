/**
 * Uji end-to-end Phase 12A: ubah jadwal per sesi, pindah/tukar hari, peringatan, catatan coach,
 * mode minggu sibuk/sakit/liburan, sesi terlewat, dan pintasan ke jadwal — Pixel 7. Data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux12a-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { closeDay, openDay } from './lib/plan.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux12a'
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

/** lari sintetis: [id, date, type, km, pace, hr] */
const seedRuns = (page, runs) => idb(page, `
  const tx = db.transaction(['activities', 'activityStreams'], 'readwrite')
  for (const [id, date, type, km, pace, h] of arg) {
    const t = [0], d = [0], hr = [h], moving = [true]
    const n = Math.round(km * pace)
    for (let k = 0; k < n; k++) { t.push(t.at(-1) + 1); d.push(d.at(-1) + 1000 / pace); hr.push(h); moving.push(true) }
    const startTime = Date.parse(date + 'T06:00:00+07:00')
    tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: id, name: 'Lari ' + date, sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: t.at(-1), elapsedSec: t.at(-1) + 15, elevationGainM: 0, avgHr: h, maxHr: h + 10, importedAt: 1, runType: type ? { type, confirmedAt: 1 } : undefined })
    tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: id + '.gpx', startTime, t, d, moving, ele: null, hr, cad: null, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
  }
  tx.oncomplete = () => res()`, runs)



// A: buat program (Senin 21 Des 2026) lewat wizard, tujuan lomba 10K
const p1 = await open('2026-12-21T07:00:00+07:00')
await p1.goto(`${BASE}/#training/plan`)
await p1.locator('[data-plan-start]').click()
await p1.getByLabel('Tanggal lomba 1').fill('2027-04-04')
await p1.locator('[data-plan-step-tab="4"]').click()
await p1.locator('[data-plan-preview]').waitFor()
await p1.getByRole('button', { name: 'Simpan program' }).click()
await p1.locator('[data-plan-view]').waitFor()
await p1.close()

// B: Jumat 25 Des — sesi Selasa/Kamis belum tercatat
const page = await open('2026-12-25T07:00:00+07:00')
const shot = (n) => page.screenshot({ path: `${outDir}/${n}.png`, fullPage: true })
const wos = () => table(page, 'planWorkouts')

// pintasan
// Paket R: baris rencana di header diganti kartu Hari ini (paling atas) yang menautkan ke jadwal
await page.locator('[data-home-top="today"] [data-today-schedule]').waitFor()
check('kartu Hari ini paling atas, tanpa baris rencana di header', (await page.locator('[data-home-next]').count()) === 0 && (await page.locator('[data-home-top="today"] [data-today-schedule]').getAttribute('href'))?.endsWith('#training/plan'))
check('kartu Hari ini: "Lihat jadwal"', (await page.locator('[data-today-schedule]').innerText()).trim() === 'Lihat jadwal')
await page.locator('[data-quick-actions]').click()
const quick = page.getByRole('button', { name: /Jadwal latihan/ })
check('tombol + : aksi "Jadwal latihan"', (await quick.count()) === 1)
await quick.click()
await page.locator('[data-plan-view]').waitFor()
check('aksi cepat membuka jadwal', page.url().endsWith('#training/plan'))

// sesi terlewat → pindah
await openDay(page, '[data-status="missed"]')
const missed = page.locator('[data-day-sheet] [data-missed-move]').first()
check('sesi terlewat: tombol "Pindah ke <hari>"', (await missed.count()) === 1, await missed.innerText().catch(() => ''))
const before = await wos()
await missed.click()
await page.locator('[data-edited]').first().waitFor()
const moved = (await wos()).find((w) => w.edit?.reason === 'moved')
check('pindah tersimpan + rencana awal dicatat', !!moved && moved.date >= '2026-12-25' && moved.edit.original.date < '2026-12-25' && before.find((b) => b.id === moved.id).date === moved.edit.original.date)
check('badge "diubah" + baris rencana awal', /Rencana awal/.test(await page.locator('[data-edit-original]').first().innerText()))

// catatan coach per sesi
const note = page.locator('[data-coach-session]').first()
await note.locator('summary').click()
check('catatan coach: tujuan + pemanasan/inti/pendinginan', /Pemanasan[\s\S]*Inti[\s\S]*Pendinginan/.test(await note.innerText()))

await closeDay(page)

// mode minggu sibuk → batalkan
await page.locator('[data-week-mode-set="busy"]').click()
await page.locator('[data-week-mode="busy"]').waitFor()
const busy = (await wos()).filter((w) => w.edit?.reason === 'busy')
check('mode sibuk: sesi sisa minggu ini diubah', busy.length >= 1 && busy.every((w) => w.date >= '2026-12-25'), `${busy.length} sesi`)
await shot('01-sibuk')
await page.locator('[data-week-mode-undo]').click()
await page.locator('[data-week-mode="none"]').waitFor()
check('batalkan mode: kembali ke rencana', (await wos()).every((w) => w.edit?.reason !== 'busy'))
check('batalkan mode: sesi yang dipindah sebelumnya tetap dipindah', (await wos()).find((w) => w.id === moved.id)?.edit?.reason === 'moved' && (await wos()).find((w) => w.id === moved.id).date === moved.date)
await page.locator('[data-week-mode-set="sick"]').click()
await page.locator('[data-week-mode="sick"]').waitFor()
check('mode sakit: sisa minggu istirahat (tidak dihitung terlewat)', (await wos()).filter((w) => w.edit?.reason === 'sick').every((w) => w.edit.rest && w.distanceKm === null))
await page.locator('[data-week-mode-undo]').click()
await page.locator('[data-week-mode="none"]').waitFor()
check('batalkan mode sakit: pindahan tetap', (await wos()).find((w) => w.id === moved.id)?.edit?.reason === 'moved')

// minggu dengan Tempo/Interval: ubah sesi berat → easy, tawaran coach
let found = false
for (let k = 0; k < 8 && !found; k++) {
  await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  found = (await page.locator('[data-days] [data-compact-row][data-workout="quality"][data-status="planned"]').count()) > 0
}
check('ada minggu dengan sesi berat', found)
const q = await openDay(page, '[data-workout="quality"][data-status="planned"]')
const qTitle = (await q.locator('p.font-medium').innerText()).split(' · ')[0]
await q.locator('[data-edit-open]').click()
await page.locator('[data-edit-sheet]').waitFor()
check('sheet: jenis sesi terpilih sesuai rencana', ['tempo', 'interval'].includes(await page.locator('[data-edit-kind][aria-checked="true"]').getAttribute('data-edit-kind')))
await page.locator('[data-edit-kind="easy"]').click()
check('pace target otomatis berganti ke easy', /Target otomatis:/.test(await page.locator('[data-edit-pace]').innerText()) && /ngobrol/.test(await page.locator('[data-edit-pace]').innerText()))
const offer = await page.locator('[data-edit-offer]').count()
check('coach menawarkan pindah sesi berat (tidak memaksa)', offer === 1 ? /Pindah/.test(await page.locator('[data-edit-offer-move]').innerText()) : true, offer ? await page.locator('[data-edit-offer-move]').innerText() : 'tidak ada hari cocok')
await page.getByLabel('Jarak sesi').fill('25')
check('peringatan volume > 10%', (await page.locator('[data-edit-warning="volume"]').count()) === 1)
await page.getByLabel('Jarak sesi').fill('5')
await shot('02-ubah')
await page.locator('[data-edit-save]').click()
await page.locator('[data-edit-sheet]').waitFor({ state: 'detached' })
const eased = (await wos()).find((w) => w.edit?.reason === 'manual' && w.edit.original.kind === 'quality')
check('tersimpan: jadi easy 5 km, rencana awal (sesi berat) tersimpan', eased?.kind === 'easy' && eased.distanceKm === 5 && eased.edit.original.title === qTitle, eased && `${eased.edit.original.title} → ${eased.title}`)
// kembalikan
await (await openDay(page, `[data-compact-row="${eased.id}"]`)).locator('[data-edit-open]').click()
await page.locator('[data-edit-restore]').click()
await page.locator('[data-edit-sheet]').waitFor({ state: 'detached' })
const back = (await wos()).find((w) => w.id === eased.id)
check('Kembalikan ke rencana awal', back.kind === 'quality' && back.title === qTitle && !back.edit)

// tukar hari: easy → hari yang sudah ada lari
const easyCard = await openDay(page, '[data-workout="easy"][data-status="planned"]')
await easyCard.locator('[data-edit-open]').click()
const busyDay = page.locator('[data-edit-day]').filter({ hasText: 'ada' }).first()
await busyDay.click()
check('pilih hari yang sudah ada lari → keterangan tukar', (await page.locator('[data-edit-swap]').count()) === 1, await page.locator('[data-edit-swap]').innerText().catch(() => ''))
const w0 = await wos()
await page.locator('[data-edit-save]').click()
await page.locator('[data-edit-sheet]').waitFor({ state: 'detached' })
const swapped = (await wos()).filter((w) => w.edit && w.edit.original.date !== w.date && w.edit.reason === 'manual')
check('tukar: dua sesi bertukar tanggal', swapped.length === 2 && swapped[0].date === swapped[1].edit.original.date && swapped[1].date === swapped[0].edit.original.date && w0.length === (await wos()).length)
await shot('03-tukar')

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
