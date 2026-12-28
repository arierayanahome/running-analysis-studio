/**
 * Insight Beranda (Phase 8 tahap 6B): merangkum program, minggu ini, perkembangan bulanan,
 * strength, dan status data menjadi beberapa poin terpenting.
 *
 * Aturan:
 * - Hanya temuan berkeyakinan sedang/tinggi yang tampil di Beranda (yang rendah tetap ada di halaman detailnya).
 * - Urutan: peringatan → info → kabar baik; dalam kelompok, keyakinan tinggi dulu.
 * - Tidak ada skor keseluruhan; tidak ada diagnosis.
 */
import type { Activity, Checkin, Shoe, PlanRace, PlanSettings, PlanWorkout, RunType, StrengthSession } from '../storage/types'
import { shoeTotals } from '../shoes/shoes'
import { recoveryInsights, shoeInsights } from './recovery'
import { buildMonthly, dayLabel, shiftMonth, type Confidence, type MonthlyReport } from '../streams/monthly'
import { buildRecap, type Recap, type TypeSource } from '../streams/recap'
import type { BestEffort } from '../streams/analyze'
import { checkTarget, formatRaceTime, predict, type Prediction, type TargetCheck } from './predict'
import { raceTiles, type RaceTile } from './tiles'
import { daysUntil, nextRace, raceReminder, type CalendarRace, type NextRace } from '../race/calendar'
import { DAY_MS as DAY, dayMs as dms, isoOfMs as iso } from '../../lib/dates'

export type InsightTone = 'warn' | 'info' | 'ok'
export interface Insight {
  id: string
  tone: InsightTone
  title: string
  text: string
  confidence: Confidence
  advice: string | null
  /** tujuan tautan: [rute, ...param] */
  to: string[] | null
}

export interface HomeInput {
  /** yyyy-mm-dd */
  today: string
  activities: readonly Activity[]
  /** jenis lari dikonfirmasi atau saran (dari rekaman) */
  types: ReadonlyMap<string, { type: RunType; source: TypeSource }>
  /** lari ber-rekaman yang jenisnya belum dikonfirmasi */
  pending: number
  strength: readonly StrengthSession[]
  plan: { races: readonly PlanRace[]; settings: PlanSettings; workouts: PlanWorkout[] } | null
  /** HR maks dari Setelan (15N, untuk tingkat usaha prediksi) */
  maxHr?: number | null
  /** segmen tercepat dari rekaman GPX (untuk prediksi lomba) */
  segments?: ReadonlyMap<string, readonly BestEffort[]>
  /** check-in pemulihan (tahap 7B) */
  checkins?: readonly Checkin[]
  /** tanggal lokal cadangan terakhir; undefined = pengingat cadangan tidak dijalankan */
  lastBackupDate?: string | null
  /** ada data lain (strength/jurnal/video) selain lari — untuk pengingat cadangan */
  hasOtherData?: boolean
  /** sepatu (tahap 7C) */
  shoes?: readonly Shoe[]
  /** insight dari modul lain (mis. distribusi intensitas 7E), ikut diurutkan */
  extra?: readonly Insight[]
  /** jadwal lomba (terpisah dari program) — ikut dipakai untuk kartu lomba berikutnya */
  calendar?: readonly CalendarRace[]
}

export interface HomeWeek {
  from: string
  /** eksklusif */
  to: string
  recap: Recap
  strengthDone: number
  strengthTarget: number | null
}

export interface HomeRace {
  id: string
  name: string
  date: string
  distanceKm: number
  daysLeft: number
  /** Target waktu finish (detik) dari program; null = tanpa target (10I) */
  targetSec: number | null
  goal: 'pb' | 'fun'
  /** 'plan' = lomba di program (ada rencana pacing); 'calendar' = dari jadwal lomba */
  source: 'plan' | 'calendar'
  startTime?: string
  location?: string
  /** status daftar dari jadwal lomba; null = tidak diketahui */
  registered: boolean | null
  /** pengingat singkat (H-7, H-3, besok, belum daftar) */
  reminder: string | null
}

