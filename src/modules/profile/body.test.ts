import { describe, expect, it } from 'vitest'
import { ageFactor5k, ageGrade5k, ageOn, agClass, validateBody, validBody, vo2Class } from './body'
import { timeAtVdot, vdotOf } from '../physio/physio'

describe('profil tubuh (10U)', () => {
  it('umur penuh pada tanggal tertentu', () => {
    expect(ageOn('1990-06-10', '2026-06-09')).toBe(35)
    expect(ageOn('1990-06-10', '2026-06-10')).toBe(36)
    expect(ageOn('1990-02-28', '2026-03-01')).toBe(36)
  })
  it('validasi isian & data tersimpan', () => {
    expect(validateBody('', '', '2026-12-19')).toEqual({ value: null, error: null })
    expect(validateBody('1990-13-01', 'L', '2026-12-19').error).toMatch(/Tanggal/)
    expect(validateBody('1990-06-10', '', '2026-12-19').error).toMatch(/jenis kelamin/)
    expect(validateBody('2024-01-01', 'P', '2026-12-19').error).toMatch(/rentang 7–100/)
    // 11K: anak 9 tahun boleh, 7 tahun tepat boleh, 6 tahun belum
    expect(validateBody('2017-05-01', 'L', '2026-12-19').value).toEqual({ birthDate: '2017-05-01', sex: 'L' })
    expect(validateBody('2019-12-19', 'P', '2026-12-19').error).toBeNull()
    expect(validateBody('2019-12-20', 'P', '2026-12-19').error).toMatch(/rentang/)
    expect(validateBody('1990-06-10', 'P', '2026-12-19').value).toEqual({ birthDate: '1990-06-10', sex: 'P' })
    expect(validBody({ birthDate: '1990-06-10', sex: 'L' })).toBe(true)
    expect(validBody({ birthDate: '1990-02-30', sex: 'L' })).toBe(false)
    expect(validBody({ birthDate: '1990-06-10', sex: 'x' })).toBe(false)
  })
  it('kategori VO2max per kelompok umur (Cooper Institute)', () => {
    expect(vo2Class(41.6, 39, 'L')).toBe('good')
    expect(vo2Class(40.9, 39, 'L')).toBe('fair')
    expect(vo2Class(41.6, 40, 'L')).toBe('good')
    expect(vo2Class(46, 55, 'L')).toBe('superior')
    expect(vo2Class(25, 25, 'L')).toBe('very-poor')
    expect(vo2Class(37, 25, 'P')).toBe('excellent')
    expect(vo2Class(17, 70, 'P')).toBe('very-poor')
    expect(vo2Class(40, 18, 'L')).toBeNull()
  })
  it('age-grade 5 km dari tabel Alan Jones 2025', () => {
    expect(ageFactor5k(18, 'L')).toBe(0.9995)
    expect(ageFactor5k(90, 'L')).toBe(0.4429)
    expect(ageFactor5k(10, 'L')).toBe(0.9995)
    expect(ageFactor5k(95, 'P')).toBe(0.4046)
    expect(ageGrade5k(769, 30, 'L')).toBe(100)
    expect(ageGrade5k(Math.round((769 / 0.9475) * 2), 40, 'L')).toBe(50)
    // waktu sama, umur lebih tua → persen lebih tinggi
    expect(ageGrade5k(1800, 40, 'L')).toBeGreaterThan(ageGrade5k(1800, 39, 'L'))
  })
  it('kelas age-grade', () => {
    expect(agClass(59.9)).toBe('recreational')
    expect(agClass(60)).toBe('local')
    expect(agClass(70)).toBe('regional')
    expect(agClass(80)).toBe('national')
    expect(agClass(90)).toBe('world')
  })
  it('waktu setara VDOT adalah kebalikan vdotOf', () => {
    expect(Math.abs(timeAtVdot(5000, vdotOf(5000, 1500)) - 1500)).toBeLessThanOrEqual(1)
    expect(Math.abs(timeAtVdot(10000, vdotOf(10000, 3600)) - 3600)).toBeLessThanOrEqual(1)
  })
})

describe('profil tubuh: cadangan & privasi (10U)', () => {
  it('ikut file cadangan; dipulihkan hanya bila perangkat belum punya', async () => {
    const { buildBackup, importBackup } = await import('../backup')
    const { newId, StudioDB } = await import('../storage/db')
    const { BODY_KEY } = await import('./body')
    const src = new StudioDB(`body-${newId()}`)
    await src.open()
    await src.settings.put({ id: BODY_KEY, key: BODY_KEY, value: { birthDate: '1990-06-10', sex: 'L' } })
    const file = await buildBackup(src, { landmarks: false })
    expect(file.data.profileBody).toEqual({ birthDate: '1990-06-10', sex: 'L' })
    const dst = new StudioDB(`body-${newId()}`)
    await dst.open()
    await importBackup(dst, JSON.stringify(file))
    expect((await dst.settings.get(BODY_KEY))?.value).toEqual({ birthDate: '1990-06-10', sex: 'L' })
    await dst.settings.put({ id: BODY_KEY, key: BODY_KEY, value: { birthDate: '1991-01-01', sex: 'P' } })
    await importBackup(dst, JSON.stringify(file))
    expect((await dst.settings.get(BODY_KEY))?.value).toEqual({ birthDate: '1991-01-01', sex: 'P' })
    for (const d of [src, dst]) {
      d.close()
      await d.delete()
    }
  })
  it('Tanya AI tidak membaca tanggal lahir / jenis kelamin', async () => {
    const { readFileSync } = await import('node:fs')
    for (const f of ['src/features/coach/loadContext.ts', 'src/modules/coach/context.ts']) expect(readFileSync(f, 'utf8')).not.toMatch(/BODY_KEY|profileBody|birthDate|ageOn/)
  })
})
