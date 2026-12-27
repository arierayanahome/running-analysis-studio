/**
 * Uji end-to-end Phase 9C (cadangan lewat menu share Android → mis. Google Drive) — Pixel 7, jam dipatok 18 Des 2026.
 * navigator.share TIDAK ada di Chromium headless Linux, jadi dipalsukan lewat addInitScript (mode diatur per langkah).
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`.
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/share-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { tapMenu } from './lib/menu.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/share'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const NOW = new Date('2026-12-18T07:00:00+07:00')

/** share palsu: window.__shareMode = 'ok' | 'abort' | 'notallowed-once' | 'error'; panggilan dicatat di window.__shared */
const fakeShare = () => {
  window.__shareMode = 'ok'
  window.__shared = []
  // seperti Chrome Android: hanya jenis file tertentu yang boleh dibagikan (.json ditolak)
  navigator.canShare = (d) => Array.isArray(d?.files) && d.files.every((f) => f instanceof File && /\.(txt|csv|pdf|png|jpe?g|webp|gif|mp4|webm|html?)$/i.test(f.name))
  navigator.share = async (d) => {
    const f = d.files[0]
    window.__shared.push({ name: f.name, type: f.type, size: f.size, text: await f.text() })
    const m = window.__shareMode
    if (m === 'abort') throw new DOMException('batal', 'AbortError')
    if (m === 'notallowed-once') {
      window.__shareMode = 'ok'
      throw new DOMException('perlu ketukan', 'NotAllowedError')
    }
    if (m === 'error') throw new DOMException('gagal', 'DataError')
  }
}

const browser = await chromium.launch()
const errors = []
const newPage = async (ctxOpts, share) => {
  const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', acceptDownloads: true, ...ctxOpts })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
  if (share) await context.addInitScript(fakeShare)
  const page = await context.newPage()
  await page.clock.setFixedTime(NOW)
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  return { context, page }
}
const seed = (page) =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const tx = r.result.transaction(['checkins'], 'readwrite')
          tx.objectStore('checkins').put({ id: 'checkin-2026-12-17', date: '2026-12-17', sleepHours: 6.5, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: '', rhr: 58, hrv: 45, createdAt: 1, updatedAt: 1 })
          tx.oncomplete = () => {
            r.result.close()
            res()
          }
        }
      }),
  )
const insightIds = async (page) => {
  await tapMenu(page, '[data-insight-icon]')
  await page.locator('[data-insight-sheet]').waitFor()
  const ids = await page.locator('[data-insight]').evaluateAll((els) => els.map((e) => e.getAttribute('data-insight')))
  await page.keyboard.press('Escape')
  return ids
}
const status = (page) => page.locator('[role="status"]').first().innerText()
const lastBackup = (page) => page.locator('[data-last-backup]').getAttribute('data-last-backup')
const shareBtn = (page) => page.locator('[data-share-backup]')

// ---------- A) Browser dengan share file (seperti Chrome Android)
const A = await newPage({}, true)
let page = A.page
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await seed(page)
await page.reload()
await page.locator('[data-home-readiness]').waitFor()
check('Beranda: ada data, belum pernah cadang → pengingat cadangan', (await insightIds(page)).includes('backup'))

await page.goto(`${BASE}/#settings`)
await shareBtn(page).waitFor()
await page.locator('[data-share-backup]').scrollIntoViewIfNeeded()
check('tombol "Simpan ke Drive / bagikan" tampil sebagai tombol utama', /Simpan ke Drive/.test(await shareBtn(page).innerText()) && (await shareBtn(page).getAttribute('class')).includes('bg-volt'))
check('status awal: belum pernah dicadangkan', (await lastBackup(page)) === 'never')
check('petunjuk pulihkan: Import JSON → pilih dari Drive', /Import JSON.*Drive/.test(await page.locator('[data-restore-hint]').innerText()))
await page.screenshot({ path: `${outDir}/setelan-cadangan.png` })

// A1) batal di menu share → tidak dianggap sudah cadang
await page.evaluate(() => (window.__shareMode = 'abort'))
await shareBtn(page).click()
await page.waitForFunction(() => window.__shared.length === 1)
await page.locator('[role="status"]').first().waitFor()
check('menu share ditutup → pesan "belum disimpan", status tetap belum pernah', /belum disimpan/.test(await status(page)) && (await lastBackup(page)) === 'never')

