// 0.11.47: pemula & iPhone. Data sintetis, jam dipatok. iPhone ditiru lewat Chromium (bukan Safari asli).
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const out = process.argv[2] ?? 'pemula-out'
mkdirSync(out, { recursive: true })
let gagal = 0
const check = (n, ok, info = '') => { if (!ok) gagal++; console.log(`${ok ? '✓' : '✗'} ${n}${info ? ` — ${info}` : ''}`) }
const br = await chromium.launch()
const errs = []
const buka = async (device) => {
  const cx = await br.newContext({ ...devices[device], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
  const p = await cx.newPage()
  p.on('pageerror', (e) => errs.push(e.message))
  await p.clock.setFixedTime(new Date('2027-01-04T09:30:00+07:00'))
  await p.goto(`${BASE}/`)
  await p.waitForTimeout(700)
  return p
}
const ke = async (p, h) => { await p.goto(`${BASE}/#${h}`); await p.reload(); await p.waitForTimeout(700) }
const teks = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ')
/** 24 lari santai 8:00–8:20/km, HR 152 (tertinggi 156) */
const isi = (p, maxHr) => p.evaluate((maxHr) => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result, tx = db.transaction(['activities', 'activityStreams', 'settings'], 'readwrite')
    if (maxHr) tx.objectStore('settings').put({ id: 'physio', key: 'physio', value: { maxHr, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null } })
    let n = 0
    for (let w = 7; w >= 0; w--) for (const off of [1, 3, 6]) {
      const date = new Date(Date.parse('2027-01-04T00:00:00Z') + (off - (w + 1) * 7) * 864e5).toISOString().slice(0, 10)
      const min = off === 6 ? 42 : 28, pace = off === 6 ? 500 : 480, t = [0], d = [0], hr = [140], cad = [158], moving = [true]
      for (let k = 0; k < min * 60; k++) { t.push(k + 1); d.push(d.at(-1) + 1000 / pace); hr.push(k < 300 ? 130 + k / 15 : 152); cad.push(158); moving.push(true) }
      const id = `i${n++}`, startTime = Date.parse(`${date}T06:00:00+07:00`), sec = t.at(-1)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: id, name: 'Outdoor running', sport: 'run', sportRaw: 'running', startTime, date, distanceKm: Math.round(d.at(-1)) / 1000, movingSec: sec, elapsedSec: sec, elevationGainM: 5, avgHr: 150, maxHr: 156, importedAt: 1, checkedAt: 1 })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: id, startTime, t, d, moving, ele: null, hr, cad, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    tx.oncomplete = () => { db.close(); res() }
  }
}), maxHr)
const program = async (p, nama) => {
  await ke(p, 'training/plan')
  await p.locator('[data-quick-programs] button', { hasText: nama }).click()
  await p.waitForTimeout(900)
  const coach = await teks(p)
  await p.getByRole('button', { name: /^Simpan program/ }).last().click()
  await p.waitForTimeout(900)
  const ws = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const g = r.result.transaction('planWorkouts').objectStore('planWorkouts').getAll(); g.onsuccess = () => { r.result.close(); res(g.result.filter((w) => w.kind !== 'strength').sort((a, b) => a.date.localeCompare(b.date))) } } }))
  return { coach, ws }
}
const z5 = async (p) => { await ke(p, 'dashboard'); return Number((await teks(p)).match(/Z5 (\d+)%/)?.[1]) }

// 1) iPhone, data kosong
const ip = await buka('iPhone SE')
await ke(ip, 'runs')
check('iPhone: petunjuk pasang di Lari (data kosong)', /Tambah ke Layar Utama/.test(await teks(ip)))
check('iPhone: pilih file tanpa batas jenis', (await ip.getByTestId('activity-input').getAttribute('accept')) === null)
await ip.screenshot({ path: `${out}/pasang.png` })
await ke(ip, 'settings')
check('iPhone: petunjuk pasang di Setelan, tanpa teks Chrome', (await ip.locator('[data-ios-install]').count()) === 1 && !/Chrome/.test(await ip.locator('[data-settings-status]').innerText()))
await ke(ip, 'dashboard')
check('Beranda tidak ditambahi petunjuk', (await ip.locator('[data-ios-install]').count()) === 0)
const nol = await program(ip, '10K')
const w1 = nol.ws.slice(0, 3)
check('dari nol: minggu 1 tanpa tes & tanpa sesi > 5 km', w1.every((w) => w.distanceKm <= 5 && !/^Tes/.test(w.title)), w1.map((w) => `${w.title} ${w.distanceKm}`).join(', '))
check('dari nol: coach tidak menyarankan uji di minggu 1', !/disarankan uji 5 km di minggu 1/.test(nol.coach) && /patokan awal/.test(nol.coach))
check('dari nol: target 8:30/km', /Target 8:30\/km/.test(nol.coach))
await ip.context().close()

// 2) iPhone, pemula dengan riwayat lari santai
for (const maxHr of [null, 184]) {
  const p = await buka('iPhone SE')
  await isi(p, maxHr)
  const n = maxHr ? 'HR maks 184' : 'HR maks kosong'
  const a = await z5(p)
  check(`${n}: lari santai bukan Z5`, a <= 5, `Z5 ${a}%`)
  const { ws } = await program(p, '10K')
  check(`${n}: program tanpa pace dari lari santai`, ws.slice(0, 4).every((w) => w.paceSec === null))
  const b = await z5(p)
  check(`${n}: tetap benar sesudah program dibuat`, b <= 5, `Z5 ${b}%`)
  await ke(p, 'runs/progress')
  const t = await teks(p)
  check(`${n}: VDOT/prediksi tidak berlabel keyakinan tinggi`, !/keyakinan tinggi/.test(t))
  check(`${n}: menu Widget Android tidak ada di iPhone`, !/Widget Android/.test(t))
  if (!maxHr) {
    await ke(p, 'runs/progress/physio')
    check('Fisiologi: HR maks ditandai perkiraan', /188[^]*perkiraan · tercatat 156/.test(await teks(p)))
    await p.screenshot({ path: `${out}/fisiologi.png`, fullPage: true })
    // huruf 16px dipaksa (aturan @supports hanya aktif di Safari): halaman berisian tidak boleh melebar
    for (const h of ['training/plan', 'settings', 'health', 'training/race', 'runs/progress/physio', 'history']) {
      await ke(p, h)
      await p.addStyleTag({ content: "input:not([type='checkbox'],[type='radio'],[type='range']),select,textarea{font-size:16px !important}" })
      const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      check(`huruf 16px: ${h} tidak melebar`, w <= 1, `${w}px`)
    }
  }
  await p.context().close()
}

// 3) Android tidak berubah
const an = await buka('Pixel 7')
await ke(an, 'runs')
check('Android: tanpa petunjuk iPhone, jenis file tetap dibatasi', (await an.locator('[data-ios-install]').count()) === 0 && /\.gpx/.test((await an.getByTestId('activity-input').getAttribute('accept')) ?? ''))
await isi(an, 184)
await ke(an, 'runs/progress')
check('Android: menu Widget Android tetap ada', /Widget Android/.test(await teks(an)))
check('tanpa error halaman', errs.length === 0, errs.join(' | '))
await br.close()
console.log(gagal ? `${gagal} GAGAL` : 'SEMUA LOLOS')
process.exit(gagal ? 1 : 0)
