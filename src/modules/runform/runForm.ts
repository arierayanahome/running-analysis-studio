/**
 * Animasi form lari (v0.10.50): model gerak lari 3D sederhana yang dihitung per fase langkah, lalu diproyeksikan ke
 * tampak samping (x maju, y naik) dan tampak belakang (z ke kanan pelari, y naik). Karena keduanya dari model yang sama,
 * kedua tampilan selalu sinkron per langkah. Angka per model = rentang umum pelari rekreasi, bukan patokan wajib.
 *
 * Fase φ ∈ [0, 1) = satu siklus (2 langkah): kaki kiri mendarat di φ = 0, kaki kanan di φ = 0,5.
 */

export type RunFormModelId = 'slow-jog' | 'pace-7-8' | 'pace-5-6' | 'pace-4' | 'strides'

export interface RunFormModel {
  id: RunFormModelId
  label: string
  /** pace contoh (dtk/km) */
  paceSec: number
  /** langkah per menit */
  cadence: number
  /** waktu napak (dtk) */
  contactSec: number
  /** pantulan vertikal pinggul (m) */
  vertOscM: number
  /** tinggi maksimum pergelangan kaki saat tumit naik ke belakang (m) */
  heelLiftM: number
  /** condong badan dari pergelangan kaki (derajat) */
  leanDeg: number
  /** ayunan lengan atas (± derajat) */
  armDeg: number
  /** sudut siku (derajat) */
  elbowDeg: number
  /** jarak telapak dari garis tengah saat napak (m) */
  stepHalfWidthM: number
  /** poin form tampak samping & belakang */
  side: string[]
  rear: string[]
}

export const RUN_FORM_MODELS: readonly RunFormModel[] = [
  {
    id: 'slow-jog',
    label: 'Slow jog (≥ 8:00/km)',
    paceSec: 510,
    cadence: 160,
    contactSec: 0.32,
    vertOscM: 0.06,
    heelLiftM: 0.18,
    leanDeg: 4,
    armDeg: 16,
    elbowDeg: 100,
    stepHalfWidthM: 0.06,
    side: ['Langkah pendek & ringan, kaki mendarat dekat di bawah pinggul', 'Tumit naik rendah — wajar di pace pelan', 'Badan tegak, condong sedikit', 'Lengan rileks, ayunan kecil'],
    rear: ['Telapak napak selebar kira-kira kepalan tangan dari garis tengah', 'Pinggul tetap rata, tidak turun ke satu sisi', 'Tangan tidak melewati garis tengah badan'],
  },
  {
    id: 'pace-7-8',
    label: 'Pace 7–8 (easy)',
    paceSec: 450,
    cadence: 164,
    contactSec: 0.3,
    vertOscM: 0.07,
    heelLiftM: 0.24,
    leanDeg: 5,
    armDeg: 20,
    elbowDeg: 95,
    stepHalfWidthM: 0.05,
    side: ['Kaki mendarat di bawah pinggul, lutut sedikit ditekuk', 'Tumit mulai naik ke belakang setelah dorongan', 'Condong sedikit dari pergelangan kaki, bukan membungkuk', 'Siku ±90°, ayun dari bahu'],
    rear: ['Telapak sedikit lebih rapat dari slow jog', 'Pinggul rata', 'Lutut lurus ke depan, tidak masuk ke dalam'],
  },
  {
    id: 'pace-5-6',
    label: 'Pace 5–6 (steady/tempo)',
    paceSec: 330,
    cadence: 172,
    contactSec: 0.26,
    vertOscM: 0.08,
    heelLiftM: 0.34,
    leanDeg: 6,
    armDeg: 28,
    elbowDeg: 90,
    stepHalfWidthM: 0.04,
    side: ['Langkah lebih panjang karena dorongan ke belakang, bukan karena kaki dijulurkan ke depan', 'Tumit naik lebih tinggi, lutut terbawa ke depan', 'Fase melayang (kedua kaki di udara) mulai terlihat', 'Lengan ayun lebih aktif, tetap rileks di bahu'],
    rear: ['Telapak napak dekat garis tengah, tidak menyilang', 'Pinggul rata', 'Tangan ayun ke depan-belakang, tidak menyilang badan'],
  },
  {
    id: 'pace-4',
    label: 'Pace 4 (cepat)',
    paceSec: 240,
    cadence: 180,
    contactSec: 0.21,
    vertOscM: 0.085,
    heelLiftM: 0.45,
    leanDeg: 7,
    armDeg: 36,
    elbowDeg: 85,
    stepHalfWidthM: 0.03,
    side: ['Napak singkat, kaki tetap mendarat dekat di bawah badan', 'Tumit naik tinggi ke arah bokong, lutut terdorong ke depan', 'Condong badan sedikit lebih besar', 'Ayunan lengan kuat mengimbangi kaki'],
    rear: ['Telapak hampir di satu garis — tetap tidak menyilang', 'Pinggul stabil walau tenaga besar', 'Bahu turun & rileks'],
  },
  {
    id: 'strides',
    label: 'Strides (±3:30, 15–20 dtk)',
    paceSec: 210,
    cadence: 188,
    contactSec: 0.18,
    vertOscM: 0.09,
    heelLiftM: 0.52,
    leanDeg: 8,
    armDeg: 42,
    elbowDeg: 80,
    stepHalfWidthM: 0.025,
    side: ['Cepat tapi rileks — bukan sprint habis-habisan', 'Tumit hampir menyentuh bokong, lutut tinggi', 'Kaki "mencakar" tanah di bawah badan', 'Lengan ayun kuat, tangan tidak mengepal keras'],
    rear: ['Telapak di satu garis, tidak menyilang', 'Pinggul & bahu tetap rata', 'Kepala diam, pandangan lurus'],
  },
]

