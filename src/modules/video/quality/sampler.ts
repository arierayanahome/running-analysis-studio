/**
 * Mengambil sampel frame untuk Video Quality Check di browser.
 *
 * Memakai elemen <video> TERSENDIRI (tidak mengganggu player) dan kanvas kecil (320 px).
 * Frame tidak disimpan: hanya angka metrik yang dikembalikan. Dapat dibatalkan (AbortSignal).
 */
import type { FrameSamples } from './evaluate'
import { downscale, estimateShift, laplacianVariance, meanAbsDiff, meanLuma, toGray, type GrayFrame } from './metrics'

export interface SampleOptions {
  start: number
  end: number
  /** FPS file (untuk jendela frame berurutan). null = jendela berurutan dilewati. */
  fps: number | null
  signal?: AbortSignal
  onProgress?: (fraction: number) => void
}

const SAMPLE_WIDTH = 320
const SPREAD_POINTS = 8
const PAIR_POINTS = 6
const PAIR_GAP_SEC = 0.5
const WINDOW_FRAMES = 31

function once(el: HTMLMediaElement, ok: string, timeoutMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (fn: () => void) => {
      clearTimeout(timer)
      el.removeEventListener(ok, onOk)
      el.removeEventListener('error', onErr)
      signal?.removeEventListener('abort', onAbort)
      fn()
    }
    const onOk = () => done(resolve)
    const onErr = () => done(() => reject(new Error('Video gagal didekode saat sampling.')))
    const onAbort = () => done(() => reject(new DOMException('Dibatalkan', 'AbortError')))
    const timer = setTimeout(() => done(() => reject(new Error('Waktu sampling habis.'))), timeoutMs)
    el.addEventListener(ok, onOk)
    el.addEventListener('error', onErr)
    signal?.addEventListener('abort', onAbort)
  })
}

export async function sampleFrames(url: string, opts: SampleOptions): Promise<FrameSamples> {
  const { start, end, fps, signal, onProgress } = opts
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas 2D tidak tersedia.')

  try {
    await once(video, 'loadedmetadata', 20_000, signal)
    const w = SAMPLE_WIDTH
    const h = Math.max(2, Math.round((video.videoHeight / video.videoWidth) * w)) & ~1
    canvas.width = w
    canvas.height = h
    const segEnd = Math.min(end, video.duration || end)

    const grab = async (t: number): Promise<GrayFrame> => {
      signal?.throwIfAborted()
      video.currentTime = Math.min(Math.max(0, t), Math.max(0, segEnd - 0.001))
      await once(video, 'seeked', 10_000, signal)
      ctx.drawImage(video, 0, 0, w, h)
      return toGray(ctx.getImageData(0, 0, w, h).data, w, h)
    }

    const total = SPREAD_POINTS + PAIR_POINTS + (fps ? WINDOW_FRAMES : 0)
    let done = 0
    const tick = () => onProgress?.(++done / total)
    const span = Math.max(0, segEnd - start)

    // 1. Titik tersebar: pencahayaan & ketajaman. 6 titik pertama juga awal pasangan gerak kamera.
    const lumaMeans: number[] = []
    const sharpness: number[] = []
    const pairStarts: { t: number; small: GrayFrame }[] = []
    for (let i = 0; i < SPREAD_POINTS; i++) {
      const t = start + ((i + 0.5) / SPREAD_POINTS) * span
      const f = await grab(t)
      lumaMeans.push(meanLuma(f))
      sharpness.push(laplacianVariance(f))
      if (pairStarts.length < PAIR_POINTS && t + PAIR_GAP_SEC <= segEnd) pairStarts.push({ t, small: downscale(f, 2) })
      tick()
    }

    // 2. Gerak kamera: pergeseran latar antar frame berjarak 0,5 detik (% lebar / detik).
    const cameraShiftPctPerSec: number[] = []
    for (const p of pairStarts) {
      const b = downscale(await grab(p.t + PAIR_GAP_SEC), 2)
      const s = estimateShift(p.small, b, 12)
      cameraShiftPctPerSec.push((Math.hypot(s.dx, s.dy) / p.small.width) * 100 / PAIR_GAP_SEC)
      tick()
    }
    done = SPREAD_POINTS + PAIR_POINTS

    // 3. Jendela frame berurutan di tengah segmen: deteksi frame duplikat.
    const consecutiveDiffs: number[] = []
    if (fps) {
      const n = Math.min(WINDOW_FRAMES, Math.floor(span * fps))
      const first = Math.max(0, Math.floor(((start + segEnd) / 2) * fps) - (n >> 1))
      let prev: GrayFrame | null = null
      for (let i = 0; i < n; i++) {
        const f = await grab((first + i + 0.5) / fps)
        if (prev) consecutiveDiffs.push(meanAbsDiff(prev, f))
        prev = f
        tick()
      }
    }
    onProgress?.(1)
    return { sampleWidth: w, lumaMeans, sharpness, consecutiveDiffs, cameraShiftPctPerSec }
  } finally {
    video.removeAttribute('src')
    video.load()
    canvas.width = canvas.height = 0
  }
}
