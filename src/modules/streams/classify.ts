/**
 * Saran jenis lari dari rekaman detail (Phase 7 tahap 5).
 * Zepp/Amazfit tidak menulis mode latihan ke GPX, jadi jenis lari DIDETEKSI dari pola data:
 * potongan 10 detik waktu bergerak → pace (dihaluskan 30 dtk), cadence (jalan kaki), HR.
 * Hasilnya SARAN — pengguna mengonfirmasi atau mengganti. Bukan penilaian benar/salah.
 */
import type { Activity, ActivityStream, PlanWorkout, RunType } from '../storage/types'
import { clock } from '../../lib/format'
import { memoCache, streamSig } from './analyze'

export const RUN_TYPES: RunType[] = ['recovery', 'easy', 'moderate', 'long', 'progression', 'tempo', 'fartlek', 'interval', 'run-walk', 'race', 'other']

export const RUN_TYPE_LABEL: Record<RunType, string> = {
  recovery: 'Recovery',
  easy: 'Easy run',
  moderate: 'Moderate',
  long: 'Long run',
  progression: 'Progresif',
  tempo: 'Tempo',
  fartlek: 'Fartlek',
  interval: 'Interval',
  'run-walk': 'Lari-jalan',
  race: 'Lomba / time trial',
  other: 'Lainnya',
}

export const RUN_TYPE_HINT: Record<RunType, string> = {
  recovery: 'Sangat santai, pendek, setelah sesi berat.',
  easy: 'Santai & rata, masih bisa ngobrol.',
  moderate: 'Rata tapi lebih cepat dari santai.',
  long: 'Jauh lebih panjang dari lari biasa, umumnya santai.',
  progression: 'Makin cepat dari awal ke akhir.',
  tempo: 'Blok kontinu di pace "nyaman-berat" (umumnya ≥ 10 menit).',
  fartlek: 'Dorongan cepat tak beraturan diselingi jog/jalan.',
  interval: 'Repetisi cepat yang teratur dengan recovery teratur.',
  'run-walk': 'Lari diselingi jalan kaki.',
  race: 'Lomba atau uji waktu, usaha maksimal.',
  other: 'Tidak masuk kategori di atas.',
}

/** Tingkat beban kasar untuk membandingkan rencana vs aktual (bukan skor). */
const RANK: Record<RunType, number | null> = {
  'run-walk': 0,
  recovery: 0,
  easy: 1,
  long: 1,
  moderate: 2,
  progression: 2,
  fartlek: 3,
  tempo: 3,
  interval: 4,
  race: 5,
  other: null,
}

/** Jenis yang membuat decoupling pace:HR bermakna (usaha rata). */
export const STEADY_TYPES: ReadonlySet<RunType> = new Set<RunType>(['recovery', 'easy', 'moderate', 'long'])

/** Toleransi (dtk/km) rata-rata lari masih dianggap secepat tempo. */
const TEMPO_TOL = 5

export interface PaceRef {
  source: 'plan' | 'personal'
  /** detik/km [cepat, lambat] */
  easy: [number, number]
  tempo: [number, number]
}

/**
 * Patokan pace: dari program aktif; kalau tidak ada, median pace lari ≥ 3 km 12 minggu terakhir.
 * 0.11.47: program yang acuannya lari santai punya "tempo" lebih lambat dari lari biasa → semua lari terbaca tempo.
 * Bila median lari sudah secepat tempo program, patokan program tidak dipakai.
 */
export function paceReference(planPaces: { easy: [number, number]; tempo: [number, number] } | null, activities: readonly Activity[], now: number): PaceRef | null {
  const plan: PaceRef | null = planPaces ? { source: 'plan', easy: planPaces.easy, tempo: planPaces.tempo } : null
  const from = now - 84 * 86_400_000
  const paces = activities
    .filter((a) => a.sport === 'run' && a.startTime >= from && (a.distanceKm ?? 0) >= 3 && (a.movingSec ?? 0) > 0)
    .map((a) => a.movingSec! / a.distanceKm!)
    .sort((x, y) => x - y)
  if (paces.length < 5) return plan
  const m = paces[paces.length >> 1]!
  if (plan && m > plan.tempo[1] + TEMPO_TOL) return plan
  return { source: 'personal', easy: [Math.round(m - 15), Math.round(m + 90)], tempo: [Math.round(m - 75), Math.round(m - 35)] }
}

