import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { readinessSummary } from './readiness'
import { monthCalendar, runTotals, shiftMonth } from '../calendar/calendar'
import { raceTiles } from '../insights/tiles'
import { emptyCheckin, formatSleep, parseSleep, toCheckinForm, validateCheckin, validCheckinRow } from '../checkin/checkin'
import { addManualCross, listCross, saveCrossInputs, validateManualCross, validCrossRow } from '../cross/cross'
import { parseStravaCsv } from '../activities/parse'
import { cleanName, greeting, initialsOf, validProfileName } from '../profile/profile'
import { StudioDB } from '../storage/db'
import type { Activity, Checkin } from '../storage/types'

const ci = (date: string, o: Partial<Checkin> = {}): Checkin => ({ id: `checkin-${date}`, date, sleepHours: null, sleepQuality: null, fatigue: null, soreness: null, pain: [], notes: '', createdAt: 1, updatedAt: 1, ...o })
const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`

describe('check-in Zepp', () => {
  it('jam tidur h:mm & desimal; kolom Zepp divalidasi', () => {
    expect(parseSleep('6:18')).toBeCloseTo(6.3)
    expect(parseSleep('06:18')).toBeCloseTo(6.3)
    expect(parseSleep('6,5')).toBe(6.5)
    expect(Number.isNaN(parseSleep('6:75'))).toBe(true)
    expect(formatSleep(6.3)).toBe('6:18')
    const r = validateCheckin({ ...emptyCheckin(), sleepHours: '06:18', hrv: '45', rhr: '58', zeppFatigue: '43', zeppFitness: '47' })
    expect('value' in r).toBe(true)
    if ('value' in r) {
      expect(r.value.sleepHours).toBeCloseTo(6.3)
      expect([r.value.hrv, r.value.rhr, r.value.zeppFatigue, r.value.zeppFitness]).toEqual([45, 58, 43, 47])
      const row = { ...r.value, id: 'checkin-2026-12-17', date: '2026-12-17', createdAt: 1, updatedAt: 1 }
      expect(validCheckinRow(row)).toBe(true)
      expect(toCheckinForm(row).sleepHours).toBe('6:18')
    }
    // hanya angka Zepp sudah cukup untuk disimpan
    expect('value' in validateCheckin({ ...emptyCheckin(), hrv: '45' })).toBe(true)
    const bad = validateCheckin({ ...emptyCheckin(), rhr: '300', zeppFatigue: '-1' })
    expect('errors' in bad && bad.errors.rhr && bad.errors.zeppFatigue).toBeTruthy()
    expect(validCheckinRow({ ...ci('2026-12-17'), rhr: 999 })).toBe(false)
    // baris lama tanpa kolom Zepp tetap sah
    expect(validCheckinRow(ci('2026-12-17', { fatigue: 3 }))).toBe(true)
  })
})

describe('kesiapan pagi', () => {
  const base = Array.from({ length: 7 }, (_, i) => ci(day(10 + i), { sleepHours: 7, hrv: 50, rhr: 54, zeppFatigue: 40, zeppFitness: 46 }))

  it('tanpa check-in hari ini → tidak ada status', () => {
    const r = readinessSummary(base, day(17))
    expect(r.hasMorning).toBe(false)
    expect(r.status).toBeNull()
  })

  it('baseline < 5 hari → tren belum ditampilkan, keyakinan rendah', () => {
    const r = readinessSummary([...base.slice(4), ci(day(17), { hrv: 40, rhr: 60 })], day(17))
    expect(r.metrics.find((m) => m.key === 'hrv')!.delta).toBeNull()
    expect(r.status?.confidence).toBe('low')
    expect(r.status?.text).toMatch(/3\/5/)
  })

  it('RHR naik ≥ 5 & HRV turun ≥ 15 % → warn dua hal; tanpa skor gabungan', () => {
    const r = readinessSummary([...base, ci(day(17), { sleepHours: 6.9, hrv: 41, rhr: 60, zeppFatigue: 43, zeppFitness: 47 })], day(17))
    const m = Object.fromEntries(r.metrics.map((x) => [x.key, x]))
    expect(m.rhr!.delta).toBe(6)
    expect(m.hrv!.deltaPct).toBe(-18)
    expect(m.rhr!.unusual && m.hrv!.unusual).toBe(true)
    expect(m.sleep!.unusual).toBe(false)
    expect(m.zeppFatigue!.unusual).toBe(false)
    expect(r.status).toMatchObject({ tone: 'warn', confidence: 'high' })
    expect(r.status!.text).toMatch(/HRV turun & RHR naik|RHR naik & HRV turun/)
    expect(Object.keys(r)).not.toContain('score')
  })

  it('dalam kisaran biasa → ok; 6 hari baseline → keyakinan sedang', () => {
    const r = readinessSummary([...base.slice(1), ci(day(17), { sleepHours: 7.2, hrv: 49, rhr: 55 })], day(17))
    expect(r.status).toMatchObject({ tone: 'ok', confidence: 'medium' })
    expect(r.status!.text).toBe('Tidur, HRV & RHR dalam kisaran biasanya.')
  })

  it('tidur lebih pendek ≥ 45 menit → satu peringatan', () => {
    const r = readinessSummary([...base, ci(day(17), { sleepHours: 6.2 })], day(17))
    expect(r.status!.text).toMatch(/^Tidur lebih pendek/)
  })
})

describe('kalender titik & total', () => {
  const acts = [{ date: day(1) }, { date: day(3) }, { date: day(3) }]
  it('titik per jenis, terbelah bila dua jenis; rencana hanya hari ini/ke depan', () => {
    const cal = monthCalendar('2026-12', { activities: acts, strength: [{ date: day(3), finishedAt: 1 }, { date: day(5), finishedAt: null }], cross: [{ date: day(4) }], workouts: [{ date: day(2), status: 'planned' }, { date: day(19), status: 'planned' }, { date: day(20), status: 'skipped' }] }, day(17))
    expect(cal.lead).toBe(1) // 1 Des 2026 = Selasa
    expect(cal.days).toHaveLength(31)
    expect(cal.days[2]!.kinds).toEqual(['run', 'strength'])
    expect(cal.days[3]!.kinds).toEqual(['badminton'])
    expect(cal.days[4]!.kinds).toEqual([]) // strength belum selesai tidak dihitung
    expect(cal.days[1]!.planned).toBe(false)
    expect(cal.days[18]!.planned).toBe(true)
    expect(cal.days[19]!.planned).toBe(false)
    expect(cal.days[16]!.today).toBe(true)
    expect(cal.counts).toEqual({ run: 2, badminton: 1, strength: 1 })
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
  })
  it('total: hari unik, km, tahun pertama', () => {
    expect(runTotals([{ date: '2023-03-02', distanceKm: 5 }, { date: '2026-12-17', distanceKm: 6.04 }, { date: '2026-12-17', distanceKm: null }])).toEqual({ days: 2, km: 11, since: '2023' })
    expect(runTotals([])).toEqual({ days: 0, km: 0, since: null })
  })
})

describe('prediksi 4 jarak', () => {
  const run = (date: string, km: number, sec: number): Activity => ({ id: `a-${date}-${km}`, source: 'strava', dedupeKey: `strava:${date}${km}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T00:00:00Z`), date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: null, avgHr: null, maxHr: null, importedAt: 0 })
  it('21K/42K terkunci sampai long run ≥ 15/28 km; jarak lomba berikut ditandai', () => {
    const acts = [run('2026-12-10', 5, 1740), run('2026-12-14', 12, 4800)]
    const input = { activities: acts, types: new Map(), segments: new Map(), asOf: '2026-12-17' }
    const t = raceTiles(input, { distanceKm: 5, targetSec: 1800 })
    expect(t.map((x) => x.key)).toEqual(['5K', '10K', '21K', '42K'])
    expect(t[0]!.timeSec).not.toBeNull()
    expect(t[0]!.next).toBe(true)
    expect(t[1]!.next).toBe(false)
    expect(t[2]!).toMatchObject({ locked: true, timeSec: null, longestKm: 12 })
    expect(t[3]!.locked).toBe(true)
    const t2 = raceTiles({ ...input, activities: [...acts, run('2026-12-07', 16, 6600)] }, null)
    expect(t2[2]!.locked).toBe(false)
    expect(t2[2]!.timeSec).not.toBeNull()
    expect(t2[3]!.locked).toBe(true)
    // long run > 8 minggu lalu tidak membuka kunci
    expect(raceTiles({ ...input, activities: [...acts, run('2026-10-01', 30, 12600)] }, null)[3]!.locked).toBe(true)
  })
  it('target hanya dinilai bila keyakinan bukan rendah', () => {
    const t = raceTiles({ activities: [run('2026-12-10', 5, 1740)], types: new Map(), segments: new Map(), asOf: '2026-12-17' }, { distanceKm: 5, targetSec: 1800 })
    // lari santai tanpa HR → keyakinan rendah → tanpa status target
    expect(t[0]!.confidence).toBe('low')
    expect(t[0]!.target).toBeNull()
  })
})

describe('badminton & nama', () => {
  it('Strava CSV: badminton disimpan terpisah, bukan lari', () => {
    const csv = 'Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance\n1,"Dec 12, 2026, 7:00:00 PM",Badminton malam,Badminton,5400,0\n2,"Dec 13, 2026, 5:30:00 AM",Pagi,Run,1800,5\n3,"Dec 13, 2026, 6:30:00 PM",Gowes,Ride,3600,20'
    const r = parseStravaCsv(csv)
    expect(r.activities).toHaveLength(1)
    expect(r.cross).toHaveLength(1)
    expect(r.cross![0]).toMatchObject({ sport: 'badminton', dedupeKey: 'strava:1', durationSec: 5400, name: 'Badminton malam' })
    expect(r.nonRun).toBe(1)
  })
  it('simpan, dedupe, catat manual, validasi', async () => {
    const db = new StudioDB(`x-${Math.random()}`)
    const input = { source: 'strava' as const, dedupeKey: 'strava:1', sport: 'badminton' as const, date: '2026-12-12', name: 'B', durationSec: 5400 }
    expect(await saveCrossInputs(db, [input, input])).toEqual({ added: 1, duplicates: 1 })
    expect((await saveCrossInputs(db, [input])).added).toBe(0)
    const v = validateManualCross('2026-12-16', '90')
    expect(v).toEqual({ value: { date: '2026-12-16', durationSec: 5400 } })
    expect('error' in validateManualCross('2026-12-16', '0')).toBe(true)
    expect(validateManualCross('2026-12-16', '')).toEqual({ value: { date: '2026-12-16', durationSec: null } })
    const m = await addManualCross(db, 'badminton', '2026-12-16', null)
    expect(validCrossRow(m)).toBe(true)
    expect((await listCross(db)).map((c) => c.date)).toEqual(['2026-12-16', '2026-12-12'])
    expect(validCrossRow({ ...m, sport: 'tennis' })).toBe(false)
    db.close()
  })
  it('nama sapaan', () => {
    expect(greeting(null)).toBe('Hi, Pelari')
    expect(greeting('Budi Santoso')).toBe('Hi, Budi Santoso')
    expect(cleanName('  Budi   Santoso ')).toBe('Budi Santoso')
    expect(validProfileName('x'.repeat(41))).toBe(false)
  })
})

describe('cadangan 9A', () => {
  it('badminton & nama ikut cadangan; nama di perangkat tidak ditimpa', async () => {
    const { buildBackup, importBackup } = await import('../backup/backup')
    const src = new StudioDB(`b-${Math.random()}`)
    await addManualCross(src, 'badminton', '2026-12-16', 3600)
    await src.settings.put({ id: 'profileName', key: 'profileName', value: 'Budi' })
    const foto = 'data:image/jpeg;base64,/9j/4AAQ'
    await src.settings.put({ id: 'profilePhoto', key: 'profilePhoto', value: foto })
    const file = await buildBackup(src, { landmarks: false })
    expect(file.data.profilePhoto).toBe(foto)
    expect(file.counts.crossSessions).toBe(1)
    expect(file.data.profileName).toBe('Budi')
    const dst = new StudioDB(`b-${Math.random()}`)
    const r = await importBackup(dst, JSON.stringify(file))
    expect(r.added.crossSessions).toBe(1)
    expect((await dst.settings.get('profileName'))?.value).toBe('Budi')
    expect((await dst.settings.get('profilePhoto'))?.value).toBe(foto)
    expect((await importBackup(dst, JSON.stringify(file))).skipped.crossSessions).toBe(1)
    const dst2 = new StudioDB(`b-${Math.random()}`)
    await dst2.settings.put({ id: 'profileName', key: 'profileName', value: 'Ani' })
    await dst2.settings.put({ id: 'profilePhoto', key: 'profilePhoto', value: `${foto}ZZ` })
    await importBackup(dst2, JSON.stringify(file))
    expect((await dst2.settings.get('profileName'))?.value).toBe('Ani')
    expect((await dst2.settings.get('profilePhoto'))?.value).toBe(`${foto}ZZ`)
    ;[src, dst, dst2].forEach((d) => d.close())
  })
})

describe('inisial avatar header (10J)', () => {
  it('dua kata pertama; satu kata → dua huruf; tanpa nama → null', () => {
    expect(initialsOf('Budi Santoso')).toBe('BS')
    expect(initialsOf('Budi')).toBe('BU')
    expect(initialsOf('budi santoso putra')).toBe('BS')
    expect(initialsOf(null)).toBeNull()
    expect(initialsOf('')).toBeNull()
    expect(initialsOf('  x  ')).toBeNull() // tidak valid (belum dibersihkan)
  })
})
