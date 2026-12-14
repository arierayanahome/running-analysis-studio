/** Statistik sederhana. Nilai non-finite diabaikan. */

export const finite = (xs: readonly (number | null | undefined)[]): number[] =>
  xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x))

export function quantile(xs: readonly number[], q: number): number | null {
  const v = finite(xs).sort((a, b) => a - b)
  if (!v.length) return null
  const pos = (v.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return v[lo]! + (v[hi]! - v[lo]!) * (pos - lo)
}

export const median = (xs: readonly number[]) => quantile(xs, 0.5)

export function mean(xs: readonly number[]): number | null {
  const v = finite(xs)
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}

/** Simpangan baku sampel (n−1). null bila < 2 nilai. */
export function sd(xs: readonly number[]): number | null {
  const v = finite(xs)
  if (v.length < 2) return null
  const m = v.reduce((a, b) => a + b, 0) / v.length
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1))
}

/** Koefisien variasi (%). */
export function cv(xs: readonly number[]): number | null {
  const m = mean(xs)
  const s = sd(xs)
  return m === null || s === null || Math.abs(m) < 1e-9 ? null : (s / Math.abs(m)) * 100
}

/** Indeks simetri |L−R| / rata-rata(L,R) × 100. */
export function symmetryIndex(left: number | null, right: number | null): number | null {
  if (left === null || right === null) return null
  const m = (Math.abs(left) + Math.abs(right)) / 2
  return m < 1e-9 ? null : (Math.abs(left - right) / m) * 100
}
