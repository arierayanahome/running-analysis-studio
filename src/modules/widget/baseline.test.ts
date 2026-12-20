import { describe, expect, it } from 'vitest'
import { baselineSig, pickBaseline, type BaselineValues } from './baseline'

const a = (id: string, date: string, km = 5) => ({ id, date, startTime: Date.parse(`${date}T22:00:00Z`), distanceKm: km, avgHr: 140, runType: undefined })
const V: BaselineValues = { vo2: 40.1, vdot: 30.2, ltPace: 400, hrEasy: 140, p5: 1900 }
const P = { maxHr: 190, restHr: 55, lthr: null }

describe('11K pembanding bulan lalu dibekukan', () => {
  const nov = [a('n1', '2026-11-03'), a('n2', '2026-11-20')]
  const sig = baselineSig(nov, [{ activityId: 'n1' }], '2026-11-30', P)

  it('lari bulan ini tidak mengubah sidik bulan lalu', () => {
    expect(baselineSig([...nov, a('d1', '2026-12-20', 6.3)], [{ activityId: 'n1' }, { activityId: 'd1' }], '2026-11-30', P)).toBe(sig)
  })
  it('impor lari lama, rekaman lama, atau ganti HR maks → sidik berubah', () => {
    expect(baselineSig([...nov, a('n3', '2026-11-25')], [{ activityId: 'n1' }], '2026-11-30', P)).not.toBe(sig)
    expect(baselineSig(nov, [{ activityId: 'n1' }, { activityId: 'n2' }], '2026-11-30', P)).not.toBe(sig)
    expect(baselineSig(nov, [{ activityId: 'n1' }], '2026-11-30', { ...P, maxHr: 185 })).not.toBe(sig)
  })
  it('pickBaseline memakai nilai tersimpan bila cocok, selain itu hitungan baru + simpan', () => {
    const fresh = { ...V, vo2: 42 }
    expect(pickBaseline({ ym: '2026-11', sig, v: V }, '2026-11', sig, fresh)).toEqual({ v: V, save: null })
    expect(pickBaseline({ ym: '2026-11', sig: 'lain', v: V }, '2026-11', sig, fresh)).toEqual({ v: fresh, save: { ym: '2026-11', sig, v: fresh } })
    expect(pickBaseline({ ym: '2026-10', sig, v: V }, '2026-11', sig, fresh).v).toBe(fresh)
    expect(pickBaseline(null, '2026-11', sig, fresh).save).not.toBeNull()
    expect(pickBaseline('rusak', '2026-11', sig, fresh).v).toBe(fresh)
  })
})
