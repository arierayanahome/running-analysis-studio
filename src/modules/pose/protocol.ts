/** Pesan antara halaman dan pose worker. */

export type Delegate = 'GPU' | 'CPU'

export type ToWorker =
  | { type: 'init'; base: string; preferGpu: boolean }
  /**
   * independent = frame tidak berurutan dengan frame sebelumnya (mis. pengisi celah):
   * diproses mode IMAGE agar pelacakan antar-frame tidak memakai posisi yang salah.
   */
  | { type: 'frame'; id: number; bitmap: ImageBitmap; timestampMs: number; independent?: boolean }
  /** Mulai urutan baru (timestamp boleh mulai dari kecil lagi). */
  | { type: 'reset' }

export type FromWorker =
  | { type: 'ready'; delegate: Delegate; initMs: number; gpuError: string | null }
  | { type: 'init-error'; message: string }
  | {
      type: 'result'
      id: number
      /** null = tidak ada pose terdeteksi. */
      landmarks: Float32Array | null
      inferenceMs: number
      delegate: Delegate
    }
  | { type: 'frame-error'; id: number; message: string }
