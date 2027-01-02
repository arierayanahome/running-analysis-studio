/**
 * Uji end-to-end Phase 15B — Tanya AI lebih nyaman (Pixel 7, data SINTETIS, API Anthropic DIPALSUKAN — tidak ada panggilan sungguhan):
 * "Buka Setelan" → Setelan › Tanya AI terbuka, Coba lagi setelah gagal, contoh pertanyaan di atas kolom ketik,
 * tombol Salin, total biaya obrolan, ringkasan data bahasa biasa + JSON mentah terlipat.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/coach15b-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = resolve(process.argv[2] ?? 'test-results/coach15b')
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const FAKE_KEY = 'sk-ant-api03-TESTONLY-abcdefghijklmnopWXYZ'

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', locale: 'id-ID', permissions: ['clipboard-read', 'clipboard-write'] })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-18T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

let mode = 'ok'
let posts = 0
const sentModels = []
const bodies = []
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-expose-headers': '*' }
const sse = (events) => events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join('')
await context.route('https://api.anthropic.com/**', async (route) => {
  const req = route.request()
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
  posts++
  if (mode === 'fail') return route.fulfill({ status: 529, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }) })
  const model = JSON.parse(req.postData()).model
  sentModels.push(model)
  bodies.push(req.postData())
  const body = sse([
    ['message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 3500, output_tokens: 1 } } }],
    ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Minggu ini **cukup aman** (contoh jawaban uji).' } }],
    ['content_block_stop', { index: 0 }],
    ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 500 } }],
    ['message_stop', {}],
  ])
  return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/event-stream' }, body })
})

await page.goto(`${BASE}/`)
await page.locator('[data-home-readiness]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const tx = r.result.transaction(['activities', 'checkins', 'crossSessions', 'strengthSessions', 'settings'], 'readwrite')
    for (let i = 0; i < 6; i++) {
      const d = new Date(Date.parse('2026-12-17T06:00:00+07:00') - i * 2 * 86400000)
      const date = d.toISOString().slice(0, 10)
      tx.objectStore('activities').put({ id: `r${i}`, source: 'strava', dedupeKey: `strava:r${i}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: d.getTime(), date, distanceKm: 5, movingSec: 1800, elapsedSec: 1830, elevationGainM: 0, avgHr: 148, maxHr: 165, importedAt: 1 })
    }
    tx.objectStore('checkins').put({ id: 'checkin-2026-12-17', date: '2026-12-17', sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: '', rhr: 58, createdAt: 1, updatedAt: 1 })
    // 0.11.55: hasil sesi + rencana badminton (Sabtu); catatan teks tidak boleh ikut terkirim
    tx.objectStore('crossSessions').put({ id: 'c1', dedupeKey: 'manual:c1', source: 'manual', sport: 'badminton', date: '2026-12-17', name: 'Badminton', durationSec: 5400, calories: 640, trainingLoad: 95, avgHr: 148, rpe: 8, notes: 'CATATANRAHASIA', createdAt: 1 })
    tx.objectStore('strengthSessions').put({ id: 's1', templateId: null, name: 'Strength', date: '2026-12-16', startedAt: 1, finishedAt: 2400001, entries: [], rpe: 6, notes: 'CATATANRAHASIA', calories: 210 })
    tx.objectStore('settings').put({ id: 'badmintonPlan', key: 'badmintonPlan', value: { days: [5], add: [], skip: [] } })
    tx.oncomplete = () => { r.result.close(); res() }
  }
}))

// 1) belum aktif → Buka Setelan membuka Setelan › Tanya AI
await page.goto(`${BASE}/#coach`)
await page.locator('[data-coach-setup]').click()
await page.waitForFunction(() => location.hash === '#settings/coach')
await page.waitForTimeout(600)
check('"Buka Setelan" → Setelan › Tanya AI terbuka', await page.locator('[data-setting-fold="coach"]').evaluate((d) => d.open))

// 2) aktifkan langsung (setelan + kunci di localStorage, seperti setelah persetujuan)
await page.evaluate((k) => {
  // pilihan lama (sebelum 0.11.29) → harus terkirim sebagai penerusnya, Opus 5.6 (audit 31 Des nomor 14)
  localStorage.setItem('rt40-coach', JSON.stringify({ enabled: true, consentAt: Date.now(), model: 'claude-opus-5-5' }))
  localStorage.setItem('rt40-coach-key', k)
}, FAKE_KEY)
await page.goto(`${BASE}/#coach`)
await page.reload()
await page.locator('[data-coach-input]').waitFor()

// 3) data yang dikirim: ringkasan bahasa biasa
await page.locator('[data-coach-preview-open]').click()
await page.locator('[data-coach-summary]').waitFor()
const sum = await page.locator('[data-coach-summary-row]').evaluateAll((e) => e.map((x) => `${x.dataset.coachSummaryRow}:${x.textContent.trim()}`))
check('ringkasan: baris Lari & Kesiapan dalam bahasa biasa', sum.some((s) => /^runs:Lari6 lari · minggu ini/.test(s)) && sum.some((s) => /^readiness:Kesiapancheck-in 1 hari/.test(s)), sum.join(' | '))
check('ringkasan tanpa null/undefined/kurung kurawal', !sum.some((s) => /null|undefined|[{}"]/.test(s)))
const raw = page.locator('[data-coach-raw]')
check('JSON mentah terlipat, isi tetap lengkap', !(await raw.evaluate((d) => d.open)) && /"ringkasan_lari"/.test(await page.locator('[data-coach-preview]').evaluate((e) => e.textContent)) && /token/.test(await raw.locator('summary').innerText()))
check('daftar "Tidak dikirim" tetap ada', /Tidak dikirim:.*GPS.*data medis/s.test(await page.locator('[role="dialog"]').last().innerText()))
await page.screenshot({ path: `${outDir}/01-data.png` })
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

check('ringkasan menyebut hasil sesi & rencana badminton', sum.some((s) => /strength 1 sesi · badminton 1 sesi \(28 hari\): lama, RPE, HR, kalori, training load · 2 rencana badminton/.test(s)))

// 4) pertanyaan pertama berhasil → salin, biaya, contoh pertanyaan di atas kolom ketik
const ditanya = (await page.locator('[data-coach-suggest]').first().innerText()).trim() // 0.11.50: contoh ikut kondisi, tidak lagi tetap
await page.locator('[data-coach-suggest]').first().click()
await page.locator('[data-coach-cost]').waitFor()
const copy = page.locator('[data-coach-copy]').first()
await copy.click()
await page.waitForTimeout(200)
check('tombol Salin menyalin jawaban', (await copy.getAttribute('data-coach-copy')) === 'done' && /cukup aman/.test(await page.evaluate(() => navigator.clipboard.readText())))
const chips = await page.locator('[data-coach-chip]').allInnerTexts()
check('contoh pertanyaan tetap ada (tanpa yang sudah ditanya)', chips.length === 3 && !chips.includes(ditanya), chips.join(' | '))
await page.locator('[data-coach-input]').fill('Halo')
check('contoh pertanyaan hilang saat mengetik', (await page.locator('[data-coach-chips]').count()) === 0)
await page.locator('[data-coach-input]').fill('')
check('total biaya obrolan tampil', /^Total ≈ \$0,0\d+/.test(await page.locator('[data-coach-total]').innerText()), await page.locator('[data-coach-total]').innerText())

// 5) gagal → Coba lagi
mode = 'fail'
await page.locator('[data-coach-input]').fill('Kalau besok tempo gimana?')
await page.locator('[data-coach-send]').click()
await page.locator('[data-coach-retry]').waitFor({ timeout: 15000 })
check('jawaban gagal: pesan error + tombol Coba lagi', (await page.locator('[data-coach-error]').count()) === 1 && (await page.locator('[data-coach-copy]').count()) === 1)
await page.screenshot({ path: `${outDir}/02-gagal.png` })
mode = 'ok'
const before = posts
await page.locator('[data-coach-retry]').click()
await page.locator('[data-coach-cost]').nth(1).waitFor({ timeout: 15000 })
const msgs = await page.locator('[data-coach-msg]').evaluateAll((e) => e.map((x) => x.dataset.coachMsg))
const users = await page.locator('[data-coach-msg="user"]').allInnerTexts()
check('Coba lagi mengirim ulang pertanyaan yang sama, tanpa duplikat & tanpa pesan gagal', posts === before + 1 && msgs.length === 4 && users.at(-1) === 'Kalau besok tempo gimana?' && (await page.locator('[data-coach-error]').count()) === 0 && (await page.locator('[data-coach-retry]').count()) === 0, `${msgs.join(',')} | ${users.join(' / ')}`)
await page.screenshot({ path: `${outDir}/03-chat.png` })

await context.close()
check('pilihan lama Opus 5.5 terkirim sebagai claude-opus-5-6', sentModels.length > 0 && sentModels.every((m) => m === 'claude-opus-5-6'), sentModels.join(','))
const teks = (bodies[0] ?? '').replace(/\\n|\\"|\s/g, '')
check('terkirim ke AI: rincian badminton & strength + rencana', /badminton_28_hari.*tanggal:2026-12-17,menit:90,rpe_1_10:8,hr_rata:148,kalori:640,training_load_jam:95/.test(teks) && /strength_28_hari.*tanggal:2026-12-16,menit:40,rpe_1_10:6/.test(teks) && /rencana_badminton:\[2026-12-19,2026-12-26\]/.test(teks), teks.slice(teks.indexOf('strength_28_hari:'), teks.indexOf('strength_28_hari:') + 420))
check('catatan teks tidak terkirim', bodies.length > 0 && bodies.every((b) => !b.includes('CATATANRAHASIA')))
check('tanpa error halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lulus`)
process.exit(passed === results.length ? 0 : 1)
