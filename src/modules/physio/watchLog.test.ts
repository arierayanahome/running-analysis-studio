import { describe, expect, it } from 'vitest'
import { addLate, deltaOf, monthChange, recordWatch, removeEntry, seedLog, seriesOf, validWatchLog } from './watchLog'
import { validPhysio, EMPTY_PHYSIO } from './physio'

let i = 0
const mk = () => `w${++i}`

describe('riwayat angka dari jam (15M)', () => {
  it('seed: angka lama jadi catatan pertama (tanggal LT bila ada), kosong → tidak ada', () => {
    expect(seedLog({ zeppVo2: null, zeppLt: null }, '2026-12-27', mk)).toEqual([])
    const s = seedLog({ zeppVo2: 45, zeppLt: { hr: 168, paceSec: 312, date: '2026-12-02' } }, '2026-12-27', mk)
    expect(s).toMatchObject([{ date: '2026-12-02', vo2: 45, ltHr: 168, ltPace: 312, seed: true }])
  })
  it('simpan: berubah → catatan baru; sama → tidak; hari yang sama → diganti; seed tidak diganti', () => {
    let log = seedLog({ zeppVo2: 44, zeppLt: null }, '2026-12-27', mk)
    log = recordWatch(log, { vo2: 45, ltHr: null, ltPace: null }, '2026-12-27', mk)
    expect(log.map((e) => e.vo2)).toEqual([44, 45])
    log = recordWatch(log, { vo2: 45, ltHr: null, ltPace: null }, '2026-12-28', mk)
    expect(log).toHaveLength(2)
    log = recordWatch(log, { vo2: 45, ltHr: 168, ltPace: 312 }, '2026-12-27', mk)
    expect(log).toHaveLength(2)
    expect(log[1]).toMatchObject({ vo2: 45, ltHr: 168 })
    expect(recordWatch(log, { vo2: null, ltHr: null, ltPace: null }, '2026-12-29', mk)).toHaveLength(2)
  })
  it('perubahan & seri: dari nilai berbeda sebelumnya; pace hanya catatan berpace', () => {
    let log = addLate([], { date: '2026-07-08', vo2: 42, ltHr: 163, ltPace: null }, mk)
    log = addLate(log, { date: '2026-09-04', vo2: 43, ltHr: 165, ltPace: 328 }, mk)
    log = recordWatch(log, { vo2: 43, ltHr: 166, ltPace: 320 }, '2026-12-02', mk)
    expect(deltaOf(log, 'vo2')).toEqual({ now: 43, prev: 42, since: '2026-07-08' })
    expect(deltaOf(log, 'ltPace')).toEqual({ now: 320, prev: 328, since: '2026-09-04' })
    expect(seriesOf(log, 'ltPace').map((p) => p.date)).toEqual(['2026-09-04', '2026-12-02'])
    expect(removeEntry(log, log[0]!.id)).toHaveLength(2)
  })
  it('rapor: awal = nilai sebelum bulan, akhir = terakhir di bulan; tanpa catatan bulan itu → null', () => {
    let log = addLate([], { date: '2026-11-10', vo2: 44, ltHr: 166, ltPace: 320 }, mk)
    log = recordWatch(log, { vo2: 45, ltHr: 168, ltPace: 312 }, '2026-12-27', mk)
    expect(monthChange(log, '2026-12')).toEqual({ vo2: [44, 45], ltHr: [166, 168], ltPace: [320, 312] })
    expect(monthChange(log, '2026-10')).toBeNull()
    expect(monthChange(log, '2026-11')).toBeNull() // satu catatan, tidak ada perubahan
  })
  it('validasi: ikut cadangan lewat setelan physio; data rusak ditolak', () => {
    const log = recordWatch([], { vo2: 45, ltHr: null, ltPace: null }, '2026-12-27', mk)
    expect(validPhysio({ ...EMPTY_PHYSIO, watchLog: log })).toBe(true)
    expect(validWatchLog([{ id: 'x', date: '2026-13-01x', vo2: 45, ltHr: null, ltPace: null }])).toBe(false)
    expect(validPhysio({ ...EMPTY_PHYSIO, watchLog: [{ id: 'x', date: '2026-12-01', vo2: null, ltHr: null, ltPace: null }] })).toBe(false)
  })
})
