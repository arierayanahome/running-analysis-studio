/**
 * 12A — ubah jadwal per sesi, pindah/tukar hari, mode minggu sibuk/sakit/liburan, sesi terlewat.
 *
 * Prinsip: rencana awal tidak hilang (`edit.original`) sehingga selalu bisa dikembalikan.
 * Coach hanya menawarkan (pindah sesi berat ke hari lain yang cocok) — tidak memaksa.
 * Sesi berat = quality (tempo/interval/pace lomba), long run, dan lomba PB.
 */
import { weekStart } from '../training/fitness'
import type { EditReason, PlanGoal, PlanWorkout, TrainingPlan, WorkoutSnapshot } from '../storage/types'
import { addDays, dayOfWeek, distClass, EFFORT, pacesFrom, planRaces, qualitySession, racePace, round05, shortenKm, upcomingRaces, type DistClass, type Paces } from './generate'
import { DAY_LONG } from './defaults'
import { templateForPlace } from '../strength/templates'

export type EditKind = 'easy' | 'long' | 'tempo' | 'interval' | 'strides' | 'rest' | 'strength'
export const EDIT_LABEL: Record<EditKind, string> = {
  easy: 'Easy',
  long: 'Long run',
  tempo: 'Tempo',
  interval: 'Interval',
  strides: 'Strides',
  rest: 'Istirahat',
  strength: 'Strength',
}
export const EDIT_KINDS = Object.keys(EDIT_LABEL) as EditKind[]
const MIN_KM = 3

export const isRest = (w: Pick<PlanWorkout, 'edit'>) => !!w.edit?.rest
/** Sesi berat: tempo/interval/pace lomba, long run, lomba PB. */
export const isHard = (w: Pick<PlanWorkout, 'kind' | 'key' | 'edit'>) => !isRest(w) && (w.kind === 'quality' || w.kind === 'long' || (w.kind === 'race' && w.key))
const isRun = (w: Pick<PlanWorkout, 'kind' | 'edit'>) => w.kind !== 'strength' && !isRest(w)

export function editKindOf(w: Pick<PlanWorkout, 'kind' | 'title' | 'edit'>): EditKind {
  if (isRest(w)) return 'rest'
  if (w.kind === 'quality') return /interval/i.test(w.title) ? 'interval' : 'tempo'
  if (w.kind === 'race') return 'long'
  return w.kind
}

export function snapshot(w: PlanWorkout): WorkoutSnapshot {
  const { date, kind, title, distanceKm, durationMin, paceSec, effort, description, key, strengthTemplateId, hrBpm, strengthPlace } = w
  return { date, kind, title, distanceKm, durationMin, paceSec, effort, description, key, strengthTemplateId, hrBpm, strengthPlace }
}

export interface EditCtx {
  paces: Paces | null
  cls: DistClass
  /** pace lomba (detik/km) untuk sesi pace lomba */
  rp: number | null
  goal: PlanGoal | null
  templates: string[]
}

/** Konteks pace & kelas jarak dari program (lomba berikutnya / tujuan). */
export function editContext(plan: Pick<TrainingPlan, 'start' | 'races' | 'goal' | 'settings'>, today: string): EditCtx {
  const next = upcomingRaces(planRaces({ races: plan.races, goal: plan.goal }), today).find((r) => r.goal !== 'fun') ?? null
  return {
    paces: pacesFrom(plan.start.ref),
    cls: next ? distClass(next.distanceKm) : '10K',
    rp: next ? racePace(next, plan.start.ref) : null,
    goal: plan.goal ?? null,
    templates: plan.settings.strengthTemplates.length ? plan.settings.strengthTemplates : ['hip-leg'],
  }
}

const strip = (w: PlanWorkout): PlanWorkout => {
  const { hrBpm: _h, edit: _e, ...rest } = w
  void _h
  void _e
  return rest
}

function withEdit(w: PlanWorkout, next: PlanWorkout, reason: EditReason, rest: boolean, now: number): PlanWorkout {
  return { ...next, edit: { original: w.edit?.original ?? snapshot(w), reason, rest, at: now } }
}

