/**
 * Log diagnostik performa (Phase 6, spesifikasi §16). Disimpan LOKAL (tabel settings,
 * maks. 30 entri) dan hanya dibagikan manual oleh pengguna (salin teks). Tanpa video,
 * tanpa landmark, tanpa nama file.
 */
import type { AnalysisStats } from '../pose/analyzer'
import type { StudioDB } from '../storage/db'
import { getSetting, setSetting } from '../storage/settingsRepo'

export const DIAG_KEY = 'diag.log'
export const FORCE_CPU_KEY = 'ai.forceCpu'
export const MAX_ENTRIES = 30

export interface DeviceInfo {
  userAgent: string
  cores: number | null
  /** GB (perkiraan browser, dibulatkan) */
  deviceMemoryGb: number | null
  screen: string
  dpr: number
  standalone: boolean
}

export interface MemoryTrend {
  /** MB heap JS halaman utama (performance.memory, Chrome). Worker tidak termasuk. */
  startMb: number
  peakMb: number
  endMb: number
  samples: number[]
}

export interface LongTaskSummary {
  count: number
  totalMs: number
  maxMs: number
}

export interface DiagEntry {
  id: string
  at: string
  appVersion: string
  outcome: 'done' | 'cancelled' | 'error'
  error: string | null
  forceCpu: boolean
  device: DeviceInfo
  video: { width: number; height: number; fps: number | null; codec: string | null; segmentSec: number; sizeMb: number | null }
  stats: AnalysisStats | null
  valid: { analyzed: number; poseDetectedPct: number | null; readablePct: number | null } | null
  memory: MemoryTrend | null
  longTasks: LongTaskSummary | null
}

export function deviceInfo(): DeviceInfo {
  const nav = navigator as Navigator & { deviceMemory?: number }
  return {
    userAgent: nav.userAgent,
    cores: nav.hardwareConcurrency || null,
    deviceMemoryGb: nav.deviceMemory ?? null,
    screen: `${screen.width}×${screen.height}`,
    dpr: Math.round(devicePixelRatio * 100) / 100,
    standalone: matchMedia('(display-mode: standalone)').matches,
  }
}

const heapMb = (): number | null => {
  const m = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
  return m ? Math.round((m.usedJSHeapSize / 1048576) * 10) / 10 : null
}

/** Rekam memori & long task selama analisis. stop() mengembalikan ringkasan. */
export function startProbe(intervalMs = 1000): { stop(): { memory: MemoryTrend | null; longTasks: LongTaskSummary | null } } {
  const samples: number[] = []
  const first = heapMb()
  if (first !== null) samples.push(first)
  const timer = first !== null ? setInterval(() => samples.push(heapMb()!), intervalMs) : null
  const lt: LongTaskSummary = { count: 0, totalMs: 0, maxMs: 0 }
  let observer: PerformanceObserver | null = null
  try {
    if (PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
      observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          lt.count++
          lt.totalMs += e.duration
          lt.maxMs = Math.max(lt.maxMs, e.duration)
        }
      })
      observer.observe({ type: 'longtask', buffered: false })
    }
  } catch {
    observer = null
  }
  return {
    stop() {
      if (timer) clearInterval(timer)
      observer?.disconnect()
      const end = heapMb()
      if (end !== null && samples.length) samples.push(end)
      // Maks. 120 sampel disimpan (cukup untuk tren).
      const step = Math.ceil(samples.length / 120)
      const kept = samples.filter((_, i) => i % step === 0)
      return {
        memory: samples.length ? { startMb: samples[0]!, peakMb: Math.max(...samples), endMb: samples.at(-1)!, samples: kept } : null,
        longTasks: observer ? { count: lt.count, totalMs: Math.round(lt.totalMs), maxMs: Math.round(lt.maxMs) } : null,
      }
    },
  }
}

export async function listDiag(db: StudioDB): Promise<DiagEntry[]> {
  return getSetting<DiagEntry[]>(db, DIAG_KEY, [])
}

export async function addDiag(db: StudioDB, e: DiagEntry): Promise<void> {
  const list = await listDiag(db)
  await setSetting(db, DIAG_KEY, [e, ...list].slice(0, MAX_ENTRIES))
}

export async function clearDiag(db: StudioDB): Promise<void> {
  await setSetting(db, DIAG_KEY, [])
}

const f1 = (v: number | null | undefined, unit = '') => (v === null || v === undefined || !Number.isFinite(v) ? '—' : `${Math.round(v * 10) / 10}${unit}`)

/** Teks ringkas untuk disalin & dikirim manual (tanpa data pribadi selain info perangkat). */
export function diagText(list: readonly DiagEntry[]): string {
  if (!list.length) return 'Belum ada log diagnostik.'
  const d = list[0]!.device
  const out = [
    `Running Analysis Studio — diagnostik (${list.length} analisis)`,
    `Perangkat: ${d.cores ?? '?'} core · RAM ${d.deviceMemoryGb ?? '?'} GB · layar ${d.screen} @${d.dpr}x · ${d.standalone ? 'PWA terpasang' : 'browser'}`,
    `UA: ${d.userAgent}`,
    '',
  ]
  for (const e of list) {
    const s = e.stats
    out.push(
      `[${e.at.slice(0, 16).replace('T', ' ')}] ${e.outcome.toUpperCase()}${e.forceCpu ? ' (paksa CPU)' : ''} · v${e.appVersion}`,
      `  Video ${e.video.width}×${e.video.height} · ${f1(e.video.fps)} fps · ${e.video.codec ?? '?'} · segmen ${f1(e.video.segmentSec, ' s')}${e.video.sizeMb !== null ? ` · ${f1(e.video.sizeMb, ' MB')}` : ''}`,
    )
    if (s)
      out.push(
        `  ${s.delegate ?? '?'} · init ${f1(s.initMs, ' ms')} · infer avg ${f1(s.avgInferenceMs, ' ms')} p95 ${f1(s.p95InferenceMs, ' ms')} · ${f1(s.processingFps)} frame/s · total ${f1(s.elapsedMs / 1000, ' s')}`,
        `  Frame ${s.processed}/${s.totalFrames} · AI ${s.inferred} · duplikat ${s.duplicates} · tak terbaca ${s.unread} · isi celah ${s.gapFilled} · antrean maks ${s.maxInFlight} · jeda ${s.pauses} · ${s.captureMode} · input ${s.inferenceWidth}×${s.inferenceHeight}${s.gpuError ? ` · GPU error: ${s.gpuError}` : ''}`,
      )
    if (e.valid) out.push(`  Pose ${f1(e.valid.poseDetectedPct, '%')} · landmark terbaca ${f1(e.valid.readablePct, '%')} dari ${e.valid.analyzed} frame`)
    if (e.memory) out.push(`  Heap JS ${f1(e.memory.startMb)} → puncak ${f1(e.memory.peakMb)} → ${f1(e.memory.endMb, ' MB')}`)
    if (e.longTasks) out.push(`  Long task UI: ${e.longTasks.count}× · total ${e.longTasks.totalMs} ms · terlama ${e.longTasks.maxMs} ms`)
    if (e.error) out.push(`  Error: ${e.error}`)
    out.push('')
  }
  return out.join('\n')
}
