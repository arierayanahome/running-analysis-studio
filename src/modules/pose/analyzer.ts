/**
 * Analisis pose untuk satu segmen video (spesifikasi §4.4).
 *
 * Alur per frame: seek (elemen <video> tersendiri) → tunggu frame dipresentasikan →
 * cek duplikat (frame identik hasil konversi FPS tidak diproses ulang) →
 * createImageBitmap diperkecil (sisi panjang ±960 px, rasio tetap) → worker.
 *
 * Antrean dibatasi MAX_IN_FLIGHT: frame berikutnya baru diambil bila worker
 * punya ruang, sehingga tidak ada backlog. Dapat dibatalkan kapan saja.
 * Hanya frame yang benar-benar ada di video yang diproses (tanpa interpolasi).
 */
import { median } from '../video/quality/metrics'
import { seekFrame, waitEvent } from '../video/frameSeek'
import type { ConfidenceLevel } from '../storage/types'
import { assessFrame } from './confidence'
import type { Delegate } from './protocol'
import type { PoseClient, PoseEngineInfo } from './poseClient'

export const INFERENCE_LONG_SIDE = 960
export const MAX_IN_FLIGHT = 2
export const MAX_SEGMENT_SEC = 60

export type FrameKind = 'pose' | 'no-pose' | 'duplicate' | 'unread'

export interface PoseFrame {
  frameIndex: number
  /** detik, timestamp asli frame pada video sumber */
  timestamp: number
  kind: FrameKind
  landmarks: Float32Array | null
  level: ConfidenceLevel
  score: number
  bodyComplete: boolean
  /** Untuk kind 'duplicate': frame asal yang isinya sama. */
  duplicateOf: number | null
}

export interface AnalysisStats {
  totalFrames: number
  processed: number
  inferred: number
  duplicates: number
  unread: number
  elapsedMs: number
  /** frame per detik yang diselesaikan (termasuk duplikat yang dilewati) */
  processingFps: number
  avgInferenceMs: number | null
  maxInFlight: number
  delegate: Delegate | null
  initMs: number | null
  gpuError: string | null
  inferenceWidth: number
  inferenceHeight: number
  stride: number
}

export interface AnalyzeOptions {
  url: string
  start: number
  end: number
  fps: number
  /** 1 = setiap frame, 2 = setiap 2 frame (mode hemat untuk FPS tinggi). */
  stride: number
  /** Jumlah frame di file (dari metadata), agar tidak meminta frame di luar video. */
  frameCount?: number | null
  client: PoseClient
  signal: AbortSignal
  onProgress?: (stats: AnalysisStats, latest: PoseFrame | null) => void
}

export interface AnalyzeOutput {
  frames: PoseFrame[]
  stats: AnalysisStats
}

/** Frame yang akan dianalisis: indeks frame unik di dalam segmen, dengan langkah stride. */
export function planFrames(start: number, end: number, fps: number, stride: number, frameCount?: number | null): number[] {
  const first = Math.max(0, Math.ceil(start * fps - 1e-6))
  let last = Math.floor(end * fps - 1e-6)
  if (frameCount && frameCount > 0) last = Math.min(last, frameCount - 1)
  const out: number[] = []
  for (let i = first; i <= last; i += Math.max(1, stride)) out.push(i)
  return out
}

/** Ukuran input inferensi: sisi panjang = INFERENCE_LONG_SIDE (tidak memperbesar), genap. */
export function inferenceSize(w: number, h: number, longSide = INFERENCE_LONG_SIDE): { width: number; height: number } {
  const scale = Math.min(1, longSide / Math.max(w, h))
  return { width: Math.max(2, Math.round((w * scale) / 2) * 2), height: Math.max(2, Math.round((h * scale) / 2) * 2) }
}

const THUMB_W = 64

