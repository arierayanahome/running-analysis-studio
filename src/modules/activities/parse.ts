/**
 * Parser riwayat lari dari file (Phase 7): activities.csv arsip Strava & GPX.
 * Hanya ringkasan yang diambil. Nilai yang tidak ada/tidak masuk akal → null, tidak ditebak.
 */
import type { Activity, ActivitySport } from '../storage/types'
import { parseCsv } from './csv'

export type ActivityInput = Omit<Activity, 'id' | 'importedAt'>
export interface ParseIssue {
  where: string
  reason: string
}
export interface ParseResult {
  activities: ActivityInput[]
  /** Aktivitas non-lari (sepeda, jalan, gym, …) yang dilewati. */
  nonRun: number
  issues: ParseIssue[]
  /** Kolom jarak hanya satu → satuan diasumsikan km (lihat docs). */
  distanceUnitAssumed: boolean
}

export class ActivityFormatError extends Error {}

const SPORT: Record<string, ActivitySport> = { run: 'run', 'trail run': 'trail-run', 'virtual run': 'virtual-run' }

const MONTH: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11, mei: 4, agu: 7, okt: 9, des: 11 }

/** Tanggal di activities.csv Strava (UTC), mis. "Dec 13, 2026, 5:30:11 AM". */
export function parseStravaDate(raw: string): number | null {
  const t = raw.replace(/[\u202f\u00a0]/g, ' ').trim()
  const time = (h: string, mi: string, s: string | undefined, ap: string | undefined) => {
    let hh = Number(h)
    if (ap) {
      const pm = ap.toLowerCase() === 'pm'
      if (hh === 12) hh = pm ? 12 : 0
      else if (pm) hh += 12
    }
    return [hh, Number(mi), Number(s ?? 0)] as const
  }
  let m = t.match(/^([A-Za-z]{3})[A-Za-z]*\.? (\d{1,2}),? (\d{4}),? (\d{1,2}):(\d{2})(?::(\d{2}))? ?([AaPp][Mm])?$/)
  if (m) {
    const mo = MONTH[m[1]!.toLowerCase()]
    if (mo === undefined) return null
    return Date.UTC(Number(m[3]), mo, Number(m[2]), ...time(m[4]!, m[5]!, m[6], m[7]))
  }
  m = t.match(/^(\d{1,2}) ([A-Za-z]{3})[A-Za-z]*\.? (\d{4}),? (\d{1,2}):(\d{2})(?::(\d{2}))? ?([AaPp][Mm])?$/)
  if (m) {
    const mo = MONTH[m[2]!.toLowerCase()]
    if (mo === undefined) return null
    return Date.UTC(Number(m[3]), mo, Number(m[1]), ...time(m[4]!, m[5]!, m[6], m[7]))
  }
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?Z?$/)
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0))
  return null
}

/** Tanggal lokal perangkat (yyyy-mm-dd) dari epoch ms. */
export function localDate(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function num(raw: string | undefined): number | null {
  if (raw === undefined) return null
  let t = raw.trim()
  if (!t) return null
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '')
  const v = Number(t)
  return Number.isFinite(v) ? v : null
}
const inRange = (v: number | null, lo: number, hi: number) => (v !== null && v >= lo && v <= hi ? v : null)

export function parseStravaCsv(text: string): ParseResult {
  const rows = parseCsv(text)
  const header = rows[0]?.map((h) => h.trim()) ?? []
  const cols = (name: string) => header.flatMap((h, i) => (h.toLowerCase() === name.toLowerCase() ? [i] : []))
  const [cId] = cols('Activity ID')
  const [cDate] = cols('Activity Date')
  const [cType] = cols('Activity Type')
  if (cDate === undefined || cType === undefined || cId === undefined)
    throw new ActivityFormatError('Ini bukan activities.csv dari arsip Strava (kolom Activity ID/Date/Type tidak ada).')
  const [cName] = cols('Activity Name')
  const cElapsed = cols('Elapsed Time')
  const [cMoving] = cols('Moving Time')
  const cDist = cols('Distance')
  const [cElev] = cols('Elevation Gain')
  const cMaxHr = cols('Max Heart Rate')
  const [cAvgHr] = cols('Average Heart Rate')
  // Kolom "Distance" kedua di export Strava bersatuan meter; yang pertama mengikuti setelan unit akun.
  const distanceUnitAssumed = cDist.length < 2

  const out: ParseResult = { activities: [], nonRun: 0, issues: [], distanceUnitAssumed }
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]!
    const where = `baris ${r + 1}`
    const sportRaw = (row[cType] ?? '').trim()
    const sport = SPORT[sportRaw.toLowerCase()]
    if (!sport) {
      out.nonRun++
      continue
    }
    const id = (row[cId] ?? '').trim()
    if (!/^\d+$/.test(id)) {
      out.issues.push({ where, reason: 'Activity ID kosong/tidak valid' })
      continue
    }
    const startTime = parseStravaDate(row[cDate] ?? '')
    if (startTime === null) {
      out.issues.push({ where, reason: `tanggal tidak dikenali: "${row[cDate] ?? ''}"` })
      continue
    }
    const distM = cDist.length >= 2 ? num(row[cDist[1]!]) : null
    const distFirst = num(row[cDist[0]!])
    let distanceKm = distM !== null ? distM / 1000 : distFirst
    distanceKm = distanceKm !== null && distanceKm > 0 && distanceKm <= 500 ? Math.round(distanceKm * 1000) / 1000 : null
    const elapsed = inRange(num(row[cElapsed[0]!]), 1, 7 * 86400)
    const moving = inRange(cMoving !== undefined ? num(row[cMoving]) : null, 1, 7 * 86400)
    const maxHr = inRange(cMaxHr.map((c) => num(row[c])).find((v) => v !== null && v > 0) ?? null, 30, 240)
    out.activities.push({
      source: 'strava',
      dedupeKey: `strava:${id}`,
      name: (cName !== undefined ? row[cName] : '')?.trim().slice(0, 200) || sportRaw,
      sport,
      sportRaw,
      startTime,
      date: localDate(startTime),
      distanceKm,
      movingSec: moving !== null ? Math.round(moving) : null,
      elapsedSec: elapsed !== null ? Math.round(elapsed) : null,
      elevationGainM: inRange(cElev !== undefined ? num(row[cElev]) : null, 0, 20000),
      avgHr: inRange(cAvgHr !== undefined ? num(row[cAvgHr]) : null, 30, 240),
      maxHr,
    })
  }
  return out
}

