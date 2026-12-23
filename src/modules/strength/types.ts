import type { PainArea } from '../storage/types'

export type Equipment = 'none' | 'dumbbell' | 'barbell' | 'band' | 'plate' | 'bench'
export type ExerciseGroup = 'hip-leg' | 'calf-foot' | 'core' | 'upper-push' | 'upper-pull' | 'mobility'
export type Measure = 'reps' | 'seconds'

export interface Dose {
  sets: number
  /** rentang target per set (rep atau detik, sesuai measure) */
  range: [number, number]
  restSec: number
}

export interface Exercise {
  id: string
  name: string
  group: ExerciseGroup
  /** Alat yang dibutuhkan (semua). Kosong = tanpa alat. */
  needs: Equipment[]
  /** Beban tambahan opsional (dumbel/plate) — kolom kg ditampilkan. */
  loadable: boolean
  measure: Measure
  /** Dicatat per sisi (kiri/kanan). */
  unilateral: boolean
  level: 1 | 2 | 3
  muscles: string
  /** Relevansi umum untuk lari — tanpa klaim mencegah/menyembuhkan cedera. */
  why: string
  steps: string[]
  cues: string[]
  mistakes: string[]
  easier: string
  harder: string
  dose: Dose
}

export interface TemplateItem {
  exerciseId: string
  dose?: Partial<Dose>
}

export interface SessionTemplate {
  id: string
  name: string
  minutes: number
  description: string
  items: TemplateItem[]
  /** Program pencegahan: area nyeri (check-in/cedera) yang dituju. */
  prevent?: PainArea[]
}
