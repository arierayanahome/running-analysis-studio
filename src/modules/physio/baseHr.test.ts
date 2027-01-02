import { describe, expect, it } from 'vitest'
import { checkManualZones, effectiveRestHr, estimateMaxHr, estimateRestHr, hrReserve } from './baseHr'
import { EMPTY_PHYSIO, resolveZones, toPhysioForm, validatePhysioForm } from './physio'
import type { Activity } from '../storage/types'

const T = '2026-12-20'
const run = (id: string, date: string, maxHr: number | null, avgHr: number | null = 140) => ({ id, date, maxHr, avgHr })

describe('11M HR maks dari riwayat lari', () => {
  it('ambil tertinggi; lonjakan > 8 bpm di atas lari lain dilewati', () => {
    const r = estimateMaxHr([run('a', '2026-12-01', 181), run('b', '2026-12-05', 183), run('c', '2026-12-10', 199), run('d', '2026-11-20', 180)], T)!
    expect(r.value).toBe(183)
    expect(r.skipped).toEqual({ hr: 199, date: '2026-12-10' })
    expect(r.basis.activityId).toBe('b')
    expect(r.confidence).toBe('medium')
  })
  it('lari keras yang memang tinggi (rata-rata ≥ 80% puncak) bukan lonjakan', () => {
    const r = estimateMaxHr([run('a', '2026-12-01', 172, 150), run('b', '2026-12-09', 186, 160), run('c', '2026-12-05', 170, 150)], T)!
    expect(r.value).toBe(186)
    expect(r.skipped).toBeNull()
  })
  it('tanpa lonjakan, lari > 365 hari & angka tak masuk akal diabaikan', () => {
    const r = estimateMaxHr([run('a', '2025-11-01', 200), run('b', '2026-12-05', 176), run('c', '2026-12-06', 90), run('d', '2026-12-07', 171)], T)!
    expect(r.value).toBe(176)
    expect(r.skipped).toBeNull()
    expect(r.confidence).toBe('low')
    expect(estimateMaxHr([run('a', '2026-12-01', null)], T)).toBeNull()
  })
})

describe('11M HR istirahat dari RHR check-in', () => {
  it('median 14 hari; jatuh ke 30 hari bila < 3', () => {
    const c = [52, 50, 55, 51, 53, 54, 49].map((rhr, i) => ({ date: `2026-12-${String(20 - i).padStart(2, '0')}`, rhr }))
    const r = estimateRestHr(c, T)!
    expect(r.value).toBe(52)
    expect(r.days).toBe(7)
    expect(r.windowDays).toBe(14)
    expect(r.confidence).toBe('medium')
    const old = estimateRestHr([{ date: '2026-12-01', rhr: 58 }, { date: '2026-11-28', rhr: 60 }, { date: '2026-12-19', rhr: 56 }], T)!
    expect(old.windowDays).toBe(30)
    expect(old.value).toBe(58)
    expect(estimateRestHr([{ date: '2026-12-19', rhr: null }], T)).toBeNull()
  })
  it('isian manual didahulukan; cadangan butuh selisih ≥ 40', () => {
    expect(effectiveRestHr(48, { value: 52, confidence: 'low', days: 2, windowDays: 30, range: [50, 54] })).toEqual({ value: 48, source: 'manual' })
    expect(effectiveRestHr(null, null)).toEqual({ value: null, source: null })
    expect(hrReserve(186, 52)).toBe(134)
    expect(hrReserve(90, 60)).toBeNull()
    expect(hrReserve(186, null)).toBeNull()
  })
})

describe('11M zona manual dari jam', () => {
  it('checkManualZones: semua atau tidak sama sekali, naik, di bawah HR maks', () => {
    expect(checkManualZones([null, null, null, null], 186)).toBeNull()
    expect(checkManualZones([120, 140, 155, 170], 186)).toBeNull()
    expect(checkManualZones([120, null, 155, 170], 186)).toMatch(/keempat/)
    expect(checkManualZones([120, 140, 140, 170], 186)).toMatch(/naik/)
    expect(checkManualZones([120, 140, 155, 190], 186)).toMatch(/HR maks/)
    expect(checkManualZones([50, 140, 155, 170], null)).toMatch(/60–230/)
  })
  it('form z2–z5 tersimpan & menang atas hitungan app; RHR check-in → Karvonen', () => {
    const f = { ...toPhysioForm(EMPTY_PHYSIO), maxHr: '186', z2: '118', z3: '138', z4: '152', z5: '168' }
    const v = validatePhysioForm(f, null).value!
    expect(v.zonesManual).toEqual([118, 138, 152, 168])
    expect(validatePhysioForm({ ...f, z4: '' }, null).errors.z2).toBeTruthy()
    const acts = [{ id: 'a', date: '2026-12-10', maxHr: 186 } as Activity]
    const ci = [50, 52, 54].map((rhr, i) => ({ date: `2026-12-1${i + 5}`, rhr }))
    const man = resolveZones(v, acts, [], T, ci)
    expect(man.zones).toEqual({ method: 'manual', bounds: [118, 138, 152, 168] })
    expect(man.zonesAuto?.method).toBe('hrr')
    const auto = resolveZones({ ...v, zonesManual: null }, acts, [], T, ci)
    expect(auto.restHr).toEqual({ value: 52, source: 'checkin' })
    expect(auto.zones).toEqual({ method: 'hrr', bounds: [52 + 80, 52 + 94, 52 + 107, 52 + 121] })
  })
})

describe('0.11.47 HR maks belum pernah tercatat', () => {
  it('semua lari santai dekat HR tertinggi → diperkirakan; ada lari keras → tetap yang tercatat', () => {
    const easy = [run('a', '2026-12-01', 156, 150), run('b', '2026-12-05', 155, 149), run('c', '2026-12-08', 156, 150)]
    expect(estimateMaxHr(easy, T)).toMatchObject({ value: 188, recorded: 156, estimated: true, confidence: 'low' })
    expect(estimateMaxHr([...easy, run('d', '2026-12-09', 184, 172)], T)).toMatchObject({ value: 184, recorded: 184, estimated: false })
    expect(estimateMaxHr(easy.slice(0, 2), T)).toMatchObject({ value: 156, estimated: false })
  })
})
