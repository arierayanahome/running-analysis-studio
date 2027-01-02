/**
 * 0.11.51: usulan ubah jadwal dari Tanya AI. AI hanya mengusulkan; jadwal baru berubah saat pengguna mengetuk Terapkan.
 * Perubahan dibuat dengan fungsi yang sama seperti ubah manual (buildEdit/moveSession), jadi pace, tukar hari,
 * peringatan, dan "Kembalikan ke rencana awal" berlaku sama. AI hanya memilih sesi, jenis, jarak, dan hari.
 */
import { addDays, mondayOf } from '../../lib/dates'
import { DAY_SHORT, formatPaceRange } from '../plan/defaults'
import { buildEdit, EDIT_KINDS, editContext, editKindOf, isRest, moveDays, moveSession, swapPartner, weekWarnings, type EditKind } from '../plan/edit'
import { effectiveWorkout, isRestLike } from '../plan/effective'
import { dayOfWeek } from '../plan/generate'
import type { StudioDB } from '../storage/db'
import type { PlanWorkout, TrainingPlan } from '../storage/types'

export interface ScheduleState {
  today: string
  plan: TrainingPlan
  workouts: readonly PlanWorkout[]
  /** sesi yang sudah selesai (ditandai atau cocok dengan lari/strength) */
  doneIds: ReadonlySet<string>
}

export interface ProposalRow {
  before: PlanWorkout
  after: PlanWorkout
  from: string
  to: string
  /** pace/HR sesi baru; null bila hanya pindah hari atau istirahat */
  sub: string | null
}
export interface Proposal {
  planId: string
  rows: ProposalRow[]
  weeks: { monday: string; fromKm: number; toKm: number }[]
  warnings: string[]
  /** sidik jari isi minggu-minggu terkait; beda = jadwal sudah berubah sejak diusulkan/diterapkan */
  sig: string
  status: 'open' | 'applied' | 'cancelled'
}

export class ProposalError extends Error {}

const RUN_KINDS: readonly EditKind[] = ['easy', 'long', 'tempo', 'interval', 'strides']
export const PROPOSAL_MAX = 7
const KM_MAX = 50

/** Tanggal terakhir yang boleh diusulkan: akhir minggu depan. */
export const proposalEnd = (today: string): string => addDays(mondayOf(today), 13)
export const canPropose = (w: PlanWorkout, s: Pick<ScheduleState, 'today' | 'doneIds'>): boolean => w.kind !== 'race' && w.status === 'planned' && !s.doneIds.has(w.id) && w.date >= s.today && w.date <= proposalEnd(s.today)

export const SCHEDULE_TOOL = {
  name: 'usulkan_jadwal',
  description:
    'Tampilkan kartu usulan perubahan jadwal dengan tombol Terapkan dan Batal. Alat ini TIDAK mengubah jadwal; pengguna yang memutuskan. Pakai saat pengguna minta mengubah jadwal, atau minta saran untuk sesi tertentu yang memang sebaiknya diubah. Satu panggilan berisi semua perubahan; panggilan berikutnya menggantikan usulan sebelumnya. Pace, total km, dan peringatan dihitung aplikasi.',
  input_schema: {
    type: 'object' as const,
    properties: {
      perubahan: {
        type: 'array',
        description: `1–${PROPOSAL_MAX} perubahan, satu per sesi`,
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'id sesi dari "rencana" yang bisa_diubah = true' },
            jenis: { type: 'string', enum: [...EDIT_KINDS], description: 'jenis baru; rest = istirahat. Kosongkan bila tetap' },
            km: { type: 'number', description: 'jarak baru untuk sesi lari. Kosongkan bila tetap' },
            pindah_ke: { type: 'string', description: 'yyyy-mm-dd di minggu Senin–Minggu yang sama. Bila hari itu sudah berisi lari, keduanya bertukar hari' },
          },
          required: ['id'],
          additionalProperties: false,
        },
      },
    },
    required: ['perubahan'],
    additionalProperties: false,
  },
}

const kmText = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const shortDate = (iso: string) => `${Number(iso.slice(8))} ${MONTH[Number(iso.slice(5, 7)) - 1]}`
export const shortDay = (iso: string) => DAY_SHORT[dayOfWeek(iso)]!

/** JSON dengan urutan kunci tetap; undefined dibuang (sama dengan hasil simpan-baca localStorage). */
const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${k}:${stable(x)}`).join(',')}}`
      : JSON.stringify(v ?? null)

export function weeksSig(workouts: readonly PlanWorkout[], planId: string, mondays: readonly string[]): string {
  const s = workouts.filter((w) => w.planId === planId && mondays.includes(w.week)).map(stable).sort().join('|')
  let a = 0x811c9dc5
  let b = 5381
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = (Math.imul(b, 33) + c) >>> 0
  }
  return `${s.length}-${a.toString(36)}-${b.toString(36)}`
}

