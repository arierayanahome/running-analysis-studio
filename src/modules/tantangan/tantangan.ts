/**
 * Paket C — tantangan bulanan pribadi. Dipilih sendiri (maks 3 per bulan), progres dihitung dari data di HP.
 * Tanpa poin/ranking. Usulan angka hanya dari data sendiri; peringatan volume bersifat info.
 */
import { DAY_MS as DAY, addDays, dayMs as dms, isoOfMs as iso } from '../../lib/dates'
export const CHALLENGES_KEY = 'challenges'
export const MAX_ACTIVE = 3
export const RAMP_WARN = 0.1

export type ChallengeKind = 'km' | 'runs' | 'days' | 'long' | 'quality' | 'weeks' | 'strength' | 'streak'
export const CHALLENGE_KINDS: ChallengeKind[] = ['km', 'runs', 'days', 'long', 'quality', 'weeks', 'strength', 'streak']
export const KIND_TITLE: Record<ChallengeKind, string> = {
  km: 'Jarak sebulan',
  runs: 'Jumlah lari',
  days: 'Hari aktif',
  long: 'Lari panjang',
  quality: 'Sesi interval/tempo',
  weeks: 'Minggu konsisten',
  strength: 'Sesi strength',
  streak: 'Hari beruntun',
}

export interface Challenge {
  id: string
  kind: ChallengeKind
  target: number
  /** long: jarak minimal per lari (km) */
  minKm?: number
  /** weeks: lari minimal per minggu */
  perWeek?: number
  /** yyyy-mm-dd */
  createdAt: string
  /** yyyy-mm-dd bila target diubah setelah dibuat */
  changedAt?: string | null
}
export type ChallengeStore = Record<string, Challenge[]>

const isInt = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
export function validChallenge(c: unknown): c is Challenge {
  if (typeof c !== 'object' || c === null) return false
  const x = c as Record<string, unknown>
  if (typeof x.id !== 'string' || !x.id || !CHALLENGE_KINDS.includes(x.kind as ChallengeKind)) return false
  if (!isInt(x.target, 1, 10000) || !isDate(x.createdAt)) return false
  if (x.changedAt != null && !isDate(x.changedAt)) return false
  if (x.kind === 'long' && !isInt(x.minKm, 1, 100)) return false
  if (x.kind === 'weeks' && !isInt(x.perWeek, 1, 7)) return false
  return true
}
export function validStore(v: unknown): v is ChallengeStore {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  return Object.entries(v).every(([k, list]) => /^\d{4}-\d{2}$/.test(k) && Array.isArray(list) && list.length <= MAX_ACTIVE && list.every(validChallenge))
}

/** Gabung backup ke perangkat: bulan yang sudah ada di perangkat tidak ditimpa. */
export const mergeStores = (device: ChallengeStore, incoming: ChallengeStore): ChallengeStore => ({ ...incoming, ...device })

// ---------- tanggal ----------
const monday = (d: string) => addDays(d, -((new Date(dms(d)).getUTCDay() + 6) % 7))
export const monthEnd = (ym: string) => iso(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0))
export const daysInMonth = (ym: string) => Number(monthEnd(ym).slice(8))
export const shiftYm = (ym: string, n: number) => {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}
/** Senin-Senin yang jatuh di bulan ini = minggu milik bulan ini. */
export const monthMondays = (ym: string) => {
  const out: string[] = []
  for (let d = `${ym}-01`; d.startsWith(ym); d = addDays(d, 1)) if (new Date(dms(d)).getUTCDay() === 1) out.push(d)
  return out
}
const r1 = (v: number) => Math.round(v * 10) / 10

/**
 * 15J: quality = lari berjenis interval/tempo/fartlek (dikonfirmasi) atau dicocokkan ke sesi kualitas Jadwal;
 * typed = lari punya jenis (dikonfirmasi) atau cocok ke sesi Jadwal — lari tanpa keduanya tidak bisa dihitung sebagai kualitas.
 */
export interface ChallengeRun {
  date: string
  distanceKm: number | null
  quality?: boolean
  typed?: boolean
}

export interface ProgressInput {
  ym: string
  today: string
  runs: readonly ChallengeRun[]
  strength: readonly { date: string; finished: boolean }[]
}

export interface ChallengeProgress {
  value: number
  target: number
  done: boolean
  /** tanggal target pertama tercapai */
  doneOn: string | null
  /** sisa hari termasuk hari ini (0 bila bulan sudah lewat) */
  daysLeft: number
  /** bulan sudah selesai */
  closed: boolean
  /** km per hari yang dibutuhkan (hanya km, bulan berjalan, belum tercapai) */
  perDay: number | null
}

const km = (r: { distanceKm: number | null }) => (r.distanceKm && r.distanceKm > 0 ? r.distanceKm : 0)

