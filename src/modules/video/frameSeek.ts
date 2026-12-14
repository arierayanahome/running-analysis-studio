/**
 * Seek elemen <video> ke waktu tertentu dan tunggu sampai frame BARU benar-benar
 * dipresentasikan. Di Chrome Android, 'seeked' dapat tiba sebelum frame baru siap;
 * requestVideoFrameCallback memberi tahu kapan frame siap beserta mediaTime aslinya.
 */

export function waitEvent(el: HTMLMediaElement, ok: string, timeoutMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (fn: () => void) => {
      clearTimeout(timer)
      el.removeEventListener(ok, onOk)
      el.removeEventListener('error', onErr)
      signal?.removeEventListener('abort', onAbort)
      fn()
    }
    const onOk = () => done(resolve)
    const onErr = () => done(() => reject(new Error('Video gagal didekode.')))
    const onAbort = () => done(() => reject(new DOMException('Dibatalkan', 'AbortError')))
    const timer = setTimeout(() => done(() => reject(new Error('Waktu tunggu video habis.'))), timeoutMs)
    el.addEventListener(ok, onOk)
    el.addEventListener('error', onErr)
    signal?.addEventListener('abort', onAbort)
  })
}

const hasRvfc = () => typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype

/** @returns mediaTime frame yang dipresentasikan (detik), atau null bila tidak diketahui. */
export async function seekFrame(video: HTMLVideoElement, t: number, signal?: AbortSignal): Promise<number | null> {
  signal?.throwIfAborted()
  let mediaTime: number | null = null
  const presented = hasRvfc()
    ? new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 1000)
        video.requestVideoFrameCallback((_now, meta) => {
          clearTimeout(timer)
          mediaTime = meta.mediaTime
          resolve()
        })
      })
    : Promise.resolve()
  video.currentTime = Math.max(0, t)
  await waitEvent(video, 'seeked', 10_000, signal)
  await presented
  return mediaTime
}
