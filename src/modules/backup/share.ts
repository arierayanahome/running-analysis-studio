/**
 * Phase 9C — kirim file cadangan lewat menu share Android (mis. ke Google Drive).
 * Tanpa login/API Google: aplikasi hanya menyerahkan file JSON ke menu share sistem.
 * Aplikasi TIDAK bisa memastikan file benar-benar tersimpan di Drive — hanya bahwa menu share selesai.
 */
import { backupFileName, type BackupFile } from './backup'

/** Setelan: cara cadangan terakhir dibuat ('share' | 'download'). */
export const LAST_BACKUP_VIA_KEY = 'lastBackupVia'
export type BackupVia = 'share' | 'download'
export type ShareOutcome = 'shared' | 'cancelled' | 'needs-tap' | 'unsupported' | 'failed'

/** Bagian `navigator` yang dipakai (bisa diganti di tes). */
export interface ShareNav {
  share?: (data: ShareData) => Promise<void>
  canShare?: (data: ShareData) => boolean
}

/**
 * Chrome Android hanya mau membagikan jenis file tertentu (gambar, video, audio, pdf, csv, txt, html…) — `.json` TIDAK
 * termasuk, sehingga canShare() menolak dan menu share tidak terbuka. Karena itu file cadangan dibagikan sebagai `.txt`
 * (text/plain); isinya tetap JSON yang sama dan Import menerima `.txt` maupun `.json`.
 */
/** File unduhan biasa (Export JSON / cadangan bila share gagal) — tetap `.json`. */
/** Batas ukuran file cadangan yang bisa di-Import JSON (dipakai Export juga). */
export const MAX_BACKUP_BYTES = 200 * 1024 * 1024

/**
 * 0.11.28 (audit 31 Des nomor 7): file cadangan di atas batas impor tidak bisa dipulihkan lewat Import JSON.
 * null = ukuran aman. Teks dipakai Export/Bagikan; tanggal "cadangan terakhir" tidak diperbarui untuk file ini.
 */
export function oversizeNote(size: number, landmarks: boolean): string | null {
  if (size <= MAX_BACKUP_BYTES) return null
  const mb = Math.ceil(size / 1024 / 1024)
  return `File cadangan ${mb} MB melebihi batas Import 200 MB, jadi tidak bisa dipulihkan lewat Import JSON. ${landmarks ? 'Matikan "Sertakan landmark per frame" lalu buat cadangan lagi.' : 'Simpan file ini, tetapi jangan hapus data di HP karena file ini belum bisa dipakai untuk memulihkan.'} Tanggal cadangan terakhir tidak diperbarui.`
}

export function backupJsonFile(data: BackupFile, d = new Date()): File {
  return new File([JSON.stringify(data)], backupFileName(d), { type: 'application/json' })
}

export function backupToFile(data: BackupFile, d = new Date()): File {
  return new File([JSON.stringify(data)], backupFileName(d).replace(/\.json$/, '.txt'), { type: 'text/plain' })
}

/** Browser bisa membagikan file? (Chrome Android: ya; banyak desktop: tidak). */
export function canShareFiles(nav: ShareNav | undefined): boolean {
  if (!nav?.share || !nav.canShare) return false
  try {
    return nav.canShare({ files: [new File(['{}'], 'cek.txt', { type: 'text/plain' })] })
  } catch {
    return false
  }
}

/**
 * Buka menu share untuk file. Hasil:
 * - shared: menu share selesai (pengguna memilih tujuan)
 * - cancelled: pengguna menutup menu share (AbortError)
 * - needs-tap: izin "ketukan pengguna" kedaluwarsa (file besar butuh waktu dibuat) → tekan sekali lagi
 * - unsupported / failed: pakai unduhan biasa
 */
export async function shareFile(nav: ShareNav | undefined, file: File): Promise<ShareOutcome> {
  if (!nav?.share || !nav.canShare) return 'unsupported'
  try {
    if (!nav.canShare({ files: [file] })) return 'unsupported'
  } catch {
    return 'unsupported'
  }
  try {
    await nav.share({ files: [file], title: file.name })
    return 'shared'
  } catch (e) {
    const name = e instanceof Error || (typeof e === 'object' && e !== null && 'name' in e) ? (e as { name: string }).name : ''
    if (name === 'AbortError') return 'cancelled'
    if (name === 'NotAllowedError') return 'needs-tap'
    return 'failed'
  }
}

export function validBackupVia(v: unknown): v is BackupVia {
  return v === 'share' || v === 'download'
}

/** Teks status cadangan terakhir (jujur: "dibagikan" ≠ "tersimpan di Drive"). */
export function lastBackupText(at: number | null | undefined, via: unknown, now: number): string {
  if (!at) return 'Belum pernah dicadangkan dari HP ini.'
  const days = Math.floor((now - at) / 86_400_000)
  const when = days <= 0 ? 'hari ini' : days === 1 ? 'kemarin' : `${days} hari lalu`
  const how = via === 'share' ? 'dibagikan lewat menu share — cek file-nya di Drive/tujuan yang dipilih' : via === 'download' ? 'diunduh ke HP' : 'dibuat'
  return `Cadangan terakhir ${when} (${how}).`
}