/** Isian sesi baru dari jenis + jarak/durasi (pace & deskripsi otomatis). */
export function buildEdit(w: PlanWorkout, kind: EditKind, km: number | null, durationMin: number | null, ctx: EditCtx, now: number, reason: EditReason = 'manual'): PlanWorkout {
  const base = strip(w)
  const hr = ctx.goal?.intensity === 'hr' ? ctx.goal.hr : null
  const p = ctx.paces
  const dist = km !== null ? round05(Math.max(1, km)) : null
  const common = { ...base, durationMin: dist === null ? durationMin : null, strengthTemplateId: null as string | null }
  const withHr = (x: PlanWorkout, band: [number, number] | null | undefined): PlanWorkout => (band ? { ...x, hrBpm: band, effort: `HR ${band[0]}–${band[1]} bpm · ${x.effort}` } : x)
  let next: PlanWorkout
  switch (kind) {
    case 'rest':
      next = { ...common, kind: base.kind === 'strength' ? 'strength' : 'easy', title: 'Istirahat', distanceKm: null, durationMin: null, paceSec: null, key: false, effort: 'Istirahat — boleh jalan santai atau peregangan ringan', description: 'Hari istirahat. Pemulihan adalah bagian dari latihan.', strengthTemplateId: base.kind === 'strength' ? base.strengthTemplateId : null }
      return withEdit(w, next, reason, true, now)
    case 'strength': {
      const tpl = w.kind === 'strength' && w.strengthTemplateId ? w.strengthTemplateId : ctx.templates[0]!
      const place = w.strengthPlace ?? (ctx.goal ? (ctx.goal.equipment.gym ? 'gym' : 'home') : undefined)
      next = { ...common, kind: 'strength', title: 'Strength', distanceKm: null, durationMin: null, paceSec: null, key: false, effort: EFFORT.strength, description: 'Latihan kekuatan sesuai template. Hentikan bila ada nyeri tajam.', strengthTemplateId: place && ctx.goal ? templateForPlace(tpl, place, ctx.goal.equipment) : tpl, ...(place ? { strengthPlace: place } : {}) }
      return withEdit(w, next, reason, false, now)
    }
    case 'tempo':
    case 'interval': {
      const k = dist ?? 6
      const q = qualitySession(kind, k, ctx.cls, ctx.rp, p)
      next = withHr({ ...common, kind: 'quality', title: q.title, distanceKm: k, durationMin: null, paceSec: q.pace, key: true, effort: q.effort, description: q.description }, kind === 'interval' ? hr?.interval : hr?.tempo)
      return withEdit(w, next, reason, false, now)
    }
    case 'long':
      next = withHr({ ...common, kind: 'long', title: 'Long run', distanceKm: dist, paceSec: p ? [p.easy[0] + 5, p.easy[1] + 5] : null, key: true, effort: EFFORT.long, description: 'Lari jauh santai. Bawa minum bila > 75 menit.' }, hr?.easy)
      return withEdit(w, next, reason, false, now)
    case 'strides':
      next = withHr({ ...common, kind: 'strides', title: 'Easy + strides', distanceKm: dist, paceSec: p?.easy ?? null, key: false, effort: EFFORT.strides, description: 'Lari santai, lalu 6 × 20 detik akselerasi ringan (jalan/jogging 1 menit di antaranya).' }, hr?.easy)
      return withEdit(w, next, reason, false, now)
    default:
      next = withHr({ ...common, kind: 'easy', title: 'Easy run', distanceKm: dist, paceSec: p?.easy ?? null, key: false, effort: EFFORT.easy, description: 'Lari santai. Kalau badan terasa berat, boleh dipersingkat.' }, hr?.easy)
      return withEdit(w, next, reason, false, now)
  }
}

/** Pindah ke tanggal lain (tetap di minggu yang sama). Kembali persis ke rencana awal = tanda edit hilang. */
export function moveTo(w: PlanWorkout, date: string, now: number, reason: EditReason = 'manual'): PlanWorkout {
  const mode = modeOf(w)
  const e = withEdit(w, { ...w, date }, reason, isRest(w), now)
  // 0.11.37: sesi yang dipendekkan mode minggu lalu digeser tetap ingat modenya, supaya Batalkan mengembalikan isinya
  const moved: PlanWorkout = mode ? { ...e, edit: { ...e.edit!, mode, ...(w.edit!.prev ? { prev: w.edit!.prev } : {}) } } : e
  return JSON.stringify(snapshot(moved)) === JSON.stringify(moved.edit!.original) ? restoreOriginal(moved) : moved
}

