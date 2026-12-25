import { describe, expect, it } from 'vitest'
import { encodeWidget, mondayOfDay, monthHr, prevMonthToDate, runDaysInWeek, WIDGET_MAX, weekDays, weekStreak, type WidgetSummary } from './summary'

const run = (date: string, km = 5, avgHr: number | null = 150) => ({ date, distanceKm: km, avgHr })

describe('ringkasan widget (10U)', () => {
  it('Senin minggu ini', () => {
    expect(mondayOfDay('2026-12-19')).toBe('2026-12-14')
    expect(mondayOfDay('2026-12-14')).toBe('2026-12-14')
    expect(mondayOfDay('2026-12-20')).toBe('2026-12-14')
  })
  it('HR rata-rata per sesi dalam sebulan', () => {
    expect(monthHr([run('2026-12-01', 5, 150), run('2026-12-03', 5, 155), run('2026-11-30', 5, 170), run('2026-12-05', 5, null)], '2026-12')).toBe(153)
    expect(monthHr([run('2026-11-01')], '2026-12')).toBeNull()
  })
  it('hari Senin–Minggu: km, libur, intensitas, belum lewat', () => {
    const d = weekDays([run('2026-12-14', 5.24), run('2026-12-16', 4), run('2026-12-16', 2)], new Set(['2026-12-16', '2026-12-15']), '2026-12-19')
    expect(d.map((x) => x.km)).toEqual([5.2, 0, 6, 0, 0, 0, null])
    expect(d.map((x) => x.hard)).toEqual([false, false, true, false, false, false, false])
  })
  it('streak minggu ≥ 5 hari lari; minggu berjalan dihitung bila sudah tembus', () => {
    const week = (mon: string, days: number) => Array.from({ length: days }, (_, i) => run(new Date(Date.parse(`${mon}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10)))
    const runs = [...week('2026-11-23', 5), ...week('2026-11-30', 6), ...week('2026-12-07', 5), ...week('2026-12-14', 3)]
    expect(runDaysInWeek(runs, '2026-12-07')).toBe(5)
    expect(weekStreak(runs, '2026-12-17')).toBe(3)
    expect(weekStreak([...runs, ...week('2026-12-17', 2)], '2026-12-19')).toBe(4)
    expect(weekStreak([...week('2026-11-23', 5), ...week('2026-12-07', 5)], '2026-12-17')).toBe(1)
    // dua lari di hari yang sama dihitung 1 hari
    expect(runDaysInWeek([run('2026-12-14'), run('2026-12-14')], '2026-12-14')).toBe(1)
  })
  it('satu baris teks ≤ 500 karakter, "-" untuk data kosong', () => {
    const s: WidgetSummary = {
      today: '2026-12-19',
      months: ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'].map((ym, i) => ({ ym, km: 40.25 + i * 8, hr: i === 0 ? null : 150 + i })),
      zone: 3,
      vo2: { now: 41.63, prev: 40.7, cls: 'good' },
      vdot: { now: 31.4, prev: null, ag: { cls: 'local', pct: 61.2 } },
      lt: { pace: 400, prevPace: 412, hr: 165 },
      cad: { now: 168.4, prev: null },
      hrEasy: { now: 142, prev: 149, pace: 450 },
      pred5k: { now: 1900, prev: 1975, target: 1800 },
      week: [5.2, 0, 6, 4.1, 0, 8, null].map((km, i) => ({ date: `2026-12-${14 + i}`, km, hard: i === 2 })),
      streak: 2,
      target: 5,
    }
    const line = encodeWidget(s)
    expect(line).toBe('RAS1;t=2026-12-19;km=40.3,48.3,56.3,64.3,72.3,80.3;hr=-,151,152,153,154,155;z=3;vo=41.6,40.7,g;vd=31.4,-,l,61;lt=400,412,165;cd=168,-;he=142,149,450;p5=1900,1975,1800;w=5.2,0,6h,4.1,0,8,;st=2;tg=5')
    expect(line.length).toBeLessThanOrEqual(WIDGET_MAX)
    // tidak memuat umur, tanggal lahir, nama
    expect(line).not.toMatch(/lahir|birth|umur|age=/i)
  })
})

describe('kirim teks (10U)', () => {
  it('menu share, batal, atau salin', async () => {
    const { shareText } = await import('./summary')
    let got = ''
    expect(await shareText({ share: async (d) => void (got = d.text ?? '') }, 'RAS1;x')).toBe('shared')
    expect(got).toBe('RAS1;x')
    const abort = Object.assign(new Error('x'), { name: 'AbortError' })
    expect(await shareText({ share: () => Promise.reject(abort) }, 'a')).toBe('cancelled')
    let clip = ''
    expect(await shareText({ clipboard: { writeText: async (t) => void (clip = t) } }, 'b')).toBe('copied')
    expect(clip).toBe('b')
    expect(await shareText({}, 'c')).toBe('failed')
  })
})

describe('Paket I: km bulan lalu s.d. tanggal yang sama', () => {
  const r = (date: string, km: number) => ({ date, distanceKm: km, avgHr: null })
  it('19 Des → 1–19 Nov; 31 Mar → 1–28 Feb; Januari → Desember tahun lalu', () => {
    const runs = [r('2026-11-02', 5), r('2026-11-19', 4.25), r('2026-11-20', 9), r('2027-02-28', 3), r('2026-12-31', 7)]
    expect(prevMonthToDate(runs, '2026-12-19')).toEqual({ km: 9.3, day: 19, ym: '2026-11' })
    expect(prevMonthToDate(runs, '2027-03-31')).toEqual({ km: 3, day: 28, ym: '2027-02' })
    expect(prevMonthToDate(runs, '2027-01-31').km).toBe(7)
  })
})
