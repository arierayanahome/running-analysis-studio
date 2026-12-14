/// <reference lib="webworker" />
/**
 * Pose worker: menjalankan MediaPipe Pose Landmarker Lite di luar main thread (§4.3).
 *
 * - Aset (model, WASM, loader) dibaca dari Cache Storage → object URL / buffer,
 *   jadi tidak ada request jaringan saat analisis (offline, tanpa CDN).
 * - GPU delegate dicoba lebih dulu; bila gagal (saat init ATAU saat inferensi) pindah ke CPU.
 * - Mode VIDEO: timestamp harus naik; worker menjamin urutan naik secara internal.
 * - Setiap ImageBitmap yang diterima SELALU ditutup.
 */
import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { AI_ASSETS, readCachedAsset } from './assets'
import { encodeLandmarks } from './landmarks'
import type { Delegate, FromWorker, ToWorker } from './protocol'

declare const self: DedicatedWorkerGlobalScope

let landmarker: PoseLandmarker | null = null
/** Mode IMAGE untuk frame tidak berurutan; dibuat hanya bila dibutuhkan. */
let imageLandmarker: PoseLandmarker | null = null
let delegate: Delegate = 'CPU'
let fileset: { wasmLoaderPath: string; wasmBinaryPath: string } | null = null
let modelBuffer: Uint8Array | null = null
let lastInternalTs = 0
let tsOffset = 0

const post = (m: FromWorker, transfer: Transferable[] = []) => self.postMessage(m, transfer)

async function create(d: Delegate, mode: 'VIDEO' | 'IMAGE' = 'VIDEO'): Promise<PoseLandmarker> {
  if (!fileset || !modelBuffer) throw new Error('Aset AI belum dimuat.')
  return PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: modelBuffer, delegate: d },
    runningMode: mode,
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputSegmentationMasks: false,
  })
}

async function init(base: string, preferGpu: boolean) {
  const t0 = performance.now()
  const blobs = await Promise.all(AI_ASSETS.map((a) => readCachedAsset(a, base)))
  const byKey = Object.fromEntries(AI_ASSETS.map((a, i) => [a.key, blobs[i]]))
  if (!byKey.model || !byKey.wasm || !byKey.loader) throw new Error('Model AI belum terpasang. Buka Setelan → Pasang model AI.')
  fileset = {
    wasmLoaderPath: URL.createObjectURL(new Blob([byKey.loader], { type: 'text/javascript' })),
    wasmBinaryPath: URL.createObjectURL(new Blob([byKey.wasm], { type: 'application/wasm' })),
  }
  modelBuffer = new Uint8Array(await byKey.model.arrayBuffer())

  let gpuError: string | null = null
  if (preferGpu) {
    try {
      landmarker = await create('GPU')
      delegate = 'GPU'
    } catch (e) {
      gpuError = e instanceof Error ? e.message : String(e)
    }
  }
  if (!landmarker) {
    landmarker = await create('CPU')
    delegate = 'CPU'
  }
  post({ type: 'ready', delegate, initMs: performance.now() - t0, gpuError })
}

function nextTimestamp(ms: number): number {
  const ts = Math.max(lastInternalTs + 1, Math.round(ms) + tsOffset)
  lastInternalTs = ts
  return ts
}

async function detect(id: number, bitmap: ImageBitmap, timestampMs: number, independent: boolean) {
  try {
    if (!landmarker) throw new Error('Pose worker belum siap.')
    const t0 = performance.now()
    const run = async () => {
      if (!independent) return landmarker!.detectForVideo(bitmap, nextTimestamp(timestampMs))
      imageLandmarker ??= await create(delegate, 'IMAGE')
      return imageLandmarker.detect(bitmap)
    }
    let result
    try {
      result = await run()
    } catch (e) {
      if (delegate !== 'GPU') throw e
      // GPU gagal saat inferensi: pindah permanen ke CPU lalu ulangi frame ini.
      landmarker.close()
      imageLandmarker?.close()
      imageLandmarker = null
      landmarker = await create('CPU')
      delegate = 'CPU'
      result = await run()
    }
    const pose = result.landmarks[0]
    const landmarks = pose && pose.length > 0 ? encodeLandmarks(pose) : null
    post(
      { type: 'result', id, landmarks, inferenceMs: performance.now() - t0, delegate },
      landmarks ? [landmarks.buffer] : [],
    )
  } catch (e) {
    post({ type: 'frame-error', id, message: e instanceof Error ? e.message : String(e) })
  } finally {
    bitmap.close()
  }
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const m = ev.data
  if (m.type === 'init') {
    init(m.base, m.preferGpu).catch((e: unknown) =>
      post({ type: 'init-error', message: e instanceof Error ? e.message : String(e) }),
    )
  } else if (m.type === 'frame') {
    void detect(m.id, m.bitmap, m.timestampMs, m.independent === true)
  } else if (m.type === 'reset') {
    // Urutan baru: lompat cukup jauh agar pelacakan antar-urutan tidak tersambung.
    tsOffset = lastInternalTs + 10_000
  }
}
