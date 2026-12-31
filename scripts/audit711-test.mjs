/**
 * Uji end-to-end 0.11.28 — audit 31 Des nomor 7, 8, 9 (data tiruan, Pixel 7, WIB).
 *  7. Export di atas batas impor 200 MB: peringatan, "cadangan terakhir" tidak diperbarui (ukuran file disimulasikan).
 *  8. Setelan kunci gagal dibaca: aplikasi TIDAK terbuka; layar error + Coba lagi (kegagalan IndexedDB disimulasikan).
 *  9. Dua ketukan cepat di checklist rencana lomba: keduanya tersimpan.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/audit711-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/audit711')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID', acceptDownloads: true })
await context.addInitScript(() => {
  try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ }
  // 7: file cadangan "besar" bila window.__bigBackup
  const size = Object.getOwnPropertyDescriptor(Blob.prototype, 'size')
  Object.defineProperty(Blob.prototype, 'size', { get() { return window.__bigBackup && this instanceof File && /^road-to-40-backup/.test(this.name) ? 250 * 1024 * 1024 : size.get.call(this) } })
  // 8: pembacaan setelan 'appLock' gagal bila localStorage rt40-fail-lock = 1
  // Dexie 4 memanggil getAll({ query, count, direction }) di Chrome baru
  const isRange = (k) => k instanceof IDBKeyRange && k.lower === 'appLock' && k.upper === 'appLock'
  const isLock = (k) => k === 'appLock' || isRange(k) || (!!k && typeof k === 'object' && (k.query === 'appLock' || isRange(k.query)))
  const fail = () => { try { return localStorage.getItem('rt40-fail-lock') === '1' } catch { return false } }
  for (const P of [IDBIndex.prototype, IDBObjectStore.prototype])
    for (const m of ['get', 'getAll', 'openCursor', 'count']) {
      const orig = P[m]
      P[m] = function (k, ...rest) {
        if (fail() && isLock(k)) throw new DOMException('uji: setelan kunci gagal dibaca', 'UnknownError')
        return orig.call(this, k, ...rest)
      }
    }
})
const open = async () => {
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED|uji: setelan kunci/i.test(m.text()) && errors.push(m.text()))
  return page
}
const idbPut = (page, store, row) => page.evaluate(([s, r]) => new Promise((res) => {
  const q = indexedDB.open('running-analysis-studio')
  q.onsuccess = () => { const tx = q.result.transaction(s, 'readwrite'); tx.objectStore(s).put(r); tx.oncomplete = () => { q.result.close(); res() } }
}), [store, row])
const idbGet = (page, store, key) => page.evaluate(([s, k]) => new Promise((res) => {
  const q = indexedDB.open('running-analysis-studio')
  q.onsuccess = () => { const g = q.result.transaction(s).objectStore(s).get(k); g.onsuccess = () => { q.result.close(); res(g.result) } }
}), [store, key])

// ---------- 8. setelan kunci gagal dibaca (tab baru = sesi belum pernah dibuka)
const first = await open()
await first.goto(`${BASE}/`)
await first.locator('[data-home-view]').first().waitFor({ timeout: 20000 })
await first.evaluate(() => localStorage.setItem('rt40-fail-lock', '1'))
await first.close()
const page = await open()
await page.goto(`${BASE}/`)
await page.waitForTimeout(2000)
const lockErr = page.locator('[data-lock-error]')
check('8. setelan kunci gagal dibaca → aplikasi tidak terbuka, layar error tampil', (await lockErr.count()) === 1 && (await page.locator('[data-home-view]').count()) === 0)
await page.screenshot({ path: `${outDir}/8-kunci-gagal.png` })
await page.evaluate(() => localStorage.removeItem('rt40-fail-lock'))
if (await lockErr.count()) await page.locator('[data-lock-retry]').click()
const reopened = await page.locator('[data-home-view]').first().waitFor({ timeout: 10000 }).then(() => true, () => false)
check('8. Coba lagi setelah bisa dibaca → aplikasi terbuka (tanpa PIN di data uji)', reopened && (await lockErr.count()) === 0)

// ---------- 7. export di atas batas impor
await page.goto(`${BASE}/#settings`)
const exportBtn = page.getByRole('button', { name: 'Export JSON' })
await exportBtn.waitFor({ timeout: 20000 })
await page.evaluate(() => (window.__bigBackup = true))
await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), exportBtn.click()])
const msg = page.locator('[data-backup-msg]')
const mt = await msg.waitFor({ timeout: 15000 }).then(() => msg.innerText(), () => '(tanpa pesan bertanda)')
check('7. export 250 MB → peringatan melebihi batas Import + saran', (await msg.count()) === 1 && (await msg.getAttribute('data-backup-msg')) === 'bad' && /250 MB melebihi batas Import 200 MB/.test(mt) && /Matikan "Sertakan landmark per frame"|jangan hapus data di HP/.test(mt), mt.slice(0, 140))
check('7. "cadangan terakhir" tidak diperbarui', (await page.locator('[data-last-backup]').getAttribute('data-last-backup')) === 'never')
if (await msg.count()) await msg.screenshot({ path: `${outDir}/7-export-besar.png` })
await page.evaluate(() => (window.__bigBackup = false))
await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), exportBtn.click()])
await page.locator('[data-backup-msg="ok"]').waitFor({ timeout: 15000 }).catch(() => {})
check('7. export ukuran normal → berhasil & tercatat', (await msg.count()) === 1 && (await msg.getAttribute('data-backup-msg')) === 'ok' && (await page.locator('[data-last-backup]').getAttribute('data-last-backup')) === 'download')

// ---------- 9. dua ketukan cepat di checklist rencana lomba
await idbPut(page, 'settings', { id: 'raceCalendar', key: 'raceCalendar', value: [{ id: 'lomba-uji', name: 'Lari Uji 10K', date: '2026-12-27', distanceKm: 10, registered: true, createdAt: 1 }] })
await page.goto(`${BASE}/#training/plan/race/lomba-uji`)
await page.reload()
const boxes = page.locator('[data-race-checklist] [role="checkbox"]')
await boxes.first().waitFor({ timeout: 20000 })
const n = await boxes.count()
// dua ketukan dalam satu giliran: handler kedua jalan sebelum tampilan sempat diperbarui
const ids = await page.evaluate(() => {
  const items = [...document.querySelectorAll('[data-race-checklist] [data-check]')].slice(0, 2)
  for (const li of items) li.querySelector('[role="checkbox"]').click()
  return items.map((li) => li.getAttribute('data-check'))
})
await page.waitForTimeout(1200)
const saved = (await idbGet(page, 'settings', 'racePlans'))?.value?.['lomba-uji']?.checked ?? []
check('9. dua ketukan cepat → kedua item tersimpan', n >= 2 && ids.every((id) => saved.includes(id)), `tersimpan: ${JSON.stringify(saved)}`)
check('9. tampilan ikut: dua kotak tercentang', (await page.locator('[data-race-checklist] [role="checkbox"][aria-checked="true"]').count()) === 2)
await page.evaluate(() => {
  const items = [...document.querySelectorAll('[data-race-checklist] [data-check]')].slice(0, 2)
  for (const li of items) li.querySelector('[role="checkbox"]').click()
})
await page.waitForTimeout(1200)
const after = (await idbGet(page, 'settings', 'racePlans'))?.value?.['lomba-uji']?.checked ?? []
check('9. dua ketukan cepat lagi → keduanya batal tercentang', after.length === 0, JSON.stringify(after))

check('tanpa error halaman', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
