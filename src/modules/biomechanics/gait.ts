/**
 * Estimasi event gait dari landmark 2D.
 *
 * Side view — metode Zeni dkk. (2008) diadaptasi ke 2D: posisi horizontal kaki relatif
 * terhadap panggul (dinormalisasi panjang tungkai, searah lari):
 *   IC (initial contact) = puncak maksimum posisi tumit (kaki paling depan),
 *   TO (toe-off)         = puncak minimum posisi ujung kaki (kaki paling belakang),
 *   MS (midstance)       = di antara IC dan TO, saat kaki melintas tepat di bawah panggul.
 * Frontal — proksi kontak: titik terendah pergelangan kaki di gambar (y maksimum).
 *
 * Event hanya ditentukan dari frame nyata (tanpa interpolasi). Resolusi waktu = 1 frame.
 */
import { L } from '../pose/landmarks'
import { midpoint } from './geometry'
import type { PFrame } from './frames'
import { median } from './stats'
import type { GaitEvent, Side } from './types'

export interface Sample {
  t: number
  frameIndex: number
  v: number
}

export const SIDES: Side[] = ['left', 'right']
export const LEG = {
  left: { hip: L.leftHip, knee: L.leftKnee, ankle: L.leftAnkle, heel: L.leftHeel, toe: L.leftFootIndex },
  right: { hip: L.rightHip, knee: L.rightKnee, ankle: L.rightAnkle, heel: L.rightHeel, toe: L.rightFootIndex },
} as const

export const pelvis = (f: PFrame) => midpoint(f.pts[L.leftHip]!, f.pts[L.rightHip]!)

/** Median bergerak 3 titik, hanya di antara sampel yang bersambung (tanpa celah). */
export function smooth3(s: Sample[], maxGap: number): Sample[] {
  return s.map((p, i) => {
    const a = s[i - 1]
    const b = s[i + 1]
    if (!a || !b || p.t - a.t > maxGap || b.t - p.t > maxGap) return p
    const v = [a.v, p.v, b.v].sort((x, y) => x - y)[1]!
    return { ...p, v }
  })
}

/**
 * Puncak maksimum lokal dengan syarat:
 * - prominence ≥ minProm terhadap minimum dalam jendela ±window detik,
 * - data bersambung (tanpa celah > maxGap) minimal `edge` detik di kedua sisi puncak,
 * - jarak antar-puncak ≥ minSep (puncak lebih tinggi menang).
 */
export function findPeaks(s: Sample[], o: { minProm: number; window: number; minSep: number; maxGap: number; edge: number }): Sample[] {
  const cand: Sample[] = []
  // batas bagian bersambung
  const runStart: number[] = []
  const runEnd: number[] = []
  let start = 0
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && s[i]!.t - s[i - 1]!.t > o.maxGap) start = i
    runStart[i] = start
  }
  let end = s.length - 1
  for (let i = s.length - 1; i >= 0; i--) {
    if (i < s.length - 1 && s[i + 1]!.t - s[i]!.t > o.maxGap) end = i
    runEnd[i] = end
  }
  for (let i = 1; i < s.length - 1; i++) {
    const p = s[i]!
    if (runStart[i]! > i - 1 || runEnd[i]! < i + 1) continue
    if (p.t - s[runStart[i]!]!.t < o.edge || s[runEnd[i]!]!.t - p.t < o.edge) continue
    let isMax = true
    let lo = Infinity
    for (let j = runStart[i]!; j <= runEnd[i]!; j++) {
      const q = s[j]!
      if (Math.abs(q.t - p.t) > o.window) continue
      if (q.v > p.v || (q.v === p.v && j < i)) isMax = false
      lo = Math.min(lo, q.v)
    }
    if (isMax && p.v - lo >= o.minProm) cand.push(p)
  }
  const picked: Sample[] = []
  for (const c of [...cand].sort((a, b) => b.v - a.v)) if (picked.every((p) => Math.abs(p.t - c.t) >= o.minSep)) picked.push(c)
  return picked.sort((a, b) => a.t - b.t)
}

