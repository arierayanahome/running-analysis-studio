/**
 * Aset AI lokal (spesifikasi §4.3, §11): model Pose Landmarker Lite + runtime WASM MediaPipe.
 *
 * - Disajikan dari domain aplikasi sendiri (tanpa CDN), lalu disimpan di Cache Storage
 *   tersendiri saat pengguna menekan "Pasang model AI" (±21 MB, sekali saja).
 * - Worker membaca aset LANGSUNG dari Cache Storage, sehingga analisis tetap jalan
 *   offline tanpa bergantung pada service worker.
 * - Nama cache memuat versi MediaPipe + revisi model; versi lama dihapus saat memasang.
 */

export const MEDIAPIPE_VERSION = __MEDIAPIPE_VERSION__
/** Naikkan bila file model diganti. */
export const MODEL_REVISION = 1
export const AI_CACHE_PREFIX = 'rt40-ai-'
export const AI_CACHE_NAME = `${AI_CACHE_PREFIX}${MEDIAPIPE_VERSION}-m${MODEL_REVISION}`

export type AiAssetKey = 'model' | 'wasm' | 'loader'

export interface AiAsset {
  key: AiAssetKey
  label: string
  path: string
  /** Perkiraan ukuran (byte) untuk progres bila server tidak mengirim Content-Length. */
  approxBytes: number
  contentType: string
}

export const AI_ASSETS: readonly AiAsset[] = [
  {
    key: 'model',
    label: 'Model Pose Landmarker Lite',
    path: 'ai/models/pose_landmarker_lite.task',
    approxBytes: 5_777_746,
    contentType: 'application/octet-stream',
  },
  {
    key: 'wasm',
    label: 'Mesin AI (WASM)',
    path: `ai/mediapipe-${MEDIAPIPE_VERSION}/vision_wasm_module_internal.wasm`,
    approxBytes: 14_754_828,
    contentType: 'application/wasm',
  },
  {
    key: 'loader',
    label: 'Pemuat mesin AI',
    path: `ai/mediapipe-${MEDIAPIPE_VERSION}/vision_wasm_module_internal.js`,
    approxBytes: 336_913,
    contentType: 'text/javascript',
  },
]

export const AI_TOTAL_APPROX_BYTES = AI_ASSETS.reduce((n, a) => n + a.approxBytes, 0)

/** URL absolut aset (berlaku di halaman maupun worker). */
export function assetUrl(a: AiAsset, base: string): string {
  return new URL(a.path, base).href
}

export type AiAssetStatus = Record<AiAssetKey, boolean>

export function cacheSupported(): boolean {
  return 'caches' in globalThis
}

export async function getAiAssetStatus(base: string): Promise<AiAssetStatus> {
  const status: AiAssetStatus = { model: false, wasm: false, loader: false }
  if (!cacheSupported()) return status
  const cache = await caches.open(AI_CACHE_NAME)
  for (const a of AI_ASSETS) status[a.key] = (await cache.match(assetUrl(a, base))) !== undefined
  return status
}

export function isAiInstalled(s: AiAssetStatus): boolean {
  return s.model && s.wasm && s.loader
}

export interface InstallProgress {
  loadedBytes: number
  totalBytes: number
  current: string
}

export class AiInstallError extends Error {}

/**
 * Unduh semua aset dan simpan ke Cache Storage. Aset yang sudah ada dilewati.
 * Dapat dibatalkan; cache hanya dianggap lengkap bila ketiga aset tersimpan.
 */
export async function installAiAssets(
  base: string,
  onProgress?: (p: InstallProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (!cacheSupported()) throw new AiInstallError('Browser ini tidak mendukung Cache Storage.')
  if (!navigator.onLine) throw new AiInstallError('Tidak ada koneksi internet. Sambungkan ke Wi-Fi lalu coba lagi.')

  // Bersihkan cache AI versi lama.
  for (const name of await caches.keys()) {
    if (name.startsWith(AI_CACHE_PREFIX) && name !== AI_CACHE_NAME) await caches.delete(name)
  }

  const cache = await caches.open(AI_CACHE_NAME)
  const totals = new Map(AI_ASSETS.map((a) => [a.key, a.approxBytes]))
  const loaded = new Map(AI_ASSETS.map((a) => [a.key, 0]))
  const report = (current: string) => {
    const sum = (m: Map<AiAssetKey, number>) => [...m.values()].reduce((x, y) => x + y, 0)
    onProgress?.({ loadedBytes: sum(loaded), totalBytes: sum(totals), current })
  }

  for (const a of AI_ASSETS) {
    const url = assetUrl(a, base)
    if (await cache.match(url)) {
      loaded.set(a.key, a.approxBytes)
      report(a.label)
      continue
    }
    let res: Response
    try {
      res = await fetch(url, { cache: 'no-store', signal })
    } catch (e) {
      if (signal?.aborted) throw e
      throw new AiInstallError('Unduhan terputus. Periksa koneksi lalu coba lagi.')
    }
    if (!res.ok || !res.body) throw new AiInstallError(`Gagal mengunduh ${a.label} (HTTP ${res.status}).`)
    const length = Number(res.headers.get('content-length'))
    if (length > 0 && !res.headers.get('content-encoding')) totals.set(a.key, length)

    const reader = res.body.getReader()
    const chunks: Uint8Array<ArrayBuffer>[] = []
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      got += value.byteLength
      loaded.set(a.key, Math.min(got, totals.get(a.key) ?? got))
      report(a.label)
    }
    // Ukuran final pasti diketahui setelah selesai.
    totals.set(a.key, got)
    loaded.set(a.key, got)
    if (got < 1024) throw new AiInstallError(`${a.label} tidak valid (ukuran ${got} byte).`)
    const blob = new Blob(chunks, { type: a.contentType })
    await cache.put(url, new Response(blob, { headers: { 'content-type': a.contentType, 'content-length': String(got) } }))
    report(a.label)
  }
}

export async function removeAiAssets(): Promise<void> {
  if (!cacheSupported()) return
  for (const name of await caches.keys()) if (name.startsWith(AI_CACHE_PREFIX)) await caches.delete(name)
}

/** Ambil aset dari cache (dipakai worker). null bila belum terpasang. */
export async function readCachedAsset(a: AiAsset, base: string): Promise<Blob | null> {
  if (!cacheSupported()) return null
  const cache = await caches.open(AI_CACHE_NAME)
  const res = await cache.match(assetUrl(a, base))
  return res ? res.blob() : null
}