/**
 * Hari di minggunya yang bisa dipilih untuk memindah `w`: mulai hari ini, bukan hari lomba.
 * Hari yang sudah berisi lari = tukar, jadi hanya bila `w` belum lewat (kalau tidak, lari itu terlempar ke masa lalu).
 */
export function moveDays(w: PlanWorkout, week: readonly PlanWorkout[], today: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(w.week, i)).filter((d) => {
    if (d < today || d === w.date) return false
    const runs = w.kind === 'strength' ? [] : week.filter((x) => x.id !== w.id && x.date === d && isRun(x))
    return !runs.length || (w.date >= today && runs.every((x) => x.kind !== 'race' && x.status !== 'done'))
  })
}

/** Lari lain di `date` yang akan bertukar hari bila `w` dipindah ke sana. */
export const swapPartner = (w: PlanWorkout, date: string, week: readonly PlanWorkout[]) => (w.kind === 'strength' ? undefined : week.find((x) => x.id !== w.id && x.date === date && isRun(x)))

/** Pindahkan sesi (dan tukar bila hari itu sudah berisi lari). Sesi yang dilewati jadi rencana lagi. Hasil: [sesi, ...yang ikut berubah]. */
export function moveSession(w: PlanWorkout, date: string, week: readonly PlanWorkout[], now: number): [PlanWorkout, ...PlanWorkout[]] {
  const { skip: _skip, ...rest } = w
  void _skip
  const me = moveTo(w.status === 'skipped' ? { ...rest, status: 'planned' } : w, date, now)
  const other = swapPartner(w, date, week)
  return other ? [me, moveTo(other, w.date, now)] : [me]
}

/** Tawarkan "Pindah hari"? Lomba & istirahat tidak; sesi yang dilewati boleh. */
export const canMove = (w: PlanWorkout, week: readonly PlanWorkout[], today: string) => w.kind !== 'race' && !isRest(w) && w.status !== 'done' && moveDays(w, week, today).length > 0

/**
 * 0.11.35: baris yang digambar di Jadwal. Sesi yang dijadikan istirahat disembunyikan bila hari itu diisi sesi pindahan —
 * kalau tidak, hari yang sama tertulis "Istirahat" sekaligus berisi latihan. Datanya tetap ada: sesi pergi, baris kembali.
 */
export const visibleRows = (week: readonly PlanWorkout[]): PlanWorkout[] =>
  week.filter((w) => !isRest(w) || w.status !== 'planned' || !week.some((x) => x.date === w.date && !isRest(x) && !!x.edit && x.edit.original.date !== x.date))

/** 0.11.35: hari minggu itu yang tidak punya sesi (sejak program mulai) — selalu digambar, supaya satu minggu tetap utuh. */
export const daysWithout = (monday: string, week: readonly PlanWorkout[], start: string): string[] =>
  Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => d >= start && !week.some((w) => w.date === d))

/**
 * 0.11.36: calon sesi di hari kosong = istirahat yang bisa diubah (rencana awal: istirahat, 0 km).
 * Dengan begitu peringatan volume, tanda "Diubah", dan penyesuaian otomatis berlaku seperti sesi yang diubah manual.
 */
export function blankSession(id: string, date: string, week: readonly PlanWorkout[]): PlanWorkout {
  const ref = week.find((w) => w.kind !== 'strength') ?? week[0]!
  const base: PlanWorkout = { id, planId: ref.planId, date, week: ref.week, phase: ref.phase, kind: 'easy', title: 'Istirahat', distanceKm: null, durationMin: null, paceSec: null, effort: 'Istirahat', description: '', key: false, strengthTemplateId: null, status: 'planned', added: true }
  return withEdit(base, base, 'manual', true, 0)
}

/** Jarak awal untuk easy tambahan: easy terpendek minggu itu, atau 3 km. */
export function easyKmOf(week: readonly PlanWorkout[]): number {
  const kms = week.flatMap((w) => ((w.kind === 'easy' || w.kind === 'strides') && !isRest(w) && w.distanceKm ? [w.distanceKm] : []))
  return kms.length ? Math.min(...kms) : MIN_KM
}

