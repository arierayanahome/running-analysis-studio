import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import type { Activity } from '../storage/types'
import { betterHeatAuto, heatForEffect, levelFromTempC, runHeatOf, stravaHeat, validHeatAuto, watchHeat } from './auto'
import { heatEffect } from './heat'
import { importActivityFiles, parseGpx, parseStravaCsv, parseTrackFile } from '../activities'
import { validActivity } from '../backup/backup'

describe('suhu otomatis dari file (0.11.21)', () => {
  it('°C → tingkat suhu aplikasi, dibulatkan dulu', () => {
    expect([18, 22.4, 22.5, 26, 26.6, 29.4, 29.5, 33].map(levelFromTempC)).toEqual([0, 0, 1, 1, 2, 2, 3, 3])
  })

  it('cuaca Strava: °C, °F (> 45), hujan, kosong & tak masuk akal', () => {
    expect(stravaHeat(28.4, 'partly-cloudy-day')).toEqual({ level: 2, tempC: 28.4, source: 'strava' })
    expect(stravaHeat(86, '')).toEqual({ level: 3, tempC: 30, source: 'strava' }) // 86°F = 30°C
    expect(stravaHeat(24, 'Light Rain')).toEqual({ level: 'rain', tempC: 24, source: 'strava' })
    expect(stravaHeat(null, 'thunderstorm')).toEqual({ level: 'rain', tempC: null, source: 'strava' })
    expect(stravaHeat(null, 'clear-day')).toBeNull()
    expect(stravaHeat(null, '')).toBeNull()
    expect(stravaHeat(400, 'clear')).toBeNull()
  })

  it('sensor jam: median, butuh ≥ 30 % titik bersuhu, buang angka mustahil', () => {
    expect(watchHeat([30, 31, 31, 32, 99, null])).toEqual({ level: 3, tempC: 31, source: 'watch' })
    expect(watchHeat([30, null, null, null, null, null, null, null, null, null])).toBeNull()
    expect(watchHeat([])).toBeNull()
  })

  it('urutan sumber: manual > Strava > sensor jam; pengaruh panas tanpa sensor jam', () => {
    const strava = stravaHeat(28, '')!
    const watch = watchHeat([33, 33, 33])!
    expect(betterHeatAuto(undefined, watch)).toBe(true)
    expect(betterHeatAuto(watch, strava)).toBe(true)
    expect(betterHeatAuto(strava, watch)).toBe(false)
    expect(betterHeatAuto(strava, null)).toBe(false)
    expect(runHeatOf({ heat: 0, heatAuto: strava })).toEqual({ heat: 0, source: 'manual', tempC: null })
    expect(runHeatOf({ heatAuto: watch })).toEqual({ heat: 3, source: 'watch', tempC: 33 })
    expect(runHeatOf({})).toBeNull()
    expect(heatForEffect({ heatAuto: strava })).toBe(2)
    expect(heatForEffect({ heatAuto: watch })).toBeUndefined()
    expect(heatForEffect({ heat: 1, heatAuto: watch })).toBe(1)
  })

  it('validasi untuk cadangan', () => {
    expect(validHeatAuto({ level: 2, tempC: 28.4, source: 'strava' })).toBe(true)
    expect(validHeatAuto({ level: 'rain', tempC: null, source: 'strava' })).toBe(true)
    expect(validHeatAuto({ level: 4, tempC: 28, source: 'strava' })).toBe(false)
    expect(validHeatAuto({ level: 2, tempC: 99, source: 'strava' })).toBe(false)
    expect(validHeatAuto({ level: 2, tempC: 28, source: 'api' })).toBe(false)
    expect(validHeatAuto({ level: 2, tempC: 28, source: 'watch', lat: -6.2 })).toBe(false)
  })
})

// ---------- dari file impor ----------

const CSV_HEAD = 'Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Moving Time,Distance,Average Heart Rate,Weather Condition,Weather Temperature'
const csvRow = (id: number, day: number, temp: string, cond = '') => `${id},"Dec ${day}, 2026, 11:00:00 PM",Lari,Run,1900,5.00,1800,5000.0,150,${cond},${temp}`

