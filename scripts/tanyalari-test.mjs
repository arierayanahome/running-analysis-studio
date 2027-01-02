// 0.11.50: Tanya AI dari detail lari & contoh pertanyaan ikut kondisi. API Anthropic ditiru; data sintetis.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const out = process.argv[2] ?? 'tanyalari-out'
mkdirSync(out, { recursive: true })
let gagal = 0
const check = (n, ok, info = '') => { if (!ok) gagal++; console.log(`${ok ? '✓' : '✗'} ${n}${info ? ` — ${info}` : ''}`) }
const br = await chromium.launch()
const cx = await br.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
const p = await cx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.clock.setFixedTime(new Date('2027-01-04T09:30:00+07:00'))
const reqs = []
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' }
await cx.route('https://api.anthropic.com/**', (r) => {
  if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
  const b = JSON.parse(r.request().postData())
  reqs.push(b)
  const ev = [['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 3000, output_tokens: 1 } } }], ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Pace-nya **rata**.' } }], ['content_block_stop', { index: 0 }], ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 50 } }], ['message_stop', {}]]
  return r.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/event-stream' }, body: ev.map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`).join('') })
})
const ke = async (h) => { await p.goto(`${BASE}/#${h}`); await p.reload(); await p.waitForTimeout(900) }
const sys = (r) => r.system.map((s) => s.text).join('\n')
const data = (r) => JSON.parse(sys(r).match(/<data_latihan>\n([\s\S]*?)\n<\/data_latihan>/)[1])
const jawab = async (n) => { for (let i = 0; i < 50 && reqs.length < n; i++) await p.waitForTimeout(100); await p.locator('[data-coach-streaming]').waitFor({ state: 'detached' }) }
await p.goto(`${BASE}/`); await p.waitForTimeout(700)
await p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result, tx = db.transaction(['activities', 'activityStreams', 'settings'], 'readwrite')
    tx.objectStore('settings').put({ id: 'profileBody', key: 'profileBody', value: { birthDate: '1991-06-10', sex: 'P' } })
    for (let i = 0; i < 12; i++) {
      const date = new Date(Date.parse('2027-01-04T00:00:00Z') - i * 3 * 864e5).toISOString().slice(0, 10), n = 1800, id = `r${i}`, startTime = Date.parse(`${date}T06:00:00+07:00`), t = Array.from({ length: n }, (_, k) => k)
      tx.objectStore('activities').put({ id, source: 'gpx', dedupeKey: id, name: 'Lari Komplek Rahasia', sport: 'run', sportRaw: 'running', startTime, date, distanceKm: 4, movingSec: n, elapsedSec: n, elevationGainM: 0, avgHr: 145, maxHr: 158, importedAt: 1, checkedAt: 1 })
      tx.objectStore('activityStreams').put({ activityId: id, version: 1, source: 'gpx', fileName: id, startTime, t, d: t.map((k) => k / 0.45), moving: t.map(() => true), ele: null, hr: t.map(() => 145), cad: t.map(() => 165), quality: { points: n, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 })
    }
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await ke('runs/r10')
check('Tanya AI belum aktif: tombol tidak tampil di detail lari', (await p.locator('[data-run-ask]').count()) === 0)
await p.evaluate(() => { localStorage.setItem('rt40-coach', JSON.stringify({ enabled: true, consentAt: 1, model: 'claude-opus-5-6', memoryAsked: true })); localStorage.setItem('rt40-coach-key', 'sk-ant-api03-TESTONLY-abcdefghijklmnop') })
await ke('runs/r10')
if (!(await p.locator('[data-run-ask]').count())) console.log('kunci store:', await p.evaluate(() => JSON.stringify(Object.keys(localStorage))))
await p.screenshot({ path: `${out}/detail.png` })
await p.locator('[data-run-ask]').click()
await p.locator('[data-coach-focus="r10"]').waitFor()
await p.waitForTimeout(400)
await p.screenshot({ path: `${out}/chat.png` })
check('membuka chat tidak langsung mengirim (tanpa biaya)', reqs.length === 0)
check('penanda lari: tanggal & jarak', /Membahas lari 5 Des 2026 · 4 km/.test(await p.locator('[data-coach-focus]').innerText()))
await p.locator('[data-coach-suggest]').first().click()
await jawab(1)
const d1 = data(reqs[0])
check('lari lama dikirim lengkap: split & waktu per zona', d1.lari_dibahas?.tanggal === '2026-12-05' && d1.lari_dibahas.split_per_km.length >= 4 && d1.lari_dibahas.menit_per_zona_hr.length === 5, JSON.stringify(d1.lari_dibahas?.menit_per_zona_hr))
check('pertanyaan membawa penanda lari', /^\[Tentang lari 5 Des 2026 · 4 km\] /.test(reqs[0].messages.at(-1).content))
check('tanpa nama aktivitas, tanggal lahir, atau umur tetap', !/Rahasia|1991|40 tahun|pola_40/.test(JSON.stringify(reqs[0])))
await p.locator('[data-coach-input]').fill('Terus cadence-nya?')
await p.locator('[data-coach-send]').click()
await jawab(2)
check('pertanyaan ketikan juga tentang lari itu; obrolan lama tidak berubah', reqs[1].messages.length === 3 && reqs[1].messages[0].content === reqs[0].messages[0].content && /^\[Tentang /.test(reqs[1].messages[2].content))
await p.screenshot({ path: `${out}/jawab.png` })
await p.locator('[data-coach-preview-open]').click()
await p.locator('[data-coach-summary]').waitFor()
check('"Data yang dikirim" menyebut lari yang dibahas', /Lari yang dibahas/.test(await p.locator('[data-coach-summary]').innerText()))
await p.keyboard.press('Escape')
await p.locator('[data-coach-focus-close]').click()
await p.locator('[data-coach-focus]').waitFor({ state: 'detached' })
await p.waitForTimeout(400)
const chips = await p.locator('[data-coach-chip]').allInnerTexts()
check('penanda ditutup: contoh ikut kondisi (baru lari hari ini)', chips[0] === 'Gimana lari tadi?', chips.join(' | '))
await p.locator('[data-coach-chip]').nth(1).click()
await jawab(3)
check('pertanyaan umum: tanpa lari_dibahas', !('lari_dibahas' in data(reqs[2])) && !/^\[Tentang/.test(reqs[2].messages.at(-1).content))
await ke('coach/run/tidak-ada')
check('lari sudah dihapus: chat tetap terbuka tanpa penanda', (await p.locator('[data-coach-input]').count()) === 1 && (await p.locator('[data-coach-focus]').count()) === 0)
check('tanpa error halaman', errs.length === 0, errs.join(' | '))
await br.close()
console.log(gagal ? `${gagal} GAGAL` : 'SEMUA LOLOS')
process.exit(gagal ? 1 : 0)
