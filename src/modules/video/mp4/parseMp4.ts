/**
 * Parser metadata MP4/MOV minimal (ISO BMFF), tanpa dependency.
 *
 * Membaca hanya header kotak tingkat atas + isi kotak `moov` (biasanya < beberapa MB),
 * sehingga aman untuk file 4K berukuran beberapa GB. `mdat` (data video) tidak dibaca.
 *
 * Prinsip: nilai yang tidak dapat dipastikan dikembalikan sebagai `null`, tidak ditebak.
 */
import type { ByteSource } from './byteSource'

export type CodecFamily = 'h264' | 'hevc' | 'vp9' | 'av1' | 'other'

export interface Mp4FrameTiming {
  /** Jumlah sampel (frame) di track video. */
  sampleCount: number
  /** FPS nominal = timescale / durasi-frame yang paling sering. */
  nominalFps: number
  /** FPS rata-rata = jumlah frame / durasi track. */
  averageFps: number
  /** true bila semua durasi frame sama (CFR). */
  constant: boolean
  minFrameDuration: number
  maxFrameDuration: number
}

export interface Mp4VideoTrack {
  codecTag: string
  codecFamily: CodecFamily
  /** String codec RFC 6381 (mis. "avc1.640028") untuk cek dukungan browser; null bila tak dapat disusun. */
  codecString: string | null
  profileLabel: string | null
  bitDepth: number | null
  codedWidth: number
  codedHeight: number
  /** Rotasi tampilan searah jarum jam (0/90/180/270). */
  rotation: 0 | 90 | 180 | 270
  displayWidth: number
  displayHeight: number
  durationSec: number | null
  timing: Mp4FrameTiming | null
  keyframeCount: number | null
  /** Rata-rata jarak keyframe (frame). Besar = seek lebih lambat. */
  averageGop: number | null
  encoderName: string | null
}

export interface Mp4Info {
  majorBrand: string | null
  durationSec: number | null
  creationTime: Date | null
  moovAtEnd: boolean
  video: Mp4VideoTrack | null
}

export class Mp4ParseError extends Error {}

const MAX_MOOV_BYTES = 64 * 1024 * 1024
const MAC_EPOCH_OFFSET = 2082844800 // detik 1904-01-01 -> 1970-01-01

interface Box {
  type: string
  start: number
  headerSize: number
  size: number
}

const fourcc = (b: Uint8Array, o: number) => String.fromCharCode(b[o]!, b[o + 1]!, b[o + 2]!, b[o + 3]!)

class Reader {
  readonly view: DataView
  readonly bytes: Uint8Array
  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }
  u8(o: number) {
    return this.view.getUint8(o)
  }
  u16(o: number) {
    return this.view.getUint16(o)
  }
  u32(o: number) {
    return this.view.getUint32(o)
  }
  i32(o: number) {
    return this.view.getInt32(o)
  }
  u64(o: number) {
    return Number(this.view.getBigUint64(o))
  }
}

/** Daftar kotak anak di dalam rentang [start, end) dari buffer. */
function childBoxes(r: Reader, start: number, end: number): Box[] {
  const out: Box[] = []
  let o = start
  while (o + 8 <= end) {
    let size = r.u32(o)
    const type = fourcc(r.bytes, o + 4)
    let headerSize = 8
    if (size === 1) {
      if (o + 16 > end) break
      size = r.u64(o + 8)
      headerSize = 16
    } else if (size === 0) {
      size = end - o
    }
    if (size < headerSize || o + size > end) break
    out.push({ type, start: o, headerSize, size })
    o += size
  }
  return out
}

const find = (r: Reader, parent: Box, type: string) =>
  childBoxes(r, parent.start + parent.headerSize, parent.start + parent.size).find((b) => b.type === type)

const findPath = (r: Reader, parent: Box, path: string[]): Box | undefined =>
  path.reduce<Box | undefined>((box, t) => (box ? find(r, box, t) : undefined), parent)

/** Pindai kotak tingkat atas dengan membaca header saja. */
async function scanTopLevel(src: ByteSource): Promise<Box[]> {
  const out: Box[] = []
  let o = 0
  while (o + 8 <= src.size && out.length < 1000) {
    const h = new Reader(await src.read(o, 16))
    if (h.bytes.byteLength < 8) break
    let size = h.u32(0)
    let headerSize = 8
    if (size === 1) {
      if (h.bytes.byteLength < 16) break
      size = h.u64(8)
      headerSize = 16
    } else if (size === 0) {
      size = src.size - o
    }
    const type = fourcc(h.bytes, 4)
    if (size < headerSize || !/^[\x20-\x7e]{4}$/.test(type)) break
    out.push({ type, start: o, headerSize, size })
    o += size
  }
  return out
}