/** Kembalikan ke rencana awal. */
export function restoreOriginal(w: PlanWorkout): PlanWorkout {
  if (!w.edit) return w
  const { edit, hrBpm: _h, strengthPlace: _s, ...rest } = w
  void _h
  void _s
  const o = edit.original
  const out: PlanWorkout = { ...rest, ...o }
  if (o.hrBpm === undefined) delete out.hrBpm
  if (o.strengthPlace === undefined) delete out.strengthPlace
  return out
}

const km = (ws: readonly PlanWorkout[]) => Math.round(ws.reduce((s, w) => s + (isRun(w) ? (w.distanceKm ?? 0) : 0), 0) * 10) / 10
const origKm = (ws: readonly PlanWorkout[]) => Math.round(ws.reduce((s, w) => s + (w.edit ? (w.edit.original.kind !== 'strength' ? (w.edit.original.distanceKm ?? 0) : 0) : isRun(w) ? (w.distanceKm ?? 0) : 0), 0) * 10) / 10
const dayName = (iso: string) => DAY_LONG[dayOfWeek(iso)]!
const label = (w: PlanWorkout) => (w.kind === 'race' ? 'Lomba' : w.title)

export interface WeekWarning {
  id: 'volume' | 'hard'
  text: string
}

/** Peringatan satu minggu: volume > +10% dari rencana awal, atau dua sesi berat berurutan. */
export function weekWarnings(week: readonly PlanWorkout[]): WeekWarning[] {
  const out: WeekWarning[] = []
  const now = km(week)
  const orig = origKm(week)
  if (orig > 0 && now > orig * 1.1 + 0.05) out.push({ id: 'volume', text: `Volume minggu ini ${now.toLocaleString('id-ID')} km, +${Math.round((now / orig - 1) * 100)}% dari rencana (${orig.toLocaleString('id-ID')} km). Kenaikan > 10% menambah risiko cedera.` })
  const hard = week.filter(isHard).sort((a, b) => a.date.localeCompare(b.date))
  for (let i = 1; i < hard.length; i++) {
    const a = hard[i - 1]!
    const b = hard[i]!
    if (addDays(a.date, 1) === b.date || a.date === b.date) {
      out.push({ id: 'hard', text: `${label(a)} (${dayName(a.date)}) dan ${label(b)} (${dayName(b.date)}) berurutan — beri minimal 1 hari santai di antaranya.` })
      break
    }
  }
  return out
}

/**
 * Hari yang cocok untuk sesi berat `w` di minggunya: ≥ hari ini (atau `from`), tanpa lari lain, tidak bersebelahan sesi berat lain.
 * null = tidak ada (jangan dipaksakan).
 */
export function suggestMoveDay(w: PlanWorkout, week: readonly PlanWorkout[], today: string, from: string = today): string | null {
  const ws = weekStart(w.date)
  const others = week.filter((x) => x.id !== w.id)
  const hardOthers = others.filter(isHard)
  for (let d = 0; d < 7; d++) {
    const date = addDays(ws, d)
    if (date < from || date < today || date === w.date) continue
    if (others.some((x) => x.date === date && isRun(x))) continue
    if (isHard(w) && hardOthers.some((h) => h.date === addDays(date, 1) || h.date === addDays(date, -1))) continue
    // sesi berat tidak tepat sehari sebelum lomba
    if (others.some((x) => x.kind === 'race' && x.date === addDays(date, 1))) continue
    return date
  }
  return null
}

/** Status sesi lari/strength yang lewat & belum tercatat: tawarkan "Pindah ke <hari>" / "Lewati". */
export function missedMoveDay(w: PlanWorkout, week: readonly PlanWorkout[], today: string): string | null {
  if (w.kind === 'race' || w.date >= today || isRest(w)) return null
  return suggestMoveDay(w, week, today, today)
}

export type WeekMode = 'busy' | 'sick' | 'holiday'
export const WEEK_MODE: Record<WeekMode, { label: string; text: string }> = {
  busy: { label: 'Minggu sibuk', text: 'Easy dipendekkan 40%, sesi berat tinggal 1 (sisanya jadi easy pendek), long run −30%, strength maks 1.' },
  sick: { label: 'Sakit', text: 'Semua sesi sisa minggu ini jadi istirahat. Kembali bertahap: easy pendek setelah 24 jam tanpa demam.' },
  holiday: { label: 'Liburan', text: 'Sesi berat jadi easy (opsional), long run −20%, strength jadi core ringan tanpa alat.' },
}

