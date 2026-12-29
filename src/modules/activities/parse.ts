/**
 * Parser riwayat lari dari file (Phase 7): activities.csv arsip Strava & GPX.
 * CSV: hanya ringkasan. GPX: ringkasan + rekaman detail tanpa koordinat (Phase 7 tahap 4). Nilai yang tidak ada/tidak masuk akal → null, tidak ditebak.
 */
import { appDate } from '../../lib/tz'
import { buildStream, streamTotals } from '../streams/build'
import { parseGpxPoints } from '../streams/gpx'
import { FIT_SPORT_RUN, FitError, parseFit, parseFitPoints } from '../streams/fit'
import { isTcx, parseTcxPoints, tcxSport } from '../streams/tcx'
import type { Activity, ActivitySport, ActivityStream, HeatAuto } from '../storage/types'
import { stravaHeat, watchHeat } from '../heat/auto'
import { parseCsv } from './csv'
import { STRAVA_CROSS, type CrossInput } from '../cross/cross'

export type ActivityInput = Omit<Activity, 'id' | 'importedAt'>
export interface ParseIssue {
  where: string
  reason: string
}
/** Rekaman + (0.11.21) suhu sensor perangkat selama lari, bila file memuatnya. */
export interface TrackStream {
  dedupeKey: string
  stream: ActivityStream
  heat?: HeatAuto | null
}
export interface ParseResult {
  activities: ActivityInput[]
  /** Rekaman detail per lari (GPX), ditautkan lewat dedupeKey; activityId diisi saat disimpan. */
  streams?: TrackStream[]
  /** Aktivitas non-lari (sepeda, jalan, gym, …) yang dilewati. */
  nonRun: number
  /** 10K: file rekaman per lari di arsip Strava (kolom Filename activities.csv, mis. "activities/123.fit.gz"). */
  files?: { dedupeKey: string; path: string }[]
  /** Olahraga lain yang disimpan untuk kalender (Phase 9A: badminton). */
  cross?: CrossInput[]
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
/** Tanggal lari di zona aplikasi (11J: WIB/WITA/WIT tetap, lihat lib/tz). */
export function localDate(ms: number): string {
  return appDate(ms)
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
  const [cFile] = cols('Filename')
  // 0.11.21: cuaca yang Strava tempelkan ke aktivitas (boleh tidak ada / kosong)
  const [cTemp] = cols('Weather Temperature')
  const [cCond] = cols('Weather Condition')
  // Kolom "Distance" kedua di export Strava bersatuan meter; yang pertama mengikuti setelan unit akun.
  const distanceUnitAssumed = cDist.length < 2

  const out: ParseResult = { activities: [], nonRun: 0, cross: [], issues: [], distanceUnitAssumed, files: [] }
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]!
    const where = `baris ${r + 1}`
    const sportRaw = (row[cType] ?? '').trim()
    const sport = SPORT[sportRaw.toLowerCase()]
    const cross = STRAVA_CROSS[sportRaw.toLowerCase()]
    if (!sport && !cross) {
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
    if (!sport) {
      const dur = inRange(num(row[cElapsed[0]!]), 1, 86400)
      out.cross!.push({
        source: 'strava',
        dedupeKey: `strava:${id}`,
        sport: cross!,
        date: localDate(startTime),
        name: (cName !== undefined ? row[cName] : '')?.trim().slice(0, 200) || sportRaw,
        durationSec: dur !== null ? Math.round(dur) : null,
      })
      continue
    }
    const distM = cDist.length >= 2 ? num(row[cDist[1]!]) : null
    const distFirst = num(row[cDist[0]!])
    let distanceKm = distM !== null ? distM / 1000 : distFirst
    distanceKm = distanceKm !== null && distanceKm > 0 && distanceKm <= 500 ? Math.round(distanceKm * 1000) / 1000 : null
    const elapsed = inRange(num(row[cElapsed[0]!]), 1, 7 * 86400)
    const moving = inRange(cMoving !== undefined ? num(row[cMoving]) : null, 1, 7 * 86400)
    const maxHr = inRange(cMaxHr.map((c) => num(row[c])).find((v) => v !== null && v > 0) ?? null, 30, 240)
    const heatAuto = stravaHeat(cTemp !== undefined ? num(row[cTemp]) : null, cCond !== undefined ? row[cCond] : null)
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
      ...(heatAuto ? { heatAuto } : {}),
    })
    const path = cFile !== undefined ? (row[cFile] ?? '').trim() : ''
    if (path) out.files!.push({ dedupeKey: `strava:${id}`, path })
  }
  return out
}

