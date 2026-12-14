/**
 * Metrik gambar indikatif untuk Video Quality Check. Semua fungsi murni,
 * bekerja pada frame grayscale kecil (lebar ±80–320 px) agar murah di Android.
 *
 * Catatan: metrik ini INDIKATIF. Ia memberi petunjuk kondisi perekaman, bukan
 * pengukuran fotometrik yang terkalibrasi.
 */

export interface GrayFrame {
  width: number
  height: number
  /** Luma 0–255, baris demi baris. */
  data: Uint8Array
}

/** RGBA -> luma (BT.601). */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): GrayFrame {
  const data = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    data[i] = (rgba[p]! * 77 + rgba[p + 1]! * 150 + rgba[p + 2]! * 29) >> 8
  }
  return { width, height, data }
}

export function meanLuma(f: GrayFrame): number {
  let s = 0
  for (let i = 0; i < f.data.length; i++) s += f.data[i]!
  return f.data.length ? s / f.data.length : 0
}

/**
 * Ketajaman: varians Laplacian 4-tetangga. Nilai rendah = gambar lembut/blur.
 * Bergantung pada resolusi sampel; bandingkan hanya pada lebar sampel yang sama.
 */
export function laplacianVariance(f: GrayFrame): number {
  const { width: w, height: h, data: d } = f
  let n = 0
  let sum = 0
  let sumSq = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const lap = d[i - 1]! + d[i + 1]! + d[i - w]! + d[i + w]! - 4 * d[i]!
      sum += lap
      sumSq += lap * lap
      n++
    }
  }
  if (n === 0) return 0
  const mean = sum / n
  return sumSq / n - mean * mean
}

/** Rata-rata selisih absolut antar dua frame berukuran sama. */
export function meanAbsDiff(a: GrayFrame, b: GrayFrame): number {
  if (a.data.length !== b.data.length) throw new Error('Ukuran frame berbeda')
  let s = 0
  for (let i = 0; i < a.data.length; i++) s += Math.abs(a.data[i]! - b.data[i]!)
  return a.data.length ? s / a.data.length : 0
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN
  const s = [...values].sort((x, y) => x - y)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

export interface DuplicateAnalysis {
  /** 'reliable' bila adegan cukup bergerak untuk membedakan frame duplikat dari frame diam. */
  reliability: 'reliable' | 'static-scene' | 'too-few-frames'
  /** Indeks pasangan (i -> i+1) yang identik/nyaris identik. */
  duplicatePairs: number[]
  duplicateRatio: number
  /** Jarak teratur antar duplikat (mis. 6 untuk 25->30 FPS), null bila tidak teratur. */
  period: number | null
}

/**
 * Deteksi frame duplikat dari deret selisih frame berurutan.
 * Duplikat = selisih jauh di bawah median (≤ 15% median). Relatif terhadap median agar
 * tetap bekerja pada video gelap (selisih antar-frame ikut mengecil).
 */
/**
 * Pasangan bernilai NaN = tidak dapat dinilai (seek tidak berpindah frame); diabaikan
 * dalam median, rasio, dan pencarian pola.
 */
export function analyzeDuplicates(diffs: readonly number[]): DuplicateAnalysis {
  const valid = diffs.filter(Number.isFinite)
  if (valid.length < 12) return { reliability: 'too-few-frames', duplicatePairs: [], duplicateRatio: 0, period: null }
  const med = median(valid)
  if (!(med >= 0.25)) return { reliability: 'static-scene', duplicatePairs: [], duplicateRatio: 0, period: null }
  const threshold = med * 0.15
  const duplicatePairs = diffs.flatMap((d, i) => (Number.isFinite(d) && d <= threshold ? [i] : []))
  const unknown = new Set(diffs.flatMap((d, i) => (Number.isFinite(d) ? [] : [i])))
  const period = findPeriod(duplicatePairs, diffs.length, unknown)
  const duplicateRatio = period ? 1 / period : duplicatePairs.length / valid.length
  return { reliability: 'reliable', duplicatePairs, duplicateRatio, period }
}

/**
 * Cari periode P terkecil (2–12) sehingga duplikat jatuh pada posisi offset + k·P:
 * ≥ 80% posisi yang diharapkan berisi duplikat, dan duplikat di luar pola ≤ 1/3 jumlah yang cocok.
 * Tahan terhadap satu-dua anomali (mis. seek yang mendarat di frame yang sama).
 */
function findPeriod(dups: readonly number[], n: number, unknown: ReadonlySet<number> = new Set()): number | null {
  if (dups.length < 2) return null
  const set = new Set(dups)
  for (let p = 2; p <= 12; p++) {
    for (let off = 0; off < p; off++) {
      let expected = 0
      let hits = 0
      for (let i = off; i < n; i += p) {
        if (unknown.has(i)) continue
        expected++
        if (set.has(i)) hits++
      }
      const extras = dups.length - hits
      if (expected >= 2 && hits / expected >= 0.8 && extras <= Math.max(1, hits / 3)) return p
    }
  }
  return null
}

const STANDARD_RATES = [24, 25, 30, 48, 50, 60, 100, 120, 240]

/** FPS efektif (frame unik per detik). Dibulatkan ke laju standar bila selisih ≤ 3%. */
export function effectiveFps(nominalFps: number, duplicateRatio: number): number {
  const raw = nominalFps * (1 - duplicateRatio)
  const near = STANDARD_RATES.find((r) => Math.abs(raw - r) / r <= 0.03)
  return near ?? Math.round(raw * 10) / 10
}

/**
 * Estimasi pergeseran global (dx, dy) antara dua frame kecil dengan block matching (SAD).
 * Dipakai sebagai indikator kamera bergerak/goyang: pada kamera diam, latar tidak bergeser.
 */
export function estimateShift(a: GrayFrame, b: GrayFrame, maxShift = 6): { dx: number; dy: number; error: number } {
  const { width: w, height: h } = a
  const m = maxShift
  let best = { dx: 0, dy: 0, error: Infinity }
  for (let dy = -m; dy <= m; dy++) {
    for (let dx = -m; dx <= m; dx++) {
      let s = 0
      let n = 0
      for (let y = m; y < h - m; y += 1) {
        const ra = y * w
        const rb = (y + dy) * w + dx
        for (let x = m; x < w - m; x += 1) {
          s += Math.abs(a.data[ra + x]! - b.data[rb + x]!)
          n++
        }
      }
      const err = n ? s / n : Infinity
      // Seri: utamakan pergeseran terkecil.
      if (err < best.error - 1e-9 || (Math.abs(err - best.error) <= 1e-9 && Math.hypot(dx, dy) < Math.hypot(best.dx, best.dy))) {
        best = { dx, dy, error: err }
      }
    }
  }
  return best
}

/** Perkecil frame gray dengan rata-rata blok (faktor bulat). */
export function downscale(f: GrayFrame, factor: number): GrayFrame {
  const w = Math.floor(f.width / factor)
  const h = Math.floor(f.height / factor)
  const data = new Uint8Array(w * h)
  const area = factor * factor
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let yy = 0; yy < factor; yy++) {
        const row = (y * factor + yy) * f.width + x * factor
        for (let xx = 0; xx < factor; xx++) s += f.data[row + xx]!
      }
      data[y * w + x] = s / area
    }
  }
  return { width: w, height: h, data }
}
