import { describe, expect, it } from 'vitest'
import type { RunLoad } from '../load/load'
import type { Zones } from '../physio/physio'
import type { ActivityStream, RunType } from '../storage/types'
import type { TypeSource } from '../streams/recap'
import { monthCalendar } from './calendar'
import { dayIntensities, hrNoteOf, type IntensityInput } from './intensity'

const zones: Zones = { method: 'hrmax', bounds: [114, 133, 152, 171] } // maks 190: Z4 ≥ 152
/** stream 1 dtk/titik: `hrFor(i)` → HR, semua bergerak */
const stream = (id: string, sec: number, hrFor: (i: number) => number | null): ActivityStream =>
  ({ activityId: id, version: 1, source: 'gpx', fileName: 'x.gpx', startTime: 0, t: Array.from({ length: sec }, (_, i) => i), d: Array.from({ length: sec }, (_, i) => i * 3), moving: Array(sec).fill(true), ele: null, hr: Array.from({ length: sec }, (_, i) => hrFor(i)), cad: null, quality: {} }) as unknown as ActivityStream
const base = (over: Partial<IntensityInput> = {}): IntensityInput => ({ activities: [], types: new Map(), zones, maxHr: 190, reliable: true, streams: new Map(), loads: [], today: '2026-12-18', ...over })
const types = (e: [string, RunType, TypeSource][]) => new Map(e.map(([id, type, source]) => [id, { type, source }]))
const load = (date: string, l: number, method: RunLoad['method'] = 'hr'): RunLoad => ({ activityId: `l-${date}`, date, load: l, method })

describe('9D tanda intensitas kalender', () => {
  it('jenis lari keras: dikonfirmasi = tinggi, saran GPX = sedang; easy tidak ditandai', () => {
    const m = dayIntensities(base({ activities: [{ id: 'a', date: '2026-12-10', avgHr: null }, { id: 'b', date: '2026-12-11', avgHr: null }, { id: 'c', date: '2026-12-12', avgHr: null }], types: types([['a', 'interval', 'confirmed'], ['b', 'tempo', 'suggested'], ['c', 'easy', 'confirmed']]) }))
    expect(m.get('2026-12-10')).toMatchObject({ mark: 'hard', confidence: 'high' })
    expect(m.get('2026-12-11')).toMatchObject({ mark: 'hard', confidence: 'medium' })
    expect(m.has('2026-12-12')).toBe(false)
  })
  it('rekaman HR: ≥ 20 menit di Z4–Z5 → keras; 19 menit tidak; cakupan HR < 60% tidak dipakai', () => {
    const hard = stream('h', 3000, (i) => (i < 1300 ? 160 : 130)) // ±21,7 mnt Z4
    const soft = stream('s', 3000, (i) => (i < 1140 ? 160 : 130)) // 19 mnt
    const sparse = stream('p', 3000, (i) => (i < 1500 ? 175 : null)) // cakupan 50%
    const m = dayIntensities(base({ activities: [{ id: 'h', date: '2026-12-01', avgHr: null }, { id: 's', date: '2026-12-02', avgHr: null }, { id: 'p', date: '2026-12-03', avgHr: 175 }], streams: new Map([['h', hard], ['s', soft], ['p', sparse]]) }))
    expect(m.get('2026-12-01')?.reasons[0]).toMatchObject({ kind: 'hr', min: 22, confidence: 'high' })
    expect(m.has('2026-12-02')).toBe(false)
    // cakupan kurang → jatuh ke HR rata-rata (Z5)
    expect(m.get('2026-12-03')?.reasons[0]).toMatchObject({ kind: 'avgHr', zone: 5, confidence: 'medium' })
  })
  it('zona perkiraan (tidak andal) → HR jadi keyakinan sedang; tanpa zona → aturan HR mati', () => {
    const s = stream('h', 2400, () => 165)
    const input = { activities: [{ id: 'h', date: '2026-12-01', avgHr: 165 }], streams: new Map([['h', s]]) }
    expect(dayIntensities(base({ ...input, reliable: false })).get('2026-12-01')?.confidence).toBe('medium')
    expect(dayIntensities(base({ ...input, zones: null })).size).toBe(0)
  })
  it('HR rata-rata Strava: Z4+ keras, Z3 tidak', () => {
    const m = dayIntensities(base({ activities: [{ id: 'a', date: '2026-12-05', avgHr: 155 }, { id: 'b', date: '2026-12-06', avgHr: 150 }] }))
    expect(m.get('2026-12-05')?.reasons[0]).toMatchObject({ kind: 'avgHr', zone: 4 })
    expect(m.has('2026-12-06')).toBe(false)
  })
  it('beban besar: ≥ 1,5× rata-rata 28 hari, butuh ≥ 4 hari pembanding, asumsi tidak ditandai', () => {
    const prev = ['2026-11-20', '2026-11-23', '2026-11-26', '2026-11-29'].map((d) => load(d, 100))
    const m = dayIntensities(base({ loads: [...prev, load('2026-12-01', 160), load('2026-12-02', 140), load('2026-12-03', 300, 'assumed')] }))
    expect(m.get('2026-12-01')).toMatchObject({ mark: 'big', confidence: 'medium' })
    expect(m.get('2026-12-01')?.reasons[0]).toMatchObject({ kind: 'load', load: 160, avg: 100, ratio: 1.6 })
    expect(m.has('2026-12-02')).toBe(false)
    expect(m.has('2026-12-03')).toBe(false)
    // hanya 3 hari pembanding
    expect(dayIntensities(base({ loads: [...prev.slice(1), load('2026-12-01', 400)] })).has('2026-12-01')).toBe(false)
  })
  it('keras + beban besar di hari yang sama → keras dengan dua alasan; hari depan diabaikan', () => {
    const prev = ['2026-11-20', '2026-11-23', '2026-11-26', '2026-11-29'].map((d) => load(d, 100))
    const m = dayIntensities(base({ activities: [{ id: 'a', date: '2026-12-01', avgHr: null }, { id: 'f', date: '2026-12-20', avgHr: null }], types: types([['a', 'race', 'confirmed'], ['f', 'interval', 'confirmed']]), loads: [...prev, load('2026-12-01', 200)] }))
    expect(m.get('2026-12-01')?.mark).toBe('hard')
    expect(m.get('2026-12-01')?.reasons.map((r) => r.kind)).toEqual(['type', 'load'])
    expect(m.has('2026-12-20')).toBe(false)
  })
  it('kalender: tanda hanya di hari lari + hitungan', () => {
    const intensity = new Map([['2026-12-10', { date: '2026-12-10', mark: 'hard' as const, reasons: [], confidence: 'high' as const }], ['2026-12-11', { date: '2026-12-11', mark: 'big' as const, reasons: [], confidence: 'medium' as const }]])
    const cal = monthCalendar('2026-12', { activities: [{ date: '2026-12-10' }], strength: [], cross: [{ date: '2026-12-11' }], workouts: [], intensity }, '2026-12-18')
    expect(cal.days[9]!.mark).toBe('hard')
    expect(cal.days[10]!.mark).toBeNull()
    expect(cal.marks).toEqual({ hard: 1, big: 0 })
  })
})

