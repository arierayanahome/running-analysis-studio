/**
 * 0.11.58: sebagian jam menulis HR tiap detik tetapi posisi GPS yang sama beberapa detik berturut-turut, lalu melompat.
 * Detik yang posisinya belum berubah dulu dianggap berhenti, sehingga waktu bergerak (dan waktu per zona HR) terlalu pendek.
 * Di sini jarak lompatan dibagi rata ke rentang itu, hanya bila rentangnya ≤ HELD_MAX_SEC dan kecepatannya kecepatan lari/jalan.
 */
import type { ActivityStream } from '../storage/types'

export const HELD_MAX_SEC = 10
/** kecepatan (m/dtk) yang dianggap bergerak / lompatan GPS — sama dengan buildStream */
export const MIN_MOVING_SPEED = 0.5
export const MAX_SPEED = 8
const SAME_M = 0.05

/** Rentang [from..to] (indeks segmen, inklusif) yang posisinya tertahan, beserta kecepatannya. */
export function heldSpans(t: readonly number[], seg: readonly number[]): { from: number; to: number; speed: number }[] {
  const out: { from: number; to: number; speed: number }[] = []
  for (let i = 1; i < seg.length; i++) {
    if (seg[i]! >= SAME_M) continue
    const from = i
    while (i < seg.length && seg[i]! < SAME_M) i++
    if (i >= seg.length) break
    const sec = t[i]! - t[from - 1]!
    const speed = sec > 0 ? seg[i]! / sec : Infinity
    if (sec <= HELD_MAX_SEC && speed >= MIN_MOVING_SPEED && speed <= MAX_SPEED) out.push({ from, to: i, speed })
  }
  return out
}

const cache = new WeakMap<ActivityStream, ActivityStream>()
/** Rekaman lama (tersimpan sebelum 0.11.58) dengan posisi tertahan yang sudah diratakan; tanpa masalah → objek yang sama. */
export function unheldStream(s: ActivityStream): ActivityStream {
  const hit = cache.get(s)
  if (hit) return hit
  const spans = heldSpans(s.t, s.d.map((v, i) => (i ? v - s.d[i - 1]! : 0))).filter((x) => s.moving[x.to])
  let out = s
  if (spans.length) {
    const d = [...s.d]
    const moving = [...s.moving]
    for (const { from, to, speed } of spans)
      for (let i = from; i <= to; i++) {
        moving[i] = true
        if (i < to) d[i] = d[from - 1]! + speed * (s.t[i]! - s.t[from - 1]!)
      }
    out = { ...s, d, moving }
  }
  cache.set(s, out)
  return out
}
