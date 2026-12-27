/**
 * Uji end-to-end Phase 11F: kunci aplikasi — PIN 6 digit + sidik jari (WebAuthn, autentikator virtual Chrome),
 * kunci otomatis setelah 1 menit di latar belakang, jeda setelah salah berulang, lupa PIN, tautan Keluarga saat terkunci.
 * Pixel 7, jam dipatok. Data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/ux11f-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/ux11f'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const errors = []

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
let t = Date.parse('2026-12-19T07:00:00+07:00')
await page.clock.setFixedTime(new Date(t))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED|NotAllowedError/i.test(m.text()) && errors.push(m.text()))
// sensor sidik jari virtual (platform authenticator dengan verifikasi pengguna)
const cdp = await context.newCDPSession(page)
await cdp.send('WebAuthn.enable')
const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })

const pin = async (digits) => {
  for (const d of digits) await page.locator(`[data-pin-key="${d}"]:visible`).last().click()
}
const locked = () => page.locator('[data-lock-screen=""]').count().then((n) => n === 1) // 11G: layar yang sedang memudar (leaving) = sudah terbuka
/** Tutup aplikasi lalu buka lagi > 1 menit kemudian (tab baru dimuat dari awal). */
const coldOpen = async (url) => {
  const to = url ?? page.url()
  await page.goto('about:blank')
  t += 61_000
  await page.clock.setFixedTime(new Date(t))
  await page.goto(to)
}
const background = async (ms) => {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  t += ms
  await page.clock.setFixedTime(new Date(t))
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(150)
}

// 0) bawaan: tanpa kunci
await page.goto(`${BASE}/#dashboard`)
await page.locator('main').waitFor()
// nama di Setelan (dipakai sapaan layar kunci, 11G)
await page.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction('settings', 'readwrite')
    tx.objectStore('settings').put({ id: 'profileName', key: 'profileName', value: 'Ayah Lari' })
    tx.oncomplete = () => ok()
  }
}))
check('bawaan: tanpa layar kunci', !(await locked()))

// 1) aktifkan PIN di Setelan
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-card="off"]').waitFor()
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-enable]').click()
await pin('123456')
check('PIN lemah (berurutan) ditolak', /terlalu mudah/.test(await page.locator('[data-applock-card] [data-pin-error]').innerText()))
await pin('271828')
await page.getByText('Ulangi PIN').waitFor()
await pin('271820')
check('ulang PIN beda → mulai lagi', /tidak sama/.test(await page.locator('[data-applock-card] [data-pin-error]').innerText()))
await pin('271828')
await page.getByText('Ulangi PIN').waitFor()
await pin('271828')
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-card="on"]').waitFor()
check('kunci aktif', /Kunci aktif/.test(await page.locator('[data-applock-msg]').innerText()))
const stored = await page.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const g = r.result.transaction('settings').objectStore('settings').get('appLock')
    g.onsuccess = () => ok(JSON.stringify(g.result?.value ?? null))
  }
}))
check('PIN tidak tersimpan apa adanya (hanya hash bergaram)', !stored.includes('271828') && /"hash"/.test(stored) && /"salt"/.test(stored))

// 2) sidik jari
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-bio-on]').click()
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-bio-off]').waitFor()
check('sidik jari didaftarkan', /Sidik jari aktif/.test(await page.locator('[data-applock-msg]').innerText()))

// 3) muat ulang → terkunci, isi aplikasi belum dirender; sidik jari diminta otomatis
await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId, enabled: false })
await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false })
// muat ulang biasa (tarik-untuk-refresh) saat kunci baru diaktifkan → tidak minta PIN (11H)
await page.reload()
await page.locator('main').waitFor()
check('muat ulang dalam sesi yang terbuka → tidak minta PIN lagi (11H)', !(await locked()))
await coldOpen()
await page.locator('[data-lock-screen]').waitFor()
check('buka aplikasi → layar kunci, Beranda belum dirender', (await page.locator('main').count()) === 0)
await page.locator('[data-lock-greeting]').waitFor()
check('sapaan di layar kunci: "Hi, Ayah Lari" + inisial AL (11G)', (await page.locator('[data-lock-greeting]').innerText()) === 'Hi, Ayah Lari' && /AL/.test(await page.locator('[data-lock-hello]').innerText()))
await page.waitForTimeout(250)
await page.screenshot({ path: `${outDir}/layar-kunci.png` })
await page.waitForTimeout(1500)
check('sidik jari tidak dikenali → tetap terkunci, PIN tetap bisa dipakai', (await locked()) && !(await page.locator('[data-lock-screen] [data-pin-key="1"]').isDisabled()))
await pin('000000')
check('PIN salah → pesan + tetap terkunci', (await locked()) && /PIN salah/.test(await page.locator('[data-lock-screen] [data-pin-error]').innerText()))
await page.evaluate(() => {
  window.__fade = false
  new MutationObserver(() => { if (document.querySelector('[data-lock-screen="leaving"].lock-out')) window.__fade = true }).observe(document.body, { childList: true, subtree: true, attributes: true })
})
await pin('271828')
await page.locator('main').waitFor()
check('PIN benar → terbuka', !(await locked()))
await page.waitForFunction(() => !document.querySelector('[data-lock-screen]'), null, { timeout: 3000 })
check('layar kunci memudar lalu hilang (11G)', await page.evaluate(() => window.__fade))
await page.reload()
await page.locator('main').waitFor()
await page.waitForTimeout(300)
check('setelah dibuka, tarik-untuk-refresh / muat ulang → tetap terbuka (11H)', !(await locked()))

