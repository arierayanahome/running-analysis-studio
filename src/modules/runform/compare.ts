/**
 * v0.10.54: bandingkan model form dengan lari sendiri — dari rekaman GPX (pace & cadence) 8 minggu terakhir.
 *
 * Rekaman dipotong jendela ±10 detik yang seluruhnya bergerak & ada cadence; tiap jendela masuk rentang pace model.
 * Panjang langkah = kecepatan ÷ (cadence/60). Waktu napak & pantulan tidak ada di GPX → tidak ditebak.
 */
import type { ActivityStream } from '../storage/types'
import type { RunFormModelId } from './runForm'

/** Rentang pace (dtk/km, [min, max)) per model — bersambung tanpa celah. */
export const MODEL_BANDS: Record<RunFormModelId, [number, number]> = {
  strides: [0, 240],
  'pace-4': [240, 300],
  'pace-5-6': [300, 420],
  'pace-7-8': [420, 480],
  'slow-jog': [480, 720],
}
export const COMPARE_WEEKS = 8
/** minimal 3 menit data di rentang pace agar angka ditampilkan */
export const MIN_SEC = 180
const WIN = 10
/** di bawah ini dianggap jalan kaki (cadence jalan ±100–125 spm), tidak dihitung sebagai lari */
export const WALK_CAD = 130

export interface FormActual {
  sec: number
  runs: number
  cadence: number | null
  stepM: number | null
}

const median = (xs: { v: number; w: number }[]): number | null => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a.v - b.v)
  const half = s.reduce((a, x) => a + x.w, 0) / 2
  let acc = 0
  for (const x of s) if ((acc += x.w) >= half) return x.v
  return s.at(-1)!.v
}

export function formActuals(streams: readonly ActivityStream[], nowMs: number): Record<RunFormModelId, FormActual> {
  const since = nowMs - COMPARE_WEEKS * 7 * 86_400_000
  const acc = new Map<RunFormModelId, { cad: { v: number; w: number }[]; step: { v: number; w: number }[]; sec: number; runs: Set<string> }>()
  const ids = Object.keys(MODEL_BANDS) as RunFormModelId[]
  for (const id of ids) acc.set(id, { cad: [], step: [], sec: 0, runs: new Set() })
  for (const s of streams) {
    if (!s.cad || s.startTime < since || s.startTime > nowMs) continue
    const { t, d, moving, cad } = s
    let i = 0
    while (i < t.length - 1) {
      let j = i + 1
      while (j < t.length && t[j]! - t[i]! < WIN) j++
      if (j >= t.length) break
      const dt = t[j]! - t[i]!
      let ok = dt <= WIN * 2
      let cs = 0
      let cn = 0
      for (let k = i; k <= j && ok; k++) {
        if (!moving[k]) ok = false
        const c = cad[k]
        if (c != null && c > 0) {
          cs += c
          cn++
        }
      }
      if (ok && cn > 0 && s.breaks?.some((b) => b > d[i]! && b <= d[j]!) !== true) {
        const v = (d[j]! - d[i]!) / dt
        const c = cs / cn
        if (v > 0.5 && c >= WALK_CAD && c <= 230) {
          const pace = 1000 / v
          const id = ids.find((x) => pace >= MODEL_BANDS[x][0] && pace < MODEL_BANDS[x][1])
          if (id) {
            const a = acc.get(id)!
            a.cad.push({ v: c, w: dt })
            a.step.push({ v: v / (c / 60), w: dt })
            a.sec += dt
            a.runs.add(s.activityId)
          }
        }
      }
      i = j
    }
  }
  const out = {} as Record<RunFormModelId, FormActual>
  for (const id of ids) {
    const a = acc.get(id)!
    const enough = a.sec >= MIN_SEC
    const cadence = enough ? median(a.cad) : null
    const stepM = enough ? median(a.step) : null
    out[id] = { sec: Math.round(a.sec), runs: a.runs.size, cadence: cadence === null ? null : Math.round(cadence), stepM: stepM === null ? null : Math.round(stepM * 100) / 100 }
  }
  return out
}

/** Kalimat netral perbandingan cadence (bukan patokan wajib). */
export function cadenceNote(model: number, actual: number): string {
  const diff = actual - model
  if (Math.abs(diff) <= 4) return 'Cadence kamu sudah dekat dengan model.'
  if (diff < 0)
    return `Cadence kamu ${-diff} spm di bawah model. Wajar berbeda (tinggi badan, kaki). Bila ingin, naikkan bertahap ±5% (sekitar ${Math.round(actual * 1.05)}) dengan langkah sedikit lebih pendek — metronom di tab Metronom bisa membantu.`
  return `Cadence kamu ${diff} spm di atas model — tidak masalah selama terasa nyaman.`
}