export const modelById = (id: string): RunFormModel => RUN_FORM_MODELS.find((m) => m.id === id) ?? RUN_FORM_MODELS[0]!

/** Ukuran tubuh (m). */
export const BODY = { thigh: 0.44, shank: 0.44, foot: 0.16, ankleH: 0.06, torso: 0.55, neck: 0.2, headR: 0.11, upperArm: 0.3, forearm: 0.28, hipHalf: 0.09, shoulderHalf: 0.19 } as const

export interface Vec3 {
  x: number
  y: number
  z: number
}
export interface Limb {
  hip: Vec3
  knee: Vec3
  ankle: Vec3
  toe: Vec3
}
export interface ArmPose {
  shoulder: Vec3
  elbow: Vec3
  hand: Vec3
}
export interface RunPose {
  head: Vec3
  neck: Vec3
  pelvis: Vec3
  left: Limb
  right: Limb
  leftArm: ArmPose
  rightArm: ArmPose
  /** kaki yang sedang napak */
  stance: { left: boolean; right: boolean }
  /** jarak tanah bergeser ke belakang sejak φ = 0 (m), untuk animasi garis tanah */
  groundShift: number
}

export interface Derived {
  speed: number
  /** panjang satu langkah (m) */
  stepM: number
  /** jarak kaki bergerak saat napak (m) */
  stanceM: number
  /** fraksi siklus yang napak per kaki */
  duty: number
  /** kaki mendarat di depan pinggul (m) */
  landM: number
  /** tinggi pinggul rata-rata (m) */
  hipH: number
  /** waktu satu siklus (dtk) */
  cycleSec: number
  flight: boolean
}

/** Mode "Contoh salah": overstriding (samping) dan crossover + pinggul turun + lengan menyilang (belakang). */
export interface Faults {
  on: boolean
}

const deg = (d: number) => (d * Math.PI) / 180
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const frac = (v: number) => v - Math.floor(v)
const LEG = BODY.thigh + BODY.shank

export function derive(m: RunFormModel, faults = false): Derived {
  const speed = 1000 / m.paceSec
  const cycleSec = 120 / m.cadence
  const duty = m.contactSec / cycleSec
  const stanceM = speed * m.contactSec
  const stepM = (speed * 60) / m.cadence
  // form baik: kaki mendarat ±35 % jarak napak di depan pinggul; overstriding: jauh di depan dengan kaki lurus
  const landM = faults ? stanceM * 0.35 + 0.22 : stanceM * 0.35
  const reach = (faults ? 0.995 : 0.955) * LEG
  const hLand = Math.sqrt(Math.max(0.01, reach * reach - landM * landM)) + BODY.ankleH
  const hipH = hLand + (m.vertOscM / 2) * Math.cos(2 * Math.PI * duty)
  return { speed, stepM, stanceM, duty, landM, hipH, cycleSec, flight: duty < 0.5 }
}

/** tinggi pinggul (m) pada fase φ: terendah di tengah napak tiap kaki */
function hipHeight(m: RunFormModel, d: Derived, phi: number): number {
  return d.hipH - (m.vertOscM / 2) * Math.cos(2 * Math.PI * (2 * phi - d.duty))
}

/** Catmull-Rom 2D seragam antara p1 & p2. */
function cr(p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number], t: number): [number, number] {
  const t2 = t * t
  const t3 = t2 * t
  const f = (a: number, b: number, c: number, e: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3)
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]
}

