/**
 * TCX (Garmin Training Center XML) → titik rekaman (Phase 10K). Dibaca per <Trackpoint> berdasarkan nama tag tanpa
 * namespace: Time, LatitudeDegrees/LongitudeDegrees, AltitudeMeters, DistanceMeters, HeartRateBpm/Value, Cadence/RunCadence.
 */
import type { GpxPoint } from './gpx'

const numOf = (body: string, re: RegExp) => {
  const m = body.match(re)
  if (!m) return null
  const v = Number(m[1])
  return Number.isFinite(v) ? v : null
}
const tag = (name: string) => new RegExp(`<(?:\\w+:)?${name}>\\s*([-\\d.eE+]+)\\s*</(?:\\w+:)?${name}>`, 'i')
const RE = {
  time: /<(?:\w+:)?Time>([^<]+)<\/(?:\w+:)?Time>/i,
  lat: tag('LatitudeDegrees'),
  lon: tag('LongitudeDegrees'),
  ele: tag('AltitudeMeters'),
  dist: tag('DistanceMeters'),
  hr: /<(?:\w+:)?HeartRateBpm[^>]*>[\s\S]*?<(?:\w+:)?Value>\s*([\d.]+)\s*<\//i,
  cad: /<(?:\w+:)?(?:RunCadence|Cadence)>\s*([\d.]+)\s*<\//i,
}

export const isTcx = (text: string) => /<TrainingCenterDatabase[\s>]/i.test(text)

/** Olahraga di atribut Sport="Running|Biking|Other". */
export const tcxSport = (text: string) => text.match(/<(?:\w+:)?Activity\b[^>]*Sport="([^"]*)"/i)?.[1] ?? null

export function parseTcxPoints(text: string): GpxPoint[] {
  const pts: GpxPoint[] = []
  for (const m of text.matchAll(/<(?:\w+:)?Trackpoint\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Trackpoint>/gi)) {
    const body = m[1]!
    const t = Date.parse(body.match(RE.time)?.[1]?.trim() ?? '')
    if (!Number.isFinite(t)) continue
    const lat = numOf(body, RE.lat)
    const lon = numOf(body, RE.lon)
    const okPos = lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
    const ele = numOf(body, RE.ele)
    const dist = numOf(body, RE.dist)
    const hr = numOf(body, RE.hr)
    const cad = numOf(body, RE.cad)
    pts.push({
      t,
      lat: okPos ? lat : null,
      lon: okPos ? lon : null,
      dist: dist !== null && dist >= 0 ? dist : null,
      ele: ele !== null && ele > -500 && ele < 9000 ? ele : null,
      hr: hr !== null && hr >= 30 && hr <= 240 ? Math.round(hr) : null,
      cad: cad !== null && cad > 0 && cad < 260 ? cad : null,
    })
  }
  pts.sort((a, b) => a.t - b.t)
  return pts.filter((p, i) => i === 0 || p.t > pts[i - 1]!.t)
}
