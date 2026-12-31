import { describe, expect, it } from 'vitest'
import { newChallengeId, challengeProgress, challengeTitle, mergeStores, monthMondays, progressLine, rampWarning, suggest, untypedInMonth, validStore, type Challenge } from './tantangan'

const ch = (o: Partial<Challenge>): Challenge => ({ id: 'c1', kind: 'km', target: 100, createdAt: '2026-12-01', ...o })
const r = (date: string, distanceKm: number) => ({ date, distanceKm })
const dec = [r('2026-12-01', 10), r('2026-12-02', 6), r('2026-12-03', 12), r('2026-12-07', 5), r('2026-12-08', 4), r('2026-12-09', 5), r('2026-12-14', 11), r('2026-12-20', 0), r('2026-12-26', 8)]
const x = (o = {}) => ({ ym: '2026-12', today: '2026-12-24', runs: dec, strength: [{ date: '2026-12-02', finished: true }, { date: '2026-12-05', finished: false }], ...o })

describe('progres per jenis', () => {
  it('km: s.d. hari ini, sisa hari & km/hari', () => {
    const p = challengeProgress(ch({}), x())
    expect(p).toMatchObject({ value: 53, done: false, daysLeft: 8, closed: false, perDay: 5.9 })
    expect(progressLine(ch({}), p)).toBe('53/100 km · 8 hari lagi · rata-rata perlu 5,9 km/hari')
  })
  it('tercapai + tanggalnya', () => {
    const p = challengeProgress(ch({ target: 30 }), x())
    expect(p).toMatchObject({ done: true, doneOn: '2026-12-07' })
    expect(progressLine(ch({ target: 30 }), p)).toBe('53/30 km · tercapai 7 Des')
  })
  it('runs, days, long, strength, streak', () => {
    expect(challengeProgress(ch({ kind: 'runs', target: 12 }), x()).value).toBe(7)
    expect(challengeProgress(ch({ kind: 'days', target: 12 }), x()).value).toBe(7)
    expect(challengeProgress(ch({ kind: 'long', target: 2, minKm: 10 }), x())).toMatchObject({ value: 3, done: true, doneOn: '2026-12-03' })
    expect(challengeProgress(ch({ kind: 'strength', target: 4 }), x()).value).toBe(1)
    expect(challengeProgress(ch({ kind: 'streak', target: 3 }), x())).toMatchObject({ value: 3, done: true, doneOn: '2026-12-03' })
  })
  it('minggu konsisten: minggu Senin di bulan ini', () => {
    expect(monthMondays('2026-12')).toEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'])
    expect(challengeProgress(ch({ kind: 'weeks', target: 4, perWeek: 3 }), x()).value).toBe(1)
    expect(challengeProgress(ch({ kind: 'weeks', target: 4, perWeek: 1 }), x()).value).toBe(2)
  })
  it('minggu konsisten: minggu terakhir (28 Des – 3 Jan) selesai di tahun baru', () => {
    const c = ch({ kind: 'weeks', target: 1, perWeek: 2 })
    const runs = [r('2026-12-28', 5)]
    // 31 Des & 1 Jan: minggunya masih berjalan, belum "belum tercapai"
    expect(challengeProgress(c, x({ today: '2026-12-31', runs }))).toMatchObject({ value: 0, closed: false, daysLeft: 4 })
    expect(progressLine(c, challengeProgress(c, x({ today: '2027-01-01', runs })))).toBe('0/1 minggu · 3 hari lagi')
    // lari 2 Jan melengkapi minggu itu
    expect(challengeProgress(c, x({ today: '2027-01-02', runs: [...runs, r('2027-01-02', 5)] }))).toMatchObject({ value: 1, done: true, doneOn: '2027-01-02' })
    // lari 4 Jan sudah minggu berikutnya
    expect(challengeProgress(c, x({ today: '2027-01-04', runs: [...runs, r('2027-01-04', 5)] }))).toMatchObject({ value: 0, done: false, closed: true, daysLeft: 0 })
    // jenis lain tetap berhenti di akhir bulan
    expect(challengeProgress(ch({ target: 10 }), x({ today: '2027-01-02', runs: [...runs, r('2027-01-02', 5)] }))).toMatchObject({ value: 5, closed: true })
  })
  it('bulan lewat: ditutup, belum tercapai', () => {
    const p = challengeProgress(ch({}), x({ today: '2027-01-05' }))
    expect(p).toMatchObject({ value: 61, closed: true, daysLeft: 0, perDay: null })
    expect(progressLine(ch({}), p)).toBe('61/100 km · belum tercapai')
  })
  it('judul', () => {
    expect(challengeTitle(ch({ kind: 'long', target: 2, minKm: 10 }))).toBe('2× lari ≥ 10 km')
    expect(challengeTitle(ch({ kind: 'weeks', target: 4, perWeek: 3 }))).toBe('4 minggu ≥ 3 lari')
  })
})