/** Nilai tantangan untuk himpunan lari/strength (dipakai per hari untuk mencari tanggal tercapai). */
function valueOf(c: Challenge, ym: string, runs: ProgressInput['runs'], strength: ProgressInput['strength'], allRuns: ProgressInput['runs']): number {
  switch (c.kind) {
    case 'km':
      return r1(runs.reduce((s, r) => s + km(r), 0))
    case 'runs':
      return runs.length
    case 'days':
      return new Set(runs.map((r) => r.date)).size
    case 'long':
      return runs.filter((r) => km(r) >= (c.minKm ?? 0)).length
    case 'quality':
      return runs.filter((r) => r.quality).length
    case 'strength':
      return strength.filter((s) => s.finished).length
    case 'streak': {
      const ds = [...new Set(runs.map((r) => r.date))].sort()
      let best = 0
      let cur = 0
      ds.forEach((d, i) => {
        cur = i > 0 && dms(d) - dms(ds[i - 1]!) === DAY ? cur + 1 : 1
        best = Math.max(best, cur)
      })
      return best
    }
    case 'weeks': {
      const last = runs.reduce((m, r) => (r.date > m ? r.date : m), '')
      return monthMondays(ym).filter((mon) => {
        const end = addDays(mon, 6)
        if (mon > last) return false
        return allRuns.filter((r) => r.date >= mon && r.date <= end && r.date <= last).length >= (c.perWeek ?? 1)
      }).length
    }
  }
}

export function challengeProgress(c: Challenge, x: ProgressInput): ChallengeProgress {
  const end = monthEnd(x.ym)
  const until = x.today < end ? x.today : end
  const closed = x.today > end
  const inM = (d: string) => d.startsWith(x.ym) && d <= until
  const runs = x.runs.filter((r) => inM(r.date) && km(r) > 0)
  const strength = x.strength.filter((s) => inM(s.date))
  // lari minggu terakhir boleh lewat akhir bulan (minggu milik bulan ini = Senin di bulan ini)
  const weekRuns = x.runs.filter((r) => r.date >= `${x.ym}-01` && r.date <= addDays(end, 6) && r.date <= x.today && km(r) > 0)
  const value = valueOf(c, x.ym, runs, strength, weekRuns)
  let doneOn: string | null = null
  if (value >= c.target) {
    for (let d = `${x.ym}-01`; d <= addDays(until, c.kind === 'weeks' ? 6 : 0) && d <= x.today; d = addDays(d, 1)) {
      const upto = (r: { date: string }) => r.date <= d
      if (valueOf(c, x.ym, runs.filter(upto), strength.filter(upto), weekRuns.filter(upto)) >= c.target) {
        doneOn = d
        break
      }
    }
  }
  const daysLeft = closed ? 0 : Math.round((dms(end) - dms(x.today)) / DAY) + 1
  const done = value >= c.target
  return { value, target: c.target, done, doneOn, daysLeft, closed, perDay: c.kind === 'km' && !done && !closed && daysLeft > 0 ? r1((c.target - value) / daysLeft) : null }
}

const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const DAYM = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const shortDate = (d: string) => `${Number(d.slice(8))} ${DAYM[Number(d.slice(5, 7)) - 1]}`

/** Judul satu tantangan, mis. "100 km", "2× lari ≥ 10 km", "4 minggu ≥ 3 lari". */
export function challengeTitle(c: Challenge): string {
  switch (c.kind) {
    case 'km': return `${fmt(c.target)} km`
    case 'runs': return `${c.target}× lari`
    case 'days': return `${c.target} hari aktif`
    case 'long': return `${c.target}× lari ≥ ${fmt(c.minKm ?? 0)} km`
    case 'quality': return `${c.target}× interval/tempo`
    case 'weeks': return `${c.target} minggu ≥ ${c.perWeek} lari`
    case 'strength': return `${c.target} sesi strength`
    case 'streak': return `${c.target} hari beruntun`
  }
}
const UNIT: Record<ChallengeKind, string> = { km: 'km', runs: 'lari', days: 'hari', long: 'lari', quality: 'sesi', weeks: 'minggu', strength: 'sesi', streak: 'hari' }

/** Baris progres faktual, mis. "62/100 km · 7 hari lagi · rata-rata perlu 5,4 km/hari". */
export function progressLine(c: Challenge, p: ChallengeProgress): string {
  const head = `${fmt(Math.min(p.value, 99999))}/${fmt(p.target)} ${UNIT[c.kind]}`
  if (p.done) return `${head} · tercapai ${p.doneOn ? shortDate(p.doneOn) : ''}`.trim()
  if (p.closed) return `${head} · belum tercapai`
  const parts = [head, p.daysLeft === 1 ? 'hari terakhir' : `${p.daysLeft} hari lagi`]
  if (p.perDay !== null) parts.push(`rata-rata perlu ${fmt(p.perDay)} km/hari`)
  return parts.join(' · ')
}

