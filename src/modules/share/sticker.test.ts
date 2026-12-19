import { describe, expect, it } from 'vitest'
import { availableKeys, splitHeights, statItems, stickerFileName, stickerHeight, templateAvailable, type StickerStats } from './sticker'

const S: StickerStats = { date: '2026-12-22', title: 'Easy run', km: 5, sec: 2100, paceSec: 420, avgHr: 138, cad: { avg: 168, max: 182 }, eleGain: 24, zones: null, splits: null, race: null }

describe('10T stiker', () => {
  it('statistik terpilih urut tetap; yang tidak ada data tidak digambar', () => {
    expect(statItems(S, ['time', 'km', 'pace']).map((x) => `${x.label} ${x.value} ${x.unit}`.trim())).toEqual(['Jarak 5 km', 'Pace 7:00 /km', 'Waktu 35:00'])
    const noHr = { ...S, avgHr: null, cad: null }
    expect(statItems(noHr, ['km', 'hr', 'cad']).map((x) => x.key)).toEqual(['km'])
    expect(availableKeys(noHr)).toEqual(['km', 'pace', 'time', 'ele'])
  })
  it('template butuh datanya: lomba, zona, split', () => {
    expect(templateAvailable('stack', S)).toBe(true)
    expect(templateAvailable('race', S)).toBe(false)
    expect(templateAvailable('zones', S)).toBe(false)
    expect(templateAvailable('splits', { ...S, splits: [420, 410] })).toBe(true)
    expect(templateAvailable('race', { ...S, race: { name: 'BTN 5K', daysLeft: 26, targetSec: 1800 } })).toBe(true)
  })
  it('split: lebih cepat = lebih tinggi, 0,35–1', () => {
    const h = splitHeights([420, 400, 440])
    expect(h[1]).toBeGreaterThan(h[0]!)
    expect(h[0]).toBeGreaterThan(h[2]!)
    expect(Math.min(...h)).toBeGreaterThanOrEqual(0.35)
    expect(Math.max(...h)).toBeLessThanOrEqual(1)
  })
  it('tinggi kanvas & nama file', () => {
    const o = { template: 'stack' as const, keys: ['km', 'pace', 'time'] as const, color: 'white' as const, showTitle: false }
    expect(stickerHeight(S, o)).toBe(64 * 2 + 3 * 210 + 70)
    expect(stickerHeight(S, { ...o, showTitle: true })).toBe(64 * 2 + 90 + 3 * 210 + 70)
    expect(stickerFileName(S, 'race')).toBe('lari-2026-12-22-road-to-40.png')
  })
})