describe('usulan & peringatan', () => {
  // Sep–Nov: 3 lari/minggu ± 5 km (Sabtu 10 km)
  const hist: { date: string; distanceKm: number }[] = []
  for (let t = Date.parse('2026-09-01'); t < Date.parse('2026-12-01'); t += 86_400_000) {
    const d = new Date(t)
    if ([1, 3, 6].includes(d.getUTCDay())) hist.push(r(d.toISOString().slice(0, 10), d.getUTCDay() === 6 ? 10 : 5))
  }
  const h = { today: '2026-12-01', runs: hist, strength: [] }
  it('usulan dari rata-rata 3 bulan', () => {
    expect(suggest('km', h, '2026-12')!.target).toBe(90)
    expect(suggest('runs', h, '2026-12')!.target).toBe(14)
    expect(suggest('long', h, '2026-12')).toEqual({ minKm: 8, target: 4 })
    expect(suggest('weeks', h, '2026-12')).toEqual({ perWeek: 3, target: 4 })
    expect(suggest('strength', h, '2026-12')).toBeNull()
  })
  it('data < 28 hari: tanpa usulan', () => {
    expect(suggest('km', { today: '2026-12-01', runs: [r('2026-11-20', 5)], strength: [] }, '2026-12')).toBeNull()
  })
  it('peringatan kenaikan > 10% per minggu', () => {
    expect(rampWarning(90, '2026-12', h)).toBeNull()
    expect(rampWarning(120, '2026-12', h)).toEqual({ pct: 35, baseWeekly: 20, targetWeekly: 27.1 })
  })
})

describe('penyimpanan', () => {
  it('validasi & gabung backup', () => {
    expect(validStore({ '2026-12': [ch({})] })).toBe(true)
    expect(validStore({ '2026-12': [ch({ kind: 'long' })] })).toBe(false) // tanpa minKm
    expect(validStore({ '2026-12': [ch({}), ch({}), ch({}), ch({})] })).toBe(false)
    expect(mergeStores({ '2026-12': [ch({ target: 50 })] }, { '2026-12': [ch({})], '2026-11': [ch({ target: 70 })] })).toEqual({ '2026-11': [ch({ target: 70 })], '2026-12': [ch({ target: 50 })] })
  })
})

describe('id', () => {
  it('unik walau dibuat pada milidetik yang sama', () => {
    expect(newChallengeId(1000, [])).toBe('ch-rs')
    expect(newChallengeId(1000, ['ch-rs'])).toBe('ch-rs-2')
    expect(newChallengeId(1000, ['ch-rs', 'ch-rs-2'])).toBe('ch-rs-3')
  })
})

describe('15J: tantangan sesi interval/tempo', () => {
  const c: Challenge = { id: 'q', kind: 'quality', target: 4, createdAt: '2026-12-01' }
  const runs = [
    { date: '2026-12-02', distanceKm: 6, quality: true, typed: true },
    { date: '2026-12-05', distanceKm: 8, quality: false, typed: true },
    { date: '2026-12-09', distanceKm: 5, quality: true, typed: true },
    { date: '2026-12-10', distanceKm: 4 },
    { date: '2026-11-28', distanceKm: 6, quality: true, typed: true },
  ]
  it('hanya lari berbendera kualitas di bulan ini yang dihitung', () => {
    const p = challengeProgress(c, { ym: '2026-12', today: '2026-12-19', runs, strength: [] })
    expect(p.value).toBe(2)
    expect(p.done).toBe(false)
    expect(challengeTitle(c)).toBe('4× interval/tempo')
    expect(progressLine(c, p)).toMatch(/^2\/4 sesi/)
  })
  it('valid di store & lari tanpa jenis dihitung terpisah', () => {
    expect(validStore({ '2026-12': [c] })).toBe(true)
    expect(untypedInMonth(runs, '2026-12', '2026-12-19')).toBe(1)
  })
  it('usulan hanya bila ada riwayat sesi kualitas', () => {
    const hist = (q: boolean) => ({ today: '2026-12-19', strength: [], runs: ['2026-09-03', '2026-09-10', '2026-10-08', '2026-10-15', '2026-11-05', '2026-11-12'].map((date) => ({ date, distanceKm: 6, quality: q, typed: q })) })
    expect(suggest('quality', hist(true), '2026-12')).toEqual({ target: 2 })
    expect(suggest('quality', hist(false), '2026-12')).toBeNull()
  })
})
