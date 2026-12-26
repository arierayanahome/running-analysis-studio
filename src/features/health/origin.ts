/**
 * 14Z: dari mana halaman Kesehatan dibuka (Setelan atau Latihan) — untuk tombol kembali & menu bawah yang menyala.
 * Hanya sessionStorage di HP ini; bawaan Latihan.
 */
export type HealthOrigin = 'settings' | 'training'
const KEY = 'ras.healthFrom'

export function setHealthOrigin(o: HealthOrigin): void {
  try {
    sessionStorage.setItem(KEY, o)
  } catch {
    /* mode privat: pakai bawaan */
  }
}

export function healthOrigin(): HealthOrigin {
  try {
    return sessionStorage.getItem(KEY) === 'settings' ? 'settings' : 'training'
  } catch {
    return 'training'
  }
}
