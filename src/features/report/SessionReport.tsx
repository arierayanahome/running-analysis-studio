import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Dumbbell,
  FileText,
  Footprints,
  Gauge,
  Info,
  ListChecks,
  NotebookPen,
  Printer,
  Share2,
  ShieldCheck,
  Target,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { hrefFor, navigate } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { DetailSheet, GROUPS, parts, Row, SUMMARY, SummaryTile, toItems } from '../../components/metrics/MetricItems'
import { Card } from '../../components/ui/Card'
import { FoldCard } from '../../components/ui/FoldCard'
import { CONFIDENCE, ConfidenceBadge } from '../../components/ui/ConfidenceBadge'
import { LinkedRun } from './LinkedRun'
import { QualityBadge } from '../../components/ui/QualityBadge'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { CAMERA_ANGLE_LABEL } from '../../lib/labels'
import type { Metric } from '../../modules/biomechanics/types'
import { formatPace, journalForSession } from '../../modules/journal'
import { generateFindings, reportText, resultToMetric, type Finding } from '../../modules/report'
import { deleteSession, getDb, getSession, loadAnalysisResults, setSessionNotes, useLiveQuery } from '../../modules/storage'
import type { ConfidenceLevel, QualityCheckStatus, Session } from '../../modules/storage/types'

type ReportTab = 'ringkasan' | 'metrik' | 'temuan'

const LEGACY = 'Tidak tersedia (sesi dibuat sebelum Phase 5)'
const NOT_RECORDED = 'Tidak tercatat'
const STATUS_DOT: Record<QualityCheckStatus, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  bad: 'bg-bad',
  pending: 'bg-none',
}
const LEVELS: ConfidenceLevel[] = ['high', 'medium', 'low', 'insufficient']
const VIEW_LABEL = {
  side: 'Samping',
  frontal: 'Depan/belakang',
  unknown: 'Tidak diketahui',
} as const

const fmt = (v: number, d = 0) =>
  v.toLocaleString('id-ID', {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  })
const isLegacy = (s: Session) => (s.dataVersion ?? 1) < 2

// 14X: tanpa nomor bagian (dulu 1, 2, 8… karena laporan dipecah ke tab); data-section tetap untuk tes & cetak
function Section({ n, title, icon, children }: { n: number; title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Card title={title} icon={icon}>
      <div data-section={n}>{children}</div>
    </Card>
  )
}

