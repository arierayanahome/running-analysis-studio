import { ChevronDown, ChevronLeft, ChevronRight, ImageDown, Pause, Play, Repeat, Scissors } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/cn'
import { useToday } from '../../lib/today'
import { formatClock, timeToFrame } from '../../modules/video/frameClock'
import { containRect } from '../../modules/pose/skeleton'
import { icNav, paintOverlay, SIDE_NAME, type SkeletonOverlay } from '../../modules/pose/guides'
import { PHASE_LABEL, phaseAt, type GaitEvent } from '../../modules/biomechanics'
import { studio, useStudio, type Segment } from './studioStore'
import { PLAYBACK_RATES, usePlayer } from './usePlayer'
import { SaveFrameSheet } from './SaveFrameSheet'
import type { CaptionInfo } from '../../modules/pose/frameImage'

interface PlayerPanelProps {
  url: string
  fps: number | null
  frameCount: number | null
  segment: Segment | null
  duration: number | null
  /** Video diputar dari salinan di memori (fallback Android). */
  inMemory: boolean
  /** Landmark per frame untuk skeleton overlay (null = tidak digambar). */
  overlay: SkeletonOverlay | null
  /** Analisa AI berjalan: pemutar dijeda agar decoder HP tidak berebut. */
  busy?: boolean
  /** Event gait (IC/MS/TO) untuk penanda timeline & label fase. */
  events?: readonly GaitEvent[] | null
  /** 0.11.15: data keterangan untuk Simpan frame (PNG) */
  capture?: Pick<CaptionInfo, 'view' | 'metrics' | 'date' | 'fileName'>
}

export type { SkeletonOverlay }

const MIN_SEGMENT = 0.2