export interface Surge {
  /** detik sejak mulai (waktu jam) */
  atSec: number
  durSec: number
  paceSec: number
  cad: number | null
  hrPeak: number | null
  /** recovery setelah dorongan ini (sebelum dorongan berikut) */
  recovery: 'walk' | 'jog' | null
  recoverySec: number | null
}

export interface RunClassification {
  type: RunType
  confidence: 'high' | 'medium' | 'low'
  reasons: string[]
  alternatives: RunType[]
  surges: Surge[]
  /** akselerasi pendek di akhir lari (strides) */
  strides: number
  walkPct: number
  basePaceSec: number | null
  refSource: PaceRef['source'] | null
}

const BIN = 10
export const WALK_CAD = 128
const SURGE_X = 1.2
const SURGE_PEAK_X = 1.25
const MAX_SURGE_SEC = 8 * 60
/** 10L: dorongan sungguhan menaikkan HR; kenaikan < ini (bpm) di sebagian besar dorongan = bukan fartlek/interval */
export const SURGE_HR_RISE = 6
/** 0.11.11: porsi minimal waktu dorongan agar lari disebut fartlek/interval; batasnya dari 18 lari yang dikonfirmasi pengguna */
export const SURGE_MIN_SHARE = 0.15

export interface Bin {
  /** detik sejak mulai (waktu jam) */
  at: number
  dt: number
  dm: number
  cad: number | null
  hr: number | null
  hrMax: number | null
}

/** Potongan 10 detik pada sumbu waktu bergerak (berhenti otomatis tidak ikut). */
export function streamBins(s: ActivityStream): Bin[] {
  const out: Bin[] = []
  let mt = 0
  const acc = new Map<number, { at: number; dt: number; dm: number; cs: number; cw: number; hs: number; hw: number; hm: number | null }>()
  for (let i = 1; i < s.t.length; i++) {
    if (!s.moving[i]) continue
    const dt = s.t[i]! - s.t[i - 1]!
    const k = Math.floor(mt / BIN)
    mt += dt
    const b = acc.get(k) ?? { at: s.t[i - 1]!, dt: 0, dm: 0, cs: 0, cw: 0, hs: 0, hw: 0, hm: null }
    b.dt += dt
    b.dm += s.d[i]! - s.d[i - 1]!
    const c = s.cad?.[i]
    if (c !== null && c !== undefined) {
      b.cs += c * dt
      b.cw += dt
    }
    const h = s.hr?.[i]
    if (h !== null && h !== undefined) {
      b.hs += h * dt
      b.hw += dt
      b.hm = Math.max(b.hm ?? 0, h)
    }
    acc.set(k, b)
  }
  for (const k of [...acc.keys()].sort((a, b) => a - b)) {
    const b = acc.get(k)!
    if (b.dt < BIN / 2) continue
    out.push({ at: b.at, dt: b.dt, dm: b.dm, cad: b.cw > 0 ? b.cs / b.cw : null, hr: b.hw > 0 ? b.hs / b.hw : null, hrMax: b.hm })
  }
  return out
}

const median = (xs: number[]) => {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  return s[s.length >> 1]!
}
const cv = (xs: number[]) => {
  if (xs.length < 2) return 0
  const m = xs.reduce((a, b) => a + b, 0) / xs.length
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) / m
}
const pace = (mps: number) => Math.round(1000 / mps)
const fmtPace = clock // m:ss — total detik dibulatkan dulu (tidak lagi "5:60")
const fmtMin = (sec: number) => `${Math.round(sec / 60)} mnt`

/** Korelasi peringkat Spearman (tanpa penanganan ties — cukup untuk pace per km). */
function spearman(ys: number[]): number {
  const n = ys.length
  const rank = ys.map((y) => ys.filter((z) => z < y).length + 1)
  const d2 = rank.reduce((s, r, i) => s + (r - (i + 1)) ** 2, 0)
  return 1 - (6 * d2) / (n * (n * n - 1))
}

