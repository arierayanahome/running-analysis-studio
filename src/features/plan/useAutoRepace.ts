import { useEffect } from 'react'
import { useToday } from '../../lib/today'
import { getActivePlan, repacePlan, saveHold, startFromFitness } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import { useLiveQuery } from '../../modules/storage/useLiveQuery'
import { summarizeFitness } from '../../modules/training/fitness'

/**
 * Paket I: pace sesi mendatang ikut lari acuan terbaru (lihat modules/plan/repace). Dipasang sekali di App,
 * jadi Latihan hari ini di Beranda, Jadwal & widget memakai pace yang sama tanpa harus membuka Jadwal dulu.
 */
export function useAutoRepace(): void {
  const today = useToday()
  const q = useLiveQuery(async () => {
    const db = getDb()
    const active = await getActivePlan(db)
    if (!active) return null
    return { ...active, activities: await db.activities.toArray() }
  }, [today])
  const d = q.status === 'ready' ? q.data : null
  useEffect(() => {
    if (!d) return
    const next = startFromFitness(d.activities.length ? summarizeFitness(d.activities, today) : null).ref
    const r = repacePlan(d.plan, d.workouts, next, today)
    if (r) void saveHold(getDb(), r.plan, r.changed)
  }, [d, today])
}
