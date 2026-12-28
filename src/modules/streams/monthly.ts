/**
 * Perkembangan bulanan (Phase 7 tahap 5E). Memakai RINGKASAN tiap lari (jarak, waktu bergerak,
 * HR rata-rata, elevasi) sehingga lari Strava & GPX sama-sama terhitung.
 *
 * Prinsip:
 * - Bulan dibandingkan dengan rata-rata 3 bulan sebelumnya, dinormalkan per minggu
 *   (panjang bulan beda-beda; bulan berjalan dihitung sampai hari ini).
 * - Batas beban (0,8 / 1,1 / 1,3) dan lonjakan long run (> 10% dari terjauh 30 hari) adalah
 *   PATOKAN UMUM, bukan batas pasti. Tidak ada diagnosis cedera.
 * - "Aerobic base membaik/menurun" hanya bila ≥ 2 indikator sejalan & tidak ada yang berlawanan.
 * - Saran hanya untuk temuan dengan keyakinan sedang/tinggi.
 */
import type { Activity, PlanPhase, PlanWorkout, RunType } from '../storage/types'
import { STEADY_TYPES } from './classify'
import { effectiveAll } from '../plan/effective'
import { INTENSITY_OF } from './recap'
import { DAY_MS as DAY, dayMs, isoOfMs as isoUtc } from '../../lib/dates'

export type Confidence = 'high' | 'medium' | 'low'
export type LoadStatus = 'down' | 'stable' | 'up' | 'spike'

export const LOAD_LABEL: Record<LoadStatus, string> = {
  down: 'Turun',
  stable: 'Stabil',
  up: 'Naik bertahap',
  spike: 'Naik tajam',
}
export const CONFIDENCE_LABEL: Record<Confidence, string> = { high: 'Tinggi', medium: 'Sedang', low: 'Rendah' }

export interface MonthStat {
  /** yyyy-mm */
  ym: string
  label: string
  /** bulan berjalan (dihitung sampai hari ini) */
  partial: boolean
  /** hari yang dihitung */
  days: number
  runs: number
  km: number
  movingSec: number
  longestKm: number
  kmPerWeek: number
  /** % lari dengan HR rata-rata */
  hrCoveragePct: number | null
}

export interface LoadCheck {
  status: LoadStatus | null
  /** km/minggu bulan ini ÷ rata-rata 3 bulan sebelumnya */
  ratio: number | null
  baseKmPerWeek: number | null
  baseMonths: number
  confidence: Confidence
  note: string
}

export interface WeekSpike {
  /** Senin, yyyy-mm-dd */
  week: string
  km: number
  baseKm: number
  ratio: number
}

export interface LongRunSpike {
  activityId: string
  date: string
  name: string
  km: number
  prevLongestKm: number
}

export interface AerobicMonth {
  ym: string
  label: string
  n: number
  /** detik/km — median lari dengan HR rata-rata di hrBand */
  paceAtHr: number | null
  nPaceAtHr: number
  /** bpm — median lari dengan pace di paceBand */
  hrAtPace: number | null
  nHrAtPace: number
  /** meter per menit per denyut (kecepatan ÷ HR), median */
  ef: number | null
}

export type IndicatorDir = 'better' | 'worse' | 'flat' | null
export interface AerobicIndicator {
  id: 'paceAtHr' | 'hrAtPace' | 'ef'
  label: string
  now: number | null
  before: number | null
  changePct: number | null
  dir: IndicatorDir
}

export interface Aerobic {
  hrBand: [number, number] | null
  paceBand: [number, number] | null
  months: AerobicMonth[]
  indicators: AerobicIndicator[]
  verdict: 'better' | 'worse' | 'mixed' | null
  confidence: Confidence
  note: string
}

export type Quadrant = 'efficient' | 'harder' | 'easier' | 'strained' | 'same'
export const QUADRANT_LABEL: Record<Quadrant, string> = {
  efficient: 'Lebih cepat, HR lebih rendah — efisiensi naik',
  harder: 'Lebih cepat, HR lebih tinggi — usaha lebih keras, belum tentu lebih bugar',
  easier: 'Lebih lambat, HR lebih rendah — lari lebih santai',
  strained: 'Lebih lambat, HR lebih tinggi — bisa karena lelah, panas, kurang tidur; perhatikan',
  same: 'Relatif sama',
}