// 4) kunci otomatis setelah 1 menit di latar belakang; isi tetap terpasang
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-card="on"]').waitFor()
await background(30_000)
check('ditinggal 30 detik → tidak terkunci', !(await locked()))
// sensor kali ini mengenali jari: layar kunci langsung meminta sidik jari dan terbuka sendiri
await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true })
await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId, enabled: true })
await page.evaluate(() => {
  window.__sawLock = false
  new MutationObserver(() => { if (document.querySelector('[data-lock-screen]')) window.__sawLock = true }).observe(document.body, { childList: true, subtree: true })
})
await background(61_000)
check('ditinggal > 1 menit → terkunci lagi', await page.evaluate(() => window.__sawLock))
await page.waitForFunction(() => !document.querySelector('[data-lock-screen]'), null, { timeout: 10_000 })
check('sidik jari benar → terbuka otomatis, isi (form Setelan) tetap terpasang', !(await locked()) && (await page.locator('[data-applock-card="on"]').count()) === 1)

// 5) Kunci sekarang + jeda setelah 5× salah
await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false })
await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId, enabled: false })
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-now]').click()
check('Kunci sekarang → terkunci', await locked())
check('isi aplikasi tetap terpasang tapi inert di bawah layar kunci', (await page.locator('[inert] main').count()) === 1)
for (let i = 0; i < 5; i++) {
  await pin('111112')
  await page.waitForTimeout(200)
}
check('5× salah → dijeda', /Coba lagi dalam \d+ detik/.test(await page.locator('[data-lock-screen] [data-pin-error]').innerText()) && (await page.locator('[data-lock-screen] [data-pin-key="1"]').isDisabled()))
await page.reload()
await page.locator('[data-lock-screen]').waitFor()
await page.waitForTimeout(1500)
check('muat ulang tidak menghapus jeda', await page.locator('[data-lock-screen] [data-pin-key="1"]').isDisabled())
t += 31_000
await page.clock.setFixedTime(new Date(t))
await page.reload()
await page.locator('[data-lock-screen]').waitFor()
await page.waitForTimeout(1500)
await pin('271828')
await page.locator('main').waitFor()
check('setelah jeda habis, PIN benar → terbuka', !(await locked()))

// 6) tautan Keluarga dibuka saat terkunci → diproses setelah buka kunci
const link = `${BASE}/#dashboard/family/RAF1${Buffer.from(JSON.stringify([1, 'Bunda00001', 'Bunda', '2026-12-18', [10, 20], [3, null, null, null, null, null, null], 0, 3, [null, null], [null, null], '2026-12-14'])).toString('base64url')}`
await coldOpen(link)
await page.locator('[data-lock-screen]').waitFor()
await page.waitForTimeout(1500)
check('tautan Keluarga saat terkunci: belum diproses', (await page.locator('[data-family-outcome]').count()) === 0)
await pin('271828')
await page.locator('[data-family-outcome]').waitFor()
check('setelah buka kunci: tautan diproses', (await page.locator('[data-family-outcome]').getAttribute('data-family-outcome')) === 'added')

// 7) ganti PIN, matikan kunci
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-change]').click()
await pin('999999')
check('ganti PIN: PIN lama salah ditolak', /PIN salah/.test(await page.locator('[data-applock-card] [data-pin-error]').innerText()))
await pin('271828')
await page.getByText('PIN baru (6 angka)').waitFor()
await pin('314159')
await page.getByText('Ulangi PIN').waitFor()
await pin('314159')
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-msg]').waitFor()
check('PIN diganti', /PIN diganti/.test(await page.locator('[data-applock-msg]').innerText()))
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-off]').click()
await pin('314159')
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-card="off"]').waitFor()
await page.reload()
await page.locator('main').waitFor()
check('kunci dimatikan → buka tanpa PIN', !(await locked()))

// 8) lupa PIN → hapus semua data
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-enable]').click()
await pin('271828')
await page.getByText('Ulangi PIN').waitFor()
await pin('271828')
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-card="on"]').waitFor()
await coldOpen()
await page.locator('[data-lock-screen]').waitFor()
await page.locator('[data-lock-forgot]').click()
check('lupa PIN: tombol hapus nonaktif sebelum ketik HAPUS', await page.locator('[data-lock-wipe]').isDisabled())
await page.locator('[data-lock-wipe-input]').fill('HAPUS')
await page.locator('[data-lock-wipe]').click()
await page.waitForLoadState('load')
await page.locator('main').waitFor()
check('lupa PIN → data dihapus, kunci hilang, aplikasi terbuka', !(await locked()))
await page.setViewportSize({ width: 360, height: 640 })
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-enable]').click()
await pin('271828')
await page.getByText('Ulangi PIN').waitFor()
await pin('271828')
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-applock-card="on"]').waitFor()
await coldOpen()
await page.locator('[data-lock-screen]').waitFor()
check('360×640: papan PIN muat tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} lulus`)
process.exit(failed ? 1 : 0)
