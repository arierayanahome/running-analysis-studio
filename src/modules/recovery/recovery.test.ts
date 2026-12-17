import { describe, expect, it } from 'vitest'
import { suggestAdjustment } from '../plan/adjust'
import type { Activity, Checkin, PlanRace, PlanWorkout } from '../storage/types'
import { currentRecovery, hardInWindow, postRaceDays, recoveryDays, recoveryInsights, recoveryStage, returnReadiness, showRecovery } from './recovery'

const BTN: PlanRace = { id: 'btn', name: 'BTN Run', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' }
const DEPOK: PlanRace = { id: 'depok', name: 'Depok', date: '2027-01-31', distanceKm: 5, targetSec: 2700, goal: 'fun' }
const ci = (date: string, o: Partial<Checkin> = {}): Checkin => ({ id: date, date, sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain: [], notes: '', createdAt: 0, updatedAt: 0, ...o })
const run = (date: string, km = 5): Activity => ({ id: date, source: 'gpx', dedupeKey: date, name: 'x', sport: 'run', sportRaw: 'run', startTime: 0, date, distanceKm: km, movingSec: km * 400, elapsedSec: null, elevationGainM: null, avgHr: null, maxHr: null, importedAt: 0 })
const wo = (date: string, kind: PlanWorkout['kind'], o: Partial<PlanWorkout> = {}): PlanWorkout => ({ id: `${date}-${kind}`, planId: 'p', date, week: date, phase: 'recovery', kind, title: kind === 'quality' ? 'Tempo 3×2 km' : 'Long run', distanceKm: 8, durationMin: null, paceSec: null, effort: '', description: '', key: true, strengthTemplateId: null, status: 'planned', ...o })

describe('masa pemulihan', () => {
  it('lama per jarak & tujuan', () => {
    expect([5, 10, 21.1, 42.2].map((k) => recoveryDays(k, false))).toEqual([4, 7, 12, 24])
    expect([5, 10, 21.1, 42.2].map((k) => recoveryDays(k, true))).toEqual([1, 3, 7, 14])
  })
  it('lomba terakhir yang lewat ≤ 28 hari; tahap harian', () => {
    expect(currentRecovery([BTN, DEPOK], '2027-01-17')).toBeNull() // hari H belum pemulihan
    const r = currentRecovery([BTN, DEPOK], '2027-01-18')!
    expect(r).toMatchObject({ day: 1, windowDays: 4, hardFrom: '2027-01-22', fun: false })
    expect(recoveryStage(r).stage).toBe('rest')
    expect(recoveryStage({ ...r, day: 3 }).stage).toBe('easy-short')
    expect(recoveryStage({ ...r, day: 4 }).stage).toBe('easy')
    expect(recoveryStage({ ...r, day: 5 }).stage).toBe('open')
    expect(currentRecovery([BTN, DEPOK], '2027-02-01')!.race.id).toBe('depok')
    expect(recoveryStage(currentRecovery([BTN, DEPOK], '2027-02-01')!).stage).toBe('easy-short')
    expect(currentRecovery([BTN], '2027-02-15')).toBeNull()
  })
})

describe('cek H+1..H+3 & syarat kembali ke sesi berat', () => {
  const checkins = [ci('2027-01-18', { fatigue: 4, soreness: 4 }), ci('2027-01-20', { pain: [{ area: 'calf', side: 'R', score: 3 }] })]
  it('status check-in per hari, nyeri dengan label', () => {
    const d = postRaceDays(BTN.date, checkins, '2027-01-20')
    expect(d.map((x) => [x.day, x.pain])).toEqual([[1, 0], [2, null], [3, 3]])
    expect(d[2]!.painAreas[0]).toMatch(/3\/10/)
  })
  it('belum lewat masa pemulihan / nyeri → belum; data kurang → belum bisa dinilai; semua ok → boleh', () => {
    const r = currentRecovery([BTN], '2027-01-20')!
    expect(returnReadiness(r, checkins, [], '2027-01-20').ready).toBe(false)
    const r8 = currentRecovery([BTN], '2027-01-25')!
    const unknown = returnReadiness(r8, [], [run('2027-01-21')], '2027-01-25')
    expect(unknown.ready).toBeNull()
    expect(unknown.checks.find((c) => c.id === 'pain')!.status).toBe('unknown')
    const good = [ci('2027-01-23'), ci('2027-01-24'), ci('2027-01-25')]
    const ok = returnReadiness(r8, good, [run('2027-01-21')], '2027-01-25')
    expect(ok.ready).toBe(true)
    expect(ok.checks.every((c) => c.status === 'ok')).toBe(true)
    expect(returnReadiness(r8, good, [], '2027-01-25').ready).toBe(false) // belum ada lari santai
    expect(showRecovery(r8, true)).toBe(false)
    expect(showRecovery(r8, null)).toBe(true)
    expect(showRecovery({ ...r8, day: 12 }, null)).toBe(false)
  })
})

describe('sesi berat di masa pemulihan', () => {
  const r = currentRecovery([BTN], '2027-01-19')!
  const ws = [wo('2027-01-19', 'quality'), wo('2027-01-21', 'long'), wo('2027-01-22', 'quality'), wo('2027-01-20', 'easy'), wo('2027-01-21', 'quality', { id: 'kept', adjustment: { decision: 'kept', to: 'easy', km: 5, reason: '', at: 0 } })]
  it('hanya quality/long terencana sebelum hari boleh, tanpa keputusan', () => {
    expect(hardInWindow(r, ws, '2027-01-19').map((w) => w.id)).toEqual(['2027-01-19-quality', '2027-01-21-long'])
    const ins = recoveryInsights(r, [], hardInWindow(r, ws, '2027-01-19'))
    expect(ins[0]).toMatchObject({ id: 'recovery-hard', tone: 'warn' })
    expect(recoveryInsights({ ...r, fun: true }, [], hardInWindow(r, ws, '2027-01-19'))).toHaveLength(0)
  })
  it('saran hari ini: jadi easy tanpa perlu check-in; di luar masa pemulihan tidak', () => {
    const s = suggestAdjustment(ws[0]!, [], '2027-01-19', { raceName: 'BTN Run', day: 2, windowDays: 4 })
    expect(s).toMatchObject({ to: 'easy', km: 5 })
    expect(s!.reason).toMatch(/H\+2 dari ±4/)
    expect(suggestAdjustment(ws[0]!, [], '2027-01-19', { raceName: 'BTN Run', day: 5, windowDays: 4 })).toBeNull()
    expect(suggestAdjustment(wo('2027-01-19', 'easy'), [], '2027-01-19', { raceName: 'BTN Run', day: 2, windowDays: 4 })).toBeNull()
    // nyeri hari ini (≥ 5/10, ambang 7C) tetap diutamakan → istirahat
    const pain = suggestAdjustment(ws[0]!, [ci('2027-01-19', { pain: [{ area: 'knee', side: 'L', score: 6 }] })], '2027-01-19', { raceName: 'BTN Run', day: 2, windowDays: 4 })
    expect(pain!.to).toBe('rest')
  })
})
