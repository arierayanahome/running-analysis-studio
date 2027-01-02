/**
 * Analisa satu lari dari rekaman detail (Phase 7 tahap 4).
 * Setiap angka hanya dihitung bila datanya ada; selain itu null + alasan. Tidak ada skor keseluruhan.
 */
import type { ActivityStream, ConfidenceLevel } from '../storage/types'
import { readDerived, writeDerived } from './derivedStore'
import { elevationGainLoss } from './build'

export interface Split {
  /** 1-based */
  index: number
  distM: number
  movingSec: number
  paceSec: number | null
  hr: number | null
  cad: number | null
  gainM: number | null
  lossM: number | null
}

export interface BestEffort {
  label: string
  distM: number
  timeSec: number
  paceSec: number
  /** jarak awal segmen (m) */
  startM: number
}

export interface SeriesPoint {
  km: number
  pace: number | null
  hr: number | null
  cad: number | null
  ele: number | null
}

export interface StreamAnalysis {
  distanceM: number
  movingSec: number
  elapsedSec: number
  stoppedSec: number
  avgPaceSec: number | null
  splits: Split[]
  halves: { first: number | null; second: number | null; diffPct: number | null; type: 'negative' | 'even' | 'positive' | null }
  /** Variasi pace split per km (CV %) — hanya dari ≥ 3 km penuh */
  paceCvPct: number | null
  decoupling: { pct: number; ef1: number; ef2: number; caution: string[] } | null
  decouplingReason: string | null
  best: BestEffort[]
  hr: { avg: number; max: number; coveragePct: number } | null
  cad: { avg: number; coveragePct: number } | null
  ele: { gain: number; loss: number; min: number; max: number } | null
  series: SeriesPoint[]
  confidence: ConfidenceLevel
  confidenceNotes: string[]
}

const r1 = (v: number) => Math.round(v * 10) / 10
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** Indeks terakhir dengan d[i] ≤ x (array tidak menurun). */
function lowerIdx(d: readonly number[], x: number): number {
  let lo = 0
  let hi = d.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (d[mid]! <= x) lo = mid
    else hi = mid - 1
  }
  return lo
}
/** Nilai arr pada jarak x (interpolasi linier). */
function atDist(d: readonly number[], arr: readonly number[], x: number): number {
  if (x <= d[0]!) return arr[0]!
  if (x >= d.at(-1)!) return arr.at(-1)!
  const i = lowerIdx(d, x)
  const j = Math.min(i + 1, d.length - 1)
  const span = d[j]! - d[i]!
  return span > 0 ? arr[i]! + ((arr[j]! - arr[i]!) * (x - d[i]!)) / span : arr[i]!
}

/** Rata-rata berbobot waktu kanal pada rentang jarak [a, b). */
function channelAvg(s: ActivityStream, ch: (number | null)[] | null, a: number, b: number): number | null {
  if (!ch) return null
  let sum = 0
  let w = 0
  for (let i = 1; i < s.d.length; i++) {
    if (s.d[i]! <= a || s.d[i - 1]! >= b) continue
    const v = ch[i]
    if (v === null || v === undefined || !s.moving[i]) continue
    const dt = s.t[i]! - s.t[i - 1]!
    sum += v * dt
    w += dt
  }
  return w > 0 ? sum / w : null
}

const BEST: { label: string; m: number }[] = [
  { label: '1 km', m: 1000 },
  // Paket L: 2 & 7 km untuk rekor pribadi
  { label: '2 km', m: 2000 },
  { label: '5 km', m: 5000 },
  { label: '7 km', m: 7000 },
  { label: '10 km', m: 10000 },
  { label: 'Half', m: 21097.5 },
]

