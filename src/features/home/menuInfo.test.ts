import { describe, expect, it } from 'vitest'
import type { Insight } from '../../modules/insights'
import type { ReadinessSummary } from '../../modules/readiness'
import type { WidgetSummary } from '../../modules/widget'
import { insightLine, petaLine, progressLine, readinessLine } from './menuInfo'

const metric = (key: string, value: number | null) => ({ key, label: key, value, baseline: null, n: 0, delta: null, deltaPct: null, unusual: false })
const rs = (hasMorning: boolean, m: [string, number | null][]) => ({ checkin: null, hasMorning, metrics: m.map(([k, v]) => metric(k, v)), status: null }) as unknown as ReadinessSummary
const ws = (months: [string, number][], prevToDate: number | null) => ({ months: months.map(([ym, km]) => ({ ym, km, hr: null })), prevToDate }) as unknown as WidgetSummary

describe('menu header: baris kecil', () => {
  it('kesiapan: angka pagi apa adanya', () => {
    expect(readinessLine(rs(false, []))).toBe('Isi angka pagi dari jam / Zepp')
    expect(readinessLine(rs(true, [['sleep', 7.25], ['hrv', 48.4], ['rhr', 55]]))).toBe('Tidur 7,3 jam · HRV 48 ms')
    expect(readinessLine(rs(true, [['sleep', null], ['hrv', null], ['rhr', 55]]))).toBe('RHR 55')
    expect(readinessLine(rs(true, [['sleep', null], ['hrv', null], ['rhr', null]]))).toBeNull()
  })
  it('insight (15A): judul yang perlu perhatian; pengingat setup tidak dihitung', () => {
    const i = (id: string, tone: Insight['tone'], title = id) => ({ id, tone, title }) as Insight
    expect(insightLine([i('a', 'warn', 'Volume naik'), i('b', 'info'), i('c', 'warn', 'Sesi berat')], true)).toBe('Volume naik · Sesi berat')
    expect(insightLine([i('b', 'info'), i('d', 'ok')], true)).toBe('2 info')
    expect(insightLine([i('backup', 'info'), i('parq-none', 'info')], true)).toBeNull()
    expect(insightLine([i('checkup-none', 'info')], false)).toBe('Muncul setelah import lari')
    expect(insightLine([], true)).toBeNull()
  })
  it('progres: bulan ini vs bulan lalu s.d. tanggal sama', () => {
    expect(progressLine(ws([['2026-11', 90], ['2026-12', 84]], 75))).toBe('Des 84 km · +12% vs Nov')
    expect(progressLine(ws([['2026-11', 90], ['2026-12', 60]], 75))).toBe('Des 60 km · −20% vs Nov')
    expect(progressLine(ws([['2026-11', 0], ['2026-12', 20]], null))).toBe('Des 20 km')
    expect(progressLine(ws([['2026-11', 0], ['2026-12', 0]], null))).toBeNull()
    expect(progressLine(null)).toBeNull()
  })
  it('peta: 12 minggu + titik minggu ini', () => {
    const p = petaLine([{ date: '2026-12-14', distanceKm: 5 }, { date: '2026-12-16', distanceKm: 6 }, { date: '2026-12-16', distanceKm: 2 }, { date: '2026-11-01', distanceKm: 10 }], '2026-12-19')!
    expect(p.title).toBe('12 minggu · 3 hari lari')
    expect(p.week).toEqual([true, false, true, false, false, false, null])
    expect(p.weekCount).toBe(2)
    expect(petaLine([], '2026-12-19')).toBeNull()
  })
})
