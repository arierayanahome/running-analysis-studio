/**
 * 0.11.51: usulan ubah jadwal dari Tanya AI. AI hanya mengusulkan; jadwal baru berubah saat pengguna mengetuk Terapkan.
 * Perubahan dibuat dengan fungsi yang sama seperti ubah manual (buildEdit/moveSession), jadi pace, tukar hari,
 * peringatan, dan "Kembalikan ke rencana awal" berlaku sama. AI hanya memilih sesi, jenis, jarak, dan hari.
 */
import { addDays, mondayOf } from '../../lib/dates'
import { DAY_SHORT, formatPaceRange } from '../plan/defaults'
import { blankSession, buildEdit, EDIT_KINDS, editContext, editKindOf, isRest, moveDays, moveSession, swapPartner, weekWarnings, type EditKind } from '../plan/edit'
import { effectiveWorkout, isRestLike } from '../plan/effective'
import { dayOfWeek } from '../plan/generate'
import { newId, type StudioDB } from '../storage/db'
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
  /** 0.11.52: sesi baru di hari kosong; `before` belum ada di database, jadi Urungkan = hapus */
  add?: true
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

/** Hari tanpa sesi apa pun yang boleh diisi: mulai hari ini s.d. akhir minggu depan, hanya di minggu yang ada programnya. */
export function emptyDays(workouts: readonly PlanWorkout[], today: string, start: string): string[] {
  const weeks = new Set(workouts.map((w) => w.week))
  const busy = new Set(workouts.map((w) => w.date))
  const out: string[] = []
  for (let d = today < start ? start : today; d <= proposalEnd(today); d = addDays(d, 1)) if (!busy.has(d) && weeks.has(mondayOf(d))) out.push(d)
  return out
}

export const SCHEDULE_TOOL = {
  name: 'usulkan_jadwal',
  description:
    'Tampilkan kartu usulan perubahan jadwal dengan tombol Terapkan dan Batal. Alat ini TIDAK mengubah jadwal; pengguna yang memutuskan. Pakai saat pengguna minta mengubah jadwal, atau minta saran untuk sesi tertentu yang memang sebaiknya diubah. Satu panggilan berisi semua perubahan dan sesi baru (total maks. 7); panggilan berikutnya menggantikan usulan sebelumnya. Pace, total km, dan peringatan dihitung aplikasi.',
  input_schema: {
    type: 'object' as const,
    properties: {
      perubahan: {
        type: 'array',
        description: 'perubahan pada sesi yang sudah ada, satu per sesi',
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
      tambah: {
        type: 'array',
        description: 'sesi baru, hanya di tanggal dari "hari_kosong" (atau hari yang jadi kosong karena pindah_ke di panggilan ini)',
        items: {
          type: 'object',
          properties: {
            tanggal: { type: 'string', description: 'yyyy-mm-dd' },
            jenis: { type: 'string', enum: EDIT_KINDS.filter((k) => k !== 'rest') },
            km: { type: 'number', description: 'wajib untuk sesi lari; kosongkan untuk strength' },
          },
          required: ['tanggal', 'jenis'],
          additionalProperties: false,
        },
      },
    },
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
interface Addition {
  tanggal: string
  jenis: EditKind
  km: number | null
}
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isKm = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= KM_MAX

function parse(raw: unknown): { changes: Change[]; adds: Addition[] } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as { perubahan?: unknown; tambah?: unknown }
  const list: unknown = o.perubahan ?? []
  const more: unknown = o.tambah ?? []
  if (!Array.isArray(list) || !Array.isArray(more) || !(list.length + more.length) || list.length + more.length > PROPOSAL_MAX) throw new ProposalError(`perubahan dan tambah harus berisi total 1–${PROPOSAL_MAX} sesi.`)
  return { changes: parseChanges(list), adds: more.map(parseAdd) }
}
function parseAdd(x: unknown): Addition {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
  if (!isDate(o.tanggal)) throw new ProposalError('tanggal harus yyyy-mm-dd.')
  if (o.jenis === 'rest' || !(EDIT_KINDS as readonly unknown[]).includes(o.jenis)) throw new ProposalError(`jenis sesi baru harus salah satu dari: ${EDIT_KINDS.filter((k) => k !== 'rest').join(', ')}.`)
  const jenis = o.jenis as EditKind
  const km = o.km ?? null
  if (!RUN_KINDS.includes(jenis)) {
    if (km !== null) throw new ProposalError('km hanya untuk sesi lari.')
  } else if (!isKm(km)) throw new ProposalError(`km wajib untuk sesi lari baru, angka 1–${KM_MAX}.`)
  return { tanggal: o.tanggal, jenis, km: km as number | null }
}
function parseChanges(list: readonly unknown[]): Change[] {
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
      if (!isKm(o.km)) throw new ProposalError(`km harus angka 1–${KM_MAX}.`)
      c.km = o.km
    }
    if (o.pindah_ke !== undefined && o.pindah_ke !== null) {
      if (!isDate(o.pindah_ke)) throw new ProposalError('pindah_ke harus yyyy-mm-dd.')
      c.pindah_ke = o.pindah_ke
    }
    return c
  })
}