const gpx = (temps: (number | null)[], start = '2026-12-05T23:00:00Z', step = 0.0001) => {
  const t0 = Date.parse(start)
  const pts = temps
    .map((c, i) => `<trkpt lat="${(-6.2 + i * step).toFixed(6)}" lon="106.8"><time>${new Date(t0 + i * 10_000).toISOString()}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>140</gpxtpx:hr>${c === null ? '' : `<gpxtpx:atemp>${c}</gpxtpx:atemp>`}</gpxtpx:TrackPointExtension></extensions></trkpt>`)
    .join('')
  return `<?xml version="1.0"?><gpx version="1.1"><trk><name>Lari pagi</name><type>running</type><trkseg>${pts}</trkseg></trk></gpx>`
}

/** FIT minimal: header 12 byte + definisi record (timestamp, distance, hr, temperature) + data. CRC tidak diperiksa parser. */
function fit(temps: number[], startUnix = Date.parse('2026-12-06T23:00:00Z') / 1000) {
  const FIT_EPOCH = 631065600
  const body: number[] = [0x40, 0, 0, 20, 0, 4, 253, 4, 0x86, 5, 4, 0x86, 3, 1, 0x02, 13, 1, 0x01]
  temps.forEach((c, i) => {
    const b = new DataView(new ArrayBuffer(11))
    b.setUint32(0, startUnix - FIT_EPOCH + i * 5, true)
    b.setUint32(4, i * 1500, true) // 15 m per 5 dtk (cm)
    b.setUint8(8, 150)
    b.setInt8(9, c)
    body.push(0x00, ...new Uint8Array(b.buffer).subarray(0, 10))
  })
  const h = new DataView(new ArrayBuffer(12))
  h.setUint8(0, 12)
  h.setUint8(1, 0x10)
  h.setUint16(2, 2093, true)
  h.setUint32(4, body.length, true)
  ;[...'.FIT'].forEach((ch, i) => h.setUint8(8 + i, ch.charCodeAt(0)))
  return new Uint8Array([...new Uint8Array(h.buffer), ...body, 0, 0])
}

let db: StudioDB
beforeEach(async () => {
  db = new StudioDB(`h-${newId()}`)
  await db.open()
})
afterEach(async () => {
  db.close()
  await db.delete()
})

