import { describe, expect, it } from 'vitest'
import { cadVerdict, easyHrVerdict, ltVerdict, pred5kVerdict, vdotLevel } from './verdict'

describe('11N kesimpulan kartu Progres', () => {
  it('VDOT, cadence: batas kelas', () => {
    expect(vdotLevel(29.9).text).toBe('Pemula')
    expect(vdotLevel(31).text).toBe('Rekreasi')
    expect(vdotLevel(45).text).toBe('Terlatih')
    expect(cadVerdict(155)).toEqual({ text: 'Rendah', tone: 'warn' })
    expect(cadVerdict(165).text).toBe('Cukup')
    expect(cadVerdict(175).text).toBe('Baik')
    expect(cadVerdict(185).text).toBe('Tinggi')
  })
  it('LTHR % HR maks; tanpa HR → arti pace', () => {
    expect(ltVerdict(160, 190)?.text).toBe('84% HR maks · bisa dinaikkan')
    expect(ltVerdict(166, 188)?.text).toBe('88% HR maks · terlatih')
    expect(ltVerdict(172, 188)?.text).toBe('91% HR maks · sangat terlatih')
    expect(ltVerdict(null, 188).text).toBe('≈ pace lomba ±1 jam')
    expect(ltVerdict(190, 188).tone).toBe('info')
  })
  it('HR easy per zona; prediksi 5K vs target', () => {
    expect(easyHrVerdict(2, 'Z2 Aerobik')).toEqual({ text: 'Z2 Aerobik · pas', tone: 'ok' })
    expect(easyHrVerdict(3, 'Z3 Tempo')?.tone).toBe('warn')
    expect(easyHrVerdict(null, null)).toBeNull()
    expect(pred5kVerdict(1790, 1800).text).toBe('Sesuai target')
    expect(pred5kVerdict(1880, 1800).text).toBe('Kurang 1:20 dari target')
    expect(pred5kVerdict(1800, null).text).toBe('≈ 6:00/km')
  })
})
