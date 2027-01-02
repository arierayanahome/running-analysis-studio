/**
 * 0.11.45: foto profil untuk lingkaran nama. Dipotong persegi & dikecilkan ke JPEG 256 px sebelum disimpan, jadi foto
 * asli dan metadatanya (lokasi, kamera) tidak ikut tersimpan. Hanya di perangkat + file cadangan.
 */
export const PROFILE_PHOTO_KEY = 'profilePhoto'
export const PHOTO_PX = 256
export const PHOTO_MAX_CHARS = 200_000
export const PHOTO_MAX_ZOOM = 4

/** Hanya JPEG base64 (bukan SVG/HTML/URL luar). */
export const validPhoto = (v: unknown): v is string => typeof v === 'string' && v.length <= PHOTO_MAX_CHARS && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)

export interface PhotoView {
  /** 1 = sisi pendek foto memenuhi lingkaran */
  zoom: number
  /** titik tengah potongan, piksel foto */
  cx: number
  cy: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Potongan persegi di piksel foto; selalu di dalam foto. */
export function photoCrop(w: number, h: number, v: PhotoView): { x: number; y: number; size: number } {
  const size = Math.min(w, h) / clamp(v.zoom, 1, PHOTO_MAX_ZOOM)
  return { x: clamp(v.cx - size / 2, 0, w - size), y: clamp(v.cy - size / 2, 0, h - size), size }
}

/** Geser `dx`,`dy` piksel layar di pratinjau selebar `view`; titik tengah tetap di batas foto. */
export function panPhoto(w: number, h: number, v: PhotoView, dx: number, dy: number, view: number): PhotoView {
  const c = photoCrop(w, h, v)
  const k = c.size / view
  const n = photoCrop(w, h, { ...v, cx: c.x + c.size / 2 - dx * k, cy: c.y + c.size / 2 - dy * k })
  return { ...v, cx: n.x + n.size / 2, cy: n.y + n.size / 2 }
}
