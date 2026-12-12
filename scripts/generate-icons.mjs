/**
 * Membuat ikon PNG PWA dari desain SVG menggunakan Chromium (Playwright).
 * Dijalankan manual saat desain ikon berubah:  NODE_PATH=$(npm root -g) node scripts/generate-icons.mjs
 * Hasil PNG di-commit; tidak dijalankan saat build.
 */
import { createRequire } from 'node:module'
// require() menghormati NODE_PATH, sehingga Playwright global/terpasang di sistem bisa dipakai.
const { chromium } = createRequire(import.meta.url)('playwright')
import { fileURLToPath } from 'node:url'

const out = (name) => fileURLToPath(new URL(`../public/icons/${name}`, import.meta.url))

// Ikon "any": sudut membulat. Ikon "maskable": latar penuh, isi di dalam safe zone 80%.
const svg = ({ maskable }) => {
  const scale = maskable ? 0.72 : 1
  const off = (64 - 64 * scale) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">
    ${maskable ? '<rect width="64" height="64" fill="#0a0d12"/>' : '<rect width="64" height="64" rx="14" fill="#11161d"/>'}
    <g transform="translate(${off} ${off}) scale(${scale})">
      <path d="M10 46 C 22 46, 26 18, 54 18" fill="none" stroke="#d7ff3a" stroke-width="5" stroke-linecap="round"/>
      <text x="33" y="50" fill="#e8edf3" font-family="Roboto, Arial, sans-serif" font-size="22" font-weight="800" letter-spacing="-1">40</text>
    </g></svg>`
}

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
    `<html><body style="margin:0;background:transparent">${svg(t)}</body></html>`,
  )
  await page.screenshot({ path: out(t.file), omitBackground: !t.maskable, clip: { x: 0, y: 0, width: t.size, height: t.size } })
  await page.close()
  console.log('✓', t.file)
}
await browser.close()
