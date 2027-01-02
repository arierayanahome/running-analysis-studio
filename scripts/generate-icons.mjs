/**
 * Membuat ikon PNG PWA dari desain SVG menggunakan Chromium (Playwright).
 * Dijalankan manual saat desain ikon berubah:  NODE_PATH=$(npm root -g) node scripts/generate-icons.mjs
 * Hasil PNG di-commit; tidak dijalankan saat build.
 */
import { createRequire } from 'node:module'
// require() menghormati NODE_PATH, sehingga Playwright global/terpasang di sistem bisa dipakai.
const { chromium } = createRequire(import.meta.url)('playwright')
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const out = (name) => fileURLToPath(new URL(`../public/icons/${name}`, import.meta.url))

// 0.11.44: pelari flat. Ikon "any": sudut membulat. Ikon "maskable": latar penuh, isi di dalam safe zone 80%.
const RUNNER =
  '<g fill="none" stroke="#d7ff3a" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round"><path d="M37 22 30 36M36.5 23 26 23.5 20.5 31M37 23 41 31.5 49 30M30 36 40 41 37.5 52M30 36 25 45.5H13.5"/></g><circle cx="41.5" cy="13.5" r="5" fill="#d7ff3a"/>'
const svg = ({ maskable }) => {
  const scale = maskable ? 0.86 : 1
  const off = (64 - 64 * scale) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64"${maskable ? '' : ' rx="16"'} fill="#11161d"/><g transform="translate(${off + 0.7} ${off + 0.3}) scale(${scale})">${RUNNER}</g></svg>`
}
writeFileSync(out('favicon.svg'), svg({ maskable: false }) + '\n')

const targets = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
]

const browser = await chromium.launch()
for (const t of targets) {
  const page = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 })
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg(t).replace('<svg ', '<svg width="100%" height="100%" style="display:block" ')}</body></html>`,
  )
  await page.screenshot({ path: out(t.file), omitBackground: !t.maskable, clip: { x: 0, y: 0, width: t.size, height: t.size } })
  await page.close()
  console.log('✓', t.file)
}
await browser.close()