export interface DistanceCompare {
  id: string
  label: string
  now: { n: number; pace: number; hr: number | null; bestSec: number; elevPerKm: number | null }
  before: { n: number; pace: number; hr: number | null; bestSec: number; elevPerKm: number | null } | null
  pacePct: number | null
  hrDiff: number | null
  quadrant: Quadrant | null
  confidence: Confidence
  caveat: string | null
}

export interface MonthMix {
  easyKm: number
  moderateKm: number
  hardKm: number
  unknownKm: number
  easyPct: number | null
  knownPct: number
}

export interface Finding {
  id: string
  tone: 'ok' | 'warn' | 'info'
  title: string
  text: string
  confidence: Confidence
  /** hanya untuk keyakinan sedang/tinggi */
  advice: string | null
}

export interface MonthlyReport {
  ym: string
  label: string
  partial: boolean
  /** 6 bulan sampai bulan terpilih (lama → baru) */
  months: MonthStat[]
  current: MonthStat
  load: LoadCheck
  weekSpikes: WeekSpike[]
  longRunSpikes: LongRunSpike[]
  plan: { plannedKm: number; actualKm: number; phases: PlanPhase[] } | null
  aerobic: Aerobic
  distances: DistanceCompare[]
  mix: MonthMix
  findings: Finding[]
}

export interface MonthlyInput {
  activities: readonly Activity[]
  /** jenis lari: dikonfirmasi, atau saran dari rekaman */
  types: ReadonlyMap<string, RunType>
  /** yyyy-mm bulan terpilih */
  ym: string
  /** yyyy-mm-dd */
  today: string
  workouts?: readonly PlanWorkout[] | null
}

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const r1 = (v: number) => Math.round(v * 10) / 10
const pct = (now: number, before: number) => r1(((now - before) / before) * 100)
const median = (xs: readonly number[]): number | null => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}
const num = (s: string) => Number(s)

export const monthLabel = (ym: string) => `${MONTHS[num(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`
export function shiftMonth(ym: string, by: number): string {
  const t = num(ym.slice(0, 4)) * 12 + num(ym.slice(5, 7)) - 1 + by
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}
const daysIn = (ym: string) => new Date(Date.UTC(num(ym.slice(0, 4)), num(ym.slice(5, 7)), 0)).getUTCDate()
const mondayOf = (iso: string) => {
  const ms = dayMs(iso)
  return isoUtc(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY)
}

const km = (a: Activity) => a.distanceKm ?? 0
export const paceOf = (a: Activity) => (a.distanceKm && a.movingSec ? a.movingSec / a.distanceKm : null)

function monthStat(ym: string, runs: readonly Activity[], today: string): MonthStat {
  const partial = today.slice(0, 7) === ym
  const days = partial ? num(today.slice(8, 10)) : daysIn(ym)
  const list = runs.filter((a) => a.date.slice(0, 7) === ym && a.date <= today)
  const total = list.reduce((s, a) => s + km(a), 0)
  return {
    ym,
    label: monthLabel(ym),
    partial,
    days,
    runs: list.length,
    km: r1(total),
    movingSec: list.reduce((s, a) => s + (a.movingSec ?? 0), 0),
    longestKm: r1(Math.max(0, ...list.map(km))),
    kmPerWeek: r1((total / days) * 7),
    hrCoveragePct: list.length ? Math.round((list.filter((a) => a.avgHr).length / list.length) * 100) : null,
  }
}

