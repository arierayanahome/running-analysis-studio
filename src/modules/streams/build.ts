/** GpxPoint[] → ActivityStream (tanpa koordinat). */
import type { ActivityStream } from '../storage/types'
import { haversine, type GpxPoint } from './gpx'
import { heldSpans, MAX_SPEED, MIN_MOVING_SPEED } from './held'

// > 8 m/dtk (±2:05/km) dianggap lompatan GPS, bukan lari
export { MAX_SPEED, MIN_MOVING_SPEED }

export const MAX_MOVING_GAP = 30

const r1 = (v: number) => Math.round(v * 10) / 10
const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

export function buildStream(pts: readonly GpxPoint[], meta: { activityId: string; fileName: string; importedAt: number }): ActivityStream | null {
  if (pts.length < 2) return null
  const t0 = pts[0]!.t
  const t: number[] = [0]
  const d: number[] = [0]
  const moving: boolean[] = [false]
  const intervals: number[] = []
  let dist = 0
  let gaps = 0
  let jumps = 0
  const segs = pts.map((b, i) => {
    const a = pts[i - 1]
    if (!a) return 0
    // 10K: jarak dari perangkat (FIT/TCX) bila ada di kedua titik; selain itu dari posisi GPS; tanpa keduanya 0
    return a.dist != null && b.dist != null
      ? Math.max(0, b.dist - a.dist)
      : a.lat !== null && a.lon !== null && b.lat !== null && b.lon !== null
        ? haversine(a.lat, a.lon, b.lat, b.lon)
        : 0
  })
  const secs = pts.map((p) => (p.t - t0) / 1000)
  // 0.11.58: posisi yang tertahan beberapa detik diratakan (lihat held.ts)
  for (const { from, to, speed } of heldSpans(secs, segs)) for (let i = from; i <= to; i++) segs[i] = speed * (secs[i]! - secs[i - 1]!)
  for (let i = 1; i < pts.length; i++) {
    const b = pts[i]!
    const dt = (b.t - pts[i - 1]!.t) / 1000
    const seg = segs[i]!
    intervals.push(dt)
    if (dt > MAX_MOVING_GAP) gaps++
    const speed = dt > 0 ? seg / dt : Infinity
    let isMoving = dt > 0 && dt <= MAX_MOVING_GAP && speed >= MIN_MOVING_SPEED
    if (speed > MAX_SPEED && seg > 5) {
      jumps++
      isMoving = false
    } else dist += seg
    t.push(Math.round((b.t - t0) / 100) / 10)
    d.push(r1(dist))
    moving.push(isMoving)
  }
  const has = (k: 'ele' | 'hr' | 'cad') => pts.filter((p) => p[k] !== null).length >= pts.length * 0.2
  const cadRaw = pts.map((p) => p.cad).filter((c): c is number => c !== null)
  // Banyak pengekspor (format Garmin) mencatat cadence per kaki (±80–95); lari umumnya 140–200 langkah/menit.
  const cadDoubled = cadRaw.length > 0 && median(cadRaw) < 120
  return {
    activityId: meta.activityId,
    version: 1,
    source: 'gpx',
    fileName: meta.fileName.slice(0, 200),
    startTime: t0,
    t,
    d,
    moving,
    ele: has('ele') ? pts.map((p) => (p.ele === null ? null : r1(p.ele))) : null,
    hr: has('hr') ? pts.map((p) => p.hr) : null,
    cad: cadRaw.length >= pts.length * 0.2 ? pts.map((p) => (p.cad === null ? null : Math.round(cadDoubled ? p.cad * 2 : p.cad))) : null,
    quality: { points: pts.length, medianSampleSec: r1(median(intervals)), gaps, jumps, cadDoubled },
    importedAt: meta.importedAt,
  }
}

/** Ringkasan dari stream (dipakai juga untuk Activity hasil import GPX). */
export function streamTotals(s: Pick<ActivityStream, 't' | 'd' | 'moving' | 'hr' | 'ele'>) {
  let movingSec = 0
  for (let i = 1; i < s.t.length; i++) if (s.moving[i]) movingSec += s.t[i]! - s.t[i - 1]!
  const hrs = (s.hr ?? []).filter((h): h is number => h !== null)
  return {
    distanceM: s.d.at(-1) ?? 0,
    movingSec: Math.round(movingSec),
    elapsedSec: Math.round(s.t.at(-1) ?? 0),
    avgHr: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null,
    maxHr: hrs.length ? Math.max(...hrs) : null,
    elevationGainM: s.ele ? Math.round(elevationGainLoss(s.ele).gain) : null,
  }
}

/** Naik/turun dengan histeresis 3 m (meredam derau elevasi GPS). Kumulatif per titik. */
export function elevationGainLoss(ele: readonly (number | null)[], threshold = 3) {
  const cg: number[] = []
  const cl: number[] = []
  let ref: number | null = null
  let gain = 0
  let loss = 0
  for (const e of ele) {
    if (e !== null) {
      if (ref === null) ref = e
      else if (e - ref >= threshold) {
        gain += e - ref
        ref = e
      } else if (ref - e >= threshold) {
        loss += ref - e
        ref = e
      }
    }
    cg.push(gain)
    cl.push(loss)
  }
  return { gain, loss, cg, cl }
}
