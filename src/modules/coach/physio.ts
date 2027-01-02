/**
 * v0.10.55: bagian `fisiologi` konteks Tanya AI — angka yang sama dengan kartu Profil fisiologis
 * (VDOT, VO2max dari HR & dari jam, HR maks/istirahat, LTHR, zona HR, pace latihan).
 * Profil tubuh (umur, tanggal lahir, jenis kelamin) tidak dibaca, jadi kategori VO2max per umur tidak ikut.
 */
import { paceAt, ZONE_LABEL, ZONE_METHOD_LABEL, type HrMax, type HrVo2Estimate, type LthrEstimate, type RestHr, type VdotEstimate, type ZeppLt, type Zones } from '../physio'
import { clock } from '../../lib/format'

export interface PhysioFacts {
  vdot: VdotEstimate | null
  hrVo2: HrVo2Estimate | null
  zeppVo2: number | null
  maxHr: HrMax
  restHr: RestHr
  lthr: LthrEstimate | null
  lthrSource: 'zepp' | 'app'
  zones: Zones | null
  zeppLt: ZeppLt | null
}

const CONF: Record<string, string> = { high: 'tinggi', medium: 'sedang', low: 'rendah' }
const r1 = (v: number) => Math.round(v * 10) / 10

const band = (fast: number, slow: number) => `${clock(fast)}–${clock(slow)}/km`

/** Fraksi kecepatan VDOT (rumus Daniels, perkiraan): [cepat, lambat]. */
export const VDOT_PACE_FRACS = { easy: [0.7, 0.62], marathon: [0.84, 0.8], threshold: [0.89, 0.86], interval: [1.0, 0.975], repetisi: [1.07, 1.04] } as const

export function physioOut(p: PhysioFacts) {
  const v = p.vdot
  const z = p.zones
  return {
    catatan:
      'Semua angka perkiraan aplikasi dari data di HP (lari 6 minggu terakhir, HR, check-in), kecuali yang bersumber "isian"/"jam". ' +
      'VDOT dari pace usaha terbaik; VO2max dari HR dari lari santai stabil — dua cara berbeda, wajar tidak sama. Umur & jenis kelamin tidak dikirim, jadi tidak ada kategori VO2max per umur.',
    vdot: v
      ? {
          nilai: r1(v.value),
          rentang: [r1(v.range[0]), r1(v.range[1])],
          confidence: CONF[v.confidence],
          dasar: { tanggal: v.basis.date, km: r1(v.basis.km), waktu: clock(v.basis.timeSec), jenis: v.basis.kind === 'segment' ? 'segmen tercepat di dalam lari' : 'satu lari utuh' },
          catatan: v.notes,
          pace_latihan_perkiraan: Object.fromEntries(Object.entries(VDOT_PACE_FRACS).map(([k, [f, s]]) => [k, band(paceAt(v.value, f), paceAt(v.value, s))])),
        }
      : { nilai: null, alasan: 'Belum ada lari 12–150 menit dalam 6 minggu terakhir.' },
    vo2max_dari_hr: p.hrVo2 && p.hrVo2.value !== null
      ? { nilai_ml_kg_mnt: r1(p.hrVo2.value), rentang: p.hrVo2.range ? [r1(p.hrVo2.range[0]), r1(p.hrVo2.range[1])] : null, confidence: p.hrVo2.confidence ? CONF[p.hrVo2.confidence] : null, dari_lari: p.hrVo2.runs, catatan: p.hrVo2.notes }
      : { nilai_ml_kg_mnt: null, alasan: p.hrVo2?.missing ?? 'Tidak ada rekaman HR 6 minggu terakhir.' },
    vo2max_jam_zepp: p.zeppVo2,
    hr_maks: { nilai: p.maxHr.value, sumber: p.maxHr.source === 'manual' ? 'isian' : p.maxHr.source === 'observed' ? 'tertinggi tercatat di lari' : p.maxHr.source === 'estimated' ? 'perkiraan dari HR lari biasa' : p.maxHr.source === 'age' ? 'perkiraan kasar (belum diisi)' : null },
    hr_istirahat: { nilai: p.restHr.value, sumber: p.restHr.source === 'manual' ? 'isian' : p.restHr.source === 'checkin' ? 'median RHR check-in pagi' : null },
    hr_cadangan: p.maxHr.value && p.restHr.value && p.maxHr.value - p.restHr.value >= 40 ? p.maxHr.value - p.restHr.value : null,
    lthr: p.lthr && p.lthr.value
      ? {
          nilai: p.lthr.value,
          sumber: p.lthrSource === 'zepp' ? 'jam (Zepp)' : p.lthr.source === 'test' ? 'tes 30 menit' : 'perkiraan dari lari',
          confidence: CONF[p.lthr.confidence],
          pace_ambang: p.lthr.basis?.paceSec ? `${clock(p.lthr.basis.paceSec)}/km` : null,
        }
      : null,
    ambang_laktat_zepp: p.zeppLt ? { hr: p.zeppLt.hr, pace: p.zeppLt.paceSec ? `${clock(p.zeppLt.paceSec)}/km` : null, tanggal: p.zeppLt.date } : null,
    zona_hr: z
      ? {
          metode: ZONE_METHOD_LABEL[z.method],
          zona: ZONE_LABEL.map((nama, i) => ({ nama, dari_bpm: i === 0 ? null : z.bounds[i - 1], sampai_bpm: i < 4 ? z.bounds[i]! - 1 : p.maxHr.value })),
        }
      : null,
  }
}
