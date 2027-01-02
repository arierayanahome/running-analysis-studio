/**
 * Uji end-to-end Phase 9 tahap 7B (check-in pemulihan + pengingat cadangan) — Pixel 7, jam dipatok 16 Des 2026.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`; fixture: python3 -I scripts/make-monthly-fixture.py
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/checkin-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/checkin'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-16T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
// insight ada di popup 💡 (9A): buka dulu, baca, biarkan terbuka sampai closeIns()
const openIns = async () => {
  if (!(await page.locator('[data-insight-sheet]').count())) await tapMenu(page, '[data-insight-icon]')
  await page.locator('[data-insight-sheet]').waitFor()
}
const closeIns = async () => {
  if (await page.locator('[data-insight-sheet]').count()) await page.keyboard.press('Escape')
}
const insightIds = async () => {
  await openIns()
  return page.locator('[data-insight]').evaluateAll((els) => els.map((e) => e.getAttribute('data-insight')))
}

// 1) Beranda kosong
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness="todo"]').waitFor()
check('ikon kesiapan: belum diisi pagi ini (hati + titik)', /belum diisi/.test(await page.locator('[data-home-readiness]').getAttribute('aria-label')) && (await page.locator('[data-readiness-icon="todo"][data-checkin-icon="todo"]').count()) === 1)
check('tanpa data: tidak ada pengingat cadangan', !(await insightIds()).includes('backup'))
await closeIns()

// 2) Isi check-in: tidur 5 j, lelah 4, pegal 4, nyeri lutut kiri 6/10
// belum check-in: ikon langsung membuka form
await tapMenu(page, '[data-checkin-icon]')
await page.locator('[data-checkin-form]').waitFor()
await page.getByRole('button', { name: 'Simpan check-in' }).click()
check('form kosong ditolak', /Isi minimal satu bagian/.test(await page.locator('[data-checkin-form]').innerText()))
await page.locator('[data-checkin-sleep]').fill('5,5')
await page.locator('[data-scale="sleepQuality"] [data-value="2"]').click()
await page.locator('[data-scale="fatigue"] [data-value="4"]').click()
await page.locator('[data-scale="soreness"] [data-value="4"]').click()
await page.locator('[data-add-pain]').click()
await page.locator('[data-area="knee"]').click()
await page.locator('[data-pain-entry="knee:L"] [data-pain-score]').fill('6')
await page.screenshot({ path: `${outDir}/checkin-form.png` })
await page.getByRole('button', { name: 'Simpan check-in' }).click()
await page.locator('[data-home-readiness="done"]').waitFor()
await tapMenu(page, '[data-readiness-icon]')
await page.locator('[data-readiness-sheet]').waitFor()
const card = await page.locator('[data-readiness-sheet]').innerText()
check('kesiapan hari ini: tidur 5:30; ikon check-in ✓', /5:30/.test(await page.locator('[data-readiness="sleep"]').innerText()) && (await page.locator('[data-checkin-icon="done"]').count()) === 1, card.replace(/\n/g, ' '))
check('baseline belum cukup → tanpa tren & tanpa saran; ikon hati garis putus', /Baseline belum cukup/.test(card) && (await page.locator('[data-readiness-status="info"]').count()) === 1 && (await page.locator('[data-readiness-icon="baseline"]').count()) === 1)
await page.keyboard.press('Escape')
await page.locator('[data-readiness-sheet]').waitFor({ state: 'detached' })
await openIns()
await page.locator('[data-insight="pain-knee:L"]').waitFor()
const pain = await page.locator('[data-insight="pain-knee:L"]').innerText()
check('insight nyeri ≥ 5/10 → peringatan paling atas', (await insightIds())[0] === 'pain-knee:L' && (await page.locator('[data-insight="pain-knee:L"]').getAttribute('data-tone')) === 'warn')
check('saran: kurangi beban + kapan ke dokter/fisioterapis, tanpa diagnosis', /dokter atau fisioterapis/.test(pain) && /tidak bisa mendiagnosis/.test(pain))
await closeIns()

// 3) Dua hari sebelumnya (disuntik): lelah tinggi & tidur pendek → pola 3 hari
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['checkins'], 'readwrite')
    for (const [date, sleep] of [['2026-12-14', 5], ['2026-12-15', 5.5]])
      tx.objectStore('checkins').put({ id: `checkin-${date}`, date, sleepHours: sleep, sleepQuality: 2, fatigue: 5, soreness: 3, pain: [{ area: 'knee', side: 'L', score: 3 }], notes: '', createdAt: 1, updatedAt: 1 })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.reload()
await page.locator('[data-home-readiness]').waitFor()
const ids = await insightIds()
check('insight: lelah/pegal tinggi 3 hari berturut-turut', ids.includes('fatigue'), ids.join(', '))
check('insight: tidur rata-rata < 6 jam', ids.includes('sleep') && /Tidur rata-rata 5,3 jam/.test(await page.locator('[data-insight="sleep"]').innerText()))
check('urutan: peringatan sebelum info', ids.indexOf('fatigue') < ids.indexOf('sleep'))
await closeIns()
await page.screenshot({ path: `${outDir}/beranda-checkin.png`, fullPage: true })

// 4) Aksi cepat ＋ → Check-in pemulihan (ubah hari ini)
await page.getByRole('button', { name: 'Aksi cepat' }).click()
await page.locator('[data-quick-action="Check-in pagi"]').click()
await page.locator('[data-checkin-form]').waitFor()
check('aksi cepat membuka form berisi check-in hari ini', page.url().endsWith('#dashboard/checkin') && (await page.locator('[data-checkin-sleep]').inputValue()) === '5' && (await page.locator('[data-checkin-sleep-min]').inputValue()) === '30' && (await page.getByRole('heading', { name: 'Ubah check-in hari ini' }).count()) === 1)
await page.keyboard.press('Escape')
await page.locator('[data-checkin-form]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {})
check('tutup form → kembali ke #dashboard', (await page.locator('[data-checkin-form]').count()) === 0 && (await page.evaluate(() => location.hash)) === '#dashboard', await page.evaluate(() => location.hash))

// 5) Riwayat 14 hari di Jurnal
await page.goto(`${BASE}/#training/journal`)
await page.locator('[data-checkin-history]').waitFor()
check('riwayat: 3 hari terisi + strip 14 hari', (await page.locator('[data-checkin-row]').count()) === 3 && (await page.locator('[data-checkin-strip] > span').count()) === 14)
await page.locator('[data-checkin-history]').locator('xpath=ancestor::section').screenshot({ path: `${outDir}/jurnal-checkin.png` })
await page.getByRole('button', { name: 'Hapus check-in 2026-12-14' }).click()
await page.locator('[data-checkin-row="2026-12-14"]').getByRole('button', { name: 'Hapus' }).click()
await page.locator('[data-checkin-row="2026-12-14"]').waitFor({ state: 'detached' })
check('hapus satu check-in', (await page.locator('[data-checkin-row]').count()) === 2)

// 6) Pengingat cadangan: ada data, belum pernah export → insight; setelah export → hilang
await page.goto(`${BASE}/#runs/import`)
await page.getByTestId('activity-input').setInputFiles([resolve('tests/fixtures/strava/monthly-6m.csv')])
await page.locator('[data-import-report]').waitFor()
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-readiness]').waitFor()
const allIds = await insightIds()
await closeIns()
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const json = JSON.parse(readFileSync(await (await dl).path(), 'utf8'))
check('cadangan berisi check-in', json.counts.checkins === 2 && json.data.checkins.every((c) => /^checkin-2026-12-1[56]$/.test(c.id)), JSON.stringify(json.counts))
await page.goto(`${BASE}/#dashboard`)
await page.locator('[data-home-readiness]').waitFor()
check('sesudah export: pengingat cadangan hilang', !(await insightIds()).includes('backup'))
await closeIns()
check('sebelum export: pengingat cadangan ada', allIds.includes('backup'), allIds.join(', '))

// 7) 360 px
await page.setViewportSize({ width: 360, height: 780 })
await page.reload()
await page.locator('[data-home-readiness]').waitFor()
check('360px Beranda: tanpa overflow horizontal', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 360)
await tapMenu(page, '[data-checkin-icon]')
await page.locator('[data-checkin-open]').click()
await page.locator('[data-checkin-form]').waitFor()
check('360px form: tanpa overflow horizontal', (await page.evaluate(() => document.querySelector('[role=dialog]').scrollWidth <= document.querySelector('[role=dialog]').clientWidth)))

check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lolos`)
process.exit(pass === results.length ? 0 : 1)
