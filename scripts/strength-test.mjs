/**
 * Uji end-to-end Phase 7 tahap 2 (Strength training) — Pixel 7.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/strength-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { openTemplatePicker, startTemplate } from './lib/plan.mjs'
import { mkdirSync, readFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/strength'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const rows = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('running-analysis-studio')
        req.onsuccess = () => {
          const r = req.result.transaction('strengthSessions').objectStore('strengthSessions').getAll()
          r.onsuccess = () => {
            req.result.close()
            resolve(r.result)
          }
        }
      }),
  )
const runner = () => page.locator('[data-session-runner]')
const sheet = () => page.getByRole('dialog')
/** Isi nilai pada input berlabel, lalu blur agar tersimpan. */
const fill = async (label, v) => {
  const i = page.getByLabel(label, { exact: true })
  await i.fill(String(v))
  await i.blur()
}
const finish = async (rpe) => {
  await runner().getByRole('button', { name: 'Selesai', exact: true }).click()
  if (rpe) await sheet().getByRole('button', { name: String(rpe), exact: true }).click()
  await sheet().getByRole('button', { name: 'Simpan sesi' }).click()
  await page.locator('[data-template-picker-open]').waitFor()
}

await page.goto(`${BASE}/#training/strength`)
await openTemplatePicker(page)
check('tab Strength: 16 template (12C+: paha depan & lutut) + library 46 latihan', (await page.locator('[data-templates] li').count()) === 16 && /Library latihan \(46\)/i.test(await page.locator('main').innerText()))
await page.getByRole('button', { name: 'Tutup detail' }).click()
await page.locator('[data-templates]').waitFor({ state: 'detached' })

// Library detail
await page.locator('[data-lib-browse]').click() // 14W
await page.locator('[data-lib-category="hip-leg"]').click()
await page.locator('[data-library]').getByRole('button', { name: /^Bulgarian split squat — lihat cara/ }).click()
const det = await sheet().locator('[data-exercise-detail]').innerText()
check('detail latihan: cara, kesalahan umum, variasi, dosis', /Cara melakukan/.test(det) && /Kesalahan umum/.test(det) && /Lebih mudah/.test(det) && /3 set × 6–10 rep per sisi/.test(det))
await page.screenshot({ path: `${outDir}/exercise-detail.png` })
await sheet().getByRole('button', { name: /Tutup/ }).click()

// Mulai template pemula
await startTemplate(page, 'Pemula tanpa alat')
await runner().waitFor()
const setRows = await page.locator('[data-set-row]').count()
check('sesi dibuat: split squat 2 set × kiri/kanan + latihan lain', (await page.locator('[data-entry-card]').count()) === 5 && setRows === 4 + 3 + 4 + 2 + 4, `${setRows} baris set`)
await fill('rep Set 1 kiri Split squat', 10)
await page.getByRole('button', { name: 'Selesai Set 1 kiri Split squat' }).click()
await page.getByRole('timer').waitFor()
check('centang set → timer istirahat muncul', /Istirahat \d:\d{2}/.test(await page.getByRole('timer').innerText()))
await page.getByRole('button', { name: 'Selesai Set 1 kanan Split squat' }).click()
await fill('detik Set 1 kiri Side plank', 35)
await page.getByRole('button', { name: 'Selesai Set 1 kiri Side plank' }).click()
await runner().getByRole('button', { name: 'Tambah set' }).first().click()
check('tambah set (sepasang kiri/kanan)', (await page.locator('[data-set-row]').count()) === setRows + 2)
await page.screenshot({ path: `${outDir}/runner.png`, fullPage: true })

// Draf tersimpan: muat ulang → sesi berlanjut
await page.waitForTimeout(300)
await page.reload()
await runner().waitFor()
check('muat ulang → sesi berjalan berlanjut dengan isian tersimpan', (await page.getByLabel('rep Set 1 kiri Split squat', { exact: true }).inputValue()) === '10' && (await page.getByRole('button', { name: 'Batal selesai Set 1 kanan Split squat' }).count()) === 1)