export interface EventOptions {
  legLen: number
  dir: 1 | -1
  frameDt: number
}

/** Seri posisi kaki relatif panggul (side view), satuan panjang tungkai, positif = di depan. */
export function footSeries(frames: readonly PFrame[], side: Side, part: 'heel' | 'toe', o: EventOptions): Sample[] {
  const leg = LEG[side]
  const out: Sample[] = []
  for (const f of frames) {
    const pv = pelvis(f)
    const foot = f.pts[leg[part]] ?? f.pts[leg.ankle]
    if (!pv || !foot) continue
    out.push({ t: f.timestamp, frameIndex: f.frameIndex, v: ((foot.x - pv.x) * o.dir) / o.legLen })
  }
  return out
}

const peakOpts = (frameDt: number, minProm: number) => {
  const maxGap = Math.max(0.15, 2.5 * frameDt)
  return { minProm, window: 0.25, minSep: 0.35, maxGap, edge: Math.min(0.1, 2 * frameDt) }
}

/**
 * Median-3 meredam derau tetapi bisa menggeser puncak yang tidak simetris 1 frame.
 * Puncak dari seri halus diperhalus ke maksimum data mentah dalam ±1 frame.
 */
function refine(raw: Sample[], peaks: Sample[], maxGap: number): Sample[] {
  return peaks.map((p) => {
    const i = raw.findIndex((r) => r.frameIndex === p.frameIndex)
    if (i < 0) return p
    let best = raw[i]!
    for (const j of [i - 1, i + 1]) {
      const q = raw[j]
      if (q && Math.abs(q.t - raw[i]!.t) <= maxGap && q.v > best.v) best = q
    }
    return best
  })
}

export function sagittalEvents(frames: readonly PFrame[], o: EventOptions): GaitEvent[] {
  const events: GaitEvent[] = []
  const maxGap = Math.max(0.15, 2.5 * o.frameDt)
  for (const side of SIDES) {
    const heelRaw = footSeries(frames, side, 'heel', o)
    const toeRaw = footSeries(frames, side, 'toe', o).map((p) => ({ ...p, v: -p.v }))
    const heel = smooth3(heelRaw, maxGap)
    const ics = refine(heelRaw, findPeaks(heel, peakOpts(o.frameDt, 0.15)), maxGap)
    const tos = refine(toeRaw, findPeaks(smooth3(toeRaw, maxGap), peakOpts(o.frameDt, 0.15)), maxGap)
    for (const p of ics) events.push({ type: 'IC', side, timestamp: p.t, frameIndex: p.frameIndex })
    for (const p of tos) events.push({ type: 'TO', side, timestamp: p.t, frameIndex: p.frameIndex })
    // MS: frame pertama setelah IC (sebelum TO) saat kaki berada di/belakang panggul
    for (const ic of ics) {
      const to = tos.find((x) => x.t > ic.t && x.t - ic.t <= 0.6)
      if (!to) continue
      const ms = heel.find((x) => x.t > ic.t && x.t < to.t && x.v <= 0)
      if (ms) events.push({ type: 'MS', side, timestamp: ms.t, frameIndex: ms.frameIndex })
    }
  }
  return events.sort((a, b) => a.timestamp - b.timestamp)
}

/** Frontal: kontak ≈ pergelangan kaki pada titik terendah di gambar. */
export function frontalEvents(frames: readonly PFrame[], o: { legLen: number; frameDt: number }): GaitEvent[] {
  const events: GaitEvent[] = []
  const maxGap = Math.max(0.15, 2.5 * o.frameDt)
  for (const side of SIDES) {
    const s: Sample[] = []
    for (const f of frames) {
      const a = f.pts[LEG[side].ankle]
      if (a) s.push({ t: f.timestamp, frameIndex: f.frameIndex, v: a.y / o.legLen })
    }
    for (const p of findPeaks(smooth3(s, maxGap), peakOpts(o.frameDt, 0.04)))
      events.push({ type: 'IC', side, timestamp: p.t, frameIndex: p.frameIndex })
  }
  return events.sort((a, b) => a.timestamp - b.timestamp)
}

