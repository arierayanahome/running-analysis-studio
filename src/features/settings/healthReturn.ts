/**
 * Lari yang dibuka dari Setelan › Cek kesehatan data membawa penanda di alamat (#runs/<id>/health).
 * Tombol kembali & "Hapus lari" lalu pulang ke kartu itu dalam keadaan terbuka (bukan ke Riwayat lari).
 */
import { navigate } from '../../app/router'

export const FROM_HEALTH = 'health'
const KEY = 'ras.openHealth'

export function backToHealth(): void {
  try {
    sessionStorage.setItem(KEY, '1')
  } catch {
    /* mode privat: kartu tetap tertutup */
  }
  navigate('settings')
}

/** Dibaca sekali saat kartu dimuat: true bila baru kembali dari lari yang dibuka lewat kartu ini. */
export function takeOpenHealth(): boolean {
  try {
    const v = sessionStorage.getItem(KEY) === '1'
    sessionStorage.removeItem(KEY)
    return v
  } catch {
    return false
  }
}
