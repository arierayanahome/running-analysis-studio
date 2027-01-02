import { describe, expect, it } from 'vitest'
import { emptyCheckin, toCheckinForm, validateCheckin, validCheckinRow } from './checkin'
import { cycleDay, cycleNote } from './cycle'

const h = (...dates: string[]) => dates.map((date) => ({ date, haid: true }))

describe('0.11.48 catatan haid', () => {
  it('hari ke-N dari awal haid terakhir; hari terlewat tetap satu periode', () => {
    expect(cycleDay([], '2026-12-20')).toBeNull()
    expect(cycleDay(h('2026-11-20', '2026-12-15', '2026-12-16', '2026-12-19'), '2026-12-20')).toEqual({ day: 6, active: true })
    expect(cycleDay(h('2026-12-15'), '2026-12-20')).toEqual({ day: 6, active: false })
  })
  it('kalimat hanya saat haid & menjelang haid berikutnya', () => {
    expect(cycleNote(h('2026-12-19', '2026-12-20'), '2026-12-20')).toMatch(/hari ke-2/)
    expect(cycleNote(h('2026-12-08'), '2026-12-20')).toBeNull()
    expect(cycleNote(h('2026-11-26'), '2026-12-20')).toMatch(/Hari ke-25 .*belum tentu/)
    expect(cycleNote(h('2026-10-01'), '2026-12-20')).toBeNull()
  })
  it('tersimpan hanya bila dicentang; cadangan dengan nilai salah ditolak', () => {
    const on = validateCheckin({ ...emptyCheckin(), haid: true })
    expect('value' in on && on.value.haid).toBe(true)
    const off = validateCheckin({ ...emptyCheckin(), notes: 'x' })
    expect('value' in off && 'haid' in off.value).toBe(false)
    const row = { ...('value' in on ? on.value : {}), id: 'checkin-2026-12-20', date: '2026-12-20', createdAt: 1, updatedAt: 1 }
    expect(validCheckinRow(row)).toBe(true)
    expect(validCheckinRow({ ...row, haid: 'ya' })).toBe(false)
    expect(toCheckinForm(row as never).haid).toBe(true)
  })
})
