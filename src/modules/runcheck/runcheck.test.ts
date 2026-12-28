import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import type { Activity } from '../storage/types'
import { conditionText, parseCondition, pendingRunChecks, saveRunCheck, skipRunCheck } from './runcheck'

const NOW = Date.parse('2026-12-19T00:00:00Z')
const act = (id: string, date: string, o: Partial<Activity> = {}): Activity => ({ id, source: 'gpx', dedupeKey: id, name: 'Lari', sport: 'run', sportRaw: 'running', startTime: Date.parse(`${date}T06:00:00Z`), date, distanceKm: 5, movingSec: 1800, elapsedSec: 1800, elevationGainM: null, avgHr: 140, maxHr: 160, importedAt: NOW - 3600_000, ...o })
const none = { journalIds: new Set<string>(), raceIds: new Set<string>(), now: NOW, today: '2026-12-19' }

describe('Cek lari baru: lari yang ditanyakan', () => {
  it('GPX baru ≤ 3 hari, terlama dulu; lama/CSV/sudah dicek/sudah di Jurnal/lomba tidak', () => {
    const list = [
      act('b', '2026-12-18'),
      act('a', '2026-12-17'),
      act('old', '2026-12-10'),
      act('csv', '2026-12-18', { source: 'strava' }),
      act('done', '2026-12-18', { checkedAt: 1 }),
      act('oldImport', '2026-12-18', { importedAt: NOW - 5 * 86_400_000 }),
      act('j', '2026-12-18'),
      act('race', '2026-12-18'),
      act('future', '2026-12-20'),
    ]
    expect(pendingRunChecks(list, { ...none, journalIds: new Set(['j']), raceIds: new Set(['race']) }).map((a) => a.id)).toEqual(['a', 'b'])
  })
  it('teks kondisi ↔ pilihan', () => {
    expect(conditionText(null, [])).toBe('')
    expect(conditionText('fresh', ['calf'])).toBe('Segar')
    expect(conditionText('pain', ['calf', 'knee'])).toBe('Ada nyeri: Betis, Lutut')
    expect(parseCondition('Ada nyeri: Betis, Lutut')).toEqual({ feel: 'pain', pain: ['calf', 'knee'] })
    expect(parseCondition('Capek')).toEqual({ feel: 'tired', pain: [] })
    expect(parseCondition('betis kencang')).toEqual({ feel: null, pain: [] })
  })
})

describe('Cek lari baru: simpan', () => {
  let db: StudioDB
  beforeEach(async () => {
    db = new StudioDB(`rc-${newId()}`)
    await db.open()
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })
  it('jenis lari & sepatu ke aktivitas, RPE/kondisi/catatan ke Jurnal; ubah lagi memperbarui baris yang sama', async () => {
    await db.activities.put(act('r1', '2026-12-18'))
    await saveRunCheck(db, 'r1', { type: 'easy', rpe: 4, shoeId: 'shoe1', feel: 'pain', pain: ['calf'], notes: ' kencang ' }, NOW)
    const a = (await db.activities.get('r1'))!
    expect(a).toMatchObject({ checkedAt: NOW, runType: { type: 'easy', confirmedAt: NOW }, shoeId: 'shoe1' })
    let rows = await db.performanceJournal.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ activityId: 'r1', date: '2026-12-18', rpe: 4, bodyCondition: 'Ada nyeri: Betis', notes: 'kencang', distance: null })
    await saveRunCheck(db, 'r1', { type: null, rpe: 6, shoeId: undefined, feel: 'fresh', pain: [], notes: '' }, NOW + 1)
    rows = await db.performanceJournal.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ rpe: 6, bodyCondition: 'Segar', notes: '' })
    const b = (await db.activities.get('r1'))!
    expect('shoeId' in b).toBe(false)
    expect(b.runType?.type).toBe('easy')
  })
  it('0.11.7: suhu saat lari disimpan di aktivitas; undefined tidak mengubah, null mengosongkan', async () => {
    await db.activities.put(act('h1', '2026-12-18'))
    const base = { type: null, rpe: null, shoeId: undefined, feel: null, pain: [], notes: '' }
    await saveRunCheck(db, 'h1', { ...base, heat: 2 }, NOW)
    expect((await db.activities.get('h1'))!.heat).toBe(2)
    await saveRunCheck(db, 'h1', base, NOW + 1)
    expect((await db.activities.get('h1'))!.heat).toBe(2)
    await saveRunCheck(db, 'h1', { ...base, heat: null }, NOW + 2)
    expect('heat' in (await db.activities.get('h1'))!).toBe(false)
  })
  it('tanpa jawaban: tidak membuat catatan Jurnal kosong; lewati menandai sudah dicek', async () => {
    await db.activities.bulkPut([act('r2', '2026-12-18'), act('r3', '2026-12-18')])
    await saveRunCheck(db, 'r2', { type: null, rpe: null, shoeId: undefined, feel: null, pain: [], notes: '  ' }, NOW)
    expect(await db.performanceJournal.count()).toBe(0)
    await skipRunCheck(db, 'r3', NOW)
    expect((await db.activities.get('r3'))!.checkedAt).toBe(NOW)
    expect(pendingRunChecks(await db.activities.toArray(), none)).toEqual([])
  })
})
