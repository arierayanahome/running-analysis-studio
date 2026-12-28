/// <reference lib="webworker" />
/**
 * KHUSUS UJI e2e (0.11.15): pengganti pose worker yang menjawab dengan landmark pelari SINTETIS
 * (generator unit test, tampak samping kanan, 180 spm). Dipasang lewat page.route oleh skrip uji;
 * tidak pernah dibundel ke aplikasi. Video uji adalah pola testsrc tanpa orang.
 */
import { syntheticRunner } from '../../src/modules/biomechanics/synthetic'
import type { FromWorker, ToWorker } from '../../src/modules/pose/protocol'

declare const self: DedicatedWorkerGlobalScope
const FPS = 120
const DUR = 8
const frames = syntheticRunner({ fps: FPS, duration: DUR, cadence: 180, trunkLean: 7, width: 1920, height: 1080 })
const post = (m: FromWorker, t: Transferable[] = []) => self.postMessage(m, t)

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const m = ev.data
  if (m.type === 'init') post({ type: 'ready', delegate: 'CPU', initMs: 1, gpuError: null })
  else if (m.type === 'frame') {
    m.bitmap.close()
    const i = Math.min(frames.length - 1, Math.round(((m.timestampMs / 1000) % DUR) * FPS))
    const lm = new Float32Array(frames[i]!.landmarks!)
    // seluruh badan bergeser maju 200 px/dtk (pelari melintas kamera) & memantul ±10 px tiap langkah (sudut & posisi relatif tetap)
    const t = i / FPS
    const dx = (200 * t - 500) / 1920
    const dy = (10 * Math.cos(2 * Math.PI * 3 * t)) / 1080
    for (let k = 0; k < lm.length; k += 5) {
      lm[k] += dx
      lm[k + 1] += dy
    }
    post({ type: 'result', id: m.id, landmarks: lm, inferenceMs: 2, delegate: 'CPU' }, [lm.buffer])
  }
}