/** 14X: satu area perbaikan teratas + drill-nya + satu kekuatan; confidence rendah → tanpa saran. */
function NextFocus({ findings, onAll }: { findings: ReturnType<typeof generateFindings>; onAll: () => void }) {
  const imp = findings.improvements[0] ?? null
  const drill = imp ? (findings.drills.find((d) => d.reasons.includes(imp.title)) ?? null) : (findings.drills.find((d) => d.maintenance) ?? null)
  const str = findings.strengths[0] ?? null
  return (
    <Card
      title="Fokus berikutnya"
      icon={<Target size={14} aria-hidden />}
      action={
        findings.sufficient ? (
          <button type="button" onClick={onAll} className="text-xs font-medium text-volt" data-focus-all>
            Semua temuan ›
          </button>
        ) : undefined
      }
    >
      <div className="space-y-2 print:hidden" data-next-focus={findings.sufficient ? (imp ? 'improve' : 'none') : 'insufficient'}>
        {!findings.sufficient ? (
          <p className="text-sm text-ink-2">Belum cukup data untuk saran — confidence seluruh metrik Low/Insufficient. Rekam ulang dengan kamera diam dan FPS lebih tinggi.</p>
        ) : (
          <>
            <div className="rounded-xl bg-surface-2 p-3" data-focus-improve>
              {imp ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-ink">{imp.title}</p>
                    <ConfidenceBadge level={imp.confidence} />
                  </div>
                  <p className="mt-1 text-xs text-ink-2">{imp.detail}</p>
                </>
              ) : (
                <p className="text-sm text-ink-2">Tidak ada metrik High/Medium di luar kisaran umum.</p>
              )}
              {drill && (
                <button type="button" onClick={onAll} className="mt-2 flex w-full items-center gap-2 border-t border-line pt-2 text-left text-xs text-ink" data-focus-drill={drill.drill.id}>
                  <Dumbbell size={14} className="shrink-0 text-volt" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">
                    {drill.maintenance ? 'Drill pemeliharaan (opsional): ' : 'Drill: '}
                    {drill.drill.name} · {drill.drill.dosis}
                  </span>
                  <span className="shrink-0 text-volt">Lihat</span>
                </button>
              )}
            </div>
            {str && (
              <p className="flex items-start gap-2 rounded-xl bg-ok/10 px-3 py-2 text-xs text-ink" data-focus-strength>
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-ok" aria-hidden /> Kekuatan: {str.title}
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  )
}

function KV({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-sm text-ink-2">{k}</dt>
      <dd className="text-right text-sm font-medium tabular-nums text-ink">{v}</dd>
    </div>
  )
}

const Unavailable = ({ legacy }: { legacy: boolean }) => <p className="text-sm text-ink-3">{legacy ? LEGACY : NOT_RECORDED}</p>

function FindingItem({ f, onOpen }: { f: Finding; onOpen: (key: string) => void }) {
  return (
    <li data-finding={f.id} className="py-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-ink">{f.title}</p>
        <ConfidenceBadge level={f.confidence} />
      </div>
      <p className="mt-1 text-sm text-ink-2">{f.detail}</p>
      <p className="mt-1 text-[11px] text-ink-3">
        {f.basis === 'relative' ? 'Dasar: dibanding diri sendiri (kiri–kanan / antar-langkah)' : 'Dasar: kisaran umum (lihat catatan)'}
        {f.metricKeys.length > 0 && (
          <>
            {' · '}
            <button type="button" className="font-medium text-volt" onClick={() => onOpen(f.metricKeys[0]!.replace(/-(left|right)$/, ''))}>
              Lihat metrik
            </button>
          </>
        )}
      </p>
    </li>
  )
}

export function SessionReport({ id }: { id: string }) {
  const q = useLiveQuery(async () => {
    const db = getDb()
    const [session, results] = await Promise.all([getSession(db, id), loadAnalysisResults(db, id)])
    return { session: session ?? null, metrics: results.map(resultToMetric) }
  }, [id])
  const [tab, setTab] = useState<ReportTab>('ringkasan')
  const [open, setOpen] = useState<string | null>(null)
  const close = useCallback(() => setOpen(null), [])

  const metrics: Metric[] = useMemo(() => (q.status === 'ready' ? q.data.metrics : []), [q])
  const items = useMemo(() => toItems(metrics), [metrics])
  const findings = useMemo(() => generateFindings(metrics), [metrics])
  const opened = items.find((it) => it.key === open) ?? null
  // 14X: bagian terlipat ikut tercetak (Cetak / simpan PDF)
  useEffect(() => {
    const openAll = () => document.querySelectorAll<HTMLDetailsElement>('.report-print details').forEach((d) => (d.open = true))
    window.addEventListener('beforeprint', openAll)
    return () => window.removeEventListener('beforeprint', openAll)
  }, [])

  if (q.status === 'loading') return <p className="py-10 text-center text-sm text-ink-3">Memuat laporan…</p>
  if (q.status === 'error')
    return (
      <p role="alert" className="py-10 text-sm text-bad">
        Gagal membaca laporan: {q.error.message}
      </p>
    )
  const session = q.data.session
  if (!session)
    return (
      <div className="space-y-4 pt-4">
        <BackLink />
        <Card>
          <p className="text-sm text-ink-2">Sesi tidak ditemukan. Mungkin sudah dihapus.</p>
        </Card>
      </div>
    )

  const legacy = isLegacy(session)
  const bio = session.bioSummary ?? null
  const view =
    bio?.view ?? (session.cameraAngle === 'front' || session.cameraAngle === 'rear' ? 'frontal' : session.cameraAngle === 'unknown' ? 'unknown' : 'side')
  const summary = view === 'unknown' ? [] : SUMMARY[view]
  const counted = metrics.filter((m) => m.value !== null).length
  const lv = LEVELS.map((l) => [l, metrics.filter((m) => m.confidence === l).length] as const).filter(([, c]) => c > 0)
  const pose = session.poseSummary?.poseDetectedPct
  const confHint = [lv.map(([l, c]) => `${c} ${CONFIDENCE[l].label}`).join(' · '), pose != null ? `pose ${fmt(pose)}%` : null].filter(Boolean).join(' · ') || '—'

  const share = async () => {
    const text = reportText(session, metrics, findings)
    try {
      if (navigator.share) await navigator.share({ title: `Laporan lari ${session.date}`, text })
      else {
        await navigator.clipboard.writeText(text)
        alert('Ringkasan laporan disalin ke clipboard.')
      }
    } catch {
      // dibatalkan pengguna
    }
  }

  return (
    <div className="space-y-4 report-print">
      <header className="flex items-start justify-between gap-3 pb-1 pt-2">
        <div className="min-w-0">
          <BackLink />
          <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight text-ink">Laporan sesi</h1>
          <p className="flex items-center gap-2 text-sm text-ink-2">
            <span className="truncate">
              {formatDate(session.date)} · {CAMERA_ANGLE_LABEL[session.cameraAngle]}
            </span>
            {session.qualitySummary && <QualityBadge status={session.qualitySummary.overall} />}
          </p>
        </div>
        <div className="flex shrink-0 gap-2 print:hidden">
          <button
            type="button"
            onClick={share}
            aria-label="Bagikan ringkasan"
            className="grid size-10 place-items-center rounded-xl border border-line text-ink-2"
          >
            <Share2 size={18} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            aria-label="Cetak / simpan PDF"
            className="grid size-10 place-items-center rounded-xl border border-line text-ink-2"
          >
            <Printer size={18} aria-hidden />
          </button>
        </div>
      </header>

      <div className="print:hidden">
        <Tabs
          label="Bagian laporan"
          value={tab}
          onChange={setTab}
          items={[
            {
              key: 'ringkasan',
              label: 'Ringkasan',
              icon: <FileText size={15} aria-hidden />,
            },
            {
              key: 'metrik',
              label: 'Metrik',
              icon: <Gauge size={15} aria-hidden />,
            },
            {
              key: 'temuan',
              label: 'Temuan',
              icon: <Target size={15} aria-hidden />,
            },
          ]}
        />
      </div>

      <TabPanel id="ringkasan" active={tab === 'ringkasan'}>
        <Section n={1} title="Ringkasan sesi" icon={<Footprints size={14} aria-hidden />}>
          {summary.length > 0 && counted > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {summary.map((t) => (
                <SummaryTile compact key={t.key} title={t.title} it={items.find((it) => it.key === t.key)} onOpen={() => setOpen(t.key)} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-ink-3">Belum ada metrik biomekanika terhitung untuk sesi ini.</p>
          )}
        </Section>

        <NextFocus findings={findings} onAll={() => setTab('temuan')} />

        <LinkedRun session={session} videoCadence={(() => {
          const c = metrics.find((m) => m.key === 'cadence')
          return c && c.value !== null && (c.confidence === 'high' || c.confidence === 'medium') ? c.value : null
        })()} />

        {/* 14X: sambungan ke Latihan › Alat › Teknik lari */}
        <a href={hrefFor('training', 'form')} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 print:hidden" data-report-runform>
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-volt/10 text-volt">
            <Footprints size={18} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-ink">Lihat model teknik lari</span>
            <span className="block text-xs text-ink-3">Latihan › Alat › Teknik lari — animasi per pace, dibandingkan dengan lari kamu</span>
          </span>
          <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />
        </a>

        <FoldCard
          title="Detail sesi"
          icon={<FileText size={14} aria-hidden />}
          hint={[session.segmentStart != null && session.segmentEnd != null ? `${fmt(session.segmentStart, 1)}–${fmt(session.segmentEnd, 1)} s` : null, session.sourceFps ? `${fmt(session.sourceFps)} fps` : null, `${counted}/${metrics.length} metrik`].filter(Boolean).join(' · ')}
          data-report-fold="detail"
        >
          <dl className="divide-y divide-line">
            
            <KV k="Video" v={<span className="block max-w-[11rem] truncate">{session.videoName}</span>} />
            
            <KV
              k="Segmen"
              v={
                session.segmentStart != null && session.segmentEnd != null
                  ? `${fmt(session.segmentStart, 1)}–${fmt(session.segmentEnd, 1)} s`
                  : 'Tidak diketahui'
              }
            />
            <KV k="FPS file" v={session.sourceFps ? fmt(session.sourceFps, 2) : 'Tidak diketahui'} />
            <KV k="Langkah terdeteksi" v={bio ? fmt(bio.steps) : legacy ? 'Tidak tersedia' : 'Tidak diketahui'} />
            <KV k="Metrik terhitung" v={`${counted}/${metrics.length}`} />
          </dl>
        </FoldCard>

        <FoldCard
          title="Kualitas video & confidence"
          icon={<ShieldCheck size={14} aria-hidden />}
          hint={confHint}
          data-report-fold="quality"
        >
          <div className="space-y-3">
            <div data-section={2}>
          {session.qualitySummary ? (
            <>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-sm text-ink-2">Status saat analisa</span>
                <QualityBadge status={session.qualitySummary.overall} />
              </div>
              <ul className="divide-y divide-line">
                {session.qualitySummary.items.map((it) => (
                  <li key={it.key} className="flex items-start gap-2 py-2">
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', STATUS_DOT[it.status])} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between gap-2 text-sm">
                        <span className="text-ink">{it.label}</span>
                        <span className="text-right text-ink-2">{it.value}</span>
                      </span>
                      <span className="block text-xs text-ink-3">{it.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : legacy ? (
            <Unavailable legacy />
          ) : (
            <p className="text-sm text-ink-3">Quality Check tidak dijalankan untuk sesi ini.</p>
          )}
            </div>
            <div data-section={8} className="border-t border-line pt-3">
              <ConfidenceSection session={session} metrics={metrics} />
            </div>
          </div>
        </FoldCard>

        <FoldCard title="Catatan & jurnal" icon={<NotebookPen size={14} aria-hidden />} hint={session.notes?.trim() ? 'ada catatan' : 'belum ada catatan'} data-report-fold="notes">
          <Notes key={session.id} session={session} />
          <LinkedJournal sessionId={session.id} />
        </FoldCard>
        <DeleteSession id={session.id} />
      </TabPanel>

      <TabPanel id="metrik" active={tab === 'metrik'}>
        {metrics.length === 0 && (
          <Card>
            <p className="text-sm text-ink-2">Belum ada metrik biomekanika tersimpan untuk sesi ini (pilih sudut kamera lalu analisa di Studio).</p>
          </Card>
        )}
        {GROUPS.map((g, i) => {
          const list = items.filter((it) => parts(it)[0]!.category === g.category)
          return (
            <Section key={g.category} n={3 + i} title={g.title} icon={g.icon}>
              {list.length ? (
                <ul className="divide-y divide-line">
                  {list.map((it) => (
                    <Row key={it.key} it={it} onOpen={() => setOpen(it.key)} />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-3">Tidak diukur dari sudut kamera ini.</p>
              )}
            </Section>
          )
        })}
      </TabPanel>

      <TabPanel id="temuan" active={tab === 'temuan'}>
        {!findings.sufficient ? (
          <Card>
            <p role="note" className="flex gap-2 text-sm text-ink-2">
              <Info size={16} className="mt-0.5 shrink-0" aria-hidden />
              Confidence seluruh metrik Low/Insufficient. Tidak ada temuan maupun rekomendasi latihan — rekam ulang dengan kamera diam, tegak lurus arah lari,
              dan FPS lebih tinggi.
            </p>
          </Card>
        ) : null}
        <Section n={9} title="Kekuatan" icon={<CheckCircle2 size={14} aria-hidden />}>
          {findings.strengths.length ? (
            <ul className="-my-3 divide-y divide-line">
              {findings.strengths.map((f) => (
                <FindingItem key={f.id} f={f} onOpen={setOpen} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">Tidak ada kekuatan yang dapat disimpulkan dari metrik High/Medium.</p>
          )}
        </Section>
        <Section n={10} title="Area perbaikan" icon={<ListChecks size={14} aria-hidden />}>
          {findings.improvements.length ? (
            <ul className="-my-3 divide-y divide-line">
              {findings.improvements.map((f) => (
                <FindingItem key={f.id} f={f} onOpen={setOpen} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">{findings.sufficient ? 'Tidak ada metrik High/Medium di luar kisaran umum.' : 'Tidak dapat dinilai.'}</p>
          )}
        </Section>
        <Section n={11} title="Drill" icon={<Dumbbell size={14} aria-hidden />}>
          {findings.drills.length ? (
            <>
              {findings.drills[0]!.maintenance && (
                <p className="mb-2 text-sm text-ink-2">Tidak ada area perbaikan yang menonjol. Drill berikut opsional untuk pemeliharaan teknik.</p>
              )}
              <div className="space-y-2">
                {findings.drills.map(({ drill, reasons }) => (
                  <details key={drill.id} data-drill={drill.id} className="rounded-xl bg-surface-2 p-3 text-sm">
                    <summary className="cursor-pointer select-none font-medium text-ink">{drill.name}</summary>
                    <div className="mt-2 space-y-2 text-ink-2">
                      <p>
                        <b className="text-ink">Tujuan:</b> {drill.tujuan}
                      </p>
                      <p>
                        <b className="text-ink">Mengapa:</b> {reasons.length ? `terkait temuan “${reasons.join('”, “')}”.` : 'pemeliharaan teknik umum.'}
                      </p>
                      <div>
                        <b className="text-ink">Cara:</b>
                        <ol className="ml-5 list-decimal">
                          {drill.cara.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ol>
                      </div>
                      <p>
                        <b className="text-ink">Set & repetisi:</b> {drill.dosis}
                      </p>
                      <p>
                        <b className="text-ink">Coaching cues:</b> {drill.cues.join(' · ')}
                      </p>
                      <p>
                        <b className="text-ink">Hindari:</b> {drill.hindari.join(' · ')}
                      </p>
                    </div>
                  </details>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-3">Tidak ada rekomendasi latihan karena confidence data tidak memadai.</p>
          )}
        </Section>
        <p className="px-1 text-xs text-ink-3">
          Temuan memakai kisaran umum dan perbandingan dengan diri sendiri — tidak ada satu teknik ideal untuk semua pelari. Tanpa skor keseluruhan; bukan
          diagnosis cedera. Satu sesi belum cukup untuk menyimpulkan perubahan teknik.
        </p>
      </TabPanel>

      <DetailSheet it={opened} onClose={close} />
    </div>
  )
}

function BackLink() {
  return (
    <a href={hrefFor('history')} className="inline-flex items-center gap-1 text-sm text-volt print:hidden">
      <ArrowLeft size={15} aria-hidden /> Riwayat
    </a>
  )
}

function ConfidenceSection({ session, metrics }: { session: Session; metrics: Metric[] }) {
  const counts = Object.fromEntries(LEVELS.map((l) => [l, metrics.filter((m) => m.confidence === l).length])) as Record<ConfidenceLevel, number>
  const pose = session.poseSummary
  const bio = session.bioSummary
  const legacy = isLegacy(session)
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-xs text-ink-3">Confidence metrik</p>
        <div className="grid grid-cols-4 gap-1.5">
          {LEVELS.map((l) => (
            <div key={l} data-level={l} className="rounded-xl bg-surface-2 p-2 text-center">
              <p className="text-lg font-semibold tabular-nums text-ink">{counts[l]}</p>
              <p className="text-[11px] text-ink-3">{CONFIDENCE[l].label}</p>
            </div>
          ))}
        </div>
      </div>
      {pose ? (
        <dl className="divide-y divide-line">
          <KV k="Frame dianalisa AI" v={fmt(pose.analyzed)} />
          <KV k="Pose terdeteksi" v={pose.poseDetectedPct === null ? 'Tidak diketahui' : `${fmt(pose.poseDetectedPct)}%`} />
          <KV k="Tubuh lengkap" v={pose.bodyCompletePct === null ? 'Tidak diketahui' : `${fmt(pose.bodyCompletePct)}%`} />
          <KV k="Frame terbaca (High+Medium)" v={pose.readablePct === null ? 'Tidak diketahui' : `${fmt(pose.readablePct)}%`} />
          {pose.duplicates > 0 && <KV k="Frame duplikat (dilewati)" v={fmt(pose.duplicates)} />}
          {bio && <KV k="FPS efektif" v={bio.effectiveFps === null ? 'Tidak diketahui' : fmt(bio.effectiveFps, 1)} />}
          {bio && <KV k="Sudut pandang terdeteksi" v={`${VIEW_LABEL[bio.view]}${bio.viewConsistent === false ? ' (tidak cocok)' : ''}`} />}
          {bio && <KV k="Kamera bergerak" v={bio.cameraMoving === null ? 'Tidak diketahui' : bio.cameraMoving ? 'Ya' : 'Tidak'} />}
          <KV k="Mesin AI" v={pose.delegate ?? 'Tidak diketahui'} />
        </dl>
      ) : (
        <Unavailable legacy={legacy} />
      )}
      {bio && bio.notes.length > 0 && (
        <div className="space-y-1 rounded-xl bg-surface-2 p-3 text-xs text-ink-2">
          {bio.notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
      <p className="text-xs text-ink-3">
        Estimasi 2D dari satu kamera — bukan motion capture 3D atau pengukuran laboratorium. Sudut dipengaruhi perspektif. Video asli tidak disimpan.
      </p>
    </div>
  )
}

function Notes({ session }: { session: Session }) {
  const [value, setValue] = useState(session.notes ?? '')
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle')
  const dirty = value !== (session.notes ?? '')
  const save = async () => {
    setSaved('saving')
    try {
      await setSessionNotes(getDb(), session.id, value.trim())
      setSaved('saved')
    } catch {
      setSaved('idle')
    }
  }
  return (
    <div className="mt-3">
      <label htmlFor="session-notes" className="text-xs text-ink-3">
        Catatan pribadi
      </label>
      <textarea
        id="session-notes"
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          setSaved('idle')
        }}
        rows={2}
        maxLength={1000}
        placeholder="Mis. rute, sepatu, kondisi tubuh…"
        className="mt-1 w-full rounded-xl border border-line bg-surface-2 p-2.5 text-sm text-ink placeholder:text-ink-3"
      />
      <div className="mt-1 flex items-center justify-end gap-3 print:hidden">
        {saved === 'saved' && !dirty && <span className="text-xs text-ok">Tersimpan</span>}
        <button type="button" disabled={!dirty || saved === 'saving'} onClick={save} className="text-sm font-medium text-volt disabled:text-ink-3">
          Simpan catatan
        </button>
      </div>
    </div>
  )
}

function DeleteSession({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const remove = async () => {
    setBusy(true)
    try {
      await deleteSession(getDb(), id)
      setOpen(false)
      navigate('history')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menghapus.')
      setBusy(false)
    }
  }
  return (
    <div className="print:hidden">
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-1 text-sm text-bad">
        <Trash2 size={15} aria-hidden /> Hapus sesi ini
      </button>
      <BottomSheet open={open} title="Hapus sesi?" onClose={() => setOpen(false)}>
        <div className="space-y-3 text-sm">
          <p className="text-ink-2">Metrik, landmark, ringkasan, dan catatan sesi ini dihapus permanen dari perangkat. Tidak bisa dibatalkan.</p>
          {error && (
            <p role="alert" className="text-bad">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className="h-11 flex-1 rounded-xl border border-line text-ink-2">
              Batal
            </button>
            <button type="button" disabled={busy} onClick={remove} className="h-11 flex-1 rounded-xl bg-bad font-medium text-white disabled:opacity-60">
              {busy ? 'Menghapus…' : 'Hapus'}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  )
}

function LinkedJournal({ sessionId }: { sessionId: string }) {
  const q = useLiveQuery(() => journalForSession(getDb(), sessionId), [sessionId])
  const rows = q.status === 'ready' ? q.data : []
  return (
    <div className="mt-3 rounded-xl bg-surface-2 p-3 text-sm" data-linked-journal>
      <p className="text-xs text-ink-3">Jurnal latihan terkait</p>
      {rows.length ? (
        rows.map((e) => (
          <p key={e.id} className="mt-1 tabular-nums text-ink-2">
            {[
              e.distance !== null && `${e.distance.toLocaleString('id-ID', { maximumFractionDigits: 2 })} km`,
              e.averagePace !== null && `${formatPace(e.averagePace)} /km`,
              e.averageHeartRate !== null && `HR ${e.averageHeartRate}`,
              e.rpe !== null && `RPE ${e.rpe}`,
              e.bodyCondition,
            ]
              .filter(Boolean)
              .join(' · ') || 'Catatan tanpa angka'}
          </p>
        ))
      ) : (
        <p className="mt-1 text-ink-3">
          Belum ada.{' '}
          <a href={hrefFor('training', 'journal')} className="font-medium text-volt print:hidden">
            Catat di Jurnal
          </a>
        </p>
      )}
    </div>
  )
}
