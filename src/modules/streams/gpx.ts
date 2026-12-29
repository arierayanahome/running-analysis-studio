/**
 * Titik GPX lengkap (Phase 7 tahap 4): waktu, posisi, elevasi, HR, cadence.
 * Ekstensi dibaca berdasarkan nama tag tanpa namespace, agar cocok dengan berbagai pengekspor
 * (Garmin TrackPointExtension, Zepp, Strava): <hr>/<heartrate>, <cad>/<cadence>/<runcadence>.
 */
export interface GpxPoint {
  /** epoch ms */
  t: number
  /** null = titik tanpa posisi (mis. treadmill/FIT tanpa GPS) — jarak diambil dari `dist` */
  lat: number | null
  lon: number | null
  /** 10K: jarak kumulatif dari perangkat (m), dari FIT/TCX; diutamakan daripada jarak hitungan GPS */
  dist?: number | null
  ele: number | null
  hr: number | null
  /** Nilai mentah dari file (bisa per kaki — lihat normalisasi di build.ts) */
  cad: number | null
  /** 0.11.21: suhu sensor perangkat (°C) — GPX `atemp`, FIT field 13. Tidak disimpan di rekaman. */
  temp?: number | null
}

const numOf = (body: string, re: RegExp) => {
  const m = body.match(re)
  if (!m) return null
  const v = Number(m[1])
  return Number.isFinite(v) ? v : null
}

const RE_TIME = /<time>([^<]+)<\/time>/i
const RE_ELE = /<ele>([^<]+)<\/ele>/i
const RE_HR = /<(?:\w+:)?(?:hr|heartrate)>\s*([\d.]+)\s*<\//i
const RE_CAD = /<(?:\w+:)?(?:cad|cadence|runcadence)>\s*([\d.]+)\s*<\//i
/** 0.11.21: suhu sensor (Garmin TrackPointExtension <gpxtpx:atemp>, juga <temp>/<temperature>) */
const RE_TEMP = /<(?:\w+:)?(?:atemp|temp|temperature)>\s*(-?[\d.]+)\s*<\//i

export function parseGpxPoints(text: string): GpxPoint[] {
  const trk = text.match(/<trk>([\s\S]*?)<\/trk>/i)?.[1] ?? text
  const pts: GpxPoint[] = []
  for (const m of trk.matchAll(/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi)) {
    const lat = Number(m[1]!.match(/lat="([^"]+)"/)?.[1])
    const lon = Number(m[1]!.match(/lon="([^"]+)"/)?.[1])
    const body = m[2]!
    const t = Date.parse(body.match(RE_TIME)?.[1] ?? '')
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(t) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue
    const ele = numOf(body, RE_ELE)
    const hr = numOf(body, RE_HR)
    const cad = numOf(body, RE_CAD)
    const temp = numOf(body, RE_TEMP)
    pts.push({
      t,
      lat,
      lon,
      ele: ele !== null && ele > -500 && ele < 9000 ? ele : null,
      hr: hr !== null && hr >= 30 && hr <= 240 ? Math.round(hr) : null,
      cad: cad !== null && cad > 0 && cad < 260 ? cad : null,
      temp,
    })
  }
  // urut & buang waktu duplikat
  pts.sort((a, b) => a.t - b.t)
  return pts.filter((p, i) => i === 0 || p.t > pts[i - 1]!.t)
}

export function haversine(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371000
  const r = Math.PI / 180
  const dLat = (bLat - aLat) * r
  const dLon = (bLon - aLon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
