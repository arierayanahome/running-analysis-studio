import { useEffect } from 'react'
import { useToday } from '../../lib/today'
import { evaluateHold, getActivePlan, repacePlan, saveHold, startFromFitness } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import { useLiveQuery } from '../../modules/storage/useLiveQuery'
import { listStrength } from '../../modules/strength'
import { summarizeFitness } from '../../modules/training/fitness'

/**
 * Paket I: pace sesi mendatang ikut lari acuan terbaru (lihat modules/plan/repace). Dipasang sekali di App,
 * jadi Latihan hari ini di Beranda, Jadwal & widget memakai pace yang sama tanpa harus membuka Jadwal dulu.
 * 15P: penahanan volume mingguan (evaluateHold) ikut di sini — dulu hanya jalan saat Jadwal dibuka, jadi Beranda
 * sempat menampilkan jarak lama. Keduanya dihitung berurutan dari satu salinan dan disimpan SEKALI (tidak saling timpa).
 */
export function useAutoRepace(): void {
  const today = useToday()
  const q = useLiveQuery(async () => {
    const db = getDb()
    const active = await getActivePlan(db)
    if (!active) return null
    const [activities, strength] = await Promise.all([db.activities.toArray(), listStrength(db)])
    return { ...active, activities, strength }
  }, [today])
  const d = q.status === 'ready' ? q.data : null
  useEffect(() => {
    if (!d) return
    const next = startFromFitness(d.activities.length ? summarizeFitness(d.activities, today) : null).ref
    const rp = repacePlan(d.plan, d.workouts, next, today)
    const plan1 = rp?.plan ?? d.plan
    const ws1 = rp ? d.workouts.map((w) => rp.changed.find((c) => c.id === w.id) ?? w) : d.workouts
    const hd = evaluateHold(plan1, ws1, d.activities, d.strength, today)
    if (!rp && !hd) return
    const changed = new Map<string, (typeof d.workouts)[number]>()
    for (const w of rp?.changed ?? []) changed.set(w.id, w)
    for (const w of hd?.changed ?? []) changed.set(w.id, w)
    void saveHold(getDb(), hd?.plan ?? plan1, [...changed.values()])
  }, [d, today])
}
