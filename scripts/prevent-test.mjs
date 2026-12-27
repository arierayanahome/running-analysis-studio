/**
 * Uji end-to-end program pencegahan (v0.10.51): Latihan › Strength › Program pencegahan (4 template, catatan
 * "bukan pengobatan"), library 46 latihan berilustrasi, mulai sesi dari template, dan saran dari detail cedera.
 * Data cedera SINTETIS. Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/prevent-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { startTemplate } from './lib/plan.mjs'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/prevent'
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
await page.clock.setFixedTime(new Date('2026-12-23T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))

await page.goto(`${BASE}/#training/strength`)
const prev = page.locator('[data-prevention]')
await prev.waitFor()
const names = await prev.locator('[data-template]').evaluateAll((e) => e.map((x) => x.getAttribute('data-template')))
check('4 program pencegahan', names.join(',') === 'prevent-shin,prevent-ankle,prevent-knee,prevent-achilles', names.join(','))
const txt = await prev.innerText()
check('nama & ilustrasi area tampil (14O: kartu 2×2)', /Cegah shin splint/.test(txt) && /Ankle stabil/.test(txt) && /Lutut pelari/.test(txt) && /Achilles & telapak/.test(txt) && (await prev.locator('[data-prevent-art]').count()) === 4)
check('catatan: pencegahan, bukan pengobatan', /bukan pengobatan/.test(await page.locator('[data-prevention-note]').innerText()))
await page.locator('[data-template-picker-open]').click()
await page.locator('[data-templates]').waitFor()
check('template biasa tetap 16', (await page.locator('[data-templates] li').count()) === 16)
await page.getByRole('button', { name: 'Tutup detail' }).click()
check('library 46 latihan', /Library latihan \(46\)/i.test(await page.locator('main').innerText()))
await page.locator('[data-library-search]').fill('heel drop')
check('cari latihan baru di library', /Heel drop eksentrik/.test(await page.locator('[data-library]').innerText()))
await page.locator('[data-library-search]').fill('')
await page.locator('[data-prevention]').screenshot({ path: `${outDir}/prevention.png` })

// mulai sesi Cegah shin splint
await startTemplate(page, 'prevent-shin')
await page.getByText('Tibialis raise').first().waitFor()
const run = await page.locator('main').innerText()
check('sesi dimulai berisi latihan program', ['Tibialis raise', 'Jalan tumit', 'Inversi pergelangan', 'Soleus raise', 'Berdiri satu kaki'].every((n) => run.toLowerCase().includes(n.toLowerCase())), run.slice(0, 120))
check('ilustrasi gerakan baru tampil', (await page.locator('main svg').count()) > 0)
await page.screenshot({ path: `${outDir}/session.png`, fullPage: true })

// detail cedera: saran program dari area
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['injuries', 'strengthSessions'], 'readwrite')
    tx.objectStore('strengthSessions').clear()
    tx.objectStore('injuries').put({ id: 'inj-shin', area: 'shin', side: 'L', label: '', startDate: '2026-12-01', recoveredDate: null, notes: '', createdAt: 1, updatedAt: 1 })
    tx.objectStore('injuries').put({ id: 'inj-foot', area: 'foot', side: 'R', label: '', startDate: '2026-10-01', recoveredDate: '2026-11-01', notes: '', createdAt: 1, updatedAt: 1 })
    tx.objectStore('injuries').put({ id: 'inj-back', area: 'lower-back', side: null, label: '', startDate: '2026-09-01', recoveredDate: '2026-09-20', notes: '', createdAt: 1, updatedAt: 1 })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/#health/injury/inj-shin`)
await page.reload()
await page.locator('[data-injury-detail="inj-shin"]').waitFor()
const shinLinks = await page.locator('[data-injury-prevention-link]').evaluateAll((e) => e.map((x) => x.getAttribute('data-injury-prevention-link')))
check('cedera tulang kering → Cegah shin splint', shinLinks.join(',') === 'prevent-shin', shinLinks.join(','))
check('cedera aktif: mulai hanya bila dokter/fisio mengizinkan', /dokter\/fisio mengizinkan/.test(await page.locator('[data-injury-prevention-note]').innerText()))
await page.locator('[data-injury-detail]').screenshot({ path: `${outDir}/injury.png` })

await page.goto(`${BASE}/#health/injury/inj-foot`)
await page.locator('[data-injury-detail="inj-foot"]').waitFor()
const footLinks = await page.locator('[data-injury-prevention-link]').evaluateAll((e) => e.map((x) => x.getAttribute('data-injury-prevention-link')))
check('telapak kaki (pulih) → Ankle stabil & Achilles & telapak', footLinks.join(',') === 'prevent-ankle,prevent-achilles', footLinks.join(','))
check('cedera pulih: catatan mulai ringan', /Mulai ringan/.test(await page.locator('[data-injury-prevention-note]').innerText()))

await page.goto(`${BASE}/#health/injury/inj-back`)
await page.locator('[data-injury-detail="inj-back"]').waitFor()
check('punggung bawah: tidak ada saran (tidak dipaksakan)', (await page.locator('[data-injury-prevention]').count()) === 0)

// tautan dari cedera → Strength, program disorot
await page.goto(`${BASE}/#health/injury/inj-foot`)
await page.locator('[data-injury-detail="inj-foot"]').waitFor()
await page.locator('[data-injury-prevention-link="prevent-achilles"]').click()
await page.locator('[data-template-focused="1"]').waitFor()
check('tautan membuka Strength & menyorot program', (await page.locator('[data-template-focused="1"]').getAttribute('data-template')) === 'prevent-achilles' && page.url().endsWith('#training/strength/prevent/prevent-achilles'))

check('tanpa error halaman', errors.length === 0, errors.join(' | ').slice(0, 300))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
