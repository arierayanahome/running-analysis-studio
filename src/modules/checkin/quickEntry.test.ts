import { describe, expect, it } from 'vitest'
import { parseSleep } from './checkin'
import { digits, entryDone, joinSleep, splitSleep } from './quickEntry'

describe('isian cepat angka Zepp', () => {
  it('jam tidur: 2–9 langsung pindah, 0 dan 1 menunggu digit kedua', () => {
    expect(['6', '9', '06', '10'].every((v) => entryDone('sleepH', v))).toBe(true)
    expect(['', '0', '1'].some((v) => entryDone('sleepH', v))).toBe(false)
    expect([entryDone('sleepM', '1'), entryDone('sleepM', '18')]).toEqual([false, true])
  })
  it('angka lain: 2 digit pindah, kecuali masih bisa jadi 3 digit', () => {
    expect([entryDone('hrv', '4'), entryDone('hrv', '45'), entryDone('hrv', '25'), entryDone('hrv', '10'), entryDone('hrv', '105')]).toEqual([false, true, true, false, true])
    expect([entryDone('rhr', '58'), entryDone('rhr', '10')]).toEqual([true, false])
    expect([entryDone('zeppFatigue', '43'), entryDone('zeppFatigue', '15'), entryDone('zeppFatigue', '10')]).toEqual([true, true, false])
    expect([entryDone('zeppFitness', '47'), entryDone('zeppFitness', '12')]).toEqual([true, false])
  })
  it('hanya angka; tidur dipecah & digabung tanpa mengubah nilainya', () => {
    expect([digits('hrv', ' 45,5'), digits('sleepM', '189'), digits('rhr', 'x')]).toEqual(['45', '18', ''])
    expect(splitSleep('6,5')).toEqual({ h: '6', m: '30' })
    expect(splitSleep('')).toEqual({ h: '', m: '' })
    expect([joinSleep('', ''), joinSleep('7', ''), joinSleep('6', '5')]).toEqual(['', '7:00', '6:05'])
    for (const t of ['6:18', '06:59', '10:00']) expect(parseSleep(joinSleep(splitSleep(t).h, splitSleep(t).m))).toBeCloseTo(parseSleep(t)!, 6)
  })
})
