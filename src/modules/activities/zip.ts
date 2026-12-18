/**
 * Pembaca ZIP minimal berbasis Blob.slice: hanya membaca central directory lalu satu entri yang
 * diminta. Arsip Strava bisa berukuran GB (foto/media) — file TIDAK pernah dimuat utuh ke memori.
 * Mendukung metode stored (0) & deflate (8, via DecompressionStream bawaan browser) serta ZIP64.
 */
export interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  size: number
  localOffset: number
}

export class ZipError extends Error {}

const u16 = (v: DataView, o: number) => v.getUint16(o, true)
const u32 = (v: DataView, o: number) => v.getUint32(o, true)
const u64 = (v: DataView, o: number) => Number(v.getBigUint64(o, true))

async function view(blob: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await blob.slice(start, end).arrayBuffer())
}

export async function listZip(blob: Blob): Promise<ZipEntry[]> {
  const tailLen = Math.min(blob.size, 22 + 65535)
  const tail = await view(blob, blob.size - tailLen, blob.size)
  let eocd = -1
  for (let i = tail.byteLength - 22; i >= 0; i--)
    if (u32(tail, i) === 0x06054b50) {
      eocd = i
      break
    }
  if (eocd < 0) throw new ZipError('Bukan file ZIP yang valid.')
  let count = u16(tail, eocd + 10)
  let cdSize = u32(tail, eocd + 12)
  let cdOffset = u32(tail, eocd + 16)
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff || count === 0xffff) {
    // ZIP64: locator tepat sebelum EOCD.
    const loc = eocd - 20
    if (loc < 0 || u32(tail, loc) !== 0x07064b50) throw new ZipError('ZIP64 tidak dikenali.')
    const recOffset = u64(tail, loc + 8)
    const rec = await view(blob, recOffset, recOffset + 56)
    if (u32(rec, 0) !== 0x06064b50) throw new ZipError('ZIP64 tidak dikenali.')
    count = u64(rec, 32)
    cdSize = u64(rec, 40)
    cdOffset = u64(rec, 48)
  }
  if (cdOffset + cdSize > blob.size) throw new ZipError('File ZIP terpotong (unduhan belum selesai?).')
  const cd = await view(blob, cdOffset, cdOffset + cdSize)
  const dec = new TextDecoder()
  const out: ZipEntry[] = []
  let p = 0
  for (let n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (u32(cd, p) !== 0x02014b50) throw new ZipError('Central directory ZIP rusak.')
    const method = u16(cd, p + 10)
    let compressedSize = u32(cd, p + 20)
    let size = u32(cd, p + 24)
    const nameLen = u16(cd, p + 28)
    const extraLen = u16(cd, p + 30)
    const commentLen = u16(cd, p + 32)
    let localOffset = u32(cd, p + 42)
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen))
    // Extra ZIP64 (0x0001): nilai 0xFFFFFFFF diganti 64-bit, berurutan size, csize, offset.
    let e = p + 46 + nameLen
    const eEnd = e + extraLen
    while (e + 4 <= eEnd) {
      const tag = u16(cd, e)
      const len = u16(cd, e + 2)
      if (tag === 0x0001) {
        let q = e + 4
        if (size === 0xffffffff) {
          size = u64(cd, q)
          q += 8
        }
        if (compressedSize === 0xffffffff) {
          compressedSize = u64(cd, q)
          q += 8
        }
        if (localOffset === 0xffffffff) localOffset = u64(cd, q)
      }
      e += 4 + len
    }
    out.push({ name, method, compressedSize, size, localOffset })
    p = eEnd + commentLen
  }
  return out
}

async function entryStream(blob: Blob, entry: ZipEntry, maxBytes: number): Promise<{ raw: Blob; inflate: boolean }> {
  if (entry.size > maxBytes) throw new ZipError(`${entry.name} terlalu besar (${Math.round(entry.size / 1048576)} MB).`)
  const lh = await view(blob, entry.localOffset, entry.localOffset + 30)
  if (u32(lh, 0) !== 0x04034b50) throw new ZipError('Header file ZIP rusak.')
  const start = entry.localOffset + 30 + u16(lh, 26) + u16(lh, 28)
  const raw = blob.slice(start, start + entry.compressedSize)
  if (entry.method === 0) return { raw, inflate: false }
  if (entry.method !== 8) throw new ZipError(`Metode kompresi ${entry.method} tidak didukung.`)
  if (typeof DecompressionStream === 'undefined') throw new ZipError('Browser ini tidak bisa membuka ZIP. Ekstrak dulu lalu pilih activities.csv.')
  return { raw, inflate: true }
}

/** Baca satu entri sebagai teks (UTF-8). maxBytes melindungi memori HP. */
export async function readZipText(blob: Blob, entry: ZipEntry, maxBytes = 64 * 1024 * 1024): Promise<string> {
  const { raw, inflate } = await entryStream(blob, entry, maxBytes)
  if (!inflate) return raw.text()
  return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
}

/** Baca satu entri sebagai byte (10K: file rekaman per lari di folder activities/ arsip Strava). */
export async function readZipBytes(blob: Blob, entry: ZipEntry, maxBytes = 32 * 1024 * 1024): Promise<Uint8Array> {
  const { raw, inflate } = await entryStream(blob, entry, maxBytes)
  if (!inflate) return new Uint8Array(await raw.arrayBuffer())
  return new Uint8Array(await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
}

/** Buka gzip (.fit.gz / .gpx.gz / .tcx.gz) dengan DecompressionStream bawaan browser. */
export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new ZipError('Browser ini tidak bisa membuka file .gz.')
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
