import { beforeAll, describe, expect, it } from 'vitest'
import { _setOffsetForTest } from '../../lib/tz'
import { isGenericRunName, runDisplayName } from './displayName'

// 2026-12-12 06:15 waktu lokal perangkat
const morning = new Date(2026, 11, 12, 6, 15).getTime()
const evening = new Date(2026, 11, 12, 19, 5).getTime()
const base = { sportRaw: 'Run', startTime: morning, distanceKm: 5.04 }


// tes lama memakai jam lokal perangkat (zona 'Ikuti HP'); zona tetap diuji di tz.test.ts
beforeAll(() => _setOffsetForTest(null))
describe('isGenericRunName', () => {
  it.each(['Lari 2026-12-12', '20261212_061500', 'Morning Run', 'Run', '', 'Outdoor Run 12/12/2026', 'zepp-2026-12-12T06:15:00Z'])('generik: %s', (n) => {
    expect(isGenericRunName(n, 'Run')).toBe(true)
  })
  it.each(['Treadmill TCX', 'Indoor Run', 'Bandung Marathon', 'Lari bareng komunitas', 'Pocari 10K', 'Tempo 3x2 km'])('nama sendiri: %s', (n) => {
    expect(isGenericRunName(n, 'Run')).toBe(false)
  })
})

describe('runDisplayName', () => {
  it('nama generik → jenis + waktu + km', () => {
    expect(runDisplayName({ ...base, name: 'Lari 2026-12-12' })).toBe('Lari pagi · 5 km')
    expect(runDisplayName({ ...base, name: 'Lari 2026-12-12', runType: { type: 'easy', confirmedAt: 1 } })).toBe('Easy run pagi · 5 km')
    expect(runDisplayName({ ...base, name: 'Evening Run', startTime: evening, distanceKm: 12.36, runType: { type: 'long', confirmedAt: 1 } })).toBe('Long run malam · 12,4 km')
    expect(runDisplayName({ ...base, name: 'x', distanceKm: null, sportRaw: 'x', runType: { type: 'race', confirmedAt: 1 } })).toBe('Lomba pagi')
  })
  it('nama yang ditulis sendiri tidak diganti', () => {
    expect(runDisplayName({ ...base, name: 'Pocari 10K' })).toBe('Pocari 10K')
  })
})
