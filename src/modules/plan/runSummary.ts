/**
 * 0.11.42: ringkasan satu lari — satu kalimat, angkanya vs rencana, dan pesan untuk sesi lari berikutnya.
 * Aturan tetap (tanpa AI), ambangnya sama dengan layar lain: jarak ±10%, toleransi pace/HR, kelonggaran panas, target RPE.
 * Data yang tidak ada disebut, tidak ditebak. Hanya informasi: jadwal tidak diubah.
 */
import { HEAT_LABEL, heatPace, heatPct, type HeatPersonal } from '../heat/heat'
import { heatForEffect } from '../heat/auto'
import { formatPace } from '../journal'
import type { Activity, PlanWorkout, StrengthSession } from '../storage/types'
import { dayActual, distOver, PACE_TOL } from './actual'
import { formatDuration } from './defaults'
import { effectiveAll, isRestLike } from './effective'
import { addDays } from './generate'
import { nextUp } from './next'
import { hrVsBand, paceVsBand, pickPlanned, workoutTarget } from './targetVs'
import { firstWeek, matchWorkouts } from './track'
import { rpeTarget, VERDICT_RULES } from './verdict'

export type SummaryTone = 'ok' | 'warn' | 'info'
export interface SummaryRow {
  key: 'km' | 'time' | 'pace' | 'hr' | 'rpe'
  label: string
  value: string
  note: string
  tone: SummaryTone
}
export interface RunSummary {
  planned: boolean
  /** judul sesi rencana, mis. "Easy run" */
  title: string | null
  headline: string
  rows: SummaryRow[]
  next: { day: string; label: string; text: string } | null
}
export interface RunSummaryInput {
  activity: Activity
  activities: readonly Activity[]
  /** semua sesi program aktif (kosong = tanpa program) */
  workouts: readonly PlanWorkout[]
  strength: readonly StrengthSession[]
  /** batas bawah Z2..Z5; `reliable` = bukan perkiraan kasar */
  zones: { bounds: readonly number[]; reliable: boolean } | null
  rpe: number | null
  /** "Ada nyeri" tercatat di Cek lari */
  pain: boolean
  heatPersonal: HeatPersonal | null
  today: string
}

const num = (v: number, d = 1) => v.toLocaleString('id-ID', { maximumFractionDigits: d })
const RUN = new Set<Activity['sport']>(['run', 'trail-run', 'virtual-run'])
/** kurang dari 90% rencana = disebut kurang (pasangan batas lewat 110%) */
export const SHORT_PCT = 0.9

