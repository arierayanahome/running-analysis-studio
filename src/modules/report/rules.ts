/**
 * Aturan temuan laporan (Phase 5, keputusan A2).
 *
 * - Hanya metrik ber-confidence High/Medium dengan nilai yang diketahui.
 * - Dasar temuan: RELATIF (kiri vs kanan, konsistensi) atau KISARAN UMUM terdokumentasi
 *   (docs/REPORT.md). Kalimat memakai "di luar/di dalam kisaran umum", bukan "salah/ideal".
 * - Tidak ada skor keseluruhan dan tidak ada diagnosis cedera.
 * - Tanpa temuan perbaikan, drill hanya ditawarkan sebagai pemeliharaan opsional;
 *   tanpa data memadai, tidak ada drill sama sekali.
 */
import type { ConfidenceLevel } from '../storage/types'
import { DRILL_ORDER, DRILLS } from './drills'
import type { DrillId, DrillRecommendation, Finding, ReportFindings, ReportMetric } from './types'

/** Kisaran & ambang (lihat docs/REPORT.md untuk dasar dan keterbatasannya). */
export const RANGES = {
  trunkLean: { min: 2, max: 12 }, // °, condong ke depan
  cadenceFarBelow: 150, // spm
  cadenceCommon: { min: 160, max: 200 },
  footPositionIc: 30, // % tungkai di depan panggul
  tibiaAngleIc: 10, // ° pergelangan kaki di depan lutut
  armCrossover: 10, // % lebar bahu melewati garis tengah
  pelvicDrop: 8, // °
  stepCvHigh: 6, // %
  stepCvGood: 3, // %
  symmetryIndexHigh: 10, // %
  symmetryIndexGood: 4, // %
  kneeDiff: 8, // °
  armSwingDiff: 15, // °
  pelvicDropDiff: 3, // °
} as const

const USABLE: ConfidenceLevel[] = ['high', 'medium']
const usable = (m: ReportMetric | undefined): m is ReportMetric & { value: number } =>
  !!m && m.value !== null && Number.isFinite(m.value) && USABLE.includes(m.confidence)

const fmt = (v: number, d = 0) =>
  v.toLocaleString('id-ID', {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  })
const sideName = (s: 'left' | 'right') => (s === 'left' ? 'kiri' : 'kanan')
const worst = (ms: ReportMetric[]): 'high' | 'medium' => (ms.some((m) => m.confidence !== 'high') ? 'medium' : 'high')

/** Selisih dianggap bermakna bila melebihi ambang DAN variasi gabungan kedua sisi. */
function exceeds(diff: number, threshold: number, a: ReportMetric, b: ReportMetric): boolean {
  const combined = Math.hypot(a.variation ?? 0, b.variation ?? 0)
  return Math.abs(diff) > Math.max(threshold, combined)
}