/** Deret per potongan jarak `bin` meter (pace dari waktu bergerak; HR/cadence rata-rata berbobot waktu). */
export function seriesAt(s: ActivityStream, bin: number): SeriesPoint[] {
  const n = s.t.length
  const mt: number[] = [0]
  for (let i = 1; i < n; i++) mt.push(mt[i - 1]! + (s.moving[i] ? s.t[i]! - s.t[i - 1]! : 0))
  const distanceM = s.d.at(-1) ?? 0
  const movingAt = (x: number) => atDist(s.d, mt, x)
  const series: SeriesPoint[] = []
  for (let a = 0; a + bin / 2 < distanceM; a += bin) {
    const b = Math.min(distanceM, a + bin)
    const mv = movingAt(b) - movingAt(a)
    const pace = mv > 0 && b - a > 0 ? mv / ((b - a) / 1000) : null
    series.push({
      km: r1(b / 1000),
      pace: pace !== null && pace >= 150 && pace <= 1200 ? Math.round(pace) : null,
      hr: round0(channelAvg(s, s.hr, a, b)),
      cad: round0(channelAvg(s, s.cad, a, b)),
      ele: s.ele ? (s.ele[lowerIdx(s.d, b)] ?? null) : null,
    })
  }
  return series
}

/**
 * Tanda pengenal isi rekaman: aktivitas, mulai, jumlah titik, jarak/waktu akhir, dan contoh titik tengah.
 * Rekaman tidak diubah setelah disimpan (impor ulang = rekaman baru dengan isi lain), jadi aman untuk cache.
 */
export function streamSig(s: ActivityStream): string {
  // 0.11.60: tanda yang sudah dihitung (rekaman beku / salinan ringkas) dipakai lagi tanpa membuka isinya
  const known = sigs.get(s)
  if (known !== undefined) return known
  const sig = rawSig(s)
  if (Object.isFrozen(s)) sigs.set(s, sig)
  return sig
}
const sigs = new WeakMap<ActivityStream, string>()
export const setStreamSig = (s: ActivityStream, sig: string) => void sigs.set(s, sig)
function rawSig(s: ActivityStream): string {
  const n = s.t.length
  // contoh ±32 titik (jarak, HR, cadence, bergerak) dirangkum jadi satu angka: murah, dan beda isi → beda tanda
  let h = 0
  const step = Math.max(1, Math.floor(n / 32))
  for (let i = 0; i < n; i += step) h = (h * 31 + Math.round(s.d[i]! * 10) + (s.hr?.[i] ?? -1) * 7 + (s.cad?.[i] ?? -1) * 13 + (s.moving[i] ? 1 : 0)) % 2147483647
  return `${s.activityId}|${s.startTime}|${n}|${s.t[n - 1]}|${s.d[n - 1]}|${h}|${s.hr ? 1 : 0}${s.cad ? 1 : 0}${s.ele ? 1 : 0}`
}

/**
 * Cache kecil berbatas (FIFO): banyak kartu menganalisis rekaman yang sama berulang kali; hasil diperlakukan read-only.
 * 0.11.16: dengan `persist`, hasil juga disimpan di HP (derivedStore) dan dipakai lagi saat aplikasi dibuka berikutnya.
 */
export function memoCache<V>(max = 3000, persist?: string) {
  const m = new Map<string, V>()
  const put = (key: string, v: V) => {
    if (m.size >= max) m.delete(m.keys().next().value as string)
    m.set(key, v)
  }
  return (key: string, make: () => V): V => {
    const hit = m.get(key)
    if (hit !== undefined) return hit
    if (persist) {
      const saved = readDerived<V>(`${persist}:${key}`)
      if (saved !== undefined) {
        put(key, saved)
        return saved
      }
    }
    const v = make()
    put(key, v)
    if (persist) writeDerived(`${persist}:${key}`, v)
    return v
  }
}
const analyzeMemo = memoCache<StreamAnalysis>(3000, 'analyze')

export function analyzeStream(s: ActivityStream): StreamAnalysis {
  return analyzeMemo(streamSig(s), () => analyzeStreamRaw(s))
}

