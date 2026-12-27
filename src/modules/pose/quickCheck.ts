/**
 * Cek cepat sebelum analisa penuh (v0.10.97): pose pada ±12 frame tersebar di segmen.
 * Tidak menilai cara lari — hanya "apakah video ini bisa dianalisa dengan baik":
 * pelari terdeteksi, badan utuh (kaki & kepala), ukuran di layar, sudut kamera, panjang segmen.
 * Frame tidak disimpan.
 */
import { FRONTAL_MIN_RATIO, SIDE_MAX_RATIO } from '../biomechanics/analyze'
import type { CameraAngle } from '../storage/types'
import { seekFrame } from '../video/frameSeek'
import { inferenceSize } from './analyzer'
import type { PoseClient } from './poseClient'

export const QUICK_FRAMES = 12
/** Segmen di bawah ini kemungkinan < 6 langkah (High butuh ≥ 6) pada 150–180 spm. */
export const QUICK_MIN_SEGMENT_SEC = 3

export type QuickStatus = 'ok' | 'warn' | 'bad'
export interface QuickItem {
  key: 'pose' | 'body' | 'size' | 'angle' | 'segment'
  status: QuickStatus
  title: string
  detail: string
}
export interface QuickResult {
  overall: 'ready' | 'warn' | 'bad'
  items: QuickItem[]
  frames: number
  detected: number
}

const N = 33
const vis = (f: Float32Array, i: number) => {
  const v = f[i * 5 + 3]!
  const p = f[i * 5 + 4]!
  return Number.isFinite(v) && Math.min(v, Number.isFinite(p) ? p : v) >= 0.5
}
const pt = (f: Float32Array, i: number, w: number, h: number) => (vis(f, i) ? { x: f[i * 5]! * w, y: f[i * 5 + 1]! * h } : null)
const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}
const pct = (a: number, b: number) => (b > 0 ? a / b : 0)
const fmt = (v: number, d = 0) => v.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })

