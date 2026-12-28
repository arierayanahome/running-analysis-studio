/**
 * 0.11.15: alat bantu baca di atas video (tampak samping) — garis plumb dari pinggul, jejak pinggul 1 detik,
 * navigasi antar initial contact, dan satu fungsi penggambar overlay yang dipakai pemutar & ekspor PNG.
 * Semua koordinat landmark ternormalisasi 0–1; titik tengah pinggul tidak terpengaruh label kaki tertukar.
 */
import type { GaitEvent, IcMark, Side } from '../biomechanics/types'
import { L, LANDMARK_COUNT, LANDMARK_STRIDE } from './landmarks'
import { drawAngleLabels, drawSkeleton, findFrameAt, type ContentRect } from './skeleton'

export interface SkeletonOverlay {
  /** urut naik */
  timestamps: readonly number[]
  data: readonly (Float32Array | null)[]
  /** jarak antar frame hasil (detik), untuk toleransi pencarian */
  frameStep: number
  skeleton: boolean
  /** tampilkan label sudut sendi */
  angles: boolean
  /** garis plumb & jejak pinggul (hanya tampak samping) */
  plumb: boolean
  trail: boolean
  /** titik metrik posisi kaki di tiap IC */
  marks: readonly IcMark[]
}

/** Titik di bawah ini tidak dipakai untuk alat bantu (sama dengan batas label sudut). */
const GUIDE_MIN_VIS = 0.5
export const TRAIL_SEC = 1
export const SIDE_NAME: Record<Side, string> = { left: 'kiri', right: 'kanan' }

const pt = (d: Float32Array, i: number) => {
  const o = i * LANDMARK_STRIDE
  return d[o + 3]! >= GUIDE_MIN_VIS && Number.isFinite(d[o]!) && Number.isFinite(d[o + 1]!) ? { x: d[o]!, y: d[o + 1]! } : null
}

/** Titik tengah pinggul (kedua pinggul harus terbaca). */
export function pelvisOf(d: Float32Array | null): { x: number; y: number } | null {
  if (!d || d.length < LANDMARK_COUNT * LANDMARK_STRIDE) return null
  const a = pt(d, L.leftHip)
  const b = pt(d, L.rightHip)
  return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null
}

/** Titik kaki terendah yang terbaca (pergelangan, tumit, ujung kaki) = perkiraan garis tanah. */
export function groundOf(d: Float32Array | null): number | null {
  if (!d || d.length < LANDMARK_COUNT * LANDMARK_STRIDE) return null
  let y: number | null = null
  for (const i of [L.leftAnkle, L.rightAnkle, L.leftHeel, L.rightHeel, L.leftFootIndex, L.rightFootIndex]) {
    const p = pt(d, i)
    if (p && (y === null || p.y > y)) y = p.y
  }
  return y
}

/** IC yang tampil pada waktu t (dalam toleransi setengah frame). */
export function markAt(marks: readonly IcMark[], t: number, tol: number): IcMark | null {
  let best: IcMark | null = null
  for (const m of marks) if (Math.abs(m.timestamp - t) <= tol && (!best || Math.abs(m.timestamp - t) < Math.abs(best.timestamp - t))) best = m
  return best
}

export interface TrailPoint {
  x: number
  y: number
  /** 0 = paling lama, 1 = sekarang */
  age: number
  /** awal potongan baru (ada celah sebelumnya) */
  gap: boolean
}

/** Lintasan pinggul pada TRAIL_SEC terakhir sampai frame i; celah > 2,5 frame memutus garis. */
export function trailPoints(timestamps: readonly number[], data: readonly (Float32Array | null)[], i: number, frameStep: number, sec = TRAIL_SEC): TrailPoint[] {
  const t = timestamps[i]
  if (t === undefined) return []
  let k0 = i
  while (k0 > 0 && t - timestamps[k0 - 1]! <= sec) k0--
  const out: TrailPoint[] = []
  let lastT: number | null = null
  for (let k = k0; k <= i; k++) {
    const p = pelvisOf(data[k] ?? null)
    if (!p) continue
    const tk = timestamps[k]!
    out.push({ x: p.x, y: p.y, age: 1 - (t - tk) / sec, gap: lastT !== null && tk - lastT > Math.max(2.5 * frameStep, 0.1) })
    lastT = tk
  }
  return out
}

export interface IcNav {
  total: number
  /** IC yang sedang tampil (1-based) */
  current: { n: number; side: Side; timestamp: number } | null
  prev: number | null
  next: number | null
}

/** Navigasi antar initial contact (kiri & kanan bergantian, urut waktu). */
export function icNav(events: readonly GaitEvent[] | null, t: number, tol: number): IcNav {
  const ics = (events ?? []).filter((e) => e.type === 'IC').sort((a, b) => a.timestamp - b.timestamp)
  let current: IcNav['current'] = null
  let prev: number | null = null
  let next: number | null = null
  ics.forEach((e, k) => {
    if (Math.abs(e.timestamp - t) <= tol) current = { n: k + 1, side: e.side, timestamp: e.timestamp }
    else if (e.timestamp < t) prev = e.timestamp
    else if (next === null) next = e.timestamp
  })
  return { total: ics.length, current, prev, next }
}