function analyzeStreamRaw(s: ActivityStream): StreamAnalysis {
  const n = s.t.length
  const mt: number[] = [0]
  for (let i = 1; i < n; i++) mt.push(mt[i - 1]! + (s.moving[i] ? s.t[i]! - s.t[i - 1]! : 0))
  const distanceM = s.d.at(-1) ?? 0
  const movingSec = Math.round(mt.at(-1) ?? 0)
  const elapsedSec = Math.round(s.t.at(-1) ?? 0)
  const movingAt = (x: number) => atDist(s.d, mt, x)
  const elev = s.ele ? elevationGainLoss(s.ele) : null

  // ---- split per km ----
  const splits: Split[] = []
  for (let k = 0; k * 1000 < distanceM; k++) {
    const a = k * 1000
    const b = Math.min(distanceM, a + 1000)
    if (b - a < 100) break
    const mv = movingAt(b) - movingAt(a)
    const ia = lowerIdx(s.d, a)
    const ib = lowerIdx(s.d, b)
    splits.push({
      index: k + 1,
      distM: r1(b - a),
      movingSec: Math.round(mv),
      paceSec: mv > 0 ? Math.round(mv / ((b - a) / 1000)) : null,
      hr: round0(channelAvg(s, s.hr, a, b)),
      cad: round0(channelAvg(s, s.cad, a, b)),
      gainM: elev ? Math.round(elev.cg[ib]! - elev.cg[ia]!) : null,
      lossM: elev ? Math.round(elev.cl[ib]! - elev.cl[ia]!) : null,
    })
  }

  // ---- paruh awal vs akhir (berdasarkan jarak) ----
  const half = distanceM / 2
  const p1 = half > 0 ? movingAt(half) / (half / 1000) : 0
  const p2 = half > 0 ? (movingAt(distanceM) - movingAt(half)) / (half / 1000) : 0
  const okHalves = distanceM >= 2000 && p1 > 0 && p2 > 0
  const diffPct = okHalves ? r1(((p2 - p1) / p1) * 100) : null
  const halves = {
    first: okHalves ? Math.round(p1) : null,
    second: okHalves ? Math.round(p2) : null,
    diffPct,
    type: diffPct === null ? null : diffPct < -2 ? ('negative' as const) : diffPct > 2 ? ('positive' as const) : ('even' as const),
  }

  const full = splits.filter((x) => x.distM >= 999 && x.paceSec !== null).map((x) => x.paceSec!)
  const paceCvPct = full.length >= 3 ? r1((Math.sqrt(mean(full.map((p) => (p - mean(full)) ** 2))) / mean(full)) * 100) : null

  // ---- HR / cadence / elevasi ----
  const cover = (ch: (number | null)[] | null) => (ch ? ch.filter((v) => v !== null).length / n : 0)
  const hrVals = (s.hr ?? []).filter((v): v is number => v !== null)
  const hr = s.hr && hrVals.length ? { avg: Math.round(channelAvg(s, s.hr, -1, Infinity) ?? mean(hrVals)), max: Math.max(...hrVals), coveragePct: Math.round(cover(s.hr) * 100) } : null
  const cadAvg = channelAvg(s, s.cad, -1, Infinity)
  const cad = s.cad && cadAvg !== null ? { avg: Math.round(cadAvg), coveragePct: Math.round(cover(s.cad) * 100) } : null
  const eleVals = (s.ele ?? []).filter((v): v is number => v !== null)
  const ele = elev && eleVals.length ? { gain: Math.round(elev.gain), loss: Math.round(elev.loss), min: Math.round(Math.min(...eleVals)), max: Math.round(Math.max(...eleVals)) } : null

  // ---- decoupling (pace:HR paruh waktu bergerak awal vs akhir) ----
  let decoupling: StreamAnalysis['decoupling'] = null
  let decouplingReason: string | null = null
  if (!s.hr) decouplingReason = 'Tidak ada data HR di file.'
  else if (cover(s.hr) < 0.8) decouplingReason = 'Data HR kurang dari 80% titik.'
  else if (movingSec < 1800) decouplingReason = 'Butuh ≥ 30 menit lari bergerak.'
  else {
    const midIdx = mt.findIndex((v) => v >= movingSec / 2)
    const dMid = s.d[midIdx]!
    const hr1 = channelAvg(s, s.hr, -1, dMid)
    const hr2 = channelAvg(s, s.hr, dMid, Infinity)
    const v1 = dMid / mt[midIdx]!
    const v2 = (distanceM - dMid) / (movingSec - mt[midIdx]!)
    if (hr1 && hr2 && v1 > 0 && v2 > 0) {
      const ef1 = (v1 * 60) / hr1
      const ef2 = (v2 * 60) / hr2
      const caution: string[] = []
      if (elev) {
        const g1 = elev.cg[midIdx]!
        const g2 = elev.gain - g1
        if (Math.abs(g1 - g2) > 30) caution.push('Tanjakan paruh awal & akhir berbeda jauh — bisa memengaruhi angka.')
      }
      if (elapsedSec - movingSec > elapsedSec * 0.1) caution.push('Banyak berhenti (> 10% waktu) — HR bisa turun saat berhenti.')
      if (halves.type !== 'even' && halves.diffPct !== null && Math.abs(halves.diffPct) > 5) caution.push('Pace paruh awal & akhir berbeda > 5% — ini bukan lari dengan usaha rata.')
      decoupling = { pct: r1(((ef1 - ef2) / ef1) * 100), ef1: r1(ef1 * 100) / 100, ef2: r1(ef2 * 100) / 100, caution }
    } else decouplingReason = 'Data HR/pace paruh lari tidak lengkap.'
  }

  // ---- usaha terbaik di dalam lari (waktu bergerak — konsisten dengan split & pace rata-rata) ----
  const best: BestEffort[] = []
  for (const b of BEST) {
    if (distanceM < b.m) continue
    let bestT = Infinity
    let bestStart = 0
    for (let j = 0; j < n; j++) {
      if (s.d[j]! < b.m) continue
      const startD = s.d[j]! - b.m
      // lari gabungan: segmen tidak boleh melewati jeda antar bagian
      if (s.breaks?.some((bd) => startD < bd && bd < s.d[j]!)) continue
      const tt = mt[j]! - movingAt(startD)
      if (tt < bestT) {
        bestT = tt
        bestStart = startD
      }
    }
    if (Number.isFinite(bestT) && bestT / (b.m / 1000) >= 150) best.push({ label: b.label, distM: b.m, timeSec: Math.round(bestT), paceSec: Math.round(bestT / (b.m / 1000)), startM: Math.round(bestStart) })
  }

  // ---- deret untuk grafik ----
  const series = seriesAt(s, distanceM <= 5000 ? 100 : distanceM <= 15000 ? 250 : 500)

  // ---- confidence ----
  const q = s.quality
  const notes: string[] = []
  let confidence: ConfidenceLevel
  if (distanceM < 1000 || n < 60) {
    confidence = 'insufficient'
    notes.push('Rekaman terlalu pendek (< 1 km atau < 60 titik).')
  } else if (q.medianSampleSec <= 2 && q.jumps <= n * 0.005 && q.gaps <= 1) confidence = 'high'
  else if (q.medianSampleSec <= 5 && q.gaps <= 5 && q.jumps <= n * 0.02) confidence = 'medium'
  else confidence = 'low'
  if (q.medianSampleSec > 2) notes.push(`Titik direkam tiap ±${q.medianSampleSec} dtk — split & usaha terbaik kurang presisi.`)
  if (q.gaps) notes.push(`${q.gaps} jeda rekaman > 30 dtk (sinyal hilang atau jeda).`)
  if (q.jumps) notes.push(`${q.jumps} lompatan GPS dibuang dari jarak.`)
  if (q.cadDoubled) notes.push('Cadence di file tercatat per kaki — dikali 2 menjadi langkah/menit.')
  notes.push('Jarak dari GPS bisa berbeda beberapa persen dari jam/aplikasi lain.')

  return {
    distanceM: Math.round(distanceM),
    movingSec,
    elapsedSec,
    stoppedSec: Math.max(0, elapsedSec - movingSec),
    avgPaceSec: distanceM > 0 && movingSec > 0 ? Math.round(movingSec / (distanceM / 1000)) : null,
    splits,
    halves,
    paceCvPct,
    decoupling,
    decouplingReason,
    best,
    hr,
    cad,
    ele,
    series,
    confidence,
    confidenceNotes: notes,
  }
}

function round0(v: number | null) {
  return v === null ? null : Math.round(v)
}
