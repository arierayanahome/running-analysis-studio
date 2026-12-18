/**
 * Fixture sintetis Phase 10K (tanpa data pribadi): arsip "Strava" berisi activities.csv + rekaman per lari
 * (activities/*.fit.gz, *.gpx.gz, *.tcx.gz), salinan activities.csv saja, dan satu file FIT lepas.
 * Jalankan: node scripts/make-track-fixtures.mjs
 * Hasil: tests/fixtures/strava/strava-tracks.zip, tests/fixtures/strava/strava-tracks.csv, tests/fixtures/tracks/solo-run.fit
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { crc32, deflateRawSync, gzipSync } from 'node:zlib'

const FIT_EPOCH = 631065600
const START = { a: '2026-12-13T23:00:00Z', b: '2026-12-14T23:00:00Z', c: '2026-12-15T23:00:00Z', d: '2026-12-16T23:00:00Z', ride: '2026-12-12T23:00:00Z', solo: '2026-12-17T23:00:00Z' }

/** Encoder FIT minimal: file_id, sport, record (waktu, posisi, HR, cadence, jarak, ketinggian), session. */
export function encodeFit({ start, minutes, paceSec, hr, sport = 1, gps = true, compressedEvery = 0 }) {
  const out = []
  const u8 = (v) => out.push(v & 0xff)
  const u16 = (v) => { u8(v); u8(v >> 8) }
  const u32 = (v) => { u16(v & 0xffff); u16((v >>> 16) & 0xffff) }
  const def = (local, global, fields) => { u8(0x40 | local); u8(0); u8(0); u16(global); u8(fields.length); for (const [n, s, b] of fields) { u8(n); u8(s); u8(b) } }
  const t0 = Math.round(Date.parse(start) / 1000) - FIT_EPOCH
  def(0, 0, [[0, 1, 0x00], [4, 4, 0x86]]) // file_id: type, time_created
  u8(0); u8(4); u32(t0)
  def(1, 12, [[0, 1, 0x00]]) // sport
  u8(1); u8(sport)
  def(2, 20, [[253, 4, 0x86], [0, 4, 0x85], [1, 4, 0x85], [3, 1, 0x02], [4, 1, 0x02], [5, 4, 0x86], [78, 4, 0x86]])
  // record tanpa timestamp (untuk header compressed timestamp)
  def(3, 20, [[0, 4, 0x85], [1, 4, 0x85], [3, 1, 0x02], [4, 1, 0x02], [5, 4, 0x86]])
  const lat0 = -6.2, lon0 = 106.8
  const semi = (deg) => Math.round((deg / 180) * 2 ** 31)
  let dist = 0
  for (let s = 0; s <= minutes * 60; s++) {
    if (s) dist += 1000 / paceSec
    const lat = lat0 + dist / 111320
    const h = typeof hr === 'function' ? hr(s) : hr
    if (compressedEvery && s % compressedEvery !== 0) {
      u8(0x80 | (3 << 5) | ((t0 + s) & 0x1f))
      u32(gps ? semi(lat) : 0x7fffffff); u32(gps ? semi(lon0) : 0x7fffffff); u8(h); u8(85); u32(Math.round(dist * 100))
    } else {
      u8(2); u32(t0 + s); u32(gps ? semi(lat) : 0x7fffffff); u32(gps ? semi(lon0) : 0x7fffffff); u8(h); u8(85); u32(Math.round(dist * 100)); u32(Math.round((30 + 500) * 5))
    }
  }
  def(4, 18, [[253, 4, 0x86], [5, 1, 0x00]]) // session: sport
  u8(4); u32(t0 + minutes * 60); u8(sport)
  const data = Buffer.from(out)
  const hdr = Buffer.alloc(14)
  hdr[0] = 14; hdr[1] = 0x20; hdr.writeUInt16LE(2132, 2); hdr.writeUInt32LE(data.length, 4); hdr.write('.FIT', 8, 'ascii')
  return Buffer.concat([hdr, data, Buffer.alloc(2)])
}

