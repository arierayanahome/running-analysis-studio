/**
 * Uji end-to-end Phase 10K: rekaman per lari di arsip Strava (activities/*.fit.gz, *.gpx.gz, *.tcx.gz) & file FIT lepas
 * → kartu Zona HR terisi. Pixel 7, jam dipatok Sabtu 19 Des 2026. Fixture SINTETIS (scripts/make-track-fixtures.mjs).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/tracks-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/tracks'
const fx = (n) => fileURLToPath(new URL(`../tests/fixtures/${n}`, import.meta.url))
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
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const count = (name) => page.evaluate((n) => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const c = r.result.transaction(n).objectStore(n).count(); c.onsuccess = () => { r.result.close(); res(c.result) } } }), name)

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
// HR maks diisi manual → batas zona % HR maks (114/133/152/171), zona dianggap andal
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction('settings', 'readwrite')
    tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr: 190, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.reload()
await page.locator('[data-home-readiness]').waitFor()

/** popup "Cek lari baru" (14N) muncul untuk GPX baru — lewati agar tidak menutupi langkah tes ini */
const skipRunChecks = async () => {
  for (let i = 0; i < 10; i++) {
    const skip = page.locator('[data-check-skip]')
    if (!(await skip.waitFor({ timeout: 1500 }).then(() => true, () => false))) return
    const id = await page.locator('[data-run-check]').getAttribute('data-run-check')
    await skip.click()
    await page.locator(`[data-run-check="${id}"]`).waitFor({ state: 'detached' })
  }
}
const importFiles = async (files) => {
  await page.goto(`${BASE}/#runs/import`)
  await page.getByTestId('activity-input').setInputFiles(files.map(fx))
  await page.locator('[data-import-report]').waitFor()
  await skipRunChecks()
  return page.locator('[data-import-report]').innerText()
}

// 1) activities.csv saja: ringkasan + HR rata-rata, tanpa rekaman per detik
let rep = await importFiles(['strava/strava-tracks.csv'])
check('CSV saja: 4 lari, 1 non-lari dilewati, tanpa rekaman', /4\s*lari baru/.test(rep) && /1 aktivitas non-lari/.test(rep) && (await count('activityStreams')) === 0, rep.replace(/\n/g, ' | '))
await page.goto(`${BASE}/#dashboard`)
const zc = page.locator('[data-home-card="zones"]')
await zc.waitFor()
const none = zc.locator('[data-zones-none="no-hr"]')
check('Zona HR kosong menjelaskan sebabnya: 4 lari hanya punya HR rata-rata dari CSV', (await none.getAttribute('data-avg-hr-only')) === '4' && /hanya punya HR rata-rata/.test(await none.innerText()) && /impor ulang ZIP/i.test(await none.innerText()), (await none.innerText()).slice(0, 140))
await zc.evaluate((e) => e.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(250)
await zc.screenshot({ path: `${outDir}/zona-hr-sebelum.png` })

// 2) impor ulang ZIP: lari tidak dobel, rekaman FIT/GPX/TCX (gz) ditautkan; file yang hilang dilewati tanpa galat
rep = await importFiles(['strava/strava-tracks.zip'])
check('ZIP: 0 lari baru, 4 sudah ada, 3 rekaman ditautkan', /0\s*lari baru/.test(rep) && /4 sudah ada/.test(rep) && /3\s*rekaman detail/.test(rep) && (await page.locator('[data-import-report] details').count()) === 0, rep.replace(/\n/g, ' | '))
check('database: 4 lari, 3 rekaman', (await count('activities')) === 4 && (await count('activityStreams')) === 3)
await page.locator('[data-import-report]').screenshot({ path: `${outDir}/laporan-impor.png` })

// 3) Zona HR terisi dari rekaman: FIT 30 m Z2 · GPX 20 m Z3 · TCX treadmill 20 m Z4
await page.goto(`${BASE}/#dashboard`)
await zc.waitFor()
await zc.locator('[data-zones-tab="week"]').click()
const pz = Object.fromEntries(await zc.locator('[data-zone-row]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-zone-row'), Number(e.getAttribute('data-zone-pct'))])))
check('Zona HR mingguan: Z2 43% · Z3 29% · Z4 29% (dari rekaman FIT/GPX/TCX)', pz[2] === 43 && pz[3] === 29 && pz[4] === 29 && pz[1] === 0 && pz[5] === 0, JSON.stringify(pz))
check('cakupan 3 dari 4 lari (lari tanpa file tidak dihitung)', /3 dari 4 lari/.test(await zc.locator('[data-zones-coverage]').innerText()), await zc.locator('[data-zones-coverage]').innerText())
check('keyakinan Sedang (zona andal, 3 lari ber-HR)', (await zc.locator('[data-home-zones="week"]').getAttribute('data-zones-confidence')) === 'medium')
await zc.evaluate((e) => e.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(250)
await zc.screenshot({ path: `${outDir}/zona-hr-sesudah.png` })

// 4) impor ulang ZIP yang sama: tidak menambah apa pun
rep = await importFiles(['strava/strava-tracks.zip'])
check('impor ulang ZIP: tidak ada lari/rekaman baru', /0\s*lari baru/.test(rep) && !/rekaman detail/.test(rep) && (await count('activityStreams')) === 3, rep.replace(/\n/g, ' | '))

// 5) file FIT lepas (mis. export Zepp) → lari baru + rekaman
rep = await importFiles(['tracks/solo-run.fit'])
check('FIT lepas: 1 lari baru + 1 rekaman', /1\s*lari baru/.test(rep) && /1\s*rekaman detail/.test(rep) && (await count('activityStreams')) === 4, rep.replace(/\n/g, ' | '))
await page.goto(`${BASE}/#dashboard`)
await zc.waitFor()
check('Zona HR: kini 4 dari 5 lari, Z5 muncul (lari FIT 175 bpm)', /4 dari 5 lari/.test(await zc.locator('[data-zones-coverage]').innerText()) && Number(await zc.locator('[data-zone-row="5"]').getAttribute('data-zone-pct')) > 0, await zc.locator('[data-zones-coverage]').innerText())

// 6) detail lari treadmill (TCX tanpa GPS): split per km dari jarak perangkat
await page.goto(`${BASE}/#runs`)
await page.getByText('Treadmill TCX').first().click()
await page.waitForTimeout(400)
const detail = await page.locator('main').innerText()
check('lari treadmill (TCX tanpa GPS) punya analisa rekaman', /km/.test(detail) && /HR|bpm/.test(detail), detail.slice(0, 120).replace(/\n/g, ' | '))

// 7) header tanpa chip lomba
check('header tanpa chip lomba berikutnya', (await page.locator('[data-header-race]').count()) === 0)

check('tanpa error di konsol', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
