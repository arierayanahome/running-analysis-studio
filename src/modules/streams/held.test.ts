import { describe, expect, it } from 'vitest'
import { lastMonthMix, timeInZones, zoneContext, zoneStats, EMPTY_PHYSIO, type Zones } from '../physio'
import type { Activity, ActivityStream } from '../storage/types'
import { buildStream } from './build'
import type { GpxPoint } from './gpx'
import { unheldStream } from './held'

const Z: Zones = { method: 'lthr', bounds: [145, 153, 162, 170] }
/** 20 menit 2,5 m/dtk, berhenti 60 dtk di tengah; posisi hanya diperbarui tiap `hold` detik, HR tiap detik */
function pts(hold: number): { p: GpxPoint[]; truth: number[] } {
  const truth = [0, 0, 0, 0, 0]
  const p: GpxPoint[] = []
  let x = 0
  let lat = 0
  for (let t = 0; t <= 1260; t++) {
    const stop = t > 600 && t <= 660
    if (t && !stop) x += 2.5
    if (t % hold === 0) lat = x / 111195
    const hr = 135 + Math.round(t / 30)
    if (t && !stop) truth[Z.bounds.filter((b) => hr >= b).length]!++
    p.push({ t: 1.8e12 + t * 1000, lat, lon: 106.8, ele: null, hr, cad: null, temp: null })
  }
  return { p, truth }
}
const build = (hold: number, id = `h${hold}`) => buildStream(pts(hold).p, { activityId: id, fileName: 'x', importedAt: 1 })!

describe('0.11.58: posisi GPS tertahan', () => {
  it.each([1, 2, 3, 5])('posisi tiap %i detik: waktu per zona & jarak tetap benar, berhenti 60 detik tidak dihitung', (hold) => {
    const s = build(hold)
    const t = timeInZones(s, Z, 190)!
    pts(hold).truth.forEach((v, i) => expect(Math.abs(t.sec[i]! - v)).toBeLessThanOrEqual(hold))
    expect(Math.abs(t.movingSec - 1200)).toBeLessThanOrEqual(hold)
    expect(Math.abs(s.d.at(-1)! - 3000)).toBeLessThanOrEqual(15)
  })
  it('rekaman lama yang sudah tersimpan: diratakan saat dibaca, datanya tidak diubah', () => {
    const good = build(1)
    // bentuk lama: jarak bertangga, detik tertahan = tidak bergerak
    const d = good.d.map((_, i) => good.d[i - (i % 3)]!)
    const old: ActivityStream = Object.freeze({ ...good, activityId: 'lama', d, moving: d.map((v, i) => i > 0 && v > d[i - 1]!) })
    expect(old.moving.filter(Boolean).length).toBe(400)
    expect(Math.abs(timeInZones(old, Z, 190)!.movingSec - 1200)).toBeLessThanOrEqual(3)
    expect(old.moving.filter(Boolean).length).toBe(400)
    expect(unheldStream(old)).toBe(unheldStream(old))
  })
  it('rekaman normal tidak disentuh; diam sebentar lalu bergeser sedikit tetap diam', () => {
    const s = build(1)
    expect(unheldStream({ ...s, d: s.d.slice(0, 500), t: s.t.slice(0, 500), moving: s.moving.slice(0, 500) }).moving.filter(Boolean)).toHaveLength(499)
    const still = { ...s, t: [0, 1, 2, 3, 4, 5, 6], d: [0, 0, 0, 0, 0, 0, 1], moving: [false, false, false, false, false, false, true] }
    expect(unheldStream(still)).toBe(still)
  })
  it('Distribusi intensitas = kartu Zona HR bulanan (30 hari), termasuk lari 29 hari lalu', () => {
    const T = '2027-01-30'
    const rows = [['a', '2027-01-29'], ['b', '2027-01-01'], ['c', '2026-12-31']].map(([id, date]) => ({ a: { id, date, avgHr: 150, maxHr: 177 } as Activity, s: build(1, id) }))
    const acts = rows.map((r) => r.a)
    const ctx = zoneContext({ ...EMPTY_PHYSIO, maxHr: 190 }, acts, rows.map((r) => r.s), () => null, T)
    const m = lastMonthMix(ctx, acts, T)!
    const c = zoneStats(ctx, acts, T)!.periods.month.cur!
    expect([m.runs, m.lowPct, m.zonePct]).toEqual([2, c.easyPct, c.pct])
  })
})
