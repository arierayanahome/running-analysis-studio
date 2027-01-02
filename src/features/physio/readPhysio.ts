import { ageMaxHr, EMPTY_PHYSIO, PHYSIO_KEY, type PhysioSettings } from '../../modules/physio'
import { ageOn, BODY_KEY, validBody } from '../../modules/profile'
import { getSetting, type StudioDB } from '../../modules/storage'
import { localDay } from '../../lib/today'

/** 0.11.49: setelan fisiologis + HR maks dari umur (profil). Satu pintu supaya zona HR, prediksi & VDOT memakai HR maks yang sama. */
export async function readPhysio(db: StudioDB): Promise<PhysioSettings> {
  const [s, body] = await Promise.all([getSetting<PhysioSettings | null>(db, PHYSIO_KEY, null), getSetting<unknown>(db, BODY_KEY, null)])
  return { ...EMPTY_PHYSIO, ...s, ageMax: validBody(body) ? ageMaxHr(ageOn(body.birthDate, localDay(Date.now()))) : null }
}
