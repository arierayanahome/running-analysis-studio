import type { PainArea } from '../storage/types'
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
    id: 'quad-knee',
    name: 'Paha depan & lutut (dinding)',
    minutes: 20,
    description: 'Tanpa alat, cukup dinding: wall sit, wall sit satu kaki lurus, sissy squat, soleus & tibialis raise.',
    items: [
      { exerciseId: 'wall-sit' },
      { exerciseId: 'single-leg-wall-sit' },
      { exerciseId: 'sissy-squat' },
      { exerciseId: 'bent-knee-calf-raise', dose: { sets: 2 } },
      { exerciseId: 'tibialis-raise' },
    ],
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
  // ---------- 12C: badan atas, core lanjutan, full body (versi rumah & gym) ----------
  {
    id: 'upper-push-home',
    name: 'Badan atas dorong — rumah',
    minutes: 20,
    description: 'Dada, bahu & lengan belakang tanpa alat (kursi untuk dip).',
    items: [{ exerciseId: 'push-up' }, { exerciseId: 'chair-dip' }, { exerciseId: 'plank-shoulder-tap', dose: { sets: 2 } }],
  },
  {
    id: 'upper-push-gym',
    name: 'Badan atas dorong — gym',
    minutes: 30,
    description: 'Bench press dumbel, overhead press, push-up.',
    items: [{ exerciseId: 'dumbbell-bench-press' }, { exerciseId: 'dumbbell-overhead-press' }, { exerciseId: 'push-up', dose: { sets: 2 } }],
  },
  {
    id: 'upper-pull-home',
    name: 'Badan atas tarik — rumah',
    minutes: 20,
    description: 'Punggung atas & bahu belakang: band row, face pull, Y-raise.',
    items: [{ exerciseId: 'band-row' }, { exerciseId: 'band-face-pull' }, { exerciseId: 'prone-y-raise' }],
  },
  {
    id: 'upper-pull-gym',
    name: 'Badan atas tarik — gym',
    minutes: 25,
    description: 'Row dumbel, reverse fly, face pull.',
    items: [{ exerciseId: 'dumbbell-row' }, { exerciseId: 'reverse-fly' }, { exerciseId: 'band-face-pull' }],
  },
  {
    id: 'core-advanced',
    name: 'Core lanjutan',
    minutes: 20,
    description: 'Hollow hold, shoulder tap, Pallof press, Copenhagen, side plank. Setelah Core & stabilitas terasa mudah.',
    items: [{ exerciseId: 'hollow-hold' }, { exerciseId: 'plank-shoulder-tap' }, { exerciseId: 'pallof-press' }, { exerciseId: 'copenhagen-plank' }, { exerciseId: 'side-plank' }],
  },
  {
    id: 'full-body-home',
    name: 'Full body — rumah',
    minutes: 30,
    description: 'Kaki, dorong, tarik & core dalam satu sesi — cara mudah memasukkan badan atas 1×/minggu.',
    items: [{ exerciseId: 'split-squat' }, { exerciseId: 'push-up' }, { exerciseId: 'glute-bridge' }, { exerciseId: 'band-row' }, { exerciseId: 'dead-bug', dose: { sets: 2 } }],
  },
  {
    id: 'full-body-gym',
    name: 'Full body — gym',
    minutes: 40,
    description: 'Goblet squat, bench press dumbel, single-leg RDL, row, plank.',
    items: [{ exerciseId: 'goblet-squat' }, { exerciseId: 'dumbbell-bench-press' }, { exerciseId: 'single-leg-rdl' }, { exerciseId: 'dumbbell-row' }, { exerciseId: 'plank' }],
  },
]

/**
 * v0.10.51: program pencegahan per keluhan umum pelari. Untuk MENCEGAH/menguatkan saat tidak nyeri, bukan
 * mengobati cedera. Tidak masuk rotasi jadwal otomatis; dipilih sendiri atau disarankan dari area nyeri.
 */
