import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import type { PlanWorkout, TrainingPlan } from '../storage/types'
import { applyProposal, buildProposal, canPropose, emptyDays, proposalEnd, proposalLive, proposalNote, runTool, systemPrompt, toApiMessages, undoProposal, type Proposal, type ScheduleState } from '.'

const W = (id: string, date: string, kind: PlanWorkout['kind'], title: string, km: number | null, o: Partial<PlanWorkout> = {}): PlanWorkout => ({ id, planId: 'p', date, week: date < '2027-01-04' ? '2026-12-28' : date < '2027-01-11' ? '2027-01-04' : '2027-01-11', phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: km ? [400, 430] : null, effort: '', description: '', key: kind === 'quality' || kind === 'long', strengthTemplateId: null, status: 'planned', ...o })
const workouts = (): PlanWorkout[] => [
  W('lama', '2026-12-31', 'easy', 'Easy run', 5),
  W('sab', '2027-01-02', 'easy', 'Easy run', 5),
  W('long', '2027-01-03', 'long', 'Long run', 8.5),
  W('tempo', '2027-01-06', 'quality', 'Tempo', 6),
  W('kam', '2027-01-07', 'easy', 'Easy run', 5),
  W('sab2', '2027-01-09', 'easy', 'Easy run', 4),
  W('long2', '2027-01-10', 'long', 'Long run', 9),
  W('jauh', '2027-01-12', 'easy', 'Easy run', 5),
]
const plan = { id: 'p', status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-28', races: [], settings: { runDays: [1, 2, 4, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] }, start: { weeklyKm: 20, longestKm: 8, runsPerWeek: 4, ref: { distanceKm: 5, timeSec: 1750, date: '2026-12-20' }, source: 'manual' }, evaluatedWeeks: [], holds: [] } as unknown as TrainingPlan
const state = (ws = workouts(), done: string[] = [], today = '2027-01-02'): ScheduleState => ({ today, plan, workouts: ws, doneIds: new Set(done) })
const make = (...perubahan: object[]) => buildProposal({ perubahan }, state())

describe('usulan jadwal: isi', () => {
  it('long run → easy 5 km: pace & total dihitung aplikasi, jadwal asli tidak disentuh', () => {
    const s = state()
    const copy = JSON.stringify(s.workouts)
    const p = buildProposal({ perubahan: [{ id: 'long', jenis: 'easy', km: 5 }] }, s)
    expect(p.rows).toHaveLength(1)
    expect(p.rows[0]).toMatchObject({ from: 'Long run 8,5 km', to: 'Easy run 5 km' })
    expect(p.rows[0]!.sub).toMatch(/^Pace \d:\d\d–\d:\d\d \/km$/)
    expect(p.weeks).toEqual([{ monday: '2026-12-28', fromKm: 18.5, toKm: 15 }])
    expect(JSON.stringify(s.workouts)).toBe(copy)
  })
  it('pindah ke hari berisi lari = tukar (dua baris) + peringatan sesi berat berurutan', () => {
    const p = make({ id: 'tempo', pindah_ke: '2027-01-09' })
    expect(p.rows.map((r) => [r.before.id, r.to])).toEqual([['tempo', 'Pindah ke Sab, 9 Jan'], ['sab2', 'Pindah ke Rab, 6 Jan']])
    expect(p.warnings.join()).toMatch(/Tempo \(Sabtu\) dan Long run \(Minggu\) berurutan/)
    expect(p.weeks[0]!.fromKm).toBe(p.weeks[0]!.toKm)
  })
  it('sesi yang jadi istirahat tidak ikut bertukar, apa pun urutannya', () => {
    for (const c of [[{ id: 'sab2', jenis: 'rest' }, { id: 'tempo', pindah_ke: '2027-01-09' }], [{ id: 'tempo', pindah_ke: '2027-01-09' }, { id: 'sab2', jenis: 'rest' }]]) {
      const p = make(...c)
      expect(p.rows.find((r) => r.before.id === 'sab2')).toMatchObject({ to: 'Istirahat', after: { date: '2027-01-09' } })
    }
  })
  it('km saja: jenis tetap', () => expect(make({ id: 'long', km: 7 }).rows[0]).toMatchObject({ to: 'Long run 7 km', after: { kind: 'long' } }))
  it('saran check-in yang dipakai: "sebelum" = yang dijalani, dan tidak menimpa isi baru', () => {
    const ws = workouts()
    ws[2] = { ...ws[2]!, adjustment: { decision: 'applied', to: 'shorten', km: 6, reason: 'x', at: 1 } as PlanWorkout['adjustment'] }
    const p = buildProposal({ perubahan: [{ id: 'long', jenis: 'easy', km: 5 }] }, state(ws))
    expect(p.rows[0]).toMatchObject({ from: 'Long run 6 km', to: 'Easy run 5 km' })
    expect(p.rows[0]!.after.adjustment).toBeUndefined()
    expect(p.weeks[0]).toMatchObject({ fromKm: 16, toKm: 15 })
  })
})

describe('usulan jadwal: batas', () => {
  it('lomba, selesai, dilewati, lewat, dan setelah minggu depan tidak bisa', () => {
    expect(proposalEnd('2027-01-02')).toBe('2027-01-10')
    expect(proposalEnd('2027-01-04')).toBe('2027-01-17')
    const s = state(workouts(), ['sab'])
    expect(s.workouts.filter((w) => canPropose(w, s)).map((w) => w.id)).toEqual(['long', 'tempo', 'kam', 'sab2', 'long2'])
    expect(canPropose(W('r', '2027-01-09', 'race', 'Lomba', 10), s)).toBe(false)
    expect(canPropose(W('r', '2027-01-09', 'easy', 'E', 5, { status: 'skipped' }), s)).toBe(false)
    for (const id of ['lama', 'sab', 'jauh', 'tidak-ada']) expect(() => buildProposal({ perubahan: [{ id, jenis: 'rest' }] }, s)).toThrow()
  })
  it('tidak bisa pindah ke minggu lain, masa lalu, hari lomba, atau menukar sesi selesai', () => {
    for (const d of ['2027-01-11', '2027-01-03']) expect(() => make({ id: 'tempo', pindah_ke: d })).toThrow(/minggu yang sama/)
    expect(() => make({ id: 'long', pindah_ke: '2026-12-31' })).toThrow()
    expect(() => buildProposal({ perubahan: [{ id: 'long', pindah_ke: '2027-01-02' }] }, state(workouts(), ['sab']))).toThrow()
    const ws = [...workouts().filter((w) => w.id !== 'sab2'), W('race', '2027-01-09', 'race', 'Lomba', 5)]
    expect(() => buildProposal({ perubahan: [{ id: 'tempo', pindah_ke: '2027-01-09' }] }, state(ws))).toThrow()
  })
  it('input rusak atau tanpa perubahan ditolak', () => {
    for (const raw of [null, {}, { perubahan: [] }, { perubahan: [{}] }, { perubahan: [{ id: 'long', jenis: 'maraton' }] }, { perubahan: [{ id: 'long', km: -3 }] }, { perubahan: [{ id: 'long', km: '5' }] }, { perubahan: [{ id: 'long', km: 500 }] }, { perubahan: [{ id: 'long', jenis: 'rest', km: 5 }] }, { perubahan: [{ id: 'long', km: 5 }, { id: 'long', km: 6 }] }, { perubahan: [{ id: 'long', km: 8.5 }] }, { perubahan: [{ id: 'long' }] }])
      expect(() => buildProposal(raw, state()), JSON.stringify(raw)).toThrow()
  })
})

describe('sesi baru di hari kosong (0.11.52)', () => {
  const add = (...tambah: object[]) => buildProposal({ tambah }, state())
  it('hari kosong: mulai hari ini, sampai akhir minggu depan, hanya di minggu yang ada programnya', () => {
    expect(emptyDays(workouts(), '2027-01-02', '2026-12-28')).toEqual(['2027-01-04', '2027-01-05', '2027-01-08'])
    expect(emptyDays(workouts(), '2027-01-02', '2027-01-05')).toEqual(['2027-01-05', '2027-01-08'])
    expect(emptyDays(workouts().filter((w) => w.week !== '2027-01-04'), '2027-01-02', '2026-12-28')).toEqual([])
  })
  it('easy 4 km di hari kosong: ditandai sesi tambahan, total & peringatan volume dihitung aplikasi', () => {
    const p = add({ tanggal: '2027-01-08', jenis: 'easy', km: 4 })
    expect(p.rows[0]).toMatchObject({ from: 'Kosong', to: 'Easy run 4 km', add: true, after: { date: '2027-01-08', week: '2027-01-04', added: true, status: 'planned', edit: { rest: false } } })
    expect(p.rows[0]!.sub).toMatch(/^Pace/)
    expect(p.weeks).toEqual([{ monday: '2027-01-04', fromKm: 24, toKm: 28 }])
    expect(p.warnings.join()).toMatch(/^Volume jadi 28 km, \+17%/)
  })
  it('strength tanpa km; hari yang baru kosong karena pindah bisa diisi', () => {
    expect(add({ tanggal: '2027-01-08', jenis: 'strength' }).rows[0]).toMatchObject({ to: 'Strength', sub: null })
    const p = buildProposal({ perubahan: [{ id: 'kam', pindah_ke: '2027-01-08' }], tambah: [{ tanggal: '2027-01-07', jenis: 'strides', km: 3 }] }, state())
    expect(p.rows).toHaveLength(2)
  })
  it('ditolak: hari terisi, di luar batas, istirahat, tanpa km, dobel, atau terlalu banyak', () => {
    const ok = { tanggal: '2027-01-08', jenis: 'easy', km: 4 }
    for (const t of [[{ ...ok, tanggal: '2027-01-07' }], [{ ...ok, tanggal: '2026-12-30' }], [{ ...ok, tanggal: '2027-01-13' }], [{ ...ok, tanggal: 'Jumat' }], [{ ...ok, jenis: 'rest' }], [{ ...ok, km: undefined }], [{ ...ok, km: 0 }], [{ tanggal: ok.tanggal, jenis: 'strength', km: 3 }], [ok, ok], [null], Array.from({ length: 8 }, () => ok), []])
      expect(() => add(...(t as object[])), JSON.stringify(t)).toThrow()
  })
})

describe('terapkan & urungkan', () => {
  let db: StudioDB
  beforeEach(async () => {
    db = new StudioDB(`test-${newId()}`)
    await db.open()
    await db.planWorkouts.bulkPut(workouts())
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })
  const all = () => db.planWorkouts.orderBy('id').toArray()
  /** seperti tersimpan di localStorage */
  const stored = (p: Proposal): Proposal => JSON.parse(JSON.stringify(p)) as Proposal

  it('terapkan menyimpan dengan rencana awal; urungkan mengembalikan persis', async () => {
    const before = await all()
    const p = stored(make({ id: 'tempo', pindah_ke: '2027-01-09' }, { id: 'kam', jenis: 'rest' }))
    const done = stored(await applyProposal(db, p, 777))
    expect(done.status).toBe('applied')
    expect(await db.planWorkouts.get('tempo')).toMatchObject({ date: '2027-01-09', edit: { at: 777, original: { date: '2027-01-06' } } })
    expect(proposalLive(done, state(await all()))).toBe(true)
    const undone = await undoProposal(db, done)
    expect(undone.status).toBe('open')
    expect(await all()).toEqual(before)
    expect(proposalLive(undone, state(await all()))).toBe(true)
  })
  it('sesi baru: terapkan menambah, urungkan menghapus; bisa diterapkan lagi', async () => {
    const before = await all()
    const p = stored(buildProposal({ perubahan: [{ id: 'kam', km: 4 }], tambah: [{ tanggal: '2027-01-08', jenis: 'easy', km: 4 }] }, state(before)))
    expect(await all()).toEqual(before)
    const done = stored(await applyProposal(db, p, 9))
    expect((await all()).filter((w) => w.added)).toMatchObject([{ date: '2027-01-08', edit: { at: 9 } }])
    const undone = stored(await undoProposal(db, done))
    expect(await all()).toEqual(before)
    await applyProposal(db, undone, 10)
    expect(await all()).toHaveLength(before.length + 1)
  })
  it('jadwal berubah sejak diusulkan → ditolak, perubahan pengguna tidak tertimpa', async () => {
    const p = stored(make({ id: 'long', jenis: 'easy', km: 5 }))
    await db.planWorkouts.update('sab', { distanceKm: 3 })
    expect(proposalLive(p, state(await all()))).toBe(false)
    await expect(applyProposal(db, p, 1)).rejects.toThrow(/sudah berubah/)
    expect(await db.planWorkouts.get('long')).toMatchObject({ kind: 'long', distanceKm: 8.5 })
  })
  it('perubahan di minggu lain tidak membatalkan; hari lewat, selesai, atau program lain membatalkan', async () => {
    const p = make({ id: 'long', jenis: 'easy', km: 5 })
    await db.planWorkouts.update('tempo', { distanceKm: 5 })
    const ws = await all()
    expect(proposalLive(p, state(ws))).toBe(true)
    expect(proposalLive(p, state(ws, [], '2027-01-04'))).toBe(false)
    expect(proposalLive(p, state(ws, ['long']))).toBe(false)
    expect(proposalLive(p, { ...state(ws), plan: { ...plan, id: 'lain' } })).toBe(false)
    expect(proposalLive(p, null)).toBe(false)
  })
  it('alat hanya membuat usulan: database tidak berubah', async () => {
    const before = await all()
    const got: Proposal[] = []
    const deps = { db, history: async () => { throw new Error('tidak dipakai') }, onMemory: () => {}, schedule: async () => state(before), onProposal: (p: Proposal) => void got.push(p) }
    const r = await runTool('usulkan_jadwal', { perubahan: [{ id: 'long', jenis: 'rest' }] }, deps)
    expect(r.isError).toBeFalsy()
    expect(r.content).toMatch(/BELUM berubah/)
    expect(got).toHaveLength(1)
    expect((await runTool('usulkan_jadwal', { perubahan: [{ id: 'lama', jenis: 'rest' }] }, deps)).isError).toBe(true)
    expect(got).toHaveLength(1)
    expect(await all()).toEqual(before)
  })
})

it('AI diberi tahu keputusan pengguna; aturan usulan hanya ikut bila ada program', () => {
  const p = make({ id: 'long', jenis: 'easy', km: 5 })
  expect(proposalNote({ ...p, status: 'applied' })).toContain('diterapkan')
  const m = toApiMessages([{ role: 'user', text: 'a', at: 1 }, { role: 'assistant', text: 'b', at: 2, plan: { ...p, status: 'cancelled' } }, { role: 'user', text: 'c', at: 3 }])
  expect(m[1]!.content).toBe('b\n\n[Usulan jadwal: Min 3 Jan: Long run 8,5 km → Easy run 5 km. Keputusan pengguna: dibatalkan]')
  expect(systemPrompt(false)).not.toContain('usulkan_jadwal')
  expect(systemPrompt(false, true)).toContain('usulkan_jadwal')
})
