/**
 * Pembungkus pose worker untuk main thread: init, kirim frame (transfer ImageBitmap),
 * terima hasil sebagai Promise. Worker dibuat lazy dan dihentikan dengan dispose().
 */
import type { Delegate, FromWorker, ToWorker } from './protocol'

export interface PoseResult {
  landmarks: Float32Array | null
  inferenceMs: number
  delegate: Delegate
}

export interface PoseEngineInfo {
  delegate: Delegate
  initMs: number
  gpuError: string | null
}

export class PoseClient {
  private worker: Worker
  private nextId = 1
  private pending = new Map<number, { resolve: (r: PoseResult) => void; reject: (e: Error) => void }>()
  private ready: Promise<PoseEngineInfo>
  private disposed = false
  private rejectReady: ((e: Error) => void) | null = null

  constructor(base: string, preferGpu = true) {
    this.worker = new Worker(new URL('./pose.worker.ts', import.meta.url), { type: 'module', name: 'pose' })
    this.ready = new Promise((resolve, reject) => {
      this.rejectReady = reject
      const onInit = (ev: MessageEvent<FromWorker>) => {
        const m = ev.data
        if (m.type === 'ready') {
          this.worker.removeEventListener('message', onInit)
          resolve({ delegate: m.delegate, initMs: m.initMs, gpuError: m.gpuError })
        } else if (m.type === 'init-error') {
          this.worker.removeEventListener('message', onInit)
          reject(new Error(m.message))
        }
      }
      this.worker.addEventListener('message', onInit)
      this.worker.addEventListener('error', (e) => reject(new Error(e.message || 'Pose worker gagal dimuat.')), { once: true })
    })
    // Penolakan saat dispose tidak boleh jadi unhandled rejection bila belum ada yang menunggu.
    this.ready.catch(() => {})
    this.worker.addEventListener('message', (ev: MessageEvent<FromWorker>) => this.onMessage(ev.data))
    this.send({ type: 'init', base, preferGpu })
  }

  whenReady(): Promise<PoseEngineInfo> {
    return this.ready
  }

  /** Kirim frame ke worker. Kepemilikan bitmap berpindah ke worker (ditutup di sana). */
  detect(bitmap: ImageBitmap, timestampMs: number, independent = false): Promise<PoseResult> {
    if (this.disposed) {
      bitmap.close()
      return Promise.reject(new Error('Pose engine sudah dihentikan.'))
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.send({ type: 'frame', id, bitmap, timestampMs, independent }, [bitmap])
    })
  }

  reset() {
    this.send({ type: 'reset' })
  }

  get inFlight(): number {
    return this.pending.size
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.worker.terminate()
    // Dibatalkan saat model masih dimuat: tanpa ini whenReady() menggantung selamanya
    // (analisis tak pernah selesai & sesi tertinggal berstatus 'processing').
    this.rejectReady?.(new Error('Dibatalkan'))
    for (const p of this.pending.values()) p.reject(new Error('Dibatalkan'))
    this.pending.clear()
  }

  private send(m: ToWorker, transfer: Transferable[] = []) {
    this.worker.postMessage(m, transfer)
  }

  private onMessage(m: FromWorker) {
    if (m.type !== 'result' && m.type !== 'frame-error') return
    const p = this.pending.get(m.id)
    if (!p) return
    this.pending.delete(m.id)
    if (m.type === 'result') p.resolve({ landmarks: m.landmarks, inferenceMs: m.inferenceMs, delegate: m.delegate })
    else p.reject(new Error(m.message))
  }
}