export function PlayerPanel({ url, fps, frameCount, segment, duration, inMemory, overlay, busy = false, events = null, capture }: PlayerPanelProps) {
  const [saveOpen, setSaveOpen] = useState(false)
  const today = useToday()
  const memoryNote = inMemory ? ' · memori' : ''
  const videoRef = useRef<HTMLVideoElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const p = usePlayer(videoRef, fps, segment)
  const { toggle, step, seek } = p
  const dur = duration ?? 0
  const seekRequest = useStudio().seekRequest
  const lastSeek = useRef(seekRequest?.n ?? 0)

  // Lompat ke waktu yang diminta (kartu hasil biomekanika).
  useEffect(() => {
    if (!seekRequest || seekRequest.n === lastSeek.current) return
    lastSeek.current = seekRequest.n
    videoRef.current?.pause()
    seek(seekRequest.t)
    videoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [seekRequest, seek])

  useEffect(() => {
    if (busy) videoRef.current?.pause()
  }, [busy])

  // Skeleton overlay: digambar ulang setiap frame yang ditampilkan berubah.
  const drawRef = useRef<() => void>(() => {})
  useEffect(() => {
    drawRef.current = () => {
      const v = videoRef.current
      const c = overlayRef.current
      const ctx = c?.getContext('2d')
      if (!v || !c || !ctx) return
      ctx.clearRect(0, 0, c.width, c.height)
      if (!overlay) return
      const dpr = c.width / Math.max(1, c.clientWidth)
      const rect = containRect(c.width, c.height, v.videoWidth, v.videoHeight)
      paintOverlay(ctx, overlay, p.time, rect, dpr)
    }
    drawRef.current()
  }, [overlay, p.time])

  // Kanvas overlay mengikuti ukuran tampilan video.
  useEffect(() => {
    const v = videoRef.current
    const c = overlayRef.current
    if (!v || !c) return
    const ro = new ResizeObserver(() => {
      const r = v.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      c.width = Math.round(r.width * dpr)
      c.height = Math.round(r.height * dpr)
      drawRef.current()
    })
    ro.observe(v)
    return () => ro.disconnect()
  }, [])

  // Pintasan keyboard (desktop): spasi = play/pause, panah = frame.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.key === ' ') {
        e.preventDefault()
        toggle()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        step(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle, step])

  const frame = fps ? timeToFrame(p.time, fps) : null
  const setStart = () =>
    segment &&
    studio.setSegment({
      start: Math.min(p.time, segment.end - MIN_SEGMENT),
      end: segment.end,
    })
  const setEnd = () =>
    segment &&
    studio.setSegment({
      start: segment.start,
      end: Math.max(p.time, segment.start + MIN_SEGMENT),
    })
  const pct = (t: number) => (dur > 0 ? (t / dur) * 100 : 0)
  // 0.11.15: loncat antar initial contact (toleransi setengah frame)
  const nav = icNav(events, p.time, fps ? 0.5 / fps + 1e-3 : 0.02)
  const goIc = (t: number | null) => {
    if (t === null) return
    videoRef.current?.pause()
    seek(t)
  }

  return (
    <div className="space-y-3">
      <div data-no-swipe className="relative -mx-4 overflow-hidden bg-black sm:mx-0 sm:rounded-2xl">
        <video
          ref={videoRef}
          src={url}
          playsInline
          muted
          preload="auto"
          onClick={p.toggle}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            studio.setElementMeta({
              width: v.videoWidth,
              height: v.videoHeight,
              duration: v.duration,
            })
          }}
          onLoadedData={() => studio.setElementReady()}
          onError={(e) => {
            const v = e.currentTarget
            const msg = v.error?.message || 'tanpa pesan'
            studio.setPlaybackError(v.error?.code, `${msg} · ready ${v.readyState} · net ${v.networkState} · t ${v.currentTime.toFixed(2)}${memoryNote}`)
          }}
          className="mx-auto block max-h-[60dvh] w-full object-contain"
        />
        <canvas ref={overlayRef} data-testid="skeleton-overlay" aria-hidden className="pointer-events-none absolute inset-0 m-auto h-full w-full" />
        {!p.playing && (
          <button
            type="button"
            onClick={p.toggle}
            aria-label="Putar"
            className={cn(
              'absolute grid place-items-center rounded-full bg-black/55 text-white backdrop-blur',
              // dengan skeleton, tombol ke pojok agar tidak menutupi pelari
              overlay ? 'bottom-3 left-3 size-11' : 'left-1/2 top-1/2 size-14 -translate-x-1/2 -translate-y-1/2',
            )}
          >
            <Play size={overlay ? 20 : 26} className="translate-x-0.5" fill="currentColor" />
          </button>
        )}
      </div>

      <div className="flex items-baseline justify-between text-xs tabular-nums text-ink-2">
        <span className="text-sm font-medium text-ink">{formatClock(p.time)}</span>
        <span>{frame !== null ? `Frame ${frame + 1}${frameCount ? ` / ${frameCount}` : ''}` : 'Frame: FPS tidak diketahui'}</span>
        <span>{formatClock(dur)}</span>
      </div>

      <div data-no-swipe>
        <input
          type="range"
          aria-label="Timeline video"
          min={0}
          max={dur || 0}
          step={fps ? 1 / fps : 0.01}
          value={Math.min(p.time, dur)}
          onChange={(e) => p.seek(Number(e.currentTarget.value))}
          className="block h-10 w-full cursor-pointer accent-volt"
        />
        {events && events.length > 0 && dur > 0 && (
          <div aria-label="Penanda event gait" className="relative mx-2 mt-1 h-6">
            {events
              .filter((e) => e.type !== 'MS')
              .map((e) => (
                <button
                  key={`${e.type}-${e.side}-${e.frameIndex}`}
                  type="button"
                  data-event={e.type}
                  aria-label={`${e.type === 'IC' ? 'Initial contact' : 'Toe-off'} kaki ${e.side === 'left' ? 'kiri' : 'kanan'} ${e.timestamp.toFixed(2)} s`}
                  onClick={() => {
                    videoRef.current?.pause()
                    seek(e.timestamp)
                  }}
                  className="absolute top-0 h-6 w-3 -translate-x-1/2"
                  style={{ left: `${pct(e.timestamp)}%` }}
                >
                  <span
                    className={cn(
                      'mx-auto block w-0.5 rounded-full',
                      e.type === 'IC' ? 'h-4 bg-volt' : 'mt-2 h-2.5 bg-ink-2',
                      e.side === 'right' && 'opacity-60',
                    )}
                  />
                </button>
              ))}
          </div>
        )}
        {segment && (
          <div aria-label="Rentang segmen" className="relative mx-2 h-1.5 rounded-full bg-surface-2">
            <div
              className="absolute inset-y-0 rounded-full bg-volt/70"
              style={{
                left: `${pct(segment.start)}%`,
                width: `${pct(segment.end - segment.start)}%`,
              }}
            />
          </div>
        )}
      </div>

      {events && events.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2" aria-live="polite">
          {(['left', 'right'] as const).map((side) => {
            const ph = phaseAt(events, side, p.time)
            return (
              <span key={side} data-testid={`phase-${side}`}>
                Kaki {side === 'left' ? 'kiri' : 'kanan'}: <span className="text-ink">{ph ? PHASE_LABEL[ph] : '—'}</span>
              </span>
            )
          })}
          <span className="text-ink-3">
            <span className="mr-1 inline-block h-2.5 w-0.5 bg-volt align-middle" />
            IC
            <span className="ml-2 mr-1 inline-block h-2 w-0.5 bg-ink-2 align-middle" />
            TO · fase perkiraan
          </span>
        </div>
      )}

      {nav.total > 0 && (
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2" data-ic-nav>
          <button
            type="button"
            onClick={() => goIc(nav.prev)}
            disabled={nav.prev === null}
            aria-label="Initial contact sebelumnya"
            className="inline-flex h-11 items-center gap-1 rounded-xl border border-volt/40 px-3 text-sm font-medium text-volt disabled:border-line disabled:text-ink-3"
            data-ic-prev
          >
            <ChevronLeft size={16} aria-hidden /> IC
          </button>
          <p className="text-center text-xs leading-tight text-ink-2" aria-live="polite" data-ic-label>
            {nav.current ? (
              <>
                <span className="block text-sm font-semibold text-ink">
                  IC {nav.current.n} dari {nav.total}
                </span>
                kaki {SIDE_NAME[nav.current.side]} · {nav.current.timestamp.toFixed(2)} s
              </>
            ) : (
              <>
                <span className="block text-sm font-semibold text-ink">{nav.total} initial contact</span>
                loncat ke pendaratan kaki
              </>
            )}
          </p>
          <button
            type="button"
            onClick={() => goIc(nav.next)}
            disabled={nav.next === null}
            aria-label="Initial contact berikutnya"
            className="inline-flex h-11 items-center gap-1 rounded-xl border border-volt/40 px-3 text-sm font-medium text-volt disabled:border-line disabled:text-ink-3"
            data-ic-next
          >
            IC <ChevronRight size={16} aria-hidden />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => p.step(-1)} disabled={!fps} aria-label="Frame sebelumnya" className={ctl}>
          <ChevronLeft size={22} />
        </button>
        <button
          type="button"
          onClick={p.toggle}
          aria-label={p.playing ? 'Jeda' : 'Putar'}
          className="grid size-14 place-items-center rounded-full bg-volt text-volt-ink"
        >
          {p.playing ? <Pause size={24} fill="currentColor" /> : <Play size={24} className="translate-x-0.5" fill="currentColor" />}
        </button>
        <button type="button" onClick={() => p.step(1)} disabled={!fps} aria-label="Frame berikutnya" className={ctl}>
          <ChevronRight size={22} />
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div role="group" aria-label="Kecepatan putar" className="flex rounded-xl border border-line bg-surface p-1">
          {PLAYBACK_RATES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={p.rate === r}
              onClick={() => p.setRate(r)}
              className={cn(
                'h-9 min-w-12 rounded-lg px-2 text-sm font-medium tabular-nums',
                p.rate === r ? 'bg-surface-2 text-ink ring-1 ring-line-strong' : 'text-ink-3',
              )}
            >
              {r}×
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={p.loopSegment}
          onClick={() => p.setLoopSegment(!p.loopSegment)}
          className={cn(
            'inline-flex h-11 items-center gap-1.5 rounded-xl border px-3 text-sm',
            p.loopSegment ? 'border-volt/40 bg-volt/10 text-volt' : 'border-line text-ink-3',
          )}
        >
          <Repeat size={16} /> Ulang
        </button>
      </div>
      {p.rate < 1 && <p className="text-xs text-ink-3">Slow motion hanya memperlambat tampilan — jumlah frame data tetap sama.</p>}

      {/* 0.11.15: simpan frame yang tampil (+ overlay) sebagai PNG; aktif saat dijeda */}
      <button
        type="button"
        onClick={() => setSaveOpen(true)}
        disabled={p.playing || busy}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-medium text-ink disabled:text-ink-3"
        data-save-frame-open
      >
        <ImageDown size={16} aria-hidden /> Simpan frame ini (PNG)
      </button>
      <SaveFrameSheet
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        videoRef={videoRef}
        overlay={overlay}
        info={{ t: p.time, ic: nav.current, view: capture?.view ?? 'unknown', metrics: capture?.metrics ?? null, date: capture?.date ?? today, fileName: capture?.fileName ?? null }}
      />

      {segment && (
        <details data-no-swipe className="group rounded-2xl border border-line bg-surface">
          <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm [&::-webkit-details-marker]:hidden">
            <Scissors size={15} className="shrink-0 text-ink-2" aria-hidden />
            <span className="font-medium text-ink">Segmen analisa</span>
            <span className="min-w-0 flex-1 truncate text-right tabular-nums text-ink-2">
              {formatClock(segment.start)} – {formatClock(segment.end)}
            </span>
            <ChevronDown size={16} className="shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="px-3 pb-3">
            <div className="grid grid-cols-2 gap-2">
              <SegmentButton label="Mulai" value={segment.start} onSet={setStart} />
              <SegmentButton label="Selesai" value={segment.end} onSet={setEnd} />
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-ink-2">
              <span className="tabular-nums">Durasi {(segment.end - segment.start).toFixed(2)} s</span>
              <button type="button" onClick={() => studio.setSegment({ start: 0, end: dur })} className="rounded-lg px-2 py-1.5 font-medium text-volt">
                Seluruh video
              </button>
            </div>
            <p className="mt-1 text-xs text-ink-3">Putar/geser ke posisi, lalu ketuk Mulai atau Selesai untuk menetapkan batas.</p>
          </div>
        </details>
      )}
    </div>
  )
}

const ctl = 'grid size-12 place-items-center rounded-full border border-line bg-surface text-ink disabled:opacity-30'

function SegmentButton({ label, value, onSet }: { label: string; value: number; onSet: () => void }) {
  return (
    <button type="button" onClick={onSet} className="flex flex-col items-start rounded-xl border border-line-strong bg-surface-2 px-3 py-2 text-left">
      <span className="text-[11px] text-ink-3">{label} · set ke posisi kini</span>
      <span className="text-sm font-medium tabular-nums text-ink">{formatClock(value)}</span>
    </button>
  )
}