// A2) berhasil
await page.evaluate(() => (window.__shareMode = 'ok'))
await shareBtn(page).click()
await page.waitForFunction(() => window.__shared.length === 2)
await page.locator('[data-last-backup="share"]').waitFor()
const shared = await page.evaluate(() => window.__shared[1])
let parsed = null
try {
  parsed = JSON.parse(shared.text)
} catch {
  /* dicek di bawah */
}
check('file yang dibagikan: nama bertanggal .txt + text/plain (diterima Chrome Android)', shared.name === 'road-to-40-backup-2026-12-18.txt' && shared.type === 'text/plain', shared.name)
check('isi = cadangan valid (app, check-in ikut)', parsed?.app === 'running-analysis-studio' && parsed?.counts?.checkins === 1 && parsed?.data?.checkins?.[0]?.hrv === 45)
check('video tidak ikut (tanpa blob/landmark)', !/"(blob|videoBlob|fileHandle)"/.test(shared.text) && parsed?.includesLandmarks === false && !parsed?.data?.landmarks)
check('pesan jujur: "dibagikan", ingatkan pilih Drive & simpan', /dibagikan/.test(await status(page)) && /Drive/.test(await status(page)))
check('status cadangan terakhir: hari ini, dibagikan', /hari ini \(dibagikan/.test(await page.locator('[data-last-backup]').innerText()))
await page.screenshot({ path: `${outDir}/setelan-dibagikan.png` })
await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
check('Beranda: pengingat cadangan hilang setelah dibagikan', !(await insightIds(page)).includes('backup'))

// A3) izin ketukan kedaluwarsa → "Bagikan sekarang" memakai file yang sama
await page.goto(`${BASE}/#settings`)
await shareBtn(page).waitFor()
await page.evaluate(() => (window.__shareMode = 'notallowed-once'))
await shareBtn(page).click()
await page.locator('[data-share-backup="ready"]').waitFor()
check('izin kedaluwarsa → tombol berubah "Bagikan sekarang"', /Bagikan sekarang/.test(await shareBtn(page).innerText()))
await shareBtn(page).click()
await page.locator('[data-share-backup="idle"]').waitFor()
const twice = await page.evaluate(() => window.__shared.slice(-2).map((s) => s.text))
check('ketukan kedua membagikan file yang sama', twice.length === 2 && twice[0] === twice[1] && /dibagikan/.test(await status(page)))

// A4) share error lain → otomatis unduh
await page.evaluate(() => (window.__shareMode = 'error'))
const dl = page.waitForEvent('download')
await shareBtn(page).click()
const d = await dl
await page.locator('[data-last-backup="download"]').waitFor()
check('share gagal → file diunduh sebagai cadangan', d.suggestedFilename() === 'road-to-40-backup-2026-12-18.json' && /diunduh/.test(await status(page)))
const restoreFile = `${outDir}/${d.suggestedFilename()}`
await d.saveAs(restoreFile)

// tampilan terang + 360px
await page.evaluate(() => localStorage.setItem('rt40-theme', 'light'))
await page.reload()
await shareBtn(page).waitFor()
await page.locator('[data-share-backup]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/setelan-cadangan-terang.png` })
await page.setViewportSize({ width: 360, height: 780 })
check('360px Setelan: tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
await A.context.close()

// ---------- B) Browser tanpa share file (banyak desktop) → Export JSON jadi tombol utama
const B = await newPage({}, false)
page = B.page
await page.goto(`${BASE}/#settings`)
await page.locator('[data-restore-hint]').waitFor()
check('tanpa dukungan share: tombol share disembunyikan', (await shareBtn(page).count()) === 0)
check('Export JSON jadi tombol utama + petunjuk unggah manual', (await page.getByRole('button', { name: 'Export JSON' }).getAttribute('class')).includes('bg-volt') && /manual/.test(await page.locator('[data-restore-hint]').innerText()))

// pulihkan dari file yang tadi (seperti memilih file dari Drive di pemilih file)
await page.getByTestId('import-input').setInputFiles(restoreFile)
await page.locator('[data-import-report]').waitFor()
check('pulihkan dari file cadangan: check-in ditambahkan', (await page.locator('[data-import-report] [data-row="checkins"] td').nth(1).innerText()).trim() === '1')
const dl2 = page.waitForEvent('download')
await page.getByRole('button', { name: 'Export JSON' }).click()
await dl2
await page.locator('[data-last-backup="download"]').waitFor()
check('Export JSON tercatat sebagai "diunduh ke HP"', /diunduh ke HP/.test(await page.locator('[data-last-backup]').innerText()))
await B.context.close()

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