export interface StepInterval {
  /** sisi kaki yang mendarat di akhir langkah */
  side: Side
  start: number
  end: number
  dur: number
}

export interface Timing {
  steps: StepInterval[]
  strides: { side: Side; start: number; dur: number }[]
  contacts: { side: Side; ic: number; to: number; dur: number }[]
  flights: { side: Side; to: number; dur: number }[]
}

const STEP = { min: 0.2, max: 0.6 }
const STRIDE = { min: 0.45, max: 1.3 }

/** Waktu langkah, stride, kontak, dan melayang dari daftar event (dengan batas kewajaran lari). */
export function timing(events: readonly GaitEvent[]): Timing {
  const ics = events.filter((e) => e.type === 'IC')
  const tos = events.filter((e) => e.type === 'TO')
  const steps: StepInterval[] = []
  for (let i = 1; i < ics.length; i++) {
    const a = ics[i - 1]!
    const b = ics[i]!
    const dur = b.timestamp - a.timestamp
    if (a.side !== b.side && dur >= STEP.min && dur <= STEP.max) steps.push({ side: b.side, start: a.timestamp, end: b.timestamp, dur })
  }
  const strides: Timing['strides'] = []
  const contacts: Timing['contacts'] = []
  const flights: Timing['flights'] = []
  for (const side of SIDES) {
    const own = ics.filter((e) => e.side === side)
    for (let i = 1; i < own.length; i++) {
      const dur = own[i]!.timestamp - own[i - 1]!.timestamp
      if (dur >= STRIDE.min && dur <= STRIDE.max) strides.push({ side, start: own[i - 1]!.timestamp, dur })
    }
    for (const ic of own) {
      const nextIc = own.find((e) => e.timestamp > ic.timestamp)
      const to = tos.find((e) => e.side === side && e.timestamp > ic.timestamp && (!nextIc || e.timestamp < nextIc.timestamp))
      if (!to) continue
      const dur = to.timestamp - ic.timestamp
      if (dur >= 0.08 && dur <= 0.6) contacts.push({ side, ic: ic.timestamp, to: to.timestamp, dur })
    }
    for (const to of tos.filter((e) => e.side === side)) {
      const nextOther = ics.find((e) => e.side !== side && e.timestamp > to.timestamp)
      if (!nextOther) continue
      const dur = nextOther.timestamp - to.timestamp
      if (dur >= 0 && dur <= 0.35) flights.push({ side, to: to.timestamp, dur })
    }
  }
  return { steps, strides, contacts, flights }
}

export const medianOf = (xs: number[]) => median(xs)

export type GaitPhase = 'loading' | 'midstance' | 'swing'

export const PHASE_LABEL: Record<GaitPhase, string> = {
  loading: 'Initial contact → loading',
  midstance: 'Midstance → toe-off',
  swing: 'Swing',
}

/**
 * Fase gait perkiraan pada waktu t untuk satu kaki, dari event terdekat sebelum dan
 * sesudahnya (harus ada keduanya, berjarak ≤ 0,9 s). null = di luar rentang event.
 */
export function phaseAt(events: readonly GaitEvent[], side: Side, t: number, tol = 1e-3): GaitPhase | null {
  let prev: GaitEvent | null = null
  let next: GaitEvent | null = null
  for (const e of events) {
    if (e.side !== side) continue
    if (e.timestamp <= t + tol) prev = e
    else {
      next = e
      break
    }
  }
  if (!prev || !next || next.timestamp - prev.timestamp > 0.9) return null
  return prev.type === 'IC' ? 'loading' : prev.type === 'MS' ? 'midstance' : 'swing'
}
