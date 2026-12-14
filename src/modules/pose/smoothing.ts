/**
 * One Euro Filter (Casiez dkk., 2012) untuk menghaluskan getaran landmark SAAT DITAMPILKAN.
 * Data mentah tetap disimpan apa adanya; penghalusan tidak menciptakan data baru.
 */
import { LANDMARK_COUNT, LANDMARK_STRIDE } from './landmarks'

export interface OneEuroParams {
  minCutoff: number
  beta: number
  dCutoff: number
}

/** Diset untuk gerak lari cepat pada koordinat ternormalisasi (0–1). */
export const DEFAULT_SMOOTHING: OneEuroParams = { minCutoff: 2.0, beta: 0.3, dCutoff: 1.0 }

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff)
  return 1 / (1 + tau / dt)
}

export class OneEuro {
  private x: number | null = null
  private dx = 0
  private t: number | null = null
  private readonly p: OneEuroParams
  constructor(p: OneEuroParams) {
    this.p = p
  }

  reset() {
    this.x = null
    this.t = null
    this.dx = 0
  }

  filter(value: number, t: number): number {
    if (this.x === null || this.t === null || t <= this.t) {
      this.x = value
      this.t = t
      return value
    }
    const dt = t - this.t
    const dValue = (value - this.x) / dt
    this.dx += alpha(this.p.dCutoff, dt) * (dValue - this.dx)
    const cutoff = this.p.minCutoff + this.p.beta * Math.abs(this.dx)
    this.x += alpha(cutoff, dt) * (value - this.x)
    this.t = t
    return this.x
  }
}

export interface TimedLandmarks {
  timestamp: number
  data: Float32Array | null
}

/**
 * Haluskan x,y seluruh landmark sepanjang urutan frame. Filter di-reset bila ada celah
 * (frame tanpa pose atau jeda > maxGapSec) agar tidak "menyeret" titik melintasi celah.
 * Mengembalikan array baru; input tidak diubah.
 */
export function smoothSequence(
  frames: readonly TimedLandmarks[],
  params: OneEuroParams = DEFAULT_SMOOTHING,
  maxGapSec = 0.15,
): (Float32Array | null)[] {
  const filters = Array.from({ length: LANDMARK_COUNT * 2 }, () => new OneEuro(params))
  let lastT: number | null = null
  return frames.map((f) => {
    if (!f.data) {
      lastT = null
      return null
    }
    if (lastT === null || f.timestamp - lastT > maxGapSec) filters.forEach((fl) => fl.reset())
    lastT = f.timestamp
    const out = f.data.slice()
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      const o = i * LANDMARK_STRIDE
      if (Number.isFinite(out[o]!)) out[o] = filters[i * 2]!.filter(out[o]!, f.timestamp)
      if (Number.isFinite(out[o + 1]!)) out[o + 1] = filters[i * 2 + 1]!.filter(out[o + 1]!, f.timestamp)
    }
    return out
  })
}
