/**
 * Uji end-to-end 15M — riwayat angka dari jam (VO2max & ambang laktat): angka lama jadi catatan pertama, simpan angka
 * baru = catatan bertanggal, perubahan & grafik, tab LT, tambah/hapus catatan lama, baris Rapor, ikut Export JSON.
 * Pixel 7, data sintetis. Tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/watch15m-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/watch15m'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', acceptDownloads: true })
await context.addInitScript(() => localStorage.setItem('rt40-progress-open', JSON.stringify(['physio'])))
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-27T09:00:00+07:00'))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.waitForTimeout(1500)
// angka lama (sebelum riwayat ada): VO2max 40, LT 160 · 5:40 tanggal 2026-11-10
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['settings', 'activities'], 'readwrite')
    ;['2026-12-05', '2026-12-12', '2026-12-19'].forEach((date, i) => tx.objectStore('activities').put({ id: `w-run-${i}`, source: 'gpx', dedupeKey: `w:${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 8, movingSec: 2880, elapsedSec: 2900, elevationGainM: 0, avgHr: 150, maxHr: 170, importedAt: 1 }))
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: 40, zeppLt: { hr: 160, paceSec: 340, date: '2026-11-10' }, ltSource: 'zepp', zonesManual: null } })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.goto(`${BASE}/#runs/progress/physio`)
await page.reload()
const card = page.locator('[data-watch-card]')
await card.waitFor({ timeout: 20000 })
await card.locator('[data-watch-meta]').waitFor({ timeout: 10000 })
check('angka lama jadi catatan pertama (tanggal LT)', /1 catatan sejak Nov 2026/.test(await card.locator('[data-watch-meta]').innerText()), await card.locator('[data-watch-meta]').innerText())
check('tile VO2max 40 tanpa perubahan', /40/.test(await card.locator('[data-watch-tile="vo2"]').innerText()) && (await card.locator('[data-watch-delta]').count()) === 0)

// perbarui lewat sheet: VO2max 41, LT 162 · 5:30
await card.locator('[data-watch-edit]').click()
const form = page.locator('[data-physio-form]')
await form.waitFor()
await form.locator('[data-physio-input="zeppVo2"]').fill('41')
await form.locator('[data-physio-input="zeppLtHr"]').fill('162')
await form.locator('[data-physio-input="zeppLtPace"]').fill('5:30')
await form.locator('[data-physio-save]').click()
await form.waitFor({ state: 'detached' })
await page.waitForFunction(() => /2 catatan/.test(document.querySelector('[data-watch-meta]')?.textContent ?? ''), null, { timeout: 10000 })
const d = async (k) => (await card.locator(`[data-watch-delta="${k}"]`).innerText().catch(() => '')).trim()
check('simpan angka baru = catatan ke-2', true)
check('perubahan VO2max ▲ 1 sejak 10 Nov', /▲ 1 sejak 10 Nov/.test(await d('vo2')), await d('vo2'))
check('perubahan LT HR ▲ 2 bpm', /▲ 2 bpm/.test(await d('ltHr')), await d('ltHr'))
check('perubahan LT pace 10 dtk lebih cepat', /10 dtk lebih cepat/.test(await d('ltPace')), await d('ltPace'))
check('grafik VO2max + VDOT tampil', (await card.locator('[data-watch-chart="vo2"] svg').count()) === 1)
await card.screenshot({ path: `${outDir}/kartu-vo2.png` })

// simpan ulang hari yang sama → diganti, tidak bertambah
await card.locator('[data-watch-edit]').click()
await form.waitFor()
await form.locator('[data-physio-input="zeppVo2"]').fill('42')
await form.locator('[data-physio-save]').click()
await form.waitFor({ state: 'detached' })
await page.waitForFunction(() => /42/.test(document.querySelector('[data-watch-tile="vo2"]')?.textContent ?? ''), null, { timeout: 10000 })
check('simpan ulang di hari yang sama tidak menambah catatan', /2 catatan/.test(await card.locator('[data-watch-meta]').innerText()))

await card.locator('[data-watch-tab="lt"]').click()
check('tab LT: grafik HR & pace', (await card.locator('[data-watch-chart="lt"] svg').count()) === 2)
await card.screenshot({ path: `${outDir}/kartu-lt.png` })

// riwayat: tambah catatan lama, hapus
await card.locator('[data-watch-history]').click()
const list = page.locator('[data-watch-list]')
await list.waitFor()
await list.locator('[data-watch-add]').click()
await list.locator('[data-watch-input="date"]').fill('2026-12-30')
await list.locator('[data-watch-input="vo2"]').fill('39')
await list.locator('[data-watch-save]').click()
check('tanggal masa depan ditolak', await list.getByText(/tidak boleh di masa depan/).isVisible())
await list.locator('[data-watch-input="date"]').fill('2026-08-05')
await list.locator('[data-watch-save]').click()
await list.locator('[data-watch-entry="2026-08-05"]').waitFor({ timeout: 5000 })
check('catatan lama ditambah + label "diisi belakangan"', /diisi belakangan/.test(await list.locator('[data-watch-entry="2026-08-05"]').innerText()))
check('urutan terbaru dulu', (await list.locator('[data-watch-entry]').first().getAttribute('data-watch-entry')) === '2026-12-27')
await page.screenshot({ path: `${outDir}/riwayat.png` })
await list.locator('[data-watch-del="2026-08-05"]').click()
await list.locator('[data-watch-entry="2026-08-05"]').waitFor({ state: 'detached', timeout: 5000 })
check('catatan bisa dihapus', (await list.locator('[data-watch-entry]').count()) === 2)
await page.keyboard.press('Escape')

// Rapor Desember
await page.goto(`${BASE}/#runs/progress/rapor`)
const row = page.locator('[data-rapor-row="watch"]')
await row.waitFor({ timeout: 15000 }).catch(() => {})
const rt = (await row.innerText().catch(() => '')).replace(/\s+/g, ' ')
check('Rapor: VO2max 40 → 42 · LT 160 → 162 bpm · 5:40 → 5:30 /km', /VO2max 40 → 42/.test(rt) && /LT 160 → 162 bpm/.test(rt) && /5:40 → 5:30 \/km/.test(rt), rt)

// ikut Export JSON
const physio = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const g = r.result.transaction('settings').objectStore('settings').get('physio')
    g.onsuccess = () => res(g.result.value)
  }
}))
check('tersimpan di setelan fisiologis (ikut backup)', Array.isArray(physio.watchLog) && physio.watchLog.length === 2 && physio.zeppVo2 === 42, JSON.stringify(physio.watchLog?.map((e) => e.date)))
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const json = JSON.parse(readFileSync(await (await dl).path(), 'utf8'))
check('Export JSON memuat riwayat jam', json.data.physio?.watchLog?.length === 2, JSON.stringify(json.data.physio?.watchLog?.map((e) => e.vo2)))

check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
