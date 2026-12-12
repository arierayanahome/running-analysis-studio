/**
 * Konversi waktu <-> indeks frame. Timestamp asli selalu dipertahankan.
 *
 * Seek ke frame i memakai titik TENGAH frame ((i + 0.5) / fps) agar tidak jatuh
 * tepat di batas dua frame (yang membuat browser bisa menampilkan frame sebelumnya).
 */
export function frameDuration(fps: number): number {
  return 1 / fps
}

export function timeToFrame(t: number, fps: number): number {
  return Math.max(0, Math.floor(t * fps + 1e-6))
}

export function frameToSeekTime(index: number, fps: number): number {
  return (Math.max(0, index) + 0.5) / fps
}

/** Waktu seek untuk maju/mundur `delta` frame dari waktu sekarang, dibatasi ke [0, duration]. */
export function stepTime(current: number, delta: number, fps: number, duration: number): number {
  const last = Math.max(0, Math.ceil(duration * fps) - 1)
  const target = Math.min(last, Math.max(0, timeToFrame(current, fps) + delta))
  return Math.min(duration, frameToSeekTime(target, fps))
}

export function formatClock(t: number): string {
  if (!Number.isFinite(t) || t < 0) return '0:00.000'
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return `${m}:${s.toFixed(3).padStart(6, '0')}`
}