const iso = (ms) => new Date(ms).toISOString().replace('.000', '')
function gpx(start, minutes, paceSec, hr) {
  const t0 = Date.parse(start)
  let d = 0
  const pts = []
  for (let s = 0; s <= minutes * 60; s++) {
    if (s) d += 1000 / paceSec
    pts.push(`<trkpt lat="${(-6.3 + d / 111320).toFixed(7)}" lon="106.7"><ele>40</ele><time>${iso(t0 + s * 1000)}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${hr}</gpxtpx:hr><gpxtpx:cad>86</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions></trkpt>`)
  }
  return `<?xml version="1.0"?><gpx version="1.1" creator="fixture" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><name>Lari B</name><type>running</type><trkseg>${pts.join('')}</trkseg></trk></gpx>`
}
function tcx(start, minutes, paceSec, hr) {
  const t0 = Date.parse(start)
  let d = 0
  const pts = []
  for (let s = 0; s <= minutes * 60; s++) {
    if (s) d += 1000 / paceSec
    pts.push(`<Trackpoint><Time>${iso(t0 + s * 1000)}</Time><DistanceMeters>${d.toFixed(1)}</DistanceMeters><HeartRateBpm><Value>${hr}</Value></HeartRateBpm><Extensions><ns3:TPX><ns3:RunCadence>86</ns3:RunCadence></ns3:TPX></Extensions></Trackpoint>`)
  }
  return `<?xml version="1.0"?><TrainingCenterDatabase xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Activities><Activity Sport="Running"><Id>${iso(t0)}</Id><Lap StartTime="${iso(t0)}"><Track>${pts.join('')}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`
}

/** ZIP sederhana: entri .gz disimpan (method 0), activities.csv di-deflate (method 8). */
function zip(entries) {
  const locals = []
  const central = []
  let off = 0
  for (const { name, data, deflate } of entries) {
    const body = deflate ? deflateRawSync(data) : data
    const nm = Buffer.from(name)
    const crc = crc32(data)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(deflate ? 8 : 0, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26)
    locals.push(lh, nm, body)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(deflate ? 8 : 0, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42)
    central.push(ch, nm)
    off += 30 + nm.length + body.length
  }
  const cd = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(off, 16)
  return Buffer.concat([...locals, cd, eocd])
}

const stravaDate = (s) => {
  const d = new Date(s)
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]
  const h = d.getUTCHours()
  return `"${M} ${d.getUTCDate()}, ${d.getUTCFullYear()}, ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')}:00 ${h < 12 ? 'AM' : 'PM'}"`
}
const head = 'Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Max Heart Rate,Filename,Moving Time,Distance,Elevation Gain,Average Heart Rate'
const row = (id, start, name, type, min, paceSec, hr, file) => {
  const m = Math.round((min * 60 * 1000) / paceSec)
  return `${id},${stravaDate(start)},${name},${type},${min * 60},${(m / 1000).toFixed(2)},${hr + 5},${file},${min * 60},${m},5,${hr}`
}
const csv = [
  head,
  row(16000000001, START.a, 'Lari FIT', 'Run', 30, 360, 125, 'activities/16000000001.fit.gz'),
  row(16000000002, START.b, 'Lari GPX', 'Run', 20, 360, 145, 'activities/16000000002.gpx.gz'),
  row(16000000003, START.c, 'Treadmill TCX', 'Run', 20, 360, 160, 'activities/16000000003.tcx.gz'),
  row(16000000004, START.d, 'Lari tanpa file', 'Run', 25, 360, 150, 'activities/16000000004.fit.gz'),
  row(16000000005, START.ride, 'Sepeda', 'Ride', 60, 120, 130, 'activities/16000000005.fit.gz'),
].join('\n') + '\n'

mkdirSync('tests/fixtures/strava', { recursive: true })
mkdirSync('tests/fixtures/tracks', { recursive: true })
writeFileSync('tests/fixtures/strava/strava-tracks.csv', csv)
writeFileSync(
  'tests/fixtures/strava/strava-tracks.zip',
  zip([
    { name: 'activities.csv', data: Buffer.from(csv), deflate: true },
    { name: 'activities/16000000001.fit.gz', data: gzipSync(encodeFit({ start: START.a, minutes: 30, paceSec: 360, hr: 125, compressedEvery: 4 })) },
    { name: 'activities/16000000002.gpx.gz', data: gzipSync(Buffer.from(gpx(START.b, 20, 360, 145))) },
    { name: 'activities/16000000003.tcx.gz', data: gzipSync(Buffer.from(tcx(START.c, 20, 360, 160))) },
    { name: 'activities/16000000005.fit.gz', data: gzipSync(encodeFit({ start: START.ride, minutes: 60, paceSec: 120, hr: 130, sport: 2 })) },
  ]),
)
writeFileSync('tests/fixtures/tracks/solo-run.fit', encodeFit({ start: START.solo, minutes: 25, paceSec: 330, hr: (s) => (s < 600 ? 140 : 175) }))
console.log('ok')