function loadCheck(cur: MonthStat, prev: MonthStat[], firstDate: string | null, partialNote: boolean): LoadCheck {
  // bulan sebelum lari pertama tercatat tidak dihitung (bukan berarti 0 km)
  // 15N: bulan lari pertama hanya dihitung sejak tanggal lari pertama (bukan sebulan penuh) — kalau tidak, rata-rata
  // pembanding terlalu rendah dan bulan berikutnya tampak "Naik tajam". Kurang dari 14 hari data → bulan itu dilewati.
  const base = prev.flatMap((m) => {
    if (firstDate === null || `${m.ym}-${String(daysIn(m.ym)).padStart(2, '0')}` < firstDate) return []
    if (firstDate.slice(0, 7) !== m.ym) return [m]
    const days = daysIn(m.ym) - num(firstDate.slice(8, 10)) + 1
    return days < 14 ? [] : [{ ...m, kmPerWeek: r1((m.km / days) * 7) }]
  })
  if (base.length < 2) return { status: null, ratio: null, baseKmPerWeek: null, baseMonths: base.length, confidence: 'low', note: 'Butuh riwayat ≥ 2 bulan sebelumnya untuk menilai kenaikan volume.' }
  const baseKpw = r1(base.reduce((s, m) => s + m.kmPerWeek, 0) / base.length)
  if (baseKpw < 3) return { status: null, ratio: null, baseKmPerWeek: baseKpw, baseMonths: base.length, confidence: 'low', note: 'Volume bulan-bulan sebelumnya sangat kecil — persentase kenaikan akan menyesatkan.' }
  const ratio = Math.round((cur.kmPerWeek / baseKpw) * 100) / 100
  const status: LoadStatus = ratio < 0.8 ? 'down' : ratio <= 1.1 ? 'stable' : ratio <= 1.3 ? 'up' : 'spike'
  let confidence: Confidence = base.length >= 3 ? 'high' : 'medium'
  if (partialNote && cur.days < 10) confidence = 'low'
  else if (partialNote && confidence === 'high') confidence = 'medium'
  return {
    status,
    ratio,
    baseKmPerWeek: baseKpw,
    baseMonths: base.length,
    confidence,
    note: `${cur.kmPerWeek.toLocaleString('id-ID')} km/minggu vs rata-rata ${base.length} bulan sebelumnya ${baseKpw.toLocaleString('id-ID')} km/minggu (×${ratio.toLocaleString('id-ID')}).${partialNote ? ' Bulan berjalan — dihitung sampai hari ini.' : ''}`,
  }
}

function weekSpikes(runs: readonly Activity[], ym: string, today: string): WeekSpike[] {
  const byWeek = new Map<string, number>()
  runs.forEach((a) => byWeek.set(mondayOf(a.date), (byWeek.get(mondayOf(a.date)) ?? 0) + km(a)))
  const first = runs.length ? mondayOf(runs[0]!.date) : null
  const out: WeekSpike[] = []
  const start = mondayOf(`${ym}-01`)
  for (let w = dayMs(start); isoUtc(w) <= `${ym}-31` && isoUtc(w) <= today; w += 7 * DAY) {
    const week = isoUtc(w)
    if (week.slice(0, 7) !== ym) continue
    // minggu yang belum selesai tidak dinilai
    if (isoUtc(w + 6 * DAY) > today) continue
    const prev = [1, 2, 3, 4].map((i) => isoUtc(w - i * 7 * DAY))
    if (!first || prev[3]! < first) continue
    const baseKm = prev.reduce((s, p) => s + (byWeek.get(p) ?? 0), 0) / 4
    const k = byWeek.get(week) ?? 0
    if (baseKm >= 5 && k > baseKm * 1.3 && k - baseKm >= 5) out.push({ week, km: r1(k), baseKm: r1(baseKm), ratio: Math.round((k / baseKm) * 100) / 100 })
  }
  return out
}

function longRunSpikes(runs: readonly Activity[], ym: string): LongRunSpike[] {
  const first = runs[0]?.startTime ?? 0
  return runs
    .filter((a) => a.date.slice(0, 7) === ym && km(a) >= 5)
    .flatMap((a) => {
      if (a.startTime - first < 30 * DAY) return []
      const prior = runs.filter((b) => b.startTime < a.startTime && b.startTime >= a.startTime - 30 * DAY)
      const prevLongest = Math.max(0, ...prior.map(km))
      return prevLongest >= 3 && km(a) > prevLongest * 1.1 ? [{ activityId: a.id, date: a.date, name: a.name, km: r1(km(a)), prevLongestKm: r1(prevLongest) }] : []
    })
}