export async function analyzeSegment(opts: AnalyzeOptions): Promise<AnalyzeOutput> {
  const { url, start, end, fps, stride, client, signal, onProgress, frameCount } = opts
  const plan = planFrames(start, Math.min(end, start + MAX_SEGMENT_SEC), fps, stride, frameCount)
  const t0 = performance.now()

  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  const thumb = document.createElement('canvas')
  const tctx = thumb.getContext('2d', { willReadFrequently: true })
  if (!tctx) throw new Error('Canvas 2D tidak tersedia.')

  const frames: PoseFrame[] = []
  const inflight = new Set<Promise<void>>()
  const recentDiffs: number[] = []
  const inferMs: number[] = []
  let engine: PoseEngineInfo | null = null
  let maxInFlight = 0
  let size = { width: 0, height: 0 }

  let done = 0
  const stats = (): AnalysisStats => {
    const elapsedMs = performance.now() - t0
    return {
      totalFrames: plan.length,
      processed: done,
      inferred: inferMs.length,
      duplicates: frames.filter((f) => f.kind === 'duplicate').length,
      unread: frames.filter((f) => f.kind === 'unread').length,
      elapsedMs,
      processingFps: elapsedMs > 0 ? (done / elapsedMs) * 1000 : 0,
      avgInferenceMs: inferMs.length ? inferMs.reduce((x, y) => x + y, 0) / inferMs.length : null,
      maxInFlight,
      delegate: engine?.delegate ?? null,
      initMs: engine?.initMs ?? null,
      gpuError: engine?.gpuError ?? null,
      inferenceWidth: size.width,
      inferenceHeight: size.height,
      stride,
    }
  }

  try {
    const [info] = await Promise.all([client.whenReady(), waitEvent(video, 'loadeddata', 20_000, signal)])
    engine = info
    client.reset()
    size = inferenceSize(video.videoWidth, video.videoHeight)
    thumb.width = THUMB_W
    thumb.height = Math.max(2, Math.round((video.videoHeight / video.videoWidth) * THUMB_W))

    let prevThumb: Uint8ClampedArray | null = null
    let prevMediaTime: number | null = null
    let prevFrameIndex: number | null = null
    const sameMedia = (a: number | null, b: number | null) => a !== null && b !== null && Math.abs(a - b) < 0.25 / fps

    for (const frameIndex of plan) {
      signal.throwIfAborted()
      const target = (frameIndex + 0.5) / fps
      let mediaTime = await seekFrame(video, target, signal)
      if (sameMedia(prevMediaTime, mediaTime)) mediaTime = await seekFrame(video, target + 0.2 / fps, signal)
      const timestamp = mediaTime ?? frameIndex / fps

      const base: PoseFrame = {
        frameIndex,
        timestamp,
        kind: 'unread',
        landmarks: null,
        level: 'insufficient',
        score: 0,
        bodyComplete: false,
        duplicateOf: null,
      }
      if (sameMedia(prevMediaTime, mediaTime)) {
        // Seek tetap tidak berpindah frame: frame ini tidak terbaca (bukan duplikat di file).
        frames.push(base)
        done++
        onProgress?.(stats(), base)
        continue
      }

      // Deteksi duplikat isi (mis. 25→30 FPS hasil konversi): selisih sangat kecil dibanding median terkini.
      tctx.drawImage(video, 0, 0, thumb.width, thumb.height)
      const px = tctx.getImageData(0, 0, thumb.width, thumb.height).data
      let isDup = false
      if (prevThumb) {
        let sum = 0
        for (let i = 0; i < px.length; i += 4) sum += Math.abs(px[i]! - prevThumb[i]!) + Math.abs(px[i + 1]! - prevThumb[i + 1]!)
        const diff = sum / (px.length / 2)
        const ref = recentDiffs.length >= 5 ? median(recentDiffs) : null
        isDup = ref !== null ? ref >= 0.25 && diff <= ref * 0.15 : diff < 0.02
        if (!isDup) {
          recentDiffs.push(diff)
          if (recentDiffs.length > 15) recentDiffs.shift()
        }
      }
      prevThumb = px
      prevMediaTime = mediaTime

      if (isDup && prevFrameIndex !== null) {
        const src = frames.find((f) => f.frameIndex === prevFrameIndex)
        frames.push({ ...base, kind: 'duplicate', duplicateOf: src?.duplicateOf ?? prevFrameIndex })
        done++
        onProgress?.(stats(), null)
        continue
      }
      prevFrameIndex = frameIndex

      // Antrean terbatas: tunggu sampai worker punya ruang.
      while (inflight.size >= MAX_IN_FLIGHT) await Promise.race(inflight)
      signal.throwIfAborted()

      const bitmap = await createImageBitmap(video, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'medium' })
      const slot: PoseFrame = { ...base, kind: 'no-pose' }
      frames.push(slot)
      const job = client
        .detect(bitmap, timestamp * 1000)
        .then((r) => {
          inferMs.push(r.inferenceMs)
          const c = assessFrame(r.landmarks)
          Object.assign(slot, {
            kind: r.landmarks ? 'pose' : 'no-pose',
            landmarks: r.landmarks,
            level: c.level,
            score: c.score,
            bodyComplete: c.bodyComplete,
          } satisfies Partial<PoseFrame>)
          done++
          onProgress?.(stats(), slot)
        })
        .catch(() => {
          slot.kind = 'unread'
          done++
        })
        .finally(() => inflight.delete(job))
      inflight.add(job)
      maxInFlight = Math.max(maxInFlight, inflight.size)
    }
    await Promise.all(inflight)
    signal.throwIfAborted()
    // Duplikat mewarisi hasil frame asalnya (data yang sama), ditandai tetap sebagai duplikat.
    for (const f of frames) {
      if (f.kind !== 'duplicate' || f.duplicateOf === null) continue
      const src = frames.find((s) => s.frameIndex === f.duplicateOf)
      if (src) Object.assign(f, { landmarks: src.landmarks, level: src.level, score: src.score, bodyComplete: src.bodyComplete })
    }
    const final = stats()
    onProgress?.(final, null)
    return { frames, stats: final }
  } finally {
    video.removeAttribute('src')
    video.load()
    thumb.width = thumb.height = 0
  }
}