export const PREVENTION_TEMPLATES: SessionTemplate[] = [
  {
    id: 'prevent-shin',
    name: 'Cegah shin splint',
    minutes: 20,
    description: 'Otot depan & dalam tulang kering, betis tekuk, keseimbangan. Band untuk inversi.',
    prevent: ['shin'],
    items: [
      { exerciseId: 'tibialis-raise' },
      { exerciseId: 'heel-walk' },
      { exerciseId: 'band-inversion' },
      { exerciseId: 'bent-knee-calf-raise', dose: { sets: 2 } },
      { exerciseId: 'single-leg-balance' },
    ],
  },
  {
    id: 'prevent-ankle',
    name: 'Ankle stabil',
    minutes: 20,
    description: 'Keseimbangan satu kaki, otot sisi luar & dalam pergelangan, jinjit, pantulan ringan.',
    prevent: ['foot', 'calf'],
    items: [
      { exerciseId: 'single-leg-balance' },
      { exerciseId: 'band-eversion' },
      { exerciseId: 'band-inversion' },
      { exerciseId: 'toe-walk' },
      { exerciseId: 'ankle-rocker' },
      { exerciseId: 'pogo-hop', dose: { sets: 2 } },
    ],
  },
  {
    id: 'prevent-knee',
    name: 'Lutut pelari',
    minutes: 25,
    description: 'Kontrol lutut satu kaki: step-down, wall sit, bokong & pinggul samping. Band untuk jalan samping.',
    prevent: ['knee', 'quad', 'hip'],
    items: [
      { exerciseId: 'step-down' },
      { exerciseId: 'wall-sit' },
      { exerciseId: 'glute-bridge' },
      { exerciseId: 'lateral-band-walk' },
      { exerciseId: 'side-plank', dose: { sets: 2 } },
    ],
  },
  {
    id: 'prevent-achilles',
    name: 'Achilles & telapak',
    minutes: 20,
    description: 'Heel drop eksentrik, betis tekuk, otot telapak & jari kaki.',
    prevent: ['achilles', 'calf', 'foot'],
    items: [
      { exerciseId: 'eccentric-heel-drop' },
      { exerciseId: 'bent-knee-calf-raise', dose: { sets: 2 } },
      { exerciseId: 'short-foot' },
      { exerciseId: 'towel-curl' },
      { exerciseId: 'toe-walk' },
    ],
  },
]

/** Program pencegahan yang menyasar area nyeri ini (urutan: paling spesifik dulu). */
export function preventionFor(area: PainArea): SessionTemplate[] {
  return PREVENTION_TEMPLATES.filter((t) => t.prevent?.includes(area)).sort((a, b) => a.prevent!.length - b.prevent!.length)
}

export function templateById(id: string): SessionTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id) ?? PREVENTION_TEMPLATES.find((t) => t.id === id)
}

type Equip = 'band' | 'dumbbell' | 'kettlebell'
const hasWeights = (home: readonly Equip[]) => home.includes('dumbbell') || home.includes('kettlebell')
const HOME_OF_GYM = new Set(['barbell-home-db', 'barbell-home-bw'])
/** 12C: pasangan rumah ↔ gym untuk template badan atas & full body */
const PAIRS: Record<string, string> = { 'upper-push-home': 'upper-push-gym', 'upper-pull-home': 'upper-pull-gym', 'full-body-home': 'full-body-gym' }
const GYM_OF = PAIRS
const HOME_OF = Object.fromEntries(Object.entries(PAIRS).map(([h, g]) => [g, h]))

/**
 * 12B: template yang dirotasi sesuai alat. Gym → barbel; rumah berbeban → dumbel; tanpa beban → tanpa alat.
 * 12C: upper = tambah full body (badan atas lewat full body, ±1×/minggu atau kurang di rotasi).
 */
export function templatesForEquipment(eq: { home: readonly Equip[]; gym: boolean }, upper = false): string[] {
  const base = eq.gym ? ['barbell', 'hip-leg', 'calf-foot'] : hasWeights(eq.home) ? ['dumbbell-full', 'hip-leg', 'calf-foot'] : ['beginner-bw', 'calf-foot']
  if (!upper) return base
  return [base[0]!, eq.gym ? 'full-body-gym' : 'full-body-home', ...base.slice(1)]
}

/** 12C: rotasi berisi badan atas (full body)? */
export const hasUpper = (ids: readonly string[]) => ids.some((id) => id.startsWith('full-body'))

/** 12B: tukar template ke versi setara untuk tempat latihan (Rumah/Gym). Template yang tidak butuh alat gym tetap. */
export function templateForPlace(id: string, place: 'home' | 'gym', eq: { home: readonly Equip[] }): string {
  if (place === 'gym') return HOME_OF_GYM.has(id) ? 'barbell' : (GYM_OF[id] ?? id)
  if (HOME_OF[id]) return HOME_OF[id]!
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