function parseMvhd(r: Reader, box: Box) {
  const o = box.start + box.headerSize
  const v = r.u8(o)
  const creation = v === 1 ? r.u64(o + 4) : r.u32(o + 4)
  const timescale = v === 1 ? r.u32(o + 20) : r.u32(o + 12)
  const duration = v === 1 ? r.u64(o + 24) : r.u32(o + 16)
  return {
    creationTime: creation > MAC_EPOCH_OFFSET ? new Date((creation - MAC_EPOCH_OFFSET) * 1000) : null,
    durationSec: timescale > 0 && duration > 0 && duration < 0xffffffff ? duration / timescale : null,
  }
}

function parseTkhd(r: Reader, box: Box) {
  const o = box.start + box.headerSize
  const v = r.u8(o)
  const m = o + (v === 1 ? 52 : 40) // awal matriks 3x3
  const a = r.i32(m) / 65536
  const b = r.i32(m + 4) / 65536
  const w = r.u32(m + 36) / 65536
  const h = r.u32(m + 40) / 65536
  const deg = ((Math.round((Math.atan2(b, a) * 180) / Math.PI / 90) * 90) % 360 + 360) % 360
  return { rotation: deg as 0 | 90 | 180 | 270, width: w, height: h }
}

function parseMdhd(r: Reader, box: Box) {
  const o = box.start + box.headerSize
  const v = r.u8(o)
  const timescale = v === 1 ? r.u32(o + 20) : r.u32(o + 12)
  const duration = v === 1 ? r.u64(o + 24) : r.u32(o + 16)
  return { timescale, duration }
}

function parseStts(r: Reader, box: Box, timescale: number): Mp4FrameTiming | null {
  const o = box.start + box.headerSize
  const n = r.u32(o + 4)
  let count = 0
  let total = 0
  let min = Infinity
  let max = 0
  let modeDelta = 0
  let modeCount = 0
  for (let i = 0; i < n; i++) {
    const c = r.u32(o + 8 + i * 8)
    const d = r.u32(o + 12 + i * 8)
    count += c
    total += c * d
    if (d > 0) {
      min = Math.min(min, d)
      max = Math.max(max, d)
    }
    if (c > modeCount) {
      modeCount = c
      modeDelta = d
    }
  }
  if (count === 0 || total === 0 || timescale === 0 || modeDelta === 0) return null
  return {
    sampleCount: count,
    nominalFps: round3(timescale / modeDelta),
    averageFps: round3(count / (total / timescale)),
    // Toleransi pembulatan timescale (mis. 1001/1000) dianggap konstan.
    constant: max - min <= 1,
    minFrameDuration: min / timescale,
    maxFrameDuration: max / timescale,
  }
}

const round3 = (v: number) => Math.round(v * 1000) / 1000
const hex2 = (v: number) => v.toString(16).padStart(2, '0')

function parseAvcC(r: Reader, box: Box) {
  const o = box.start + box.headerSize
  const profile = r.u8(o + 1)
  const compat = r.u8(o + 2)
  const level = r.u8(o + 3)
  let bitDepth: number | null = [100, 110, 122, 244].includes(profile) ? null : 8
  // Ekstensi high-profile: setelah daftar SPS & PPS.
  try {
    let p = o + 5
    const numSps = r.u8(p) & 0x1f
    p += 1
    for (let i = 0; i < numSps; i++) p += 2 + r.u16(p)
    const numPps = r.u8(p)
    p += 1
    for (let i = 0; i < numPps; i++) p += 2 + r.u16(p)
    if ([100, 110, 122, 244].includes(profile) && p + 3 < box.start + box.size) {
      bitDepth = (r.u8(p + 1) & 0x07) + 8
    }
  } catch {
    /* ekstensi tidak ada */
  }
  if (bitDepth === null && profile === 100) bitDepth = 8
  const names: Record<number, string> = { 66: 'Baseline', 77: 'Main', 88: 'Extended', 100: 'High', 110: 'High 10', 122: 'High 4:2:2', 244: 'High 4:4:4' }
  return {
    codecString: `avc1.${hex2(profile)}${hex2(compat)}${hex2(level)}`,
    profileLabel: names[profile] ?? `Profile ${profile}`,
    bitDepth,
  }
}

function parseHvcC(r: Reader, box: Box, tag: string) {
  const o = box.start + box.headerSize
  const b1 = r.u8(o + 1)
  const space = b1 >> 6
  const tier = (b1 >> 5) & 1
  const profileIdc = b1 & 0x1f
  const compat = r.u32(o + 2)
  const constraint = Array.from({ length: 6 }, (_, i) => r.u8(o + 6 + i))
  const level = r.u8(o + 12)
  const bitDepth = (r.u8(o + 17) & 0x07) + 8
  // Bit kompatibilitas ditulis terbalik (RFC 6381 / ISO 14496-15 Annex E).
  let rev = 0
  for (let i = 0; i < 32; i++) if (compat & (1 << i)) rev |= 1 << (31 - i)
  while (constraint.length && constraint[constraint.length - 1] === 0) constraint.pop()
  const parts = [
    tag,
    `${['', 'A', 'B', 'C'][space]}${profileIdc}`,
    (rev >>> 0).toString(16).toUpperCase(),
    `${tier ? 'H' : 'L'}${level}`,
    ...constraint.map((c) => c.toString(16).toUpperCase()),
  ]
  const names: Record<number, string> = { 1: 'Main', 2: 'Main 10', 3: 'Main Still Picture', 4: 'Range Extensions' }
  return { codecString: parts.join('.'), profileLabel: names[profileIdc] ?? `Profile ${profileIdc}`, bitDepth }
}

