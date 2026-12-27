/**
 * Uji end-to-end "Cek lari baru" (popup setelah upload GPX: jenis lari, RPE, sepatu, kondisi) — Pixel 7.
 * Data sintetis: fixture GPX repo yang tanggalnya digeser (ditulis ke folder output). Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/cekLari-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/cek-lari')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
/** salin fixture dengan semua waktu digeser n hari */
const shifted = (name, days) => {
  const src = readFileSync(resolve(`tests/fixtures/gpx/${name}.gpx`), 'utf8')
  const out = src.replace(/<time>([^<]+)<\/time>/g, (_, t) => `<time>${new Date(Date.parse(t) + days * 86_400_000).toISOString().replace('.000', '')}</time>`)
  const p = `${outDir}/${name}+${days}.gpx`
  writeFileSync(p, out)
  return p
}
const browser = await chromium.launch()
const errors = []
const open = async () => {
  const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  const raw = (fn, arg) =>
    page.evaluate(
      ([src, a]) =>
        new Promise((res) => {
          const r = indexedDB.open('running-analysis-studio')
          r.onsuccess = () => {
            const db = r.result
            Promise.resolve(new Function('db', 'arg', `return (${src})(db, arg)`)(db, a)).then((v) => {
              db.close()
              res(v)
            })
          }
        }),
      [fn.toString(), arg],
    )
  const all = (store) => raw((db, s) => new Promise((r) => (db.transaction(s).objectStore(s).getAll().onsuccess = (e) => r(e.target.result))), store)
  return { context, page, raw, all }
}
const shoes = (db) => {
  const tx = db.transaction('shoes', 'readwrite')
  const st = tx.objectStore('shoes')
  st.put({ id: 'shoeA', name: 'Sepatu harian A', startDate: '2026-01-01', startKm: 300, limitKm: 700, isDefault: true, retired: false, createdAt: 1 })
  st.put({ id: 'shoeB', name: 'Sepatu tempo B', startDate: '2026-06-01', startKm: 80, limitKm: 600, isDefault: false, retired: false, createdAt: 2 })
  return new Promise((r) => (tx.oncomplete = r))
}

// ---------- A) dua GPX baru → popup berurutan
const A = await open()
let page = A.page
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').waitFor({ state: 'attached' })
await A.raw(shoes)
await page.reload() // Dexie tidak melihat tulisan IndexedDB mentah sebelum dimuat ulang
await page.getByTestId('activity-input').waitFor({ state: 'attached' })
await page.getByTestId('activity-input').setInputFiles([shifted('zepp-easy-run', 6), shifted('zepp-long-run', 4)])
const sheet = page.locator('[data-run-check]')
await sheet.waitFor()
check('upload 2 GPX baru → popup "Cek lari baru" lari 1 dari 2', (await sheet.locator('[data-run-check-step]').getAttribute('data-run-check-step')) === '1/2')
const sum = await sheet.locator('[data-run-check-summary]').innerText()
check('ringkasan lari: jarak, waktu, pace, HR', /km/.test(sum) && /\/km/.test(sum) && /\d{3}/.test(sum), sum.replace(/\n/g, ' '))
const guess = await sheet.locator('[data-run-check-guess]').getAttribute('data-run-check-guess')
check('jenis lari terisi tebakan otomatis', !!guess && (await sheet.locator(`[data-check-type="${guess}"]`).getAttribute('aria-checked')) === 'true', guess)
check('sepatu default sudah terpilih (+ total km)', (await sheet.locator('[data-shoe-choice="shoeA"]').getAttribute('aria-checked')) === 'true' && /default/.test(await sheet.locator('[data-shoe-choice="shoeA"]').innerText()))
await sheet.locator('[data-check-rpe="4"]').click()
check('RPE: keterangan muncul', /4 · Ringan/.test(await sheet.locator('[data-check-rpe-hint]').innerText()))
await sheet.locator('[data-check-feel="fresh"]').click()
await page.screenshot({ path: `${outDir}/popup-1.png` })
const first = await sheet.getAttribute('data-run-check')
await sheet.locator('[data-check-save]').click()
await page.locator(`[data-run-check]:not([data-run-check="${first}"])`).waitFor()
check('simpan → lari 2 dari 2', (await sheet.locator('[data-run-check-step]').getAttribute('data-run-check-step')) === '2/2' && /^Simpan$/.test((await sheet.locator('[data-check-save]').innerText()).trim()))
await sheet.locator('[data-check-type="tempo"]').click()
await sheet.locator('[data-check-rpe="8"]').click()
await sheet.locator('[data-shoe-choice="shoeB"]').click()
await sheet.locator('[data-check-feel="pain"]').click()
await sheet.locator('[data-check-pain-area="calf"]').click()
check('"Ada nyeri" → pilihan area + catatan bukan diagnosis', /bukan diagnosis/.test(await sheet.locator('[data-check-pain]').innerText()))
await page.screenshot({ path: `${outDir}/popup-2.png` })
const second = await sheet.getAttribute('data-run-check')
await sheet.locator('[data-check-save]').click()
await sheet.waitFor({ state: 'detached' })
const acts = await A.all('activities')
const j = await A.all('performanceJournal')
const a1 = acts.find((a) => a.id === first), a2 = acts.find((a) => a.id === second)
check('lari 1: jenis lari dikonfirmasi, sepatu otomatis, dicek', a1.runType?.type === guess && !('shoeId' in a1) && typeof a1.checkedAt === 'number')
check('lari 2: tempo, sepatu B', a2.runType?.type === 'tempo' && a2.shoeId === 'shoeB')
const j1 = j.find((e) => e.activityId === first), j2 = j.find((e) => e.activityId === second)
check('RPE & kondisi masuk Jurnal', j1?.rpe === 4 && j1.bodyCondition === 'Segar' && j2?.rpe === 8 && j2.bodyCondition === 'Ada nyeri: Betis', JSON.stringify([j1?.rpe, j1?.bodyCondition, j2?.rpe, j2?.bodyCondition]))
await page.reload()
await page.waitForTimeout(800)
check('buka ulang → tidak ditanyakan lagi', (await sheet.count()) === 0)

