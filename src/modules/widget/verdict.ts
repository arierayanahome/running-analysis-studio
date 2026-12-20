/**
 * 11N: kesimpulan singkat per angka di kartu "Progres" Beranda, supaya tiap baris bisa dibaca sekilas
 * (VO2max & HR rata-rata sudah punya label sendiri). Semua patokan umum pelari amatir — kasar, bukan diagnosis.
 */
import { formatPace } from '../journal'

export type VerdictTone = 'ok' | 'info' | 'warn'
export interface Verdict {
  text: string
  tone: VerdictTone
}

/** Level VDOT (patokan kasar tanpa umur/jenis kelamin — dipakai bila profil tubuh belum diisi). */
export function vdotLevel(v: number): Verdict {
  if (v < 30) return { text: 'Pemula', tone: 'info' }
  if (v < 40) return { text: 'Rekreasi', tone: 'info' }
  if (v < 50) return { text: 'Terlatih', tone: 'ok' }
  if (v < 60) return { text: 'Kompetitif', tone: 'ok' }
  return { text: 'Elite', tone: 'ok' }
}

/** LTHR sebagai % HR maks: makin tinggi, makin lama bisa bertahan di usaha keras. */
export function ltVerdict(ltHr: number | null, maxHr: number | null): Verdict {
  // tanpa HR ambang: jelaskan arti pace-nya
  if (!ltHr || !maxHr || ltHr >= maxHr) return { text: '≈ pace lomba ±1 jam', tone: 'info' }
  const pct = Math.round((ltHr / maxHr) * 100)
  if (pct < 85) return { text: `${pct}% HR maks · bisa dinaikkan`, tone: 'info' }
  if (pct < 90) return { text: `${pct}% HR maks · terlatih`, tone: 'ok' }
  return { text: `${pct}% HR maks · sangat terlatih`, tone: 'ok' }
}

/** Cadence rata-rata (spm). Ideal tergantung tinggi badan & pace; ini patokan umum. */
export function cadVerdict(spm: number): Verdict {
  if (spm < 160) return { text: 'Rendah', tone: 'warn' }
  if (spm < 170) return { text: 'Cukup', tone: 'info' }
  if (spm <= 180) return { text: 'Baik', tone: 'ok' }
  return { text: 'Tinggi', tone: 'ok' }
}

/** HR di pace easy: idealnya Z1–Z2. Zona 1..5. */
export function easyHrVerdict(zone: number | null, label: string | null): Verdict | null {
  if (!zone || !label) return null
  return zone <= 2 ? { text: `${label} · pas`, tone: 'ok' } : { text: `${label} · pace easy kecepatan`, tone: 'warn' }
}

/** Prediksi 5K vs target lomba; tanpa target → pace setara per km. */
export function pred5kVerdict(sec: number, target: number | null): Verdict {
  if (target) {
    const gap = Math.round(sec - target)
    if (gap <= 0) return { text: 'Sesuai target', tone: 'ok' }
    const m = Math.floor(gap / 60)
    const s = String(gap % 60).padStart(2, '0')
    return { text: `Kurang ${m}:${s} dari target`, tone: 'warn' }
  }
  return { text: `≈ ${formatPace(Math.round(sec / 5))}/km`, tone: 'info' }
}