const classifyMemo = memoCache<RunClassification>(3000, 'classify')

/** Jenis lari dari rekaman (di-cache per isi rekaman + acuan pace: dipanggil berkali-kali oleh Beranda, widget, prediksi, dll.). */
export function classifyRun(s: ActivityStream, ref: PaceRef | null): RunClassification {
  return classifyMemo(`${streamSig(s)}#${ref ? JSON.stringify(ref) : ''}`, () => classifyRunRaw(s, ref))
}

function classifyRunRaw(s: ActivityStream, ref: PaceRef | null): RunClassification {
  const bs = streamBins(s)
  const movingSec = bs.reduce((t, b) => t + b.dt, 0)
  const distM = bs.reduce((t, b) => t + b.dm, 0)
  const base: Omit<RunClassification, 'type' | 'confidence' | 'reasons' | 'alternatives'> = { surges: [], strides: 0, walkPct: 0, basePaceSec: null, refSource: ref?.source ?? null }
  if (bs.length < 48 || distM < 1500) return { ...base, type: 'other', confidence: 'low', reasons: ['Lari terlalu pendek (< 8 menit bergerak atau < 1,5 km) untuk dikenali polanya.'], alternatives: [] }

  // kecepatan dihaluskan 30 dtk
  const sm = bs.map((_, i) => {
    let dm = 0
    let dt = 0
    for (let j = Math.max(0, i - 1); j <= Math.min(bs.length - 1, i + 1); j++) {
      dm += bs[j]!.dm
      dt += bs[j]!.dt
    }
    return dm / dt
  })
  const cadCover = bs.filter((b) => b.cad !== null).length / bs.length
  const useCad = cadCover >= 0.6
  const med0 = median(sm)
  const walk = bs.map((b, i) => (useCad && b.cad !== null ? b.cad < WALK_CAD : sm[i]! < med0 * 0.55))
  const walkSec = bs.reduce((t, b, i) => t + (walk[i] ? b.dt : 0), 0)
  const walkPct = Math.round((walkSec / movingSec) * 100)
  const runIdx = bs.map((_, i) => i).filter((i) => !walk[i])
  const baseSpeed = median(runIdx.map((i) => sm[i]!))
  const baseCad = useCad ? median(runIdx.map((i) => bs[i]!.cad).filter((c): c is number => c !== null)) : NaN
  base.walkPct = walkPct
  base.basePaceSec = pace(baseSpeed)

  // ---- dorongan (surge): kecepatan ≥ 1,2× dasar, ≥ 20 dtk, puncak ≥ 1,25× ----
  const fast = sm.map((v, i) => !walk[i] && v >= baseSpeed * SURGE_X)
  const groups: [number, number][] = []
  for (let i = 0; i < fast.length; i++) {
    if (!fast[i]) continue
    let j = i
    while (j + 1 < fast.length && (fast[j + 1] || (j + 2 < fast.length && fast[j + 2]))) j++
    groups.push([i, j])
    i = j
  }
  const reps = groups.filter(([a, b]) => {
    const dur = bs.slice(a, b + 1).reduce((t, x) => t + x.dt, 0)
    return dur >= 20 && Math.max(...sm.slice(a, b + 1)) >= baseSpeed * SURGE_PEAK_X
  })
  const blocks = reps.filter(([a, b]) => bs.slice(a, b + 1).reduce((t, x) => t + x.dt, 0) > MAX_SURGE_SEC)
  const surgeGroups = reps.filter((g) => !blocks.includes(g))
  const surges: Surge[] = surgeGroups.map(([a, b], k) => {
    const seg = bs.slice(a, b + 1)
    const dur = seg.reduce((t, x) => t + x.dt, 0)
    const dm = seg.reduce((t, x) => t + x.dm, 0)
    const cads = seg.map((x) => x.cad).filter((c): c is number => c !== null)
    const hrs = seg.flatMap((x) => (x.hrMax !== null ? [x.hrMax] : []))
    // HR puncak biasanya tertinggal ±20–40 dtk setelah dorongan
    const lag = bs.slice(b + 1, b + 5).flatMap((x) => (x.hrMax !== null ? [x.hrMax] : []))
    const next = surgeGroups[k + 1]
    const rec = next ? bs.slice(b + 1, next[0]) : null
    const recWalk = rec ? rec.filter((_, i) => walk[b + 1 + i]).reduce((t, x) => t + x.dt, 0) : 0
    const recSec = rec ? rec.reduce((t, x) => t + x.dt, 0) : null
    return {
      atSec: Math.round(seg[0]!.at),
      durSec: Math.round(dur),
      paceSec: pace(dm / dur),
      cad: cads.length ? Math.round(cads.reduce((p, c) => p + c, 0) / cads.length) : null,
      hrPeak: hrs.length || lag.length ? Math.max(...hrs, ...lag) : null,
      recovery: rec && recSec ? (recWalk / recSec >= 0.5 ? 'walk' : 'jog') : null,
      recoverySec: recSec !== null ? Math.round(recSec) : null,
    }
  })
  base.surges = surges

  // strides: semua dorongan ≤ 30 dtk & berada di 40% akhir lari
  const lastStart = bs[Math.floor(bs.length * 0.6)]!.at
  const isStrides = surges.length >= 2 && surges.every((x) => x.durSec <= 30 && x.atSec >= lastStart)
  const reasons: string[] = []
  const noteCad = useCad && Number.isFinite(baseCad) ? `, cadence dasar ${Math.round(baseCad)} spm` : ''

  // 10L: cek respons HR — dorongan tanpa kenaikan HR biasanya percepatan selepas berhenti/menyeberang atau lonjakan GPS
  const hrCover = bs.filter((b) => b.hr !== null).length / bs.length
  const hasHr = hrCover >= 0.6
  let flatHr = false
  if (hasHr && surges.length >= 3 && !isStrides) {
    const rises = surgeGroups.map(([a], k) => {
      const pre = bs.slice(Math.max(0, a - 6), a).flatMap((x) => (x.hr !== null ? [x.hr] : []))
      const peak = surges[k]!.hrPeak
      return pre.length && peak !== null ? peak - pre.reduce((p, c) => p + c, 0) / pre.length : null
    })
    const known = rises.filter((r): r is number => r !== null)
    flatHr = known.length >= 3 && known.filter((r) => r >= SURGE_HR_RISE).length < known.length / 2
    if (flatHr) {
      const hrs = bs.flatMap((b) => (b.hr !== null ? [b.hr] : []))
      reasons.push(
        `${surges.length} percepatan pendek tanpa kenaikan HR berarti (HR ${Math.round(Math.min(...hrs))}–${Math.round(Math.max(...hrs))} bpm) — kemungkinan selepas berhenti/menyeberang atau lonjakan GPS, tidak dihitung sebagai fartlek/interval.`,
      )
    }
  }

  // 0.11.11: dorongan diukur relatif ke pace lari itu sendiri, jadi easy yang sangat pelan mudah tampak "fartlek"
  let weak = false
  if (surges.length >= 3 && !isStrides && !flatHr) {
    const share = surges.reduce((t, x) => t + x.durSec, 0) / movingSec
    const mid = median(surges.map((x) => x.paceSec))
    const slow = ref !== null && mid > ref.tempo[1]
    weak = share < SURGE_MIN_SHARE || slow
    if (weak) {
      const why = [...(share < SURGE_MIN_SHARE ? [`hanya ${Math.round(share * 100)}% dari waktu lari`] : []), ...(slow ? [`pace tengahnya ${fmtPace(mid)} /km, belum secepat tempo (${fmtPace(ref.tempo[1])} /km)`] : [])]
      reasons.push(`${surges.length} percepatan tidak dihitung sebagai fartlek/interval: ${why.join('; ')}.`)
    }
  }

  if (surges.length >= 3 && !isStrides && !flatHr && !weak) {
    const durs = surges.map((x) => x.durSec)
    const recs = surges.flatMap((x) => (x.recoverySec !== null ? [x.recoverySec] : []))
    const regular = surges.length >= 4 && cv(durs) <= 0.3 && recs.length >= 3 && cv(recs) <= 0.35
    const ps = surges.map((x) => x.paceSec)
    const recKinds = surges.flatMap((x) => (x.recovery ? [x.recovery] : []))
    const walkRec = recKinds.filter((r) => r === 'walk').length
    reasons.push(
      `${surges.length} dorongan cepat ${Math.min(...durs)}–${Math.max(...durs)} dtk, pace ${fmtPace(Math.min(...ps))}–${fmtPace(Math.max(...ps))} /km (dasar ${fmtPace(pace(baseSpeed))}${noteCad}).`,
    )
    if (recKinds.length) reasons.push(walkRec > recKinds.length / 2 ? 'Recovery di antaranya umumnya jalan kaki.' : 'Recovery di antaranya umumnya jogging.')
    reasons.push(regular ? 'Durasi dorongan & recovery teratur → pola interval.' : 'Durasi/recovery tidak seragam → pola fartlek.')
    const sure = surges.length >= 4 && useCad
    // 10L: tanpa rekaman HR, dorongan tidak bisa dipastikan sungguhan → keyakinan turun satu tingkat
    if (!hasHr) reasons.push('Tanpa rekaman HR — belum bisa dipastikan dorongan ini usaha sungguhan, keyakinan diturunkan.')
    const confidence: RunClassification['confidence'] = hasHr ? (sure ? 'high' : 'medium') : sure ? 'medium' : 'low'
    return { ...base, type: regular ? 'interval' : 'fartlek', confidence, reasons, alternatives: [regular ? 'fartlek' : 'interval'] }
  }

  if (walkPct >= 15) {
    reasons.push(`Jalan kaki ±${walkPct}% dari waktu bergerak${useCad ? ' (cadence < 128 spm)' : ''}, tanpa dorongan cepat berulang.`)
    return { ...base, type: 'run-walk', confidence: useCad ? 'high' : 'medium', reasons, alternatives: ['easy', 'recovery'] }
  }

  // ---- progresif: per km makin cepat ----
  const km: number[] = []
  {
    let acc = 0
    let t = 0
    for (let i = 0; i < bs.length; i++) {
      if (walk[i]) continue
      acc += bs[i]!.dm
      t += bs[i]!.dt
      if (acc >= 1000) {
        km.push((t / acc) * 1000)
        acc = 0
        t = 0
      }
    }
  }
  const third = Math.floor(runIdx.length / 3)
  const spd = (ix: number[]) => ix.reduce((a, i) => a + bs[i]!.dm, 0) / ix.reduce((a, i) => a + bs[i]!.dt, 0)
  const s1 = spd(runIdx.slice(0, third))
  const s3 = spd(runIdx.slice(2 * third))
  if (km.length >= 3 && s3 >= s1 * 1.06 && spearman(km) <= -0.7) {
    reasons.push(`Pace per km makin cepat: ${km.map((p) => fmtPace(p)).join(' → ')}. Sepertiga akhir ${Math.round((s3 / s1 - 1) * 100)}% lebih cepat dari awal.`)
    return { ...base, type: 'progression', confidence: km.length >= 4 ? 'high' : 'medium', reasons, alternatives: ['tempo', 'moderate'] }
  }

  // ---- tempo dengan pemanasan/pendinginan: blok cepat kontinu ≥ 10 mnt ----
  const block = blocks[0]
  if (block) {
    const seg = runIdx.filter((i) => i >= block[0] && i <= block[1])
    const rest = runIdx.filter((i) => i < block[0] || i > block[1])
    const dur = seg.reduce((t, i) => t + bs[i]!.dt, 0)
    const restDur = rest.reduce((t, i) => t + bs[i]!.dt, 0)
    if (dur >= 600 && restDur >= 300 && spd(seg) >= spd(rest) * 1.1) {
      reasons.push(`Blok cepat kontinu ${fmtMin(dur)} di ${fmtPace(pace(spd(seg)))} /km, sisanya ${fmtPace(pace(spd(rest)))} /km (pemanasan/pendinginan).`)
      return { ...base, type: 'tempo', confidence: 'medium', reasons, alternatives: ['progression', 'moderate'] }
    }
  }

  // ---- lari rata: intensitas dari patokan pace ----
  const avg = pace(spd(runIdx))
  const long = movingSec >= 90 * 60 || distM >= 16000
  reasons.push(`Pace relatif rata (variasi per km ${Math.round(cv(km) * 100)}%), rata-rata ${fmtPace(avg)} /km${noteCad}.`)
  if (!ref) {
    reasons.push('Belum ada patokan pace (program aktif atau ≥ 5 lari 12 minggu terakhir) — easy/moderate/tempo tidak bisa dibedakan dari data saja.')
    return { ...base, type: long ? 'long' : 'easy', confidence: 'low', reasons, alternatives: ['moderate', 'recovery'] }
  }
  const refTxt = ref.source === 'plan' ? 'pace program' : 'median pace lari loe 12 minggu terakhir'
  const conf = ref.source === 'plan' ? 'medium' : 'low'
  if (avg <= ref.tempo[1] + TEMPO_TOL && movingSec >= 15 * 60) {
    reasons.push(`Rata-rata secepat rentang tempo (${fmtPace(ref.tempo[0])}–${fmtPace(ref.tempo[1])}, dari ${refTxt}).`)
    return { ...base, type: 'tempo', confidence: conf, reasons, alternatives: ['race', 'moderate'] }
  }
  if (avg < ref.easy[0]) {
    reasons.push(`Lebih cepat dari batas easy ${fmtPace(ref.easy[0])} tapi belum tempo (dari ${refTxt}).`)
    return { ...base, type: long ? 'long' : 'moderate', confidence: conf, reasons, alternatives: ['easy', 'tempo'] }
  }
  if (long) {
    reasons.push(`Durasi/jarak panjang (${fmtMin(movingSec)}, ${(distM / 1000).toFixed(1)} km).`)
    return { ...base, type: 'long', confidence: conf, reasons, alternatives: ['easy'] }
  }
  if (isStrides) reasons.push(`Ada ${surges.length} akselerasi pendek (strides) di akhir.`)
  if (avg > ref.easy[1] && movingSec <= 40 * 60) {
    reasons.push(`Lebih lambat dari rentang easy & pendek → recovery (dari ${refTxt}).`)
    return { ...base, strides: isStrides ? surges.length : 0, type: 'recovery', confidence: conf, reasons, alternatives: ['easy'] }
  }
  reasons.push(`Di rentang easy ${fmtPace(ref.easy[0])}–${fmtPace(ref.easy[1])} (dari ${refTxt}).`)
  return { ...base, strides: isStrides ? surges.length : 0, type: 'easy', confidence: conf, reasons, alternatives: ['recovery', 'moderate'] }
}