/** Ubah input AI menjadi usulan yang sudah diperiksa. Salah → ProposalError (pesannya dikirim balik ke AI). */
export function buildProposal(raw: unknown, s: ScheduleState, makeId: () => string = newId): Proposal {
  const { changes, adds } = parse(raw)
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

  // terakhir: sesi baru, supaya hari yang baru saja kosong karena pindah bisa diisi
  const blanks = new Map<string, PlanWorkout>()
  for (const a of adds) {
    if (!emptyDays([...cur.values()], s.today, s.plan.startDate).includes(a.tanggal)) throw new ProposalError(`${a.tanggal} bukan hari kosong yang bisa diisi (hari_kosong: ${emptyDays(s.workouts, s.today, s.plan.startDate).join(', ') || 'tidak ada'}). Untuk sesi yang sudah ada, pakai perubahan.`)
    const blank = blankSession(makeId(), a.tanggal, weekOf(mondayOf(a.tanggal)))
    blanks.set(blank.id, blank)
    cur.set(blank.id, buildEdit(blank, a.jenis, a.km, null, ctx, 0))
  }

  const subOf = (w: PlanWorkout) => (isRestLike(w) || w.kind === 'strength' ? null : w.hrBpm ? `HR ${w.hrBpm[0]}–${w.hrBpm[1]} bpm` : w.paceSec ? `Pace ${formatPaceRange(w.paceSec)}` : null)
  const rows = [...cur.values()].flatMap((after): ProposalRow[] => {
    const blank = blanks.get(after.id)
    if (blank) return [{ before: blank, after, from: 'Kosong', to: describe(after, weekOf(after.week)), sub: subOf(after), add: true }]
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
        sub: changed ? subOf(after) : null,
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
    warnings: mondays.flatMap((m) => weekWarnings(asRun(weekOf(m))).map((x) => x.text.replace('Volume minggu ini', 'Volume jadi'))),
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

async function swapRows(db: StudioDB, p: Proposal, rows: PlanWorkout[], drop: string[] = []): Promise<string> {
  return db.transaction('rw', db.planWorkouts, async () => {
    const read = () => db.planWorkouts.where('planId').equals(p.planId).toArray()
    if (weeksSig(await read(), p.planId, mondaysOf(p)) !== p.sig) throw new ProposalError('Jadwal sudah berubah sejak diusulkan.')
    await db.planWorkouts.bulkPut(rows)
    await db.planWorkouts.bulkDelete(drop)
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
  return { ...p, sig: await swapRows(db, p, p.rows.filter((r) => !r.add).map((r) => r.before), p.rows.filter((r) => r.add).map((r) => r.after.id)), status: 'open' }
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
