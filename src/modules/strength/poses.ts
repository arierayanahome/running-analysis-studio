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
export type PoseKey =
  | 'squat'
  | 'lunge'
  | 'hinge'
  | 'rdl'
  | 'bridge'
  | 'calf'
  | 'plank'
  | 'tap'
  | 'pushup'
  | 'row'
  | 'press'
  | 'deadbug'
  | 'stepup'
  | 'bandwalk'
  | 'tibialis'
  | 'rocker'
  | 'birddog'
  | 'sideplank'
  | 'pallof'
  | 'copenhagen'
  | 'bench'
  | 'dip'
  | 'facepull'
  | 'fly'
  | 'yraise'
  | 'hollow'
  | 'soleus'
  | 'wallsit'
  | 'wallsit1'
  | 'sissy'
  | 'heelwalk'
  | 'toewalk'
  | 'balance'
  | 'stepdown'
  | 'heeldrop'
  | 'pogo'
  | 'seatedband'
  | 'seatedfoot'
/** Alat statis (bangku, kursi, dinding): kotak x, y, lebar, tinggi */
export type Prop = readonly [number, number, number, number]

const STAND: Pose = { h: [50, 13], s: [50, 22], p: [50, 44], k1: [51, 59], f1: [50, 73], k2: [49, 59], f2: [48, 73], e1: [51, 33], w1: [52, 43], e2: [49, 33], w2: [49, 43] }