const NON_RUN_GPX = /bik|cycl|ride|walk|hik|swim|^1$/i

function haversine(a: [number, number], b: [number, number]): number {
  const R = 6371000
  const r = Math.PI / 180
  const dLat = (b[0] - a[0]) * r
  const dLon = (b[1] - a[1]) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** GPX satu aktivitas (mis. export per aktivitas dari Zepp/Strava). */
export function parseGpx(text: string, fileName = 'file.gpx'): ParseResult {
  const out: ParseResult = { activities: [], nonRun: 0, issues: [], distanceUnitAssumed: false }
  if (!/<gpx[\s>]/i.test(text)) throw new ActivityFormatError(`${fileName} bukan file GPX.`)
  const trk = text.match(/<trk>([\s\S]*?)<\/trk>/i)?.[1] ?? text
  const type = trk.match(/<type>([^<]*)<\/type>/i)?.[1]?.trim() ?? ''
  if (type && NON_RUN_GPX.test(type) && !/run/i.test(type)) {
    out.nonRun++
    return out
  }
  const name = (trk.match(/<name>([^<]*)<\/name>/i)?.[1] ?? text.match(/<name>([^<]*)<\/name>/i)?.[1] ?? '').trim() || fileName.replace(/\.gpx$/i, '')
  const pts: { ll: [number, number]; t: number; hr: number | null }[] = []
  for (const m of trk.matchAll(/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi)) {
    const lat = Number(m[1]!.match(/lat="([^"]+)"/)?.[1])
    const lon = Number(m[1]!.match(/lon="([^"]+)"/)?.[1])
    const t = Date.parse(m[2]!.match(/<time>([^<]+)<\/time>/i)?.[1] ?? '')
    const hr = Number(m[2]!.match(/<(?:\w+:)?hr>(\d+)<\//i)?.[1])
    if (Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(t)) pts.push({ ll: [lat, lon], t, hr: hr >= 30 && hr <= 240 ? hr : null })
  }
  if (pts.length < 2) {
    out.issues.push({ where: fileName, reason: 'tidak ada titik rute dengan waktu' })
    return out
  }
  let dist = 0
  let moving = 0
  for (let i = 1; i < pts.length; i++) {
    const d = haversine(pts[i - 1]!.ll, pts[i]!.ll)
    const dt = (pts[i]!.t - pts[i - 1]!.t) / 1000
    dist += d
    // Waktu bergerak: interval ≤ 30 s dengan kecepatan ≥ 0,5 m/s (jeda/berhenti tidak dihitung).
    if (dt > 0 && dt <= 30 && d / dt >= 0.5) moving += dt
  }
  const hrs = pts.map((p) => p.hr).filter((h): h is number => h !== null)
  const start = pts[0]!.t
  out.activities.push({
    source: 'gpx',
    dedupeKey: `gpx:${start}:${Math.round(dist)}`,
    name: name.slice(0, 200),
    sport: 'run',
    sportRaw: type || 'GPX',
    startTime: start,
    date: localDate(start),
    distanceKm: dist > 0 ? Math.round(dist) / 1000 : null,
    movingSec: moving > 0 ? Math.round(moving) : null,
    elapsedSec: Math.round((pts.at(-1)!.t - start) / 1000) || null,
    elevationGainM: null,
    avgHr: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null,
    maxHr: hrs.length ? Math.max(...hrs) : null,
  })
  return out
}
