/**
 * Geometri 2D di ruang PIKSEL (bukan koordinat ternormalisasi), agar sudut tidak
 * terdistorsi oleh rasio aspek video. Sumbu y gambar mengarah ke BAWAH.
 * Semua fungsi mengembalikan null bila titik tidak tersedia/degenerate — tidak ditebak.
 */

export interface Vec {
  x: number
  y: number
}

const DEG = 180 / Math.PI
const EPS = 1e-6

const ok1 = (v: Vec | null | undefined): v is Vec => v != null && Number.isFinite(v.x) && Number.isFinite(v.y)

export const dist = (a: Vec, b: Vec) => Math.hypot(b.x - a.x, b.y - a.y)

export function midpoint(a: Vec | null, b: Vec | null): Vec | null {
  if (ok1(a) && ok1(b)) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  return ok1(a) ? a : ok1(b) ? b : null
}

/** Sudut dalam di titik b (derajat, 0–180) antara segmen b→a dan b→c. */
export function angleAt(a: Vec | null, b: Vec | null, c: Vec | null): number | null {
  if (!ok1(a) || !ok1(b) || !ok1(c)) return null
  const ux = a.x - b.x
  const uy = a.y - b.y
  const vx = c.x - b.x
  const vy = c.y - b.y
  const nu = Math.hypot(ux, uy)
  const nv = Math.hypot(vx, vy)
  if (nu < EPS || nv < EPS) return null
  const cos = Math.min(1, Math.max(-1, (ux * vx + uy * vy) / (nu * nv)))
  return Math.acos(cos) * DEG
}

/** Fleksi sendi = 180° − sudut dalam (0 = lurus). */
export function flexion(a: Vec | null, b: Vec | null, c: Vec | null): number | null {
  const ang = angleAt(a, b, c)
  return ang === null ? null : 180 - ang
}

/**
 * Sudut vektor from→to terhadap vertikal ATAS gambar (derajat, −180..180).
 * Positif = ujung `to` berada di depan (arah lari `dir`: +1 ke kanan gambar, −1 ke kiri).
 * Contoh: condong batang tubuh = angleFromUp(pinggul, bahu, dir).
 */
export function angleFromUp(from: Vec | null, to: Vec | null, dir: number): number | null {
  if (!ok1(from) || !ok1(to)) return null
  const dx = (to.x - from.x) * dir
  const dy = to.y - from.y
  if (Math.hypot(dx, dy) < EPS) return null
  return Math.atan2(dx, -dy) * DEG
}

/** Sudut vektor from→to terhadap vertikal BAWAH gambar. Positif = `to` di depan `from`. */
export function angleFromDown(from: Vec | null, to: Vec | null, dir: number): number | null {
  if (!ok1(from) || !ok1(to)) return null
  const dx = (to.x - from.x) * dir
  const dy = to.y - from.y
  if (Math.hypot(dx, dy) < EPS) return null
  return Math.atan2(dx, dy) * DEG
}

/**
 * Sudut garis a→b terhadap horizontal gambar, dinormalisasi ke −90..90.
 * Positif = titik b lebih TINGGI (y lebih kecil) daripada a bila dibaca kiri→kanan.
 */
export function lineTilt(a: Vec | null, b: Vec | null): number | null {
  if (!ok1(a) || !ok1(b)) return null
  let dx = b.x - a.x
  let dy = b.y - a.y
  if (Math.hypot(dx, dy) < EPS) return null
  if (dx < 0) {
    dx = -dx
    dy = -dy
  }
  return Math.atan2(-dy, dx) * DEG
}
