import { WidgetCard } from '../widget/WidgetCard'
import { ImportWidgetSend } from '../widget/SendToWidget'
import { ChevronRight, FileUp, Gauge, ListOrdered, Plus, TriangleAlert, X } from 'lucide-react'
import { useToday } from '../../lib/today'
import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { activityPace, clearActivities, importActivityFiles, listActivities, runDisplayName, type ImportReport } from '../../modules/activities'
import { formatPace } from '../../modules/journal'
import { DAY_SHORT, dayOfWeek } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Activity, RunType } from '../../modules/storage/types'
import { RUN_TYPE_LABEL, RUN_TYPES, streamIds } from '../../modules/streams'
import { summarizeFitness, type FitnessSummary } from '../../modules/training'
import { RecapCard } from './RecapCard'
import { WeeklyChart } from './WeeklyChart'
import { MonthlyCard } from './MonthlyCard'
import { PredictionPanel } from './PredictionPanel'
import { IntensityPanel, PhysioPanel } from '../physio/PhysioPanel'
import { LoadPanel } from '../load/LoadPanel'
import { ShoesCard } from '../shoes/ShoesCard'
import { WeeklyPanel } from '../home/WeeklySummary'
import { RacePredictionCard } from './RacePredictionCard'

const ProgressCard = lazy(() => import('./ProgressCard'))
const BattlePanel = lazy(() => import('../battle/BattlePanel'))

export type RunsView = 'summary' | 'history' | 'progress' | 'battle'
const VIEWS: { id: RunsView; label: string; param: string | null }[] = [
  { id: 'summary', label: 'Ringkasan', param: null },
  { id: 'history', label: 'Riwayat', param: 'history' },
  { id: 'progress', label: 'Progres', param: 'progress' },
  { id: 'battle', label: 'Battle', param: 'battle' },
]
const viewHref = (v: RunsView, ...rest: string[]) => {
  const p = VIEWS.find((x) => x.id === v)!.param
  return p ? hrefFor('runs', p, ...rest) : hrefFor('runs')
}

