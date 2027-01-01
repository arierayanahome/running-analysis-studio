import { describe, expect, it } from 'vitest'
import type { Activity, PlanWorkout } from '../storage/types'
import { runSummary, type RunSummaryInput } from './runSummary'

const WK = '2026-12-14'
const wo = (id: string, date: string, kind: PlanWorkout['kind'], title: string, km: number | null, o: Partial<PlanWorkout> = {}): PlanWorkout => ({
  id, planId: 'p', week: WK, date, phase: 'base', kind, title, distanceKm: km, durationMin: null, paceSec: [420, 450], effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...o,
})
const run = (km: number, pace: number, o: Partial<Activity> = {}): Activity => ({
  id: 'a', source: 'gpx', dedupeKey: 'a', name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${o.date ?? '2026-12-17'}T06:00:00+07:00`), date: '2026-12-17', distanceKm: km, movingSec: km * pace, elapsedSec: km * pace, elevationGainM: 0, avgHr: 130, maxHr: 150, importedAt: 1, ...o,
})
const easy = wo('e', '2026-12-17', 'easy', 'Easy run', 5)
const long = wo('l', '2026-12-19', 'long', 'Long run', 8)
const sum = (a: Activity, o: Partial<RunSummaryInput> = {}) =>
  runSummary({ activity: a, activities: [a], workouts: [easy, long], strength: [], zones: { bounds: [120, 140, 155, 170], reliable: true }, rpe: 4, pain: false, heatPersonal: null, today: '2026-12-17', ...o })
const note = (s: ReturnType<typeof sum>, k: string) => s!.rows.find((r) => r.key === k)

describe('ringkasan setelah lari', () => {
  it('sesuai rencana', () => {
    const s = sum(run(5, 430))!
    expect(s.headline).toBe('Pas 5 km, pace masuk target, HR tetap di Z2.')
    expect(s.rows.map((r) => r.tone)).toEqual(['ok', 'ok', 'ok', 'ok'])
    expect(s.next).toEqual({ day: 'Sabtu', label: 'Long run 8 km', text: 'Lanjut sesuai jadwal.' })
  })
  it('lewat jarak + HR tinggi (contoh mockup)', () => {
    const s = sum(run(6, 430, { avgHr: 146 }))!
    expect(s.headline).toBe('Lewat 1 km dari rencana, dan HR naik ke Z3 padahal ini easy run.')
    expect(note(s, 'km')).toMatchObject({ value: '6 dari 5 km', note: '+1 km', tone: 'warn' })
    expect(s.next!.text).toBe('Mulai pelan dan jaga HR di zona target, jangan tambah jarak lagi.')
  })
  it('batas 10%: 5,5 dari 5 km belum dianggap lewat, 4,5 belum dianggap kurang', () => {
    expect(note(sum(run(5.5, 430)), 'km')).toMatchObject({ note: '+0,5 km', tone: 'info' })
    expect(sum(run(5.6, 430))!.headline).toMatch(/^Lewat 0,6 km/)
    expect(note(sum(run(4.5, 430)), 'km')!.tone).toBe('info')
    const s = sum(run(4, 430))!
    expect(s.headline).toBe('Berhenti di 4 dari 5 km.')
    expect(s.next!.text).toBe('Kekurangan jaraknya tidak perlu diganti.')
  })
  it('terlalu cepat; lambat karena panas dianggap wajar, lambat tanpa panas tidak', () => {
    expect(sum(run(5, 400))!.headline).toBe('Jarak pas, tapi 20 dtk /km lebih cepat dari target.')
    const hot = sum(run(5, 465, { heat: 3 }))!
    expect(hot.headline).toBe('Pas 5 km, pace 15 dtk /km lebih lambat tapi wajar di ≥ 30°C, HR tetap di Z2.')
    expect(note(sum(run(5, 465)), 'pace')).toMatchObject({ note: '15 dtk lebih lambat', tone: 'warn' })
    // sensor suhu jam tidak dipakai sebagai alasan panas
    expect(note(sum(run(5, 465, { heatAuto: { level: 3, tempC: 33, source: 'watch' } })), 'pace')!.tone).toBe('warn')
  })
  it('data kosong disebut, zona perkiraan tidak dipakai menilai', () => {
    const s = sum(run(5, 430, { avgHr: null }), { rpe: null })!
    expect(s.headline).toBe('Pas 5 km, pace masuk target. HR tidak terekam.')
    expect(note(s, 'rpe')!.note).toBe('belum diisi')
    const z = sum(run(5, 430, { avgHr: 160 }), { zones: { bounds: [120, 140, 155, 170], reliable: false } })!
    expect(note(z, 'hr')).toMatchObject({ note: 'zona masih perkiraan', tone: 'info' })
    expect(z.headline).not.toMatch(/HR/)
    expect(note(z, 'hr')!.value).toBe('160 bpm')
    const prog = sum(run(5, 430, { avgHr: 160 }), { workouts: [{ ...easy, hrBpm: [120, 139] }, long], zones: { bounds: [120, 140, 155, 170], reliable: false } })!
    expect(prog.headline).toBe('Jarak pas, tapi HR di atas target padahal ini easy run.')
  })
  it('tempo/interval: rata-rata tidak dinilai', () => {
    const s = sum(run(5, 500, { avgHr: 160 }), { workouts: [{ ...easy, kind: 'quality', title: 'Tempo', paceSec: [330, 345] }, long], rpe: 7 })!
    expect(s.headline).toBe('Pas 5 km.')
    expect(note(s, 'pace')!.note).toBe('termasuk pemanasan')
    expect(note(s, 'rpe')!.note).toBe('✓ sesuai target')
  })
  it('nyeri & RPE tinggi mengubah pesan berikutnya', () => {
    expect(sum(run(5, 430), { pain: true })!.next!.text).toMatch(/nyeri/)
    const s = sum(run(5, 430), { rpe: 7, workouts: [easy, { ...long, kind: 'quality', title: 'Tempo' }] })!
    expect(s.headline).toBe('Jarak pas, tapi terasa berat (RPE 7).')
    expect(s.next!.text).toMatch(/ganti dulu jadi easy run/)
  })
  it('di luar jadwal, tanpa program, lari lama, lomba', () => {
    const off = sum(run(5, 430, { date: '2026-12-15' }), { today: '2026-12-15', workouts: [long] })!
    expect(off).toMatchObject({ planned: false, headline: 'Lari di luar jadwal: 5 km dalam 35:50.' })
    expect(sum(run(5, 430), { workouts: [] })).toMatchObject({ headline: 'Lari 5 km dalam 35:50.', next: null })
    expect(sum(run(5, 430, { date: '2026-12-01' }), { workouts: [long] })).toBeNull()
    expect(sum(run(5, 430), { workouts: [{ ...easy, kind: 'race' }] })).toBeNull()
  })
  it('sesi lama tetap dibandingkan, tanpa pesan sesi berikutnya', () => {
    expect(sum(run(5, 430), { today: '2026-12-25' })).toMatchObject({ planned: true, next: null })
  })
  it('sesi dijadikan istirahat = di luar jadwal; saran jadi lebih pendek diikuti; dua lari digabung; lintas hari', () => {
    const at = { reason: '', at: 1, decision: 'applied' as const }
    expect(sum(run(5, 430), { workouts: [{ ...easy, adjustment: { ...at, to: 'rest', km: null } }, long] })!.planned).toBe(false)
    expect(sum(run(3, 430), { workouts: [{ ...easy, adjustment: { ...at, to: 'shorten', km: 3 } }, long] })!.headline).toMatch(/^Pas 3 km/)
    const b = run(2, 430, { id: 'b' })
    expect(note(sum(run(3, 430), { activities: [run(3, 430), b] }), 'km')!.value).toBe('5 dari 5 km')
    expect(sum(run(5, 430, { date: '2026-12-16' }), { today: '2026-12-16' })).toMatchObject({ planned: true, title: 'Easy run', next: { label: 'Long run 8 km' } })
  })
})