/** 10K: satu file FIT/TCX (boleh .gz, juga .gpx.gz) yang dipilih langsung → lari + rekaman. Non-lari dilewati. */
export function parseTrackFile(name: string, bytes: Uint8Array): ParseResult {
  const out: ParseResult = { activities: [], nonRun: 0, issues: [], distanceUnitAssumed: false }
  const base = name.toLowerCase().replace(/\.gz$/, '')
  if (base.endsWith('.gpx')) return parseGpx(new TextDecoder().decode(bytes), name.replace(/\.gz$/i, ''))
  if (base.endsWith('.fit')) {
    try {
      const sport = parseFit(bytes).sport
      if (sport !== null && sport !== FIT_SPORT_RUN) {
        out.nonRun++
        return out
      }
    } catch (e) {
      throw new ActivityFormatError(`${name}: ${e instanceof FitError ? e.message : 'file FIT rusak'}`)
    }
  } else if (base.endsWith('.tcx')) {
    const sport = tcxSport(new TextDecoder().decode(bytes))
    if (sport && !/run/i.test(sport)) {
      out.nonRun++
      return out
    }
  }
  const track = trackFromFile(name, bytes)
  if (!track) {
    out.issues.push({ where: name, reason: 'tidak ada titik rekaman dengan waktu' })
    return out
  }
  const { stream, heat } = track
  const tot = streamTotals(stream)
  const dedupeKey = `track:${stream.startTime}:${Math.round(tot.distanceM)}`
  out.activities.push({
    source: 'gpx',
    dedupeKey,
    name: name.split('/').pop()!.replace(/\.(fit|tcx|gpx)(\.gz)?$/i, '').slice(0, 200),
    sport: 'run',
    sportRaw: base.endsWith('.fit') ? 'FIT' : 'TCX',
    startTime: stream.startTime,
    date: localDate(stream.startTime),
    distanceKm: tot.distanceM > 0 ? Math.round(tot.distanceM) / 1000 : null,
    movingSec: tot.movingSec > 0 ? tot.movingSec : null,
    elapsedSec: tot.elapsedSec || null,
    elevationGainM: tot.elevationGainM,
    avgHr: tot.avgHr,
    maxHr: tot.maxHr,
    ...(heat ? { heatAuto: heat } : {}),
  })
  out.streams = [{ dedupeKey, stream, heat }]
  return out
}

/**
 * 10K: satu file rekaman (GPX / TCX / FIT, boleh .gz) → stream tanpa koordinat. null bila tidak ada titik berwaktu.
 * Melempar ActivityFormatError bila formatnya tidak dikenali.
 */
export function streamFromTrackFile(name: string, bytes: Uint8Array): ActivityStream | null {
  return trackFromFile(name, bytes)?.stream ?? null
}

/** 0.11.21: seperti streamFromTrackFile + suhu sensor perangkat (median selama lari) bila file memuatnya. */
export function trackFromFile(name: string, bytes: Uint8Array): { stream: ActivityStream; heat: HeatAuto | null } | null {
  const base = name.toLowerCase().replace(/\.gz$/, '')
  const fileName = name.split('/').pop() ?? name
  let pts
  if (base.endsWith('.fit')) {
    try {
      pts = parseFitPoints(bytes)
    } catch (e) {
      throw new ActivityFormatError(e instanceof FitError ? e.message : 'file FIT rusak')
    }
  } else if (base.endsWith('.gpx') || base.endsWith('.tcx')) {
    const text = new TextDecoder().decode(bytes)
    if (isTcx(text)) pts = parseTcxPoints(text)
    else if (/<gpx[\s>]/i.test(text)) pts = parseGpxPoints(text)
    else throw new ActivityFormatError('bukan GPX/TCX')
  } else throw new ActivityFormatError('format belum didukung')
  const stream = buildStream(pts, { activityId: '', fileName, importedAt: 0 })
  return stream ? { stream, heat: watchHeat(pts.map((p) => p.temp)) } : null
}

const NON_RUN_GPX = /bik|cycl|ride|walk|hik|swim|^1$/i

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
  // Nama bisa berupa teks biasa atau <![CDATA[...]]> (Zepp/Amazfit).
  const RE_NAME = /<name>\s*(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))\s*<\/name>/i
  const nm = trk.match(RE_NAME) ?? text.match(RE_NAME)
  const name = (nm?.[1] ?? nm?.[2] ?? '').trim() || fileName.replace(/\.gpx$/i, '')
  const pts = parseGpxPoints(text)
  const stream = buildStream(pts, { activityId: '', fileName, importedAt: 0 })
  if (!stream) {
    out.issues.push({ where: fileName, reason: 'tidak ada titik rute dengan waktu' })
    return out
  }
  const tot = streamTotals(stream)
  const heat = watchHeat(pts.map((p) => p.temp))
  const start = stream.startTime
  const dedupeKey = `gpx:${start}:${Math.round(tot.distanceM)}`
  out.activities.push({
    source: 'gpx',
    dedupeKey,
    name: name.slice(0, 200),
    sport: 'run',
    sportRaw: type || 'GPX',
    startTime: start,
    date: localDate(start),
    distanceKm: tot.distanceM > 0 ? Math.round(tot.distanceM) / 1000 : null,
    movingSec: tot.movingSec > 0 ? tot.movingSec : null,
    elapsedSec: tot.elapsedSec || null,
    elevationGainM: tot.elevationGainM,
    avgHr: tot.avgHr,
    maxHr: tot.maxHr,
    ...(heat ? { heatAuto: heat } : {}),
  })
  out.streams = [...(out.streams ?? []), { dedupeKey, stream, heat }]
  return out
}
