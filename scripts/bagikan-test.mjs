/**
 * 0.11.40: file dibagikan lewat share_target (POST yang sama dengan yang dikirim Android) → langsung diimpor; Riwayat menyiapkan bulan saat dibuka.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`. Data sintetis & fixture GPX.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const gpx = readFileSync(new URL('../tests/fixtures/gpx/zepp-easy-run.gpx', import.meta.url), 'utf8')
let gagal = 0
const check = (n, ok, info = '') => { if (!ok) gagal++; console.log(`${ok ? '✓' : '✗'} ${n}${info ? ` — ${String(info).replace(/\s+/g, ' ')}` : ''}`) }
const br = await chromium.launch()
const cx = await br.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID', serviceWorkers: 'allow' })
const p = await cx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`${BASE}/#dashboard`)
await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 })
const st = await p.evaluate(async () => (await (await fetch(document.querySelector('link[rel=manifest]').href)).json()).share_target)
check('manifest: terdaftar di menu Bagikan untuk file lari', st?.method === 'POST' && st.action.endsWith('/share-target') && st.params.files[0].accept.includes('application/gpx+xml'), st?.action)
const share = async (files) => {
  await p.evaluate(({ files, action }) => {
    const f = document.createElement('form')
    f.method = 'POST'; f.enctype = 'multipart/form-data'; f.action = action
    const i = document.createElement('input')
    i.type = 'file'; i.name = 'files'; i.multiple = true
    const dt = new DataTransfer()
    files.forEach((x) => dt.items.add(new File([x.text], x.name)))
    i.files = dt.files
    f.append(i); document.body.append(f); f.submit()
  }, { files, action: st.action })
  await p.locator('[data-import-report], [role=alert]').first().waitFor({ timeout: 15000 })
  await p.waitForTimeout(300)
  return { text: await p.locator('[data-import-report], [role=alert]').first().innerText(), hash: new URL(p.url()).hash, cache: await p.evaluate(() => caches.has('rt40-shared-files')) }
}
const a = await share([{ name: 'zepp-easy-run', text: gpx }])
check('dibagikan tanpa akhiran nama → lari masuk beserta rekamannya', /1 lari baru/.test(a.text) && /1 rekaman detail/.test(a.text), a.text.slice(0, 90))
check('titipan dihapus & alamat kembali ke #runs', !a.cache && a.hash === '#runs', a.hash)
await p.reload()
await p.locator('[data-recent]').waitFor()
check('muat ulang tidak mengimpor ulang', (await p.locator('[data-import-report], [role=alert]').count()) === 0)
const b = await share([{ name: 'zepp-easy-run.gpx', text: gpx }])
check('dibagikan dua kali → tidak dobel', /0 lari baru/.test(b.text) && /1 sudah ada/.test(b.text), b.text.slice(0, 60))
const c = await share([{ name: 'catatan.txt', text: 'bukan lari' }])
check('file bukan lari → dijelaskan, tidak merusak data', /tidak dapat dibaca/.test(c.text), c.text.slice(0, 120))
const e = await share([])
check('tanpa file → pesan jelas', /Tidak ada file yang diterima/.test(e.text), e.text)
await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('running-analysis-studio'); q.onsuccess = () => { const d = q.result, t = d.transaction('activities', 'readwrite'); for (let i = 0; i < 600; i++) { const ms = Date.UTC(2026, 10, 30) - i * 1.8 * 864e5, km = 5 + (i % 7); t.objectStore('activities').put({ id: `x${i}`, source: 'strava', dedupeKey: `x${i}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: ms, date: new Date(ms).toISOString().slice(0, 10), distanceKm: km, movingSec: km * 420, elapsedSec: km * 420, elevationGainM: 0, avgHr: 140, maxHr: 170, importedAt: 1, checkedAt: 1 }) } t.oncomplete = () => { d.close(); r() } } }))
await p.goto('about:blank')
await p.goto(`${BASE}/#runs/history`)
await p.locator('[data-month]').first().waitFor()
await p.waitForTimeout(400)
const n = () => p.locator('[data-activity]').count()
const before = await n()
const elemen = await p.evaluate(() => document.querySelectorAll('*').length)
const bulan = p.locator('[data-month]:not([open])').first()
const ym = await bulan.getAttribute('data-month')
await bulan.locator('summary').click()
await p.locator(`[data-month="${ym}"] [data-activity]`).first().waitFor()
const label = Number((await p.locator(`[data-month="${ym}"] summary`).innerText()).match(/(\d+) lari/)[1])
check('riwayat 600 lari: hanya bulan terbuka yang disiapkan', before < 40 && elemen < 2000, `${before} baris, ${elemen} elemen`)
check('bulan dibuka → semua larinya tampil', (await p.locator(`[data-month="${ym}"] [data-activity]`).count()) === label, `${ym}: ${label}`)
check('tanpa error halaman', errs.length === 0, errs.join('; '))
await br.close()
console.log(gagal ? `${gagal} gagal` : 'semua lulus')
process.exit(gagal ? 1 : 0)
