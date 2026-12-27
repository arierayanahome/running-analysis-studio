/**
 * Uji end-to-end Paket M (Library strength berbentuk kartu: kategori, figur bergerak, filter alat & level,
 * favorit, "terakhir dikerjakan", "Di template" hanya untuk template terpakai) — Pixel 7.
 * Data sintetis. Tidak memakai data pribadi.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/rapi14m-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const outDir = process.argv[2] ?? 'test-results/rapi14m'
mkdirSync(outDir, { recursive: true })
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, timezoneId: 'Asia/Jakarta', locale: 'id-ID' })
await context.addInitScript(() => { try { sessionStorage.getItem('rt40-home-view') || sessionStorage.setItem('rt40-home-view', 'full') } catch { /* about:blank */ } }) // 15I: Beranda dibuka Ringkas; uji lama memakai Lengkap
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-19T07:00:00+07:00'))
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && !/sw\.js|service worker|ERR_FILE_NOT_FOUND|ERR_INTERNET_DISCONNECTED/i.test(m.text()) && errors.push(m.text()))
const raw = (fn) =>
  page.evaluate(
    (src) =>
      new Promise((res) => {
        const r = indexedDB.open('running-analysis-studio')
        r.onsuccess = () => {
          const db = r.result
          Promise.resolve(new Function('db', `return (${src})(db)`)(db)).then((v) => {
            db.close()
            res(v)
          })
        }
      }),
    fn.toString(),
  )
const lib = page.locator('[data-library]')
const browse = async () => { // 14W: kategori bergambar dibuka lewat "Telusuri per kategori"
  const b = lib.locator('[data-lib-browse]')
  if (await b.count()) await b.click()
}
const go = async () => {
  await page.goto(`${BASE}/#training/strength`)
  await lib.waitFor()
  await browse()
}

// 1) beranda library: 6 kotak kategori bergambar, tanpa daftar panjang
await go()
const cats = await lib.locator('[data-lib-category]').evaluateAll((els) => els.map((e) => e.getAttribute('data-lib-category')))
check('6 kotak kategori', cats.join(',') === 'hip-leg,calf-foot,core,upper-push,upper-pull,mobility', cats.join(','))
check('tiap kotak bergambar figur + jumlah latihan', (await lib.locator('[data-lib-category] svg').count()) === 6 && /16 latihan · 8 tanpa alat/.test(await lib.locator('[data-lib-category="hip-leg"]').innerText()))
check('tidak ada daftar 46 baris (belum ada kartu latihan)', (await lib.locator('[data-lib-card]').count()) === 0)
check('belum ada favorit → baris Favorit tidak tampil', (await lib.locator('[data-lib-favorites]').count()) === 0)
await lib.scrollIntoViewIfNeeded()
await page.waitForTimeout(300)
check('figur di layar beranimasi', (await lib.locator('[data-lib-anim="1"] animate').count()) > 0)
await page.screenshot({ path: `${outDir}/library.png` })

// 2) buka kategori Kaki & pinggul
await lib.locator('[data-lib-category="hip-leg"]').click()
await lib.locator('[data-lib-view="category"]').waitFor()
check('kategori: 16 kartu 2 kolom', (await lib.locator('[data-lib-card]').count()) === 16)
const c1 = lib.locator('[data-lib-card]').first()
const t1 = await c1.innerText()
check('kartu: nama, otot, level, chip alat (+ beban opsional)', /Paha|Bokong|bokong/.test(t1) && /Tanpa alat/.test(t1) && /\+ beban/.test(t1), t1.replace(/\n/g, ' · '))
check('semua kartu punya figur', (await lib.locator('[data-lib-card] [data-lib-anim] svg').count()) === 16)
const offscreen = await lib.locator('[data-lib-card]').last().locator('[data-lib-anim]').getAttribute('data-lib-anim')
check('kartu di luar layar tidak beranimasi (hemat baterai)', offscreen === '0')
check('belum ada sesi → tanpa badge', (await lib.locator('[data-lib-badge]').count()) === 0)
await page.screenshot({ path: `${outDir}/kategori.png` })
// detail dari kartu
await lib.getByRole('button', { name: /Bulgarian split squat — lihat cara/ }).click()
check('ketuk kartu → detail latihan', /Cara melakukan/.test(await page.getByRole('dialog').innerText()))
await page.getByRole('dialog').getByRole('button', { name: /Tutup/ }).click()
// favorit
await lib.locator('[data-lib-card="glute-bridge"] [data-lib-fav]').click()
await lib.locator('[data-lib-card="glute-bridge"] [data-lib-fav="1"]').waitFor()
await lib.locator('[data-lib-back]').click()
await lib.locator('[data-lib-favorites]').waitFor()
check('⭐ favorit → muncul di baris Favorit', (await lib.locator('[data-lib-fav-item]').count()) === 1)

