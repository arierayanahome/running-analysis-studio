import { describe, expect, it } from 'vitest'
import { emptyForm, formatPace, parseNum, parsePace, toForm, validateJournal } from '.'

const form = (o: Record<string, string> = {}) => ({ ...emptyForm('2026-12-16'), ...o })

describe('pace', () => {
  it('parse & format menit:detik', () => {
    expect(parsePace('5:30')).toBe(330)
    expect(parsePace("5'05")).toBe(305)
    expect(parsePace('5.30')).toBe(330)
    expect(parsePace('')).toBeNull()
    expect(parsePace('5:75')).toBeNaN()
    expect(parsePace('abc')).toBeNaN()
    expect(formatPace(330)).toBe('5:30')
    expect(formatPace(299.6)).toBe('5:00')
    expect(formatPace(null)).toBe('—')
  })
  it('angka dengan koma', () => {
    expect(parseNum('10,5')).toBe(10.5)
    expect(parseNum('')).toBeNull()
    expect(parseNum('1o')).toBeNaN()
  })
})

describe('validasi jurnal', () => {
  it('hanya tanggal → valid, sisanya null (tidak diketahui)', () => {
    const r = validateJournal(form())
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value.distance).toBeNull()
      expect(r.value.averagePace).toBeNull()
      expect(r.value.sessionId).toBeNull()
    }
  })
  it('input lengkap tersimpan dengan satuan benar', () => {
    const r = validateJournal(form({ distance: '10,5', pace: '5:30', averageHeartRate: '150', maxHeartRate: '172', cadence: '174', rpe: '6', bodyCondition: ' segar ', sessionId: 'abc12345' }))
    expect(r).toEqual({
      ok: true,
      value: { date: '2026-12-16', sessionId: 'abc12345', distance: 10.5, averagePace: 330, averageHeartRate: 150, maxHeartRate: 172, cadence: 174, rpe: 6, bodyCondition: 'segar', notes: '' },
    })
  })
  it('menolak nilai di luar rentang & format salah', () => {
    const r = validateJournal(form({ date: '', distance: '-1', pace: '1:00', averageHeartRate: '160', maxHeartRate: '150', cadence: '170.5', rpe: '11' }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['cadence', 'date', 'distance', 'maxHeartRate', 'pace', 'rpe'])
  })
  it('toForm ↔ validate bolak-balik', () => {
    const r = validateJournal(form({ distance: '7,25', pace: '6:05', rpe: '4' }))
    if (!r.ok) throw new Error('tidak valid')
    const again = validateJournal(toForm({ ...r.value, id: 'x' }))
    expect(again.ok && again.value).toEqual(r.value)
  })
})

describe('jurnal terkait lari (11C)', () => {
  it('angka manual diabaikan bila dikaitkan ke lari hasil import', () => {
    const r = validateJournal({ ...emptyForm('2026-12-12'), activityId: 'a1', distance: '5', pace: '5:30', rpe: '6', bodyCondition: 'betis kencang' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value).toMatchObject({ activityId: 'a1', distance: null, averagePace: null, rpe: 6, bodyCondition: 'betis kencang' })
    expect(toForm({ ...r.value, id: 'x' }).activityId).toBe('a1')
  })
  it('catatan lama tanpa activityId tetap utuh', () => {
    const r = validateJournal({ ...emptyForm('2026-12-12'), distance: '5' })
    expect(r.ok && 'activityId' in r.value).toBe(false)
  })
})
