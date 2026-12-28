/**
 * Mesin biomekanika (Phase 4). Fungsi murni: frame landmark → metrik + event gait.
 * Rumus, definisi sudut, ambang, dan keterbatasan: docs/BIOMECHANICS.md.
 */
import type { MetricCategory } from '../storage/types'
import { L } from '../pose/landmarks'
import type { Cap } from './confidence'
import { rate } from './confidence'
import type { PFrame } from './frames'
import { effectiveFps, fixLegSwaps, legLength, prepare, runDirection } from './frames'
import { angleAt, angleFromDown, angleFromUp, flexion, lineTilt, midpoint } from './geometry'
import { frontalEvents, LEG, pelvis, sagittalEvents, SIDES, timing } from './gait'
import { cv, mean, median, quantile, sd, symmetryIndex } from './stats'
import type { BioInput, BiomechanicsResult, GaitEvent, Metric, Side, ViewKind } from './types'

/** FPS efektif minimum untuk ground contact / flight time. */
export const CONTACT_MIN_FPS = 50
/** FPS efektif untuk confidence High pada waktu kontak (resolusi ≤ 10 ms). */
export const CONTACT_HIGH_FPS = 100
export const MIN_RELIABLE_FRACTION = 0.5
export const MIN_SERIES_FRAMES = 10
export const MIN_STEPS_CADENCE = 4
/** Rasio lebar bahu horizontal ÷ panjang batang tubuh: batas side view & frontal. */
export const SIDE_MAX_RATIO = 0.45
export const FRONTAL_MIN_RATIO = 0.3

interface S {
  v: number
  t: number
  vis: number
}

interface Def {
  key: string
  category: MetricCategory
  label: string
  unit: string
  side?: Side | null
  explanation: string
}

interface Opts {
  minSamples: number
  /** metrik event: hitung siklus = jumlah sampel */
  eventBased?: boolean
  variationLimit?: number
  caps?: (Cap | null | false)[]
  /** ringkasan nilai selain median (mis. persentil) */
  value?: (vs: number[]) => number | null
  showVariation?: boolean
}

function build(def: Def, samples: S[], o: Opts): Metric {
  const vs = samples.map((s) => s.v)
  const value = o.value ? o.value(vs) : median(vs)
  const variation = o.showVariation === false ? null : sd(vs)
  const r = rate({
    samples: samples.length,
    minSamples: o.minSamples,
    meanVis: mean(samples.map((s) => s.vis)),
    cycles: o.eventBased ? samples.length : null,
    variation,
    variationLimit: o.variationLimit,
    caps: o.caps?.filter((c): c is Cap => !!c),
  })
  const withheld = r.level === 'insufficient' || value === null
  let rep: number | null = null
  if (!withheld) {
    let best = Infinity
    for (const s of samples) {
      const d = Math.abs(s.v - value)
      if (d < best) {
        best = d
        rep = s.t
      }
    }
  }
  return {
    key: def.key,
    category: def.category,
    label: def.label,
    unit: def.unit,
    side: def.side ?? null,
    explanation: def.explanation,
    value: withheld ? null : value,
    variation: withheld ? null : variation,
    confidence: withheld ? 'insufficient' : r.level,
    samples: samples.length,
    reason: r.reasons.length ? r.reasons.join(' ') : null,
    timestamp: rep,
  }
}

function withheld(def: Def, reason: string): Metric {
  return {
    key: def.key,
    category: def.category,
    label: def.label,
    unit: def.unit,
    side: def.side ?? null,
    explanation: def.explanation,
    value: null,
    variation: null,
    confidence: 'insufficient',
    samples: 0,
    reason,
    timestamp: null,
  }
}

const SIDE_LABEL: Record<Side, string> = { left: 'kiri', right: 'kanan' }
const visOf = (f: PFrame, idx: number[]) => mean(idx.map((i) => f.vis[i]!)) ?? 0

/** Frame-frame pada event tertentu (cocok frameIndex). */
const frameAt = (byIndex: Map<number, PFrame>, e: GaitEvent) => byIndex.get(e.frameIndex)

