/**
 * 15M: riwayat angka dari jam (VO2max & ambang laktat Zepp). Dulu satu angka yang ditimpa; sekarang setiap simpan dengan
 * angka berbeda = satu catatan bertanggal. Angka terbaru di PhysioSettings tetap dipakai untuk zona HR (tidak berubah).
 * Hanya dari isian pengguna — app tidak menarik data dari jam.
 */
export interface WatchEntry {
  id: string
  /** yyyy-mm-dd */
  date: string
  vo2: number | null
  ltHr: number | null
  /** detik/km */
  ltPace: number | null
  /** catatan ditambah belakangan (tanggal diisi manual) */
  late?: boolean
  /** catatan pertama dari angka yang tersimpan sebelum riwayat ada */
  seed?: boolean
}
export type WatchKey = 'vo2' | 'ltHr' | 'ltPace'
export const WATCH_LOG_MAX = 300

const DATE = /^\d{4}-\d{2}-\d{2}$/
const numOk = (x: unknown, lo: number, hi: number) => x === null || (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi)

export function validWatchEntry(v: unknown): v is WatchEntry {
  if (typeof v !== 'object' || v === null) return false
  const e = v as Record<string, unknown>
  return (
    typeof e.id === 'string' &&
    typeof e.date === 'string' &&
    DATE.test(e.date) &&
    numOk(e.vo2, 20, 90) &&
    numOk(e.ltHr, 100, 220) &&
    numOk(e.ltPace, 150, 900) &&
    (e.late === undefined || typeof e.late === 'boolean') &&
    (e.seed === undefined || typeof e.seed === 'boolean') &&
    (e.vo2 !== null || e.ltHr !== null || e.ltPace !== null)
  )
}
export const validWatchLog = (v: unknown): v is WatchEntry[] => Array.isArray(v) && v.length <= WATCH_LOG_MAX && v.every(validWatchEntry)

/** Urut lama → baru (tanggal, lalu urutan simpan). */
export const sortLog = (log: readonly WatchEntry[]): WatchEntry[] => [...log].sort((a, b) => a.date.localeCompare(b.date))

type Snap = { vo2: number | null; ltHr: number | null; ltPace: number | null }
const same = (a: Snap, b: Snap) => a.vo2 === b.vo2 && a.ltHr === b.ltHr && a.ltPace === b.ltPace
const empty = (s: Snap) => s.vo2 === null && s.ltHr === null && s.ltPace === null

/** Angka jam saat ini dari setelan. */
export const snapOf = (s: { zeppVo2: number | null; zeppLt: { hr: number; paceSec: number | null } | null }): Snap => ({ vo2: s.zeppVo2, ltHr: s.zeppLt?.hr ?? null, ltPace: s.zeppLt?.paceSec ?? null })

/** Catatan pertama dari angka yang sudah tersimpan sebelum fitur ini (tanggal LT bila ada, else hari ini). */
export function seedLog(s: { zeppVo2: number | null; zeppLt: { hr: number; paceSec: number | null; date: string | null } | null }, today: string, mkId: () => string): WatchEntry[] {
  const snap = snapOf(s)
  if (empty(snap)) return []
  return [{ id: mkId(), date: s.zeppLt?.date && s.zeppLt.date <= today ? s.zeppLt.date : today, ...snap, seed: true }]
}

/**
 * Setelah simpan setelan: catat bila angka jam berubah dari catatan terakhir. Simpan ulang di hari yang sama → catatan
 * hari itu diganti (bukan bertambah). Angka dikosongkan semua → tidak dicatat.
 */
export function recordWatch(log: readonly WatchEntry[], next: Snap, today: string, mkId: () => string): WatchEntry[] {
  if (empty(next)) return [...log]
  const sorted = sortLog(log)
  const last = sorted.at(-1)
  if (last && same(last, next)) return sorted
  if (last && last.date === today && !last.late && !last.seed) return [...sorted.slice(0, -1), { ...last, ...next }]
  return sortLog([...sorted, { id: mkId(), date: today, ...next }]).slice(-WATCH_LOG_MAX)
}

export function addLate(log: readonly WatchEntry[], e: Omit<WatchEntry, 'id' | 'late'>, mkId: () => string): WatchEntry[] {
  return sortLog([...log, { ...e, id: mkId(), late: true }]).slice(-WATCH_LOG_MAX)
}
export const removeEntry = (log: readonly WatchEntry[], id: string) => log.filter((e) => e.id !== id)

/** Titik per metrik (lama → baru), hanya catatan yang punya nilai itu. */
export const seriesOf = (log: readonly WatchEntry[], k: WatchKey) => sortLog(log).flatMap((e) => (e[k] !== null ? [{ date: e.date, v: e[k] }] : []))

/** Nilai terakhir & perubahannya dari nilai berbeda sebelumnya (`since` = tanggal nilai sebelumnya itu). */
export function deltaOf(log: readonly WatchEntry[], k: WatchKey): { now: number; prev: number | null; since: string | null } | null {
  const s = seriesOf(log, k)
  const now = s.at(-1)
  if (!now) return null
  for (let i = s.length - 2; i >= 0; i--) if (s[i]!.v !== now.v) return { now: now.v, prev: s[i]!.v, since: s[i]!.date }
  return { now: now.v, prev: null, since: null }
}

/** Rapor: awal vs akhir bulan per metrik (awal = nilai terakhir sebelum bulan itu, atau catatan pertama di bulan itu). Null bila tidak ada catatan di bulan itu. */
export function monthChange(log: readonly WatchEntry[], ym: string): Record<WatchKey, [number, number] | null> | null {
  const sorted = sortLog(log)
  if (!sorted.some((e) => e.date.startsWith(ym))) return null
  const out = {} as Record<WatchKey, [number, number] | null>
  for (const k of ['vo2', 'ltHr', 'ltPace'] as WatchKey[]) {
    const s = seriesOf(sorted, k)
    const before = s.filter((p) => p.date < `${ym}-01`).at(-1)
    const inM = s.filter((p) => p.date.startsWith(ym))
    const end = inM.at(-1)
    const start = before ?? inM[0]
    out[k] = start && end && start.v !== end.v ? [start.v, end.v] : null
  }
  return out.vo2 || out.ltHr || out.ltPace ? out : null
}

/**
 * 15N: angka jam yang berlaku pada tanggal `asOf` — catatan riwayat terakhir ≤ asOf; tanpa riwayat, angka di setelan
 * (dianggap berlaku sejak tanggal tesnya bila ada). Dipakai supaya pace ambang mengikuti sumber yang sama dengan LTHR.
 */
export function watchValueAt(s: { watchLog?: readonly WatchEntry[]; zeppVo2: number | null; zeppLt: { hr: number; paceSec: number | null; date: string | null } | null }, k: WatchKey, asOf: string): number | null {
  if (s.watchLog?.length) return seriesOf(s.watchLog, k).filter((p) => p.date <= asOf).at(-1)?.v ?? null
  const snap = snapOf(s)
  if (s.zeppLt?.date && s.zeppLt.date > asOf && k !== 'vo2') return null
  return snap[k]
}