// lewati → isi dari detail lari
await page.getByTestId('activity-input').setInputFiles([shifted('zepp-easy-run', 7)])
await sheet.waitFor()
check('upload 1 GPX → lari 1 dari 1', (await sheet.locator('[data-run-check-step]').getAttribute('data-run-check-step')) === '1/1')
const third = await sheet.getAttribute('data-run-check')
await sheet.locator('[data-check-skip]').click()
await sheet.waitFor({ state: 'detached' })
check('Lewati → ditandai, tanpa catatan Jurnal', typeof (await A.all('activities')).find((a) => a.id === third).checkedAt === 'number' && !(await A.all('performanceJournal')).some((e) => e.activityId === third))
await page.goto(`${BASE}/#runs/${third}`)
const feel = page.locator('[data-run-feel]')
await feel.waitFor()
check('detail lari: "Belum diisi — Isi sekarang"', (await feel.getAttribute('data-run-feel')) === 'empty' && /Isi sekarang/.test(await feel.innerText()))
await page.locator('[data-run-feel-edit]').click()
await sheet.waitFor()
check('dibuka manual: tanpa nomor urut & tanpa "Lewati"', (await sheet.locator('[data-run-check-step]').getAttribute('data-run-check-step')) === 'manual' && (await sheet.locator('[data-check-skip]').count()) === 0)
await sheet.locator('[data-check-rpe="5"]').click()
await sheet.locator('[data-check-notes]').fill('angin kencang')
await sheet.locator('[data-check-save]').click()
await page.locator('[data-run-feel="filled"]').waitFor()
check('setelah disimpan: kartu terisi (RPE 5 + catatan)', /RPE 5/.test(await feel.innerText()) && /angin kencang/.test(await feel.innerText()))
await page.screenshot({ path: `${outDir}/detail.png` })
await page.locator('[data-run-feel-edit]').click()
await sheet.waitFor()
check('Ubah → jawaban lama terisi', (await sheet.locator('[data-check-rpe="5"]').getAttribute('aria-checked')) === 'true' && (await sheet.locator('[data-check-notes]').inputValue()) === 'angin kencang')
await page.getByRole('button', { name: 'Tutup detail' }).click()

// GPX lama → tidak ditanyakan
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/gpx/zepp-fartlek.gpx')])
await page.locator('[data-import-report]').waitFor()
await page.waitForTimeout(800)
check('GPX lama (> 3 hari) → tidak ada popup', (await sheet.count()) === 0)
await A.context.close()

// ---------- B) lari di tanggal lomba → popup lomba (dengan sepatu) dulu, bukan Cek lari baru
const B = await open()
page = B.page
await page.goto(`${BASE}/#runs`)
await page.getByTestId('activity-input').waitFor({ state: 'attached' })
await B.raw(shoes)
await B.raw((db) => {
  const tx = db.transaction('settings', 'readwrite')
  tx.objectStore('settings').put({ id: 'raceCalendar', key: 'raceCalendar', value: [{ id: 'c5', name: 'Lomba 5K Uji', date: '2026-12-17', distanceKm: 5, registered: true, targetSec: 1800, createdAt: 1 }] })
  return new Promise((r) => (tx.oncomplete = r))
})
await page.reload()
await page.getByTestId('activity-input').waitFor({ state: 'attached' })
await page.getByTestId('activity-input').setInputFiles([shifted('zepp-fartlek', 5)])
const race = page.locator('[data-race-review-sheet="c5"]')
await race.waitFor()
check('tanggal lomba → popup lomba, bukan Cek lari baru', (await page.locator('[data-run-check]').count()) === 0)
// daftar sepatu dimuat terpisah setelah popup muncul: tunggu dulu sebelum menghitung (dulu kadang terhitung 0)
await race.locator('[data-shoe-choices]').waitFor({ timeout: 5000 }).catch(() => {})
check('popup lomba punya pilihan sepatu', (await race.locator('[data-shoe-choices]').count()) === 1)
await race.locator('[data-shoe-choice="shoeB"]').click()
await race.locator('[data-answer="rpe:9"]').click()
await page.screenshot({ path: `${outDir}/lomba.png` })
await race.locator('[data-review-save]').click()
await race.waitFor({ state: 'detached' })
await page.waitForTimeout(800)
const ra = (await B.all('activities'))[0]
check('lomba: sepatu B tersimpan, lari ditandai dicek → tidak ada popup Cek lari baru', ra.shoeId === 'shoeB' && typeof ra.checkedAt === 'number' && (await page.locator('[data-run-check]').count()) === 0)
await B.context.close()

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
