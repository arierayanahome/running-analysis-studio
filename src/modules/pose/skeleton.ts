/**
 * Menggambar skeleton di atas video (Canvas 2D) dan memilih frame hasil yang sesuai
 * dengan waktu tampil. Warna mengikuti visibility landmark (keyakinan per titik).
 */
import { LANDMARK_COUNT, LANDMARK_STRIDE, POSE_CONNECTIONS } from './landmarks'

export const SKELETON_COLORS = {
  high: '#3ddc97',
  medium: '#f5c044',
  low: '#ff9a4d',
} as const

/** Di bawah ini titik/garis tidak digambar (tidak cukup andal untuk ditampilkan). */
export const MIN_DRAW_VISIBILITY = 0.3
const FACE = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])

export function colorFor(visibility: number): string | null {
  if (!(visibility >= MIN_DRAW_VISIBILITY)) return null
  return visibility >= 0.8 ? SKELETON_COLORS.high : visibility >= 0.5 ? SKELETON_COLORS.medium : SKELETON_COLORS.low
}

export interface ContentRect {
  x: number
  y: number
  width: number
  height: number
}

/** Area gambar video di dalam kotak elemen (object-fit: contain). */
export function containRect(boxW: number, boxH: number, videoW: number, videoH: number): ContentRect {
  if (!(videoW > 0 && videoH > 0 && boxW > 0 && boxH > 0)) return { x: 0, y: 0, width: boxW, height: boxH }
  const scale = Math.min(boxW / videoW, boxH / videoH)
  const width = videoW * scale
  const height = videoH * scale
  return { x: (boxW - width) / 2, y: (boxH - height) / 2, width, height }
}

/**
 * Indeks frame hasil untuk waktu tampil t: frame terakhir dengan timestamp ≤ t (+ toleransi
 * setengah frame). null bila tidak ada frame dekat (di luar segmen atau celah).
 */
export function findFrameAt(timestamps: readonly number[], t: number, frameDuration: number, maxGapFrames = 1.5): number | null {
  if (timestamps.length === 0) return null
  const target = t + frameDuration * 0.5
  let lo = 0
  let hi = timestamps.length - 1
  if (timestamps[0]! > target) return null
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (timestamps[mid]! <= target) lo = mid
    else hi = mid - 1
  }
  return t - timestamps[lo]! <= frameDuration * maxGapFrames ? lo : null
}

export function drawSkeleton(ctx: CanvasRenderingContext2D, data: Float32Array, rect: ContentRect, scale = 1): void {
  if (data.length < LANDMARK_COUNT * LANDMARK_STRIDE) return
  const px = (i: number) => rect.x + data[i * LANDMARK_STRIDE]! * rect.width
  const py = (i: number) => rect.y + data[i * LANDMARK_STRIDE + 1]! * rect.height
  const vis = (i: number) => data[i * LANDMARK_STRIDE + 3]!

  ctx.save()
  ctx.lineCap = 'round'
  // Garis: bayangan gelap tipis agar kontras di latar terang.
  for (const pass of ['shadow', 'line'] as const) {
    for (const [a, b] of POSE_CONNECTIONS) {
      const color = colorFor(Math.min(vis(a), vis(b)))
      if (!color) continue
      const face = FACE.has(a) || FACE.has(b)
      ctx.lineWidth = (face ? 1.5 : 3) * scale + (pass === 'shadow' ? 2 * scale : 0)
      ctx.strokeStyle = pass === 'shadow' ? 'rgba(0,0,0,0.55)' : color
      ctx.globalAlpha = face ? 0.6 : 1
      ctx.beginPath()
      ctx.moveTo(px(a), py(a))
      ctx.lineTo(px(b), py(b))
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    if (FACE.has(i)) continue
    const color = colorFor(vis(i))
    if (!color) continue
    ctx.beginPath()
    ctx.arc(px(i), py(i), 3.5 * scale, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 1.5 * scale
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'
    ctx.stroke()
  }
  ctx.restore()
}
