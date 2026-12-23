/**
 * Nama tampilan lari (11A). File GPX/FIT dari jam sering bernama tanggal atau nomor ("Lari 2026-12-12",
 * "20261212_0615", "Morning Run") — padahal tanggal sudah tampil di sebelahnya. Nama seperti itu diganti di TAMPILAN
 * dengan "<jenis> <waktu> · <km> km". Nama yang ditulis sendiri (mis. dari Strava) tetap dipakai apa adanya.
 * Nama asli di database tidak diubah.
 */
import { appHour } from '../../lib/tz'
import type { Activity, RunType } from '../storage/types'
import { RUN_TYPE_LABEL } from '../streams/classify'

const GENERIC_WORDS = /\b(lari|run|running|outdoor|luar|activity|aktivitas|workout|track|zepp|amazfit|strava|garmin|morning|lunch|afternoon|evening|night|pagi|siang|sore|malam|export|gpx|fit|tcx)\b/gi

/** true bila nama hanya berisi tanggal/jam/nomor dan kata umum — tidak membawa informasi selain yang sudah tampil. */
export function isGenericRunName(name: string, sportRaw = ''): boolean {
  const n = name.trim()
  if (!n) return true
  if (sportRaw && n.toLowerCase() === sportRaw.trim().toLowerCase()) return true
  const rest = n
    .replace(GENERIC_WORDS, ' ')
    .replace(/[\d\s_.,:;/\\()[\]#+-]+/g, ' ')
    .replace(/\b[tz]\b/gi, ' ')
    .trim()
  return rest === ''
}

const SHORT: Partial<Record<RunType, string>> = { race: 'Lomba', other: 'Lari', 'run-walk': 'Lari-jalan' }

/** Bagian hari dari jam lokal mulai lari. */
export function dayPart(startTime: number): string {
  const h = appHour(startTime)
  if (h >= 3 && h < 10) return 'pagi'
  if (h >= 10 && h < 15) return 'siang'
  if (h >= 15 && h < 18) return 'sore'
  return 'malam'
}

export function runDisplayName(a: Pick<Activity, 'name' | 'sportRaw' | 'startTime' | 'distanceKm' | 'runType' | 'merged'>): string {
  if (!isGenericRunName(a.name, a.sportRaw)) return a.name
  const t = a.runType?.type
  const short = (x: RunType) => SHORT[x] ?? RUN_TYPE_LABEL[x]
  // lari gabungan: jenis tiap bagian, mis. "Tempo + Interval pagi · 10 km"
  const partTypes = a.merged ? a.merged.parts.map((p) => p.activity.runType?.type ?? null) : []
  const label = partTypes.length && partTypes.every((x) => x) ? [...new Set(partTypes.map((x) => short(x!)))].join(' + ') : t ? short(t) : 'Lari'
  const km = a.distanceKm && a.distanceKm > 0 ? ` · ${a.distanceKm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : ''
  return `${label} ${dayPart(a.startTime)}${km}`
}