/** Terapkan mode ke sesi minggu ini mulai hari ini yang masih rencana. Mengembalikan sesi yang berubah. */
export function applyWeekMode(mode: WeekMode, week: readonly PlanWorkout[], today: string, ctx: EditCtx, now: number, doneIds: ReadonlySet<string> = new Set()): PlanWorkout[] {
  // sesi yang sudah diubah/dipindah sebelumnya: simpan keadaannya agar Batalkan kembali ke situ, bukan ke rencana awal
  const byId = new Map(week.map((w) => [w.id, w]))
  return applyMode(mode, week, today, ctx, now, doneIds).map((x) => {
    const before = byId.get(x.id)
    return before?.edit && x.edit ? { ...x, edit: { ...x.edit, prev: before } } : x
  })
}

function applyMode(mode: WeekMode, week: readonly PlanWorkout[], today: string, ctx: EditCtx, now: number, doneIds: ReadonlySet<string>): PlanWorkout[] {
  const open = week.filter((w) => w.date >= today && w.status === 'planned' && !doneIds.has(w.id) && w.kind !== 'race' && !isRest(w)).sort((a, b) => a.date.localeCompare(b.date))
  const out: PlanWorkout[] = []
  // [km, menit]: sesi berbasis menit dipendekkan menitnya (kelipatan 5, minimal 10), bukan diganti 3 km
  const shorter = (w: PlanWorkout, f: number): [number | null, number | null] =>
    w.distanceKm === null && w.durationMin !== null ? [null, Math.min(w.durationMin, Math.max(10, Math.round((w.durationMin * f) / 5) * 5))] : [shortenKm(w.distanceKm ?? MIN_KM, f), null]
  if (mode === 'sick') return open.map((w) => buildEdit(w, 'rest', null, null, ctx, now, 'sick'))
  if (mode === 'busy') {
    let keptHard = false
    let keptStrength = false
    for (const w of open) {
      if (w.kind === 'strength') {
        if (keptStrength) out.push(buildEdit(w, 'rest', null, null, ctx, now, 'busy'))
        keptStrength = true
      } else if (w.kind === 'quality') {
        if (keptHard) out.push(buildEdit(w, 'easy', ...shorter(w, 0.6), ctx, now, 'busy'))
        keptHard = true
      } else if (w.kind === 'long') out.push(buildEdit(w, 'long', ...shorter(w, 0.7), ctx, now, 'busy'))
      else out.push(buildEdit(w, 'easy', ...shorter(w, 0.6), ctx, now, 'busy'))
    }
    return out
  }
  for (const w of open) {
    if (w.kind === 'quality') out.push(buildEdit(w, 'easy', ...shorter(w, 0.7), ctx, now, 'holiday'))
    else if (w.kind === 'long') out.push(buildEdit(w, 'long', ...shorter(w, 0.8), ctx, now, 'holiday'))
    else if (w.kind === 'strength') out.push({ ...buildEdit(w, 'strength', null, null, ctx, now, 'holiday'), strengthTemplateId: 'core', description: 'Liburan: core & stabilitas ringan tanpa alat, 15 menit.' })
  }
  return out
}

/** Mode minggu yang mengubah sesi ini; tetap dikenali setelah sesinya digeser, hilang bila isinya diubah manual. */
function modeOf(w: PlanWorkout): WeekMode | null {
  const r = w.edit?.reason
  return r === 'busy' || r === 'sick' || r === 'holiday' ? r : (w.edit?.mode ?? null)
}

/** Mode minggu yang aktif (dari alasan edit sesi minggu itu). */
export function activeWeekMode(week: readonly PlanWorkout[]): WeekMode | null {
  for (const w of week) {
    const m = modeOf(w)
    if (m) return m
  }
  return null
}

/** Batalkan mode minggu: kembalikan sesi yang diubah oleh mode itu — ke keadaan sebelum mode (pindahan/ubahan manual tetap). */
export function undoWeekMode(week: readonly PlanWorkout[]): PlanWorkout[] {
  return week.filter(modeOf).map((w) => {
    const e = w.edit!
    const back = e.prev ? withLatestStatus(e.prev, w) : restoreOriginal(w)
    // digeser setelah mode dipakai: isi kembali penuh, harinya tetap yang dipilih pelari
    return e.mode && back.date !== w.date ? moveTo(back, w.date, e.at, e.reason) : back
  })
}