export interface HomeReport {
  race: HomeRace | null
  week: HomeWeek
  /** bulan lalu (lengkap) — untuk kartu progres */
  lastMonth: MonthlyReport | null
  /** prediksi untuk lomba berikutnya (atau 10K bila tanpa lomba) */
  prediction: Prediction
  target: TargetCheck | null
  /** nama lomba Kejar PB yang dipakai prediksi (lomba Santai dilewati) */
  predRaceName: string | null
  /** prediksi 5K/10K/21K/42K (Phase 9A) */
  tiles: RaceTile[]
  insights: Insight[]
  lastRunDate: string | null
  daysSinceRun: number | null
}

export function mondayOf(d: string): string {
  const t = dms(d)
  return iso(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY)
}
const TONE_RANK: Record<InsightTone, number> = { warn: 0, info: 1, ok: 2 }
const CONF_RANK: Record<Confidence, number> = { high: 0, medium: 1, low: 2 }

export function sortInsights(list: readonly Insight[]): Insight[] {
  return [...list].sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone] || CONF_RANK[a.confidence] - CONF_RANK[b.confidence])
}

/**
 * Prediksi lomba Kejar PB berikutnya (lomba santai dilewati; tanpa lomba → lomba terdekat / 10K) + cek target.
 * Dipakai Beranda (insight) & kartu prediksi di menu Lari.
 */
export function racePrediction(i: { today: string; activities: readonly Activity[]; types: Map<string, RunType>; segments: ReadonlyMap<string, readonly BestEffort[]>; races: readonly PlanRace[]; maxHr?: number | null }) {
  const upcoming = i.races.filter((r) => r.date >= i.today).sort((a, b) => a.date.localeCompare(b.date))
  const nextPb = upcoming.find((r) => r.goal !== 'fun') ?? null
  const runs = i.activities.filter((a) => a.date <= i.today)
  // 15N: HR maks Setelan (null = perkiraan dari data) — sama dengan ubin Prediksi, jadi keyakinannya sama
  const prediction = predict({ activities: runs, types: i.types, segments: i.segments, asOf: i.today, maxHr: i.maxHr ?? null, distanceKm: nextPb?.distanceKm ?? upcoming[0]?.distanceKm ?? 10 })
  const target = nextPb?.targetSec && prediction.confidence !== 'low' ? checkTarget(prediction, nextPb.targetSec) : null
  return { prediction, target, raceName: nextPb?.name ?? null, hasTarget: !!nextPb?.targetSec }
}

function homeRace(nr: NextRace, today: string): HomeRace {
  const daysLeft = daysUntil(nr.race.date, today)
  const cal = nr.source === 'calendar' ? nr.race : nr.extra
  const registered = cal ? cal.registered : null
  const base = { id: nr.race.id, name: nr.race.name, date: nr.race.date, distanceKm: nr.race.distanceKm, daysLeft, source: nr.source, registered, reminder: raceReminder(daysLeft, registered) }
  const extra = { ...(cal?.startTime ? { startTime: cal.startTime } : {}), ...(cal?.location ? { location: cal.location } : {}) }
  return nr.source === 'plan'
    ? { ...base, ...extra, targetSec: nr.race.targetSec, goal: nr.race.goal ?? 'pb' }
    : { ...base, ...extra, targetSec: nr.race.targetSec ?? null, goal: 'pb' }
}

