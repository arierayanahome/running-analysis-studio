import { describe, expect, it } from 'vitest'
import { BODY, derive, modelById, modelStats, poseAt, RUN_FORM_MODELS, type Vec3 } from '.'

const dist2d = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y)

describe('model form lari', () => {
  it('5 model, makin cepat: cadence naik, waktu napak turun, tumit naik lebih tinggi', () => {
    expect(RUN_FORM_MODELS.map((m) => m.id)).toEqual(['slow-jog', 'pace-7-8', 'pace-5-6', 'pace-4', 'strides'])
    for (let i = 1; i < RUN_FORM_MODELS.length; i++) {
      const a = RUN_FORM_MODELS[i - 1]!
      const b = RUN_FORM_MODELS[i]!
      expect(b.paceSec).toBeLessThan(a.paceSec)
      expect(b.cadence).toBeGreaterThan(a.cadence)
      expect(b.contactSec).toBeLessThan(a.contactSec)
      expect(b.heelLiftM).toBeGreaterThan(a.heelLiftM)
      expect(derive(b).stepM).toBeGreaterThan(derive(a).stepM)
    }
    expect(modelById('x').id).toBe('slow-jog')
  })
  it('panjang tulang tetap di semua fase (IK benar)', () => {
    for (const m of RUN_FORM_MODELS)
      for (const faults of [false, true])
        for (let i = 0; i < 40; i++) {
          const p = poseAt(m, i / 40, faults)
          for (const l of [p.left, p.right]) {
            // pinggul–pergelangan dalam jangkauan → paha & betis tepat
            if (dist2d(l.hip, l.ankle) < BODY.thigh + BODY.shank - 1e-3) {
              expect(dist2d(l.hip, l.knee)).toBeCloseTo(BODY.thigh, 3)
              expect(dist2d(l.knee, l.ankle)).toBeCloseTo(BODY.shank, 3)
            }
            expect(l.knee.x).toBeGreaterThanOrEqual(Math.min(l.hip.x, l.ankle.x) - 0.05)
            expect(l.toe.y).toBeGreaterThanOrEqual(0)
          }
        }
  })
  it('kaki kiri mendarat di φ = 0, kanan di φ = 0,5; kaki napak tidak meluncur terhadap tanah', () => {
    const m = modelById('pace-5-6')
    const d = derive(m)
    const p0 = poseAt(m, 0)
    expect(p0.stance.left).toBe(true)
    expect(p0.left.ankle.x).toBeCloseTo(d.landM, 5)
    expect(p0.left.ankle.y).toBeCloseTo(BODY.ankleH, 5)
    expect(poseAt(m, 0.5).stance.right).toBe(true)
    const a = poseAt(m, 0.05)
    const b = poseAt(m, 0.1)
    // posisi kaki di tanah = x relatif pinggul + pergeseran tanah → tetap
    expect(a.left.ankle.x + a.groundShift).toBeCloseTo(b.left.ankle.x + b.groundShift, 5)
  })
  it('fase melayang hanya pada pace cepat; slow jog tidak', () => {
    expect(derive(modelById('slow-jog')).flight).toBe(true) // duty 0,43 < 0,5: sedikit melayang
    const s = modelById('strides')
    const flying = Array.from({ length: 100 }, (_, i) => poseAt(s, i / 100)).filter((p) => !p.stance.left && !p.stance.right).length
    const j = modelById('slow-jog')
    const flyingJog = Array.from({ length: 100 }, (_, i) => poseAt(j, i / 100)).filter((p) => !p.stance.left && !p.stance.right).length
    expect(flying).toBeGreaterThan(flyingJog)
    expect(modelStats(s).contactMs).toBe(180)
  })
  it('contoh salah: overstriding, crossover, lengan menyilang', () => {
    const m = modelById('pace-5-6')
    expect(derive(m, true).landM).toBeGreaterThan(derive(m).landM + 0.2)
    const good = poseAt(m, 0.1)
    const bad = poseAt(m, 0.1, true)
    expect(good.left.ankle.z).toBeLessThan(0) // kaki kiri di sisi kiri garis tengah
    expect(bad.left.ankle.z).toBeGreaterThan(0) // menyilang
    // lengan kanan di depan saat kaki kiri napak: tangan baik tetap di kanan, salah menyilang ke kiri
    const g = poseAt(m, 0.0)
    const b = poseAt(m, 0.0, true)
    expect(g.rightArm.hand.x).toBeGreaterThan(g.rightArm.shoulder.x)
    expect(g.rightArm.hand.z).toBeGreaterThan(0)
    expect(b.rightArm.hand.z).toBeLessThan(0)
  })
})