await finish(6)
const saved = (await rows())[0]
check('selesai: hanya set dicentang yang disimpan, RPE tercatat', saved.finishedAt !== null && saved.rpe === 6 && saved.entries.length === 2 && saved.entries[0].sets.length === 2, `${saved.entries.map((e) => `${e.exerciseId}:${e.sets.length}`).join(', ')}`)
check('riwayat sesi tampil', /Pemula tanpa alat/.test(await page.locator('[data-strength-history]').innerText()))

// Sesi berikutnya: isian dari latihan terakhir
await startTemplate(page, 'Pemula tanpa alat')
await runner().waitFor()
check('sesi berikutnya: "Terakhir …" & isian awal dari sesi sebelumnya', /Terakhir .*Ki 10 \| Ka 8/.test(await page.locator('[data-entry-card]').first().innerText()) && (await page.getByLabel('rep Set 1 kiri Split squat', { exact: true }).inputValue()) === '10')
await runner().getByRole('button', { name: 'Buang' }).click()
await sheet().getByRole('button', { name: 'Buang sesi' }).click()
await page.locator('[data-template-picker-open]').waitFor()
check('buang sesi berjalan → tidak masuk riwayat', (await rows()).length === 1)

// Saran naik level: 2 sesi glute bridge 3×15 dengan RPE ≤ 7
for (let k = 0; k < 2; k++) {
  await page.getByRole('button', { name: 'Sesi kustom', exact: true }).click()
  await sheet().getByLabel('Glute bridge').check()
  await sheet().getByRole('button', { name: /Mulai \(1 latihan\)/ }).click()
  await runner().waitFor()
  for (let j = 1; j <= 3; j++) {
    await fill(`rep Set ${j} Glute bridge`, 15)
    await page.getByRole('button', { name: `Selesai Set ${j} Glute bridge` }).click()
  }
  await finish(k ? 6 : 7)
}
await page.getByRole('button', { name: 'Sesi kustom', exact: true }).click()
await sheet().getByLabel('Glute bridge').check()
await sheet().getByRole('button', { name: /Mulai \(1 latihan\)/ }).click()
await runner().waitFor()
const hint = (await page.locator('[data-hint]').count()) ? await page.locator('[data-hint]').innerText() : ''
check('saran naik level muncul setelah 2 sesi di batas atas & RPE ≤ 7', /menambah beban/.test(hint), hint.slice(0, 90))
await runner().getByRole('button', { name: 'Buang' }).click()
await sheet().getByRole('button', { name: 'Buang sesi' }).click()

// Progres per latihan (14O: tab Progres di kartu Riwayat|Progres)
await page.locator('[data-strength-tab="progress"]').click()
await page.locator('[data-progress-table]').waitFor()
await page.getByLabel('Pilih latihan').selectOption({ label: 'Glute bridge' })
check('progres per latihan: tabel 2 sesi glute bridge', (await page.locator('[data-progress-table] tr').count()) === 2)
await page.setViewportSize({ width: 360, height: 780 })
check('tanpa overflow horizontal 360 px', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
await page.screenshot({ path: `${outDir}/strength.png`, fullPage: true })
await page.setViewportSize(devices['Pixel 7'].viewport)

// Backup
await page.goto(`${BASE}/#settings`)
const dl = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
const file = JSON.parse(readFileSync(await (await dl).path(), 'utf8'))
check('export JSON berisi sesi strength', file.counts.strengthSessions === 3)

// Offline
await context.setOffline(true)
await page.goto(`${BASE}/#training/strength`)
await startTemplate(page, 'Core & stabilitas')
await runner().waitFor()
await page.getByRole('button', { name: 'Selesai Set 1 Dead bug' }).click()
await finish(5)
check('strength berjalan OFFLINE', (await rows()).length === 4)
await context.setOffline(false)

check('tanpa error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${failed ? '' : ''}${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
