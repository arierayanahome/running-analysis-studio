import { describe, expect, it } from 'vitest'
import { analyzeBiomechanics } from '../biomechanics'
import { syntheticRunner } from '../biomechanics/synthetic'
import type { AnalysisResult, ConfidenceLevel, MetricCategory, Session } from '../storage/types'
import { DRILLS, DRILL_ORDER, generateFindings, recommendDrills, reportText, resultToMetric } from '.'
import type { ReportMetric } from './types'

const mk = (key: string, value: number | null, o: Partial<ReportMetric> = {}): ReportMetric => ({
  key,
  category: 'posture' as MetricCategory,
  label: key,
  unit: '°',
  value,
  variation: null,
  side: /-left$/.test(key) ? 'left' : /-right$/.test(key) ? 'right' : null,
  confidence: 'high' as ConfidenceLevel,
  samples: 10,
  ...o,
})
const ids = (fs: { id: string }[]) => fs.map((f) => f.id)

describe('library drill', () => {
  it('berisi 9 drill spesifikasi lengkap dengan seluruh bagian', () => {
    expect(Object.keys(DRILLS)).toHaveLength(9)
    expect(new Set(DRILL_ORDER).size).toBe(9)
    for (const d of Object.values(DRILLS)) {
      expect(d.tujuan.length).toBeGreaterThan(10)
      expect(d.cara.length).toBeGreaterThan(0)
      expect(d.dosis).toMatch(/\d/)
      expect(d.cues.length).toBeGreaterThan(0)
      expect(d.hindari.length).toBeGreaterThan(0)
    }
  })
})

describe('aturan temuan', () => {
  it('data tidak memadai → tanpa temuan dan tanpa drill', () => {
    const f = generateFindings([mk('trunk-lean', 20, { confidence: 'low' }), mk('cadence', 130, { confidence: 'insufficient' }), mk('step-time-cv', null)])
    expect(f.sufficient).toBe(false)
    expect(f.improvements).toHaveLength(0)
    expect(f.strengths).toHaveLength(0)
    expect(f.drills).toHaveLength(0)
  })

  it('metrik Low tidak memicu temuan walau di luar kisaran', () => {
    const f = generateFindings([mk('trunk-lean', 20, { confidence: 'low' }), mk('cadence', 175, { unit: 'spm' })])
    expect(ids(f.improvements)).toEqual([])
    expect(ids(f.strengths)).toEqual(['cadence-ok'])
  })

  it('condong batang tubuh: di bawah, di atas, dan di dalam kisaran 2–12°', () => {
    expect(ids(generateFindings([mk('trunk-lean', 0.5)]).improvements)).toEqual(['trunk-lean-upright'])
    expect(ids(generateFindings([mk('trunk-lean', 15)]).improvements)).toEqual(['trunk-lean-forward'])
    const ok = generateFindings([mk('trunk-lean', 7, { confidence: 'medium' })])
    expect(ids(ok.strengths)).toEqual(['trunk-lean-ok'])
    expect(ok.strengths[0]!.confidence).toBe('medium')
  })

  it('cadence jauh di bawah kisaran umum → Cadence Drill', () => {
    const f = generateFindings([mk('cadence', 140, { unit: 'spm' })])
    expect(ids(f.improvements)).toEqual(['cadence-low'])
    expect(f.drills[0]!.drill.id).toBe('cadence-drill')
    expect(f.improvements[0]!.detail).toMatch(/kisaran umum/)
    // 150–159 spm: tidak dinilai (bukan "jauh di bawah", tidak juga kekuatan)
    const mid = generateFindings([mk('cadence', 155, { unit: 'spm' })])
    expect(mid.improvements.length + mid.strengths.length).toBe(0)
  })

  it('overstride dari posisi tumit atau sudut tulang kering, per sisi', () => {
    const f = generateFindings([mk('foot-position-ic-left', 40), mk('foot-position-ic-right', 15), mk('tibia-angle-ic-right', 4)])
    expect(ids(f.improvements)).toEqual(['overstride'])
    expect(f.improvements[0]!.detail).toMatch(/kiri/)
    expect(f.improvements[0]!.detail).not.toMatch(/kanan:/)
    const ok = generateFindings([mk('foot-position-ic-left', 12), mk('tibia-angle-ic-left', 5)])
    expect(ids(ok.strengths)).toEqual(['foot-under-body'])
  })

  it('lengan menyilang dan penurunan panggul (tampak depan)', () => {
    const f = generateFindings([mk('arm-crossover-left', 25), mk('arm-crossover-right', 2), mk('pelvic-drop-left', 10), mk('pelvic-drop-right', 4)])
    expect(ids(f.improvements).sort()).toEqual(['arm-crossover', 'asymmetry', 'pelvic-drop'])
  })

  it('selisih kiri–kanan kecil dibanding variasi tidak dianggap asimetri', () => {
    const f = generateFindings([mk('pelvic-drop-left', 7, { variation: 4 }), mk('pelvic-drop-right', 3, { variation: 4 })])
    expect(ids(f.improvements)).toEqual([])
  })

  it('konsistensi & simetri langkah', () => {
    const good = generateFindings([mk('step-time-cv', 2, { unit: '%' }), mk('step-time-symmetry', 1.5, { unit: '%' })])
    expect(ids(good.strengths).sort()).toEqual(['step-consistency-good', 'symmetry-good'])
    expect(good.drills.every((d) => d.maintenance)).toBe(true)
    const bad = generateFindings([mk('step-time-cv', 9, { unit: '%' }), mk('step-time-symmetry', 14, { unit: '%' }), mk('knee-stance-diff', -10)])
    expect(ids(bad.improvements).sort()).toEqual(['asymmetry', 'step-consistency-low'])
    expect(bad.improvements.find((x) => x.id === 'asymmetry')!.detail).toMatch(/lutut/)
  })

  it('CV langkah & selisih sudut kiri–kanan Medium tidak memicu temuan (rawan artefak)', () => {
    const f = generateFindings([
      mk('step-time-cv', 25, { unit: '%', confidence: 'medium' }),
      mk('arm-swing-diff', 44, { confidence: 'medium' }),
      mk('knee-stance-diff', 9, { confidence: 'medium' }),
      mk('step-time-symmetry', 4.9, { unit: '%', confidence: 'medium' }),
    ])
    expect(ids(f.improvements)).toEqual([])
    expect(f.sufficient).toBe(true)
  })

  it('tidak ada kalimat diagnosis atau skor', () => {
    const f = generateFindings([
      mk('trunk-lean', 15),
      mk('cadence', 140, { unit: 'spm' }),
      mk('foot-position-ic-left', 40),
      mk('step-time-symmetry', 14, { unit: '%' }),
    ])
    const text = [...f.improvements, ...f.strengths].map((x) => `${x.title} ${x.detail}`).join(' ')
    expect(text).not.toMatch(/cedera|diagnos|skor|ideal|salah/i)
  })
})