/** null = tidak ada yang perlu diringkas (lomba, bukan lari, atau lari lama di luar program). */
export function runSummary(x: RunSummaryInput): RunSummary | null {
  const { activity: a, today } = x
  if (!RUN.has(a.sport) || a.runType?.type === 'race') return null
  const matches = matchWorkouts(x.workouts, x.activities, x.strength)
  const eff = effectiveAll(x.workouts).filter((w) => w.kind !== 'strength' && !isRestLike(w))
  const cross = eff.find((w) => matches.get(w.id)?.activityId === a.id)
  const w = cross ?? pickPlanned(eff.filter((v) => v.date === a.date), a.distanceKm)
  if (w?.kind === 'race') return null
  const recent = a.date >= addDays(today, -1) && a.date <= today && !x.activities.some((o) => RUN.has(o.sport) && o.date > a.date)
  if (!w && !recent) return null

  // beberapa lari di hari sesi = satu sesi (sama dengan kartu Latihan hari ini)
  const act = dayActual(w && !cross ? x.activities : [a], a.date)
  if (!act) return null
  const many = act.runs.length > 1
  const rows: SummaryRow[] = []
  const good: string[] = []
  const bad: string[] = []
  const flag = { short: false, over: false, fast: false, hr: false, rpe: false }
  const row = (key: SummaryRow['key'], label: string, value: string, note: string, tone: SummaryTone) => rows.push({ key, label, value, note, tone })

  // jarak (atau durasi bila sesinya memakai menit)
  let pas = false
  const byTime = !!w && w.distanceKm === null && !!w.durationMin
  const plan = byTime ? w.durationMin! : (w?.distanceKm ?? null)
  const real = byTime ? (act.sec !== null ? act.sec / 60 : null) : act.km
  const unit = byTime ? 'menit' : 'km'
  const d = byTime ? 0 : 1
  if (real === null) row(byTime ? 'time' : 'km', byTime ? 'Waktu' : 'Jarak', '—', 'tidak tercatat', 'info')
  else if (plan === null) row('km', 'Jarak', `${num(real)} km`, many ? `gabungan ${act.runs.length} lari` : '', 'info')
  else {
    const over = distOver(real, plan)
    const less = Math.round((plan - real) * 10) / 10
    flag.short = real < plan * SHORT_PCT
    flag.over = !!over?.much
    pas = !flag.short && !flag.over
    const note = over && num(over.km, d) !== '0' ? `+${num(over.km, d)} ${unit}` : less > 0 && num(less, d) !== '0' ? `−${num(less, d)} ${unit}` : '✓ pas'
    row(byTime ? 'time' : 'km', byTime ? 'Waktu' : 'Jarak', `${num(real, d)} dari ${num(plan, d)} ${unit}`, note, !pas ? 'warn' : note.startsWith('✓') ? 'ok' : 'info')
    if (flag.over) bad.push(`lewat ${num(over!.km, d)} ${unit} dari rencana`)
    else if (flag.short) bad.push(`berhenti di ${num(real, d)} dari ${num(plan, d)} ${unit}`)
    else good.push(note === '✓ pas' ? `pas ${num(plan, d)} ${unit}` : `${num(real, d)} dari ${num(plan, d)} ${unit}`)
  }

  const t = w ? workoutTarget(w, x.zones?.bounds ?? null) : null
  // sesi tempo/interval/uji: rata-rata memuat pemanasan & jeda, jadi tidak dinilai dari sini
  const mixed = w?.kind === 'quality'
  const heat = many ? undefined : heatForEffect(a)
  const level = typeof heat === 'number' && heat > 0 ? heat : null

  if (act.paceSec !== null) {
    const pace = Math.round(act.paceSec)
    const v = `${formatPace(pace)} /km`
    if (!t?.pace || mixed) row('pace', 'Pace', v, mixed ? 'termasuk pemanasan' : '', 'info')
    else {
      const vs = paceVsBand(pace, t.pace)
      const diff = vs === 'fast' ? t.pace[0] - pace : pace - t.pace[1]
      const hot = vs === 'slow' && level !== null && pace <= heatPace(t.pace, heatPct(level, x.heatPersonal).pct)[1] + PACE_TOL
      if (vs === 'in') {
        row('pace', 'Pace', v, '✓ masuk target', 'ok')
        good.push('pace masuk target')
      } else if (hot) {
        row('pace', 'Pace', v, `wajar di ${HEAT_LABEL[level]}`, 'ok')
        good.push(`pace ${diff} dtk /km lebih lambat tapi wajar di ${HEAT_LABEL[level]}`)
      } else {
        flag.fast = vs === 'fast'
        row('pace', 'Pace', v, `${diff} dtk lebih ${flag.fast ? 'cepat' : 'lambat'}`, 'warn')
        bad.push(`${diff} dtk /km lebih ${flag.fast ? 'cepat' : 'lambat'} dari target`)
      }
    }
  }

  const hr = act.avgHr
  // nomor zona hanya disebut bila batasnya andal
  const zone = hr !== null && x.zones?.reliable ? x.zones.bounds.filter((b) => hr >= b).length + 1 : null
  if (hr === null) row('hr', 'HR', '—', 'tidak terekam', 'info')
  else {
    const v = `${Math.round(hr)} bpm${zone ? ` · Z${zone}` : ''}`
    const vs = t?.hr && !mixed ? hrVsBand(hr, t.hr) : null
    if (!vs) row('hr', 'HR', v, mixed ? 'termasuk pemanasan' : '', 'info')
    else if (t!.hrFrom === 'zona' && !x.zones!.reliable) row('hr', 'HR', v, 'zona masih perkiraan', 'info')
    else if (vs === 'high') {
      flag.hr = true
      row('hr', 'HR', v, `di atas ${w!.kind === 'long' ? 'target' : 'easy'}`, 'warn')
      bad.push(`${zone && zone > 2 ? `HR naik ke Z${zone}` : 'HR di atas target'} ${level !== null && level >= 2 ? `(panas ${HEAT_LABEL[level]} ikut menaikkan)` : `padahal ini ${w!.title.toLowerCase()}`}`)
    } else {
      row('hr', 'HR', v, vs === 'in' ? '✓ masuk target' : 'di bawah target', vs === 'in' ? 'ok' : 'info')
      if (vs === 'in') good.push(zone === 2 ? 'HR tetap di Z2' : 'HR masuk target')
    }
  }

  if (x.rpe === null) row('rpe', 'RPE', '—', 'belum diisi', 'info')
  else if (!w) row('rpe', 'RPE', `${x.rpe} dari 10`, '', 'info')
  else {
    const [lo, hi] = rpeTarget(w)
    const over = x.rpe - hi
    flag.rpe = over >= VERDICT_RULES.rpeOver
    row('rpe', 'RPE', `${x.rpe} dari 10`, flag.rpe ? 'lebih berat dari target' : over > 0 ? 'sedikit lebih berat' : hi <= 4 ? '✓ terasa ringan' : x.rpe < lo ? 'lebih ringan' : '✓ sesuai target', flag.rpe ? 'warn' : over > 0 || (hi > 4 && x.rpe < lo) ? 'info' : 'ok')
    if (flag.rpe) bad.push(`terasa berat (RPE ${x.rpe})`)
  }

  return { planned: !!w, title: w?.title ?? null, headline: headline(), rows, next: recent ? next() : null }

  function headline(): string {
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
    if (!w) {
      const inPlan = x.workouts.length > 0 && a.date >= firstWeek(x.workouts)
      const what = [act!.km !== null && `${num(act!.km)} km`, act!.sec !== null && formatDuration(act!.sec)].filter(Boolean).join(' dalam ') || 'tersimpan'
      return inPlan ? `Lari di luar jadwal: ${what}.` : `Lari ${what}.`
    }
    const noHr = hr === null ? ' HR tidak terekam.' : ''
    if (!bad.length) return `${cap(good.length ? good.join(', ') : `${w.title} selesai`)}.${noHr}`
    const main = bad.length > 1 ? `${bad.slice(0, 2).join(', dan ')}` : pas ? `jarak ${good[0]!.startsWith('pas') ? 'pas' : 'sesuai'}, tapi ${bad[0]}` : bad[0]!
    return `${cap(main)}.${noHr}`
  }

  function next(): RunSummary['next'] {
    const runs = x.workouts.filter((v) => v.kind !== 'strength')
    const n = nextUp(runs, matches, today)
    if (!n?.date || !n.day) return null
    const nw = eff.find((v) => v.date === n.date)
    const calm = nw?.kind === 'easy' || nw?.kind === 'long' || nw?.kind === 'strides'
    const text = x.pain
      ? 'Ada nyeri tercatat. Kalau masih terasa, istirahat dulu atau ganti sesi ini.'
      : nw?.kind === 'race'
        ? 'Jaga badan tetap segar sampai hari lomba.'
        : flag.hr || flag.fast || flag.rpe
          ? calm
            ? `Mulai pelan${flag.hr ? ' dan jaga HR di zona target' : ''}${flag.over ? ', jangan tambah jarak lagi' : ''}.`
            : 'Kalau badan masih berat, ganti dulu jadi easy run.'
          : flag.over
            ? 'Ikuti jaraknya, jangan ditambah lagi.'
            : flag.short
              ? 'Kekurangan jaraknya tidak perlu diganti.'
              : 'Lanjut sesuai jadwal.'
    return { day: n.day, label: n.items[0]!, text }
  }
}
