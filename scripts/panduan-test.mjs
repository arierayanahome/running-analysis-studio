// 0.11.48: panduan awal, catatan haid, bunyi timer istirahat & layar tetap menyala. Data sintetis.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const out = process.argv[2] ?? 'panduan-out'
mkdirSync(out, { recursive: true })
let gagal = 0
const check = (n, ok, info = '') => { if (!ok) gagal++; console.log(`${ok ? '✓' : '✗'} ${n}${info ? ` — ${info}` : ''}`) }
const br = await chromium.launch()
const cx = await br.newContext({ ...devices['iPhone SE'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await cx.addInitScript(() => {
  window.__osc = 0; window.__vib = 0; window.__wake = 0
  const o = AudioContext.prototype.createOscillator
  AudioContext.prototype.createOscillator = function () { window.__osc++; return o.call(this) }
  navigator.vibrate = () => { window.__vib++; return true }
  Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { window.__wake++; return { release: async () => { window.__wake-- } } } } })
})
const p = await cx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
const ke = async (h) => { await p.goto(`${BASE}/#${h}`); await p.reload(); await p.waitForTimeout(700) }
const db = (fn, arg) => p.evaluate(([src, a]) => new Promise((res) => { const r = indexedDB.open('running-analysis-studio'); r.onsuccess = () => Promise.resolve(new Function('db', 'a', `return (${src})(db, a)`)(r.result, a)).then((v) => { r.result.close(); res(v) }) }), [fn.toString(), arg])
const put = (rows) => db((d, rows) => new Promise((res) => { const tx = d.transaction([...new Set(rows.map((r) => r[0]))], 'readwrite'); rows.forEach(([s, v]) => tx.objectStore(s).put(v)); tx.oncomplete = () => res() }), rows)
const all = (s) => db((d, s) => new Promise((res) => { d.transaction(s).objectStore(s).getAll().onsuccess = (e) => res(e.target.result) }), s)
const guide = p.locator('[data-first-steps]')
const run = (i, date) => ['activities', { id: `r${i}`, source: 'gpx', dedupeKey: `r${i}`, name: 'Lari', sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 4, movingSec: 1900, elapsedSec: 1900, elevationGainM: 0, avgHr: 145, maxHr: 160, importedAt: 1, checkedAt: 1 }]
const hari = (n) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10)

await ke('runs')
check('data kosong: panduan 0/5 di Lari', (await guide.getAttribute('data-first-steps')) === '0/5')
await p.screenshot({ path: `${out}/panduan.png`, fullPage: true })
await ke('dashboard')
check('Beranda tidak ditambahi panduan', (await guide.count()) === 0)
await ke('runs')
await p.locator('[data-step="profile"] a').click()
await p.locator('[data-profile-form]').waitFor()
check('langkah profil membuka formulir profil', await p.locator('[data-profile-name]').isVisible())
await put([['settings', { id: 'profileName', key: 'profileName', value: 'Sari' }], ['settings', { id: 'profileBody', key: 'profileBody', value: { birthDate: '1990-05-05', sex: 'L' } }], run(1, hari(-2))])
await ke('runs')
check('profil & lari pertama tercentang', (await guide.getAttribute('data-first-steps')) === '2/5' && (await p.locator('[data-step="import"][data-done]').count()) === 1)
await p.locator('[data-step="maxhr"] a').click()
await p.waitForTimeout(600)
check('langkah HR maks ke Profil fisiologis', /physio/.test(p.url()))
await ke('runs')
await p.locator('[data-first-steps-close]').click()
await guide.waitFor({ state: 'detached' })
await ke('settings')
check('ditutup: tidak muncul lagi, termasuk di Setelan', (await guide.count()) === 0)
await db((d) => new Promise((res) => { const tx = d.transaction('settings', 'readwrite'); tx.objectStore('settings').delete('firstStepsDismissed'); tx.oncomplete = () => res() }))
await put(Array.from({ length: 10 }, (_, i) => run(i, hari(-i - 1))))
await ke('settings')
check('pengguna lama (≥ 10 lari): panduan tidak muncul', (await guide.count()) === 0)

// ---- haid ----
const bukaCheckin = async () => { await ke('dashboard/checkin'); await p.locator('[data-checkin-form]').waitFor() }
await bukaCheckin()
check('profil laki-laki: kolom haid tidak ada', (await p.locator('[data-checkin-haid]').count()) === 0)
await put([['settings', { id: 'profileBody', key: 'profileBody', value: { birthDate: '1990-05-05', sex: 'P' } }]])
await bukaCheckin()
await p.locator('[data-checkin-haid] input').check()
await p.screenshot({ path: `${out}/haid.png` })
await p.getByRole('button', { name: 'Simpan check-in' }).click()
await p.locator('[data-checkin-form]').waitFor({ state: 'detached' })
check('haid tersimpan', (await all('checkins')).some((c) => c.haid === true))
await put(Array.from({ length: 30 }, (_, i) => ['checkins', { id: `checkin-${hari(-i - 1)}`, date: hari(-i - 1), sleepHours: 7, rhr: 60 + (i % 3), hrv: 45 + (i % 4), sleepQuality: null, fatigue: null, soreness: null, pain: [], notes: '', createdAt: 1, updatedAt: 1 }]))
await ke('runs/progress/checkin')
check('tren: catatan & titik haid tampil', /Haid hari ke-1/.test(await p.locator('[data-trend-cycle]').innerText()) && (await p.locator('[data-trend-haid]').count()) === 1)
await p.screenshot({ path: `${out}/tren.png`, fullPage: true })

// ---- timer istirahat (sesi dengan istirahat 2 detik) ----
await put([['strengthSessions', { id: 's1', date: hari(0), name: 'Tes', templateId: null, startedAt: Date.now(), finishedAt: null, rpe: null, notes: '', entries: [{ exerciseId: 'calf-raise', target: { sets: 2, range: [8, 12], restSec: 2 }, sets: [{ side: null, reps: 10, weightKg: null, seconds: null, done: false }, { side: null, reps: 10, weightKg: null, seconds: null, done: false }] }] }]])
await ke('training/strength')
if (!(await p.locator('[data-session-runner]').count())) await p.getByRole('button', { name: /Lanjutkan/ }).first().click()
await p.locator('[data-session-runner]').waitFor()
await p.waitForTimeout(300)
check('layar tetap menyala selama sesi', (await p.evaluate(() => window.__wake)) === 1)
const centang = () => p.locator('[data-session-runner] button[aria-label^="Selesai"][aria-pressed]').first().click()
await centang()
await p.getByRole('timer').waitFor()
await p.screenshot({ path: `${out}/timer.png` })
check('belum bunyi sebelum waktunya', (await p.evaluate(() => window.__osc)) === 0)
await p.waitForTimeout(4800)
const r1 = await p.evaluate(() => [window.__osc, window.__vib])
check('bunyi & getar sekali saat istirahat habis (tidak berulang)', r1[0] === 2 && r1[1] === 1, r1.join('/'))
await p.locator('[data-rest-sound]').click()
check('bunyi bisa dimatikan & diingat', (await p.locator('[data-rest-sound]').getAttribute('data-rest-sound')) === 'off' && (await p.evaluate(() => localStorage.getItem('rt40-rest-sound'))) === 'off')
await ke('runs')
check('keluar sesi: layar boleh mati lagi', (await p.evaluate(() => window.__wake)) === 0)
check('tanpa error halaman', errs.length === 0, errs.join(' | '))
await br.close()
console.log(gagal ? `${gagal} GAGAL` : 'SEMUA LOLOS')
process.exit(gagal ? 1 : 0)
