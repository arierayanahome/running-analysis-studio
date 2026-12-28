/**
 * 0.11.16: hasil olahan rekaman GPX (analisis, jenis lari, zona HR) disimpan di HP, supaya tidak dihitung ulang
 * dari nol setiap aplikasi dibuka. Basis data IndexedDB TERPISAH dari data utama (tidak ikut cadangan/ekspor,
 * tidak mengubah versi skema) dan murni cache: kalau hilang, semuanya dihitung ulang.
 *
 * Kunci = nama memo + tanda tangan isi rekaman (streamSig) + parameter, diawali versi aplikasi & DERIVED_VERSION:
 * rekaman yang berubah, rumus yang berubah (versi aplikasi naik) atau parameter lain → kunci lain → hitung ulang.
 */

export const DERIVED_DB = 'rt40-derived-cache'
const STORE = 'kv'
/** Naikkan bila bentuk hasil berubah tanpa kenaikan versi aplikasi. */
export const DERIVED_VERSION = 1
/** Batas jumlah entri; yang paling lama ditulis dibuang lebih dulu. */
export const DERIVED_MAX = 8000
const FLUSH_MS = 1500

const prefix = () => `${typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'}#${DERIVED_VERSION}|`

interface Row {
  v: unknown
  /** waktu ditulis (ms) */
  at: number
}

const loaded = new Map<string, unknown>()
const pending = new Map<string, Row>()
let warmPromise: Promise<void> | null = null
let flushTimer: ReturnType<typeof setTimeout> | null = null
let enabled = typeof indexedDB !== 'undefined'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DERIVED_DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.onblocked = () => reject(new Error('blocked'))
  })
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })

/**
 * Muat cache ke memori (sekali per sesi). Entri versi lain dihapus; bila melebihi batas, yang paling lama dibuang.
 * Gagal → cache dimatikan untuk sesi ini (aplikasi tetap jalan, hanya menghitung ulang).
 */
export function warmDerived(): Promise<void> {
  if (!enabled) return Promise.resolve()
  warmPromise ??= (async () => {
    try {
      const db = await openDb()
      const tx = db.transaction(STORE, 'readwrite')
      const st = tx.objectStore(STORE)
      const [keys, rows] = await Promise.all([
        new Promise<IDBValidKey[]>((res, rej) => {
          const q = st.getAllKeys()
          q.onsuccess = () => res(q.result)
          q.onerror = () => rej(q.error)
        }),
        new Promise<Row[]>((res, rej) => {
          const q = st.getAll()
          q.onsuccess = () => res(q.result as Row[])
          q.onerror = () => rej(q.error)
        }),
      ])
      const p = prefix()
      const keep: { k: string; at: number }[] = []
      keys.forEach((k, i) => {
        const key = String(k)
        if (!key.startsWith(p)) st.delete(k)
        else keep.push({ k: key, at: rows[i]?.at ?? 0 })
      })
      if (keep.length > DERIVED_MAX) {
        keep.sort((a, b) => a.at - b.at)
        for (const x of keep.splice(0, keep.length - DERIVED_MAX)) st.delete(x.k)
      }
      const live = new Set(keep.map((x) => x.k))
      keys.forEach((k, i) => {
        const key = String(k)
        if (live.has(key)) loaded.set(key.slice(p.length), rows[i]!.v)
      })
      await done(tx)
      db.close()
    } catch {
      enabled = false
      loaded.clear()
    }
  })()
  return warmPromise
}

/** Nilai tersimpan untuk kunci memo (tanpa awalan versi), atau undefined. */
export function readDerived<V>(key: string): V | undefined {
  return loaded.get(key) as V | undefined
}

/** Catat hasil baru; ditulis bertahap (debounce) agar tidak menulis per rekaman. */
export function writeDerived(key: string, v: unknown): void {
  if (!enabled) return
  loaded.set(key, v)
  pending.set(key, { v, at: Date.now() })
  if (flushTimer === null) flushTimer = setTimeout(() => void flushDerived(), FLUSH_MS)
}

export async function flushDerived(): Promise<void> {
  if (flushTimer !== null) clearTimeout(flushTimer)
  flushTimer = null
  if (!enabled || !pending.size) return
  const batch = [...pending]
  pending.clear()
  try {
    const db = await openDb()
    const tx = db.transaction(STORE, 'readwrite')
    const st = tx.objectStore(STORE)
    const p = prefix()
    for (const [k, row] of batch) st.put(row, p + k)
    await done(tx)
    db.close()
  } catch {
    // hasil yang tidak bisa disalin/ditulis: cukup dihitung ulang di sesi berikutnya
  }
}

/** Hapus seluruh cache (dipanggil saat "Hapus semua data"). */
export async function clearDerived(): Promise<void> {
  if (flushTimer !== null) clearTimeout(flushTimer)
  flushTimer = null
  pending.clear()
  loaded.clear()
  if (typeof indexedDB === 'undefined') return
  await new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase(DERIVED_DB)
    r.onsuccess = r.onerror = r.onblocked = () => resolve()
  })
}

/** Khusus uji. */
export function resetDerivedForTest(): void {
  warmPromise = null
  enabled = typeof indexedDB !== 'undefined'
  loaded.clear()
  pending.clear()
  if (flushTimer !== null) clearTimeout(flushTimer)
  flushTimer = null
}
