import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { personalRecords, prCandidates } from './records'

const act = (id: string, date: string, km: number, sec: number, extra: Partial<Activity> = {}): Activity => ({ id, date, name: id, sport: 'run', distanceKm: km, movingSec: sec, elapsedSec: sec + 30, avgHr: null, ...extra }) as unknown as Activity
const base = { bests: new Map(), official: new Map(), raceIds: new Set<string>(), today: '2026-12-19' }

describe('Paket L: rekor pribadi', () => {
  it('lari penuh yang jaraknya pas (D…D+4%), trail & jarak terlalu jauh dibuang', () => {
    const acts = [act('a', '2026-11-01', 5.1, 1700), act('b', '2026-11-05', 5.4, 1600), act('t', '2026-11-06', 5, 1400, { sport: 'trail-run' } as Partial<Activity>)]
    const c = prCandidates({ ...base, activities: acts }, 5)
    expect(c.map((x) => x.activityId)).toEqual(['a'])
  })
  it('segmen GPS & waktu resmi; resmi didahulukan untuk lari lomba itu', () => {
    const acts = [act('long', '2026-12-14', 12, 4300), act('race', '2026-12-12', 5.15, 1680, { runType: { type: 'race' } } as Partial<Activity>)]
    const bests = new Map([
      ['long', [{ label: '5 km', distM: 5000, timeSec: 1750, paceSec: 350, startM: 0 }]],
      ['race', [{ label: '5 km', distM: 5000, timeSec: 1600, paceSec: 320, startM: 0 }]],
    ])
    const r = personalRecords({ ...base, activities: acts, bests, official: new Map([['race', { sec: 1632, km: 5 }]]) })
    expect(r[5]).toMatchObject({ activityId: 'race', timeSec: 1632, kind: 'official', race: true })
    expect(r[5]!.prev).toBeNull()
    expect(r[5]!.isNew).toBe(false)
    expect(r[10]).toBeNull()
  })
  it('BARU hanya bila memecahkan rekor sebelumnya ≤ 14 hari', () => {
    const r = personalRecords({ ...base, activities: [act('old', '2026-10-01', 1, 330), act('new', '2026-12-10', 1, 300)] })
    expect(r[1]).toMatchObject({ activityId: 'new', isNew: true })
    expect(r[1]!.prev!.activityId).toBe('old')
    const r2 = personalRecords({ ...base, activities: [act('old', '2026-10-01', 1, 330), act('new', '2026-11-01', 1, 300)] })
    expect(r2[1]!.isNew).toBe(false)
  })
  it('pace tidak wajar (< 2:30/km) dibuang', () => {
    expect(personalRecords({ ...base, activities: [act('x', '2026-12-01', 2, 200)] })[2]).toBeNull()
  })
})
