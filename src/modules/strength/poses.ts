/**
 * 12C: ilustrasi gerakan — figur garis sederhana (tampak samping), 1–2 posisi kunci per pola gerakan.
 * Dibuat sendiri (bukan gambar dari internet), offline, warna mengikuti tema. Koordinat viewBox 0 0 100 80, lantai y=74.
 */
export type Pt = readonly [number, number]
export interface Pose {
  /** kepala, bahu, pinggul */
  h: Pt
  s: Pt
  p: Pt
  /** kaki dekat (1) & jauh (2): lutut, pergelangan, ujung jari */
  k1: Pt
  f1: Pt
  t1?: Pt
  k2: Pt
  f2: Pt
  t2?: Pt
  /** lengan dekat (1) & jauh (2): siku, tangan */
  e1: Pt
  w1: Pt
  e2: Pt
  w2: Pt
}
export type PoseKey = 'squat' | 'lunge' | 'hinge' | 'rdl' | 'bridge' | 'calf' | 'plank' | 'tap' | 'pushup' | 'row' | 'press' | 'deadbug'

const STAND: Pose = { h: [50, 13], s: [50, 22], p: [50, 44], k1: [51, 59], f1: [50, 73], k2: [49, 59], f2: [48, 73], e1: [51, 33], w1: [52, 43], e2: [49, 33], w2: [49, 43] }