describe('10L pilihan jenis lari pengguna vs aturan HR', () => {
  const hard = stream('h', 3000, (i) => (i < 1440 ? 160 : 130)) // 24 mnt Z4
  const acts = [{ id: 'h', date: '2026-12-17', avgHr: null }]
  it('dikonfirmasi Easy → HR tidak menandai keras, jadi catatan', () => {
    const input = base({ activities: acts, streams: new Map([['h', hard]]), types: types([['h', 'easy', 'confirmed']]) })
    expect(dayIntensities(input).has('2026-12-17')).toBe(false)
    expect(hrNoteOf(acts[0]!, input)).toMatchObject({ kind: 'hr', min: 24 })
  })
  it('saran Fartlek (belum dikonfirmasi) → tetap keras; tanpa catatan', () => {
    const input = base({ activities: acts, streams: new Map([['h', hard]]), types: types([['h', 'fartlek', 'suggested']]) })
    expect(dayIntensities(input).get('2026-12-17')).toMatchObject({ mark: 'hard' })
    expect(hrNoteOf(acts[0]!, input)).toBeNull()
  })
  it('dikonfirmasi Tempo → keras keyakinan tinggi; "Lainnya" tidak mengalahkan HR', () => {
    expect(dayIntensities(base({ activities: acts, streams: new Map([['h', hard]]), types: types([['h', 'tempo', 'confirmed']]) })).get('2026-12-17')).toMatchObject({ mark: 'hard', confidence: 'high' })
    expect(dayIntensities(base({ activities: acts, streams: new Map([['h', hard]]), types: types([['h', 'other', 'confirmed']]) })).get('2026-12-17')).toMatchObject({ mark: 'hard' })
  })
  it('dikonfirmasi Easy tetap bisa "beban besar" (soal jumlah)', () => {
    const loads = [load('2026-12-01', 50), load('2026-12-05', 50), load('2026-12-09', 50), load('2026-12-13', 50), { ...load('2026-12-17', 120), activityId: 'h' }]
    const m = dayIntensities(base({ activities: acts, streams: new Map([['h', hard]]), types: types([['h', 'easy', 'confirmed']]), loads }))
    expect(m.get('2026-12-17')).toMatchObject({ mark: 'big' })
  })
})

