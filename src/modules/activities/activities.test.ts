import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import { ActivityFormatError, dataStatus, dataStatusText, gunzip, importActivityFiles, parseActivityFile, parseTrackFile, readZipBytes, listActivities, listZip, parseCsv, parseGpx, parseStravaCsv, parseStravaDate, readZipText, sameRun, saveActivities } from '.'

const fx = (n: string) => new URL(`../../../tests/fixtures/strava/${n}`, import.meta.url)
const text = (n: string) => readFileSync(fx(n), 'utf8')
const file = (n: string) => new File([readFileSync(fx(n))], n)

let db: StudioDB
beforeEach(async () => {
  db = new StudioDB(`a-${newId()}`)
  await db.open()
})
afterEach(async () => {
  db.close()
  await db.delete()
})

describe('csv', () => {
  it('kutip, koma & newline di dalam kutip, CRLF, BOM', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","baris\n2"\r\n"kata ""kutip""",\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'baris\n2'],
      ['kata "kutip"', ''],
    ])
  })
})

describe('tanggal Strava (UTC)', () => {
  it.each([
    ['Dec 13, 2026, 5:30:11 AM', Date.UTC(2026, 11, 13, 5, 30, 11)],
    ['Dec 13, 2026, 12:05:00 AM', Date.UTC(2026, 11, 13, 0, 5, 0)],
    ['Dec 13, 2026, 12:05:00 PM', Date.UTC(2026, 11, 13, 12, 5, 0)],
    ['Dec 13, 2026, 5:30:11 PM', Date.UTC(2026, 11, 13, 17, 30, 11)],
    ['13 Dec 2026, 17:30:11', Date.UTC(2026, 11, 13, 17, 30, 11)],
    ['2026-12-13 05:30:11', Date.UTC(2026, 11, 13, 5, 30, 11)],
  ])('%s', (raw, ms) => expect(parseStravaDate(raw)).toBe(ms))
  it('tidak dikenali → null', () => expect(parseStravaDate('kemarin pagi')).toBeNull())
})

describe('activities.csv Strava', () => {
  const r = parseStravaCsv(text('activities.csv'))
  it('hanya lari; non-lari dihitung; baris rusak dilaporkan', () => {
    expect(r.activities).toHaveLength(41)
    expect(r.nonRun).toBe(2)
    expect(r.issues).toHaveLength(1)
    expect(r.issues[0]!.reason).toMatch(/tanggal tidak dikenali/)
    expect(r.distanceUnitAssumed).toBe(false)
  })
  it('jarak dari kolom meter, waktu bergerak, HR; kosong → null', () => {
    const a = r.activities[0]!
    expect(a).toMatchObject({ source: 'strava', dedupeKey: 'strava:15000000001', sport: 'run', distanceKm: 6, movingSec: 2160, elapsedSec: 2268, avgHr: 148, maxHr: 170 })
    const trail = r.activities.find((x) => x.sport === 'trail-run')!
    expect(trail.avgHr).toBeNull()
    expect(trail.maxHr).toBeNull()
  })
  it('kolom jarak tunggal → satuan diasumsikan km & ditandai', () => {
    const r2 = parseStravaCsv('Activity ID,Activity Date,Activity Type,Distance,Elapsed Time\n1,"Dec 1, 2026, 6:00:00 AM",Run,5.2,1800\n')
    expect(r2.distanceUnitAssumed).toBe(true)
    expect(r2.activities[0]!.distanceKm).toBe(5.2)
    expect(r2.activities[0]!.movingSec).toBeNull()
  })
  it('file lain → error jelas', () => {
    expect(() => parseStravaCsv('Nama,Umur\nA,1\n')).toThrow(ActivityFormatError)
  })
})

describe('GPX', () => {
  it('jarak, waktu bergerak & HR dari titik rute', () => {
    const r = parseGpx(text('zepp-run.gpx'), 'zepp-run.gpx')
    const a = r.activities[0]!
    expect(a.name).toBe('Lari Zepp')
    expect(a.distanceKm).toBeGreaterThan(5.9)
    expect(a.distanceKm).toBeLessThan(6.1)
    expect(a.movingSec).toBe(1995)
    expect(a.avgHr).toBeGreaterThan(140)
    expect(a.maxHr).toBe(159)
  })
  it('GPX sepeda dilewati', () => {
    expect(parseGpx('<gpx><trk><type>cycling</type></trk></gpx>').nonRun).toBe(1)
  })
})

/** ZIP64 sungguhan (EOCD64 + locator + extra 0x0001) dengan satu entri stored. */
function zip64(name: string, content: string): Blob {
  const enc = new TextEncoder()
  const n = enc.encode(name)
  const data = enc.encode(content)
  const local = new DataView(new ArrayBuffer(30 + n.length))
  local.setUint32(0, 0x04034b50, true)
  local.setUint16(26, n.length, true)
  new Uint8Array(local.buffer).set(n, 30)
  const cdLen = 46 + n.length + 28
  const cd = new DataView(new ArrayBuffer(cdLen))
  cd.setUint32(0, 0x02014b50, true)
  cd.setUint32(20, 0xffffffff, true)
  cd.setUint32(24, 0xffffffff, true)
  cd.setUint16(28, n.length, true)
  cd.setUint16(30, 28, true)
  cd.setUint32(42, 0xffffffff, true)
  new Uint8Array(cd.buffer).set(n, 46)
  const e = 46 + n.length
  cd.setUint16(e, 1, true)
  cd.setUint16(e + 2, 24, true)
  cd.setBigUint64(e + 4, BigInt(data.length), true)
  cd.setBigUint64(e + 12, BigInt(data.length), true)
  cd.setBigUint64(e + 20, 0n, true)
  const cdOffset = local.byteLength + data.length
  const rec = new DataView(new ArrayBuffer(56))
  rec.setUint32(0, 0x06064b50, true)
  rec.setBigUint64(32, 1n, true)
  rec.setBigUint64(40, BigInt(cdLen), true)
  rec.setBigUint64(48, BigInt(cdOffset), true)
  const loc = new DataView(new ArrayBuffer(20))
  loc.setUint32(0, 0x07064b50, true)
  loc.setBigUint64(8, BigInt(cdOffset + cdLen), true)
  const eocd = new DataView(new ArrayBuffer(22))
  eocd.setUint32(0, 0x06054b50, true)
  eocd.setUint16(10, 0xffff, true)
  eocd.setUint32(12, 0xffffffff, true)
  eocd.setUint32(16, 0xffffffff, true)
  return new Blob([local, data, cd, rec, loc, eocd])
}

describe('ZIP', () => {
  it('deflate: cari activities.csv tanpa membaca media', async () => {
    const z = new Blob([readFileSync(fx('strava-export.zip'))])
    const entries = await listZip(z)
    expect(entries.map((x) => x.name)).toContain('media/foto.jpg')
    const csv = entries.find((x) => x.name === 'activities.csv')!
    expect(await readZipText(z, csv)).toBe(text('activities.csv'))
  })
  it('stored dalam subfolder + ZIP64', async () => {
    const z = new Blob([readFileSync(fx('strava-stored-zip64.zip'))])
    const [entry] = await listZip(z)
    expect(entry!.name).toBe('export_123/activities.csv')
    expect(await readZipText(z, entry!)).toBe(text('activities.csv'))
    const z64 = zip64('activities.csv', 'Activity ID\n1\n')
    const [e64] = await listZip(z64)
    expect(e64).toMatchObject({ name: 'activities.csv', size: 14, localOffset: 0 })
    expect(await readZipText(z64, e64!)).toBe('Activity ID\n1\n')
  })
  it('bukan ZIP / terpotong → error', async () => {
    await expect(listZip(new Blob(['bukan zip']))).rejects.toThrow(/Bukan file ZIP/)
  })
})

describe('import', () => {
  it('ZIP Strava + GPX: duplikat lintas sumber & import ulang dilewati', async () => {
    const r = await importActivityFiles(db, [file('strava-export.zip'), file('zepp-run.gpx'), file('dup-of-strava.gpx')])
    expect(r).toMatchObject({ files: 3, added: 42, duplicates: 1, nonRun: 2 })
    expect(r.issues).toHaveLength(1)
    const again = await importActivityFiles(db, [file('strava-stored-zip64.zip')])
    expect(again).toMatchObject({ added: 0, duplicates: 41 })
    const list = await listActivities(db)
    expect(list).toHaveLength(42)
    expect(list[0]!.startTime).toBeGreaterThanOrEqual(list[1]!.startTime)
  })
  it('format tidak didukung dilaporkan per file, file lain tetap masuk', async () => {
    const r = await importActivityFiles(db, [new File(['x'], 'lari.fit'), file('zepp-run.gpx')])
    expect(r.added).toBe(1)
    expect(r.issues[0]!.reason).toMatch(/bukan file FIT|terlalu pendek/)
  })
  it('sameRun: toleransi waktu & jarak', async () => {
    expect(sameRun({ startTime: 0, distanceKm: 10 }, { startTime: 90_000, distanceKm: 10.3 })).toBe(true)
    expect(sameRun({ startTime: 0, distanceKm: 10 }, { startTime: 200_000, distanceKm: 10 })).toBe(false)
    expect(sameRun({ startTime: 0, distanceKm: 10 }, { startTime: 0, distanceKm: 12 })).toBe(false)
    expect((await saveActivities(db, [])).added).toBe(0)
  })
})

describe('rekaman per lari di arsip Strava & file FIT/TCX (10K)', () => {
  const trk = (n: string) => new File([readFileSync(new URL(`../../../tests/fixtures/tracks/${n}`, import.meta.url))], n)
  it('ZIP: activities.csv + .fit.gz / .gpx.gz / .tcx.gz → rekaman ditautkan lewat kolom Filename; file hilang dilewati', async () => {
    const r = await parseActivityFile(file('strava-tracks.zip'))
    expect(r.activities).toHaveLength(4)
    expect(r.nonRun).toBe(1)
    expect(r.issues).toEqual([])
    const by = new Map(r.streams!.map((x) => [x.dedupeKey, x.stream]))
    expect([...by.keys()].sort()).toEqual(['strava:16000000001', 'strava:16000000002', 'strava:16000000003'])
    const fit = by.get('strava:16000000001')!
    expect(fit.t.length).toBe(30 * 60 + 1) // termasuk record compressed timestamp
    expect(fit.hr!.every((h) => h === 125)).toBe(true)
    expect(fit.d.at(-1)!).toBeCloseTo(5000, -1)
    expect(fit.cad![10]).toBe(170) // cadence per kaki ×2
    const tcx = by.get('strava:16000000003')! // treadmill: tanpa posisi, jarak dari DistanceMeters
    expect(tcx.hr![5]).toBe(160)
    expect(tcx.d.at(-1)!).toBeCloseTo(3333, -1)
    expect(tcx.moving.filter(Boolean).length).toBeGreaterThan(1100)
    expect(by.get('strava:16000000002')!.hr![3]).toBe(145)
    expect(JSON.stringify(r.streams)).not.toMatch(/lat|lon|-6\.\d{4}/) // koordinat tidak disimpan
  })
  it('lari yang sudah punya rekaman tidak dibaca ulang', async () => {
    const r = await parseActivityFile(file('strava-tracks.zip'), { haveStream: new Set(['strava:16000000001']) })
    expect(r.streams!.map((x) => x.dedupeKey).sort()).toEqual(['strava:16000000002', 'strava:16000000003'])
  })
  it('impor CSV dulu lalu ZIP: lari tidak dobel, rekaman ditambahkan; impor ulang tidak menambah apa pun', async () => {
    const steps: number[] = []
    expect(await importActivityFiles(db, [file('strava-tracks.csv')])).toMatchObject({ added: 4, streamsAdded: 0 })
    expect(await importActivityFiles(db, [file('strava-tracks.zip')], (d) => steps.push(d))).toMatchObject({ added: 0, duplicates: 4, streamsAdded: 3 })
    expect(steps).toEqual([1, 2, 3, 4])
    expect(await importActivityFiles(db, [file('strava-tracks.zip')])).toMatchObject({ added: 0, streamsAdded: 0 })
    expect(await db.activities.count()).toBe(4)
    expect(await db.activityStreams.count()).toBe(3)
  })
  it('file FIT lepas → lari baru + rekaman; FIT bersepeda dilewati; bukan FIT → masalah', async () => {
    const r = await importActivityFiles(db, [trk('solo-run.fit')])
    expect(r).toMatchObject({ added: 1, streamsAdded: 1 })
    const a = (await listActivities(db))[0]!
    expect(a.distanceKm).toBeCloseTo((25 * 60) / 330, 1)
    expect(a.maxHr).toBe(175)
    const z = new Blob([readFileSync(fx('strava-tracks.zip'))])
    const ride = (await listZip(z)).find((e) => e.name.endsWith('16000000005.fit.gz'))!
    expect(parseTrackFile('ride.fit', await gunzip(await readZipBytes(z, ride))).nonRun).toBe(1)
    expect(() => parseTrackFile('x.fit', new Uint8Array(20))).toThrow(ActivityFormatError)
  })
})

describe('10L status data per lari', () => {
  const ch = (fileName: string, hr = true, cad = true, ele = true) => ({ fileName, hr, cad, ele })
  it('Strava ringkasan saja → tidak lengkap + saran impor ulang', () => {
    const st = dataStatus({ source: 'strava', name: 'Morning Run', sportRaw: 'Run' }, null)
    expect(st).toEqual({ summary: 'strava', track: null })
    expect(dataStatusText(st)).toMatchObject({ full: false, source: 'Strava (arsip ZIP)' })
    expect(dataStatusText(st).detail).toMatch(/activities\.csv.*Impor ulang ZIP/)
  })
  it('Strava + FIT dari arsip; Zepp GPX; kanal yang tidak ada disebut', () => {
    const s1 = dataStatus({ source: 'strava', name: 'Morning Run', sportRaw: 'Run' }, ch('16000000001.fit.gz', true, false, true))
    expect(s1.track).toMatchObject({ origin: 'strava', format: 'FIT' })
    expect(dataStatusText(s1).detail).toMatch(/FIT dari arsip Strava.*HR, elevasi · tanpa cadence/)
    const s2 = dataStatus({ source: 'gpx', name: 'Outdoor running', sportRaw: 'GPX' }, ch('Zepp20261201070000.gpx'))
    expect(s2).toMatchObject({ summary: 'zepp', track: { origin: 'zepp', format: 'GPX' } })
    expect(dataStatusText(s2)).toMatchObject({ full: true, source: 'GPX Zepp' })
    const s3 = dataStatus({ source: 'strava', name: 'Lari', sportRaw: 'Run' }, ch('Zepp2026.gpx'))
    expect(s3).toMatchObject({ summary: 'strava', track: { origin: 'zepp' } })
  })
})
