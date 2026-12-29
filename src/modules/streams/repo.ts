import Dexie from 'dexie'
import type { StudioDB } from '../storage/db'
import type { Activity, ActivityStream } from '../storage/types'

export function getStream(db: StudioDB, activityId: string): Promise<ActivityStream | undefined> {
  return db.activityStreams.get(activityId)
}
/** id lari yang punya rekaman detail. */
export async function streamIds(db: StudioDB): Promise<Set<string>> {
  return new Set((await db.activityStreams.toCollection().primaryKeys()) as string[])
}
/** Pasangan lari + rekaman (untuk tren). */
export async function listStreamRuns(db: StudioDB): Promise<{ activity: Activity; stream: ActivityStream }[]> {
  const streams = await allStreams(db)
  const acts = await db.activities.bulkGet(streams.map((s) => s.activityId))
  return streams.flatMap((stream, i) => (acts[i] ? [{ activity: acts[i]!, stream }] : []))
}
export async function deleteStream(db: StudioDB, activityId: string): Promise<void> {
  await db.activityStreams.delete(activityId)
}

/*
 * 0.11.18: semua rekaman dibaca SEKALI lalu dipakai bersama oleh semua kartu/loader.
 * Sebelumnya ±20 loader masing-masing memanggil `activityStreams.toArray()`, dan Dexie menyalin ulang
 * (deepClone) seluruh titik rekaman di setiap pembacaan dalam live query.
 * - Dibaca langsung dengan getAll IndexedDB (tanpa salinan kedua Dexie).
 * - Dibuang begitu tabel rekaman berubah (event Dexie `storagemutated`, juga dari tab lain).
 * - Di dalam live query, `primaryKeys()` dipanggil dulu supaya kartu tetap diperbarui saat rekaman berubah.
 * - Objek rekaman dibekukan (read-only); array yang dikembalikan salinan, jadi boleh diurutkan.
 */
interface Snap {
  gen: number
  rows: readonly ActivityStream[] | null
  loading: Promise<readonly ActivityStream[]> | null
  loadingGen: number
}
const snaps = new WeakMap<StudioDB, Snap>()
let listening = false

function snapOf(db: StudioDB): Snap {
  if (!listening) {
    listening = true
    Dexie.on('storagemutated', (parts) => {
      for (const part of Object.keys(parts)) {
        const m = /^idb:\/\/(.+)\/activityStreams\//.exec(part)
        if (!m) continue
        // WeakMap tidak bisa diiterasi: tandai per nama basis data
        dirtyNames.add(m[1]!)
      }
    })
  }
  let s = snaps.get(db)
  if (!s) snaps.set(db, (s = { gen: 0, rows: null, loading: null, loadingGen: -1 }))
  if (dirtyNames.has(db.name)) {
    dirtyNames.delete(db.name)
    s.gen++
    s.rows = null
    s.loading = null
  }
  return s
}
const dirtyNames = new Set<string>()

async function readAll(db: StudioDB): Promise<ActivityStream[]> {
  if (!db.isOpen()) await db.open()
  const idb = db.backendDB()
  return new Promise((resolve, reject) => {
    const req = idb.transaction('activityStreams', 'readonly').objectStore('activityStreams').getAll()
    req.onsuccess = () => resolve(req.result as ActivityStream[])
    req.onerror = () => reject(req.error)
  })
}

/** Semua rekaman (read-only, dipakai bersama). Pengganti `db.activityStreams.toArray()` untuk membaca. */
export async function allStreams(db: StudioDB): Promise<ActivityStream[]> {
  // di dalam transaksi Dexie: jangan menunggu IndexedDB mentah (transaksi bisa tertutup lebih awal)
  if (Dexie.currentTransaction) return db.activityStreams.toArray()
  // langganan live query + pemicu event perubahan yang tertunda
  const keys = (await db.activityStreams.toCollection().primaryKeys()).length
  let s = snapOf(db)
  if (s.rows && s.rows.length !== keys) {
    // jaga-jaga bila event tidak sampai
    s.gen++
    s.rows = null
    s.loading = null
  }
  if (s.rows) return s.rows.slice()
  if (!s.loading || s.loadingGen !== s.gen) {
    const gen = s.gen
    s.loadingGen = gen
    s.loading = readAll(db).then((rows) => {
      rows.forEach((r) => Object.freeze(r))
      s = snapOf(db)
      if (s.gen === gen) s.rows = rows
      return rows
    })
    s.loading.catch(() => {
      const cur = snapOf(db)
      if (cur.loadingGen === gen) cur.loading = null
    })
  }
  return (await s.loading).slice()
}
