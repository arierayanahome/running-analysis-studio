// 0.11.44: nama & logo di manifest, judul tab, layar; identitas pemasangan tidak berubah.
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
let gagal = 0
const check = (n, ok, info = '') => { if (!ok) gagal++; console.log(`${ok ? '✓' : '✗'} ${n}${info ? ` — ${info}` : ''}`) }
const br = await chromium.launch()
const p = await br.newPage({ viewport: { width: 400, height: 800 } })
await p.goto(`${BASE}/#settings`)
await p.locator('[data-about-version]').waitFor()
const m = await p.evaluate(async () => { const u = document.querySelector('link[rel=manifest]').href; const m = await (await fetch(u)).json(); const sizes = await Promise.all(m.icons.map((i) => new Promise((r) => { const g = new Image(); g.onload = () => r(`${g.naturalWidth}x${g.naturalHeight}` === i.sizes); g.onerror = () => r(false); g.src = new URL(i.src, u).href }))); return { ...m, sizes, base: new URL('.', u).pathname } })
check('manifest: nama & nama pendek', m.name === 'Running Analysis Studio' && m.short_name === 'Run Studio', `${m.name} / ${m.short_name}`)
check('id & start_url tetap (aplikasi terpasang tetap sama)', m.id === m.base && m.start_url === m.base, `${m.id} ${m.start_url}`)
check('semua ikon terbaca dengan ukuran yang benar', m.sizes.length === 3 && m.sizes.every(Boolean))
check('judul tab memakai Run Studio', /· Run Studio$/.test(await p.title()), await p.title())
check('favicon pelari', /<circle/.test(await (await p.request.get(`${BASE}/icons/favicon.svg`)).text()))
check('Setelan: nama baru, tanpa Road To 40', /Run Studio/.test(await p.locator('main').innerText()) && !/Road To 40|RT40/.test(await p.locator('main').innerText()))
await br.close()
console.log(gagal ? `${gagal} gagal` : 'semua lulus')
process.exit(gagal ? 1 : 0)
