import type { FitnessSummary } from '../training/fitness'
import type { PlanSettings, PlanStart } from '../storage/types'
import { pacesFrom, riegel } from './generate'
import { clock } from '../../lib/format'

export const DEFAULT_SETTINGS: PlanSettings = { runDays: [1, 3, 5, 6], longRunDay: 6, strengthPerWeek: 2, recoveryEvery: 4, strengthTemplates: ['barbell', 'hip-leg', 'calf-foot'] }

/** Titik awal dari ringkasan Strava. Acuan = lari tercepat (setara 10K) dalam 12 minggu. Nilai tak diketahui → 0/null. */
export function startFromFitness(f: FitnessSummary | null): PlanStart {
  if (!f || f.level === 'none') return { weeklyKm: 0, longestKm: 0, runsPerWeek: 0, ref: null, source: 'manual' }
  const ref = [...f.best].sort((a, b) => riegel(a.timeSec, a.distanceKm, 10) - riegel(b.timeSec, b.distanceKm, 10))[0]
  // 0.11.47: lari biasa sudah secepat perkiraan pace 10K = acuannya lari santai juga → pace program jadi terlalu lambat; pakai effort saja
  const p = ref ? pacesFrom(ref) : null
  const easyOnly = p !== null && f.typicalPaceSec !== null && f.typicalPaceSec <= p.p10
  return {
    weeklyKm: f.avg4Km ?? f.thisWeek.km,
    longestKm: f.longest8?.km ?? 0,
    runsPerWeek: f.runsPerWeek4 ?? f.thisWeek.runs,
    ref: ref && !easyOnly ? { distanceKm: ref.distanceKm, timeSec: ref.timeSec, date: ref.date } : null,
    source: 'strava',
  }
}

export const DAY_SHORT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
export const DAY_LONG = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']
export const PHASE_LABEL = { base: 'Dasar', build: 'Bangun', peak: 'Puncak', taper: 'Taper', race: 'Lomba', recovery: 'Pemulihan' } as const

/** "45:30" / "1:52:00" / "50" (menit) → detik; tidak valid → null. */
export function parseDuration(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  const parts = t.split(':')
  if (parts.length > 3 || parts.some((p) => !/^\d{1,3}$/.test(p))) return null
  const n = parts.map(Number)
  const sec = parts.length === 1 ? n[0]! * 60 : parts.length === 2 ? n[0]! * 60 + n[1]! : n[0]! * 3600 + n[1]! * 60 + n[2]!
  if (parts.length > 1 && n.slice(1).some((x) => x >= 60)) return null
  return sec > 0 ? sec : null
}

export function formatDuration(sec: number): string {
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`
}

const mmss = clock // m:ss — total detik dibulatkan dulu (tidak lagi "5:60")
/** [cepat, lambat] → "5:40–6:10 /km" */
export const formatPaceRange = (p: [number, number]) => (p[0] === p[1] ? `${mmss(p[0])} /km` : `${mmss(Math.min(...p))}–${mmss(Math.max(...p))} /km`)

/** Perkiraan waktu selesai = jarak × rentang pace target (10I); tanpa pace atau jarak → null (tidak ditebak). */
export function finishRange(w: { paceSec: [number, number] | null; distanceKm: number | null }): string | null {
  if (!w.paceSec || !w.distanceKm) return null
  const [a, b] = [Math.min(...w.paceSec), Math.max(...w.paceSec)].map((p) => Math.round((p * w.distanceKm!) / 60))
  return a === b ? `±${a} menit` : `±${a}–${b} menit`
}