/** Lari "sebanding" untuk efisiensi: jenis rata (atau belum diketahui), jalan, bukan trail/treadmill, tidak berbukit. */
export function comparable(a: Activity, type: RunType | undefined): boolean {
  if (a.sport !== 'run' || !a.avgHr || !paceOf(a)) return false
  if (type && !STEADY_TYPES.has(type)) return false
  if (km(a) < 3 || km(a) > 25) return false
  if (a.elevationGainM !== null && a.elevationGainM / km(a) > 15) return false
  return true
}

function aerobic(runs: readonly Activity[], types: ReadonlyMap<string, RunType>, window: readonly MonthStat[]): Aerobic {
  const yms = new Set(window.map((m) => m.ym))
  const pool = runs.filter((a) => yms.has(a.date.slice(0, 7)) && comparable(a, types.get(a.id)))
  const mHr = median(pool.map((a) => a.avgHr!))
  const mPace = median(pool.map((a) => paceOf(a)!))
  const hrBand: [number, number] | null = mHr === null ? null : [Math.round(mHr) - 5, Math.round(mHr) + 5]
  const paceBand: [number, number] | null = mPace === null ? null : [Math.round(mPace / 5) * 5 - 20, Math.round(mPace / 5) * 5 + 20]
  const stat = (list: readonly Activity[]) => {
    const atHr = hrBand ? list.filter((a) => a.avgHr! >= hrBand[0] && a.avgHr! < hrBand[1]) : []
    const atPace = paceBand ? list.filter((a) => paceOf(a)! >= paceBand[0] && paceOf(a)! < paceBand[1]) : []
    return {
      n: list.length,
      paceAtHr: atHr.length ? Math.round(median(atHr.map((a) => paceOf(a)!))!) : null,
      nPaceAtHr: atHr.length,
      hrAtPace: atPace.length ? Math.round(median(atPace.map((a) => a.avgHr!))!) : null,
      nHrAtPace: atPace.length,
      ef: list.length ? Math.round(median(list.map((a) => 60000 / paceOf(a)! / a.avgHr!))! * 1000) / 1000 : null,
    }
  }
  const months: AerobicMonth[] = window.map((m) => ({ ym: m.ym, label: m.label, ...stat(pool.filter((a) => a.date.slice(0, 7) === m.ym)) }))
  const cur = pool.filter((a) => a.date.slice(0, 7) === window.at(-1)!.ym)
  const prevYms = new Set(window.slice(-4, -1).map((m) => m.ym))
  const prev = pool.filter((a) => prevYms.has(a.date.slice(0, 7)))
  const prevMonths = new Set(prev.map((a) => a.date.slice(0, 7))).size
  const now = stat(cur)
  const before = stat(prev)
  const ind = (id: AerobicIndicator['id'], label: string, n: number | null, b: number | null, lowerBetter: boolean, flatPct: number, nn: number, nb: number): AerobicIndicator => {
    if (n === null || b === null || nn < 2 || nb < 2) return { id, label, now: n, before: b, changePct: null, dir: null }
    const c = pct(n, b)
    return { id, label, now: n, before: b, changePct: c, dir: Math.abs(c) < flatPct ? 'flat' : c < 0 === lowerBetter ? 'better' : 'worse' }
  }
  const indicators = [
    ind('paceAtHr', hrBand ? `Pace saat HR ${hrBand[0]}–${hrBand[1]}` : 'Pace saat HR sama', now.paceAtHr, before.paceAtHr, true, 3, now.nPaceAtHr, before.nPaceAtHr),
    ind('hrAtPace', paceBand ? `HR saat pace ${fmtPace(paceBand[0])}–${fmtPace(paceBand[1])}` : 'HR saat pace sama', now.hrAtPace, before.hrAtPace, true, 2, now.nHrAtPace, before.nHrAtPace),
    ind('ef', 'Efisiensi (kecepatan ÷ HR)', now.ef, before.ef, false, 3, now.n, before.n),
  ]
  if (now.n < 3 || prev.length < 5 || prevMonths < 2) {
    return {
      hrBand,
      paceBand,
      months,
      indicators,
      verdict: null,
      confidence: 'low',
      note: `Butuh ≥ 3 lari santai/rata ber-HR bulan ini dan ≥ 5 lari di ≥ 2 bulan sebelumnya. Saat ini: ${now.n} lari bulan ini, ${prev.length} lari di ${prevMonths} bulan sebelumnya.`,
    }
  }
  const known = indicators.filter((i) => i.dir !== null)
  const better = known.filter((i) => i.dir === 'better').length
  const worse = known.filter((i) => i.dir === 'worse').length
  const verdict: Aerobic['verdict'] = better >= 2 && worse === 0 ? 'better' : worse >= 2 && better === 0 ? 'worse' : 'mixed'
  const confidence: Confidence = verdict === 'mixed' ? 'low' : now.n >= 6 && known.length === 3 && (better === 3 || worse === 3) ? 'high' : 'medium'
  const note =
    verdict === 'better'
      ? 'Beberapa indikator sejalan membaik dibanding 3 bulan sebelumnya — aerobic base tampak meningkat.'
      : verdict === 'worse'
        ? 'Beberapa indikator sejalan menurun dibanding 3 bulan sebelumnya. Sering karena panas, lelah, kurang tidur, atau sedang sakit — belum tentu kebugaran turun.'
        : 'Indikator belum sejalan — belum terlihat jelas membaik atau menurun.'
  return { hrBand, paceBand, months, indicators, verdict, confidence, note }
}

