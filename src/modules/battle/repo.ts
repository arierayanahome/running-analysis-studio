import { ActivityFormatError, parseActivityFile } from '../activities'
import type { StudioDB } from '../storage/db'
import { newId } from '../storage/db'
import type { BattleProfile } from '../storage/types'
import { cleanProfileName, MAX_PROFILES, toBattleRuns, validateProfileName } from './battle'

export class BattleError extends Error {}

/** Buat profil pembanding dari ZIP / activities.csv Strava. Hanya tanggal, jarak, dan waktu lari yang disimpan. */
export async function addBattleProfile(db: StudioDB, file: File, rawName: string, consent: boolean, today: string, now = Date.now()): Promise<BattleProfile> {
  if (!consent) throw new BattleError('Centang dulu bahwa Anda sudah mendapat izin pemilik data.')
  const existing = await db.battleProfiles.toArray()
  if (existing.length >= MAX_PROFILES) throw new BattleError(`Maksimal ${MAX_PROFILES} profil — hapus salah satu dulu.`)
  const nameErr = validateProfileName(rawName, existing.map((p) => p.name))
  if (nameErr) throw new BattleError(nameErr)
  const lower = file.name.toLowerCase()
  if (!lower.endsWith('.zip') && !lower.endsWith('.csv')) throw new BattleError('Pilih arsip ZIP Strava atau activities.csv.')
  let parsed
  try {
    parsed = await parseActivityFile(file)
  } catch (e) {
    throw new BattleError(e instanceof ActivityFormatError ? e.message : 'File tidak bisa dibaca.')
  }
  const runs = toBattleRuns(parsed.activities, today)
  if (!runs.length) throw new BattleError('Tidak ada aktivitas lari dengan jarak di file ini.')
  const profile: BattleProfile = { id: newId(), name: cleanProfileName(rawName), createdAt: now, runs, skipped: parsed.nonRun + (parsed.cross?.length ?? 0) + (parsed.activities.length - runs.length) }
  await db.battleProfiles.add(profile)
  return profile
}

export const listBattleProfiles = (db: StudioDB) => db.battleProfiles.orderBy('createdAt').toArray()
export const deleteBattleProfile = (db: StudioDB, id: string) => db.battleProfiles.delete(id)
