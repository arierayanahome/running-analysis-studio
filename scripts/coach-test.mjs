/**
 * Uji end-to-end Phase 9G (Tanya AI) — Pixel 7, jam 18 Des 2026.
 * API Anthropic DITIRU dengan Playwright (page.route) — tidak ada panggilan ke server sungguhan dan tidak ada kunci asli.
 * Kualitas jawaban model sungguhan tidak diuji di sini.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/coach-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/coach'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const FAKE_KEY = 'sk-ant-api03-TESTONLY-abcdefghijklmnopWXYZ'

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Jakarta', acceptDownloads: true })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.install({ time: new Date('2026-12-18T06:00:00+07:00') })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED|status of 401|status of 429|Failed to load resource/i.test(m.text()) && errors.push(m.text()))

// ---------- API tiruan ----------
const requests = []
let mode = 'ok' // ok | 401 | refusal
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-expose-headers': '*' }
const sse = (events) => events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join('')
const REPLY = ['Minggu ini **cukup aman**.', '\n\n- Volume 4 minggu stabil\n- RHR normal\n\n', 'Keyakinan: sedang.']
await context.route('https://api.anthropic.com/**', async (route) => {
  const req = route.request()
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
  const url = new URL(req.url())
  requests.push({ path: url.pathname, method: req.method(), headers: req.headers(), body: req.postData() ? JSON.parse(req.postData()) : null })
  if (mode === '401') return route.fulfill({ status: 401, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) })
  if (url.pathname.startsWith('/v1/models/')) return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'model', id: url.pathname.split('/').pop(), display_name: 'x', created_at: '2026-01-01T00:00:00Z' }) })
  const model = JSON.parse(req.postData()).model
  const refusal = mode === 'refusal'
  const body = sse([
    ['message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 3500, output_tokens: 1 } } }],
    ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }],
    ...(refusal ? [] : REPLY.map((text) => ['content_block_delta', { index: 0, delta: { type: 'text_delta', text } }])),
    ['content_block_stop', { index: 0 }],
    ['message_delta', { delta: { stop_reason: refusal ? 'refusal' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 500 } }],
    ['message_stop', {}],
  ])
  return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/event-stream' }, body })
})

// ---------- data sintetis ----------
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-toggle]').waitFor()
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('running-analysis-studio')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['activities', 'checkins'], 'readwrite')
    for (let i = 1; i <= 8; i++) {
      const date = new Date(Date.parse('2026-12-18T00:00:00Z') - i * 2 * 86_400_000).toISOString().slice(0, 10)
      tx.objectStore('activities').put({ id: `ct-${i}`, source: 'strava', dedupeKey: `ct:${i}`, name: `Lari Komplek Rahasia ${i}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: 5, movingSec: 2100, elapsedSec: 2200, elevationGainM: 10, avgHr: 148, maxHr: 165, importedAt: 1 })
    }
    tx.objectStore('checkins').put({ id: 'checkin-2026-12-18', date: '2026-12-18', sleepHours: 7, sleepQuality: 4, fatigue: 2, soreness: 2, pain: [], notes: 'catatan-pribadi-xyz', rhr: 58, hrv: 44, createdAt: 1, updatedAt: 1 })
    tx.oncomplete = () => { db.close(); res() }
  }
}))
await page.reload()
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-toggle]').waitFor()

// 1) bawaan mati
const card = page.locator('[data-setting-fold="coach"]') // 14Y: Tanya AI kini baris lipat; status di nilai baris
check('Setelan › Tanya AI: bawaan mati', (await page.locator('[data-coach-toggle]').getAttribute('data-coach-toggle')) === 'off' && /Mati/.test(await card.innerText()))
await page.locator('[data-quick-actions]').click()
check('aksi cepat tanpa "Tanya AI" (5 aksi)', (await page.locator('[data-quick-action]').count()) === 5)
await page.keyboard.press('Escape')
await page.goto(`${BASE}/#coach`)
await page.locator('[data-coach-setup]').waitFor()
check('#coach saat mati → arahan ke Setelan', /belum aktif/i.test(await page.locator('main').innerText()))

// 2) persetujuan
await page.goto(`${BASE}/#settings`)
await page.reload()
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-toggle]').click()
await page.locator('[data-coach-consent]').waitFor()
const consentText = await page.locator('[data-coach-consent]').innerText()
check('panel persetujuan: daftar dikirim & tidak pernah dikirim + biaya', /Dikirim/.test(consentText) && /Tidak pernah dikirim/.test(consentText) && /GPS/.test(consentText) && /Video/.test(consentText) && /\$0,02/.test(consentText))
check('tombol setuju nonaktif sebelum dicentang', await page.locator('[data-coach-agree]').isDisabled())
check('belum setuju → masih mati', (await page.locator('[data-coach-toggle]').getAttribute('data-coach-toggle')) === 'off')
await page.locator('[data-coach-consent]').getByText('Lihat data yang akan dikirim').click()
await page.locator('[data-coach-raw]').waitFor()
await page.evaluate(() => document.querySelectorAll('[data-coach-raw]').forEach((d) => (d.open = true))) // 15B: JSON mentah terlipat
await page.locator('[data-coach-preview]').filter({ hasNotText: 'Menyiapkan' }).waitFor()
const preview = await page.locator('[data-coach-preview]').innerText()
check('pratinjau data: berisi lari & check-in', /"lari_terakhir"/.test(preview) && /"hr_rata": 148/.test(preview) && /"rhr": 58/.test(preview))
check('pratinjau data: tanpa nama aktivitas & catatan bebas', !/Rahasia|catatan-pribadi/.test(preview))
await page.screenshot({ path: `${outDir}/coach-pratinjau.png` })
await page.keyboard.press('Escape')
await page.locator('[data-coach-agree-check]').check()
await page.screenshot({ path: `${outDir}/coach-persetujuan.png`, fullPage: false })
await page.locator('[data-coach-agree]').click()
check('setuju → aktif, badge "Perlu kunci"', (await page.locator('[data-coach-toggle]').getAttribute('data-coach-toggle')) === 'on' && /Perlu kunci/.test(await card.innerText()))

// 3) kunci
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-key-input]').fill('kunci-salah')
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-key-save]').click()
check('bentuk kunci salah → pesan', /sk-ant-/.test(await page.locator('[data-coach-key-error]').innerText()))
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-key-input]').fill(`  ${FAKE_KEY} `)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-key-save]').click()
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-key-mask]').waitFor()
const mask = await page.locator('[data-coach-key-mask]').innerText()
check('kunci tersimpan & disamarkan', mask === 'sk-ant-…WXYZ' && (await page.evaluate(() => localStorage.getItem('rt40-coach-key'))) === FAKE_KEY && /Aktif/.test(await card.innerText()))
check('kunci tidak tampil utuh di halaman', !(await page.content()).includes('TESTONLY'))
await page.locator('[data-coach-test]').click()
await page.locator('[data-coach-test-result]').waitFor()
const testReq = requests.at(-1)
check('Tes kunci → GET /v1/models (tanpa token) & valid', testReq.method === 'GET' && testReq.path === '/v1/models/claude-opus-5-5' && (await page.locator('[data-coach-test-result]').getAttribute('data-coach-test-result')) === 'ok')
mode = '401'
await page.locator('[data-coach-test]').click()
await page.locator('[data-coach-test-result="bad"]').waitFor()
check('Tes kunci ditolak (401) → pesan jelas', /401/.test(await page.locator('[data-coach-test-result]').innerText()))
mode = 'ok'

// 4) kunci tidak ikut cadangan
const dlP = page.waitForEvent('download')
await page.getByRole('button', { name: /Export JSON/ }).click()
const dl = await dlP
const backupPath = `${outDir}/backup.json`
await dl.saveAs(backupPath)
const backupText = readFileSync(backupPath, 'utf8')
check('file cadangan JSON tidak memuat kunci / setelan Tanya AI', !backupText.includes('sk-ant') && !backupText.includes('rt40-coach') && backupText.length > 100)

// 5) 11A: Tanya AI dibuka dari Setelan (tidak lagi di menu ➕)
await page.locator('[data-quick-actions]').click()
check('aksi cepat tetap 5 aksi saat Tanya AI aktif', (await page.locator('[data-quick-action]').count()) === 5)
await page.keyboard.press('Escape')
await page.goto(`${BASE}/#settings`)
await page.locator('[data-coach-open]').click()
await page.locator('[data-coach-suggest]').first().waitFor()
check('halaman Tanya AI: saran pertanyaan', (await page.locator('[data-coach-suggest]').count()) === 4 && /Opus 5\.5/i.test(await page.locator('main').innerText()))
await page.screenshot({ path: `${outDir}/coach-kosong.png` })

// 6) kirim pertanyaan (saran)
await page.locator('[data-coach-suggest]').first().click()
await page.locator('[data-coach-cost]').waitFor()
const r1 = requests.at(-1)
const sys = r1.body.system.map((s) => s.text).join('\n')
check('POST /v1/messages langsung dari browser dengan kunci pengguna', r1.method === 'POST' && r1.path === '/v1/messages' && (r1.headers['x-api-key'] === FAKE_KEY || r1.headers.authorization === `Bearer ${FAKE_KEY}`) && r1.headers['anthropic-dangerous-direct-browser-access'] === 'true')
check('model Opus 5.5, streaming, effort low', r1.body.model === 'claude-opus-5-5' && r1.body.stream === true && r1.body.output_config?.effort === 'low' && r1.body.max_tokens === 4000)
check('fallback server aktif (Opus)', r1.body.fallbacks === 'default' && /server-side-fallback-2026-07-01/.test(r1.headers['anthropic-beta'] ?? ''))
check('system: aturan + <data_latihan> (di-cache)', /skor gabungan/.test(sys) && /<data_latihan>/.test(sys) && r1.body.system[1].cache_control?.type === 'ephemeral')
check('data terkirim tanpa nama aktivitas / catatan / kunci', !/Rahasia|catatan-pribadi|sk-ant/.test(JSON.stringify(r1.body)))
check('pesan = 1 pertanyaan user', r1.body.messages.length === 1 && r1.body.messages[0].role === 'user')
const a1 = page.locator('[data-coach-msg="assistant"]').last()
check('jawaban tampil: tebal & butir', (await a1.locator('strong').innerText()) === 'cukup aman' && (await a1.locator('li').count()) === 2)
check('perkiraan biaya per balasan', /≈ \$0,024/.test(await page.locator('[data-coach-cost]').last().innerText()), await page.locator('[data-coach-cost]').last().innerText())

// 7) pertanyaan lanjutan via ketik + Enter
await page.locator('[data-coach-input]').fill('Kalau besok tempo gimana?')
await page.locator('[data-coach-input]').press('Enter')
await page.locator('[data-coach-cost]').nth(1).waitFor()
const r2 = requests.at(-1)
check('lanjutan membawa riwayat (user, assistant, user)', r2.body.messages.map((m) => m.role).join(',') === 'user,assistant,user' && r2.body.messages[2].content === 'Kalau besok tempo gimana?')
await page.screenshot({ path: `${outDir}/coach-chat.png` })

// 8) error 401 di chat
mode = '401'
await page.locator('[data-coach-input]').fill('Pertanyaan gagal')
await page.locator('[data-coach-send]').click()
await page.locator('[data-coach-error]').waitFor()
check('kunci ditolak saat chat → pesan error di balasan', /Kunci API ditolak/.test(await page.locator('[data-coach-error]').last().innerText()))
mode = 'ok'
await page.locator('[data-coach-input]').fill('Lanjut lagi')
await page.locator('[data-coach-send]').click()
await page.locator('[data-coach-cost]').nth(2).waitFor()
const r3 = requests.at(-1)
check('pasangan gagal tidak dikirim ulang', r3.body.messages.length === 5 && !JSON.stringify(r3.body.messages).includes('Pertanyaan gagal'))

// 9) ditolak filter keamanan
mode = 'refusal'
await page.locator('[data-coach-input]').fill('Pertanyaan aneh')
await page.locator('[data-coach-send]').click()
await page.locator('[data-coach-error]').nth(1).waitFor()
check('stop_reason refusal → pesan "AI menolak"', /menolak/.test(await page.locator('[data-coach-error]').last().innerText()))
mode = 'ok'

// 10) riwayat tersimpan setelah reload
await page.reload()
await page.locator('[data-coach-thread]').waitFor()
check('riwayat chat tersimpan di HP (reload)', (await page.locator('[data-coach-msg="user"]').count()) === 5)

// 11) offline
await context.setOffline(true)
await page.locator('[data-coach-offline]').waitFor()
await page.locator('[data-coach-input]').fill('tes offline')
check('offline → peringatan & tombol kirim nonaktif', await page.locator('[data-coach-send]').isDisabled())
await context.setOffline(false)
await page.locator('[data-coach-input]').fill('')

// 12) model Haiku → tanpa fallback
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.locator('[data-coach-model="claude-haiku-5-5"]').click()
await page.goto(`${BASE}/#coach`)
await page.locator('[data-coach-input]').waitFor()
const nReq = requests.length
await page.locator('[data-coach-input]').fill('Pakai Haiku')
await page.locator('[data-coach-send]').click()
await page.locator('[data-coach-msg="user"]').filter({ hasText: 'Pakai Haiku' }).waitFor()
await page.locator('[data-coach-streaming]').waitFor({ state: 'detached' })
const r4 = requests.at(-1)
check('permintaan Haiku terkirim', requests.length === nReq + 1)
check('Haiku 5.5: model terkirim, tanpa fallback/beta', r4.body.model === 'claude-haiku-5-5' && r4.body.fallbacks === undefined && !(r4.headers['anthropic-beta'] ?? '').includes('fallback'))

// 13) hapus riwayat
await page.locator('[data-coach-clear]').click()
await page.locator('[data-coach-clear-yes]').click()
check('hapus riwayat chat', (await page.locator('[data-coach-msg]').count()) === 0 && (await page.evaluate(() => localStorage.getItem('rt40-coach-chat'))) === null)

// 14) tampilan terang + 360px
await page.setViewportSize({ width: 360, height: 760 })
await page.evaluate(() => localStorage.setItem('rt40-coach-chat', JSON.stringify([{ role: 'user', text: 'Target BTN 30:00 realistis?', at: 1 }, { role: 'assistant', text: 'Prediksi 5K saat ini **31:10** (rentang 30:20–32:00, keyakinan sedang).\n\n- Butuh ±14 detik/km lebih cepat\n- Data 6 minggu: 4 usaha keras', at: 2, costUsd: 0.021 }])))
await page.reload()
await page.locator('[data-coach-msg="assistant"]').waitFor()
check('360px: tanpa overflow horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= 360))
await page.screenshot({ path: `${outDir}/coach-360.png` })

// 15) hapus semua data → kunci & chat ikut terhapus
await page.goto(`${BASE}/#settings`)
await page.locator('[data-setting-fold="hapus"]').waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); await page.evaluate(() => document.querySelectorAll('[data-setting-fold], [data-export-options]').forEach((d) => (d.open = true))) // 14Y: baris Setelan terlipat
await page.getByRole('button', { name: 'Hapus semua data lokal' }).click()
await page.locator('#confirm-clear').fill('HAPUS')
await page.getByRole('button', { name: 'Hapus semua', exact: true }).click()
await page.getByText('Semua data lokal dihapus').waitFor()
const left = await page.evaluate(() => ['rt40-coach', 'rt40-coach-key', 'rt40-coach-chat'].map((k) => localStorage.getItem(k)))
check('hapus semua data → kunci, setelan & chat Tanya AI hilang', left.every((v) => v === null) && (await page.locator('[data-coach-toggle]').getAttribute('data-coach-toggle')) === 'off')

check('tidak ada error halaman', errors.length === 0, errors.join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} lolos`)
process.exit(passed === results.length ? 0 : 1)