// ---------- usulan & peringatan ----------
export interface HistoryInput {
  today: string
  runs: readonly ChallengeRun[]
  strength: readonly { date: string; finished: boolean }[]
}

/** Data cukup bila lari pertama ≥ 28 hari lalu. Dasar = rata-rata 3 bulan penuh terakhir (yang ada datanya). */
function baseMonths(h: HistoryInput) {
  const runs = h.runs.filter((r) => r.date < h.today && km(r) > 0)
  const first = runs.reduce<string | null>((m, r) => (m === null || r.date < m ? r.date : m), null)
  if (!first || dms(h.today) - dms(first) < 28 * DAY) return null
  const cur = h.today.slice(0, 7)
  const months = [1, 2, 3].map((n) => shiftYm(cur, -n)).filter((ym) => monthEnd(ym) >= first)
  return months.length ? { runs, months } : null
}
const roundTo = (v: number, step: number) => Math.max(step, Math.round(v / step) * step)

export interface Suggestion { target: number; minKm?: number; perWeek?: number }

export function suggest(kind: ChallengeKind, h: HistoryInput, ym: string): Suggestion | null {
  const b = baseMonths(h)
  if (!b) return null
  const per = (f: (ym: string) => number) => b.months.reduce((s, m) => s + f(m), 0) / b.months.length
  const inM = (m: string) => b.runs.filter((r) => r.date.startsWith(m))
  const dim = daysInMonth(ym)
  switch (kind) {
    case 'km': return { target: roundTo(per((m) => inM(m).reduce((s, r) => s + km(r), 0)) * 1.05, 5) }
    case 'runs': return { target: Math.min(dim, Math.round(per((m) => inM(m).length)) + 1) }
    case 'days': return { target: Math.min(dim, Math.round(per((m) => new Set(inM(m).map((r) => r.date)).size)) + 1) }
    case 'long': {
      const longest = Math.max(...b.months.flatMap((m) => inM(m).map(km)), 0)
      const minKm = longest >= 12 ? 10 : Math.max(3, Math.floor(longest * 0.8))
      return { minKm, target: Math.max(1, Math.round(per((m) => inM(m).filter((r) => km(r) >= minKm).length))) }
    }
    case 'weeks': {
      const weeks = b.months.reduce((s, m) => s + daysInMonth(m) / 7, 0)
      const perWeek = Math.min(6, Math.max(2, Math.round(b.months.reduce((s, m) => s + inM(m).length, 0) / weeks)))
      return { perWeek, target: monthMondays(ym).length }
    }
    case 'quality': {
      // tanpa riwayat sesi kualitas yang tercatat → tidak ada usulan (bukan angka karangan)
      const v = per((m) => inM(m).filter((r) => r.quality).length)
      return v > 0 ? { target: Math.max(1, Math.round(v)) } : null
    }
    case 'strength': {
      const v = per((m) => h.strength.filter((s) => s.finished && s.date.startsWith(m)).length)
      return v > 0 ? { target: Math.round(v) + 1 } : null
    }
    case 'streak': {
      const best = Math.max(...b.months.map((m) => valueOf({ id: '', kind: 'streak', target: 1, createdAt: '' }, m, inM(m), [], [])), 0)
      return { target: Math.min(14, Math.max(2, best + 1)) }
    }
  }
}

/** km/minggu dari target vs rata-rata 4 minggu penuh terakhir; null bila kenaikan ≤ 10% atau tanpa dasar. */
export function rampWarning(targetKm: number, ym: string, h: HistoryInput): { pct: number; baseWeekly: number; targetWeekly: number } | null {
  const lastMon = addDays(monday(h.today), -28)
  const thisMon = monday(h.today)
  const base = h.runs.filter((r) => r.date >= lastMon && r.date < thisMon).reduce((s, r) => s + km(r), 0) / 4
  if (base <= 0) return null
  const targetWeekly = targetKm / (daysInMonth(ym) / 7)
  const pct = targetWeekly / base - 1
  return pct > RAMP_WARN ? { pct: Math.round(pct * 100), baseWeekly: r1(base), targetWeekly: r1(targetWeekly) } : null
}

/** 15J: lari bulan ini (s.d. hari ini) yang belum punya jenis & tidak cocok ke Jadwal — tidak ikut dihitung "interval/tempo". */
export function untypedInMonth(runs: readonly ChallengeRun[], ym: string, today: string): number {
  return runs.filter((r) => r.date.startsWith(ym) && r.date <= today && km(r) > 0 && !r.typed).length
}

/** Id unik di antara `taken` (dua tantangan dibuat pada milidetik yang sama tetap beda). */
export function newChallengeId(now: number, taken: readonly string[]): string {
  const base = `ch-${now.toString(36)}`
  let id = base
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`
  return id
}
