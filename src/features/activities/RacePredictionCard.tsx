import { useState } from 'react'
import { localDate } from '../../modules/activities'
import { bestSegments, racePrediction } from '../../modules/insights'
import { getDb, useLiveQuery } from '../../modules/storage'
import { PredictionCard } from '../home/PredictionCard'
import { loadRunBasics, runTypes } from '../home/runTypes'

async function load(today: string) {
  const { activities, streams, active } = await loadRunBasics(getDb())
  if (!activities.length) return null
  const { types } = runTypes(activities, streams, active, Date.now())
  const segments = bestSegments(streams, Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000)
  return racePrediction({ today, activities, types: new Map([...types].map(([k, v]) => [k, v.type])), segments, races: active?.plan.races ?? [] })
}

/** Prediksi lomba Kejar PB berikutnya — di atas tab Ringkasan menu Lari (dipindah dari bawah Beranda). */
export function RacePredictionCard() {
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(() => load(today), [today])
  if (q.status !== 'ready' || !q.data) return null
  const r = q.data
  return <PredictionCard p={r.prediction} target={r.target} raceName={r.raceName} hasTarget={r.hasTarget} />
}
