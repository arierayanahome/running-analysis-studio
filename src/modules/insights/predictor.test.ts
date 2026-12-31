import { describe, expect, it } from 'vitest'
import type { Prediction } from './predict'
import { confidenceTip, longestRecentKm, seasonRaces, targetGap } from './predictor'

const pred = (distanceKm: number, timeSec: number | null, confidence: Prediction['confidence'] = 'high', level: 'hard' | 'moderate' | 'easy' = 'hard', basisKm = 5): Prediction =>
  ({ distanceKm, timeSec, range: timeSec ? [timeSec * 0.98, timeSec * 1.02] : null, confidence, basis: timeSec ? { level, km: basisKm } : null, considered: 1, notes: [] }) as unknown as Prediction

describe('Paket K: race predictor musim lomba', () => {
  it('lomba program + Jadwal lomba, tanpa duplikat, yang lewat dibuang, urut tanggal', () => {
    const plan = [
      { id: 'a', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800 },
      { id: 'x', name: 'Lewat', date: '2026-11-01', distanceKm: 5, targetSec: null },
      { id: 'f', name: 'Fun', date: '2027-01-31', distanceKm: 5, targetSec: null, goal: 'fun' as const },
    ]
    const cal = [
      { id: 'c1', name: 'BTN 5K (kalender)', date: '2027-01-17', distanceKm: 5, registered: true, targetSec: 1700, createdAt: 1 },
      { id: 'c2', name: 'JIM 10K', date: '2027-06-12', distanceKm: 10, registered: false, targetSec: 3600, createdAt: 1 },
      { id: 'c3', name: 'Fun', date: '2027-01-31', distanceKm: 5, registered: true, targetSec: 2700, createdAt: 1 },
    ]
    const s = seasonRaces(plan, cal, '2026-12-19')
    expect(s.map((r) => [r.name, r.targetSec, r.fun, r.source])).toEqual([
      ['BTN 5K', 1800, false, 'plan'],
      ['Fun', 2700, true, 'plan'],
      ['JIM 10K', 3600, false, 'calendar'],
    ])
  })
  it('selisih vs target: di depan, mepet (target di dalam rentang), di bawah; pace & VDOT', () => {
    expect(targetGap(pred(5, 1650), 1800)).toMatchObject({ status: 'ahead', gapSec: 150, needPace: 360, nowPace: 330 })
    expect(targetGap(pred(10, 3440), 3480).status).toBe('close') // rentang 3371–3509
    expect(targetGap(pred(10, 3440), 3600).status).toBe('ahead') // dulu "mepet" (< 5%), tapi di luar rentang
    const b = targetGap(pred(10, 3440), 3000)
    expect(b).toMatchObject({ status: 'behind', gapSec: -440, needPace: 300, nowPace: 344 })
    expect(b.vdotNeed!).toBeGreaterThan(b.vdotNow!)
  })
  it('tanpa target → none; keyakinan rendah / tanpa prediksi → tidak dibandingkan', () => {
    expect(targetGap(pred(5, 1650), null).status).toBe('none')
    expect(targetGap(pred(5, 1650, 'low'), 1800)).toMatchObject({ status: 'unsure', gapSec: null })
    expect(targetGap(pred(5, null), 1800).status).toBe('unsure')
  })
  it('petunjuk data: hanya bila belum tinggi', () => {
    expect(confidenceTip(pred(5, 1650), 12)).toBeNull()
    expect(confidenceTip(pred(21.1, 7500, 'medium', 'hard', 10), 12)).toMatch(/lari ≥ 16 km \(terpanjang 6 minggu terakhir 12 km\)/)
    expect(confidenceTip(pred(5, 1650, 'low', 'easy'), 8)).toMatch(/time trial 3–5 km/)
    expect(confidenceTip(pred(5, null, 'low'), 8)).toBeNull()
  })
  it('lari terpanjang dalam jendela', () => {
    const a = [{ date: '2026-11-01', distanceKm: 20 }, { date: '2026-12-01', distanceKm: 12 }, { date: '2026-12-10', distanceKm: null }]
    expect(longestRecentKm(a, '2026-12-19', '2026-11-07')).toBe(12)
    expect(longestRecentKm([], '2026-12-19', '2026-11-07')).toBeNull()
  })
})

describe('audit program 31 Des, nomor 4: status target sama di semua layar', () => {
  it('checkTarget (Beranda/Progres) & targetGap (Prediksi) sepakat: di dalam rentang = sesuai jalur/mepet', async () => {
    const { checkTarget } = await import('./predict')
    const p = pred(10, 3000) // rentang 2940–3060
    const map = { within: 'close', ahead: 'ahead', behind: 'behind' } as const
    for (const target of [2900, 2950, 2990, 3000, 3030, 3060, 3100]) expect(targetGap(p, target).status).toBe(map[checkTarget(p, target)!.status])
    expect(targetGap(p, 2950)).toMatchObject({ status: 'close', gapSec: -50 })
    expect(targetGap(p, 3100).status).toBe('ahead')
  })
})
