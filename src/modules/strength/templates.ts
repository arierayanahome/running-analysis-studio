import type { SessionTemplate } from './types'

/** Template awal sesuai alat yang tersedia (tanpa alat, dumbel, band, plate, bangku/kursi). */
export const TEMPLATES: SessionTemplate[] = [
  {
    id: 'beginner-bw',
    name: 'Pemula tanpa alat',
    minutes: 20,
    description: 'Dasar kekuatan satu kaki, bokong, betis & core. Cocok untuk memulai atau minggu ringan.',
    items: [
      { exerciseId: 'split-squat', dose: { sets: 2 } },
      { exerciseId: 'glute-bridge' },
      { exerciseId: 'calf-raise', dose: { sets: 2 } },
      { exerciseId: 'dead-bug', dose: { sets: 2 } },
      { exerciseId: 'side-plank' },
    ],
  },
  {
    id: 'hip-leg',
    name: 'Kaki & pinggul',
    minutes: 30,
    description: 'Dumbel + bangku. Fokus kekuatan satu kaki dan pinggul.',
    items: [
      { exerciseId: 'goblet-squat' },
      { exerciseId: 'bulgarian-split-squat' },
      { exerciseId: 'single-leg-rdl' },
      { exerciseId: 'single-leg-hip-thrust' },
      { exerciseId: 'lateral-band-walk' },
    ],
  },
  {
    id: 'core',
    name: 'Core & stabilitas',
    minutes: 15,
    description: 'Batang tubuh & pinggul samping. Bisa setelah lari easy.',
    items: [{ exerciseId: 'dead-bug' }, { exerciseId: 'side-plank' }, { exerciseId: 'bird-dog' }, { exerciseId: 'pallof-press' }, { exerciseId: 'copenhagen-plank' }],
  },
  {
    id: 'calf-foot',
    name: 'Betis & kaki bawah',
    minutes: 15,
    description: 'Betis lurus & tekuk, tulang kering depan, mobilitas pergelangan.',
    items: [{ exerciseId: 'calf-raise' }, { exerciseId: 'bent-knee-calf-raise' }, { exerciseId: 'tibialis-raise' }, { exerciseId: 'ankle-rocker' }],
  },
  {
    id: 'dumbbell-full',
    name: 'Dumbel lengkap',
    minutes: 35,
    description: 'Kaki, pinggul, betis & core dalam satu sesi.',
    items: [
      { exerciseId: 'goblet-squat' },
      { exerciseId: 'reverse-lunge' },
      { exerciseId: 'single-leg-rdl' },
      { exerciseId: 'step-up', dose: { sets: 2 } },
      { exerciseId: 'calf-raise' },
      { exerciseId: 'plank' },
    ],
  },
  {
    id: 'barbell',
    name: 'Barbel',
    minutes: 40,
    description: 'Barbel (dumbel sambung) + bangku: squat, RDL, hip thrust, ditambah betis & core.',
    items: [
      { exerciseId: 'barbell-back-squat' },
      { exerciseId: 'barbell-rdl' },
      { exerciseId: 'barbell-hip-thrust' },
      { exerciseId: 'calf-raise' },
      { exerciseId: 'side-plank' },
    ],
  },
  // 12B: versi rumah setara sesi barbel (ditukar lewat tombol Rumah/Gym di jadwal)
  {
    id: 'barbell-home-db',
    name: 'Setara barbel — rumah (dumbel/kettlebell)',
    minutes: 35,
    description: 'Pengganti sesi barbel di rumah: goblet squat ↔ back squat, single-leg RDL ↔ RDL, single-leg hip thrust ↔ hip thrust.',
    items: [
      { exerciseId: 'goblet-squat' },
      { exerciseId: 'single-leg-rdl' },
      { exerciseId: 'single-leg-hip-thrust' },
      { exerciseId: 'calf-raise' },
      { exerciseId: 'side-plank' },
    ],
  },
  {
    id: 'barbell-home-bw',
    name: 'Setara barbel — rumah (tanpa alat)',
    minutes: 30,
    description: 'Pengganti sesi barbel tanpa alat: split squat ↔ back squat, single-leg RDL ↔ RDL, single-leg glute bridge ↔ hip thrust.',
    items: [
      { exerciseId: 'split-squat' },
      { exerciseId: 'single-leg-rdl' },
      { exerciseId: 'single-leg-hip-thrust' },
      { exerciseId: 'calf-raise' },
      { exerciseId: 'side-plank' },
    ],
  },
]

export function templateById(id: string): SessionTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id)
}

type Equip = 'band' | 'dumbbell' | 'kettlebell'
const hasWeights = (home: readonly Equip[]) => home.includes('dumbbell') || home.includes('kettlebell')
const HOME_OF_GYM = new Set(['barbell-home-db', 'barbell-home-bw'])

/** 12B: template yang dirotasi sesuai alat. Gym → barbel; rumah berbeban → dumbel; tanpa beban → tanpa alat. */
export function templatesForEquipment(eq: { home: readonly Equip[]; gym: boolean }): string[] {
  if (eq.gym) return ['barbell', 'hip-leg', 'calf-foot']
  if (hasWeights(eq.home)) return ['dumbbell-full', 'hip-leg', 'calf-foot']
  return ['beginner-bw', 'calf-foot']
}

/** 12B: tukar template ke versi setara untuk tempat latihan (Rumah/Gym). Template yang tidak butuh alat gym tetap. */
export function templateForPlace(id: string, place: 'home' | 'gym', eq: { home: readonly Equip[] }): string {
  if (place === 'gym') return HOME_OF_GYM.has(id) ? 'barbell' : id
  const w = hasWeights(eq.home)
  if (id === 'barbell') return w ? 'barbell-home-db' : 'barbell-home-bw'
  if ((id === 'hip-leg' || id === 'dumbbell-full') && !w) return 'beginner-bw'
  return id
}

/** Pasangan latihan gym ↔ rumah (untuk penjelasan di jadwal). */
export const GYM_HOME_SWAPS: readonly [string, string][] = [
  ['Barbell back squat', 'Goblet squat / split squat'],
  ['Barbell RDL', 'Single-leg RDL'],
  ['Barbell hip thrust', 'Single-leg hip thrust / glute bridge'],
]
