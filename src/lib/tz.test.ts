import { afterEach, describe, expect, it } from 'vitest'
import { _setOffsetForTest, appDate, appHour, appTime, idZoneOf, msToNextAppMidnight, resolveZone } from './tz'

// lari istri: mulai 2026-12-19T23:03:52Z = Minggu 20 Des 06:03 WIB
const RUN = Date.parse('2026-12-19T23:03:52Z')

describe('11J zona waktu', () => {
  afterEach(() => _setOffsetForTest(420))
  it('resolveZone: Otomatis memakai zona HP Indonesia, selain itu WIB', () => {
    expect(resolveZone('auto', 'Asia/Jakarta')).toBe('wib')
    expect(resolveZone('auto', 'Asia/Makassar')).toBe('wita')
    expect(resolveZone('auto', 'Asia/Jayapura')).toBe('wit')
    expect(resolveZone('auto', 'UTC')).toBe('wib')
    expect(resolveZone('auto', null)).toBe('wib')
    expect(resolveZone('wita', 'UTC')).toBe('wita')
    expect(resolveZone('device', 'Asia/Jakarta')).toBeNull()
    expect(idZoneOf('Asia/Pontianak')).toBe('wib')
    expect(idZoneOf('Europe/London')).toBeNull()
  })
  it('lari pagi sebelum 07:00 WIB tercatat di tanggal yang benar walau HP melapor UTC', () => {
    _setOffsetForTest(420)
    expect(appDate(RUN)).toBe('2026-12-20')
    expect(appHour(RUN)).toBe(6)
    expect(appTime(RUN)).toBe('06.03')
    _setOffsetForTest(540)
    expect(appTime(RUN)).toBe('08.03')
  })
  it('tengah malam berikutnya di zona aplikasi', () => {
    _setOffsetForTest(420)
    const t = Date.parse('2026-12-20T23:59:00+07:00')
    expect(msToNextAppMidnight(t)).toBe(61_000)
    expect(appDate(t + msToNextAppMidnight(t))).toBe('2026-12-21')
    expect(msToNextAppMidnight(Date.parse('2026-12-20T23:59:59.500+07:00'))).toBe(1500)
  })
})
