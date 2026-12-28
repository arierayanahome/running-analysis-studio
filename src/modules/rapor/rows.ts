/** 13B — baris rapor (dipakai kartu di aplikasi dan gambar PNG supaya isinya sama). */
import { CONFIDENCE_LABEL, type Confidence, type LoadStatus } from '../streams/monthly'
import type { Rapor } from './rapor'

export interface RaporRow {
  id: string
  label: string
  /** "—" bila tidak diketahui */
  value: string
  note?: string
  confidence?: Confidence
}

export interface RaporSection {
  id: 'run' | 'consistency' | 'challenges' | 'fitness' | 'races' | 'other' | 'shoes' | 'health'
  title: string
  rows: RaporRow[]
}

const DASH = '—'
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const raporDay = (d: string) => `${Number(d.slice(8, 10))} ${SHORT[Number(d.slice(5, 7)) - 1]}`
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const km = (v: number) => `${n1(v)} km`
export function clock(sec: number): string {
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}
export function hours(sec: number): string {
  const m = Math.round(sec / 60)
  return m >= 60 ? `${Math.floor(m / 60)} j ${m % 60} m` : `${m} m`
}
const signed = (sec: number) => `${sec > 0 ? '+' : sec < 0 ? '−' : '±'}${clock(Math.abs(sec))}`

const LOAD: Record<LoadStatus, string> = { down: 'turun', stable: 'stabil', up: 'naik bertahap', spike: 'naik tajam' }
const aerobicText = (v: Rapor['aerobic']['verdict']) => (v === 'better' ? 'Tampak membaik' : v === 'worse' ? 'Tampak menurun' : v === 'mixed' ? 'Belum jelas' : 'Data belum cukup')

export const confidenceText = (c: Confidence) => `keyakinan ${CONFIDENCE_LABEL[c].toLowerCase()}`

/**
 * forImage: untuk PNG — perkiraan berkeyakinan rendah tidak ikut, baris kosong dibuang.
 * health: sertakan bagian kesehatan.
 */
