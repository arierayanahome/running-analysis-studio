import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { _setOffsetForTest } from '../../lib/tz'
import type { PlanWorkout } from '../storage/types'
import { afterSend, buildIcs, calendarChanges, calendarEvents, calendarPending, DEFAULT_PREFS, readCalendarState, type CalendarState } from './calendarSend'

const WK = '2027-01-04'
const wo = (id: string, date: string, kind: PlanWorkout['kind'], title: string, km: number | null, o: Partial<PlanWorkout> = {}): PlanWorkout => ({
  id, planId: 'p', week: WK, date, phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: km ? [405, 435] : null, effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned', ...o,
})
const ws = [wo('e', '2027-01-05', 'easy', 'Easy run', 5), wo('s', '2027-01-06', 'strength', 'Strength', null, { strengthTemplateId: 'core' }), wo('l', '2027-01-09', 'long', 'Long run', 8.5, { description: 'Santai; minum, jalan bila perlu' })]
const NOW = Date.parse('2027-01-04T01:00:00Z')
const ev = (list = ws, done: string[] = [], prefs = DEFAULT_PREFS, now = NOW) => calendarEvents(list, new Set(done), prefs, now)
const empty: CalendarState = { prefs: DEFAULT_PREFS, sent: {} }

beforeEach(() => _setOffsetForTest(420))
afterEach(() => _setOffsetForTest(null))