export function viewOf(angle: BioInput['cameraAngle']): ViewKind {
  return angle === 'side-left' || angle === 'side-right' ? 'side' : angle === 'front' || angle === 'rear' ? 'frontal' : 'unknown'
}

export function analyzeBiomechanics(input: BioInput): BiomechanicsResult {
  const view = viewOf(input.cameraAngle)
  const { unique, pframes } = prepare(input)
  const fps = effectiveFps(input.frames)
  const frameDt = fps ? 1 / fps : 1 / 30
  const notes: string[] = []
  const result: BiomechanicsResult = {
    view,
    direction: null,
    effectiveFps: fps,
    uniqueFrames: unique.length,
    reliableFrames: pframes.length,
    legSwapsFixed: 0,
    shoulderRatio: null,
    viewConsistent: null,
    events: [],
    icMarks: [],
    strides: 0,
    steps: 0,
    metrics: [],
    notes,
  }
  if (view === 'unknown') {
    notes.push('Sudut kamera belum dipilih — metrik tidak dihitung karena definisi sudut bergantung pada sudut pandang.')
    return result
  }

  // Kesesuaian sudut kamera: lebar bahu (horizontal) ÷ panjang batang tubuh.
  // Side view murni → bahu bertumpuk (rasio kecil); frontal → bahu melebar.
  const ratios: number[] = []
  for (const f of pframes) {
    const ls = f.pts[L.leftShoulder]
    const rs = f.pts[L.rightShoulder]
    const sh = midpoint(ls!, rs!)
    const hp = pelvis(f)
    if (!ls || !rs || !sh || !hp) continue
    const torso = Math.hypot(sh.x - hp.x, sh.y - hp.y)
    if (torso > 1) ratios.push(Math.abs(rs.x - ls.x) / torso)
  }
  const shoulderRatio = median(ratios)
  result.shoulderRatio = shoulderRatio
  let viewCap: Cap | false = false
  if (shoulderRatio !== null && view === 'side' && shoulderRatio > SIDE_MAX_RATIO) {
    result.viewConsistent = false
    viewCap = { level: 'low', reason: 'Bahu tampak lebar — kamera tampaknya diagonal, bukan tegak lurus arah lari; sudut sagital terdistorsi.' }
    notes.push(`Rasio lebar bahu/batang tubuh ${shoulderRatio.toFixed(2)} (side view murni < ${SIDE_MAX_RATIO}): kamera kemungkinan diagonal. Untuk sudut sendi yang andal, rekam tegak lurus arah lari.`)
  } else if (shoulderRatio !== null && view === 'frontal' && shoulderRatio < FRONTAL_MIN_RATIO) {
    result.viewConsistent = false
    viewCap = { level: 'low', reason: 'Bahu tampak bertumpuk — kamera tampaknya dari samping, bukan depan/belakang.' }
    notes.push(`Rasio lebar bahu/batang tubuh ${shoulderRatio.toFixed(2)} (frontal > ${FRONTAL_MIN_RATIO}): periksa pilihan sudut kamera.`)
  } else if (shoulderRatio !== null) {
    result.viewConsistent = true
  }

  const swaps = fixLegSwaps(pframes, Math.max(0.15, 2.5 * frameDt))
  result.legSwapsFixed = swaps
  const legLen = legLength(pframes)
  const byIndex = new Map(pframes.map((f) => [f.frameIndex, f]))
  const reliableFrac = unique.length ? pframes.length / unique.length : 0
  const moving: Cap | false = input.cameraMoving && { level: 'medium', reason: 'Kamera bergerak — sudut terhadap vertikal gambar kurang andal.' }
  const metrics: Metric[] = []

  // ----- Gait & metrik lari (umum) -----
  const gaitMetrics = (events: GaitEvent[], proxyCap: Cap | null) => {
    const tm = timing(events)
    result.strides = tm.strides.length
    result.steps = tm.steps.length
    const stepDurs = tm.steps.map((s) => s.dur)
    const stepSamples: S[] = tm.steps.map((s) => ({ v: 60 / s.dur, t: s.end, vis: 1 }))
    const stepCap: Cap | null =
      tm.steps.length < 6 ? { level: 'medium', reason: `Hanya ${tm.steps.length} langkah terbaca (High butuh ≥ 6).` } : null
    const cadenceDef: Def = {
      key: 'cadence',
      category: 'running-metrics',
      label: 'Cadence (perkiraan)',
      unit: 'spm',
      explanation: 'Langkah per menit = 60 × jumlah langkah ÷ total waktu langkah (initial contact kiri↔kanan). Resolusi waktu ±1 frame per event.',
    }
    metrics.push(
      tm.steps.length < MIN_STEPS_CADENCE
        ? withheld(cadenceDef, `Hanya ${tm.steps.length} langkah terbaca (butuh ≥ ${MIN_STEPS_CADENCE}). Rekam lebih lama atau pastikan kedua kaki terlihat.`)
        : build(cadenceDef, stepSamples, {
            minSamples: MIN_STEPS_CADENCE,
            variationLimit: 15,
            caps: [stepCap, proxyCap],
            // rata-rata rentang (n ÷ Σ waktu) — kesalahan kuantisasi frame tidak menumpuk seperti median
            value: () => (60 * stepDurs.length) / stepDurs.reduce((a, b) => a + b, 0),
          }),
    )
    const consDef: Def = {
      key: 'step-time-cv',
      category: 'running-metrics',
      label: 'Konsistensi waktu langkah (CV)',
      unit: '%',
      explanation: 'Koefisien variasi waktu langkah. Semakin kecil semakin konsisten. Dipengaruhi resolusi frame.',
    }
    const cvv = cv(stepDurs)
    metrics.push(
      tm.steps.length < MIN_STEPS_CADENCE || cvv === null
        ? withheld(consDef, `Butuh ≥ ${MIN_STEPS_CADENCE} langkah.`)
        : {
            ...build(consDef, stepSamples, {
              minSamples: MIN_STEPS_CADENCE,
              caps: [
                stepCap,
                proxyCap,
                (!fps || fps < CONTACT_MIN_FPS - 0.5) && {
                  level: 'medium',
                  reason: `Pada ${fps ? Math.round(fps) : '?'} fps, kuantisasi ±1 frame ikut menaikkan variasi waktu langkah.`,
                },
              ],
            }),
            value: cvv,
            variation: null,
          },
    )
    // simetri waktu langkah
    const stepBy = (side: Side) => median(tm.steps.filter((s) => s.side === side).map((s) => s.dur))
    const nL = tm.steps.filter((s) => s.side === 'left').length
    const nR = tm.steps.filter((s) => s.side === 'right').length
    const symDef: Def = {
      key: 'step-time-symmetry',
      category: 'symmetry',
      label: 'Simetri waktu langkah',
      unit: '%',
      explanation: 'Indeks simetri |L−R| ÷ rata-rata × 100 dari median waktu langkah yang berakhir di kaki kiri vs kanan. 0% = simetris.',
    }
    const si = symmetryIndex(stepBy('left'), stepBy('right'))
    metrics.push(
      nL < 2 || nR < 2 || si === null
        ? withheld(symDef, 'Butuh ≥ 2 langkah per sisi.')
        : {
            ...build(symDef, stepSamples, {
              minSamples: 4,
              showVariation: false,
              caps: [stepCap, proxyCap, view === 'side' && { level: 'medium', reason: 'Side view: label kiri/kanan dari model dapat tertukar.' }],
            }),
            value: si,
          },
    )
    return tm
  }

  if (!legLen) {
    notes.push('Panjang tungkai tidak terbaca (pinggul–lutut–pergelangan kaki tidak terlihat bersamaan).')
  }

  if (view === 'side') {
    const dir = runDirection(pframes)
    result.direction = dir
    if (!dir) notes.push('Arah lari tidak dapat ditentukan (tumit/ujung kaki & wajah kurang terlihat) — metrik sagital ditahan.')
    const d = dir ?? 1
    const events = dir && legLen ? sagittalEvents(pframes, { legLen, dir, frameDt }) : []
    result.events = events
    const tm = gaitMetrics(events, null)

    // --- Postur ---
    const trunk: S[] = []
    const head: S[] = []
    for (const f of pframes) {
      const sh = midpoint(f.pts[L.leftShoulder]!, f.pts[L.rightShoulder]!)
      const hp = pelvis(f)
      const tr = angleFromUp(hp, sh, d)
      if (tr !== null) trunk.push({ v: tr, t: f.timestamp, vis: visOf(f, [L.leftShoulder, L.rightShoulder, L.leftHip, L.rightHip].filter((i) => f.pts[i])) })
      const ear = f.vis[L.leftEar]! >= f.vis[L.rightEar]! ? L.leftEar : L.rightEar
      const hd = angleFromUp(sh, f.pts[ear]!, d)
      if (hd !== null && tr !== null) head.push({ v: hd - tr, t: f.timestamp, vis: f.vis[ear]! })
    }
    const noDir: Cap | false = !dir && { level: 'insufficient', reason: 'Arah lari tidak diketahui.' }
    metrics.push(
      build(
        {
          key: 'trunk-lean',
          category: 'posture',
          label: 'Condong batang tubuh',
          unit: '°',
          explanation: 'Sudut garis pinggul→bahu terhadap vertikal gambar. Positif = condong ke depan (arah lari).',
        },
        trunk,
        { minSamples: MIN_SERIES_FRAMES, variationLimit: 6, caps: [moving, noDir] },
      ),
      build(
        {
          key: 'head-position',
          category: 'posture',
          label: 'Posisi kepala relatif batang tubuh',
          unit: '°',
          explanation: 'Sudut bahu→telinga dikurangi sudut batang tubuh. Positif = kepala lebih maju dari garis tubuh.',
        },
        head,
        { minSamples: MIN_SERIES_FRAMES, variationLimit: 8, caps: [moving, noDir, { level: 'medium', reason: 'Titik telinga kecil dan mudah bergeser.' }] },
      ),
    )

    // --- Tubuh bawah (per sisi, pada event) ---
    for (const side of SIDES) {
      const leg = LEG[side]
      const sideName = SIDE_LABEL[side]
      const ics = events.filter((e) => e.side === side && e.type === 'IC')
      const tos = events.filter((e) => e.side === side && e.type === 'TO')
      const kneeIC: S[] = []
      const footPos: S[] = []
      const tibia: S[] = []
      const footAngle: S[] = []
      for (const e of ics) {
        const f = frameAt(byIndex, e)
        if (!f) continue
        const kf = flexion(f.pts[leg.hip]!, f.pts[leg.knee]!, f.pts[leg.ankle]!)
        if (kf !== null) kneeIC.push({ v: kf, t: e.timestamp, vis: visOf(f, [leg.hip, leg.knee, leg.ankle]) })
        const pv = pelvis(f)
        const heel = f.pts[leg.heel] ?? f.pts[leg.ankle]
        if (pv && heel && legLen) {
          const fp = (((heel.x - pv.x) * d) / legLen) * 100
          footPos.push({ v: fp, t: e.timestamp, vis: visOf(f, [leg.heel, leg.hip]) })
          const W = input.frameWidth || 1
          const H = input.frameHeight || 1
          result.icMarks.push({ side, timestamp: e.timestamp, frameIndex: e.frameIndex, pelvis: { x: pv.x / W, y: pv.y / H }, heel: { x: heel.x / W, y: heel.y / H }, footPos: fp })
        }
        const tb = angleFromDown(f.pts[leg.knee]!, f.pts[leg.ankle]!, d)
        if (tb !== null) tibia.push({ v: tb, t: e.timestamp, vis: visOf(f, [leg.knee, leg.ankle]) })
        const h = f.pts[leg.heel]
        const t = f.pts[leg.toe]
        if (h && t && f.vis[leg.heel]! >= 0.7 && f.vis[leg.toe]! >= 0.7) {
          const ang = (Math.atan2(-(t.y - h.y), (t.x - h.x) * d) * 180) / Math.PI
          footAngle.push({ v: ang, t: e.timestamp, vis: visOf(f, [leg.heel, leg.toe]) })
        }
      }
      // fleksi lutut maks. saat stance (IC→TO) dan saat swing (TO→IC berikutnya)
      const stanceMax: S[] = []
      const swingMax: S[] = []
      const hipExt: S[] = []
      const windowMax = (t0: number, t1: number): S | null => {
        let best: S | null = null
        let n = 0
        for (const f of pframes) {
          if (f.timestamp < t0 || f.timestamp > t1) continue
          const kf = flexion(f.pts[leg.hip]!, f.pts[leg.knee]!, f.pts[leg.ankle]!)
          if (kf === null) continue
          n++
          if (!best || kf > best.v) best = { v: kf, t: f.timestamp, vis: visOf(f, [leg.hip, leg.knee, leg.ankle]) }
        }
        return n >= 2 ? best : null
      }
      for (const ic of ics) {
        const to = tos.find((x) => x.timestamp > ic.timestamp && x.timestamp - ic.timestamp <= 0.6)
        if (!to) continue
        const m = windowMax(ic.timestamp, to.timestamp)
        if (m) stanceMax.push(m)
      }
      for (const to of tos) {
        const f = frameAt(byIndex, to)
        if (f) {
          const th = angleFromDown(f.pts[leg.hip]!, f.pts[leg.knee]!, d)
          if (th !== null) hipExt.push({ v: -th, t: to.timestamp, vis: visOf(f, [leg.hip, leg.knee]) })
        }
        const nextIc = ics.find((x) => x.timestamp > to.timestamp && x.timestamp - to.timestamp <= 0.9)
        if (!nextIc) continue
        const m = windowMax(to.timestamp, nextIc.timestamp)
        if (m) swingMax.push(m)
      }
      const ev = { minSamples: 2, eventBased: true, caps: [noDir] }
      metrics.push(
        build(
          { key: `knee-flexion-ic-${side}`, category: 'lower-body', side, label: `Fleksi lutut saat initial contact (${sideName})`, unit: '°', explanation: 'Fleksi = 180° − sudut pinggul–lutut–pergelangan kaki pada frame IC. 0° = lurus.' },
          kneeIC,
          { ...ev, variationLimit: 8 },
        ),
        build(
          { key: `knee-flexion-stance-${side}`, category: 'lower-body', side, label: `Fleksi lutut maks. saat stance (${sideName})`, unit: '°', explanation: 'Fleksi lutut terbesar antara IC dan toe-off (fase menahan beban).' },
          stanceMax,
          { ...ev, variationLimit: 8 },
        ),
        build(
          { key: `hip-extension-to-${side}`, category: 'lower-body', side, label: `Ekstensi pinggul saat toe-off (${sideName})`, unit: '°', explanation: 'Sudut paha (pinggul→lutut) di belakang vertikal gambar pada frame toe-off. Kemiringan panggul tidak terukur dalam 2D.' },
          hipExt,
          { ...ev, variationLimit: 8 },
        ),
        build(
          { key: `leg-recovery-${side}`, category: 'lower-body', side, label: `Fleksi lutut maks. saat swing (${sideName})`, unit: '°', explanation: 'Fleksi lutut terbesar antara toe-off dan IC berikutnya (pemulihan tungkai).' },
          swingMax,
          { ...ev, variationLimit: 10 },
        ),
        build(
          { key: `foot-position-ic-${side}`, category: 'lower-body', side, label: `Posisi kaki saat IC (${sideName})`, unit: '% tungkai', explanation: 'Jarak horizontal tumit di depan panggul saat IC, dalam persen panjang tungkai. Positif = mendarat di depan tubuh.' },
          footPos,
          { ...ev, variationLimit: 10 },
        ),
        build(
          { key: `tibia-angle-ic-${side}`, category: 'lower-body', side, label: `Sudut tulang kering saat IC (${sideName})`, unit: '°', explanation: 'Sudut lutut→pergelangan kaki terhadap vertikal. Positif = pergelangan kaki di depan lutut.' },
          tibia,
          { ...ev, variationLimit: 8 },
        ),
        build(
          { key: `foot-angle-ic-${side}`, category: 'lower-body', side, label: `Sudut telapak saat IC (${sideName})`, unit: '°', explanation: 'Sudut tumit→ujung kaki terhadap horizontal gambar. Positif = ujung kaki terangkat (cenderung heel strike). Hanya bila tumit & ujung kaki jelas (≥ 70%).' },
          footAngle,
          { ...ev, variationLimit: 8, caps: [noDir, { level: 'medium', reason: 'Titik kaki kecil; bidang tanah diasumsikan horizontal di gambar.' }] },
        ),
      )
    }

    // --- Tubuh atas (per sisi, semua frame) ---
    const L_ARM = { left: [L.leftShoulder, L.leftElbow, L.leftWrist], right: [L.rightShoulder, L.rightElbow, L.rightWrist] } as const
    const armRanges: Record<Side, number | null> = { left: null, right: null }
    for (const side of SIDES) {
      const [s, e, w] = L_ARM[side]
      const elbow: S[] = []
      const swing: S[] = []
      for (const f of pframes) {
        const a = angleAt(f.pts[s]!, f.pts[e]!, f.pts[w]!)
        if (a !== null) elbow.push({ v: a, t: f.timestamp, vis: visOf(f, [s, e, w]) })
        const sw = angleFromDown(f.pts[s]!, f.pts[e]!, d)
        if (sw !== null) swing.push({ v: sw, t: f.timestamp, vis: visOf(f, [s, e]) })
      }
      const range = (vs: number[]) => {
        const hi = quantile(vs, 0.95)
        const lo = quantile(vs, 0.05)
        return hi === null || lo === null ? null : hi - lo
      }
      const swingM = build(
        { key: `arm-swing-${side}`, category: 'upper-body', side, label: `Rentang ayunan lengan (${SIDE_LABEL[side]})`, unit: '°', explanation: 'Rentang sudut lengan atas (bahu→siku) terhadap vertikal: persentil 95 − persentil 5 seluruh frame.' },
        swing,
        { minSamples: MIN_SERIES_FRAMES, value: range, showVariation: false, caps: [noDir, tm.strides.length < 1 && { level: 'low', reason: 'Belum ada satu siklus langkah lengkap.' }] },
      )
      armRanges[side] = swingM.value
      metrics.push(
        build(
          { key: `elbow-angle-${side}`, category: 'upper-body', side, label: `Sudut siku (${SIDE_LABEL[side]})`, unit: '°', explanation: 'Sudut dalam bahu–siku–pergelangan tangan (median seluruh frame). 180° = lurus.' },
          elbow,
          { minSamples: MIN_SERIES_FRAMES, variationLimit: 15 },
        ),
        swingM,
      )
    }

    // --- Simetri & waktu kontak ---
    const sideCap: Cap = { level: 'medium', reason: 'Side view: kaki/lengan sisi jauh sering tertutup & label kiri/kanan dapat tertukar.' }
    const diff = (key: string, label: string, base: string, explanation: string) => {
      const l = metrics.find((m) => m.key === `${base}-left`)
      const r = metrics.find((m) => m.key === `${base}-right`)
      const def: Def = { key, category: 'symmetry', label, unit: '°', explanation }
      if (!l || !r || l.value === null || r.value === null) return withheld(def, 'Nilai kedua sisi belum tersedia.')
      const level = [l.confidence, r.confidence, sideCap.level].sort((a, b) => ['insufficient', 'low', 'medium', 'high'].indexOf(a) - ['insufficient', 'low', 'medium', 'high'].indexOf(b))[0]!
      return { ...withheld(def, ''), value: Math.abs(l.value - r.value), confidence: level, samples: Math.min(l.samples, r.samples), reason: sideCap.reason }
    }
    metrics.push(
      diff('knee-stance-diff', 'Selisih fleksi lutut stance kiri–kanan', 'knee-flexion-stance', 'Selisih absolut median fleksi lutut maks. saat stance. Untuk sudut dipakai selisih derajat, bukan indeks %, karena nilai mendekati 0 membuat indeks tidak stabil.'),
      diff('arm-swing-diff', 'Selisih rentang ayunan lengan kiri–kanan', 'arm-swing', 'Selisih absolut rentang ayunan lengan kiri dan kanan.'),
    )

    const gctDef: Def = { key: 'ground-contact-time', category: 'running-metrics', label: 'Ground contact time (perkiraan)', unit: 'ms', explanation: 'Rata-rata waktu dari IC ke toe-off kaki yang sama. Resolusi ±1 frame.' }
    const flightDef: Def = { key: 'flight-time', category: 'running-metrics', label: 'Flight time (perkiraan)', unit: 'ms', explanation: 'Rata-rata waktu dari toe-off satu kaki ke IC kaki lainnya. Resolusi ±1 frame.' }
    const gctSymDef: Def = { key: 'gct-symmetry', category: 'symmetry', label: 'Simetri ground contact time', unit: '%', explanation: 'Indeks simetri |L−R| ÷ rata-rata × 100 dari median GCT kiri vs kanan.' }
    if (!fps || fps < CONTACT_MIN_FPS - 0.5) {
      const why = `Butuh FPS efektif ≥ ${CONTACT_MIN_FPS}; video ini ${fps ? Math.round(fps) : '?'} fps (resolusi ±${fps ? Math.round(1000 / fps) : '?'} ms terlalu kasar). Rekam 100/120 fps.`
      metrics.push(withheld(gctDef, why), withheld(flightDef, why), withheld(gctSymDef, why))
    } else {
      const resCap: Cap | null =
        fps < CONTACT_HIGH_FPS - 0.5 ? { level: 'medium', reason: `Resolusi waktu ±${Math.round(1000 / fps)} ms (High butuh ≥ ${CONTACT_HIGH_FPS} fps).` } : null
      const gct: S[] = tm.contacts.map((c) => ({ v: c.dur * 1000, t: c.ic, vis: 1 }))
      const fl: S[] = tm.flights.map((c) => ({ v: c.dur * 1000, t: c.to, vis: 1 }))
      metrics.push(
        build(gctDef, gct, { minSamples: 2, eventBased: true, variationLimit: 40, caps: [resCap], value: mean }),
        build(flightDef, fl, { minSamples: 2, eventBased: true, variationLimit: 40, caps: [resCap], value: mean }),
      )
      const gL = tm.contacts.filter((c) => c.side === 'left').map((c) => c.dur)
      const gR = tm.contacts.filter((c) => c.side === 'right').map((c) => c.dur)
      const si = symmetryIndex(median(gL), median(gR))
      metrics.push(
        gL.length < 2 || gR.length < 2 || si === null
          ? withheld(gctSymDef, 'Butuh ≥ 2 kontak per sisi.')
          : { ...build(gctSymDef, gct, { minSamples: 4, showVariation: false, caps: [resCap, sideCap] }), value: si },
      )
    }
  } else {
    // ----- Frontal (depan/belakang) -----
    const events = legLen ? frontalEvents(pframes, { legLen, frameDt }) : []
    result.events = events
    const proxy: Cap = { level: 'medium', reason: 'Tampak depan/belakang: kontak kaki diperkirakan dari titik terendah pergelangan kaki (proksi).' }
    gaitMetrics(events, proxy)
    const shoulderTilt: S[] = []
    const lean: S[] = []
    const cross: Record<Side, S[]> = { left: [], right: [] }
    for (const f of pframes) {
      const ls = f.pts[L.leftShoulder]
      const rs = f.pts[L.rightShoulder]
      const st = lineTilt(ls!, rs!)
      if (st !== null) shoulderTilt.push({ v: Math.abs(st), t: f.timestamp, vis: visOf(f, [L.leftShoulder, L.rightShoulder]) })
      const sh = ls && rs ? midpoint(ls, rs) : null
      const hp = f.pts[L.leftHip] && f.pts[L.rightHip] ? pelvis(f) : null
      if (sh && hp && ls && rs) {
        const toRight = Math.sign(rs.x - ls.x) || 1
        const ang = angleFromUp(hp, sh, toRight)
        if (ang !== null) lean.push({ v: ang, t: f.timestamp, vis: visOf(f, [L.leftShoulder, L.rightShoulder, L.leftHip, L.rightHip]) })
        const width = Math.abs(rs.x - ls.x)
        for (const side of SIDES) {
          const w = f.pts[side === 'left' ? L.leftWrist : L.rightWrist]
          const own = side === 'left' ? ls : rs
          if (!w || width < 1) continue
          const s = Math.sign(own.x - sh.x) || 1
          cross[side].push({ v: (-(w.x - sh.x) * s * 100) / width, t: f.timestamp, vis: f.vis[side === 'left' ? L.leftWrist : L.rightWrist]! })
        }
      }
    }
    metrics.push(
      build(
        { key: 'lateral-lean', category: 'posture', label: 'Condong ke samping', unit: '°', explanation: 'Sudut pinggul-tengah→bahu-tengah terhadap vertikal gambar. Positif = condong ke sisi kanan pelari.' },
        lean,
        { minSamples: MIN_SERIES_FRAMES, variationLimit: 5, caps: [moving] },
      ),
      build(
        { key: 'shoulder-tilt', category: 'upper-body', label: 'Kemiringan garis bahu', unit: '°', explanation: 'Sudut absolut garis bahu kiri–kanan terhadap horizontal gambar (median).' },
        shoulderTilt,
        { minSamples: MIN_SERIES_FRAMES, variationLimit: 5, caps: [moving] },
      ),
    )
    for (const side of SIDES) {
      metrics.push(
        build(
          { key: `arm-crossover-${side}`, category: 'upper-body', side, label: `Lengan melewati garis tengah (${SIDE_LABEL[side]})`, unit: '% bahu', explanation: 'Persentil 90 posisi pergelangan tangan melewati garis tengah tubuh, dalam persen lebar bahu. Positif = melewati garis tengah.' },
          cross[side],
          { minSamples: MIN_SERIES_FRAMES, value: (vs) => quantile(vs, 0.9), showVariation: false },
        ),
      )
      // penurunan panggul sisi berlawanan selama stance (0–150 ms setelah kontak)
      const own = LEG[side].hip
      const other = LEG[side === 'left' ? 'right' : 'left'].hip
      const drops: S[] = []
      for (const e of events.filter((x) => x.side === side)) {
        let best: S | null = null
        for (const f of pframes) {
          if (f.timestamp < e.timestamp || f.timestamp > e.timestamp + 0.15) continue
          const a = f.pts[own]
          const b = f.pts[other]
          if (!a || !b) continue
          const dx = Math.abs(b.x - a.x)
          if (dx < 1) continue
          const drop = (Math.atan2(b.y - a.y, dx) * 180) / Math.PI
          if (!best || drop > best.v) best = { v: drop, t: f.timestamp, vis: visOf(f, [own, other]) }
        }
        if (best) drops.push(best)
      }
      metrics.push(
        build(
          { key: `pelvic-drop-${side}`, category: 'posture', side, label: `Penurunan panggul saat tumpuan ${SIDE_LABEL[side]}`, unit: '°', explanation: 'Sudut maksimum garis pinggul (panggul sisi berlawanan lebih rendah = positif) dalam 150 ms setelah kontak kaki ini.' },
          drops,
          { minSamples: 2, eventBased: true, variationLimit: 4, caps: [proxy, moving] },
        ),
      )
    }
  }

  // ----- Aturan global -----
  if (viewCap) {
    for (const m of metrics) {
      if (m.value === null || m.category === 'running-metrics') continue
      if (['high', 'medium'].includes(m.confidence)) {
        m.confidence = 'low'
        m.reason = m.reason ? `${viewCap.reason} ${m.reason}` : viewCap.reason
      }
    }
  }
  if (reliableFrac < MIN_RELIABLE_FRACTION) {
    const why = `Hanya ${Math.round(reliableFrac * 100)}% frame memiliki landmark andal (butuh ≥ ${MIN_RELIABLE_FRACTION * 100}%).`
    notes.push(why)
    for (const m of metrics) Object.assign(m, { value: null, variation: null, confidence: 'insufficient', reason: why, timestamp: null })
  }
  if (swaps > 0) notes.push(`${swaps} frame dengan label kaki kiri/kanan tertukar telah dikoreksi berdasarkan kesinambungan gerak.`)
  if (fps) notes.push(`FPS efektif ${Math.round(fps)} — resolusi waktu event ±${Math.round(1000 / fps)} ms.`)
  result.metrics = metrics
  result.icMarks.sort((a, b) => a.timestamp - b.timestamp)
  return result
}