/** sudut telapak dari horizontal (rad, + = ujung jari ke bawah) per fase kaki ψ */
function footAngle(psi: number, d: Derived, faults: boolean): number {
  const flat = Math.asin(BODY.ankleH / BODY.foot)
  const land = faults ? flat - deg(26) : flat - deg(8)
  const keys: [number, number][] = [
    [0, land],
    [d.duty * 0.35, flat],
    [d.duty * 0.55, flat],
    [d.duty, deg(58)],
    [d.duty + (1 - d.duty) * 0.4, deg(40)],
    [d.duty + (1 - d.duty) * 0.85, land],
    [1, land],
  ]
  for (let i = 1; i < keys.length; i++) {
    const [a, va] = keys[i - 1]!
    const [b, vb] = keys[i]!
    if (psi <= b) {
      const t = b > a ? (psi - a) / (b - a) : 0
      const s = t * t * (3 - 2 * t)
      return va + (vb - va) * s
    }
  }
  return land
}

/** posisi pergelangan kaki relatif terhadap pinggul (x maju, y tinggi dari tanah) per fase kaki ψ */
function ankleAt(m: RunFormModel, d: Derived, psi: number, faults: boolean): { x: number; h: number; stance: boolean } {
  const back = d.stanceM - d.landM
  if (psi < d.duty) {
    const u = psi / d.duty
    const x = d.landM - d.stanceM * u
    const a = footAngle(psi, d, faults)
    // paruh akhir napak: tumit naik, ujung jari tetap di tanah
    const h = u > 0.5 ? Math.max(BODY.ankleH, BODY.foot * Math.sin(a)) : BODY.ankleH
    return { x, h, stance: true }
  }
  const u = (psi - d.duty) / (1 - d.duty)
  const toeOffH = BODY.foot * Math.sin(deg(58))
  const heel = Math.max(m.heelLiftM, toeOffH + 0.05)
  const pre: [number, number] = [-back + d.stanceM * 0.25, BODY.ankleH + 0.01]
  const p0: [number, number] = [-back, toeOffH]
  const p1: [number, number] = [-back * 0.6, heel]
  const p2: [number, number] = [d.landM * (faults ? 0.9 : 0.45), heel * 0.5 + 0.04]
  const p3: [number, number] = [d.landM, BODY.ankleH]
  const post: [number, number] = [d.landM - d.stanceM * 0.25, BODY.ankleH]
  const seg = u < 0.25 ? 0 : u < 0.62 ? 1 : 2
  const t = seg === 0 ? u / 0.25 : seg === 1 ? (u - 0.25) / 0.37 : (u - 0.62) / 0.38
  const pts = [pre, p0, p1, p2, p3, post]
  const [x, h] = cr(pts[seg]!, pts[seg + 1]!, pts[seg + 2]!, pts[seg + 3]!, t)
  return { x, h, stance: false }
}

/** lutut dari pinggul & pergelangan (bidang sagital), lutut menekuk ke depan */
function knee2d(hx: number, hy: number, ax: number, ay: number): [number, number] {
  const dx = ax - hx
  const dy = ay - hy
  const dist = clamp(Math.hypot(dx, dy), 1e-6, LEG - 1e-6)
  const a = BODY.thigh
  const b = BODY.shank
  const alpha = Math.acos(clamp((a * a + dist * dist - b * b) / (2 * a * dist), -1, 1))
  const ux = dx / dist
  const uy = dy / dist
  // putar berlawanan jarum jam → ke depan (+x) untuk kaki yang mengarah ke bawah
  const c = Math.cos(alpha)
  const s = Math.sin(alpha)
  return [hx + a * (ux * c - uy * s), hy + a * (ux * s + uy * c)]
}

/** pinggul turun di sisi kaki ayun saat kaki lain napak (rad, + = sisi kanan lebih rendah) */
function pelvisTilt(d: Derived, phi: number, faults: boolean): number {
  const drop = deg(faults ? 8 : 2)
  const l = phi
  const r = frac(phi + 0.5)
  if (l < d.duty) return drop * Math.sin((Math.PI * l) / d.duty)
  if (r < d.duty) return -drop * Math.sin((Math.PI * r) / d.duty)
  return 0
}