// 3) filter alat (diingat) & level & cari
await lib.locator('[data-lib-equip] [data-chip="none"]').click()
await lib.locator('[data-lib-view="results"]').waitFor()
check('filter "Tanpa alat": 27 latihan lintas kategori', (await lib.locator('[data-lib-count]').getAttribute('data-lib-count')) === '27' && (await lib.locator('[data-lib-card]').count()) === 27, await lib.locator('[data-lib-count]').innerText())
await page.screenshot({ path: `${outDir}/tanpa-alat.png` })
await page.reload()
await lib.waitFor()
await lib.locator('[data-lib-view="results"]').waitFor()
check('filter alat & favorit diingat setelah buka ulang', (await lib.locator('[data-lib-equip]').getAttribute('data-lib-equip')) === 'none' && (await lib.locator('[data-lib-card="glute-bridge"] [data-lib-fav="1"]').count()) === 1)
await lib.locator('[data-lib-level] [data-chip="2"]').click()
const lv3 = await lib.locator('[data-lib-card]').count()
await lib.locator('[data-lib-level] [data-chip="0"]').click()
await lib.locator('[data-lib-equip] [data-chip="all"]').click()
await lib.locator('[data-lib-view="home"]').waitFor()
await lib.locator('[data-library-search]').fill('betis')
const nB = await lib.locator('[data-lib-card]').count()
await lib.locator('[data-library-search]').fill('zzzz')
check('level & cari menyaring; hasil kosong ada pesan', lv3 > 0 && lv3 < 27 && nB > 0 && /Tidak ada latihan yang cocok/.test(await lib.innerText()), `level 2 tanpa alat: ${lv3}, "betis": ${nB}`)
await lib.locator('[data-library-search]').fill('')

// 4) sesi selesai dari template "Pemula tanpa alat" → badge
await raw((db) => {
  const tx = db.transaction('strengthSessions', 'readwrite')
  const set = { side: null, reps: 10, seconds: null, weightKg: null, done: true }
  tx.objectStore('strengthSessions').put({ id: 'ss-1', date: '2026-12-16', startedAt: 1, finishedAt: 2, templateId: 'beginner-bw', name: 'Pemula tanpa alat', entries: [{ exerciseId: 'glute-bridge', target: { sets: 2, range: [10, 15], restSec: 60 }, sets: [set] }], rpe: 6, notes: '' })
  return new Promise((r) => (tx.oncomplete = r))
})
await page.reload()
await lib.waitFor()
await browse()
await lib.locator('[data-lib-category="hip-leg"]').click()
const gb = lib.locator('[data-lib-card="glute-bridge"]')
check('kartu: "Di template" + "3 hari lalu" untuk latihan yang dikerjakan', (await gb.locator('[data-lib-badge="template"]').count()) === 1 && (await gb.locator('[data-lib-badge="last"]').innerText()) === '3 hari lalu')
const tplOnly = lib.locator('[data-lib-card="split-squat"]')
check('latihan template terpakai tapi belum dikerjakan: hanya "Di template"', (await tplOnly.locator('[data-lib-badge="template"]').count()) === 1 && (await tplOnly.locator('[data-lib-badge="last"]').count()) === 0)
check('latihan di template yang belum pernah dipakai: tanpa badge', (await lib.locator('[data-lib-card="goblet-squat"] [data-lib-badge]').count()) === 0)
await gb.scrollIntoViewIfNeeded()
await page.screenshot({ path: `${outDir}/badge.png` })

// 5) 360px
await page.setViewportSize({ width: 360, height: 780 })
await go()
const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
check('360px: tidak melebar ke samping', !over)
check('tanpa error konsol', errors.length === 0, errors.join(' | '))
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} lulus`)
process.exit(ok === results.length ? 0 : 1)