export function generateFindings(metrics: readonly ReportMetric[]): ReportFindings {
  const by = new Map(metrics.map((m) => [m.key, m]))
  const get = (k: string) => {
    const m = by.get(k)
    return usable(m) ? m : undefined
  }
  /**
   * Hanya High. Dipakai untuk metrik yang rawan artefak: CV waktu langkah (resolusi
   * frame < 50 fps menggelembungkan CV) dan selisih sudut kiri–kanan (tampak samping:
   * tungkai/lengan jauh tertutup; mesin membatasinya ke Medium).
   */
  const getHigh = (k: string) => {
    const m = get(k)
    return m && m.confidence === 'high' ? m : undefined
  }
  const pair = (base: string) => ({
    left: get(`${base}-left`),
    right: get(`${base}-right`),
  })
  const strengths: Finding[] = []
  const improvements: Finding[] = []
  const usableMetrics = metrics.filter(usable).length

  const add = (f: Omit<Finding, 'confidence'>, ms: ReportMetric[]) =>
    (f.kind === 'strength' ? strengths : improvements).push({
      ...f,
      confidence: worst(ms),
    })

  // ── Postur: condong batang tubuh (kisaran umum ±2–12° ke depan) ──
  const trunk = get('trunk-lean')
  if (trunk) {
    const { min, max } = RANGES.trunkLean
    if (trunk.value < min)
      add(
        {
          id: 'trunk-lean-upright',
          kind: 'improvement',
          basis: 'reference',
          category: 'posture',
          title: 'Batang tubuh cenderung tegak/ke belakang',
          detail: `Condong batang tubuh ${fmt(trunk.value, 1)}°, di bawah kisaran umum ${min}–${max}° ke depan.`,
          metricKeys: [trunk.key],
          drills: ['wall-running', 'marching', 'a-skip'],
        },
        [trunk],
      )
    else if (trunk.value > max)
      add(
        {
          id: 'trunk-lean-forward',
          kind: 'improvement',
          basis: 'reference',
          category: 'posture',
          title: 'Batang tubuh condong ke depan cukup besar',
          detail: `Condong batang tubuh ${fmt(trunk.value, 1)}°, di atas kisaran umum ${min}–${max}°. Periksa apakah condong berasal dari pinggang (menekuk) atau dari pergelangan kaki.`,
          metricKeys: [trunk.key],
          drills: ['wall-running', 'marching', 'high-knees'],
        },
        [trunk],
      )
    else
      add(
        {
          id: 'trunk-lean-ok',
          kind: 'strength',
          basis: 'reference',
          category: 'posture',
          title: 'Condong batang tubuh dalam kisaran umum',
          detail: `${fmt(trunk.value, 1)}° ke depan (kisaran umum ${min}–${max}°).`,
          metricKeys: [trunk.key],
          drills: [],
        },
        [trunk],
      )
  }

  // ── Cadence ──
  const cad = get('cadence')
  if (cad) {
    if (cad.value < RANGES.cadenceFarBelow)
      add(
        {
          id: 'cadence-low',
          kind: 'improvement',
          basis: 'reference',
          category: 'running-metrics',
          title: 'Cadence jauh di bawah kisaran umum',
          detail: `Cadence ±${fmt(cad.value)} spm, jauh di bawah kisaran umum pelari (${RANGES.cadenceCommon.min}–${RANGES.cadenceCommon.max} spm). Cadence dipengaruhi kecepatan dan tinggi badan; bandingkan di pace yang sama.`,
          metricKeys: [cad.key],
          drills: ['cadence-drill', 'ankling', 'high-knees'],
        },
        [cad],
      )
    else if (cad.value >= RANGES.cadenceCommon.min && cad.value <= RANGES.cadenceCommon.max)
      add(
        {
          id: 'cadence-ok',
          kind: 'strength',
          basis: 'reference',
          category: 'running-metrics',
          title: 'Cadence dalam kisaran umum',
          detail: `±${fmt(cad.value)} spm (kisaran umum ${RANGES.cadenceCommon.min}–${RANGES.cadenceCommon.max} spm). Bukan target yang sama untuk semua pelari.`,
          metricKeys: [cad.key],
          drills: [],
        },
        [cad],
      )
  }

  // ── Posisi kaki saat initial contact (overstride) ──
  const foot = pair('foot-position-ic')
  const tibia = pair('tibia-angle-ic')
  const over: string[] = []
  const overMs: ReportMetric[] = []
  const nearMs: ReportMetric[] = []
  for (const side of ['left', 'right'] as const) {
    const f = foot[side]
    const t = tibia[side]
    const reasons: string[] = []
    if (f && f.value > RANGES.footPositionIc) reasons.push(`tumit ${fmt(f.value)}% tungkai di depan panggul`)
    if (t && t.value > RANGES.tibiaAngleIc) reasons.push(`tulang kering ${fmt(t.value)}° condong ke depan`)
    if (reasons.length) {
      over.push(`${sideName(side)}: ${reasons.join(', ')}`)
      overMs.push(...[f, t].filter((m): m is ReportMetric & { value: number } => !!m))
    } else if (f) nearMs.push(f, ...(t ? [t] : []))
  }
  if (over.length)
    add(
      {
        id: 'overstride',
        kind: 'improvement',
        basis: 'reference',
        category: 'lower-body',
        title: 'Kaki mendarat cukup jauh di depan tubuh',
        detail: `Saat initial contact (${over.join('; ')}) — di luar kisaran umum (≤ ${RANGES.footPositionIc}% tungkai, tulang kering ≤ ${RANGES.tibiaAngleIc}°).`,
        metricKeys: overMs.map((m) => m.key),
        drills: ['cadence-drill', 'a-skip', 'wall-running'],
      },
      overMs,
    )
  else if (nearMs.length)
    add(
      {
        id: 'foot-under-body',
        kind: 'strength',
        basis: 'reference',
        category: 'lower-body',
        title: 'Kaki mendarat relatif dekat di bawah tubuh',
        detail: `Posisi tumit dan tulang kering saat initial contact dalam kisaran umum.`,
        metricKeys: nearMs.map((m) => m.key),
        drills: [],
      },
      nearMs,
    )

  // ── Lengan melewati garis tengah (tampak depan/belakang) ──
  const cross = pair('arm-crossover')
  const crossSides = (['left', 'right'] as const).filter((s) => cross[s] && cross[s]!.value > RANGES.armCrossover)
  const crossMs = (['left', 'right'] as const).map((s) => cross[s]).filter((m): m is ReportMetric & { value: number } => !!m)
  if (crossSides.length) {
    const ms = crossSides.map((s) => cross[s]!)
    add(
      {
        id: 'arm-crossover',
        kind: 'improvement',
        basis: 'reference',
        category: 'upper-body',
        title: 'Ayunan lengan melewati garis tengah tubuh',
        detail: `Lengan ${crossSides.map(sideName).join(' & ')} melewati garis tengah ${ms.map((m) => `${fmt(m.value)}%`).join(' & ')} lebar bahu (kisaran umum ≤ ${RANGES.armCrossover}%).`,
        metricKeys: ms.map((m) => m.key),
        drills: ['marching', 'a-skip', 'strides'],
      },
      ms,
    )
  } else if (crossMs.length === 2)
    add(
      {
        id: 'arm-crossover-ok',
        kind: 'strength',
        basis: 'reference',
        category: 'upper-body',
        title: 'Ayunan lengan tidak banyak menyilang',
        detail: `Pergelangan tangan tetap dekat/di sisi garis tengah tubuh.`,
        metricKeys: crossMs.map((m) => m.key),
        drills: [],
      },
      crossMs,
    )

  // ── Penurunan panggul (tampak depan/belakang) ──
  const pd = pair('pelvic-drop')
  const pdHigh = (['left', 'right'] as const).filter((s) => pd[s] && pd[s]!.value > RANGES.pelvicDrop)
  if (pdHigh.length) {
    const ms = pdHigh.map((s) => pd[s]!)
    add(
      {
        id: 'pelvic-drop',
        kind: 'improvement',
        basis: 'reference',
        category: 'posture',
        title: 'Panggul turun cukup besar saat tumpuan',
        detail: `Penurunan panggul saat tumpuan ${pdHigh.map((s, i) => `${sideName(s)} ${fmt(ms[i]!.value, 1)}°`).join(', ')} (kisaran umum ≤ ${RANGES.pelvicDrop}°, estimasi 2D).`,
        metricKeys: ms.map((m) => m.key),
        drills: ['marching', 'a-skip'],
      },
      ms,
    )
  }

  // ── Konsistensi waktu langkah (relatif terhadap diri sendiri) ──
  const cv = getHigh('step-time-cv')
  if (cv) {
    if (cv.value > RANGES.stepCvHigh)
      add(
        {
          id: 'step-consistency-low',
          kind: 'improvement',
          basis: 'relative',
          category: 'running-metrics',
          title: 'Waktu langkah kurang konsisten',
          detail: `Variasi waktu langkah ${fmt(cv.value, 1)}% (> ${RANGES.stepCvHigh}%). Bisa juga karena perubahan pace atau medan dalam segmen.`,
          metricKeys: [cv.key],
          drills: ['cadence-drill', 'strides'],
        },
        [cv],
      )
    else if (cv.value <= RANGES.stepCvGood)
      add(
        {
          id: 'step-consistency-good',
          kind: 'strength',
          basis: 'relative',
          category: 'running-metrics',
          title: 'Ritme langkah konsisten',
          detail: `Variasi waktu langkah ${fmt(cv.value, 1)}% (≤ ${RANGES.stepCvGood}%).`,
          metricKeys: [cv.key],
          drills: [],
        },
        [cv],
      )
  }

  // ── Simetri kiri–kanan (relatif) ──
  const asym: { text: string; m: ReportMetric }[] = []
  const symOk: (ReportMetric & { value: number })[] = []
  for (const [key, lim, name, unit, d] of [
    ['step-time-symmetry', RANGES.symmetryIndexHigh, 'waktu langkah', '%', 1],
    ['gct-symmetry', RANGES.symmetryIndexHigh, 'ground contact time', '%', 1],
  ] as const) {
    const m = get(key)
    if (!m) continue
    if (m.value > lim)
      asym.push({
        text: `${name} ${fmt(m.value, d)}${unit} (> ${lim}${unit})`,
        m,
      })
    else if (m.value <= RANGES.symmetryIndexGood) symOk.push(m)
  }
  for (const [key, lim, name] of [
    ['knee-stance-diff', RANGES.kneeDiff, 'fleksi lutut saat stance'],
    ['arm-swing-diff', RANGES.armSwingDiff, 'ayunan lengan'],
  ] as const) {
    const m = getHigh(key)
    if (m && Math.abs(m.value) > lim)
      asym.push({
        text: `selisih ${name} ${fmt(Math.abs(m.value))}° (> ${lim}°)`,
        m,
      })
  }
  if (pd.left && pd.right && exceeds(pd.left.value - pd.right.value, RANGES.pelvicDropDiff, pd.left, pd.right))
    asym.push({
      text: `selisih penurunan panggul ${fmt(Math.abs(pd.left.value - pd.right.value), 1)}° (> ${RANGES.pelvicDropDiff}°)`,
      m: pd.left,
    })
  if (asym.length)
    add(
      {
        id: 'asymmetry',
        kind: 'improvement',
        basis: 'relative',
        category: 'symmetry',
        title: 'Perbedaan kiri–kanan terlihat',
        detail: `${asym.map((a) => a.text).join('; ')}. Asimetri kecil wajar; bandingkan dengan sesi lain sebelum menyimpulkan. Bila disertai nyeri, konsultasikan dengan tenaga profesional.`,
        metricKeys: asym.map((a) => a.m.key),
        drills: ['marching', 'a-skip', 'b-skip'],
      },
      asym.map((a) => a.m),
    )
  else if (symOk.length)
    add(
      {
        id: 'symmetry-good',
        kind: 'strength',
        basis: 'relative',
        category: 'symmetry',
        title: 'Ritme kiri–kanan seimbang',
        detail: `Indeks simetri ${symOk.map((m) => `${m.key === 'gct-symmetry' ? 'ground contact' : 'waktu langkah'} ${fmt(m.value, 1)}%`).join(', ')} (≤ ${RANGES.symmetryIndexGood}%).`,
        metricKeys: symOk.map((m) => m.key),
        drills: [],
      },
      symOk,
    )

  const sufficient = usableMetrics > 0
  return {
    strengths,
    improvements,
    drills: sufficient ? recommendDrills(improvements) : [],
    usableMetrics,
    sufficient,
  }
}

/** Gabungkan drill dari temuan perbaikan (maks. 4), urut menurut frekuensi lalu DRILL_ORDER. */
export function recommendDrills(improvements: readonly Finding[], max = 4): DrillRecommendation[] {
  if (!improvements.length)
    return (['strides', 'a-skip'] as DrillId[]).map((id) => ({
      drill: DRILLS[id],
      reasons: [],
      maintenance: true,
    }))
  const reasons = new Map<DrillId, string[]>()
  for (const f of improvements) for (const id of f.drills) reasons.set(id, [...(reasons.get(id) ?? []), f.title])
  return [...reasons.entries()]
    .sort((a, b) => b[1].length - a[1].length || DRILL_ORDER.indexOf(a[0]) - DRILL_ORDER.indexOf(b[0]))
    .slice(0, max)
    .map(([id, r]) => ({ drill: DRILLS[id], reasons: r, maintenance: false }))
}
