/**
 * Paket J: kenapa ada dua angka VO2max dan apa artinya bila berbeda.
 * - VDOT (dari pace): seberapa cepat kamu BISA lari — dipengaruhi effort lari acuan, teknik, panas, rute.
 * - Dari HR: seberapa efisien jantung di pace stabil — dipengaruhi HR maks/istirahat yang dipakai, panas, kafein, sensor.
 * Tanpa skor gabungan. Arti selisih hanya ditulis bila keduanya punya keyakinan minimal sedang.
 */
import type { EffortLevel } from '../insights/predict'

type Conf = 'high' | 'medium' | 'low'

export interface Vo2Explain {
  /** selaras | pace-lebih-rendah | hr-lebih-rendah | satu-saja | kosong */
  kind: 'aligned' | 'pace-lower' | 'hr-lower' | 'single' | 'none'
  /** selisih (HR − VDOT), dibulatkan 1 desimal; null bila salah satu kosong */
  gap: number | null
  /** kalimat untuk ditampilkan */
  text: string
}

/** Selisih ≤ ini dianggap selaras (kedua metode punya galat ± 2–3). */
export const VO2_ALIGNED_GAP = 3

const mid = (r: readonly [number, number] | null | undefined) => (r ? (r[0] + r[1]) / 2 : null)

export function explainVo2(
  vdot: { range: readonly [number, number]; confidence: Conf; basis: { level: EffortLevel } } | null,
  hr: { range: readonly [number, number] | null; confidence: Conf | null },
): Vo2Explain {
  const base = 'VDOT dihitung dari pace lari tercepat yang setara (kemampuan lari), angka HR dari detak jantung di pace stabil (efisiensi jantung).'
  const v = vdot ? mid(vdot.range) : null
  const h = mid(hr.range)
  if (v === null && h === null) return { kind: 'none', gap: null, text: `${base} Keduanya belum bisa dihitung.` }
  if (v === null || h === null) return { kind: 'single', gap: null, text: `${base} Baru satu yang bisa dihitung, jadi belum bisa dibandingkan.` }
  const gap = Math.round((h - v) * 10) / 10
  const abs = Math.abs(gap).toLocaleString('id-ID', { maximumFractionDigits: 1 })
  const sure = vdot!.confidence !== 'low' && hr.confidence !== null && hr.confidence !== 'low'
  if (Math.abs(gap) <= VO2_ALIGNED_GAP) return { kind: 'aligned', gap, text: `${base} Selisihnya ${abs} — masih dalam galat kedua cara, jadi keduanya selaras.` }
  if (!sure) return { kind: gap > 0 ? 'pace-lower' : 'hr-lower', gap, text: `${base} Selisihnya ${abs}, tapi salah satu masih berkeyakinan rendah — tunggu data lebih banyak sebelum menarik arti.` }
  if (gap > 0) {
    const why = vdot!.basis.level === 'hard' ? 'kemampuan lari cepat (ambang & kecepatan) belum mengejar mesin aerobiknya' : 'lari acuan VDOT bukan lari keras, jadi VDOT kemungkinan masih di bawah kemampuan sebenarnya'
    return { kind: 'pace-lower', gap, text: `${base} Angka HR ${abs} lebih tinggi: ${why}.` }
  }
  return { kind: 'hr-lower', gap, text: `${base} VDOT ${abs} lebih tinggi: biasanya HR lebih tinggi dari "normal" (panas, kurang tidur, kafein, sensor) atau HR maks/istirahat yang dipakai belum pas — cek di Profil HR.` }
}
