import { bestSegments, racePrediction } from '../../modules/insights'
import { EMPTY_PHYSIO, PHYSIO_KEY, type PhysioSettings } from '../../modules/physio'
import { getDb, getSetting } from '../../modules/storage'
import { loadRunBasics, runTypes } from '../home/runTypes'

/** Prediksi lomba Kejar PB berikutnya (10K bila belum ada lomba). Dipakai ubin Prediksi di Progres (11B). */
export async function loadRacePrediction(today: string) {
  const { activities, streams, active } = await loadRunBasics(getDb())
  if (!activities.length) return null
  const { types } = runTypes(activities, streams, active, Date.now())
  const segments = bestSegments(streams, Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000)
  const physio = await getSetting<PhysioSettings>(getDb(), PHYSIO_KEY, EMPTY_PHYSIO)
  return racePrediction({ today, activities, types: new Map([...types].map(([k, v]) => [k, v.type])), segments, races: active?.plan.races ?? [], maxHr: physio.maxHr ?? null })
}