function codecFamily(tag: string): CodecFamily {
  if (tag === 'avc1' || tag === 'avc3') return 'h264'
  if (tag === 'hvc1' || tag === 'hev1') return 'hevc'
  if (tag === 'vp09') return 'vp9'
  if (tag === 'av01') return 'av1'
  return 'other'
}

function parseVideoTrak(r: Reader, trak: Box): Mp4VideoTrack | null {
  const hdlr = findPath(r, trak, ['mdia', 'hdlr'])
  if (!hdlr || fourcc(r.bytes, hdlr.start + hdlr.headerSize + 8) !== 'vide') return null
  const tkhd = find(r, trak, 'tkhd')
  const mdhd = findPath(r, trak, ['mdia', 'mdhd'])
  const stbl = findPath(r, trak, ['mdia', 'minf', 'stbl'])
  const stsd = stbl && find(r, stbl, 'stsd')
  if (!tkhd || !mdhd || !stbl || !stsd) return null

  const t = parseTkhd(r, tkhd)
  const md = parseMdhd(r, mdhd)
  const entryStart = stsd.start + stsd.headerSize + 8
  const entry = childBoxes(r, entryStart, stsd.start + stsd.size)[0]
  if (!entry) return null
  const codecTag = entry.type
  const e = entry.start + entry.headerSize
  const codedWidth = r.u16(e + 24)
  const codedHeight = r.u16(e + 26)
  const nameLen = Math.min(31, r.u8(e + 42))
  const encoderName = nameLen > 0 ? new TextDecoder().decode(r.bytes.subarray(e + 43, e + 43 + nameLen)).trim() || null : null
  const config = childBoxes(r, e + 78, entry.start + entry.size)
  const avcC = config.find((b) => b.type === 'avcC')
  const hvcC = config.find((b) => b.type === 'hvcC')
  const codec = avcC ? parseAvcC(r, avcC) : hvcC ? parseHvcC(r, hvcC, codecTag) : { codecString: null, profileLabel: null, bitDepth: null }

  const stts = find(r, stbl, 'stts')
  const timing = stts ? parseStts(r, stts, md.timescale) : null
  const stss = find(r, stbl, 'stss')
  // Tanpa stss = setiap frame adalah keyframe (ISO 14496-12).
  const keyframeCount = stss ? r.u32(stss.start + stss.headerSize + 4) : timing ? timing.sampleCount : null
  const swap = t.rotation === 90 || t.rotation === 270
  const w = Math.round(t.width) || codedWidth
  const h = Math.round(t.height) || codedHeight

  return {
    codecTag,
    codecFamily: codecFamily(codecTag),
    codecString: codec.codecString,
    profileLabel: codec.profileLabel,
    bitDepth: codec.bitDepth,
    codedWidth,
    codedHeight,
    rotation: t.rotation,
    displayWidth: swap ? h : w,
    displayHeight: swap ? w : h,
    durationSec: md.timescale > 0 && md.duration > 0 ? md.duration / md.timescale : null,
    timing,
    keyframeCount,
    averageGop: keyframeCount && timing ? round3(timing.sampleCount / keyframeCount) : null,
    encoderName,
  }
}

export async function parseMp4(src: ByteSource): Promise<Mp4Info> {
  const top = await scanTopLevel(src)
  const ftyp = top.find((b) => b.type === 'ftyp')
  const moovBox = top.find((b) => b.type === 'moov')
  if (!moovBox) throw new Mp4ParseError('Kotak "moov" tidak ditemukan — file bukan MP4/MOV yang valid atau terpotong.')
  if (moovBox.size > MAX_MOOV_BYTES) throw new Mp4ParseError('Metadata video terlalu besar untuk dibaca.')
  const mdat = top.find((b) => b.type === 'mdat')

  const majorBrand = ftyp ? fourcc(await src.read(ftyp.start + 8, 4), 0) : null
  const r = new Reader(await src.read(moovBox.start, moovBox.size))
  const moov: Box = { ...moovBox, start: 0 }
  const mvhd = find(r, moov, 'mvhd')
  const header = mvhd ? parseMvhd(r, mvhd) : { creationTime: null, durationSec: null }
  const traks = childBoxes(r, moov.headerSize, moov.size).filter((b) => b.type === 'trak')
  const video = traks.map((t) => parseVideoTrak(r, t)).find((v): v is Mp4VideoTrack => v !== null) ?? null

  return {
    majorBrand,
    durationSec: header.durationSec,
    creationTime: header.creationTime,
    moovAtEnd: mdat !== undefined && moovBox.start > mdat.start,
    video,
  }
}