/** 0.11.27: keadaan sebelum mode dipakai lagi, tapi status (selesai/lewati) yang dicatat SETELAH mode tetap. */
function withLatestStatus(prev: PlanWorkout, now: PlanWorkout): PlanWorkout {
  const { skip: _s, ...rest } = prev
  void _s
  return { ...rest, status: now.status, ...(now.skip ? { skip: now.skip } : {}) }
}

export interface CoachNoteSession {
  purpose: string
  steps: [string, string][]
}

/** Catatan coach per sesi: tujuan + pemanasan / inti / pendinginan. */
export function sessionNote(w: PlanWorkout): CoachNoteSession | null {
  if (isRest(w)) return { purpose: 'Memberi waktu otot, tendon & sistem saraf beradaptasi — di sinilah badan jadi lebih kuat.', steps: [['Saran', 'Jalan santai 20–30 menit atau peregangan ringan. Tidur cukup.']] }
  const kmText = w.distanceKm ? `${w.distanceKm.toLocaleString('id-ID')} km` : w.durationMin ? `${w.durationMin} menit` : ''
  switch (w.kind) {
    case 'easy':
      return { purpose: 'Membangun dasar aerobik & kapiler dengan stres rendah. Pelan itu disengaja.', steps: [['Pemanasan', '5 menit jalan cepat / jogging sangat pelan.'], ['Inti', `${kmText} santai — masih bisa ngobrol kalimat penuh.`.trim()], ['Pendinginan', '3–5 menit jalan + peregangan betis & paha.']] }
    case 'strides':
      return { purpose: 'Melatih langkah ringan & cepat (koordinasi) tanpa menambah capek.', steps: [['Pemanasan', '5 menit jogging pelan.'], ['Inti', `${kmText} santai, lalu 6 × 20 detik akselerasi ringan, jalan 1 menit di antaranya.`.trim()], ['Pendinginan', '5 menit jalan.']] }
    case 'long':
      return { purpose: 'Daya tahan: otot, tendon & bahan bakar untuk jarak jauh. Kecepatan bukan tujuan.', steps: [['Pemanasan', '10 menit pertama lebih pelan dari pace easy.'], ['Inti', `${kmText} stabil santai. Minum tiap 20–30 menit bila > 75 menit.`.trim()], ['Pendinginan', '5 menit jalan, makan karbo + protein dalam 1 jam.']] }
    case 'quality': {
      const interval = /interval/i.test(w.title)
      const purpose = interval ? 'Menaikkan VO2max: jantung & otot terbiasa kerja di intensitas tinggi.' : /pace lomba/i.test(w.title) ? 'Membiasakan badan dengan pace target lomba.' : /checkpoint|tes|uji/i.test(w.title) ? 'Mengukur progres — hasilnya dipakai menilai & menyesuaikan program.' : 'Menaikkan ambang laktat: pace cepat bisa dipertahankan lebih lama.'
      const parts = w.description.split(/,\s+/)
      const wu = parts[0] ?? 'Pemanasan 2 km santai'
      const cd = parts.length > 2 ? parts.at(-1)!.replace(/\.$/, '') : 'pendinginan 1,5 km santai'
      const main = parts.length > 2 ? parts.slice(1, -1).join(', ') : w.description
      return { purpose, steps: [['Pemanasan', `${wu}${interval ? ' + 3–4 akselerasi' : ''}.`], ['Inti', main], ['Pendinginan', `${cd[0]!.toUpperCase()}${cd.slice(1)}.`]] }
    }
    case 'race':
      return { purpose: w.key ? 'Hari H: eksekusi rencana, mulai terkendali.' : 'Lomba santai: nikmati, hitung sebagai lari santai.', steps: [['Pemanasan', '10–15 menit jogging + 3 akselerasi.'], ['Inti', 'Km awal sedikit lebih pelan dari target, naikkan bertahap.'], ['Pendinginan', 'Jalan 10 menit, minum & makan.']] }
    case 'strength':
      return { purpose: 'Otot & tendon lebih kuat = langkah lebih efisien & risiko cedera lebih kecil.', steps: [['Pemanasan', '5 menit jalan/skipping ringan + mobilitas pinggul.'], ['Inti', 'Sesuai template; sisakan 2–3 repetisi tiap set.'], ['Pendinginan', 'Peregangan ringan 5 menit.']] }
  }
}
