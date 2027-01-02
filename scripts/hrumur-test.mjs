// 0.11.49: HR maks dari umur di Profil fisiologis, form, zona lari, dan isian manual. Data sintetis.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const out = process.argv[2] ?? 'hrumur-out'
mkdirSync(out, { recursive: true })
let gagal = 0
const check = (n, ok, info = '') => { if (!ok) gagal++; console.log(`${ok ? '✓' : '✗'} ${n}${info ? ` — ${info}` : ''}`) }
const br = await chromium.launch()
const cx = await br.newContext({ ...devices['iPhone SE'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
const p = await cx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.clock.setFixedTime(new Date('2027-01-04T09:30:00+07:00'))
const ke = async (h) => { await p.goto(`${BASE}/#${h}`); await p.reload(); await p.waitForTimeout(900) }
const put = (rows) => p.evaluate((rows) => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { const tx = r.result.transaction([...new Set(rows.map((x) => x[0]))], 'readwrite'); rows.forEach(([s, v]) => tx.objectStore(s).put(v)); tx.oncomplete = () => { r.result.close(); res() } } }), rows)
const set = (key, value) => ['settings', { id: key, key, value }]
const baca = (key) => p.evaluate((key) => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => { r.result.transaction('settings').objectStore('settings').get(key).onsuccess = (e) => { r.result.close(); res(e.target.result?.value ?? null) } } }), key)
const lari = (id, date, avgHr, maxHr) => {
  const n = 1800, startTime = Date.parse(`${date}T06:00:00+07:00`), t = Array.from({ length: n }, (_, i) => i)
  return [['activities', { id, source: 'gpx', dedupeKey: id, name: 'Lari', sport: 'run', sportRaw: 'running', startTime, date, distanceKm: 3.75, movingSec: n, elapsedSec: n, elevationGainM: 0, avgHr, maxHr, importedAt: 1, checkedAt: 1 }],
    ['activityStreams', { activityId: id, version: 1, source: 'gpx', fileName: id, startTime, t, d: t.map((i) => i / 0.48), moving: t.map(() => true), ele: null, hr: t.map(() => avgHr), cad: t.map(() => 160), quality: { points: n, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 }]]
}
const fisio = async () => { await ke('runs/progress/physio'); return (await p.locator('main').innerText()).replace(/\s+/g, ' ') }
await p.goto(`${BASE}/`); await p.waitForTimeout(700)
await put([...lari('a', '2026-12-29', 138, 152), ...lari('b', '2027-01-02', 140, 156)])
let t = await fisio()
check('tanpa umur: HR maks = tertinggi tercatat (156)', /tertinggi tercatat/.test(t) && !/dari umur/.test(t))
await put([set('profileBody', { birthDate: '1991-06-10', sex: 'P' })])
t = await fisio()
check('umur 35: HR maks 184, sumber & yang tercatat ditulis', /184/.test(t) && /perkiraan dari umur · tercatat 156/.test(t) && /beda ±10 bpm/.test(t))
await p.screenshot({ path: `${out}/fisio.png`, fullPage: true })
await ke('runs/b')
t = (await p.locator('main').innerText()).replace(/\s+/g, ' ')
check('detail lari: zona memakai perkiraan dari umur', /HR maks perkiraan dari umur/.test(t))
await ke('runs/progress/physio')
await p.getByRole('button', { name: 'Ubah' }).first().click()
await p.waitForTimeout(400)
check('form: kosong → 184 (perkiraan dari umur)', /184 bpm \(perkiraan dari umur\)/.test(await p.locator('[role="dialog"]').last().innerText()))
await put([set('physio', { maxHr: 179, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null, zeppLt: null, ltSource: 'zepp', zonesManual: null })])
t = await fisio()
check('isian manual menang', /179/.test(t) && !/tiap orang bisa beda/.test(t))
check('umur tidak ikut tersimpan di setelan fisiologis', !(await baca('physio')).ageMax)
check('tanpa error halaman', errs.length === 0, errs.join(' | '))
await br.close()
console.log(gagal ? `${gagal} GAGAL` : 'SEMUA LOLOS')
process.exit(gagal ? 1 : 0)
