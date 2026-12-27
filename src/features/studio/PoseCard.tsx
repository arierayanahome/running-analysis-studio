import { Activity, Loader2, Play, RotateCcw, ScanLine, Square } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { CONFIDENCE } from '../../components/ui/ConfidenceBadge'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { cn } from '../../lib/cn'
import { MAX_SEGMENT_SEC, planFrames } from '../../modules/pose/analyzer'
import type { ConfidenceLevel } from '../../modules/storage/types'
import { AiModelCard } from '../ai/AiModelCard'
import { useAi } from '../ai/aiStore'
import { QuickCheckList } from './QuickCheckList'
import { studio, type StudioState } from './studioStore'

const fmt = (v: number, d = 0) =>
  v.toLocaleString('id-ID', {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  })
const LEVELS: ConfidenceLevel[] = ['high', 'medium', 'low', 'insufficient']
const LEVEL_BG: Record<ConfidenceLevel, string> = {
  high: 'bg-ok',
  medium: 'bg-warn',
  low: 'bg-low',
  insufficient: 'bg-none',
}

/** Tanpa bingkai kartu (di dalam langkah persiapan); judul tetap ada untuk pembaca layar. */
function Bare({ children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="sr-only">Analisa AI · pose</h3>
      {children}
    </section>
  )
}