const km = (v: number | null, d = 1) => (v === null ? '—' : `${v.toLocaleString('id-ID', { maximumFractionDigits: d })} km`)
const dur = (sec: number) => {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.round(sec % 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

/**
 * Tab "Lari": Ringkasan (rekap, kondisi, lari terakhir) · Riwayat (per bulan + filter) · Progres (tren, tercepat, volume) · Battle (9F).
 * Import lewat tombol "+ Import" (panel bawah); bila belum ada data, kartu import tampil penuh.
 */
export function RunsPanel({ view = 'summary', filter, openImport = false }: { view?: RunsView; filter?: string; openImport?: boolean }) {
  const q = useLiveQuery(async () => ({ list: await listActivities(getDb()), streams: await streamIds(getDb()) }), [])
  const list = useMemo(() => (q.status === 'ready' ? q.data.list : []), [q])
  const streams = useMemo(() => (q.status === 'ready' ? q.data.streams : new Set<string>()), [q])
  const today = useToday()
  const summary = useMemo(() => summarizeFitness(list, today), [list, today])
  const imp = useImport()
  const [sheet, setSheet] = useState(openImport)
  const closeSheet = useCallback(() => setSheet(false), [])
  const pending = list.filter((a) => streams.has(a.id) && !a.runType).length
  const hasData = list.length > 0

  return (
    <div className="space-y-3">
      {imp.input}
      {imp.status}
      {q.status === 'error' && (
        <p role="alert" className="text-sm text-bad">
          Gagal membaca database: {q.error.message}
        </p>
      )}
      {q.status === 'ready' && !hasData && (
        <Card title="Import riwayat lari" icon={<FileUp size={14} aria-hidden />}>
          <ImportHelp busy={imp.busy} onPick={imp.pick} />
        </Card>
      )}
      {hasData && (
        <div className="flex items-center gap-2">
          <nav aria-label="Bagian lari" className="flex flex-1 rounded-full border border-line p-0.5 text-sm">
            {VIEWS.map((v) => (
              <a key={v.id} href={viewHref(v.id)} aria-current={view === v.id ? 'page' : undefined} className={`flex-1 rounded-full py-1.5 text-center ${view === v.id ? 'bg-surface-2 font-medium text-ink' : 'text-ink-3'}`}>
                {v.label}
              </a>
            ))}
          </nav>
          <button type="button" onClick={() => setSheet(true)} aria-label="Import" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-volt px-3 py-1.5 text-sm font-semibold text-volt-ink max-[380px]:px-2" data-import-open>
            <Plus size={15} aria-hidden /> <span className="max-[380px]:hidden">Import</span>
          </button>
        </div>
      )}
      {imp.error && (
        <p role="alert" className="rounded-lg bg-bad/10 p-3 text-sm text-bad">
          {imp.error}
        </p>
      )}
      {imp.report && <ImportResult r={imp.report} onClose={imp.clear} />}

      {q.status === 'ready' && hasData && view === 'summary' && (
        <>
          <RacePredictionCard />
          <RecapCard compact />
          <WeeklyPanel />
          {pending > 0 && (
            <a href={viewHref('history', 'pending')} className="flex items-center justify-between rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-ink" data-pending-confirm>
              <span>
                <b>{pending} lari</b> menunggu konfirmasi jenis
              </span>
              <ChevronRight size={16} className="text-ink-3" aria-hidden />
            </a>
          )}
          <FitnessCard s={summary} />
          <Card title="Lari terakhir" action={<a href={viewHref('history')} className="text-xs font-medium text-ink-2">Lihat semua ({list.length}) →</a>}>
            <ul className="-mx-1 divide-y divide-line" data-recent>
              {list.slice(0, 5).map((a) => (
                <RunRow key={a.id} a={a} stream={streams.has(a.id)} dateStyle="short" />
              ))}
            </ul>
          </Card>
          <ShoesCard />
        </>
      )}
      {q.status === 'ready' && view === 'battle' && (
        <Suspense fallback={<p className="py-6 text-center text-sm text-ink-3">Memuat…</p>}>
          <BattlePanel />
        </Suspense>
      )}
      {q.status === 'ready' && hasData && view === 'history' && <History list={list} streams={streams} filter={filter ?? 'all'} />}
      {q.status === 'ready' && hasData && view === 'progress' && (
        <>
          <MonthlyCard />
          <WidgetCard />
          <LoadPanel />
          <PhysioPanel />
          <PredictionPanel />
          <IntensityPanel />
          {streams.size > 0 ? (
            <Suspense fallback={<p className="py-6 text-center text-sm text-ink-3">Memuat…</p>}>
              <ProgressCard />
            </Suspense>
          ) : (
            <Card title="Tren progres">
              <p className="text-sm text-ink-2">Import file GPX per lari (mis. dari Zepp) untuk melihat pace di HR yang sama, HR di pace yang sama, decoupling, cadence, dan segmen tercepat.</p>
            </Card>
          )}
          <BestCard s={summary} />
          <VolumeCard s={summary} />
        </>
      )}

      <BottomSheet open={sheet} title="Import lari" onClose={closeSheet}>
        <ImportHelp
          busy={imp.busy}
          onPick={() => {
            setSheet(false)
            imp.pick()
          }}
        />
      </BottomSheet>
    </div>
  )
}

// ---------- import ----------

function useImport() {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    setReport(null)
    setError(null)
    try {
      setReport(await importActivityFiles(getDb(), [...files], (done, total) => setProgress({ done, total })))
    } catch (e) {
      setError(`Import gagal, tidak ada data yang berubah. ${e instanceof Error ? e.message : ''}`)
    } finally {
      setBusy(false)
      setProgress(null)
      if (ref.current) ref.current.value = ''
    }
  }
  const input = (
    <input
      ref={ref}
      data-testid="activity-input"
      type="file"
      multiple
      accept=".zip,.csv,.gpx,.fit,.tcx,.gz,application/zip,text/csv,application/gpx+xml,application/gzip,application/octet-stream"
      className="hidden"
      onChange={(e) => void onFiles(e.target.files)}
    />
  )
  // 10K: arsip Strava besar bisa berisi ratusan file rekaman — tampilkan kemajuan
  const status = busy ? (
    <p role="status" className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-ink-2" data-import-progress>
      {progress ? `Membaca rekaman HR/GPS per lari… ${progress.done}/${progress.total}` : 'Membaca file…'}
    </p>
  ) : null
  return { input, busy, status, report, error, pick: () => ref.current?.click(), clear: () => setReport(null) }
}

function ImportHelp({ busy, onPick }: { busy: boolean; onPick: () => void }) {
  return (
    <div>
      <p className="text-sm text-ink-2">
        <b>File GPX/FIT/TCX</b> per lari (mis. export dari Zepp) → rekaman detail: split, grafik, zona HR, jenis lari, tren. <b>ZIP arsip Strava</b> → semua lari + rekaman per lari
        di dalamnya (HR per detik untuk zona HR); <code>activities.csv</code> saja → ringkasan. Bisa pilih beberapa file sekaligus; lari yang sudah ada tidak diduplikasi. Diproses di HP ini — tidak diunggah; rute/koordinat tidak disimpan.
      </p>
      <details className="mt-3 rounded-lg bg-surface-2 p-3 text-sm text-ink-2">
        <summary className="cursor-pointer font-medium text-ink">Cara mengambil arsip Strava</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-4">
          <li>Buka strava.com di browser (bukan aplikasi) → login.</li>
          <li>Settings → My Account → <b>Download or Delete Your Account</b> → Get Started.</li>
          <li>Bagian "Download Request" → <b>Request Your Archive</b>.</li>
          <li>Tunggu email dari Strava (bisa beberapa jam), unduh ZIP-nya ke HP.</li>
          <li>Kembali ke sini → pilih file ZIP tersebut.</li>
        </ol>
      </details>
      <button
        type="button"
        disabled={busy}
        onClick={onPick}
        className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-volt px-3 py-2.5 text-sm font-semibold text-volt-ink disabled:opacity-50"
      >
        <FileUp size={15} aria-hidden /> {busy ? 'Membaca file…' : 'Pilih file'}
      </button>
    </div>
  )
}

function ImportResult({ r, onClose }: { r: ImportReport; onClose: () => void }) {
  const ok = r.added > 0 || r.duplicates > 0 || r.streamsAdded > 0 || r.crossAdded > 0
  return (
    <div role="status" data-import-report className={`relative rounded-2xl p-3 pr-10 text-sm ${ok ? 'bg-ok/10 text-ink' : 'bg-warn/10 text-ink'}`}>
      <button type="button" aria-label="Tutup hasil import" onClick={onClose} className="absolute right-2 top-2 grid size-7 place-items-center rounded-lg text-ink-3">
        <X size={15} aria-hidden />
      </button>
      <p>
        <b>{r.added}</b> lari baru ditambahkan · {r.duplicates} sudah ada · {r.nonRun} aktivitas non-lari dilewati
      </p>
      {r.streamsAdded > 0 && (
        <p className="mt-1" data-streams-added>
          <b>{r.streamsAdded}</b> rekaman detail (HR/pace per detik) ditautkan — zona HR & analisa per lari kini terisi; buka larinya untuk melihat analisa & mengonfirmasi jenis lari (app memberi saran).
        </p>
      )}
      {r.crossAdded > 0 && (
        <p className="mt-1" data-cross-added>
          <b>{r.crossAdded}</b> sesi badminton disimpan untuk kalender (tidak dihitung ke km lari).
        </p>
      )}
      {r.distanceUnitAssumed && <p className="mt-1 text-xs text-warn">File hanya punya satu kolom jarak — dianggap kilometer. Bila akun Strava memakai mil, jarak akan keliru.</p>}
      {r.issues.length > 0 && (
        <details open={!ok} className="mt-2 text-xs text-ink-2">
          <summary className="cursor-pointer">{r.issues.length} baris/file tidak dapat dibaca</summary>
          <ul className="mt-1 list-disc pl-4">
            {r.issues.slice(0, 20).map((i, k) => (
              <li key={k}>
                {i.where}: {i.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {(r.added > 0 || r.streamsAdded > 0) && <ImportWidgetSend />}
    </div>
  )
}

// ---------- baris lari ----------

function RunRow({ a, stream, dateStyle }: { a: Activity; stream: boolean; dateStyle: 'short' | 'day' }) {
  const pace = activityPace(a)
  return (
    <li data-activity data-has-stream={stream || undefined}>
      <a href={hrefFor('runs', a.id)} className="flex items-center gap-3 px-1 py-2.5">
        <span className="w-9 shrink-0 text-center leading-tight">
          <span className="block text-[10px] uppercase text-ink-3">{dateStyle === 'day' ? DAY_SHORT[dayOfWeek(a.date)] : MONTHS_SHORT[Number(a.date.slice(5, 7)) - 1]}</span>
          <span className="block text-base font-semibold tabular-nums text-ink">{Number(a.date.slice(8, 10))}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-ink">{runDisplayName(a)}</span>
          <span className="block truncate text-xs tabular-nums text-ink-2">
            {km(a.distanceKm, 2)} · {pace ? `${formatPace(pace)} /km` : '—'}
            {a.avgHr !== null ? ` · HR ${a.avgHr}` : ''}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          {a.runType ? (
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink" data-run-type-badge={a.runType.type}>
              {RUN_TYPE_LABEL[a.runType.type]}
            </span>
          ) : stream ? (
            <span className="rounded-full bg-warn/15 px-2 py-0.5 text-[11px] text-warn" data-run-type-pending>
              Cek jenis
            </span>
          ) : null}
          {stream && <span className="text-[10px] font-medium text-volt">GPX</span>}
        </span>
        <ChevronRight size={15} className="shrink-0 text-ink-3" aria-hidden />
      </a>
    </li>
  )
}

// ---------- riwayat ----------

function History({ list, streams, filter }: { list: Activity[]; streams: Set<string>; filter: string }) {
  const [clearing, setClearing] = useState(false)
  const close = useCallback(() => setClearing(false), [])
  const pending = list.filter((a) => streams.has(a.id) && !a.runType)
  const typesPresent = RUN_TYPES.filter((t) => list.some((a) => a.runType?.type === t))
  const shown = filter === 'pending' ? pending : (RUN_TYPES as string[]).includes(filter) ? list.filter((a) => a.runType?.type === (filter as RunType)) : list
  const months = useMemo(() => {
    const m = new Map<string, Activity[]>()
    for (const a of shown) m.set(a.date.slice(0, 7), [...(m.get(a.date.slice(0, 7)) ?? []), a])
    return [...m.entries()]
  }, [shown])
  const chip = (id: string, label: string) => (
    <a key={id} href={id === 'all' ? viewHref('history') : viewHref('history', id)} aria-current={filter === id ? 'true' : undefined} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${filter === id ? 'border-volt text-ink' : 'border-line text-ink-3'}`}>
      {label}
    </a>
  )

  return (
    <>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" data-history-filters>
        {chip('all', `Semua ${list.length}`)}
        {pending.length > 0 && chip('pending', `Perlu konfirmasi ${pending.length}`)}
        {typesPresent.map((t) => chip(t, RUN_TYPE_LABEL[t]))}
      </div>
      {shown.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-2">Tidak ada lari untuk filter ini.</p>
        </Card>
      ) : (
        <div className="space-y-2" data-history>
          {months.map(([ym, runs], i) => (
            <details key={`${filter}-${ym}`} open={i === 0 || filter !== 'all'} className="rounded-2xl border border-line bg-surface px-3 py-2" data-month={ym}>
              <summary className="flex cursor-pointer list-none items-center justify-between py-1">
                <span className="text-sm font-medium text-ink">
                  {MONTHS[Number(ym.slice(5, 7)) - 1]} {ym.slice(0, 4)}
                </span>
                <span className="text-xs tabular-nums text-ink-2">
                  {runs.length} lari · {km(Math.round(runs.reduce((t, a) => t + (a.distanceKm ?? 0), 0) * 10) / 10)}
                </span>
              </summary>
              <ul className="-mx-1 mt-1 divide-y divide-line">
                {runs.map((a) => (
                  <RunRow key={a.id} a={a} stream={streams.has(a.id)} dateStyle="day" />
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
      <button type="button" onClick={() => setClearing(true)} className="w-full py-2 text-xs text-ink-3">
        Hapus semua
      </button>
      <BottomSheet open={clearing} title="Hapus semua riwayat lari?" onClose={close}>
        <p className="text-sm text-ink-2">Semua lari hasil import (termasuk rekaman detail) dihapus dari HP ini. Jurnal, sesi analisa video, dan file asli tidak tersentuh. Bisa import ulang kapan saja.</p>
        <button type="button" onClick={() => void clearActivities(getDb()).then(close)} className="mt-4 w-full rounded-lg bg-bad px-3 py-2.5 text-sm font-semibold text-white">
          Hapus {list.length} lari
        </button>
      </BottomSheet>
    </>
  )
}

// ---------- kondisi, tercepat, volume ----------

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{value}</p>
      {hint && <p className="text-xs text-ink-2">{hint}</p>}
    </div>
  )
}

function FitnessCard({ s }: { s: FitnessSummary }) {
  return (
    <Card title="Kondisi saat ini" icon={<Gauge size={14} aria-hidden />}>
      <div data-fitness className="grid grid-cols-2 gap-2">
        <Stat label="Rata-rata / minggu (4 mg)" value={km(s.avg4Km)} hint={s.avg8Km !== null ? `8 minggu: ${km(s.avg8Km)}` : undefined} />
        <Stat label="Lari / minggu (4 mg)" value={s.runsPerWeek4 === null ? '—' : `${s.runsPerWeek4.toLocaleString('id-ID')}×`} hint={s.activeWeeks8 !== null ? `${s.activeWeeks8} dari 8 minggu ada lari` : undefined} />
        <Stat label="Terpanjang (8 mg)" value={km(s.longest8?.km ?? null)} hint={s.longest8 ? formatDate(s.longest8.date) : undefined} />
        <Stat label="Pace tipikal (8 mg)" value={s.typicalPaceSec === null ? '—' : `${formatPace(s.typicalPaceSec)} /km`} hint={s.typicalPaceSec !== null ? `median ${s.typicalPaceRuns} lari ≥ 3 km` : undefined} />
      </div>
      {s.notes.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {s.notes.map((n) => (
            <li key={n} className="flex gap-2 text-xs text-warn">
              <TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden /> {n}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-ink-3">Gambaran volume & kebiasaan dari ringkasan aktivitas — bukan penilaian kebugaran. Grafik volume ada di Progres.</p>
    </Card>
  )
}

function VolumeCard({ s }: { s: FitnessSummary }) {
  return (
    <Card title="Volume mingguan" icon={<Gauge size={14} aria-hidden />}>
      {s.change4Pct !== null && (
        <p className="mb-3 text-xs text-ink-2">
          Volume 4 minggu terakhir {s.change4Pct === 0 ? 'sama dengan' : `${Math.abs(s.change4Pct)}% ${s.change4Pct > 0 ? 'lebih tinggi' : 'lebih rendah'} dari`} 4 minggu sebelumnya.
        </p>
      )}
      <WeeklyChart weeks={s.weeks} current={s.thisWeek} />
      <p className="mt-3 text-xs text-ink-3">HR tersedia di {s.hrCoveragePct ?? 0}% lari 8 minggu terakhir.</p>
    </Card>
  )
}

function BestCard({ s }: { s: FitnessSummary }) {
  if (!s.best.length) return null
  return (
    <Card title="Lari tercepat per jarak (12 minggu)" icon={<ListOrdered size={14} aria-hidden />}>
      <ul data-best className="divide-y divide-line text-sm">
        {s.best.map((b) => (
          <li key={b.label} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="font-medium text-ink">{b.label}</p>
              <p className="text-xs tabular-nums text-ink-2">
                {km(b.distanceKm, 2)} · {dur(b.timeSec)} · {formatDate(b.date)}
              </p>
            </div>
            <span className="shrink-0 text-base font-semibold tabular-nums text-ink">{formatPace(b.paceSec)} /km</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3">Dari rata-rata seluruh aktivitas yang jaraknya mendekati, bukan segmen terbaik di dalam lari. Rute, cuaca & elevasi tidak diperhitungkan.</p>
    </Card>
  )
}
