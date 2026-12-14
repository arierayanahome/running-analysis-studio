/**
 * Salin runtime WASM MediaPipe (varian ES module, untuk module worker) dari
 * node_modules ke public/ai/mediapipe-<versi>/ agar disajikan dari domain sendiri
 * (tanpa CDN). Dijalankan otomatis sebelum dev/build. Folder ini di-.gitignore.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const pkg = JSON.parse(readFileSync(`${root}node_modules/@mediapipe/tasks-vision/package.json`, 'utf-8'))
const outBase = `${root}public/ai`
const out = `${outBase}/mediapipe-${pkg.version}`
const files = ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']

// Hapus versi lama agar tidak ikut ter-deploy.
for (const d of existsSync(outBase) ? readdirSync(outBase) : []) {
  if (d.startsWith('mediapipe-') && `${outBase}/${d}` !== out) rmSync(`${outBase}/${d}`, { recursive: true })
}
mkdirSync(out, { recursive: true })
for (const f of files) copyFileSync(`${root}node_modules/@mediapipe/tasks-vision/wasm/${f}`, `${out}/${f}`)
console.log(`MediaPipe ${pkg.version} → public/ai/mediapipe-${pkg.version}/`)