export function raporSections(r: Rapor, o: { health: boolean; forImage?: boolean }): RaporSection[] {
  const img = o.forImage === true
  const out: RaporSection[] = []

  const loadNote = r.load.status && r.load.pct !== null ? `${r.load.pct > 0 ? '+' : ''}${r.load.pct}% vs ${r.load.baseMonths ?? 3} bulan sebelumnya · ${LOAD[r.load.status]}` : 'Belum bisa dibandingkan'
  out.push({
    id: 'run',
    title: 'Lari',
    rows: [
      { id: 'km', label: 'Total jarak', value: r.run.count ? km(r.run.km) : DASH, note: `${r.run.count} lari` },
      { id: 'time', label: 'Waktu bergerak', value: r.run.movingSec ? hours(r.run.movingSec) : DASH },
      { id: 'long', label: 'Lari terjauh', value: r.run.longestKm ? km(r.run.longestKm) : DASH },
      { id: 'week', label: 'Rata-rata per minggu', value: r.run.count ? km(r.run.kmPerWeek) : DASH, note: loadNote, confidence: r.load.status ? r.load.confidence : undefined },
    ],
  })

  const c = r.consistency
  const cons: RaporRow[] = [
    { id: 'weeks', label: `Minggu ≥ ${c.target} hari lari`, value: c.weeks ? `${c.weeksHit} dari ${c.weeks}` : DASH },
    { id: 'streak', label: r.partial ? 'Beruntun s.d. hari ini' : 'Beruntun s.d. akhir bulan', value: `${c.streak} minggu` },
  ]
  if (r.program) {
    cons.push({ id: 'sessions', label: 'Sesi program selesai', value: r.program.counted ? `${r.program.done} dari ${r.program.counted}` : DASH })
    cons.push({ id: 'discipline', label: 'Skor disiplin rata-rata', value: r.program.discipline !== null ? `${r.program.discipline}/100` : DASH, note: 'Rata-rata minggu program di bulan ini' })
  }
  out.push({ id: 'consistency', title: 'Konsistensi', rows: cons })
  if (r.challenges?.length) out.push({ id: 'challenges', title: 'Tantangan', rows: r.challenges.map((c, i) => ({ id: `ch-${i}`, label: c.title, value: c.status, note: img ? undefined : c.line })) })

  const fit: RaporRow[] = []
  const v = r.fitness.vdot
  const p = r.fitness.p5
  const showV = v.end !== null && v.confidence !== null && !(img && v.confidence === 'low')
  const showP = p.end !== null && p.confidence !== null && !(img && p.confidence === 'low')
  if (showV) fit.push({ id: 'vdot', label: 'VDOT', value: v.start !== null && v.start !== v.end ? `${n1(v.start)} → ${n1(v.end!)}` : n1(v.end!), confidence: v.confidence! })
  else if (!img) fit.push({ id: 'vdot', label: 'VDOT', value: DASH, note: 'Butuh lari usaha keras ≥ 12 menit' })
  if (showP) fit.push({ id: 'p5', label: 'Prediksi 5K', value: p.start !== null && p.start !== p.end ? `${clock(p.start)} → ${clock(p.end!)}` : clock(p.end!), confidence: p.confidence! })
  else if (!img) fit.push({ id: 'p5', label: 'Prediksi 5K', value: DASH })
  if (!(img && (r.aerobic.verdict === null || r.aerobic.confidence === 'low')))
    fit.push({ id: 'aerobic', label: 'Efisiensi aerobik', value: aerobicText(r.aerobic.verdict), confidence: r.aerobic.verdict === null ? undefined : r.aerobic.confidence })
  if (r.watch) {
    const w = r.watch
    const parts = [w.vo2 && `VO2max ${n1(w.vo2[0])} → ${n1(w.vo2[1])}`, w.ltHr && `LT ${w.ltHr[0]} → ${w.ltHr[1]} bpm`, w.ltPace && `${clock(w.ltPace[0])} → ${clock(w.ltPace[1])} /km`].filter(Boolean)
    if (parts.length) fit.push({ id: 'watch', label: 'Dari jam (Zepp)', value: parts.join(' · '), note: img ? undefined : 'Angka yang kamu isi dari jam, awal vs akhir bulan' })
  }
  if (fit.length) out.push({ id: 'fitness', title: 'Kebugaran', rows: fit })

  if (r.races.length)
    out.push({
      id: 'races',
      title: 'Lomba',
      rows: r.races.map((x, i) => ({
        id: `race-${i}`,
        label: `${x.name} · ${raporDay(x.date)}`,
        value: x.timeSec !== null ? clock(x.timeSec) : DASH,
        note: x.timeSec === null ? 'Belum ada lari yang cocok' : x.vsTargetSec !== null ? `${signed(x.vsTargetSec)} dari target ${clock(x.targetSec!)}` : 'Tanpa target',
      })),
    })

  const other: RaporRow[] = [
    { id: 'strength', label: 'Sesi strength', value: String(r.other.strength) },
    { id: 'cross', label: 'Badminton', value: String(r.other.cross), note: r.other.crossMin ? `${hours(r.other.crossMin * 60)} tercatat` : undefined },
  ]
  out.push({ id: 'other', title: 'Latihan lain', rows: img ? other.filter((x) => x.value !== '0') : other })

  if (r.shoes.length) out.push({ id: 'shoes', title: 'Sepatu', rows: r.shoes.slice(0, img ? 3 : 10).map((s, i) => ({ id: `shoe-${i}`, label: s.name, value: km(s.km) })) })

  if (o.health) {
    const h = r.health
    out.push({
      id: 'health',
      title: 'Kesehatan',
      rows: [
        { id: 'days', label: 'Hari check-in', value: String(h.days) },
        { id: 'sleep', label: 'Tidur rata-rata', value: h.sleepHours !== null ? `${n1(h.sleepHours)} jam` : DASH },
        { id: 'rhr', label: 'RHR rata-rata', value: h.rhr !== null ? `${h.rhr} bpm` : DASH },
        { id: 'hrv', label: 'HRV rata-rata', value: h.hrv !== null ? `${h.hrv} ms` : DASH },
      ],
    })
  }
  return img ? out.filter((s) => s.rows.length) : out
}