export function evaluateQuick(input: { frames: readonly (Float32Array | null)[]; width: number; height: number; angle: CameraAngle | null; segmentSec: number }): QuickResult {
  const { width: w, height: h, angle, segmentSec } = input
  const n = input.frames.length
  const poses = input.frames.filter((f): f is Float32Array => !!f && f.length >= N * 5)
  const items: QuickItem[] = []

  // 1) pelari terdeteksi
  const share = pct(poses.length, n)
  items.push({
    key: 'pose',
    status: share >= 0.8 ? 'ok' : share >= 0.5 ? 'warn' : 'bad',
    title: share >= 0.8 ? `Pelari terdeteksi di ${poses.length} dari ${n} frame` : `Pelari hanya terdeteksi di ${poses.length} dari ${n} frame`,
    detail: share >= 0.8 ? 'cukup untuk dilacak sepanjang segmen' : 'pastikan seluruh badan pelari terlihat, tidak terhalang, dan cahaya cukup',
  })

  if (poses.length) {
    // 2) badan utuh: minimal satu pergelangan kaki & kepala (hidung/telinga) terlihat
    const noFeet = poses.filter((f) => !vis(f, 27) && !vis(f, 28)).length
    const noHead = poses.filter((f) => !vis(f, 0) && !vis(f, 7) && !vis(f, 8)).length
    const feet = pct(noFeet, poses.length)
    const head = pct(noHead, poses.length)
    if (feet > 0.1)
      items.push({
        key: 'body',
        status: feet > 0.3 ? 'bad' : 'warn',
        title: 'Kaki terpotong di bawah',
        detail: `pergelangan kaki tidak terlihat di ${noFeet} dari ${poses.length} frame → mundurkan HP ±1 m atau taruh kamera setinggi pinggul`,
      })
    else if (head > 0.1)
      items.push({ key: 'body', status: 'warn', title: 'Kepala terpotong di atas', detail: `kepala tidak terlihat di ${noHead} dari ${poses.length} frame → posisi kepala tidak bisa diukur` })
    else items.push({ key: 'body', status: 'ok', title: 'Badan terlihat utuh', detail: 'kepala sampai pergelangan kaki terlihat' })

    // 3) ukuran pelari di layar (tinggi hidung/bahu → pergelangan kaki)
    const heights: number[] = []
    for (const f of poses) {
      const top = pt(f, 0, w, h) ?? pt(f, 11, w, h) ?? pt(f, 12, w, h)
      const ys = [pt(f, 27, w, h), pt(f, 28, w, h)].filter((p) => p !== null).map((p) => p.y)
      if (top && ys.length) heights.push((Math.max(...ys) - top.y) / h)
    }
    const size = median(heights)
    if (size !== null)
      items.push(
        size < 0.3
          ? { key: 'size', status: 'warn', title: `Pelari kecil di layar (${fmt(size * 100)}% tinggi frame)`, detail: 'dekatkan HP agar pelari ±50–80% tinggi frame — sendi lebih mudah dibaca' }
          : { key: 'size', status: 'ok', title: `Ukuran pelari cukup (${fmt(size * 100)}% tinggi frame)`, detail: 'sendi cukup besar untuk dibaca' },
      )

    // 4) sudut kamera: lebar bahu ÷ panjang batang tubuh (sama dengan mesin biomekanika)
    const ratios: number[] = []
    for (const f of poses) {
      const ls = pt(f, 11, w, h)
      const rs = pt(f, 12, w, h)
      const lh = pt(f, 23, w, h)
      const rh = pt(f, 24, w, h)
      if (!ls || !rs || !lh || !rh) continue
      const torso = Math.hypot((ls.x + rs.x) / 2 - (lh.x + rh.x) / 2, (ls.y + rs.y) / 2 - (lh.y + rh.y) / 2)
      if (torso > 1) ratios.push(Math.abs(rs.x - ls.x) / torso)
    }
    const ratio = median(ratios)
    const side = angle === 'side-left' || angle === 'side-right'
    const frontal = angle === 'front' || angle === 'rear'
    if (ratio !== null && (side || frontal)) {
      const fits = side ? ratio <= SIDE_MAX_RATIO : ratio >= FRONTAL_MIN_RATIO
      items.push(
        fits
          ? { key: 'angle', status: 'ok', title: `Sudut kamera: ${side ? 'samping' : 'depan/belakang'}`, detail: side ? 'cocok untuk sudut lutut, pinggul, posisi kaki' : 'cocok untuk condong samping, panggul, lengan' }
          : side
            ? { key: 'angle', status: 'bad', title: 'Kamera tampak diagonal, bukan samping', detail: 'bahu terlihat melebar → rekam tegak lurus arah lari, atau pilih sudut depan/belakang' }
            : { key: 'angle', status: 'bad', title: 'Tampak dari samping, bukan depan/belakang', detail: 'bahu bertumpuk → pilih sudut samping, atau rekam dari depan/belakang' },
      )
    }
  }

  // 5) panjang segmen
  items.push(
    segmentSec < QUICK_MIN_SEGMENT_SEC
      ? { key: 'segment', status: 'warn', title: `Segmen ${fmt(segmentSec, 1)} dtk — kemungkinan < 6 langkah`, detail: 'keyakinan Tinggi butuh ≥ 6 langkah → pilih segmen ≥ 3 dtk' }
      : { key: 'segment', status: 'ok', title: `Segmen ${fmt(segmentSec, 1)} dtk`, detail: `perkiraan ${fmt(segmentSec * 2.5)}–${fmt(segmentSec * 3)} langkah pada 150–180 spm` },
  )

  const overall = items.some((i) => i.status === 'bad') ? 'bad' : items.some((i) => i.status === 'warn') ? 'warn' : 'ready'
  return { overall, items, frames: n, detected: poses.length }
}

/** Waktu sampel tersebar merata di dalam segmen (hindari tepi). */
export function quickTimes(start: number, end: number, n = QUICK_FRAMES): number[] {
  const len = Math.max(0, end - start)
  return Array.from({ length: n }, (_, i) => start + (len * (i + 0.5)) / n)
}

/** Ambil frame (seek) & jalankan pose mode gambar. ±2–4 dtk di HP; dapat dibatalkan. */
export async function runQuickCheck(opts: {
  url: string
  start: number
  end: number
  width: number
  height: number
  angle: CameraAngle | null
  client: PoseClient
  signal?: AbortSignal
}): Promise<QuickResult> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = opts.url
  try {
    await opts.client.whenReady()
    const size = inferenceSize(opts.width, opts.height)
    const frames: (Float32Array | null)[] = []
    for (const t of quickTimes(opts.start, opts.end)) {
      opts.signal?.throwIfAborted()
      try {
        await seekFrame(video, t, opts.signal)
        const bmp = await createImageBitmap(video, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'medium' })
        frames.push((await opts.client.detect(bmp, t * 1000, true)).landmarks)
      } catch (e) {
        if (opts.signal?.aborted) throw e
        frames.push(null)
      }
    }
    return evaluateQuick({ frames, width: opts.width, height: opts.height, angle: opts.angle, segmentSec: opts.end - opts.start })
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}
