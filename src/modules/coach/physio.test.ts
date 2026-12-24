import { describe, expect, it } from 'vitest'
import { paceAt, type VdotEstimate } from '../physio'
import { physioOut, SYSTEM_PROMPT, type PhysioFacts } from '.'

const vdot: VdotEstimate = {
  value: 38.46,
  range: [37.1, 39.8],
  confidence: 'medium',
  basis: { activityId: 'a1', name: 'Lari Pagi Rahasia', date: '2026-12-20', km: 5.01, timeSec: 1650, kind: 'run', level: 'hard' },
  thresholdPace: [paceAt(38.46, 0.89), paceAt(38.46, 0.86)],
  notes: ['Dari usaha keras 5 km.'],
}
const full: PhysioFacts = {
  vdot,
  hrVo2: { value: 41.24, range: [39, 43.5], confidence: 'medium', splits: 30, runs: 4, missing: null, notes: [] },
  zeppVo2: 44,
  maxHr: { value: 186, source: 'observed' },
  restHr: { value: 56, source: 'checkin' },
  lthr: { value: 168, range: [165, 171], confidence: 'medium', source: 'zepp', basis: { activityId: 'a2', date: '2026-12-10', name: 'x', paceSec: 352 }, notes: [] },
  lthrSource: 'zepp',
  zones: { method: 'lthr', bounds: [143, 151, 160, 168], lthrFrom: 'zepp' },
  zeppLt: { hr: 168, paceSec: 352, date: '2026-12-10' },
}

describe('fisiologi di konteks Tanya AI (v0.10.55)', () => {
  it('VDOT, VO2max, HR, LTHR & zona terkirim dengan sumber & confidence', () => {
    const o = physioOut(full)
    expect(o.vdot).toMatchObject({ nilai: 38.5, rentang: [37.1, 39.8], confidence: 'sedang', dasar: { tanggal: '2026-12-20', km: 5, waktu: '27:30', jenis: 'satu lari utuh' } })
    expect(o.vo2max_dari_hr).toMatchObject({ nilai_ml_kg_mnt: 41.2, confidence: 'sedang', dari_lari: 4 })
    expect(o.vo2max_jam_zepp).toBe(44)
    expect(o.hr_maks).toEqual({ nilai: 186, sumber: 'tertinggi tercatat di lari' })
    expect(o.hr_istirahat).toEqual({ nilai: 56, sumber: 'median RHR check-in pagi' })
    expect(o.hr_cadangan).toBe(130)
    expect(o.lthr).toMatchObject({ nilai: 168, sumber: 'jam (Zepp)', pace_ambang: '5:52/km' })
    expect(o.ambang_laktat_zepp).toEqual({ hr: 168, pace: '5:52/km', tanggal: '2026-12-10' })
    expect(o.zona_hr!.zona).toEqual([
      { nama: 'Z1 Pemulihan', dari_bpm: null, sampai_bpm: 142 },
      { nama: 'Z2 Aerobik', dari_bpm: 143, sampai_bpm: 150 },
      { nama: 'Z3 Tempo', dari_bpm: 151, sampai_bpm: 159 },
      { nama: 'Z4 Ambang', dari_bpm: 160, sampai_bpm: 167 },
      { nama: 'Z5 VO2max', dari_bpm: 168, sampai_bpm: 186 },
    ])
  })
  it('pace latihan dari VDOT berurutan dan threshold sama dengan kartu', () => {
    const p = (physioOut(full).vdot as { pace_latihan_perkiraan: Record<string, string> }).pace_latihan_perkiraan
    expect(Object.keys(p)).toEqual(['easy', 'marathon', 'threshold', 'interval', 'repetisi'])
    const sec = (s: string) => s.split('–').map((x) => { const [m, ss] = x.replace('/km', '').split(':'); return +m! * 60 + +ss! })
    const all = Object.values(p).map(sec)
    for (let i = 1; i < all.length; i++) expect(all[i]![0]).toBeLessThan(all[i - 1]![0]!)
    const fmt = (v: number) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`
    expect(p.threshold).toBe(`${fmt(vdot.thresholdPace[0])}–${fmt(vdot.thresholdPace[1])}/km`)
  })
  it('tanpa data → null dengan alasan, bukan tebakan; nama lari tidak ikut', () => {
    const o = physioOut({ vdot: null, hrVo2: { value: null, range: null, confidence: null, splits: 0, runs: 0, missing: 'Isi HR istirahat.', notes: [] }, zeppVo2: null, maxHr: { value: null, source: null }, restHr: { value: null, source: null }, lthr: null, lthrSource: 'app', zones: null, zeppLt: null })
    expect(o.vdot).toEqual({ nilai: null, alasan: expect.stringMatching(/12–150 menit/) })
    expect(o.vo2max_dari_hr).toEqual({ nilai_ml_kg_mnt: null, alasan: 'Isi HR istirahat.' })
    expect([o.hr_cadangan, o.lthr, o.zona_hr]).toEqual([null, null, null])
    expect(JSON.stringify(physioOut(full))).not.toMatch(/Rahasia|"kategori_vo2max"|tanggal_lahir|"(sex|age)"/)
  })
  it('system prompt menyebut bagian fisiologi', () => {
    expect(SYSTEM_PROMPT).toMatch(/"fisiologi".*VDOT.*VO2max/s)
  })
})
