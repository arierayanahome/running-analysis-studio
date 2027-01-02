/**
 * Uji end-to-end kartu usulan jadwal Tanya AI (0.11.51) — data SINTETIS, API Anthropic DITIRU (tidak ada panggilan/kunci asli).
 * Yang diuji: jadwal baru berubah setelah Terapkan, Urungkan, Batal, peringatan, kedaluwarsa, tanpa Memori AI. Kualitas saran model TIDAK diuji.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/usulan-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/usulan'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID', acceptDownloads: true })
const page = await context.newPage()
await page.clock.install({ time: new Date('2027-01-02T07:00:00+07:00') })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

// ---------- API tiruan: antrean balasan; tiap balasan = { text?, tools? } ----------
const posts = []
let queue = []
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-expose-headers': '*' }
const sse = (events) => events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join('')
await context.route('https://api.anthropic.com/**', async (route) => {
  const req = route.request()
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
  const sent = JSON.parse(req.postData())
  posts.push(sent)
  const r = typeof queue[0] === 'function' ? queue.shift()(sent) : (queue.shift() ?? { text: 'Jawaban uji.' })
  const blocks = [{ start: { type: 'thinking', thinking: '', signature: '' }, delta: { type: 'signature_delta', signature: `sig-${posts.length}` } }]
  if (r.text) blocks.push({ start: { type: 'text', text: '' }, delta: { type: 'text_delta', text: r.text } })
  ;(r.tools ?? []).forEach((t, i) => blocks.push({ start: { type: 'tool_use', id: `toolu_${posts.length}_${i}`, name: t.name, input: {} }, delta: { type: 'input_json_delta', partial_json: JSON.stringify(t.input) } }))
  return route.fulfill({
    status: 200,
    headers: { ...CORS, 'content-type': 'text/event-stream' },
    body: sse([
      ['message_start', { message: { id: `msg_${posts.length}`, type: 'message', role: 'assistant', model: sent.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 3500, output_tokens: 1 } } }],
      ...blocks.flatMap((b, index) => [['content_block_start', { index, content_block: b.start }], ['content_block_delta', { index, delta: b.delta }], ['content_block_stop', { index }]]),
      ['message_delta', { delta: { stop_reason: r.tools ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 500 } }],
      ['message_stop', {}],
    ]),
  })
})
const ask = async (q) => {
  const n = await page.locator('[data-coach-msg="assistant"]:not([data-coach-streaming])').count()
  await page.locator('[data-coach-input]').fill(q)
  await page.locator('[data-coach-send]').click()
  await page.locator('[data-coach-msg="assistant"]:not([data-coach-streaming])').nth(n).waitFor()
  return page.locator('[data-coach-msg="assistant"]').last()
}
const sys = (p) => p.system.map((s) => s.text).join('\n')
const lastResults = (p) => p.messages.at(-1).content


// ---------- data: program aktif, Sabtu 2 Jan 2027; Memori AI mati ----------
await page.goto(`${BASE}/#settings`)
await page.locator('[data-coach-toggle]').waitFor({ state: 'attached' })
const W = (id, date, week, kind, title, distanceKm) => ({ id, planId: 'pp', date, week, phase: 'base', kind, title, distanceKm, durationMin: null, paceSec: [405, 435], effort: 'Santai', description: '', key: kind !== 'easy', strengthTemplateId: null, status: 'planned' })
const A = '2026-12-28', C = '2027-01-04'
await page.evaluate(({ plan, ws }) => new Promise((res) => {
  localStorage.setItem('rt40-coach', JSON.stringify({ enabled: true, consentAt: 5, model: 'claude-opus-5-6', memoryAsked: true }))
  localStorage.setItem('rt40-coach-key', 'sk-ant-api03-TESTONLY-abcdefghijklmnopWXYZ')
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['trainingPlans', 'planWorkouts'], 'readwrite')
    tx.objectStore('trainingPlans').put(plan)
    ws.forEach((w) => tx.objectStore('planWorkouts').put(w))
    tx.oncomplete = () => { r.result.close(); res() }
  }
}), {
  plan: { id: 'pp', status: 'active', createdAt: 1, updatedAt: 1, startDate: A, races: [{ id: 'r1', name: 'Lomba Uji', date: '2027-02-21', distanceKm: 10, targetSec: 3600, goal: 'pb' }], settings: { runDays: [2, 3, 5, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: ['hip-leg'] }, start: { weeklyKm: 24, longestKm: 8, runsPerWeek: 4, ref: { distanceKm: 5, timeSec: 1750, date: '2026-12-20' }, source: 'manual' }, evaluatedWeeks: [A], holds: [] },
  ws: [W('sab', '2027-01-02', A, 'easy', 'Easy run', 5), W('long', '2027-01-03', A, 'long', 'Long run', 8.5), W('tempo', '2027-01-06', C, 'quality', 'Tempo', 6), W('kam', '2027-01-07', C, 'easy', 'Easy run', 5), W('long2', '2027-01-10', C, 'long', 'Long run', 9)],
})
const db = () => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const q = r.result.transaction('planWorkouts').objectStore('planWorkouts').getAll(); q.onsuccess = () => { r.result.close(); res(Object.fromEntries(q.result.map((w) => [w.id, w]))) } }
}))
await page.goto(`${BASE}/#coach`)
await page.reload()
await page.locator('[data-coach-input]').waitFor()
await page.waitForTimeout(500)
const awal = JSON.stringify(await db())
const card = () => page.locator('[data-proposal]').last()
const usul2 = (input) => ({ tools: [{ name: 'usulkan_jadwal', input }] })
const usul = (...perubahan) => ({ tools: [{ name: 'usulkan_jadwal', input: { perubahan } }] })

// 1) usulan: tampil, jadwal belum berubah
queue = [usul({ id: 'long', jenis: 'easy', km: 5 }), { text: 'Tidur lo cuma 5 jam, jadi lebih aman easy pendek.' }]
await ask('Gue capek, besok enaknya gimana?')
check('alat usulan terkirim walau Memori AI mati', posts[0].tools?.length === 1 && posts[0].tools[0].name === 'usulkan_jadwal' && !/<memori>/.test(sys(posts[0])))
check('hari kosong ikut terkirim', /"hari_kosong": ?\[[^\]]*2027-01-08/.test(sys(posts[0])))
check('rencana berisi id & bisa_diubah', /"id": ?"long"/.test(sys(posts[0])) && /"bisa_diubah": ?true/.test(sys(posts[0])))
check('hasil alat: belum berubah + km dari aplikasi', /BELUM berubah/.test(JSON.stringify(lastResults(posts[1]))) && !lastResults(posts[1])[0].is_error)
const t1 = await card().innerText()
check('kartu: sebelum → sesudah, pace, total', /Long run 8,5 km/.test(t1) && /Easy run 5 km/.test(t1) && /Pace \d:\d\d–\d:\d\d/.test(t1) && /Total minggu ini 13,5 → 10 km/.test(t1), t1.replace(/\n/g, ' | '))
await page.locator('[data-proposal-apply]:enabled').waitFor()
check('jadwal BELUM berubah sebelum Terapkan', JSON.stringify(await db()) === awal)
await page.screenshot({ path: `${outDir}/1-usulan.png` })

// 2) terapkan → tersimpan, tetap ada setelah muat ulang, lalu urungkan
await card().locator('[data-proposal-apply]').click()
await page.locator('[data-proposal="applied"]').waitFor()
let d = await db()
check('Terapkan: jadwal berubah, rencana awal tersimpan', d.long.kind === 'easy' && d.long.distanceKm === 5 && d.long.edit.original.distanceKm === 8.5 && d.long.edit.at > 0)
await page.screenshot({ path: `${outDir}/2-diterapkan.png` })
await page.reload()
await page.locator('[data-proposal="applied"] [data-proposal-undo]').waitFor()
await page.locator('[data-proposal-open]').click()
await page.waitForFunction(() => /training/.test(location.hash))
await page.getByText('Easy run').first().waitFor()
check('Lihat jadwal membuka Jadwal', true)
await page.goto(`${BASE}/#coach`)
await card().locator('[data-proposal-undo]').click()
await page.locator('[data-proposal="open"]').waitFor()
check('Urungkan: jadwal kembali persis', JSON.stringify(await db()) === awal)

// 3) batal
await card().locator('[data-proposal-cancel]').click()
await page.locator('[data-proposal="cancelled"]').waitFor()
check('Batal: tanpa tombol, jadwal tetap', (await card().locator('button').count()) === 0 && JSON.stringify(await db()) === awal)

// 4) dua sesi + peringatan; AI tahu usulan tadi dibatalkan
queue = [usul({ id: 'tempo', pindah_ke: '2027-01-09' }, { id: 'kam', jenis: 'rest' }), { text: 'Bisa, tapi Sabtu dan Minggu jadi berat berurutan.' }]
await ask('Rabu dan Kamis gue dinas. Tempo-nya pindah Sabtu aja.')
check('AI diberi tahu keputusan sebelumnya', JSON.stringify(posts.at(-2).messages).includes('Keputusan pengguna: dibatalkan'))
await page.waitForTimeout(400)
check('tombol Terapkan langsung terlihat di atas kolom ketik', await page.evaluate(() => [...document.querySelectorAll('[data-proposal-apply]')].at(-1).getBoundingClientRect().bottom <= document.querySelector('[data-coach-chips]').getBoundingClientRect().top))
const t2 = await card().innerText()
check('dua sesi + peringatan berurutan', /Usulan ubah 2 sesi/.test(t2) && /Pindah ke Sab, 9 Jan/.test(t2) && /Istirahat/.test(t2) && /minggu depan 20 → 15 km/.test(t2) && (await card().locator('[data-proposal-warning]').count()) >= 1, t2.replace(/\n/g, ' | '))
await page.screenshot({ path: `${outDir}/3-dua-sesi.png` })

// 5) jadwal berubah sesudah diusulkan → kedaluwarsa, tidak bisa menimpa
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => { const s = r.result.transaction('planWorkouts', 'readwrite').objectStore('planWorkouts'); const q = s.get('kam'); q.onsuccess = () => { s.put({ ...q.result, distanceKm: 4 }).onsuccess = () => { r.result.close(); res() } } }
}))
await page.reload()
await page.locator('[data-proposal="stale"]').waitFor()
d = await db()
check('kedaluwarsa: tanpa Terapkan, perubahan pengguna aman', (await card().locator('button').count()) === 0 && d.kam.distanceKm === 4 && d.tempo.date === '2027-01-06')
await page.screenshot({ path: `${outDir}/4-kedaluwarsa.png` })

// 5b) 0.11.52: kalender sudah dikirim → sesi baru di hari kosong → kartu & Jadwal mengingatkan kirim ulang
await page.evaluate(() => (location.hash = '#training/plan'))
await page.getByLabel('Minggu berikutnya').click()
await page.locator('[data-calendar-send="new"]').click()
const unduh = () => Promise.all([page.waitForEvent('download'), page.locator('[data-calendar-submit]').click()]).then(async ([f]) => readFileSync(await f.path(), 'utf8'))
await unduh()
await page.locator('[data-calendar-done] button').click()
check('Jadwal tanpa pengingat selama kalender masih sama', (await page.locator('[data-calendar-notice]').count()) === 0)
await page.goto(`${BASE}/#coach`)
queue = [usul2({ perubahan: [{ id: 'kam', km: 6 }], tambah: [{ tanggal: '2027-01-08', jenis: 'easy', km: 4 }] }), { text: 'Jumat gue isi easy pendek.' }]
await ask('Jumat kosong, tambahin easy 4 km. Kamis naikin jadi 6.')
const t3 = await card().innerText()
check('kartu sesi baru: Kosong → Easy run 4 km', /8 Jan\s+Kosong\s+Easy run 4 km/.test(t3), t3.replace(/\n/g, ' | '))
check('belum Terapkan: tanpa pengingat kalender', (await card().locator('[data-calendar-notice]').count()) === 0 && Object.keys(await db()).length === 5)
await card().locator('[data-proposal-apply]').click()
await card().locator('[data-calendar-notice]').waitFor()
await page.evaluate(() => scrollTo(0, 1e6))
await page.screenshot({ path: `${outDir}/5-hari-kosong.png` })
check('Terapkan: sesi baru tersimpan + pengingat kalender di kartu', Object.values(await db()).some((w) => w.added && w.date === '2027-01-08' && w.distanceKm === 4) && /\+1 lagi/.test(await card().locator('[data-calendar-notice]').innerText()), await card().locator('[data-calendar-notice]').innerText())
await page.evaluate(() => (location.hash = '#training/plan'))
await page.locator('[data-calendar-notice="2027-01-04"]').waitFor()
check('Jadwal minggu ini mengingatkan perubahan minggu depan', /minggu ini/.test(await page.locator('[data-week-label]').innerText()))
await page.locator('[data-week-label]').scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/6-jadwal.png` })
await page.locator('[data-calendar-notice]').click()
const ics = await unduh()
check('kirim ulang: hanya 2 sesi yang berbeda', (ics.match(/BEGIN:VEVENT/g) ?? []).length === 2 && /Easy run 6 km/.test(ics) && /Easy run 4 km/.test(ics))
await page.locator('[data-calendar-done] button').click()
await page.locator('[data-calendar-notice]').waitFor({ state: 'detached' })
check('pengingat hilang setelah kirim ulang', true)
await page.goto(`${BASE}/#coach`)
await card().locator('[data-proposal-undo]').click()
await page.locator('[data-proposal="open"]').waitFor()
check('Urungkan: sesi baru terhapus', Object.keys(await db()).length === 5)
await card().locator('[data-proposal-cancel]').click()

// 6) usulan salah ditolak; tanpa kartu. Jawaban biasa juga tanpa kartu
const n = await page.locator('[data-proposal]').count()
queue = [usul({ id: 'tidak-ada', jenis: 'rest' }), { text: 'Sesi itu tidak ada.' }]
await ask('Ubah sesi ngawur')
check('id salah: galat ke AI, tanpa kartu', lastResults(posts.at(-1))[0].is_error === true && (await page.locator('[data-proposal]').count()) === n)
await page.setViewportSize({ width: 320, height: 700 })
check('320 px: tidak melebar', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
check('tanpa galat halaman', errors.length === 0, errors.join('; '))
await browser.close()
const gagal = results.filter((r) => !r).length
console.log(`${results.length - gagal}/${results.length} lolos`)
process.exit(gagal ? 1 : 0)
