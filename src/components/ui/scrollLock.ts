/**
 * 0.11.17: kunci gulir halaman selama ada lembar (BottomSheet) terbuka — memakai penghitung.
 *
 * Sebelumnya tiap lembar menyimpan `body.style.overflow` lama lalu mengembalikannya saat ditutup. Bila dua lembar
 * tertutup dengan urutan terbalik (lembar bawah tertutup lebih dulu, mis. karena datanya berubah, tombol Back, atau
 * pindah halaman saat dua lembar terbuka), lembar terakhir mengembalikan nilai "hidden" → semua halaman tidak bisa
 * digulir sampai aplikasi dibuka ulang. Dengan penghitung, gulir dibuka lagi tepat saat lembar terakhir tertutup.
 */
let count = 0
let saved = ''

/** Kunci gulir; kembalikan fungsi pelepas (aman dipanggil lebih dari sekali). */
export function lockScroll(): () => void {
  if (count++ === 0) {
    saved = document.body.style.overflow === 'hidden' ? '' : document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  let released = false
  return () => {
    if (released) return
    released = true
    count = Math.max(0, count - 1)
    if (count === 0) document.body.style.overflow = saved
  }
}

/** Jaring pengaman: tidak ada lembar terbuka tetapi halaman masih terkunci → buka. */
export function healScrollLock(): void {
  if (count === 0 && document.body.style.overflow === 'hidden') document.body.style.overflow = ''
}

/** Khusus uji. */
export function scrollLockCount(): number {
  return count
}
