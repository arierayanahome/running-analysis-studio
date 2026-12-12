import type { StudioDB } from './db'

export async function getSetting<T>(db: StudioDB, key: string, fallback: T): Promise<T> {
  const row = await db.settings.where('key').equals(key).first()
  return row === undefined ? fallback : (row.value as T)
}

export async function setSetting(db: StudioDB, key: string, value: unknown): Promise<void> {
  // id = key: satu baris per key, put() bersifat upsert.
  await db.settings.put({ id: key, key, value })
}
