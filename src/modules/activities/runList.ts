import { formatPace } from '../journal/validate'
import { formatDuration } from '../plan/defaults'
import type { Activity } from '../storage/types'
import { RUN_TYPE_LABEL } from '../streams/classify'
import { runDisplayName } from './displayName'

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const km = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('id-ID', { maximumFractionDigits: 2 })} km`)

/**
 * 14U: subjudul baris lari tidak mengulang km yang sudah ada di nama ("Lari pagi · 5 km") — isinya durasi · pace · HR.
 * Nama sendiri tanpa jarak → km tetap ditulis. Durasi/pace tak diketahui: "—"; HR tak ada: dilewati.
 */
export function runMeta(a: Pick<Activity, 'distanceKm' | 'movingSec' | 'elapsedSec' | 'avgHr'>, name: string, pace: number | null): string {
  const hasKm = /\d\s?(km|k)\b/i.test(name)
  const dur = a.movingSec ?? a.elapsedSec
  return [hasKm ? null : km(a.distanceKm), dur ? formatDuration(dur) : '—', pace ? `${formatPace(pace)} /km` : '—', a.avgHr !== null ? `HR ${a.avgHr}` : null].filter(Boolean).join(' · ')
}

/** 14U: cari lari di nama tampilan & nama asli, tanggal ISO ("2026-12"), "13 Des"/"13 Desember", bulan, atau jenis lari. Semua kata harus cocok. */
export function matchRun(a: Activity, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const d = Number(a.date.slice(8, 10))
  const m = Number(a.date.slice(5, 7)) - 1
  const hay = [runDisplayName(a), a.name, a.date, `${d} ${MONTHS[m]} ${a.date.slice(0, 4)}`, `${d} ${MONTHS_SHORT[m]}`, a.runType ? RUN_TYPE_LABEL[a.runType.type] : ''].join(' | ').toLowerCase()
  return q.split(/\s+/).every((w) => hay.includes(w))
}
