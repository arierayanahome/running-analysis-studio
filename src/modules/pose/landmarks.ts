/**
 * Definisi 33 landmark MediaPipe Pose dan format penyimpanannya.
 *
 * Format: Float32Array panjang 33 × 5 = [x, y, z, visibility, presence] per landmark.
 * x, y ternormalisasi terhadap lebar/tinggi frame (0–1, bisa sedikit di luar bila
 * titik berada di luar gambar). z relatif terhadap pinggul (skala ≈ x), hanya
 * perkiraan kedalaman — BUKAN data 3D yang andal (keterbatasan 2D, §5.2).
 */

export const LANDMARK_COUNT = 33
export const LANDMARK_STRIDE = 5
export const LANDMARK_FLOATS = LANDMARK_COUNT * LANDMARK_STRIDE

export const L = {
  nose: 0,
  leftEyeInner: 1,
  leftEye: 2,
  leftEyeOuter: 3,
  rightEyeInner: 4,
  rightEye: 5,
  rightEyeOuter: 6,
  leftEar: 7,
  rightEar: 8,
  mouthLeft: 9,
  mouthRight: 10,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftPinky: 17,
  rightPinky: 18,
  leftIndex: 19,
  rightIndex: 20,
  leftThumb: 21,
  rightThumb: 22,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFootIndex: 31,
  rightFootIndex: 32,
} as const

/** Pasangan garis skeleton (sama dengan PoseLandmarker.POSE_CONNECTIONS). */
export const POSE_CONNECTIONS: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10],
  [11, 12], [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],
  [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28],
  [27, 29], [28, 30], [29, 31], [30, 32], [27, 31], [28, 32],
]

/** Titik kunci analisis lari per sisi tubuh: bahu, pinggul, lutut, pergelangan kaki, tumit, ujung kaki. */
export const SIDE_KEYPOINTS = {
  left: [L.leftShoulder, L.leftHip, L.leftKnee, L.leftAnkle, L.leftHeel, L.leftFootIndex],
  right: [L.rightShoulder, L.rightHip, L.rightKnee, L.rightAnkle, L.rightHeel, L.rightFootIndex],
} as const

export interface LandmarkPoint {
  x: number
  y: number
  z: number
  visibility: number
  presence: number
}

export function point(data: Float32Array, i: number): LandmarkPoint {
  const o = i * LANDMARK_STRIDE
  return { x: data[o]!, y: data[o + 1]!, z: data[o + 2]!, visibility: data[o + 3]!, presence: data[o + 4]! }
}

/** Kemas hasil MediaPipe ke Float32Array. Nilai yang tidak tersedia = NaN (bukan ditebak). */
export function encodeLandmarks(
  points: readonly { x: number; y: number; z: number; visibility?: number; presence?: number }[],
): Float32Array {
  const out = new Float32Array(LANDMARK_FLOATS).fill(Number.NaN)
  for (let i = 0; i < Math.min(points.length, LANDMARK_COUNT); i++) {
    const p = points[i]!
    const o = i * LANDMARK_STRIDE
    out[o] = p.x
    out[o + 1] = p.y
    out[o + 2] = p.z
    out[o + 3] = p.visibility ?? Number.NaN
    out[o + 4] = p.presence ?? Number.NaN
  }
  return out
}