const content = (w: PlanWorkout) => stable([w.kind, w.title, w.distanceKm, w.durationMin, isRestLike(w)])
function describe(w: PlanWorkout, week: readonly PlanWorkout[]): string {
  if (isRestLike(w)) return 'Istirahat'
  const e = effectiveWorkout(w, week)
  return `${e.title}${e.distanceKm ? ` ${kmText(e.distanceKm)} km` : e.durationMin ? ` ${e.durationMin} menit` : ''}`
}
const weekKm = (week: readonly PlanWorkout[]) => Math.round(week.reduce((s, w) => s + (w.kind === 'strength' || isRestLike(w) ? 0 : (effectiveWorkout(w, week).distanceKm ?? 0)), 0) * 10) / 10
/** Minggu seperti yang dijalani (setelah saran yang dipakai), supaya peringatan tidak memakai rencana yang sudah diganti. */
const asRun = (week: readonly PlanWorkout[]) => week.map((w) => (isRestLike(w) ? { ...w, kind: w.kind === 'strength' ? w.kind : ('easy' as const), distanceKm: null, key: false } : effectiveWorkout(w, week)))

interface Change {
  id: string
  jenis?: EditKind
  km?: number
  pindah_ke?: string
}
function parse(raw: unknown): Change[] {
  const list = raw && typeof raw === 'object' ? (raw as { perubahan?: unknown }).perubahan : null
  if (!Array.isArray(list) || !list.length || list.length > PROPOSAL_MAX) throw new ProposalError(`perubahan harus berisi 1–${PROPOSAL_MAX} sesi.`)
  const seen = new Set<string>()
  return list.map((x: unknown) => {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    if (typeof o.id !== 'string' || !o.id) throw new ProposalError('id sesi wajib diisi.')
    if (seen.has(o.id)) throw new ProposalError('Satu sesi hanya boleh muncul sekali; gabungkan perubahannya.')
    seen.add(o.id)
    const c: Change = { id: o.id }
    if (o.jenis !== undefined && o.jenis !== null) {
      if (!(EDIT_KINDS as readonly unknown[]).includes(o.jenis)) throw new ProposalError(`jenis harus salah satu dari: ${EDIT_KINDS.join(', ')}.`)
      c.jenis = o.jenis as EditKind
    }
    if (o.km !== undefined && o.km !== null) {
      if (typeof o.km !== 'number' || !Number.isFinite(o.km) || o.km < 1 || o.km > KM_MAX) throw new ProposalError(`km harus angka 1–${KM_MAX}.`)
      c.km = o.km
    }
    if (o.pindah_ke !== undefined && o.pindah_ke !== null) {
      if (typeof o.pindah_ke !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.pindah_ke)) throw new ProposalError('pindah_ke harus yyyy-mm-dd.')
      c.pindah_ke = o.pindah_ke
    }
    return c
  })
}

/** Ubah input AI menjadi usulan yang sudah diperiksa. Salah → ProposalError (pesannya dikirim balik ke AI). */
export function buildProposal(raw: unknown, s: ScheduleState): Proposal {
  const changes = parse(raw)
  const ctx = editContext(s.plan, s.today)
  const orig = new Map(s.workouts.map((w) => [w.id, w]))
  const cur = new Map(orig)
  const weekOf = (monday: string) => [...cur.values()].filter((w) => w.week === monday)
  for (const c of changes) {
    const w = orig.get(c.id)
    if (!w) throw new ProposalError(`Sesi ${c.id} tidak ada di jadwal.`)
    if (!canPropose(w, s)) throw new ProposalError(`Sesi ${w.title} (${w.date}) tidak bisa diubah: lomba, sudah selesai/dilewati, sudah lewat, atau setelah ${proposalEnd(s.today)}.`)
  }
  // isi dulu, baru hari: sesi yang jadi istirahat tidak ikut bertukar
  for (const c of changes) {
    const w = cur.get(c.id)!
    if (c.jenis === undefined && c.km === undefined) continue
    const eff = effectiveWorkout(w, weekOf(w.week))
    const kind = c.jenis ?? (isRestLike(w) ? 'rest' : editKindOf(eff))
    const run = RUN_KINDS.includes(kind)
    if (!run && c.km !== undefined) throw new ProposalError('km hanya untuk sesi lari.')
    const km = run ? (c.km ?? eff.distanceKm) : null
    const min = run && km === null ? eff.durationMin : null
    if (run && km === null && min === null) throw new ProposalError(`Isi km untuk sesi ${w.date}.`)
    const next = buildEdit(w, kind, km, min, ctx, 0)
    // saran check-in lama tidak boleh menimpa isi baru
    delete next.adjustment
    if (content(next) !== content(w) || w.adjustment?.decision === 'applied') cur.set(w.id, next)
  }
  for (const c of changes) {
    const w = cur.get(c.id)!
    if (!c.pindah_ke || c.pindah_ke === w.date) continue
    const week = weekOf(w.week)
    if (isRest(w)) throw new ProposalError('Sesi istirahat tidak perlu dipindah.')
    const partner = swapPartner(w, c.pindah_ke, week)
    if (!moveDays(w, week, s.today).includes(c.pindah_ke) || (partner && !canPropose(partner, s)))
      throw new ProposalError(`${w.title} (${w.date}) tidak bisa pindah ke ${c.pindah_ke}: harus di minggu yang sama, mulai hari ini, dan bukan hari yang berisi lomba atau sesi selesai.`)
    for (const x of moveSession(w, c.pindah_ke, week, 0)) cur.set(x.id, x)
  }

  const rows = [...cur.values()].flatMap((after): ProposalRow[] => {
    const before = orig.get(after.id)!
    if (after === before) return []
    const moved = after.date !== before.date
    const changed = content(after) !== content(before) || describe(after, weekOf(after.week)) !== describe(before, s.workouts.filter((w) => w.week === before.week))
    if (!moved && !changed) return []
    const label = describe(after, weekOf(after.week))
    const where = `${shortDay(after.date)}, ${shortDate(after.date)}`
    return [
      {
        before,
        after,
        from: describe(before, s.workouts.filter((w) => w.week === before.week)),
        to: !moved ? label : changed ? `${label}, pindah ke ${where}` : `Pindah ke ${where}`,
        sub: !changed || isRestLike(after) || after.kind === 'strength' ? null : after.hrBpm ? `HR ${after.hrBpm[0]}–${after.hrBpm[1]} bpm` : after.paceSec ? `Pace ${formatPaceRange(after.paceSec)}` : null,
      },
    ]
  })
  if (!rows.length) throw new ProposalError('Tidak ada yang berubah; sesi itu sudah seperti yang diusulkan.')
  rows.sort((a, b) => a.before.date.localeCompare(b.before.date))
  const mondays = [...new Set(rows.map((r) => r.before.week))].sort()
  return {
    planId: s.plan.id,
    rows,
    weeks: mondays.map((monday) => ({ monday, fromKm: weekKm(s.workouts.filter((w) => w.week === monday)), toKm: weekKm(weekOf(monday)) })),
    warnings: mondays.flatMap((m) => weekWarnings(asRun(weekOf(m))).map((x) => x.text)),
    sig: weeksSig(s.workouts, s.plan.id, mondays),
    status: 'open',
  }
}