export const footPosText = (m: IcMark) => `kaki ${SIDE_NAME[m.side]} ${Math.round(Math.abs(m.footPos))}% tungkai ${m.footPos >= 0 ? 'di depan' : 'di belakang'} pinggul`

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, scale: number, rect: ContentRect) {
  ctx.font = `600 ${11 * scale}px system-ui, sans-serif`
  ctx.textBaseline = 'middle'
  const w = ctx.measureText(text).width + 8 * scale
  const h = 16 * scale
  const lx = Math.min(Math.max(rect.x + 2 * scale, x), rect.x + rect.width - w - 2 * scale)
  const ly = Math.min(Math.max(rect.y + 2 * scale, y), rect.y + rect.height - h - 2 * scale)
  ctx.fillStyle = 'rgba(0,0,0,0.7)'
  ctx.fillRect(lx, ly, w, h)
  ctx.fillStyle = color
  ctx.fillText(text, lx + 4 * scale, ly + h / 2)
}

export const PLUMB_COLOR = '#f5f7fa'
export const FOOT_COLOR = '#ffb547'
export const TRAIL_COLOR = '232, 121, 249'

export function drawPlumb(ctx: CanvasRenderingContext2D, d: Float32Array, mark: IcMark | null, rect: ContentRect, scale = 1): void {
  const pv = mark ? mark.pelvis : pelvisOf(d)
  if (!pv) return
  const gy = Math.max(groundOf(d) ?? pv.y + 0.3, mark ? mark.heel.y : 0)
  const X = (x: number) => rect.x + x * rect.width
  const Y = (y: number) => rect.y + y * rect.height
  ctx.save()
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'
  ctx.lineWidth = 3.5 * scale
  ctx.setLineDash([6 * scale, 5 * scale])
  ctx.beginPath()
  ctx.moveTo(X(pv.x), Y(pv.y))
  ctx.lineTo(X(pv.x), Y(gy) + 6 * scale)
  ctx.stroke()
  ctx.strokeStyle = PLUMB_COLOR
  ctx.lineWidth = 1.5 * scale
  ctx.stroke()
  ctx.setLineDash([])
  if (mark) {
    const y = Y(gy) + 6 * scale
    ctx.strokeStyle = FOOT_COLOR
    ctx.lineWidth = 2.5 * scale
    ctx.beginPath()
    ctx.moveTo(X(pv.x), y)
    ctx.lineTo(X(mark.heel.x), y)
    ctx.moveTo(X(mark.heel.x), y - 5 * scale)
    ctx.lineTo(X(mark.heel.x), y + 5 * scale)
    ctx.stroke()
    label(ctx, footPosText(mark), Math.min(X(pv.x), X(mark.heel.x)) - 10 * scale, y + 8 * scale, FOOT_COLOR, scale, rect)
  }
  ctx.restore()
}

export function drawTrail(ctx: CanvasRenderingContext2D, pts: readonly TrailPoint[], rect: ContentRect, scale = 1): void {
  if (pts.length < 2) return
  ctx.save()
  ctx.lineCap = 'round'
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1]!
    const b = pts[k]!
    if (b.gap) continue
    ctx.strokeStyle = `rgba(${TRAIL_COLOR}, ${(0.15 + 0.85 * b.age).toFixed(2)})`
    ctx.lineWidth = 2.5 * scale
    ctx.beginPath()
    ctx.moveTo(rect.x + a.x * rect.width, rect.y + a.y * rect.height)
    ctx.lineTo(rect.x + b.x * rect.width, rect.y + b.y * rect.height)
    ctx.stroke()
  }
  ctx.restore()
}

/** Gambar semua overlay yang menyala untuk waktu t. Dipakai pemutar (layar) dan ekspor PNG (resolusi video). */
export function paintOverlay(ctx: CanvasRenderingContext2D, ov: SkeletonOverlay, t: number, rect: ContentRect, scale = 1): void {
  const i = findFrameAt(ov.timestamps, t, ov.frameStep)
  const data = i === null ? null : ov.data[i]
  if (i === null || !data) return
  if (ov.trail) drawTrail(ctx, trailPoints(ov.timestamps, ov.data, i, ov.frameStep), rect, scale)
  if (ov.plumb) drawPlumb(ctx, data, markAt(ov.marks, ov.timestamps[i]!, ov.frameStep / 2 + 1e-3), rect, scale)
  if (ov.skeleton) drawSkeleton(ctx, data, rect, scale)
  if (ov.skeleton && ov.angles) drawAngleLabels(ctx, data, rect, scale)
}
