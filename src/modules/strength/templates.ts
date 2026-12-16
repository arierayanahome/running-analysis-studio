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
]

export function templateById(id: string): SessionTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id)
}