export function PoseCard({ s, bare = false }: { s: StudioState; bare?: boolean }) {
  const Wrap = bare ? Bare : Card
  const aiState = useAi()
  const p = s.pose
  const fps = s.video?.info?.video?.timing?.nominalFps ?? null
  const seg = s.segment
  const segEnd = seg ? Math.min(seg.end, seg.start + MAX_SEGMENT_SEC) : 0
  const planned = seg && fps ? planFrames(seg.start, segEnd, fps, p.stride, s.video?.info?.video?.timing?.sampleCount).length : 0
  const stale =
    p.status === 'done' &&
    seg &&
    p.segment &&
    (Math.abs(p.segment.start - seg.start) > 0.01 || Math.abs(p.segment.end - Math.min(seg.end, seg.start + MAX_SEGMENT_SEC)) > 0.01)

  if (aiState.status !== 'installed' && p.status !== 'done') return <AiModelCard compact />

  const blocker = !fps
    ? 'FPS video tidak diketahui, sehingga timestamp frame tidak dapat dipastikan.'
    : !s.cameraAngle
      ? 'Pilih sudut kamera (langkah 2 atau tab Sesi) terlebih dahulu.'
      : null

  const startButton = (label: string, icon: ReactNode) => (
    <button
      type="button"
      disabled={!!blocker}
      onClick={() => void studio.startPose()}
      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-volt font-semibold text-volt-ink disabled:opacity-40"
    >
      {icon} {label}
    </button>
  )

  return (
    <Wrap
      title="Analisa AI · pose"
      icon={<ScanLine size={14} aria-hidden />}
      action={p.status === 'done' ? stale ? <StatusBadge tone="warn">Segmen berubah</StatusBadge> : <StatusBadge tone="ok">Selesai</StatusBadge> : undefined}
    >
      {(p.status === 'idle' || p.status === 'error') && (
        <div className="space-y-3 text-sm">
          <p className="text-ink-2">
            AI mendeteksi 33 titik tubuh pada setiap frame segmen ({fmt(segEnd - (seg?.start ?? 0), 2)} detik · {fmt(planned)} frame). Frame duplikat dilewati
            otomatis.
          </p>
          {seg && seg.end - seg.start > MAX_SEGMENT_SEC && (
            <p className="text-xs text-warn">
              Segmen lebih dari {MAX_SEGMENT_SEC} detik: hanya {MAX_SEGMENT_SEC} detik pertama yang dianalisa.
            </p>
          )}
          {fps !== null && fps > 60 && (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kepadatan analisa">
              {[
                { stride: 1, label: 'Penuh · setiap frame' },
                { stride: 2, label: 'Hemat · tiap 2 frame' },
              ].map((o) => (
                <button
                  key={o.stride}
                  type="button"
                  role="radio"
                  aria-checked={p.stride === o.stride}
                  onClick={() => studio.setPoseStride(o.stride)}
                  className={cn(
                    'h-10 rounded-xl border px-3 text-sm',
                    p.stride === o.stride ? 'border-volt/50 bg-volt/10 text-volt' : 'border-line text-ink-2',
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
          {p.status === 'error' && <p className="text-bad">Analisa gagal: {p.error}</p>}
          {blocker && <p className="text-xs text-warn">{blocker}</p>}
          {s.quick.status === 'done' && s.quick.result?.overall === 'bad' ? (
            <div className="space-y-2" data-quick-blocked>
              <QuickCheckList r={s.quick.result} full />
              <button type="button" onClick={() => studio.clear()} className="h-11 w-full rounded-xl border border-line text-sm font-medium text-ink-2" data-quick-other>
                Pilih video lain
              </button>
              <button
                type="button"
                onClick={() => void studio.startPose({ skipQuick: true })}
                className="h-11 w-full rounded-xl bg-volt text-sm font-semibold text-volt-ink"
                data-quick-continue
              >
                Tetap analisa
              </button>
              <p className="text-[11px] text-ink-3">Atau ubah segmen / sudut kamera di atas, lalu mulai lagi.</p>
            </div>
          ) : (
            startButton(p.status === 'error' ? 'Coba lagi' : 'Mulai analisa AI', <Play size={18} aria-hidden />)
          )}
          {!(s.quick.status === 'done' && s.quick.result) && !blocker && (
            <p className="text-[11px] text-ink-3">Diawali cek cepat ±3 dtk (12 frame): sudut kamera, badan utuh, ukuran pelari, panjang segmen.</p>
          )}
        </div>
      )}

      {(p.status === 'running' || p.status === 'saving') && (
        <div className="space-y-2" aria-live="polite">
          {(() => {
            const st = p.stats
            const done = st?.processed ?? 0
            const total = st?.totalFrames ?? planned
            const eta = st && st.processingFps > 0 ? (total - done) / st.processingFps : null
            return (
              <>
                <p className="flex items-center gap-2 text-sm text-ink">
                  <Loader2 size={16} className="animate-spin" aria-hidden />
                  {p.status === 'saving'
                    ? 'Menyimpan hasil…'
                    : s.quick.status === 'running'
                      ? 'Cek cepat video (12 frame)…'
                      : !st || st.delegate === null
                        ? 'Memuat model AI…'
                        : `Frame ${fmt(done)} / ${fmt(total)}`}
                </p>
                {s.quick.status === 'done' && s.quick.result && s.quick.result.overall !== 'ready' && <QuickCheckList r={s.quick.result} />}
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full bg-volt transition-[width]" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
                </div>
                {st && st.delegate && (
                  <p className="text-xs tabular-nums text-ink-2">
                    {fmt(st.processingFps, 1)} frame/detik · {st.delegate}
                    {st.avgInferenceMs !== null && ` · ${fmt(st.avgInferenceMs)} ms/frame`}
                    {eta !== null && done > 3 && ` · sisa ±${fmt(Math.ceil(eta))} detik`}
                  </p>
                )}
              </>
            )
          })()}
          {p.status === 'running' && (
            <button
              type="button"
              onClick={() => studio.cancelPose()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line px-3 text-sm text-ink-2"
            >
              <Square size={14} aria-hidden /> Batalkan analisa
            </button>
          )}
        </div>
      )}

      {p.status === 'done' && p.summary && p.stats && (
        <div className="space-y-4 text-sm">
          {stale && <p className="text-xs text-warn">Hasil ini untuk segmen sebelumnya. Analisa ulang agar sesuai segmen sekarang.</p>}
          {s.quick.status === 'done' && s.quick.result && <QuickCheckList r={s.quick.result} full />}
          <dl className="grid grid-cols-2 gap-2">
            {[
              {
                label: 'Frame dianalisa',
                value: fmt(p.summary.analyzed),
                hint: p.summary.duplicates ? `${fmt(p.summary.duplicates)} duplikat dilewati` : 'tanpa duplikat',
              },
              {
                label: 'Pose terdeteksi',
                value: p.summary.poseDetectedPct === null ? '—' : `${fmt(p.summary.poseDetectedPct)}%`,
                hint: `${fmt(p.summary.poseDetected)} frame`,
              },
              {
                label: 'Tubuh lengkap',
                value: p.summary.bodyCompletePct === null ? '—' : `${fmt(p.summary.bodyCompletePct)}%`,
                hint: 'kepala–kaki di frame',
              },
              {
                label: 'High + Medium',
                value: p.summary.readablePct === null ? '—' : `${fmt(p.summary.readablePct)}%`,
                hint: 'landmark andal',
              },
            ].map((t) => (
              <div key={t.label} className="rounded-xl bg-surface-2 p-3">
                <dt className="text-xs text-ink-3">{t.label}</dt>
                <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink">{t.value}</dd>
                <dd className="text-xs text-ink-2">{t.hint}</dd>
              </div>
            ))}
          </dl>

          <div>
            <p className="mb-1.5 text-xs text-ink-3">Confidence per frame</p>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              {LEVELS.map((l) => (
                <div
                  key={l}
                  className={LEVEL_BG[l]}
                  style={{
                    width: `${p.summary!.analyzed ? (p.summary!.levels[l] / p.summary!.analyzed) * 100 : 0}%`,
                  }}
                />
              ))}
            </div>
            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-ink-2">
              {LEVELS.map((l) => (
                <li key={l} className="flex items-center gap-1.5">
                  <span className={cn('size-2 rounded-full', LEVEL_BG[l])} aria-hidden />
                  {CONFIDENCE[l].label}: <span className="tabular-nums text-ink">{fmt(p.summary!.levels[l])}</span>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-xs text-ink-3">
            Warna titik: hijau = yakin, kuning = sedang, oranye = rendah. Titik yang tidak terbaca disembunyikan. Tampilan skeleton, penghalus, dan label sudut
            diatur di bawah pemutar.
          </p>

          <details className="rounded-xl bg-surface-2 p-3 text-xs text-ink-2">
            <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-ink">
              <Activity size={13} aria-hidden /> Detail teknis
            </summary>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
              <dt>Mesin</dt>
              <dd>
                {p.stats.delegate ?? '—'}
                {p.stats.gpuError ? ' (GPU gagal, pakai CPU)' : ''}
              </dd>
              <dt>Muat model</dt>
              <dd>{p.stats.initMs === null ? '—' : `${fmt(p.stats.initMs)} ms`}</dd>
              <dt>Inferensi</dt>
              <dd>{p.stats.avgInferenceMs === null ? '—' : `${fmt(p.stats.avgInferenceMs)} ms/frame rata-rata`}</dd>
              <dt>Kecepatan</dt>
              <dd>
                {fmt(p.stats.processingFps, 1)} frame/detik · total {fmt(p.stats.elapsedMs / 1000, 1)} s
              </dd>
              <dt>Pengambilan</dt>
              <dd>
                {p.stats.captureMode === 'playback'
                  ? `putar ×${fmt(p.stats.playbackRate ?? 0, 2)} · jeda ${p.stats.pauses}× · isi celah ${p.stats.gapFilled}`
                  : 'seek per frame'}
              </dd>
              <dt>Antrean maks.</dt>
              <dd>{p.stats.maxInFlight} frame</dd>
              <dt>Ukuran input</dt>
              <dd>
                {p.stats.inferenceWidth}×{p.stats.inferenceHeight}
              </dd>
              <dt>Kepadatan</dt>
              <dd>{p.stats.stride === 1 ? 'setiap frame' : `tiap ${p.stats.stride} frame`}</dd>
              <dt>Tak terbaca</dt>
              <dd>{fmt(p.stats.unread)} frame</dd>
            </dl>
            {p.stats.gpuError && <p className="mt-2 break-words text-ink-3">GPU: {p.stats.gpuError}</p>}
          </details>

          {startButton('Analisa ulang', <RotateCcw size={17} aria-hidden />)}
        </div>
      )}
    </Wrap>
  )
}