const BUCKETS = [
  { id: '5k', label: '±5 km', lo: 4.5, hi: 5.5 },
  { id: '10k', label: '±10 km', lo: 9, hi: 11 },
  { id: '15k', label: '±15 km', lo: 13.5, hi: 16.5 },
  { id: 'hm', label: '±21 km', lo: 19, hi: 23 },
]

function distances(runs: readonly Activity[], types: ReadonlyMap<string, RunType>, ym: string): DistanceCompare[] {
  const prevYms = new Set([1, 2, 3].map((i) => shiftMonth(ym, -i)))
  const agg = (list: readonly Activity[]) => {
    if (!list.length) return null
    const hrs = list.filter((a) => a.avgHr).map((a) => a.avgHr!)
    const elev = list.filter((a) => a.elevationGainM !== null).map((a) => a.elevationGainM! / km(a))
    return {
      n: list.length,
      pace: Math.round(median(list.map((a) => paceOf(a)!))!),
      hr: hrs.length ? Math.round(median(hrs)!) : null,
      bestSec: Math.min(...list.map((a) => a.movingSec!)),
      elevPerKm: elev.length ? r1(median(elev)!) : null,
    }
  }
  return BUCKETS.flatMap((b): DistanceCompare[] => {
    const inB = runs.filter((a) => a.sport === 'run' && paceOf(a) && km(a) >= b.lo && km(a) <= b.hi)
    // interval/fartlek/tempo/lomba dibandingkan terpisah tidak bermakna → pakai lari rata/belum diketahui
    const steady = inB.filter((a) => !types.get(a.id) || STEADY_TYPES.has(types.get(a.id)!))
    const now = agg(steady.filter((a) => a.date.slice(0, 7) === ym))
    if (!now) return []
    const before = agg(steady.filter((a) => prevYms.has(a.date.slice(0, 7))))
    if (!before) return [{ id: b.id, label: b.label, now, before: null, pacePct: null, hrDiff: null, quadrant: null, confidence: 'low' as Confidence, caveat: 'Belum ada lari sejarak ini di 3 bulan sebelumnya.' }]
    const pacePct = pct(now.pace, before.pace)
    const hrDiff = now.hr !== null && before.hr !== null ? now.hr - before.hr : null
    const fast = pacePct <= -2 ? -1 : pacePct >= 2 ? 1 : 0
    const hr = hrDiff === null ? null : hrDiff <= -2 ? -1 : hrDiff >= 2 ? 1 : 0
    const quadrant: Quadrant | null =
      hr === null ? null : fast === 0 && hr === 0 ? 'same' : fast <= 0 && hr <= 0 ? 'efficient' : fast < 0 && hr > 0 ? 'harder' : fast > 0 && hr < 0 ? 'easier' : fast >= 0 && hr >= 0 ? 'strained' : 'same'
    const caveats: string[] = []
    if (now.elevPerKm !== null && before.elevPerKm !== null && Math.abs(now.elevPerKm - before.elevPerKm) > 5) caveats.push(`tanjakan berbeda (${now.elevPerKm} vs ${before.elevPerKm} m/km)`)
    if (hr === null) caveats.push('HR tidak lengkap')
    const confidence: Confidence = now.n >= 2 && before.n >= 3 && !caveats.length ? 'medium' : 'low'
    return [{ id: b.id, label: b.label, now, before, pacePct, hrDiff, quadrant, confidence, caveat: caveats.length ? `Catatan: ${caveats.join(', ')}.` : null }]
  })
}

