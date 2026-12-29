/**
 * 0.11.16: hasil olahan rekaman GPX (analisis, jenis lari, zona HR) disimpan di HP, supaya tidak dihitung ulang
 * dari nol setiap aplikasi dibuka. Basis data IndexedDB TERPISAH dari data utama (tidak ikut cadangan/ekspor,
 * tidak mengubah versi skema) dan murni cache: kalau hilang, semuanya dihitung ulang.
 *
 * Kunci = nama memo + tanda tangan isi rekaman (streamSig) + parameter, diawali DERIVED_VERSION & sidik jari kode:
 * rekaman yang berubah, rumus yang berubah atau parameter lain → kunci lain → hitung ulang.
 *
 * 0.11.20: sidik jari = hash isi kode pengolah memo itu beserta semua file yang di-impor-nya, dihitung saat build
 * (scripts/derivedFingerprint.ts → __DERIVED_FP__). Dulu awalannya versi aplikasi, sehingga setiap update
 * menghitung ulang semua rekaman walau rumusnya tidak berubah. Memo tanpa sidik jari memakai versi aplikasi.
 * Bentuk kunci tersimpan: `v<DERIVED_VERSION>#<sidik jari>|<nama>:<kunci memo>`.
 */

export const DERIVED_DB = 'rt40-derived-cache'
const STORE = 'kv'
/** Naikkan bila bentuk hasil berubah tanpa kenaikan versi aplikasi. */
export const DERIVED_VERSION = 1
/** Batas jumlah entri; yang paling lama ditulis dibuang lebih dulu. */
export const DERIVED_MAX = 8000
const FLUSH_MS = 1500

const appVersion = () => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev')
/** Sidik jari kode pengolah untuk nama memo; tanpa sidik jari → versi aplikasi (konservatif). */
export function derivedStamp(name: string): string {
  const fp = typeof __DERIVED_FP__ === 'object' && __DERIVED_FP__ ? __DERIVED_FP__[name] : undefined
  return fp ?? `app-${appVersion()}`
}
/** kunci memo `nama:…` → kunci tersimpan */
export function storeKey(key: string): string {
  const name = key.slice(0, Math.max(0, key.indexOf(':')))
  return `v${DERIVED_VERSION}#${derivedStamp(name)}|${key}`
}
const STORED = /^v(\d+)#([^|]*)\|(([^:|]+):[\s\S]*)$/
/** kunci tersimpan → kunci memo, atau null bila versi/sidik jari tidak cocok (entri usang) */
export function liveKey(stored: string): string | null {
  const m = STORED.exec(stored)
  if (!m || Number(m[1]) !== DERIVED_VERSION || m[2] !== derivedStamp(m[4]!)) return null
  return m[3]!
}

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
 * Muat cache ke memori (sekali per sesi). Entri dengan versi/sidik jari lain (rumus berubah) dihapus; bila melebihi batas, yang paling lama dibuang.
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
      const keep: { k: string; at: number }[] = []
      keys.forEach((k, i) => {
        const key = String(k)
        if (liveKey(key) === null) st.delete(k)
        else keep.push({ k: key, at: rows[i]?.at ?? 0 })
      })
      if (keep.length > DERIVED_MAX) {
        keep.sort((a, b) => a.at - b.at)
        for (const x of keep.splice(0, keep.length - DERIVED_MAX)) st.delete(x.k)
      }
      const live = new Set(keep.map((x) => x.k))
      keys.forEach((k, i) => {
        const key = String(k)
        if (live.has(key)) loaded.set(liveKey(key)!, rows[i]!.v)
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
    for (const [k, row] of batch) st.put(row, storeKey(k))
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
