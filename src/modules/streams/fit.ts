/**
 * Pembaca FIT minimal (Phase 10K) — tanpa library. Hanya pesan `record` (global 20) yang dibaca:
 * waktu, posisi, ketinggian, HR, cadence, jarak. Pesan lain dilewati sesuai definisinya.
 * Referensi format: Garmin FIT SDK (header 12/14 byte, record header normal & compressed timestamp,
 * definition message dengan field developer). Nilai "invalid" FIT (0xFF, 0xFFFF, …) → null.
 */
import type { GpxPoint } from './gpx'

export class FitError extends Error {}

/** Detik antara epoch Unix dan epoch FIT (31 Des 1989 00:00 UTC). */
const FIT_EPOCH = 631065600
const SEMI = 180 / 2 ** 31

interface FieldDef {
  num: number
  size: number
  base: number
}
interface MsgDef {
  global: number
  little: boolean
  fields: FieldDef[]
  devSize: number
  size: number
}

/** Baca satu nilai skalar dari field; null bila invalid / ukuran tak cocok tipe dasar. */
function readField(v: DataView, o: number, f: FieldDef, little: boolean): number | null {
  const t = f.base & 0x1f
  switch (t) {
    case 0x00: // enum
    case 0x02: // uint8
    case 0x0a: // uint8z
      if (f.size < 1) return null
      return v.getUint8(o) === (t === 0x0a ? 0 : 0xff) ? null : v.getUint8(o)
    case 0x01: // sint8
      return v.getInt8(o) === 0x7f ? null : v.getInt8(o)
    case 0x03: // sint16
      if (f.size < 2) return null
      return v.getInt16(o, little) === 0x7fff ? null : v.getInt16(o, little)
    case 0x04: // uint16
    case 0x0b: // uint16z
      if (f.size < 2) return null
      return v.getUint16(o, little) === (t === 0x0b ? 0 : 0xffff) ? null : v.getUint16(o, little)
    case 0x05: // sint32
      if (f.size < 4) return null
      return v.getInt32(o, little) === 0x7fffffff ? null : v.getInt32(o, little)
    case 0x06: // uint32
    case 0x0c: // uint32z
      if (f.size < 4) return null
      return v.getUint32(o, little) === (t === 0x0c ? 0 : 0xffffffff) ? null : v.getUint32(o, little)
    default:
      return null
  }
}

/** File FIT → titik rekaman (urut waktu, tanpa duplikat waktu). Melempar FitError bila bukan FIT. */
export const parseFitPoints = (bytes: Uint8Array): GpxPoint[] => parseFit(bytes).points

/** FIT sport enum: 1 = lari (lainnya mis. 2 sepeda, 11 jalan). null bila tidak tercatat. */
export const FIT_SPORT_RUN = 1

export function parseFit(bytes: Uint8Array): { points: GpxPoint[]; sport: number | null } {
  let sport: number | null = null
  if (bytes.length < 14) throw new FitError('file FIT terlalu pendek')
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const hdr = v.getUint8(0)
  if ((hdr !== 12 && hdr !== 14) || String.fromCharCode(...bytes.subarray(8, 12)) !== '.FIT') throw new FitError('bukan file FIT')
  const end = Math.min(bytes.length, hdr + v.getUint32(4, true))
  const defs = new Map<number, MsgDef>()
  const pts: GpxPoint[] = []
  let p = hdr
  let lastTs = 0
  while (p < end) {
    const rh = v.getUint8(p++)
    if (rh & 0x80) {
      // compressed timestamp header: tipe lokal bit 5–6, offset waktu bit 0–4
      const def = defs.get((rh >> 5) & 0x03)
      if (!def) throw new FitError('pesan tanpa definisi')
      const off = rh & 0x1f
      let ts = (lastTs & ~0x1f) + off
      if (off < (lastTs & 0x1f)) ts += 0x20
      lastTs = ts
      if (p + def.size > end) break
      if (def.global === 20) pushRecord(v, p, def, pts, ts)
      p += def.size
      continue
    }
    const local = rh & 0x0f
    if (rh & 0x40) {
      // definition message
      if (p + 5 > end) break
      const little = v.getUint8(p + 1) === 0
      const global = v.getUint16(p + 2, little)
      const n = v.getUint8(p + 4)
      p += 5
      const fields: FieldDef[] = []
      for (let i = 0; i < n; i++, p += 3) fields.push({ num: v.getUint8(p), size: v.getUint8(p + 1), base: v.getUint8(p + 2) })
      let devSize = 0
      if (rh & 0x20) {
        const nd = v.getUint8(p++)
        for (let i = 0; i < nd; i++, p += 3) devSize += v.getUint8(p + 1)
      }
      defs.set(local, { global, little, fields, devSize, size: fields.reduce((s, f) => s + f.size, 0) + devSize })
      continue
    }
    const def = defs.get(local)
    if (!def) throw new FitError('pesan tanpa definisi')
    if (p + def.size > end) break
    if (def.global === 20) {
      const tsField = findField(v, p, def, 253)
      if (tsField !== null) lastTs = tsField
      pushRecord(v, p, def, pts, tsField)
    } else {
      const tsField = findField(v, p, def, 253)
      if (tsField !== null) lastTs = tsField
      // sport (global 12, field 0) atau session (global 18, field 5)
      if (sport === null && (def.global === 12 || def.global === 18)) sport = findField(v, p, def, def.global === 12 ? 0 : 5)
    }
    p += def.size
  }
  pts.sort((a, b) => a.t - b.t)
  return { points: pts.filter((x, i) => i === 0 || x.t > pts[i - 1]!.t), sport }
}

function findField(v: DataView, p: number, def: MsgDef, num: number): number | null {
  let o = p
  for (const f of def.fields) {
    if (f.num === num) return readField(v, o, f, def.little)
    o += f.size
  }
  return null
}

function pushRecord(v: DataView, p: number, def: MsgDef, pts: GpxPoint[], ts: number | null) {
  if (ts === null) return
  let o = p
  let lat: number | null = null
  let lon: number | null = null
  let alt: number | null = null
  let hr: number | null = null
  let cad: number | null = null
  let dist: number | null = null
  let temp: number | null = null
  for (const f of def.fields) {
    const x = readField(v, o, f, def.little)
    o += f.size
    if (x === null) continue
    if (f.num === 0) lat = x * SEMI
    else if (f.num === 1) lon = x * SEMI
    else if (f.num === 2 && alt === null) alt = x / 5 - 500
    else if (f.num === 78) alt = x / 5 - 500 // enhanced_altitude diutamakan
    else if (f.num === 3) hr = x
    else if (f.num === 4) cad = x
    else if (f.num === 5) dist = x / 100
    else if (f.num === 13) temp = x // 0.11.21: temperature (sint8, °C)
  }
  const okPos = lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)
  pts.push({
    t: (ts + FIT_EPOCH) * 1000,
    lat: okPos ? lat : null,
    lon: okPos ? lon : null,
    dist,
    ele: alt !== null && alt > -500 && alt < 9000 ? alt : null,
    hr: hr !== null && hr >= 30 && hr <= 240 ? hr : null,
    cad: cad !== null && cad > 0 && cad < 260 ? cad : null,
    temp,
  })
}