function mixOf(runs: readonly Activity[], types: ReadonlyMap<string, RunType>): MonthMix {
  const m = { easyKm: 0, moderateKm: 0, hardKm: 0, unknownKm: 0 }
  runs.forEach((a) => {
    const t = types.get(a.id)
    const i = t ? INTENSITY_OF[t] : null
    if (i === 'easy') m.easyKm += km(a)
    else if (i === 'moderate') m.moderateKm += km(a)
    else if (i === 'hard') m.hardKm += km(a)
    else m.unknownKm += km(a)
  })
  const known = m.easyKm + m.moderateKm + m.hardKm
  const total = known + m.unknownKm
  return {
    easyKm: r1(m.easyKm),
    moderateKm: r1(m.moderateKm),
    hardKm: r1(m.hardKm),
    unknownKm: r1(m.unknownKm),
    easyPct: known > 0 ? Math.round((m.easyKm / known) * 100) : null,
    knownPct: total > 0 ? Math.round((known / total) * 100) : 0,
  }
}

function fmtPace(sec: number): string {
  const s = Math.round(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const id = (n: number) => n.toLocaleString('id-ID')
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
/** yyyy-mm-dd → "7 Nov" */
export const dayLabel = (iso: string) => `${num(iso.slice(8, 10))} ${SHORT[num(iso.slice(5, 7)) - 1]}`

function findings(r: Omit<MonthlyReport, 'findings'>): Finding[] {
  const out: Finding[] = []
  const { load } = r
  const easing = r.plan?.phases.some((p) => p === 'taper' || p === 'recovery' || p === 'race') ?? false
  if (load.status && load.ratio !== null) {
    const ch = Math.round((load.ratio - 1) * 100)
    const conf = load.confidence
    const adv = (t: string) => (conf === 'low' ? null : t)
    if (load.status === 'spike')
      out.push({ id: 'load', tone: 'warn', title: `Volume naik tajam (+${ch}%)`, text: `${load.note} Kenaikan besar dalam waktu singkat menaikkan risiko kelebihan beban.`, confidence: conf, advice: adv('Pertimbangkan menahan volume 1–2 minggu ke depan sebelum menambah lagi, dan naikkan bertahap.') })
    else if (load.status === 'up') out.push({ id: 'load', tone: 'ok', title: `Volume naik bertahap (+${ch}%)`, text: `${load.note} Masih dalam rentang kenaikan bertahap (patokan umum).`, confidence: conf, advice: null })
    else if (load.status === 'stable') out.push({ id: 'load', tone: 'ok', title: 'Volume stabil', text: load.note, confidence: conf, advice: null })
    else
      out.push(
        easing
          ? { id: 'load', tone: 'info', title: `Volume turun (${ch}%) — sesuai fase program`, text: `${load.note} Program sedang di fase pemulihan/taper/lomba.`, confidence: conf, advice: null }
          : { id: 'load', tone: 'info', title: `Volume turun (${ch}%)`, text: `${load.note} Wajar bila disengaja (pemulihan, sibuk, sakit).`, confidence: conf, advice: adv('Bila ingin kembali ke volume sebelumnya, naikkan bertahap — jangan langsung ke volume lama.') },
        )
  } else out.push({ id: 'load', tone: 'info', title: 'Kenaikan volume belum bisa dinilai', text: load.note, confidence: 'low', advice: null })

  r.longRunSpikes.forEach((s) =>
    out.push({
      id: `long-${s.activityId}`,
      tone: 'warn',
      title: `Lonjakan jarak: ${id(s.km)} km`,
      text: `${s.name} (${dayLabel(s.date)}) lebih jauh > 10% dari lari terjauh 30 hari sebelumnya (${id(s.prevLongestKm)} km). Riset pada pelari rekreasi mengaitkan lonjakan satu sesi seperti ini dengan risiko cedera berlebih yang lebih tinggi.`,
      confidence: 'medium',
      advice: 'Untuk long run berikutnya, tambah jarak maksimal sekitar 10% dari lari terjauh sebulan terakhir.',
    }),
  )
  if (r.weekSpikes.length)
    out.push({
      id: 'weeks',
      tone: 'warn',
      title: r.weekSpikes.length === 1 ? `Lonjakan mingguan: minggu ${dayLabel(r.weekSpikes[0]!.week)}` : `Lonjakan mingguan: ${r.weekSpikes.length} minggu`,
      text: `${r.weekSpikes.map((w) => `Minggu ${dayLabel(w.week)}: ${id(w.km)} km (×${id(w.ratio)} dari rata-rata 4 minggu sebelumnya, ${id(w.baseKm)} km)`).join('; ')}. Patokan umum: > ×1,3 tergolong lonjakan.`,
      confidence: 'medium',
      advice: 'Selingi dengan minggu yang lebih ringan sebelum menambah lagi.',
    })

  if (r.plan && r.plan.plannedKm > 0) {
    const d = Math.round(((r.plan.actualKm - r.plan.plannedKm) / r.plan.plannedKm) * 100)
    out.push({
      id: 'plan',
      tone: Math.abs(d) <= 15 ? 'ok' : 'info',
      title: `Program: ${id(r.plan.actualKm)} dari ${id(r.plan.plannedKm)} km rencana`,
      text: Math.abs(d) <= 15 ? 'Volume sesuai rencana program (±15%).' : `${d > 0 ? 'Di atas' : 'Di bawah'} rencana ${Math.abs(d)}%.${r.partial ? ' Bulan masih berjalan.' : ''}`,
      confidence: r.partial ? 'low' : 'high',
      advice: !r.partial && d > 15 ? 'Lebih banyak dari rencana menambah beban — jalankan sesuai rencana kecuali memang disesuaikan.' : null,
    })
  }

  const a = r.aerobic
  if (a.verdict === 'better') out.push({ id: 'aerobic', tone: 'ok', title: 'Aerobic base tampak meningkat', text: a.note, confidence: a.confidence, advice: null })
  else if (a.verdict === 'worse') out.push({ id: 'aerobic', tone: 'warn', title: 'Efisiensi aerobik tampak menurun', text: a.note, confidence: a.confidence, advice: a.confidence === 'low' ? null : 'Perhatikan tidur, pemulihan, dan cuaca. Bila disertai lelah berkepanjangan, ringankan latihan beberapa hari.' })
  else out.push({ id: 'aerobic', tone: 'info', title: a.verdict === 'mixed' ? 'Aerobic base: belum terlihat jelas' : 'Aerobic base: data belum cukup', text: a.note, confidence: 'low', advice: null })

  r.distances
    .filter((d) => d.quadrant && d.quadrant !== 'same')
    .forEach((d) =>
      out.push({
        id: `dist-${d.id}`,
        tone: d.quadrant === 'efficient' ? 'ok' : d.quadrant === 'strained' ? 'warn' : 'info',
        title: `Jarak ${d.label}: ${QUADRANT_LABEL[d.quadrant!].split(' — ')[0]}`,
        text: `Pace median ${fmtPace(d.before!.pace)} → ${fmtPace(d.now.pace)} /km, HR ${d.before!.hr} → ${d.now.hr}.${QUADRANT_LABEL[d.quadrant!].includes(' — ') ? ` Artinya: ${QUADRANT_LABEL[d.quadrant!].split(' — ')[1]}.` : ''}${d.caveat ? ` ${d.caveat}` : ''}`,
        confidence: d.confidence,
        advice: null,
      }),
    )

  const mx = r.mix
  if (mx.knownPct < 60) out.push({ id: 'mix', tone: 'info', title: 'Porsi intensitas belum bisa dinilai', text: `Jenis lari baru diketahui untuk ${mx.knownPct}% km. Konfirmasi jenis lari (atau import GPX) agar porsi santai/keras terbaca.`, confidence: 'low', advice: null })
  else if (mx.easyPct !== null && mx.easyPct < 70)
    out.push({ id: 'mix', tone: 'warn', title: `Porsi santai ${mx.easyPct}%`, text: 'Patokan umum pelari amatir: sekitar 75–80% km dengan intensitas santai.', confidence: mx.knownPct >= 80 ? 'high' : 'medium', advice: 'Pertimbangkan menurunkan pace di lari easy/long agar porsi santai lebih besar.' })
  else if (mx.easyPct !== null) out.push({ id: 'mix', tone: 'ok', title: `Porsi santai ${mx.easyPct}%`, text: 'Sesuai patokan umum (sekitar 75–80% santai).', confidence: mx.knownPct >= 80 ? 'high' : 'medium', advice: null })

  if (r.current.hrCoveragePct !== null && r.current.hrCoveragePct < 50)
    out.push({ id: 'hr', tone: 'info', title: `HR hanya tersedia di ${r.current.hrCoveragePct}% lari`, text: 'Analisa efisiensi & jarak sama butuh HR rata-rata.', confidence: 'low', advice: null })
  return out
}

/** Laporan perkembangan satu bulan dibanding bulan-bulan sebelumnya. */
export function buildMonthly(input: MonthlyInput): MonthlyReport {
  const runs = [...input.activities].filter((a) => (a.distanceKm ?? 0) > 0).sort((a, b) => a.startTime - b.startTime)
  const { ym, today, types } = input
  const window = [5, 4, 3, 2, 1, 0].map((i) => monthStat(shiftMonth(ym, -i), runs, today))
  const current = window.at(-1)!
  const firstDate = runs[0]?.date ?? null
  const load = loadCheck(current, window.slice(-4, -1), firstDate, current.partial)
  const inMonth = runs.filter((a) => a.date.slice(0, 7) === ym && a.date <= today)
  // audit 0.11.4: rencana efektif (saran istirahat/dipendekkan yang dipakai), sama dengan Jadwal
  const planned = input.workouts ? effectiveAll(input.workouts).filter((w) => w.date.slice(0, 7) === ym && w.kind !== 'strength') : null
  const plan = planned && planned.length ? { plannedKm: r1(planned.reduce((s, w) => s + (w.distanceKm ?? 0), 0)), actualKm: current.km, phases: [...new Set(planned.map((w) => w.phase))] } : null
  const base = {
    ym,
    label: monthLabel(ym),
    partial: current.partial,
    months: window,
    current,
    load,
    weekSpikes: weekSpikes(runs, ym, today),
    longRunSpikes: longRunSpikes(runs.filter((a) => a.date <= today), ym),
    plan,
    aerobic: aerobic(runs.filter((a) => a.date <= today), types, window),
    distances: distances(runs.filter((a) => a.date <= today), types, ym),
    mix: mixOf(inMonth, types),
  }
  return { ...base, findings: findings(base) }
}

/** Bulan awal yang ditampilkan: bulan lalu bila ada larinya, selain itu bulan ini. */
export function defaultMonth(activities: readonly Activity[], today: string): string {
  const prev = shiftMonth(today.slice(0, 7), -1)
  return activities.some((a) => a.date.slice(0, 7) === prev) ? prev : today.slice(0, 7)
}
