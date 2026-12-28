import { describe, expect, it } from 'vitest'
import type { Activity, RunType } from '../storage/types'
import { canUsePersonal, heatEffect, heatPace, heatPct, pctText, validDailyHeat, validHeatPersonal, validRunHeat, withDailyHeat } from './heat'
import { validActivity } from '../backup/backup'

const TODAY = '2026-12-28'
let n = 0
/** lari sintetis: pace dtk/km, HR rata-rata, suhu */
const run = (pace: number, hr: number, heat: Activity['heat'], over: Partial<Activity> = {}): Activity => ({
  id: `act-${String(++n).padStart(4, '0')}`, source: 'gpx', dedupeKey: `k${n}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: 1, date: '2026-12-10',
  distanceKm: 8, movingSec: pace * 8, elapsedSec: pace * 8, elevationGainM: 5, avgHr: hr, maxHr: hr + 10, importedAt: 1, heat, ...over,
})
const typesOf = (as: Activity[], t: RunType = 'easy') => new Map(as.map((a) => [a.id, t]))

describe('0.11.7: kelonggaran panas', () => {
  it('patokan umum = rencana lomba; angka pribadi hanya 27–29 & ≥ 30', () => {
    expect(heatPct(2, null)).toEqual({ pct: 0.03, source: 'general' })
    expect(heatPct(2, { '2': 0.029 })).toEqual({ pct: 0.029, source: 'personal' })
    expect(heatPct(1, { '2': 0.029 })).toEqual({ pct: 0.015, source: 'general' })
    expect(heatPct(0, null).pct).toBe(0)
  })

  it('rentang pace dilonggarkan & dibulatkan (mockup: tempo 5:17–5:27 → 5:27–5:37, interval +5% → 5:14–5:22)', () => {
    expect(heatPace([317, 327], 0.03)).toEqual([327, 337])
    expect(heatPace([299, 307], 0.05)).toEqual([314, 322])
    expect(pctText(0.029)).toBe('+2,9%')
  })

  it('suhu harian: hanya 14 hari terakhir, null menghapus', () => {
    const m = withDailyHeat({ '2026-12-01': 2, '2026-12-27': 1 }, TODAY, 2)
    expect(m).toEqual({ '2026-12-27': 1, [TODAY]: 2 })
    expect(withDailyHeat(m, TODAY, null)).toEqual({ '2026-12-27': 1 })
    expect(validDailyHeat(m)).toBe(true)
    expect(validDailyHeat({ x: 2 })).toBe(false)
  })

  it('validasi: suhu lari & angka pribadi (ikut cadangan)', () => {
    expect([0, 3, 'rain'].every(validRunHeat)).toBe(true)
    expect(validRunHeat(4)).toBe(false)
    expect(validActivity(run(380, 145, 2))).toBe(true)
    expect(validActivity({ ...run(380, 145, 2), heat: 'panas' })).toBe(false)
    expect(validHeatPersonal({ '2': 0.029 })).toBe(true)
    expect(validHeatPersonal({ '1': 0.02 })).toBe(false)
    expect(validHeatPersonal({ '3': 0.5 })).toBe(false)
  })
})

describe('0.11.7: pengaruh panas dari data sendiri', () => {
  it('≥ 5 lari per kelompok di pita HR yang sama → selisih & keyakinan Sedang', () => {
    const cool = [378, 380, 381, 382, 385].map((p, i) => run(p, 144 + (i % 3), i % 2 ? 0 : 1))
    const warm = [390, 391, 392, 393, 395].map((p, i) => run(p, 145 + (i % 2), 2))
    const far = run(330, 170, 2) // di luar pita HR → tidak dihitung
    const all = [...cool, ...warm, far]
    const e = heatEffect(all, typesOf(all), TODAY)
    expect(e.band).toEqual([140, 150])
    expect(e.base).toEqual({ n: 5, pace: 381 })
    expect(e.groups['2']).toMatchObject({ n: 5, pace: 392, sec: 11, pct: 0.029, confidence: 'medium' })
    expect(canUsePersonal(e.groups['2'])).toBe(true)
    expect(e.groups['3']).toMatchObject({ n: 0, pct: null, confidence: null })
  })

  it('kurang dari 5 lari → tidak dihitung; tempo, hujan, tanpa HR & lari lama diabaikan', () => {
    const cool = [380, 381, 382].map((p) => run(p, 145, 1))
    const warm = [run(392, 145, 2)]
    const ignored = [run(300, 145, 2), run(390, 145, 'rain'), run(390, 145, 2, { avgHr: null }), run(390, 145, 2, { date: '2026-09-01' })]
    const types = new Map([...typesOf([...cool, ...warm, ...ignored.slice(1)]), [ignored[0]!.id, 'tempo' as RunType]])
    const e = heatEffect([...cool, ...warm, ...ignored], types, TODAY)
    expect(e.tagged).toBe(4)
    expect(e.groups['2']).toMatchObject({ n: 1, pct: null, confidence: null })
    expect(canUsePersonal(e.groups['2'])).toBe(false)
  })

  it('tanpa lari bertanda suhu → kosong', () => {
    const e = heatEffect([run(380, 145, undefined)], typesOf([run(380, 145, undefined)]), TODAY)
    expect(e).toMatchObject({ band: null, tagged: 0, base: { n: 0, pace: null } })
  })
})
