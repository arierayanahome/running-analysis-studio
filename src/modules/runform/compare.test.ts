import { describe, expect, it } from 'vitest'
import type { ActivityStream } from '../storage/types'
import { cadenceNote, formActuals, MODEL_BANDS, RUN_FORM_MODELS } from '.'

const NOW = Date.parse('2026-12-24T07:00:00+07:00')
/** rekaman sintetis: per segmen [detik, pace dtk/km, cadence], sampel tiap 1 dtk */
const stream = (id: string, daysAgo: number, segs: [number, number, number | null][], extra: Partial<ActivityStream> = {}): ActivityStream => {
  const t: number[] = [0]
  const d: number[] = [0]
  const cad: (number | null)[] = [segs[0]![2]]
  for (const [sec, pace, c] of segs)
    for (let k = 0; k < sec; k++) {
      t.push(t.at(-1)! + 1)
      d.push(d.at(-1)! + 1000 / pace)
      cad.push(c)
    }
  return { activityId: id, version: 1, source: 'gpx', fileName: 'x.gpx', startTime: NOW - daysAgo * 86_400_000, t, d, moving: t.map(() => true), ele: null, hr: null, cad, quality: { points: t.length, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1, ...extra }
}

describe('form vs data lari (v0.10.54)', () => {
  it('rentang pace bersambung tanpa celah & tiap model masuk rentangnya sendiri', () => {
    const bands = Object.values(MODEL_BANDS).sort((a, b) => a[0] - b[0])
    for (let i = 1; i < bands.length; i++) expect(bands[i]![0]).toBe(bands[i - 1]![1])
    for (const m of RUN_FORM_MODELS) expect(m.paceSec >= MODEL_BANDS[m.id][0] && m.paceSec < MODEL_BANDS[m.id][1], m.id).toBe(true)
  })
  it('cadence & panjang langkah per rentang pace', () => {
    // 20 mnt di 6:00 cad 164, 5 mnt di 4:30 cad 176
    const a = formActuals([stream('r1', 3, [[1200, 360, 164], [300, 270, 176]])], NOW)
    expect(a['pace-5-6']).toMatchObject({ runs: 1, cadence: 164 })
    expect(a['pace-5-6'].sec).toBeGreaterThan(1100)
    // 1000/360 m/dtk ÷ (164/60) = 1,02 m
    expect(a['pace-5-6'].stepM).toBeCloseTo(1.02, 2)
    expect(a['pace-4']).toMatchObject({ cadence: 176 })
    expect(a['pace-4'].stepM).toBeCloseTo(1.26, 2)
    expect(a['slow-jog']).toMatchObject({ sec: 0, cadence: null, stepM: null })
  })
  it('kurang dari 3 menit → belum ada angka; lebih dari 8 minggu atau tanpa cadence → diabaikan', () => {
    expect(formActuals([stream('r', 1, [[120, 450, 160]])], NOW)['pace-7-8'].cadence).toBeNull()
    expect(formActuals([stream('r', 70, [[1200, 450, 160]])], NOW)['pace-7-8'].sec).toBe(0)
    expect(formActuals([stream('r', 1, [[1200, 450, 160]], { cad: null })], NOW)['pace-7-8'].sec).toBe(0)
  })
  it('titik berhenti tidak dihitung; median tidak terseret lonjakan', () => {
    const s = stream('r', 1, [[600, 450, 160], [30, 450, 220], [600, 450, 162]])
    s.moving = s.moving.map((_, i) => !(i > 300 && i < 320))
    const a = formActuals([s], NOW)['pace-7-8']
    expect(a.cadence).toBeGreaterThanOrEqual(160)
    expect(a.cadence).toBeLessThanOrEqual(162)
    expect(a.sec).toBeLessThan(1230)
  })
  it('jalan kaki (cadence < 130) tidak dihitung sebagai lari', () => {
    const a = formActuals([stream('w', 1, [[600, 600, 150], [600, 660, 115]])], NOW)['slow-jog']
    expect(a.cadence).toBe(150)
    expect(a.sec).toBeLessThan(620)
  })
  it('beberapa lari dijumlah', () => {
    const a = formActuals([stream('a', 2, [[200, 330, 170]]), stream('b', 5, [[200, 330, 172]])], NOW)['pace-5-6']
    expect(a.runs).toBe(2)
    expect(a.cadence).toBeGreaterThanOrEqual(170)
  })
  it('catatan cadence netral', () => {
    expect(cadenceNote(172, 170)).toMatch(/dekat/)
    expect(cadenceNote(172, 160)).toMatch(/12 spm di bawah model.*±5% \(sekitar 168\)/)
    expect(cadenceNote(164, 175)).toMatch(/di atas model/)
  })
})
