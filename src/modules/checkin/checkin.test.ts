import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { StudioDB } from '../storage/db'
import { deleteCheckin, emptyCheckin, listCheckins, saveCheckin, toCheckinForm, validateCheckin, validCheckinRow } from './checkin'

describe('check-in', () => {
  it('validasi: kosong ditolak, jam tidur koma, nyeri 0 dibuang, area ganda ditolak', () => {
    expect('errors' in validateCheckin(emptyCheckin())).toBe(true)
    const ok = validateCheckin({ ...emptyCheckin(), sleepHours: '6,5', fatigue: 3, pain: [{ area: 'knee', side: 'L', score: 4 }, { area: 'calf', side: 'R', score: 0 }] })
    expect('value' in ok && ok.value.sleepHours).toBe(6.5)
    expect('value' in ok && ok.value.pain).toEqual([{ area: 'knee', side: 'L', score: 4 }])
    expect('errors' in validateCheckin({ ...emptyCheckin(), sleepHours: '20' })).toBe(true)
    const dup = validateCheckin({ ...emptyCheckin(), pain: [{ area: 'knee', side: 'L', score: 4 }, { area: 'knee', side: 'L', score: 2 }] })
    expect('errors' in dup && dup.errors.pain).toMatch(/dua kali/)
  })

  it('satu check-in per hari: simpan ulang = perbarui; urut terbaru; hapus', async () => {
    const db = new StudioDB(`ci-${Math.random()}`)
    await saveCheckin(db, '2026-12-16', { sleepHours: 7, sleepQuality: 4, fatigue: 2, soreness: 2, pain: [], notes: '' }, 1)
    const a = await saveCheckin(db, '2026-12-17', { sleepHours: 5, sleepQuality: 2, fatigue: 4, soreness: 3, pain: [], notes: 'x' }, 2)
    const b = await saveCheckin(db, '2026-12-17', { ...a, fatigue: 3 }, 3)
    expect(b.createdAt).toBe(2)
    expect(b.updatedAt).toBe(3)
    const all = await listCheckins(db)
    expect(all.map((c) => c.date)).toEqual(['2026-12-17', '2026-12-16'])
    expect(all[0]!.fatigue).toBe(3)
    expect(validCheckinRow(all[0])).toBe(true)
    expect(toCheckinForm(all[0]!).sleepHours).toBe('5')
    expect((await listCheckins(db, '2026-12-17')).length).toBe(1)
    await deleteCheckin(db, '2026-12-17')
    expect((await listCheckins(db)).length).toBe(1)
    db.close()
  })

  it('validasi baris cadangan', () => {
    const row = { id: 'checkin-2026-12-17', date: '2026-12-17', sleepHours: null, sleepQuality: null, fatigue: 6, soreness: null, pain: [], notes: '', createdAt: 1, updatedAt: 1 }
    expect(validCheckinRow(row)).toBe(false)
    expect(validCheckinRow({ ...row, fatigue: 5 })).toBe(true)
    expect(validCheckinRow({ ...row, fatigue: 5, id: 'checkin-2026-12-18' })).toBe(false)
  })
})