// ---------- rencana vs aktual ----------

export type PlanVerdict = 'match' | 'harder' | 'easier' | 'different'

/** Jenis yang diharapkan dari sesi program. */
export function plannedRunTypes(w: Pick<PlanWorkout, 'kind' | 'title'>): RunType[] {
  if (w.kind === 'long') return ['long', 'easy']
  if (w.kind === 'easy' || w.kind === 'strides') return ['easy', 'recovery']
  if (w.kind === 'race') return ['race']
  if (/interval/i.test(w.title)) return ['interval', 'fartlek']
  if (/tempo/i.test(w.title)) return ['tempo', 'progression']
  return ['tempo', 'interval', 'fartlek', 'progression']
}

export function comparePlan(w: Pick<PlanWorkout, 'kind' | 'title'>, actual: RunType): PlanVerdict {
  const exp = plannedRunTypes(w)
  if (exp.includes(actual)) return 'match'
  const a = RANK[actual]
  const p = RANK[exp[0]!]
  if (a === null || p === null || a === p) return 'different'
  return a > p ? 'harder' : 'easier'
}

export const VERDICT_LABEL: Record<PlanVerdict, string> = {
  match: 'sesuai rencana',
  harder: 'lebih berat dari rencana',
  easier: 'lebih ringan dari rencana',
  different: 'beda jenis dari rencana',
}