const mondaysOf = (p: Proposal) => p.weeks.map((w) => w.monday)
const SAFE = (p: Proposal, s: ScheduleState | null): boolean =>
  !!s &&
  s.plan.id === p.planId &&
  weeksSig(s.workouts, p.planId, mondaysOf(p)) === p.sig &&
  p.rows.every((r) => r.before.date >= s.today && r.after.date >= s.today && !s.doneIds.has(r.before.id))

/** Masih bisa diterapkan (open) atau diurungkan (applied)? Jadwal berubah, hari lewat, atau sesi selesai → tidak. */
export const proposalLive = (p: Proposal, s: ScheduleState | null): boolean => p.status !== 'cancelled' && SAFE(p, s)

async function swapRows(db: StudioDB, p: Proposal, rows: PlanWorkout[]): Promise<string> {
  return db.transaction('rw', db.planWorkouts, async () => {
    const read = () => db.planWorkouts.where('planId').equals(p.planId).toArray()
    if (weeksSig(await read(), p.planId, mondaysOf(p)) !== p.sig) throw new ProposalError('Jadwal sudah berubah sejak diusulkan.')
    await db.planWorkouts.bulkPut(rows)
    return weeksSig(await read(), p.planId, mondaysOf(p))
  })
}

/** Simpan ke jadwal. Diperiksa ulang di dalam transaksi, jadi usulan lama tidak bisa menimpa jadwal yang sudah berubah. */
export async function applyProposal(db: StudioDB, p: Proposal, now: number): Promise<Proposal> {
  const sig = await swapRows(db, p, p.rows.map((r) => (r.after.edit ? { ...r.after, edit: { ...r.after.edit, at: now } } : r.after)))
  return { ...p, sig, status: 'applied' }
}

/** Kembalikan persis seperti sebelum diterapkan. Usulannya terbuka lagi. */
export async function undoProposal(db: StudioDB, p: Proposal): Promise<Proposal> {
  return { ...p, sig: await swapRows(db, p, p.rows.map((r) => r.before)), status: 'open' }
}

export const proposalLine = (r: ProposalRow): string => `${shortDay(r.before.date)} ${shortDate(r.before.date)}: ${r.from} → ${r.to}`

/** Catatan untuk AI di obrolan berikutnya: apa yang ia usulkan & keputusan pengguna. */
export const proposalNote = (p: Proposal): string =>
  `[Usulan jadwal: ${p.rows.map(proposalLine).join('; ')}. Keputusan pengguna: ${p.status === 'applied' ? 'diterapkan' : p.status === 'cancelled' ? 'dibatalkan' : 'belum diterapkan'}]`

/** Jawaban alat ke AI. */
export const proposalResult = (p: Proposal) => ({
  status: 'kartu usulan tampil; jadwal BELUM berubah sampai pengguna mengetuk Terapkan',
  perubahan: p.rows.map((r) => `${proposalLine(r)}${r.sub ? ` (${r.sub})` : ''}`),
  total_km: p.weeks.map((w) => ({ minggu_mulai: w.monday, dari: w.fromKm, jadi: w.toKm })),
  peringatan: p.warnings,
})