describe('rekomendasi drill', () => {
  it('menggabungkan drill dari beberapa temuan, maks. 4, yang paling sering lebih dulu', () => {
    const f = generateFindings([mk('trunk-lean', 15), mk('cadence', 140, { unit: 'spm' }), mk('foot-position-ic-left', 40)])
    expect(f.drills.length).toBeLessThanOrEqual(4)
    expect(f.drills[0]!.reasons.length).toBeGreaterThanOrEqual(2)
    for (const d of f.drills) expect(d.maintenance).toBe(false)
  })
  it('tanpa area perbaikan → drill pemeliharaan opsional', () => {
    expect(recommendDrills([]).every((d) => d.maintenance && d.reasons.length === 0)).toBe(true)
  })
})

describe('integrasi dengan mesin biomekanika (data sintetis)', () => {
  it('pelari sintetis 60 fps menghasilkan temuan dari metrik High/Medium saja', () => {
    const frames = syntheticRunner({
      fps: 60,
      duration: 5,
      cadence: 170,
      trunkLean: 7,
    })
    const bio = analyzeBiomechanics({
      frames,
      cameraAngle: 'side-right',
      frameWidth: 1920,
      frameHeight: 1080,
      cameraMoving: false,
    })
    const f = generateFindings(bio.metrics)
    expect(f.sufficient).toBe(true)
    expect(ids(f.strengths)).toContain('trunk-lean-ok')
    expect(ids(f.strengths)).toContain('cadence-ok')
    expect(ids(f.improvements)).not.toContain('cadence-low')
  })

  it('AnalysisResult tersimpan → Metric dan teks laporan', () => {
    const r: AnalysisResult = {
      id: 'x',
      sessionId: 's',
      category: 'running-metrics',
      metricName: 'Cadence (perkiraan)',
      value: 172,
      unit: 'spm',
      confidence: 'medium',
      timestamp: null,
      notes: 'cara',
      key: 'cadence',
      variation: 3,
      side: null,
      samples: 20,
      reason: null,
    }
    const m = resultToMetric(r)
    expect(m.key).toBe('cadence')
    expect(m.explanation).toBe('cara')
    const s = { date: '2026-12-10', videoName: 'a.mp4' } as Session
    const text = reportText(s, [m], generateFindings([m]))
    expect(text).toMatch(/Cadence \(perkiraan\): 172 spm \(Medium\)/)
    expect(text).toMatch(/bukan diagnosis/)
    // Kunci lama (sesi Phase 3/4 tanpa key) jatuh ke metricName
    expect(resultToMetric({ ...r, key: undefined }).key).toBe('Cadence (perkiraan)')
  })
})
