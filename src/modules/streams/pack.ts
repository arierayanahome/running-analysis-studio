/**
 * 0.11.60: salinan ringkas semua rekaman lari, supaya aplikasi cepat dibuka.
 * Membaca `activityStreams` berarti HP menyusun ulang jutaan angka satu per satu, padahal hasil olahannya sudah
 * tersimpan (derivedStore) dan isi rekamannya hampir tidak pernah dipakai saat membuka aplikasi.
 * Di sini tiap kanal disimpan sebagai typed array (dibaca sekaligus) dan baru diurai saat pertama kali diakses.
 *
 * - Basis data IndexedDB TERPISAH dan murni cache: sumber kebenaran tetap tabel `activityStreams`.
 * - Tanpa kehilangan angka: kanal yang tidak pas di Int16/Int32 (satu desimal) disimpan Float64.
 * - Sah hanya bila `gen` sama dengan penanda di localStorage DAN daftar id sama persis. Penanda diganti sebelum setiap
 *   perubahan tabel (middleware di storage/db.ts) dan sekali lagi sesudah commit (repo.ts).
 */
import type { ActivityStream } from '../storage/types'
import { setStreamSig, streamSig } from './analyze'
import { channelsOf, setChannels } from './channels'

export const PACK_DB = 'rt40-stream-pack'
const STORE = 'kv'
const KEY = 'all'
/** Naikkan bila bentuk PackedStream berubah. */
const PACK_VERSION = 1

type Num = (number | null)[]
type Packed = Int16Array | Int32Array | Float64Array
export interface PackedStream {
  /** ActivityStream tanpa kanal */
  meta: Omit<ActivityStream, 't' | 'd' | 'moving' | 'ele' | 'hr' | 'cad'>
  t: Packed
  d: Packed
  moving: Uint8Array
  ele: Packed | null
  hr: Packed | null
  cad: Packed | null
  sig: string
  has: ReturnType<typeof channelsOf>
}
interface PackFile {
  version: number
  gen: string
  items: PackedStream[]
}

const NULL16 = -32768
const NULL32 = -2147483648

function packNum(a: readonly (number | null)[]): Packed {
  let max = 0
  let exact = true
  for (const v of a) {
    if (v === null) continue
    const x = Math.round(v * 10)
    // -0 dan angka di luar satu desimal → Float64
    if (x / 10 !== v || Object.is(v, -0)) {
      exact = false
      break
    }
    max = Math.max(max, Math.abs(x))
  }
  if (!exact || max > 2147483647) return Float64Array.from(a, (v) => v ?? NaN)
  return max <= 32767 ? Int16Array.from(a, (v) => (v === null ? NULL16 : Math.round(v * 10))) : Int32Array.from(a, (v) => (v === null ? NULL32 : Math.round(v * 10)))
}
function unpackNum(p: Packed): Num {
  const out: Num = new Array<number | null>(p.length)
  if (p instanceof Float64Array) for (let i = 0; i < p.length; i++) out[i] = Number.isNaN(p[i]!) ? null : p[i]!
  else {
    const none = p instanceof Int16Array ? NULL16 : NULL32
    for (let i = 0; i < p.length; i++) out[i] = p[i] === none ? null : p[i]! / 10
  }
  return out
}

export function packStream(s: ActivityStream): PackedStream {
  const { t, d, moving, ele, hr, cad, ...meta } = s
  return {
    meta,
    t: packNum(t),
    d: packNum(d),
    moving: Uint8Array.from(moving, (m) => (m ? 1 : 0)),
    ele: ele && packNum(ele),
    hr: hr && packNum(hr),
    cad: cad && packNum(cad),
    sig: streamSig(s),
    has: channelsOf(s),
  }
}

/** Rekaman read-only; tiap kanal diurai saat pertama kali dibaca. */
export function unpackStream(p: PackedStream): ActivityStream {
  const s = { ...p.meta } as ActivityStream
  const lazy = <K extends 't' | 'd' | 'moving' | 'ele' | 'hr' | 'cad'>(k: K, make: () => ActivityStream[K]) => {
    let v: ActivityStream[K] | undefined
    Object.defineProperty(s, k, { enumerable: true, get: () => (v ??= make()) })
  }
  lazy('t', () => unpackNum(p.t) as number[])
  lazy('d', () => unpackNum(p.d) as number[])
  lazy('moving', () => Array.from(p.moving, (m) => m === 1))
  for (const k of ['ele', 'hr', 'cad'] as const) {
    const c = p[k]
    if (c) lazy(k, () => unpackNum(c))
    else Object.defineProperty(s, k, { enumerable: true, value: null })
  }
  setStreamSig(s, p.sig)
  setChannels(s, p.has)
  return Object.freeze(s)
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(PACK_DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.onblocked = () => reject(new Error('blocked'))
  })
}

/** Salinan yang sah untuk `gen` dan daftar id ini, atau null (baca tabel aslinya). */
export async function readPack(gen: string | null, ids: readonly string[]): Promise<ActivityStream[] | null> {
  if (!gen || !ids.length || typeof indexedDB === 'undefined') return null
  try {
    const db = await openDb()
    const file = await new Promise<PackFile | undefined>((res, rej) => {
      const q = db.transaction(STORE).objectStore(STORE).get(KEY)
      q.onsuccess = () => res(q.result as PackFile | undefined)
      q.onerror = () => rej(q.error)
    }).finally(() => db.close())
    if (!file || file.version !== PACK_VERSION || file.gen !== gen || file.items.length !== ids.length) return null
    // keduanya urut kunci utama (getAll / primaryKeys)
    if (file.items.some((x, i) => x.meta.activityId !== ids[i])) return null
    return file.items.map(unpackStream)
  } catch {
    return null
  }
}

/** Tulis salinan. Dikerjakan bertahap supaya layar tidak tersendat; berhenti bila `still()` false (data sudah berubah). */
export async function writePack(gen: string, rows: readonly ActivityStream[], still: () => boolean): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    const items: PackedStream[] = []
    for (let i = 0; i < rows.length; i++) {
      if (i % 10 === 9) await new Promise((r) => setTimeout(r, 0))
      if (!still()) return
      items.push(packStream(rows[i]!))
    }
    const db = await openDb()
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put({ version: PACK_VERSION, gen, items } satisfies PackFile, KEY)
      tx.oncomplete = () => res()
      tx.onerror = tx.onabort = () => rej(tx.error)
    }).finally(() => db.close())
  } catch {
    // penyimpanan penuh / diblokir: tetap membaca tabel aslinya
  }
}

/** Dipanggil saat "Hapus semua data". */
export async function clearPack(): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  await new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase(PACK_DB)
    r.onsuccess = r.onerror = r.onblocked = () => resolve()
  })
}