describe('suhu dari file impor (0.11.21)', () => {
  it('activities.csv Strava: kolom cuaca terbaca; kosong → tanpa suhu', () => {
    const r = parseStravaCsv([CSV_HEAD, csvRow(1, 1, '28.4', 'partly-cloudy-day'), csvRow(2, 2, '', ''), csvRow(3, 3, '24', 'rain')].join('\n'))
    expect(r.activities.map((a) => a.heatAuto ?? null)).toEqual([{ level: 2, tempC: 28.4, source: 'strava' }, null, { level: 'rain', tempC: 24, source: 'strava' }])
    // arsip tanpa kolom cuaca sama sekali: tetap jalan
    expect(parseStravaCsv('Activity ID,Activity Date,Activity Type,Distance,Elapsed Time\n1,"Dec 1, 2026, 6:00:00 AM",Run,5.2,1800\n').activities[0]!.heatAuto).toBeUndefined()
  })

  it('GPX dengan atemp → suhu sensor jam (median); tanpa atemp → tanpa suhu; koordinat tidak ikut', () => {
    const r = parseGpx(gpx(Array.from({ length: 60 }, (_, i) => 30 + (i % 3))))
    expect(r.activities[0]!.heatAuto).toEqual({ level: 3, tempC: 31, source: 'watch' })
    expect(r.streams![0]!.heat).toEqual({ level: 3, tempC: 31, source: 'watch' })
    expect(JSON.stringify(r.activities[0]!.heatAuto)).not.toMatch(/-6\.|106/)
    expect(parseGpx(gpx(Array.from({ length: 60 }, () => null))).activities[0]!.heatAuto).toBeUndefined()
  })

  it('FIT dengan field temperature → suhu sensor jam', () => {
    const r = parseTrackFile('jam.fit', fit(Array.from({ length: 120 }, (_, i) => (i < 60 ? 27 : 29))))
    expect(r.activities).toHaveLength(1)
    expect(r.activities[0]!.heatAuto).toEqual({ level: 2, tempC: 28, source: 'watch' })
  })

  it('impor: lari baru dapat suhu; impor ulang mengisi lari LAMA; Strava menggantikan sensor jam; manual tidak disentuh', async () => {
    // 1) GPX jam dulu (sensor 33°C)
    const g = new File([gpx(Array.from({ length: 181 }, () => 33), '2026-12-01T23:00:00Z', 0.00025)], 'jam.gpx') // ±5 km, 30 menit
    expect(await importActivityFiles(db, [g])).toMatchObject({ added: 1, heatFilled: 1 })
    // 2) CSV Strava TANPA kolom cuaca: lari 1 Des = duplikat, 2 Des baru, belum ada suhu
    const noWeather = 'Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Moving Time,Distance\n' + ['1,"Dec 1, 2026, 11:00:00 PM",Lari,Run,1900,5.00,1800,5000.0', '2,"Dec 2, 2026, 11:00:00 PM",Lari,Run,1900,5.00,1800,5000.0', '3,"Dec 3, 2026, 11:00:00 PM",Lari,Run,1900,5.00,1800,5000.0'].join('\n')
    expect(await importActivityFiles(db, [new File([noWeather], 'activities.csv')])).toMatchObject({ added: 2, duplicates: 1, heatFilled: 0 })
    // pengguna memilih suhu sendiri untuk lari 3 Des
    const d3 = (await db.activities.toArray()).find((a) => a.date === '2026-12-04')!
    await db.activities.update(d3.id, { heat: 0 })
    // 3) arsip Strava baru DENGAN cuaca: lari lama terisi, sensor jam diganti Strava, manual tetap
    const weather = [CSV_HEAD, csvRow(1, 1, '27', 'clear-day'), csvRow(2, 2, '29.6', ''), csvRow(3, 3, '31', '')].join('\n')
    const r = await importActivityFiles(db, [new File([weather], 'activities.csv')])
    expect(r).toMatchObject({ added: 0, duplicates: 3, heatFilled: 3 })
    const by = new Map((await db.activities.toArray()).map((a) => [a.date, a]))
    expect(by.get('2026-12-02')!.heatAuto).toEqual({ level: 2, tempC: 27, source: 'strava' }) // jam 33 → Strava 27
    expect(by.get('2026-12-03')!.heatAuto).toEqual({ level: 3, tempC: 29.6, source: 'strava' })
    expect(by.get('2026-12-04')!.heat).toBe(0) // manual tidak berubah
    expect(runHeatOf(by.get('2026-12-04')!)?.source).toBe('manual')
    // 4) impor ulang yang sama: tidak ada yang berubah
    expect(await importActivityFiles(db, [new File([weather], 'activities.csv')])).toMatchObject({ heatFilled: 0 })
    // 5) GPX jam lagi: tidak menimpa suhu Strava
    expect(await importActivityFiles(db, [new File([gpx(Array.from({ length: 181 }, () => 35), '2026-12-02T23:00:00Z', 0.00025)], 'jam2.gpx')])).toMatchObject({ heatFilled: 0 })
  })

  it('pengaruh panas memakai suhu Strava, tidak memakai sensor jam', () => {
    const run = (i: number, heatAuto: Activity['heatAuto']): Activity => ({ id: `r${i}`, source: 'strava', dedupeKey: `s${i}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-01') + i * 86400e3, date: new Date(Date.parse('2026-12-01') + i * 86400e3).toISOString().slice(0, 10), distanceKm: 8, movingSec: 8 * (heatAuto?.level === 3 ? 420 : 400), elapsedSec: 3500, elevationGainM: 10, avgHr: 145, maxHr: 160, importedAt: 1, ...(heatAuto ? { heatAuto } : {}) })
    const types = new Map<string, 'easy'>()
    const list = Array.from({ length: 12 }, (_, i) => run(i, (i < 6 ? stravaHeat(24, '') : stravaHeat(31, ''))!))
    list.forEach((a) => types.set(a.id, 'easy'))
    expect(heatEffect(list, types, '2026-12-28').tagged).toBe(12)
    const watchOnly = list.map((a) => ({ ...a, heatAuto: { ...a.heatAuto!, source: 'watch' as const } }))
    expect(heatEffect(watchOnly, types, '2026-12-28').tagged).toBe(0)
  })

  it('suhu otomatis ikut cadangan & tervalidasi', () => {
    const a = { id: newId(), source: 'strava', dedupeKey: 'strava:1', name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: 1, date: '2026-12-01', distanceKm: 5, movingSec: 1800, elapsedSec: 1900, elevationGainM: null, avgHr: null, maxHr: null, importedAt: 1 }
    expect(validActivity({ ...a, heatAuto: { level: 2, tempC: 28.4, source: 'strava' } })).toBe(true)
    expect(validActivity({ ...a, heatAuto: { level: 2, tempC: 28.4, source: 'api' } })).toBe(false)
    expect(validActivity(a)).toBe(true)
  })
})
