import { describe, expect, it } from 'vitest'
import { explainVo2 } from './explain'

const v = (lo: number, hi: number, confidence: 'high' | 'medium' | 'low' = 'medium', level: 'hard' | 'moderate' | 'easy' = 'hard') => ({ range: [lo, hi] as [number, number], confidence, basis: { level } })
const h = (lo: number, hi: number, confidence: 'high' | 'medium' | 'low' | null = 'medium') => ({ range: [lo, hi] as [number, number], confidence })

describe('Paket J: penjelasan dua angka VO2max', () => {
  it('kosong / satu saja → tanpa perbandingan', () => {
    expect(explainVo2(null, { range: null, confidence: null }).kind).toBe('none')
    expect(explainVo2(v(40, 42), { range: null, confidence: null }).kind).toBe('single')
  })
  it('selisih ≤ 3 → selaras', () => {
    const e = explainVo2(v(40, 42), h(42, 44))
    expect(e).toMatchObject({ kind: 'aligned', gap: 2 })
    expect(e.text).toMatch(/selaras/)
  })
  it('HR lebih tinggi: alasan bergantung effort lari acuan', () => {
    expect(explainVo2(v(34, 36), h(44, 46)).text).toMatch(/belum mengejar/)
    expect(explainVo2(v(34, 36, 'medium', 'moderate'), h(44, 46)).text).toMatch(/bukan lari keras/)
  })
  it('VDOT lebih tinggi → cek HR', () => {
    expect(explainVo2(v(48, 50), h(40, 42))).toMatchObject({ kind: 'hr-lower', gap: -8 })
  })
  it('keyakinan rendah → tidak menarik arti', () => {
    const e = explainVo2(v(34, 36, 'low'), h(44, 46))
    expect(e.text).toMatch(/tunggu data/)
    expect(e.text).not.toMatch(/belum mengejar/)
  })
})
