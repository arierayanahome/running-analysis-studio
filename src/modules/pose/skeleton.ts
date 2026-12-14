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

/**
 * Label sudut sendi pada skeleton (tampilan): fleksi lutut (0° = lurus) dan sudut siku.
 * Dihitung dari titik yang digambar, hanya bila ketiga titik cukup terlihat.
 */
export function drawAngleLabels(ctx: CanvasRenderingContext2D, data: Float32Array, rect: ContentRect, scale = 1): void {
  if (data.length < LANDMARK_COUNT * LANDMARK_STRIDE) return
  const pt = (i: number) => {
    const o = i * LANDMARK_STRIDE
    if (!(data[o + 3]! >= LABEL_MIN_VISIBILITY)) return null
    return { x: rect.x + data[o]! * rect.width, y: rect.y + data[o + 1]! * rect.height }
  }
  const joints: { a: number; b: number; c: number; flex: boolean; tag: string }[] = [
    { a: 23, b: 25, c: 27, flex: true, tag: 'L' },
    { a: 24, b: 26, c: 28, flex: true, tag: 'R' },
    { a: 11, b: 13, c: 15, flex: false, tag: 'L' },
    { a: 12, b: 14, c: 16, flex: false, tag: 'R' },
  ]
  ctx.save()
  ctx.font = `600 ${11 * scale}px system-ui, sans-serif`
  ctx.textBaseline = 'middle'
  for (const j of joints) {
    const a = pt(j.a)
    const b = pt(j.b)
    const c = pt(j.c)
    if (!a || !b || !c) continue
    const ux = a.x - b.x
    const uy = a.y - b.y
    const vx = c.x - b.x
    const vy = c.y - b.y
    const n = Math.hypot(ux, uy) * Math.hypot(vx, vy)
    if (n < 1e-6) continue
    const inner = (Math.acos(Math.min(1, Math.max(-1, (ux * vx + uy * vy) / n))) * 180) / Math.PI
    const text = `${j.tag} ${Math.round(j.flex ? 180 - inner : inner)}°`
    const w = ctx.measureText(text).width + 8 * scale
    const h = 16 * scale
    const x = b.x + 8 * scale
    const y = b.y - h / 2
    ctx.fillStyle = 'rgba(0,0,0,0.65)'
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = j.flex ? '#d4ff3a' : '#7dd3fc'
    ctx.fillText(text, x + 4 * scale, b.y)
  }
  ctx.restore()
}

const LABEL_MIN_VISIBILITY = 0.5
