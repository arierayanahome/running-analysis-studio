import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildBackup, clearAllData, importBackup } from '../backup'
import { readFileSync } from 'node:fs'
import { newId, StudioDB } from '../storage/db'
import type { Checkin, Injury, ParqRecord, PainEntry } from '../storage/types'
import {
  deleteInjury,
  injuryDay,
  injuryDraftError,
  injuryInsights,
  injurySuggestions,
  listInjuries,
  listParq,
  painSeries,
  painSummary,
  PARQ_N,
  PARQ_QUESTIONS,
  parqDraftError,
  parqDue,
  parqHasYes,
  parqInsight,
  saveInjury,
  saveParq,
  sortInjuries,
  validInjuryRow,
  validParqRow,
} from '.'

// Data sintetis — bukan data pengguna.
const parq = (date: string, yes: number[] = [], id = `pq-${date}`): ParqRecord => ({ id, date, answers: Array.from({ length: PARQ_N }, (_, i) => yes.includes(i)), createdAt: Date.parse(`${date}T00:00:00Z`) })
const ci = (date: string, pain: PainEntry[] = []): Checkin => ({ id: `checkin-${date}`, date, sleepHours: null, sleepQuality: null, fatigue: null, soreness: null, pain, notes: '', createdAt: 1, updatedAt: 1 }) as Checkin
const knee = (score: number, side: 'L' | 'R' = 'L'): PainEntry => ({ area: 'knee', side, score })
const inj = (o: Partial<Injury> = {}): Injury => ({ id: 'inj-0001', area: 'knee', side: 'L', label: 'Nyeri lutut', startDate: '2026-12-01', recoveredDate: null, notes: '', createdAt: 1, updatedAt: 1, ...o })

describe('PAR-Q+', () => {
  it('7 pertanyaan umum', () => {
    expect(PARQ_QUESTIONS).toHaveLength(7)
  })
  it('validasi isian', () => {
    const all = Array<boolean | null>(7).fill(false)
    expect(parqDraftError('', all, '2026-12-18')).toMatch(/Tanggal/)
    expect(parqDraftError('2026-12-19', all, '2026-12-18')).toMatch(/masa depan/)
    expect(parqDraftError('2026-12-18', [...all.slice(0, 6), null], '2026-12-18')).toMatch(/ketujuh/)
    expect(parqDraftError('2026-12-18', all, '2026-12-18')).toBeNull()
  })
  it('jatuh tempo 12 bulan & insight', () => {
    expect(parqDue([], '2026-12-18').status).toBe('none')
    expect(parqInsight(parqDue([], '2026-12-18'))?.id).toBe('parq-none')
    const ok = parqDue([parq('2026-01-10'), parq('2026-06-01')], '2026-12-18')
    expect(ok).toMatchObject({ status: 'ok', due: '2027-06-01' })
    expect(parqInsight(ok)).toBeNull()
    expect(parqInsight(parqDue([parq('2025-11-01')], '2026-12-18'))?.id).toBe('parq-due')
    const yes = parqDue([parq('2026-06-01', [5])], '2026-12-18')
    expect(parqHasYes(yes.last!)).toBe(true)
    const i = parqInsight(yes)!
    expect(i).toMatchObject({ id: 'parq-yes', tone: 'warn' })
    expect(i.advice).toMatch(/[Kk]onsultasi/)
  })
  it('validasi baris cadangan', () => {
    expect(validParqRow(parq('2026-06-01'))).toBe(true)
    expect(validParqRow({ ...parq('2026-06-01'), answers: [true] })).toBe(false)
    expect(validParqRow({ ...parq('2026-06-01'), date: 'kemarin' })).toBe(false)
  })
})