export const POSES: Record<PoseKey, { frames: Pose[]; caption: string[] }> = {
  squat: {
    caption: ['Berdiri tegak', 'Turun seperti duduk'],
    frames: [
      { ...STAND, e1: [55, 31], w1: [56, 25], e2: [54, 31], w2: [55, 25] },
      { h: [47, 28], s: [46, 36], p: [37, 55], k1: [55, 57], f1: [51, 73], k2: [54, 58], f2: [49, 73], e1: [52, 44], w1: [54, 38], e2: [51, 44], w2: [53, 38] },
    ],
  },
  lunge: {
    caption: ['Posisi langkah', 'Lutut belakang turun'],
    frames: [
      { h: [50, 12], s: [50, 21], p: [50, 43], k1: [57, 57], f1: [62, 73], k2: [44, 58], f2: [37, 70], t2: [41, 74], e1: [51, 32], w1: [52, 42], e2: [49, 32], w2: [49, 42] },
      { h: [50, 22], s: [50, 31], p: [50, 53], k1: [62, 58], f1: [62, 73], k2: [46, 70], f2: [36, 70], t2: [40, 74], e1: [51, 42], w1: [52, 52], e2: [49, 42], w2: [49, 52] },
    ],
  },
  hinge: {
    caption: ['Berdiri satu kaki', 'Condong, kaki belakang lurus'],
    frames: [
      { ...STAND, k2: [47, 58], f2: [44, 70] },
      { h: [77, 36], s: [69, 39], p: [50, 44], k1: [52, 59], f1: [50, 73], k2: [36, 44], f2: [22, 43], t2: [21, 47], e1: [69, 50], w1: [69, 59], e2: [68, 50], w2: [68, 59] },
    ],
  },
  rdl: {
    caption: ['Berdiri, beban di paha', 'Dorong pinggul ke belakang'],
    frames: [
      STAND,
      { h: [74, 33], s: [66, 36], p: [44, 44], k1: [49, 59], f1: [50, 73], k2: [48, 59], f2: [48, 73], e1: [64, 47], w1: [62, 57], e2: [63, 47], w2: [61, 57] },
    ],
  },
  bridge: {
    caption: ['Telentang, lutut ditekuk', 'Angkat pinggul'],
    frames: [
      { h: [15, 66], s: [24, 69], p: [46, 70], k1: [59, 56], f1: [66, 72], k2: [58, 57], f2: [65, 72], e1: [31, 72], w1: [39, 73], e2: [31, 72], w2: [39, 73] },
      { h: [15, 66], s: [24, 69], p: [45, 55], k1: [61, 51], f1: [66, 72], k2: [60, 52], f2: [65, 72], e1: [31, 72], w1: [39, 73], e2: [31, 72], w2: [39, 73] },
    ],
  },
  calf: {
    caption: ['Tumit di lantai', 'Naik ke ujung kaki'],
    frames: [
      { ...STAND, t1: [56, 74], t2: [54, 74] },
      { h: [50, 8], s: [50, 17], p: [50, 39], k1: [51, 54], f1: [50, 68], t1: [55, 74], k2: [49, 54], f2: [48, 68], t2: [53, 74], e1: [51, 28], w1: [52, 38], e2: [49, 28], w2: [49, 38] },
    ],
  },
  plank: {
    caption: ['Tahan: badan lurus kepala–tumit'],
    frames: [{ h: [79, 52], s: [70, 57], p: [45, 61], k1: [31, 65], f1: [17, 69], t1: [16, 74], k2: [31, 65], f2: [17, 69], t2: [16, 74], e1: [70, 69], w1: [79, 70], e2: [70, 69], w2: [79, 70] }],
  },
  tap: {
    caption: ['Plank tangan lurus', 'Sentuh bahu, pinggul diam'],
    frames: [
      { h: [79, 46], s: [70, 51], p: [45, 58], k1: [31, 63], f1: [17, 68], t1: [16, 74], k2: [31, 63], f2: [17, 68], t2: [16, 74], e1: [70, 61], w1: [70, 71], e2: [69, 61], w2: [69, 71] },
      { h: [79, 46], s: [70, 51], p: [45, 58], k1: [31, 63], f1: [17, 68], t1: [16, 74], k2: [31, 63], f2: [17, 68], t2: [16, 74], e1: [63, 58], w1: [69, 51], e2: [69, 61], w2: [69, 71] },
    ],
  },
  pushup: {
    caption: ['Lengan lurus, badan lurus', 'Dada turun dekat lantai'],
    frames: [
      { h: [80, 43], s: [72, 48], p: [46, 56], k1: [32, 62], f1: [18, 67], t1: [17, 74], k2: [32, 62], f2: [18, 67], t2: [17, 74], e1: [72, 59], w1: [72, 71], e2: [71, 59], w2: [71, 71] },
      { h: [80, 58], s: [72, 62], p: [46, 64], k1: [32, 66], f1: [18, 69], t1: [17, 74], k2: [32, 66], f2: [18, 69], t2: [17, 74], e1: [63, 60], w1: [72, 71], e2: [62, 60], w2: [71, 71] },
    ],
  },
  row: {
    caption: ['Condong, lengan menggantung', 'Tarik siku ke pinggul'],
    frames: [
      { h: [72, 37], s: [64, 40], p: [42, 46], k1: [47, 60], f1: [45, 73], k2: [41, 60], f2: [39, 73], e1: [64, 51], w1: [64, 61], e2: [63, 50], w2: [63, 60] },
      { h: [72, 37], s: [64, 40], p: [42, 46], k1: [47, 60], f1: [45, 73], k2: [41, 60], f2: [39, 73], e1: [55, 36], w1: [60, 46], e2: [63, 50], w2: [63, 60] },
    ],
  },
  press: {
    caption: ['Beban setinggi bahu', 'Dorong lurus ke atas'],
    frames: [
      { ...STAND, e1: [56, 30], w1: [55, 21], e2: [55, 30], w2: [54, 21] },
      { ...STAND, e1: [52, 12], w1: [51, 3], e2: [51, 12], w2: [50, 3] },
    ],
  },
  deadbug: {
    caption: ['Telentang, tangan & lutut ke atas', 'Julurkan tangan & kaki berlawanan'],
    frames: [
      { h: [17, 64], s: [26, 67], p: [48, 68], k1: [49, 52], f1: [61, 52], k2: [48, 52], f2: [60, 52], e1: [27, 57], w1: [27, 47], e2: [26, 57], w2: [26, 47] },
      { h: [17, 64], s: [26, 67], p: [48, 68], k1: [49, 52], f1: [61, 52], k2: [62, 63], f2: [76, 67], e1: [18, 60], w1: [9, 58], e2: [26, 57], w2: [26, 47] },
    ],
  },
}

const BY_EXERCISE: Record<string, PoseKey> = {
  'goblet-squat': 'squat',
  'barbell-back-squat': 'squat',
  'split-squat': 'lunge',
  'bulgarian-split-squat': 'lunge',
  'reverse-lunge': 'lunge',
  'single-leg-rdl': 'hinge',
  'barbell-rdl': 'rdl',
  'glute-bridge': 'bridge',
  'single-leg-hip-thrust': 'bridge',
  'barbell-hip-thrust': 'bridge',
  'calf-raise': 'calf',
  'bent-knee-calf-raise': 'calf',
  plank: 'plank',
  'plank-shoulder-tap': 'tap',
  'push-up': 'pushup',
  'dumbbell-row': 'row',
  'band-row': 'row',
  'dumbbell-overhead-press': 'press',
  'dead-bug': 'deadbug',
}

/** Pola ilustrasi untuk latihan (undefined = belum ada ilustrasi). */
export const poseFor = (exerciseId: string): PoseKey | undefined => BY_EXERCISE[exerciseId]