describe('kirim jadwal ke kalender', () => {
  it('jam ikut zona aplikasi, durasi dari pace, pengingat jam 20.00 malam sebelumnya', () => {
    const [e, s] = ev()
    expect(e).toMatchObject({ label: 'Easy run 5 km', detail: 'Target 6:45–7:15 /km', time: '05:30', remindMin: 570 })
    expect(new Date(e!.start).toISOString()).toBe('2027-01-04T22:30:00.000Z')
    expect((e!.end - e!.start) / 60_000).toBe(35)
    expect(s).toMatchObject({ time: '19:00', remindMin: 23 * 60 })
    expect(s!.label).toMatch(/^Strength: Core/)
  })
  it('istirahat, dilewati, selesai, dan yang jamnya sudah lewat tidak dikirim; saran yang dipakai diikuti', () => {
    const list = [
      ...ws,
      wo('r', '2027-01-07', 'easy', 'Easy run', 5, { adjustment: { decision: 'applied', to: 'rest', km: null, reason: '', at: 1 } }),
      wo('k', '2027-01-08', 'easy', 'Easy run', 5, { status: 'skipped' }),
      wo('q', '2027-01-10', 'quality', 'Tempo', 6, { adjustment: { decision: 'applied', to: 'easy', km: 4, reason: '', at: 1 }, description: 'tempo 4 km' }),
    ]
    const out = ev(list, ['e'])
    expect(out.map((x) => x.label)).toEqual([expect.stringMatching(/^Strength/), 'Long run 8,5 km', 'Easy run 4 km'])
    expect(out[2]!.notes).not.toMatch(/tempo/)
    expect(ev(ws, [], DEFAULT_PREFS, Date.parse('2027-01-04T22:31:00Z')).map((x) => x.id)).toEqual(['s', 'l'])
  })
  it('file .ics: karakter khusus aman, baris ≤ 75 byte, pengingat bisa dimatikan', () => {
    const long = ev([wo('x', '2027-01-09', 'long', 'Long run', 8.5, { description: `Santai; minum, ${'é'.repeat(80)}` })])
    const ics = buildIcs(long, NOW)
    expect(ics).toContain('DTSTART:20270108T223000Z\r\n')
    expect(ics).toContain('SUMMARY:Long run 8\\,5 km')
    expect(ics).toContain('TRIGGER:-PT9H30M')
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
    expect(ics.replace(/\r\n /g, '')).toContain(`/km\\nSantai\\; minum\\, ${'é'.repeat(80)}`)
    expect(buildIcs(ev(ws, [], { ...DEFAULT_PREFS, remind: 'none' }), NOW)).not.toContain('VALARM')
    expect(buildIcs(ev(ws, [], { ...DEFAULT_PREFS, remind: 'hour' }), NOW)).toContain('TRIGGER:-PT1H\r\n')
  })
  it('perubahan setelah dikirim: pindah, isi berubah, batal; yang selesai bukan perubahan', () => {
    const st = afterSend(empty, DEFAULT_PREFS, ev(), [], WK)
    const diff = (list: PlanWorkout[], done: string[] = []) => calendarChanges(WK, list, ev(list, done), st.sent, WK).map((c) => [c.id, c.kind])
    expect(diff(ws)).toEqual([])
    expect(diff(ws, ['e'])).toEqual([])
    expect(diff([ws[0]!, ws[1]!, { ...ws[2]!, date: '2027-01-10' }])).toEqual([['l', 'moved']])
    expect(diff([{ ...ws[0]!, distanceKm: 6 }, ws[1]!])).toEqual([['e', 'changed'], ['l', 'gone']])
    const moved = ev([{ ...ws[2]!, date: '2027-01-10' }])
    expect(buildIcs(moved, NOW).match(/UID:.*/)![0]).not.toBe(buildIcs(ev([ws[2]!]), NOW).match(/UID:.*/)![0])
  })
  it('0.11.55: badminton ikut dikirim; batal → tidak jadi; sudah dimainkan bukan perubahan', () => {
    const plan = { days: [3], add: ['2027-01-09'], skip: [] as string[] } // Kamis + Sabtu
    const go = (p = plan, done: string[] = [], now = NOW) => calendarEvents([], new Set(done), DEFAULT_PREFS, now, { weekId: WK, plan: p })
    expect(go().map((e) => [e.id, e.label, e.time, e.remindMin, (e.end - e.start) / 60_000])).toEqual([['badminton-2027-01-07', 'Badminton', '19:00', 23 * 60, 90], ['badminton-2027-01-09', 'Badminton', '19:00', 23 * 60, 90]])
    const st = afterSend(empty, DEFAULT_PREFS, go(), [], WK)
    const diff = (p = plan, done: string[] = [], today = WK) => calendarChanges(WK, [], go(p, done), st.sent, today, p).map((c) => [c.id, c.kind])
    expect(diff()).toEqual([])
    expect(diff(plan, ['badminton-2027-01-07'])).toEqual([])
    expect(diff({ ...plan, skip: ['2027-01-07'] })).toEqual([['badminton-2027-01-07', 'gone']])
    expect(calendarPending([], new Set(), st, WK, NOW, { ...plan, add: [] }).map((x) => x.changes.map((c) => c.id))).toEqual([['badminton-2027-01-09']])
    expect(readCalendarState({ prefs: { run: '05:00' } }).prefs).toEqual({ ...DEFAULT_PREFS, run: '05:00' })
  })
  it('0.11.52: pengingat mencakup semua minggu yang pernah dikirim + sesi tambahan; minggu yang belum dikirim tidak', () => {
    const NEXT = '2027-01-11'
    const n = wo('n', '2027-01-12', 'easy', 'Easy run', 5, { week: NEXT })
    const st = afterSend(empty, DEFAULT_PREFS, ev([...ws, n]), [], WK)
    const pend = (list: PlanWorkout[], state = st, today = WK) => calendarPending(list, new Set(), state, today, NOW).map((x) => [x.week, x.changes.map((c) => c.kind), x.added.map((e) => e.id)])
    expect(pend([...ws, n])).toEqual([])
    expect(pend([...ws, { ...n, date: '2027-01-14' }])).toEqual([[NEXT, ['moved'], []]])
    expect(pend([...ws, n, wo('a', '2027-01-08', 'easy', 'Easy run', 4, { added: true }), wo('b', '2027-01-07', 'easy', 'Easy run', 4)])).toEqual([[WK, [], ['a']]])
    expect(pend([{ ...ws[0]!, distanceKm: 3 }], empty)).toEqual([])
    expect(pend([...ws, n].map((w) => ({ ...w, distanceKm: 3 })), st, '2027-01-20')).toEqual([])
  })
  it('catatan: yang batal dibuang, yang lama dirapikan; data rusak → bawaan', () => {
    const st = afterSend({ ...empty, sent: { tua: { week: '2026-12-07', date: '2026-12-08', label: 'x', sig: 'x' }, g: { week: WK, date: '2027-01-08', label: 'x', sig: 'x' } } }, DEFAULT_PREFS, ev(), ['g'], WK)
    expect(Object.keys(st.sent).sort()).toEqual(['e', 'l', 's'])
    expect(readCalendarState(st)).toEqual(st)
    expect(readCalendarState({ prefs: { run: '99:99', remind: 'x' }, sent: { a: null } })).toEqual(empty)
    expect(readCalendarState(null)).toEqual(empty)
  })
})
