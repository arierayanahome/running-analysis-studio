import { describe, expect, it } from 'vitest'
import type { Metric } from '../biomechanics/types'
import { barPct, rangeFor, rangeVerdict } from './ranges'
import { RANGES } from './rules'

const m = (key: string, value: number | null, confidence: Metric['confidence'] = 'high'): Metric => ({
  key, category: 'posture', label: key, unit: '°', value, variation: null, side: null, confidence, samples: 20, reason: null, explanation: '', timestamp: 1,
})

describe('kisaran umum di kartu metrik (0.11.15)', () => {
  it('ambang sama dengan aturan laporan', () => {
    expect(rangeFor('trunk-lean')!.zone).toEqual([RANGES.trunkLean.min, RANGES.trunkLean.max])
    expect(rangeFor('foot-position-ic-right')!.zone[1]).toBe(RANGES.footPositionIc)
    expect(rangeFor('pelvic-drop-left')!.zone[1]).toBe(RANGES.pelvicDrop)
    expect(rangeFor('knee-flexion-stance-left')).toBeNull()
  })
  it('dalam / di luar kisaran; keyakinan rendah tidak dinilai', () => {
    expect(rangeVerdict(m('trunk-lean', 6.8))!.state).toBe('in')
    expect(rangeVerdict(m('trunk-lean', 1))).toMatchObject({ state: 'out', text: expect.stringMatching(/tegak/) })
    expect(rangeVerdict(m('foot-position-ic-left', 34, 'medium'))).toMatchObject({ state: 'out', text: expect.stringMatching(/jauh di depan pinggul/) })
    expect(rangeVerdict(m('foot-position-ic-left', 34, 'low'))!.state).toBe('low')
    expect(rangeVerdict(m('trunk-lean', null))).toBeNull()
    expect(rangeVerdict(m('elbow-angle-left', 90))).toBeNull()
  })
  it('cadence tinggi tidak pernah dinilai buruk; hanya < 150 yang di luar', () => {
    expect(rangeVerdict(m('cadence', 205))!.state).toBe('neutral')
    expect(rangeVerdict(m('cadence', 176))!.state).toBe('in')
    expect(rangeVerdict(m('cadence', 155))!.state).toBe('neutral')
    expect(rangeVerdict(m('cadence', 145))!.state).toBe('out')
  })
  it('posisi di bar dibatasi ke ujung', () => {
    const r = rangeFor('trunk-lean')!
    expect(barPct(r, 7.5)).toBe(50)
    expect(barPct(r, -30)).toBe(0)
    expect(barPct(r, 99)).toBe(100)
  })
})
