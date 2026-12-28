import { useEffect } from 'react'
import { useToday } from '../../lib/today'
import { getActivePlan, repacePlan, saveHold, startFromFitness } from '../../modules/plan'
import { weekStart } from '../../modules/training'
import { loadWeekVerdict } from './weekVerdictLoad'
import { loadPaceBasis } from './paceBasis'
import { getDb } from '../../modules/storage'
import { useLiveQuery } from '../../modules/storage/useLiveQuery'
import { listStrength } from '../../modules/strength'
import { summarizeFitness } from '../../modules/training/fitness'

/**
 * Paket I: pace sesi mendatang ikut lari acuan terbaru (lihat modules/plan/repace). Dipasang sekali di App,
 * jadi Latihan hari ini di Beranda, Jadwal & widget memakai pace yang sama tanpa harus membuka Jadwal dulu.
 * 15P: penilaian mingguan ikut di sini — dulu penahanan volume hanya jalan saat Jadwal dibuka. Tahap 2: keputusan dari
 * 5 sinyal effort (modules/plan/verdict) menggantikan penahanan otomatis; usulannya baru diterapkan setelah "Pakai".
 * Repace & penilaian dihitung berurutan dari satu salinan dan disimpan SEKALI (tidak saling timpa).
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
    let off = false
    void (async () => {
      // 0.11.5: dasar pace dari prediksi 10K (dipilih pelari) — keyakinan Rendah → tidak diubah; selain itu cara lama
      const pred = d.plan.paceMode === 'prediction' ? await loadPaceBasis(today).catch(() => null) : null
      if (off) return
      const rp =
        d.plan.paceMode === 'prediction'
          ? pred?.ref
            ? repacePlan(d.plan, d.workouts, pred.ref, today, Date.now(), { force: true, source: 'prediction' })
            : null
          : repacePlan(d.plan, d.workouts, startFromFitness(d.activities.length ? summarizeFitness(d.activities, today) : null).ref, today)
      const plan1 = rp?.plan ?? d.plan
      const ws1 = rp ? d.workouts.map((w) => rp.changed.find((c) => c.id === w.id) ?? w) : d.workouts
      const hd = plan1.evaluatedWeeks.includes(weekStart(today)) ? null : await loadWeekVerdict(plan1, ws1, d.strength, today).catch(() => null)
      if (off || (!rp && !hd)) return
      const changed = new Map<string, (typeof d.workouts)[number]>()
      for (const w of rp?.changed ?? []) changed.set(w.id, w)
      for (const w of hd?.changed ?? []) changed.set(w.id, w)
      await saveHold(getDb(), hd?.plan ?? plan1, [...changed.values()])
    })()
    return () => {
      off = true
    }
  }, [d, today])
}