describe('riwayat cedera', () => {
  it('validasi', () => {
    const base = { area: 'knee' as const, side: 'L' as const, label: '', startDate: '2026-12-01', recoveredDate: null, notes: '' }
    expect(injuryDraftError(base, '2026-12-18')).toBeNull()
    expect(injuryDraftError({ ...base, side: null }, '2026-12-18')).toMatch(/sisi/)
    expect(injuryDraftError({ ...base, area: 'lower-back', side: null }, '2026-12-18')).toBeNull()
    expect(injuryDraftError({ ...base, area: 'lower-back' }, '2026-12-18')).toMatch(/sisi/)
    expect(injuryDraftError({ ...base, startDate: '2026-12-20' }, '2026-12-18')).toMatch(/masa depan/)
    expect(injuryDraftError({ ...base, recoveredDate: '2026-11-30' }, '2026-12-18')).toMatch(/sebelum/)
    expect(injuryDraftError({ ...base, recoveredDate: '2026-12-19' }, '2026-12-18')).toMatch(/masa depan/)
    expect(validInjuryRow(inj())).toBe(true)
    expect(validInjuryRow({ ...inj(), area: 'ear' })).toBe(false)
  })
  it('hari ke-N & urutan (aktif dulu)', () => {
    expect(injuryDay(inj(), '2026-12-12')).toBe(12)
    expect(injuryDay(inj({ recoveredDate: '2026-12-10' }), '2026-12-18')).toBe(10)
    const a = inj({ id: 'a', startDate: '2026-10-01', recoveredDate: '2026-10-20' })
    const b = inj({ id: 'b', startDate: '2026-09-01' })
    const c = inj({ id: 'c', startDate: '2026-11-01', recoveredDate: '2026-11-15' })
    expect(sortInjuries([a, b, c]).map((x) => x.id)).toEqual(['b', 'c', 'a'])
  })
  it('grafik nyeri dari check-in area+sisi yang sama, s/d pulih + 14 hari', () => {
    const cs = [ci('2026-11-30', [knee(6)]), ci('2026-12-01', [knee(6)]), ci('2026-12-02', [knee(3, 'R')]), ci('2026-12-04', [knee(4)]), ci('2026-12-20', [knee(1)]), ci('2026-12-26', [])]
    const pts = painSeries(inj({ recoveredDate: '2026-12-10' }), cs, '2027-01-10')
    expect(pts).toEqual([
      { date: '2026-12-01', score: 6, reported: true },
      { date: '2026-12-02', score: 0, reported: false },
      { date: '2026-12-04', score: 4, reported: true },
      { date: '2026-12-20', score: 1, reported: true },
    ])
    expect(painSummary(pts)).toMatchObject({ n: 4, max: { score: 6 }, last: { date: '2026-12-20' } })
    expect(painSummary([])).toEqual({ n: 0, first: null, last: null, max: null })
  })
  it('saran mencatat: 3 hari berturut nyeri ≥ 4, tanpa cedera aktif di sana', () => {
    const cs = [ci('2026-12-15', [knee(4)]), ci('2026-12-16', [knee(5), knee(2, 'R')]), ci('2026-12-17', [knee(6), knee(7, 'R')])]
    const s = injurySuggestions(cs, [], '2026-12-18')
    expect(s).toEqual([{ area: 'knee', side: 'L', since: '2026-12-15', scores: [4, 5, 6] }])
    expect(injurySuggestions(cs, [inj()], '2026-12-18')).toEqual([])
    expect(injurySuggestions(cs, [inj({ recoveredDate: '2026-12-05' })], '2026-12-18')).toHaveLength(1)
    expect(injurySuggestions(cs, [inj({ recoveredDate: '2026-12-18' })], '2026-12-18')).toEqual([])
    // tidak berturut-turut / terlalu lama / skor < 4
    expect(injurySuggestions([cs[0]!, cs[2]!], [], '2026-12-18')).toEqual([])
    expect(injurySuggestions(cs, [], '2026-12-20')).toEqual([])
    expect(injurySuggestions([ci('2026-12-15', [knee(3)]), cs[1]!, cs[2]!], [], '2026-12-18')).toEqual([])
  })
  it('insight: cedera aktif + ajakan mencatat, tanpa diagnosis', () => {
    const ins = injuryInsights([inj(), inj({ id: 'old', recoveredDate: '2026-12-05' })], [{ area: 'shin', side: 'R', since: '2026-12-15', scores: [4, 5, 6] }], '2026-12-12')
    expect(ins.map((i) => i.id)).toEqual(['injury-active-inj-0001', 'injury-suggest-shin-R'])
    expect(ins[0]!.title).toBe('Cedera aktif: Lutut kiri · hari ke-12')
    expect(ins[1]!.text).toMatch(/bukan diagnosis/)
    expect(ins[1]!.confidence).toBe('medium')
    expect(ins[1]!.to).toEqual(['health', 'injury', 'new', 'shin', 'R'])
  })
})

describe('repo, cadangan, privasi', () => {
  let db: StudioDB
  beforeEach(async () => {
    db = new StudioDB(`hb-${newId()}`)
    await db.open()
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })
  it('simpan/ubah/hapus', async () => {
    await saveParq(db, '2026-06-01', Array(7).fill(false), 1)
    await saveParq(db, '2026-01-01', Array(7).fill(true), 2)
    expect((await listParq(db)).map((r) => r.date)).toEqual(['2026-01-01', '2026-06-01'])
    const a = await saveInjury(db, { area: 'knee', side: 'L', label: 'x', startDate: '2026-12-01', recoveredDate: null, notes: '' }, null, 5)
    const a2 = await saveInjury(db, { ...a, recoveredDate: '2026-12-10' }, a.id, 9)
    expect(a2).toMatchObject({ id: a.id, createdAt: 5, updatedAt: 9 })
    await deleteInjury(db, a.id)
    expect(await listInjuries(db)).toEqual([])
  })
  it('ikut cadangan, dipulihkan, dihapus oleh Hapus semua', async () => {
    await db.parq.bulkAdd([parq('2026-06-01', [1])])
    await db.injuries.bulkAdd([inj()])
    const file = await buildBackup(db, { landmarks: false })
    expect(file.counts).toMatchObject({ parq: 1, injuries: 1 })
    const dst = new StudioDB(`hb2-${newId()}`)
    await dst.open()
    const r = await importBackup(dst, JSON.stringify({ ...file, data: { ...file.data, injuries: [...file.data.injuries!, { ...inj(), id: 'bad', side: 'X' }] } }))
    expect(r.added).toMatchObject({ parq: 1, injuries: 1 })
    expect(r.invalid.injuries).toBe(1)
    expect((await importBackup(dst, JSON.stringify(file))).skipped).toMatchObject({ parq: 1, injuries: 1 })
    await clearAllData(dst)
    expect([await dst.parq.count(), await dst.injuries.count()]).toEqual([0, 0])
    dst.close()
    await dst.delete()
  })
  it('Tanya AI tidak membaca data kesehatan (checkup, PAR-Q+, cedera)', () => {
    for (const f of ['src/features/coach/loadContext.ts', 'src/modules/coach/context.ts']) expect(readFileSync(f, 'utf8')).not.toMatch(/checkups|parq|injur|cedera/i)
  })
})
