/**
 * Uji end-to-end Phase 9F (battle mode) — Pixel 7, jam dipatok 18 Des 2026.
 * Semua data sintetis: lari "Saya" disuntik ke IndexedDB, profil pembanding dari ZIP/CSV yang dibuat di sini (bukan data asli siapa pun).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/battle-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/battle'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

// ---- fixture sintetis
const HEAD = 'Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Moving Time\n'
const rinaCsv =
  HEAD +
  '11,"Jun 1, 2025, 6:00:00 AM",Lari pertama,Run,1260,3.0,1200\n' +
  '12,"Nov 20, 2026, 6:00:00 AM",Rute rumah rahasia,Run,1650,5.0,1620\n' +
  '13,"Dec 2, 2026, 6:00:00 AM",Half,Run,7900,21.1,7800\n' +
  '14,"Dec 3, 2026, 6:00:00 AM",Gowes pagi,Ride,3600,20.0,3500\n'
const zipPath = `${outDir}/rina-strava-export.zip`
execFileSync('python3', ['-I', '-c', `import sys,zipfile
z=zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED)
z.writestr('export_123/activities.csv', sys.argv[2])
z.writestr('export_123/activities/12.gpx', '<gpx><trk><trkseg><trkpt lat="-6.2" lon="106.8"/></trkseg></trk></gpx>')
z.close()`, zipPath, rinaCsv])
const budiPath = `${outDir}/activities.csv`
writeFileSync(budiPath, HEAD + '21,"Dec 4, 2026, 6:00:00 AM",Lari santai,Run,2900,8.0,2880\n')

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-18T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activities'], 'readwrite')
    ;[['2026-12-01', 5, 30], ['2026-12-05', 10, 62], ['2026-12-10', 5, 28]].forEach(([date, km, min], i) =>
      tx.objectStore('activities').put({ id: `bt-me-${i}`, source: 'strava', dedupeKey: `strava:me${i}`, name: `Lari ${date}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: min * 60, elapsedSec: min * 60 + 30, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 1 }),
    )
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/#runs/battle`)
await page.reload()
await page.locator('[data-battle]').waitFor()
check('Lari › Battle: tab tampil & aktif', (await page.locator('nav[aria-label="Bagian lari"] a[aria-current="page"]').innerText()).trim() === 'Battle')
check('belum ada profil: penjelasan + tanpa papan', (await page.locator('[data-battle-empty]').count()) === 1 && (await page.locator('[data-battle-board]').count()) === 0)

// tambah profil dari ZIP
const addProfile = async (name, path, consent = true) => {
  await page.locator('[data-battle-add]').click()
  await page.locator('[data-battle-form]').waitFor()
  await page.locator('[data-battle-name]').fill(name)
  await page.getByTestId('battle-input').setInputFiles(path)
  if (consent) await page.locator('[data-battle-consent]').check()
  await page.locator('[data-battle-save]').click()
}
await addProfile('Kak Rina', zipPath, false)
check('tanpa centang izin → ditolak', /izin pemilik data/.test(await page.locator('[data-battle-form] [role="alert"]').innerText()))
await page.locator('[data-battle-consent]').check()
await page.locator('[data-battle-save]').click()
await page.locator('[data-battle-profile="Kak Rina"]').waitFor()
check('profil dari ZIP tersimpan: 3 lari (sepeda diabaikan)', /3 lari · 2025–2026/.test(await page.locator('[data-battle-profile="Kak Rina"]').innerText()))
const stored = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const q = r.result.transaction('battleProfiles').objectStore('battleProfiles').getAll()
    q.onsuccess = () => { r.result.close(); res(q.result) }
  }
}))
check('yang disimpan hanya tanggal/jarak/waktu (tanpa nama aktivitas, tanpa GPS)', stored.length === 1 && !/rahasia|Half|lat|lon|gpx/i.test(JSON.stringify(stored)) && Object.keys(stored[0].runs[0]).sort().join() === 'date,distanceKm,elapsedSec,movingSec')
const myCount = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const q = r.result.transaction('activities').objectStore('activities').count()
    q.onsuccess = () => { r.result.close(); res(q.result) }
  }
}))
check('riwayat lari sendiri tidak tercampur (tetap 3)', myCount === 3)

// papan Saya vs Kak Rina, 12 bulan
const board = page.locator('[data-battle-board]')
await board.waitFor()
const row = async (k) => ({ lead: await board.locator(`[data-metric="${k}"]`).getAttribute('data-lead'), text: (await board.locator(`[data-metric="${k}"]`).innerText()).replace(/\s+/g, ' ') })
check('otomatis Saya vs profil baru, mode 12 bulan', (await page.locator('[data-battle-pick="a"]').inputValue()) === 'me' && (await page.locator('[data-battle-mode]').getAttribute('data-battle-mode')) === '12m')
let km = await row('km')
check('Total km: 20 vs 26,1 → Kak Rina unggul', km.lead === 'b' && /20 km.*26,1 km/.test(km.text), km.text)
check('Jumlah lari: 3 vs 2 → Saya unggul', (await row('runs')).lead === 'a')
check('5K tercepat: 28:00 vs 27:00 → Kak Rina unggul', (await row('best5k')).lead === 'b' && /28:00.*27:00/.test((await row('best5k')).text))
const tenK = await row('best10k')
check('10K: Kak Rina tidak punya → "—", tanpa pemenang', tenK.lead === 'none' && /—/.test(tenK.text))
check('catatan: tanpa skor total / pemenang keseluruhan', /tidak ada skor total/.test(await page.locator('[data-battle-note]').innerText()) && !/\d+ vs \d+ metrik/.test(await page.locator('[data-battle]').innerText()))
check('grafik volume bulanan tampil (12 bulan)', Number(await page.locator('[data-battle-chart]').getAttribute('data-battle-chart')) >= 12 && (await page.locator('[data-battle-chart] .recharts-line').count()) === 2)
await page.screenshot({ path: `${outDir}/battle-12bulan.png`, fullPage: true })

// sejak mulai
await page.locator('[data-battle-mode] [data-value="start"]').click()
check('"Sejak mulai": 18 hari pertama masing-masing', /18 hari pertama masing-masing/i.test(await page.locator('[data-battle]').innerText()))
km = await row('km')
check('18 hari pertama: Saya 20 km vs Kak Rina 3 km → Saya unggul', km.lead === 'a' && /20 km.*3 km/.test(km.text), km.text)
await page.screenshot({ path: `${outDir}/battle-sejak-mulai.png` })

// nama dobel + profil kedua dari CSV, lalu A vs B
await addProfile('kak rina', budiPath)
check('nama dobel ditolak', /sudah dipakai/.test(await page.locator('[data-battle-form] [role="alert"]').innerText()))
await page.locator('[data-battle-name]').fill('Om Budi')
await page.locator('[data-battle-save]').click()
await page.locator('[data-battle-profile="Om Budi"]').waitFor()
const ids = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const q = r.result.transaction('battleProfiles').objectStore('battleProfiles').getAll()
    q.onsuccess = () => { r.result.close(); res(Object.fromEntries(q.result.map((p) => [p.name, p.id]))) }
  }
}))
await page.locator('[data-battle-mode] [data-value="all"]').click()
await page.locator('[data-battle-pick="a"]').selectOption(ids['Kak Rina'])
await page.locator('[data-battle-pick="b"]').selectOption(ids['Om Budi'])
km = await row('km')
check('A vs B (Kak Rina vs Om Budi, semua): 29,1 vs 8 km', km.lead === 'a' && /29,1 km.*8 km/.test(km.text), km.text)
check('pilihan kiri tidak bisa sama dengan kanan', !(await page.locator('[data-battle-pick="b"] option').allInnerTexts()).includes('Kak Rina'))

// cadangan tidak memuat profil orang lain
await page.goto(`${BASE}/#settings`)
await page.getByRole('button', { name: 'Export JSON' }).waitFor()
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const file = `${outDir}/backup.json`
await (await dl).saveAs(file)
const backup = readFileSync(file, 'utf8')
check('file cadangan tidak memuat profil pembanding', !/battleProfiles|Kak Rina|Om Budi/.test(backup) && JSON.parse(backup).counts.activities === 3)

// hapus profil
await page.goto(`${BASE}/#runs/battle`)
await page.locator('[data-battle-profile="Om Budi"]').waitFor()
await page.locator('[data-battle-delete="Om Budi"]').click()
await page.locator('[data-battle-profile="Om Budi"]').waitFor({ state: 'detached' })
check('hapus profil per orang', (await page.locator('[data-battle-profile]').count()) === 1)

// terang + 360px
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.setViewportSize({ width: 360, height: 780 })
await page.reload()
await page.locator('[data-battle-board]').waitFor()
check('360px: tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
await page.screenshot({ path: `${outDir}/battle-terang-360.png`, fullPage: true })

// hapus semua data → profil ikut terhapus
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.getByRole('button', { name: 'Hapus semua data lokal' }).click()
await page.locator('#confirm-clear').fill('HAPUS')
await page.getByRole('button', { name: 'Hapus semua', exact: true }).click()
await page.getByText('Semua data lokal dihapus').waitFor()
const left = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const q = r.result.transaction('battleProfiles').objectStore('battleProfiles').count()
    q.onsuccess = () => { r.result.close(); res(q.result) }
  }
}))
check('"Hapus semua data lokal" juga menghapus profil pembanding', left === 0)
check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