function leg(m: RunFormModel, d: Derived, psi: number, side: -1 | 1, hipY: number, tilt: number, faults: boolean): { limb: Limb; stance: boolean } {
  const hz = side * BODY.hipHalf
  const hy = hipY - side * BODY.hipHalf * Math.sin(tilt)
  const an = ankleAt(m, d, psi, faults)
  const [kx, ky] = knee2d(0, hy, an.x, an.h)
  // jarak dari garis tengah: napak di stepHalfWidth; crossover = menyilang garis tengah
  const stanceZ = faults ? -side * 0.02 : side * m.stepHalfWidthM
  const swingZ = side * Math.max(m.stepHalfWidthM + 0.02, BODY.hipHalf * 0.8)
  const s = an.stance ? 1 : Math.sin(Math.PI * clamp((psi - d.duty) / (1 - d.duty), 0, 1))
  const az = an.stance ? stanceZ : stanceZ + (swingZ - stanceZ) * s
  // lutut: di antara pinggul & pergelangan; contoh salah: lutut masuk ke dalam saat napak
  const kz = (hz + az) / 2 - (faults && an.stance ? side * 0.03 : 0)
  const a = footAngle(psi, d, faults)
  const toe = { x: an.x + BODY.foot * Math.cos(a), y: an.h - BODY.foot * Math.sin(a), z: az + side * 0.01 }
  return { limb: { hip: { x: 0, y: hy, z: hz }, knee: { x: kx, y: ky, z: kz }, ankle: { x: an.x, y: an.h, z: az }, toe: { ...toe, y: Math.max(0, toe.y) } }, stance: an.stance }
}

function arm(m: RunFormModel, legPsi: number, side: -1 | 1, shoulder: Vec3, lean: number, faults: boolean): ArmPose {
  // lengan sisi yang sama berlawanan dengan kakinya: kaki kiri mendarat (depan) → lengan kiri di belakang
  const th = deg(-m.armDeg * Math.cos(2 * Math.PI * legPsi) + 4) + lean
  const fe = deg(180 - m.elbowDeg)
  const elbow = { x: shoulder.x + BODY.upperArm * Math.sin(th), y: shoulder.y - BODY.upperArm * Math.cos(th), z: shoulder.z + side * 0.03 }
  const fwd = clamp(Math.sin(th - lean) / Math.sin(deg(Math.max(m.armDeg, 1))), 0, 1)
  const handZ = faults ? side * BODY.shoulderHalf * (0.6 - 0.85 * fwd) : side * BODY.shoulderHalf * (0.75 - 0.2 * fwd)
  const hand = { x: elbow.x + BODY.forearm * Math.sin(th + fe), y: elbow.y - BODY.forearm * Math.cos(th + fe), z: handZ }
  return { shoulder, elbow, hand }
}

/** Pose pelari pada fase φ (pinggul di x = 0, tanah di y = 0). */
export function poseAt(m: RunFormModel, phi: number, faults = false): RunPose {
  const d = derive(m, faults)
  const p = frac(phi)
  const hipY = hipHeight(m, d, p)
  const tilt = pelvisTilt(d, p, faults)
  const L = leg(m, d, p, -1, hipY, tilt, faults)
  const R = leg(m, d, frac(p + 0.5), 1, hipY, tilt, faults)
  const lean = deg(faults ? m.leanDeg * 0.4 : m.leanDeg)
  const sc = { x: BODY.torso * Math.sin(lean), y: hipY + BODY.torso * Math.cos(lean), z: 0 }
  const neck = sc
  const head = { x: sc.x + BODY.neck * Math.sin(lean), y: sc.y + BODY.neck * Math.cos(lean), z: 0 }
  const shL = { x: sc.x, y: sc.y - 0.02, z: -BODY.shoulderHalf }
  const shR = { x: sc.x, y: sc.y - 0.02, z: BODY.shoulderHalf }
  return {
    head,
    neck,
    pelvis: { x: 0, y: hipY, z: 0 },
    left: L.limb,
    right: R.limb,
    leftArm: arm(m, p, -1, shL, lean, faults),
    rightArm: arm(m, frac(p + 0.5), 1, shR, lean, faults),
    stance: { left: L.stance, right: R.stance },
    groundShift: p * 2 * d.stepM,
  }
}

/** Ringkasan angka model untuk ditampilkan. */
export function modelStats(m: RunFormModel) {
  const d = derive(m)
  return {
    cadence: m.cadence,
    stepM: Math.round(d.stepM * 100) / 100,
    contactMs: Math.round(m.contactSec * 1000),
    vertOscCm: Math.round(m.vertOscM * 100),
    flight: d.flight,
  }
}

/** Poin kesalahan umum untuk mode "Contoh salah". */
export const FAULT_NOTES = {
  side: ['Overstriding: kaki dijulurkan jauh di depan badan, mendarat dengan tumit & lutut lurus — mengerem tiap langkah', 'Badan terlalu tegak/condong ke belakang'],
  rear: ['Crossover: telapak napak menyilang garis tengah', 'Pinggul turun ke sisi kaki yang sedang di udara', 'Lutut masuk ke dalam saat napak', 'Tangan menyilang garis tengah badan'],
} as const