export function buildHome(input: HomeInput): HomeReport {
  const { today, activities, types, plan } = input
  const runs = activities.filter((a) => a.date <= today)

  // ---- lomba berikutnya
  // lomba "Santai" tidak dipakai untuk prediksi/target — fokus ke lomba Kejar PB berikutnya
  const nextPb = plan?.races.filter((r) => r.date >= today && r.goal !== 'fun').sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  const nr = nextRace(plan?.races ?? [], input.calendar ?? [], today)
  const race: HomeRace | null = nr ? homeRace(nr, today) : null

  // ---- minggu ini
  const from = mondayOf(today)
  const to = iso(dms(from) + 7 * DAY)
  const inWeek = runs.filter((a) => a.date >= from && a.date < to)
  const recap = buildRecap({ from, to, today, activities: inWeek, types: new Map([...types].filter(([id]) => inWeek.some((a) => a.id === id))), workouts: plan?.workouts ?? null })
  const strengthDone = input.strength.filter((s) => s.finishedAt !== null && s.date >= from && s.date < to).length
  const strengthTarget = plan ? plan.settings.strengthPerWeek : null
  const week: HomeWeek = { from, to, recap, strengthDone, strengthTarget }

  // ---- bulanan
  const plainTypes = new Map([...types].map(([id, t]) => [id, t.type]))
  const ym = today.slice(0, 7)
  const prevYm = shiftMonth(ym, -1)
  const hasRuns = runs.length > 0
  const cur = hasRuns ? buildMonthly({ activities: runs, types: plainTypes, ym, today, workouts: plan?.workouts ?? null }) : null
  const lastMonth = hasRuns && runs.some((a) => a.date.slice(0, 7) === prevYm) ? buildMonthly({ activities: runs, types: plainTypes, ym: prevYm, today, workouts: plan?.workouts ?? null }) : null

  const out: Insight[] = []

  // lonjakan baru-baru ini (≤ 14 hari): satu lari & minggu
  const recentFrom = iso(dms(today) - 14 * DAY)
  const spikes = [...(lastMonth?.longRunSpikes ?? []), ...(cur?.longRunSpikes ?? [])].filter((s) => s.date >= recentFrom)
  const lastSpike = spikes.at(-1)
  if (lastSpike)
    out.push({
      id: 'recent-long',
      tone: 'warn',
      title: `Lonjakan jarak ${dayLabel(lastSpike.date)}: ${lastSpike.km.toLocaleString('id-ID')} km`,
      text: `Lebih jauh > 10% dari lari terjauh 30 hari sebelumnya (${lastSpike.prevLongestKm.toLocaleString('id-ID')} km). Lonjakan satu sesi seperti ini dikaitkan dengan risiko cedera berlebih yang lebih tinggi.`,
      confidence: 'medium',
      advice: 'Long run berikutnya jangan lebih jauh dari ±10% lari terjauh sebulan terakhir.',
      to: ['runs', lastSpike.activityId],
    })
  const weekSpikes = [...(lastMonth?.weekSpikes ?? []), ...(cur?.weekSpikes ?? [])].filter((w) => w.week >= iso(dms(today) - 21 * DAY))
  const lastWeek = weekSpikes.at(-1)
  if (lastWeek)
    out.push({
      id: 'recent-week',
      tone: 'warn',
      title: `Volume minggu ${dayLabel(lastWeek.week)} melonjak (×${lastWeek.ratio.toLocaleString('id-ID')})`,
      text: `${lastWeek.km.toLocaleString('id-ID')} km vs rata-rata 4 minggu sebelumnya ${lastWeek.baseKm.toLocaleString('id-ID')} km.`,
      confidence: 'medium',
      advice: 'Selingi dengan minggu yang lebih ringan sebelum menambah lagi.',
      to: ['runs', 'progress', 'volume'],
    })

  // bulan lalu: volume & aerobic (hanya keyakinan sedang/tinggi)
  if (lastMonth) {
    const lbl = lastMonth.label.split(' ')[0]
    lastMonth.findings
      .filter((f) => (f.id === 'load' || f.id === 'aerobic') && f.confidence !== 'low')
      .forEach((f) => out.push({ id: `month-${f.id}`, tone: f.tone, title: `${lbl}: ${f.title}`, text: f.text, confidence: f.confidence, advice: f.advice, to: ['runs', 'progress', 'monthly'] }))
  }

  // program minggu ini
  const c = recap.counts
  if (plan && c.missed > 0)
    out.push({ id: 'plan-missed', tone: 'info', title: `${c.missed} sesi terlewat minggu ini`, text: 'Sesi terencana yang sudah lewat tanpa lari tercatat.', confidence: 'high', advice: null, to: ['training', 'plan'] })
  if (plan && c.harder > 0)
    out.push({
      id: 'plan-harder',
      tone: 'info',
      title: `${c.harder} sesi lebih berat dari rencana`,
      text: 'Jenis lari yang dijalani lebih berat dari jadwal (mis. easy jadi progresif). Sesekali wajar; bila sering, pemulihan bisa terganggu.',
      confidence: 'medium',
      advice: null,
      to: ['runs'],
    })

  // strength
  if (strengthTarget && strengthDone < strengthTarget) {
    const dow = (new Date(dms(today)).getUTCDay() + 6) % 7 // 0 = Senin
    if (dow >= 3) // Kamis ke atas: sisa hari mulai sempit
      out.push({ id: 'strength', tone: 'info', title: `Strength minggu ini ${strengthDone} dari ${strengthTarget}`, text: 'Target strength mingguan dari program belum tercapai.', confidence: 'high', advice: null, to: ['training', 'strength'] })
  }

  // prediksi lomba
  const { prediction, target } = racePrediction({ today, activities: runs, types: plainTypes, segments: input.segments ?? new Map(), races: plan?.races ?? [], maxHr: input.maxHr })
  if (target && prediction.range && nextPb)
    out.push({
      id: 'prediction',
      tone: target.status === 'behind' ? 'info' : 'ok',
      title: `Prediksi ${nextPb.name}: ${formatRaceTime(prediction.range[0])}–${formatRaceTime(prediction.range[1])}`,
      text: `${target.text} Dari usaha tercepat 6 minggu terakhir; perkiraan, bukan janji hasil lomba.`,
      confidence: prediction.confidence,
      advice: null,
      to: ['runs', 'progress', 'prediction'],
    })

  // insight modul lain (7E/8A); lonjakan beban tidak diulang bila lonjakan volume km sudah tampil
  const hasWeekSpike = out.some((i) => i.id === 'recent-week')
  const hasPain = out.some((i) => i.id.startsWith('pain-'))
  for (const e of input.extra ?? []) if (!(e.id === 'load-spike' && hasWeekSpike) && !(e.id === 'recovery-pain' && hasPain)) out.push(e)

  // pemulihan & cadangan
  const loadSpike = out.some((i) => i.tone === 'warn' && ['recent-long', 'recent-week', 'month-load', 'load-spike'].includes(i.id))
  out.push(...recoveryInsights({ today, checkins: input.checkins ?? [], loadSpike, lastBackupDate: input.lastBackupDate, hasData: runs.length > 0 || !!input.hasOtherData || (input.checkins?.length ?? 0) > 0 }))

  if (input.shoes?.length) out.push(...shoeInsights(shoeTotals(input.shoes, input.activities)))

  // status data
  if (input.pending > 0)
    out.push({ id: 'pending', tone: 'info', title: `${input.pending} lari menunggu konfirmasi jenis`, text: 'Konfirmasi agar rekap & porsi intensitas akurat.', confidence: 'high', advice: null, to: ['runs', 'history', 'pending'] })
  const lastRunDate = runs.length ? runs.reduce((m, a) => (a.date > m ? a.date : m), runs[0]!.date) : null
  const daysSinceRun = lastRunDate ? Math.round((dms(today) - dms(lastRunDate)) / DAY) : null
  if (daysSinceRun !== null && daysSinceRun > 7)
    out.push({ id: 'stale', tone: 'info', title: `Lari terakhir tercatat ${daysSinceRun} hari lalu`, text: 'Bila sudah lari sejak itu, import GPX/Strava terbaru agar insight akurat.', confidence: 'high', advice: null, to: ['runs', 'import'] })

  // dasar pace (0.11.5): kotak prediksi memakai HR maks setelan — sama dengan halaman Prediksi & dasar pace Jadwal
  const tiles = raceTiles({ activities: runs, types: plainTypes, segments: input.segments ?? new Map(), asOf: today, maxHr: input.maxHr ?? null }, nextPb)
  return { race, week, lastMonth, prediction, target, predRaceName: nextPb?.name ?? null, tiles, insights: sortInsights(out), lastRunDate, daysSinceRun }
}

/** 15A: pengingat setup/administratif — tampil di grup "Pengingat", tidak dihitung di badge menu. */
export const REMINDER_IDS: ReadonlySet<string> = new Set(['checkup-none', 'parq-none', 'backup'])

export interface InsightGroups {
  /** tone warn, bukan pengingat — satu-satunya yang dihitung di badge */
  attention: Insight[]
  info: Insight[]
  reminders: Insight[]
}

export function groupInsights(insights: readonly Insight[]): InsightGroups {
  const g: InsightGroups = { attention: [], info: [], reminders: [] }
  for (const i of insights) (REMINDER_IDS.has(i.id) ? g.reminders : i.tone === 'warn' ? g.attention : g.info).push(i)
  return g
}

/** Label pendek satu baris untuk grup Pengingat. */
export function reminderLabel(i: Pick<Insight, 'id' | 'title'>): string {
  if (i.id === 'checkup-none') return 'Medical checkup'
  if (i.id === 'parq-none') return 'PAR-Q+'
  if (i.id === 'backup') {
    const m = /(\d+) hari lalu/.exec(i.title)
    return m ? `Cadangan data · ${m[1]} hari lalu` : 'Cadangan data'
  }
  return i.title
}

