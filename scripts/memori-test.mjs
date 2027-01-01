/**
 * Uji end-to-end Memori AI (0.11.34) — Pixel 7, data SINTETIS, API Anthropic DITIRU (tidak ada panggilan/kunci asli).
 * Yang diuji: persetujuan, putaran alat, tanda "Diingat" + Batal, arsip, riwayat lama, cadangan. Kualitas pilihan model TIDAK diuji.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/memori-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/memori'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID', acceptDownloads: true })
const page = await context.newPage()
await page.clock.install({ time: new Date('2026-12-18T07:00:00+07:00') })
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

// ---------- data: lari tiap bulan Jan–Des 2026; pengguna lama (sudah setuju sebelum 0.11.34) ----------
await page.goto(`${BASE}/#settings`)
await page.locator('[data-coach-toggle]').waitFor({ state: 'attached' })
await page.evaluate(() => new Promise((res) => {
  localStorage.setItem('rt40-coach', JSON.stringify({ enabled: true, consentAt: 5, model: 'claude-opus-5-6' }))
  localStorage.setItem('rt40-coach-key', 'sk-ant-api03-TESTONLY-abcdefghijklmnopWXYZ')
  localStorage.setItem('rt40-coach-chat', JSON.stringify([{ role: 'user', text: 'Betis kencang setelah interval?', at: Date.parse('2026-12-01T07:00:00+07:00') }, { role: 'assistant', text: 'Kurangi interval satu minggu.', at: Date.parse('2026-12-01T07:00:09+07:00') }]))
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activities'], 'readwrite')
    for (let m = 1; m <= 12; m++) {
      const date = `2026-${String(m).padStart(2, '0')}-05`
      tx.objectStore('activities').put({ id: `mem-run-${m}`, source: 'strava', dedupeKey: `mr:${m}`, name: `Lari Rahasia ${m}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 4 + m, movingSec: (4 + m) * 400, elapsedSec: 3000, elevationGainM: 10, avgHr: 150, maxHr: 170, importedAt: 1 })
    }
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))
await page.goto(`${BASE}/#coach`)
await page.reload()

// 1) persetujuan lama tidak diperluas diam-diam
await page.locator('[data-memory-consent]').waitFor()
await page.screenshot({ path: `${outDir}/1-persetujuan.png` })
await ask('Sebelum setuju')
check('belum setuju: tanpa alat, memori, dan riwayat bulanan', posts[0].tools === undefined && !/<memori>|riwayat_bulanan/.test(sys(posts[0])))

// 2) setuju → seluruh riwayat + memori ikut; obrolan lama masuk arsip
await page.locator('[data-memory-agree]').click()
await page.locator('[data-memory-consent]').waitFor({ state: 'detached' })
queue = [{ tools: [{ name: 'ingat', input: { aksi: 'simpan', jenis: 'jadwal', isi: 'Hanya bisa lari pagi sebelum jam 7' } }] }, { text: 'Oke, sesi pagi saja.' }]
let a = await ask('Gue cuma bisa lari pagi sebelum jam 7')
let [p1, p2] = posts.slice(-2)
check('riwayat 12 bulan + blok memori + 3 alat terkirim', (sys(p1).match(/"bulan": "2026-/g) ?? []).length === 12 && /"jumlah": 2/.test(sys(p1)) && p1.tools.length === 3)
check('tanpa nama aktivitas', !JSON.stringify(p1).includes('Rahasia'))
check('putaran alat: awalan sama persis, balasan AI utuh (thinking + signature)', JSON.stringify([p1.system, p1.tools]) === JSON.stringify([p2.system, p2.tools]) && JSON.stringify(p2.messages.slice(0, p1.messages.length)) === JSON.stringify(p1.messages) && p2.messages.at(-2).content[0].type === 'thinking' && p2.messages.at(-2).content[0].signature.startsWith('sig-'))
check('hasil alat dikirim balik', lastResults(p2)[0].type === 'tool_result' && /tersimpan/.test(lastResults(p2)[0].content))
check('jawaban + tanda "Diingat"', /sesi pagi saja/.test(await a.innerText()) && /Diingat \(Jadwal\): Hanya bisa lari pagi/.test(await a.locator('[data-memory-note]').innerText()))
check('biaya = jumlah dua panggilan', /0,048/.test(await a.locator('[data-coach-cost]').innerText()), await a.locator('[data-coach-cost]').innerText())
await page.screenshot({ path: `${outDir}/2-diingat.png` })

// 3) layar dibersihkan → AI tetap ingat
await page.locator('[data-coach-clear]').click()
await page.locator('[data-coach-clear-screen]').click()
await ask('Halo lagi')
check('obrolan baru: catatan tetap terkirim', posts.at(-1).messages.length === 1 && /Hanya bisa lari pagi sebelum jam 7/.test(sys(posts.at(-1))))

// 4) cari obrolan lama & riwayat lama, dua alat sekaligus
queue = [{ text: 'Saya cek dulu.', tools: [{ name: 'cari_obrolan_lama', input: { kata_kunci: 'betis interval' } }, { name: 'riwayat_latihan', input: { data: 'lari', dari: '2026-02-01', sampai: '2026-03-31' } }] }, { text: 'Dulu saran saya mengurangi interval.' }]
a = await ask('Dulu soal betis lo bilang apa?')
let res = lastResults(posts.at(-1))
check('dua hasil alat dalam satu pesan', res.length === 2 && /Kurangi interval satu minggu/.test(res[0].content) && JSON.parse(res[1].content).total_cocok === 2)
check('teks sebelum & sesudah alat tampil terpisah', (await a.locator('p.whitespace-pre-wrap').count()) === 2)

// 5) input alat rusak & AI tak berhenti memanggil alat → berhenti di batas
queue = [{ tools: [{ name: 'riwayat_latihan', input: { data: 'medis' } }] }, { text: 'Tidak bisa.' }]
await ask('Alat rusak')
check('input alat tidak valid → is_error, obrolan tetap jalan', lastResults(posts.at(-1))[0].is_error === true)
const before = posts.length
queue = Array.from({ length: 20 }, () => ({ tools: [{ name: 'cari_obrolan_lama', input: {} }] }))
a = await ask('Putaran tanpa akhir')
check('putaran alat berhenti di batas', posts.length - before === 7, `${posts.length - before} panggilan`)
queue = []

// 6) Batal
queue = [{ tools: [{ name: 'ingat', input: { aksi: 'simpan', jenis: 'kondisi', isi: 'Salah dengar' } }] }, { text: 'Dicatat.' }]
a = await ask('Catat salah')
await a.locator('[data-memory-undo]').click()
await a.locator('[data-memory-undo]').waitFor({ state: 'detached' })
await page.locator('header [data-memory-open], main [data-memory-open]').first().click()
await page.locator('[data-memory-item]').first().waitFor()
check('Batal menghapus catatan', (await page.locator('[data-memory-item]').count()) === 1)

// 7) lembar Memori AI: tambah, ubah
await page.locator('[data-memory-add]').click()
await page.locator('[data-memory-input]').fill('Suka trail di akhir pekan')
await page.locator('[data-memory-save]').click()
await page.locator('[data-memory-item]').nth(1).waitFor()
await page.locator('[data-memory-edit]').first().click()
await page.locator('[data-memory-input]').fill('Hanya bisa lari pagi sebelum jam 6')
await page.locator('[data-memory-save]').click()
await page.getByText('sebelum jam 6').waitFor()
await page.screenshot({ path: `${outDir}/3-lembar-memori.png` })
await page.keyboard.press('Escape')
await ask('Cek memori')
check('ubahan pengguna langsung dipakai AI', /sebelum jam 6/.test(sys(posts.at(-1))) && !/sebelum jam 7/.test(sys(posts.at(-1))) && /Suka trail/.test(sys(posts.at(-1))))

// 8) pratinjau
await page.locator('[data-coach-preview-open]').click()
await page.locator('[data-coach-summary-memory]').waitFor()
check('pratinjau: riwayat & memori terlihat', (await page.locator('[data-coach-summary-row="history"]').count()) === 1 && /sebelum jam 6/.test(await page.locator('[data-coach-preview]').textContent()))
await page.screenshot({ path: `${outDir}/4-pratinjau.png` })
await page.keyboard.press('Escape')

// 9) 360 px
await page.setViewportSize({ width: 360, height: 760 })
check('360px: tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))

// 10) Setelan: matikan memori → tidak dikirim, catatan tetap ada; cadangan
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached' })
await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true)))
const dlP = page.waitForEvent('download')
await page.getByRole('button', { name: /Export JSON/ }).click()
await (await dlP).saveAs(`${outDir}/backup.json`)
const raw = readFileSync(`${outDir}/backup.json`, 'utf8')
const bk = JSON.parse(raw)
check('cadangan: memori & arsip ikut, kunci API tidak', bk.data.aiMemories.length === 2 && bk.data.aiChats.length >= 6 && !/sk-ant|rt40-coach/.test(raw))
await page.locator('[data-memory-toggle]').click()
await page.goto(`${BASE}/#coach`)
await page.locator('[data-coach-input]').waitFor()
await ask('Memori mati')
check('memori dimatikan → tidak dikirim & tidak ditawari lagi', posts.at(-1).tools === undefined && !/<memori>/.test(sys(posts.at(-1))) && (await page.locator('[data-memory-consent]').count()) === 0)

// 11) hapus semua riwayat → arsip kosong, catatan tetap
await page.locator('[data-coach-clear]').click()
await page.locator('[data-coach-clear-yes]').click()
await page.locator('[data-coach-msg]').first().waitFor({ state: 'detached' })
await page.locator('main [data-memory-open]').first().click()
await page.getByText('0 tanya-jawab di arsip').waitFor()
check('hapus semua riwayat → arsip 0, catatan tetap 2', (await page.locator('[data-memory-item]').count()) === 2)

check('tidak ada error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lolos`)
process.exit(passed === results.length ? 0 : 1)
