import { appDate } from './tz'

const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

/** 'yyyy-mm-dd' atau epoch ms -> '12 Des 2026'. */
export function formatDate(value: string | number): string {
  const d = new Date(`${typeof value === 'number' ? (Number.isFinite(value) ? appDate(value) : 'x') : value}T00:00:00`)
  return Number.isNaN(d.getTime()) ? '—' : dateFmt.format(d)
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return 'Tidak diketahui'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = bytes
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toLocaleString('id-ID', { maximumFractionDigits: i === 0 ? 0 : 1 })} ${units[i]}`
}

/** Nilai yang tidak diketahui ditampilkan apa adanya, tidak pernah ditebak. */
export function orUnknown<T>(value: T | null | undefined, fmt: (v: T) => string = String): string {
  return value === null || value === undefined ? 'Tidak diketahui' : fmt(value)
}

/**
 * Detik → "m:ss" (pace atau durasi pendek). Total detik dibulatkan DULU, baru dibagi ke menit:
 * 359,6 dtk → "6:00" (bukan "5:60").
 */
export function clock(sec: number): string {
  const r = Math.round(sec)
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`
}

