/**
 * Uji end-to-end pergantian tahun (31 Des → Jan) — Pixel 7, data sintetis, tanpa data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/pergantiantahun-test.mjs
 */
import { createRequire } from 'node:module'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const errors = []
const at = (page, date) => page.clock.setFixedTime(new Date(`${date}T07:00:00+07:00`))
const put = (page, stores) => page.evaluate((stores) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(Object.keys(stores), 'readwrite')
    for (const [name, rows] of Object.entries(stores)) for (const row of rows) tx.objectStore(name).put(row)
    tx.oncomplete = () => { db.close(); res() }
  }
}), stores)
const act = (date, km, runType = null) => ({ id: `y-${date}`, source: 'gpx', dedupeKey: date, name: `Lari ${date}`, sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: km * 400, elapsedSec: km * 400 + 20, elevationGainM: 20, avgHr: 150, maxHr: 170, importedAt: 1, ...(runType ? { runType: { type: runType, confirmedAt: 1 } } : {}) })

/** Konteks terpisah per skenario (penyimpanan kosong). */
async function scenario(date, stores) {
  const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta' })
  await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } })
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
  await at(page, date)
  await page.goto(`${BASE}/`)
  await page.locator('[data-home-readiness]').waitFor()
  await put(page, stores)
  return page
}
async function go(page, hash, wait) {
  await page.goto(`${BASE}/${hash}`)
  await page.reload()
  await page.locator(wait).first().waitFor({ timeout: 20000 })
}
const text = async (l) => (await l.first().textContent()).replace(/\s+/g, ' ').trim()

// ---- tantangan Desember, minggu terakhirnya 28 Des – 3 Jan
const dec = ['07', '09', '14', '16', '21', '23', '28'].map((d, i) => act(`2026-12-${d}`, 5, i < 2 ? 'interval' : null))
const challenges = { '2026-12': [
  { id: 'w', kind: 'weeks', target: 4, perWeek: 2, createdAt: '2026-12-01' },
  { id: 'q', kind: 'quality', target: 2, createdAt: '2026-12-01' },
] }
async function challengeWeek() {
  const a = await scenario('2027-01-01', { activities: dec, settings: [{ id: 'challenges', key: 'challenges', value: challenges }] })
  const week = a.locator('[data-challenge-month="2026-12"] [data-challenge-past="weeks"]')
  await go(a, '#runs/progress/tantangan', '[data-challenge-month="2026-12"]')
  check('1 Jan: minggu terakhir masih berjalan', /Berjalan/.test(await text(week)), await text(week))
  await put(a, { activities: [act('2027-01-02', 5)] })
  await at(a, '2027-01-02')
  await go(a, '#runs/progress/tantangan', '[data-challenge-month="2026-12"]')
  check('lari 2 Jan melengkapi minggu 28 Des', /Tercapai/.test(await text(week)) && /tercapai 2 Jan/.test(await text(week)), await text(week))
  await go(a, '#runs/progress/rapor', '[data-rapor="2026-12"] dl, [data-rapor="2026-12"] section')
  const rapor = await text(a.locator('[data-rapor="2026-12"]'))
  check('Rapor Des: tantangan interval/tempo sama dengan halaman Tantangan', /2\/2 sesi/.test(rapor), rapor.match(/.{0,25}interval\/tempo.{0,60}/)?.[0])
  await a.context().close()
}

// ---- halaman utama di 1 & 2 Jan: tidak ada angka/tanggal rusak
const PAGES = [['', '[data-home-readiness]'], ['#runs/history', 'main'], ['#runs/progress/monthly', 'main'], ['#runs/progress/volume', 'main'], ['#runs/progress/rekap', '[data-rekap-km]'], ['#training/plan', 'main']]
async function pagesOn(date) {
  const a = await scenario(date, { activities: dec, settings: [{ id: 'challenges', key: 'challenges', value: challenges }] })
  for (const [hash, wait] of PAGES) {
    await go(a, hash, wait)
    await a.waitForTimeout(250)
    const bad = (await a.locator('body').innerText()).match(/.{0,30}(NaN|undefined|Invalid Date|Infinity).{0,30}/)
    check(`${date} ${hash || 'Beranda'}: tanpa angka rusak`, !bad, bad?.[0])
  }
  await a.context().close()
}

// ---- pengguna baru: lari pertama di Januari, tidak ada lari tahun lalu
async function newRunner() {
  const b = await scenario('2027-01-02', { activities: [act('2027-01-02', 5)] })
  await go(b, '#runs/progress/rekap', '[data-rekap-empty], [data-rekap-km]')
  const next = b.locator('[data-rekap-next]')
  if (await next.isEnabled()) await next.click()
  check('lari pertama di Januari: rekap 2027 bisa dibuka', await b.locator('[data-rekap="2027"] [data-rekap-km]').waitFor({ timeout: 5000 }).then(() => true, () => false))
  await b.context().close()
}

// ---- membuka rekap di tengah tahun tidak menghilangkan ajakan akhir tahun
async function rekapChip() {
  const c = await scenario('2026-06-10', { activities: [act('2026-06-01', 5)] })
  await go(c, '#runs/progress/rekap', '[data-rekap-km]')
  await c.waitForTimeout(300)
  await at(c, '2026-12-31')
  await go(c, '', '[data-home-readiness]')
  await c.waitForTimeout(300)
  check('rekap dibuka Juni: chip tetap muncul 31 Des', (await c.locator('[data-home-rekap="2026"]').count()) === 1)
  await go(c, '#runs/progress/rekap', '[data-rekap-km]')
  await c.waitForTimeout(300)
  await go(c, '', '[data-home-readiness]')
  await c.waitForTimeout(300)
  check('dibuka 31 Des: chip hilang', (await c.locator('[data-home-rekap]').count()) === 0)
  await c.context().close()
}

// skenario saling bebas (konteks sendiri-sendiri) → paralel
await Promise.all([challengeWeek(), newRunner(), rekapChip(), ...['2026-12-31', '2027-01-01', '2027-01-02'].map(pagesOn)])

check('tanpa error konsol', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const pass = results.filter(Boolean).length
console.log(`\n${pass}/${results.length} lulus`)
process.exit(pass === results.length ? 0 : 1)