export const POSES: Record<PoseKey, { frames: Pose[]; caption: string[]; props?: Prop[] }> = {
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
  // ---------- 12C+: sisa library ----------
  stepup: {
    caption: ['Satu kaki di bangku', 'Naik, berdiri di atas bangku'],
    props: [[55, 60, 22, 14]],
    frames: [
      { h: [45, 13], s: [45, 22], p: [45, 44], k1: [56, 50], f1: [60, 59], t1: [65, 59], k2: [44, 59], f2: [44, 73], e1: [46, 33], w1: [47, 43], e2: [44, 33], w2: [44, 43] },
      { h: [60, 5], s: [60, 13], p: [60, 33], k1: [61, 46], f1: [62, 59], t1: [67, 59], k2: [56, 47], f2: [51, 57], e1: [61, 24], w1: [62, 33], e2: [59, 24], w2: [59, 33] },
    ],
  },
  bandwalk: {
    caption: ['Setengah jongkok (tampak depan)', 'Langkah ke samping, band tetap tegang'],
    frames: [
      { h: [50, 18], s: [50, 27], p: [50, 46], k1: [56, 59], f1: [58, 73], t1: [61, 74], k2: [44, 59], f2: [42, 73], t2: [39, 74], e1: [56, 36], w1: [56, 45], e2: [44, 36], w2: [44, 45] },
      { h: [54, 18], s: [54, 27], p: [54, 46], k1: [64, 59], f1: [68, 73], t1: [71, 74], k2: [48, 59], f2: [46, 73], t2: [43, 74], e1: [60, 36], w1: [60, 45], e2: [48, 36], w2: [48, 45] },
    ],
  },
  tibialis: {
    caption: ['Punggung bersandar dinding', 'Angkat ujung kaki, tumit tetap'],
    props: [[30, 0, 2, 74]],
    frames: [
      { h: [37, 13], s: [36, 22], p: [38, 44], k1: [46, 59], f1: [52, 73], t1: [57, 74], k2: [45, 59], f2: [51, 73], t2: [56, 74], e1: [38, 33], w1: [39, 43], e2: [37, 33], w2: [38, 43] },
      { h: [37, 13], s: [36, 22], p: [38, 44], k1: [46, 59], f1: [52, 73], t1: [56, 67], k2: [45, 59], f2: [51, 73], t2: [55, 67], e1: [38, 33], w1: [39, 43], e2: [37, 33], w2: [38, 43] },
    ],
  },
  rocker: {
    caption: ['Setengah berlutut', 'Lutut depan maju, tumit menempel'],
    frames: [
      { h: [46, 20], s: [46, 29], p: [46, 51], k1: [57, 58], f1: [57, 73], t1: [62, 74], k2: [41, 73], f2: [29, 72], t2: [27, 74], e1: [52, 40], w1: [56, 52], e2: [51, 40], w2: [55, 52] },
      { h: [51, 20], s: [51, 29], p: [50, 51], k1: [64, 59], f1: [57, 73], t1: [62, 74], k2: [43, 73], f2: [31, 72], t2: [29, 74], e1: [58, 40], w1: [63, 53], e2: [57, 40], w2: [62, 53] },
    ],
  },
  birddog: {
    caption: ['Merangkak: tangan di bawah bahu', 'Julurkan tangan & kaki berlawanan'],
    frames: [
      { h: [77, 44], s: [68, 49], p: [41, 50], k1: [41, 73], f1: [27, 73], t1: [25, 71], k2: [40, 73], f2: [26, 73], t2: [24, 71], e1: [68, 61], w1: [68, 73], e2: [67, 61], w2: [67, 73] },
      { h: [77, 44], s: [68, 49], p: [41, 50], k1: [41, 73], f1: [27, 73], t1: [25, 71], k2: [27, 49], f2: [13, 48], t2: [11, 52], e1: [78, 47], w1: [89, 45], e2: [67, 61], w2: [67, 73] },
    ],
  },
  sideplank: {
    caption: ['Miring, siku di bawah bahu', 'Angkat pinggul, badan lurus'],
    frames: [
      { h: [76, 52], s: [68, 57], p: [43, 70], k1: [30, 72], f1: [17, 72], t1: [15, 74], k2: [30, 72], f2: [17, 72], t2: [15, 74], e1: [68, 72], w1: [78, 72], e2: [62, 64], w2: [54, 68] },
      { h: [76, 46], s: [68, 52], p: [43, 62], k1: [30, 67], f1: [17, 71], t1: [15, 74], k2: [30, 67], f2: [17, 71], t2: [15, 74], e1: [68, 72], w1: [78, 72], e2: [58, 56], w2: [48, 60] },
    ],
  },
  pallof: {
    caption: ['Band di depan dada', 'Dorong lurus, badan tidak berputar'],
    frames: [
      { ...STAND, e1: [56, 32], w1: [58, 27], e2: [55, 32], w2: [57, 27] },
      { ...STAND, e1: [61, 26], w1: [71, 26], e2: [60, 26], w2: [70, 26] },
    ],
  },
  copenhagen: {
    caption: ['Kaki atas di bangku, pinggul di lantai', 'Angkat pinggul, badan lurus'],
    props: [[8, 58, 18, 16]],
    frames: [
      { h: [76, 52], s: [68, 57], p: [44, 70], k1: [28, 61], f1: [16, 57], t1: [13, 55], k2: [33, 72], f2: [22, 72], t2: [20, 74], e1: [68, 72], w1: [78, 72], e2: [61, 64], w2: [53, 68] },
      { h: [76, 46], s: [68, 52], p: [44, 61], k1: [28, 59], f1: [16, 57], t1: [13, 55], k2: [34, 67], f2: [26, 73], t2: [24, 74], e1: [68, 72], w1: [78, 72], e2: [58, 56], w2: [48, 60] },
    ],
  },
  bench: {
    caption: ['Berbaring di bangku, dumbel di samping dada', 'Dorong ke atas'],
    props: [[20, 58, 50, 5], [42, 63, 4, 11]],
    frames: [
      { h: [74, 52], s: [65, 55], p: [38, 55], k1: [24, 51], f1: [18, 73], t1: [23, 74], k2: [25, 52], f2: [20, 73], t2: [25, 74], e1: [60, 63], w1: [64, 50], e2: [59, 63], w2: [63, 50] },
      { h: [74, 52], s: [65, 55], p: [38, 55], k1: [24, 51], f1: [18, 73], t1: [23, 74], k2: [25, 52], f2: [20, 73], t2: [25, 74], e1: [65, 44], w1: [65, 33], e2: [64, 44], w2: [64, 33] },
    ],
  },
  dip: {
    caption: ['Tangan di tepi kursi, lengan lurus', 'Tekuk siku ±90°'],
    props: [[16, 50, 16, 4], [17, 54, 3, 20], [28, 54, 3, 20]],
    frames: [
      { h: [35, 22], s: [33, 31], p: [37, 55], k1: [53, 56], f1: [56, 73], t1: [61, 74], k2: [52, 57], f2: [55, 73], t2: [60, 74], e1: [32, 41], w1: [30, 50], e2: [31, 41], w2: [29, 50] },
      { h: [36, 34], s: [34, 43], p: [38, 66], k1: [53, 62], f1: [56, 73], t1: [61, 74], k2: [52, 63], f2: [55, 73], t2: [60, 74], e1: [24, 44], w1: [30, 50], e2: [23, 44], w2: [29, 50] },
    ],
  },
  facepull: {
    caption: ['Lengan lurus ke depan setinggi wajah', 'Tarik ke wajah, siku tinggi'],
    frames: [
      { ...STAND, e1: [61, 19], w1: [72, 17], e2: [60, 19], w2: [71, 17] },
      { ...STAND, e1: [53, 17], w1: [58, 11], e2: [52, 17], w2: [57, 11] },
    ],
  },
  fly: {
    caption: ['Condong, lengan menggantung', 'Buka lengan setinggi bahu'],
    frames: [
      { h: [72, 37], s: [64, 40], p: [42, 46], k1: [47, 60], f1: [45, 73], k2: [41, 60], f2: [39, 73], e1: [64, 51], w1: [64, 61], e2: [63, 50], w2: [63, 60] },
      { h: [72, 37], s: [64, 40], p: [42, 46], k1: [47, 60], f1: [45, 73], k2: [41, 60], f2: [39, 73], e1: [66, 31], w1: [68, 22], e2: [65, 31], w2: [67, 22] },
    ],
  },
  yraise: {
    caption: ['Tengkurap, lengan membentuk Y', 'Angkat lengan dari lantai'],
    frames: [
      { h: [79, 68], s: [70, 71], p: [44, 71], k1: [30, 72], f1: [16, 72], t1: [13, 69], k2: [30, 72], f2: [16, 72], t2: [13, 69], e1: [80, 73], w1: [90, 73], e2: [79, 73], w2: [89, 73] },
      { h: [79, 66], s: [70, 70], p: [44, 71], k1: [30, 72], f1: [16, 72], t1: [13, 69], k2: [30, 72], f2: [16, 72], t2: [13, 69], e1: [80, 64], w1: [90, 57], e2: [79, 64], w2: [89, 57] },
    ],
  },
  hollow: {
    caption: ['Versi tuck (lebih mudah)', 'Lengan & kaki lurus, punggung bawah menempel'],
    frames: [
      { h: [22, 60], s: [30, 64], p: [50, 71], k1: [57, 58], f1: [67, 61], t1: [70, 58], k2: [56, 59], f2: [66, 62], t2: [69, 59], e1: [40, 58], w1: [49, 53], e2: [39, 59], w2: [48, 54] },
      { h: [24, 60], s: [31, 64], p: [50, 71], k1: [64, 67], f1: [78, 63], t1: [80, 59], k2: [63, 68], f2: [77, 64], t2: [79, 60], e1: [22, 58], w1: [12, 56], e2: [21, 59], w2: [11, 57] },
    ],
  },
  soleus: {
    caption: ['Lutut ditekuk, tumit di lantai', 'Naik ke ujung kaki, lutut tetap ditekuk'],
    frames: [
      { h: [47, 17], s: [47, 26], p: [45, 48], k1: [54, 60], f1: [50, 73], t1: [55, 74], k2: [53, 61], f2: [49, 73], t2: [54, 74], e1: [48, 37], w1: [50, 46], e2: [47, 37], w2: [49, 46] },
      { h: [48, 12], s: [48, 21], p: [46, 43], k1: [55, 55], f1: [51, 67], t1: [56, 74], k2: [54, 56], f2: [50, 67], t2: [55, 74], e1: [49, 32], w1: [51, 41], e2: [48, 32], w2: [50, 41] },
    ],
  },
  wallsit: {
    caption: ['Punggung menempel dinding', 'Turun sampai paha datar, tahan'],
    props: [[30, 0, 2, 74]],
    frames: [
      { h: [37, 13], s: [36, 22], p: [37, 44], k1: [44, 59], f1: [48, 73], t1: [53, 74], k2: [43, 59], f2: [47, 73], t2: [52, 74], e1: [38, 33], w1: [40, 42], e2: [37, 33], w2: [39, 42] },
      { h: [35, 28], s: [34, 37], p: [35, 59], k1: [50, 59], f1: [50, 73], t1: [55, 74], k2: [49, 59], f2: [49, 73], t2: [54, 74], e1: [38, 47], w1: [44, 56], e2: [37, 47], w2: [43, 56] },
    ],
  },
  wallsit1: {
    caption: ['Wall sit, paha datar', 'Satu kaki diluruskan ke depan, tahan'],
    props: [[30, 0, 2, 74]],
    frames: [
      { h: [35, 28], s: [34, 37], p: [35, 59], k1: [50, 59], f1: [50, 73], t1: [55, 74], k2: [49, 59], f2: [49, 73], t2: [54, 74], e1: [38, 47], w1: [44, 56], e2: [37, 47], w2: [43, 56] },
      { h: [35, 28], s: [34, 37], p: [35, 59], k1: [50, 59], f1: [64, 59], t1: [66, 54], k2: [49, 59], f2: [49, 73], t2: [54, 74], e1: [38, 47], w1: [44, 55], e2: [37, 47], w2: [43, 55] },
    ],
  },
  sissy: {
    caption: ['Berdiri, tangan ke depan', 'Lutut maju, tumit naik, badan condong ke belakang'],
    frames: [
      { ...STAND, e1: [57, 27], w1: [66, 28], e2: [56, 28], w2: [65, 29] },
      { h: [33, 24], s: [37, 32], p: [50, 49], k1: [62, 62], f1: [53, 69], t1: [58, 74], k2: [61, 63], f2: [52, 69], t2: [57, 74], e1: [47, 34], w1: [57, 35], e2: [46, 35], w2: [56, 36] },
    ],
  },
  heelwalk: {
    caption: ['Ujung kaki terangkat, hanya tumit di lantai', 'Jalan pelan maju di atas tumit'],
    frames: [
      { h: [50, 13], s: [50, 22], p: [50, 44], k1: [54, 58], f1: [57, 72], t1: [62, 66], k2: [47, 58], f2: [45, 72], t2: [50, 66], e1: [47, 33], w1: [45, 42], e2: [53, 33], w2: [56, 41] },
      { h: [53, 13], s: [53, 22], p: [53, 44], k1: [50, 58], f1: [48, 72], t1: [53, 66], k2: [57, 58], f2: [60, 72], t2: [65, 66], e1: [56, 33], w1: [59, 41], e2: [50, 33], w2: [48, 42] },
    ],
  },
  toewalk: {
    caption: ['Naik ke ujung kaki setinggi mungkin', 'Jalan pelan maju, tumit tetap tinggi'],
    frames: [
      { h: [50, 8], s: [50, 17], p: [50, 39], k1: [54, 53], f1: [55, 67], t1: [59, 74], k2: [47, 53], f2: [44, 67], t2: [48, 74], e1: [47, 28], w1: [45, 37], e2: [53, 28], w2: [56, 36] },
      { h: [53, 8], s: [53, 17], p: [53, 39], k1: [50, 53], f1: [47, 67], t1: [51, 74], k2: [57, 53], f2: [59, 67], t2: [63, 74], e1: [56, 28], w1: [59, 36], e2: [50, 28], w2: [48, 37] },
    ],
  },
  balance: {
    caption: ['Berdiri satu kaki, lutut sedikit ditekuk, pinggul rata'],
    frames: [{ h: [50, 14], s: [50, 23], p: [50, 45], k1: [52, 59], f1: [50, 73], t1: [55, 74], k2: [57, 54], f2: [51, 64], t2: [55, 66], e1: [53, 33], w1: [58, 40], e2: [47, 33], w2: [42, 40] }],
  },
  stepdown: {
    caption: ['Berdiri satu kaki di anak tangga', 'Turun pelan sampai tumit lain menyentuh lantai'],
    props: [[34, 59, 24, 15]],
    frames: [
      { h: [47, 5], s: [47, 13], p: [47, 33], k1: [48, 46], f1: [47, 59], t1: [52, 59], k2: [55, 45], f2: [61, 56], t2: [65, 57], e1: [50, 24], w1: [55, 31], e2: [44, 24], w2: [40, 31] },
      { h: [49, 13], s: [47, 21], p: [44, 42], k1: [54, 50], f1: [47, 59], t1: [52, 59], k2: [55, 55], f2: [63, 69], t2: [67, 73], e1: [52, 30], w1: [58, 35], e2: [44, 31], w2: [41, 39] },
    ],
  },
  heeldrop: {
    caption: ['Di ujung anak tangga, naik dengan dua kaki', 'Satu kaki: turunkan tumit pelan ±3 detik'],
    props: [[48, 68, 30, 6]],
    frames: [
      { h: [47, 7], s: [47, 15], p: [47, 35], k1: [47, 49], f1: [46, 63], t1: [51, 68], k2: [48, 49], f2: [47, 63], t2: [52, 68], e1: [51, 25], w1: [57, 31], e2: [44, 25], w2: [42, 34] },
      { h: [47, 15], s: [47, 23], p: [47, 44], k1: [47, 58], f1: [46, 72], t1: [51, 68], k2: [45, 58], f2: [38, 62], t2: [36, 66], e1: [51, 33], w1: [57, 39], e2: [44, 33], w2: [42, 42] },
    ],
  },
  pogo: {
    caption: ['Mendarat di ujung kaki, lutut hampir lurus', 'Pantul cepat & rendah, tumit tidak turun'],
    frames: [
      { h: [50, 8], s: [50, 17], p: [50, 39], k1: [51, 54], f1: [50, 68], t1: [55, 74], k2: [49, 54], f2: [48, 68], t2: [53, 74], e1: [51, 33], w1: [53, 42], e2: [49, 33], w2: [47, 42] },
      { h: [50, 5], s: [50, 14], p: [50, 36], k1: [51, 51], f1: [50, 65], t1: [54, 71], k2: [49, 51], f2: [48, 65], t2: [52, 71], e1: [51, 30], w1: [53, 39], e2: [49, 30], w2: [47, 39] },
    ],
  },
  seatedband: {
    caption: ['Duduk, band di telapak; putar telapak keluar atau ke dalam melawan band'],
    frames: [{ h: [39, 41], s: [36, 50], p: [30, 71], k1: [48, 70], f1: [64, 71], t1: [66, 65], k2: [48, 72], f2: [64, 73], t2: [66, 67], e1: [44, 57], w1: [53, 63], e2: [43, 58], w2: [52, 64] }],
  },
  seatedfoot: {
    caption: ['Duduk, telapak rata di lantai', 'Gerak hanya dari telapak & jari kaki, tumit diam'],
    props: [[26, 52, 18, 4], [27, 56, 3, 18], [41, 56, 3, 18]],
    frames: [
      { h: [37, 19], s: [37, 28], p: [38, 50], k1: [53, 51], f1: [54, 73], t1: [59, 74], k2: [52, 52], f2: [53, 73], t2: [58, 74], e1: [41, 39], w1: [48, 46], e2: [40, 39], w2: [47, 46] },
      { h: [37, 19], s: [37, 28], p: [38, 50], k1: [53, 51], f1: [54, 72], t1: [58, 73], k2: [52, 52], f2: [53, 73], t2: [58, 74], e1: [41, 39], w1: [48, 46], e2: [40, 39], w2: [47, 46] },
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
  'bent-knee-calf-raise': 'soleus',
  plank: 'plank',
  'plank-shoulder-tap': 'tap',
  'push-up': 'pushup',
  'dumbbell-row': 'row',
  'band-row': 'row',
  'dumbbell-overhead-press': 'press',
  'dead-bug': 'deadbug',
  'step-up': 'stepup',
  'lateral-band-walk': 'bandwalk',
  'tibialis-raise': 'tibialis',
  'ankle-rocker': 'rocker',
  'bird-dog': 'birddog',
  'side-plank': 'sideplank',
  'pallof-press': 'pallof',
  'copenhagen-plank': 'copenhagen',
  'dumbbell-bench-press': 'bench',
  'chair-dip': 'dip',
  'band-face-pull': 'facepull',
  'reverse-fly': 'fly',
  'prone-y-raise': 'yraise',
  'hollow-hold': 'hollow',
  'wall-sit': 'wallsit',
  'single-leg-wall-sit': 'wallsit1',
  'sissy-squat': 'sissy',
  'heel-walk': 'heelwalk',
  'toe-walk': 'toewalk',
  'single-leg-balance': 'balance',
  'step-down': 'stepdown',
  'eccentric-heel-drop': 'heeldrop',
  'pogo-hop': 'pogo',
  'band-eversion': 'seatedband',
  'band-inversion': 'seatedband',
  'short-foot': 'seatedfoot',
  'towel-curl': 'seatedfoot',
}

/** Pola ilustrasi untuk latihan (undefined = belum ada ilustrasi). */
export const poseFor = (exerciseId: string): PoseKey | undefined => BY_EXERCISE[exerciseId]
