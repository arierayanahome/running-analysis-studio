import { Activity as ActivityIcon, ChevronRight, FileUp, Gauge, ListOrdered, Trash2, TriangleAlert } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { RUN_TYPE_LABEL, streamIds } from '../../modules/streams'
import { RecapCard } from './RecapCard'
import { StreamTrendsCard } from './StreamTrendsCard'
import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { activityPace, clearActivities, deleteActivity, importActivityFiles, listActivities, localDate, type ImportReport } from '../../modules/activities'
import { formatPace } from '../../modules/journal'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Activity } from '../../modules/storage/types'
import { summarizeFitness, type FitnessSummary } from '../../modules/training'
import { WeeklyChart } from './WeeklyChart'

const ProgressCard = lazy(() => import('./ProgressCard'))

const km = (v: number | null, d = 1) => (v === null ? '—' : `${v.toLocaleString('id-ID', { maximumFractionDigits: d })} km`)
const dur = (sec: number) => {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.round(sec % 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}
const SPORT_LABEL: Record<Activity['sport'], string> = { run: 'Lari', 'trail-run': 'Trail', 'virtual-run': 'Virtual/treadmill' }

/** Tab "Lari" di halaman Latihan: import arsip Strava/GPX, kondisi saat ini, daftar lari. */
export function RunsPanel() {
  const q = useLiveQuery(async () => ({ list: await listActivities(getDb()), streams: await streamIds(getDb()) }), [])
  const list = useMemo(() => (q.status === 'ready' ? q.data.list : []), [q])
  const streams = useMemo(() => (q.status === 'ready' ? q.data.streams : new Set<string>()), [q])
  const [today] = useState(() => localDate(Date.now()))
  const summary = useMemo(() => summarizeFitness(list, today), [list, today])

  return (
    <div className="space-y-4">
      <ImportCard hasData={list.length > 0} />
      {q.status === 'error' && (
        <p role="alert" className="text-sm text-bad">
          Gagal membaca database: {q.error.message}
        </p>
      )}
      {q.status === 'ready' && list.length > 0 && (
        <>
          <RecapCard />
          <FitnessCard s={summary} />
          <BestCard s={summary} />
          {streams.size > 0 && <StreamTrendsCard />}
          {streams.size > 0 && (
            <Suspense fallback={null}>
              <ProgressCard />
            </Suspense>
          )}
          <ActivityList list={list} streams={streams} />
        </>
      )}
    </div>
  )
}

function ImportCard({ hasData }: { hasData: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [error, setError] = useState<string | null>(null)

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    setReport(null)
    setError(null)
    try {
      setReport(await importActivityFiles(getDb(), [...files]))
    } catch (e) {
      setError(`Import gagal, tidak ada data yang berubah. ${e instanceof Error ? e.message : ''}`)
    } finally {
      setBusy(false)
      if (ref.current) ref.current.value = ''
    }
  }

  return (
    <Card title={hasData ? 'Perbarui riwayat lari' : 'Import riwayat lari'} icon={<FileUp size={14} aria-hidden />}>
      <p className="text-sm text-ink-2">
        Pilih <b>ZIP arsip Strava</b> (atau <code>activities.csv</code> di dalamnya) untuk ringkasan semua lari, dan/atau <b>file GPX</b> per lari (mis. export dari Zepp) untuk
        <b> rekaman detail</b>: split per km, grafik pace/HR/elevasi, usaha terbaik. GPX untuk lari yang sudah ada otomatis ditautkan. Diproses di HP ini — tidak diunggah ke mana
        pun; rute/koordinat, foto, dan media tidak disimpan.
      </p>
      <details className="mt-3 rounded-lg bg-surface-2 p-3 text-sm text-ink-2">
        <summary className="cursor-pointer font-medium text-ink">Cara mengambil arsip Strava</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-4">
          <li>Buka strava.com di browser (bukan aplikasi) → login.</li>
          <li>Settings → My Account → <b>Download or Delete Your Account</b> → Get Started.</li>
          <li>Bagian "Download Request" → <b>Request Your Archive</b>.</li>
          <li>Tunggu email dari Strava (bisa beberapa jam), unduh ZIP-nya ke HP.</li>
          <li>Kembali ke sini → pilih file ZIP tersebut. Import ulang kapan saja; lari yang sudah ada tidak diduplikasi.</li>
        </ol>
      </details>
      <input
        ref={ref}
        data-testid="activity-input"
        type="file"
        multiple
        accept=".zip,.csv,.gpx,application/zip,text/csv,application/gpx+xml,application/octet-stream"
        className="hidden"
        onChange={(e) => void onFiles(e.target.files)}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => ref.current?.click()}
        className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-volt px-3 py-2.5 text-sm font-semibold text-volt-ink disabled:opacity-50"
      >
        <FileUp size={15} aria-hidden /> {busy ? 'Membaca file…' : 'Pilih file'}
      </button>
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-bad/10 p-3 text-sm text-bad">
          {error}
        </p>
      )}
      {report && <ImportResult r={report} />}
    </Card>
  )
}

function ImportResult({ r }: { r: ImportReport }) {
  const ok = r.added > 0 || r.duplicates > 0 || r.streamsAdded > 0
  return (
    <div role="status" data-import-report className={`mt-3 rounded-lg p-3 text-sm ${ok ? 'bg-ok/10 text-ink' : 'bg-warn/10 text-ink'}`}>
      <p>
        <b>{r.added}</b> lari baru ditambahkan · {r.duplicates} sudah ada · {r.nonRun} aktivitas non-lari dilewati
      </p>
      {r.streamsAdded > 0 && (
        <p className="mt-1" data-streams-added>
          <b>{r.streamsAdded}</b> rekaman detail (GPX) ditautkan — ketuk lari di daftar untuk melihat analisisnya & mengonfirmasi jenis larinya (app memberi saran).
        </p>
      )}
      {r.distanceUnitAssumed && (
        <p className="mt-1 text-xs text-warn">File hanya punya satu kolom jarak — dianggap kilometer. Bila akun Strava memakai mil, jarak akan keliru.</p>
      )}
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
    </div>
  )
}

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
      {s.change4Pct !== null && (
        <p className="mt-3 text-xs text-ink-2">
          Volume 4 minggu terakhir {s.change4Pct === 0 ? 'sama dengan' : `${Math.abs(s.change4Pct)}% ${s.change4Pct > 0 ? 'lebih tinggi' : 'lebih rendah'} dari`} 4 minggu sebelumnya.
        </p>
      )}
      <div className="mt-4">
        <WeeklyChart weeks={s.weeks} current={s.thisWeek} />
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
      <p className="mt-3 text-xs text-ink-3">
        Dihitung dari ringkasan aktivitas Strava/GPX terhadap tanggal hari ini. HR tersedia di {s.hrCoveragePct ?? 0}% lari 8 minggu terakhir. Gambaran volume &
        kebiasaan — bukan penilaian kebugaran.
      </p>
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

function ActivityList({ list, streams }: { list: Activity[]; streams: Set<string> }) {
  const [all, setAll] = useState(false)
  const [clearing, setClearing] = useState(false)
  const close = useCallback(() => setClearing(false), [])
  const shown = all ? list : list.slice(0, 20)
  return (
    <Card
      title={`Riwayat lari (${list.length})`}
      icon={<ActivityIcon size={14} aria-hidden />}
      action={
        <button type="button" onClick={() => setClearing(true)} className="text-xs font-medium text-ink-3">
          Hapus semua
        </button>
      }
    >
      <ul className="-mx-1 divide-y divide-line">
        {shown.map((a) => (
          <li key={a.id} data-activity data-has-stream={streams.has(a.id) || undefined} className="flex items-center gap-3 px-1 py-2.5">
            <a href={hrefFor('training', 'runs', a.id)} className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{a.name}</p>
              <p className="truncate text-xs tabular-nums text-ink-2">
                {formatDate(a.date)} · {km(a.distanceKm, 2)} · {formatPace(activityPace(a))} /km
                {a.avgHr !== null ? ` · HR ${a.avgHr}` : ''}
                {a.sport !== 'run' ? ` · ${SPORT_LABEL[a.sport]}` : ''}
                {a.source === 'gpx' ? ' · GPX' : ''}
              </p>
              <p className="flex flex-wrap gap-x-2 text-[11px] font-medium">
                {a.runType ? (
                  <span className="text-ink" data-run-type-badge={a.runType.type}>
                    {RUN_TYPE_LABEL[a.runType.type]}
                  </span>
                ) : streams.has(a.id) ? (
                  <span className="text-warn" data-run-type-pending>
                    Konfirmasi jenis lari →
                  </span>
                ) : null}
                {streams.has(a.id) && <span className="text-volt">Rekaman detail ✓</span>}
              </p>
            </a>
            <ChevronRight size={15} className="shrink-0 text-ink-3" aria-hidden />
            <button type="button" aria-label={`Hapus ${a.name}`} onClick={() => void deleteActivity(getDb(), a.id)} className="grid size-9 place-items-center rounded-lg text-ink-3">
              <Trash2 size={15} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {list.length > 20 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 w-full rounded-lg border border-line py-2 text-sm text-ink-2">
          {all ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${list.length})`}
        </button>
      )}
      <BottomSheet open={clearing} title="Hapus semua riwayat lari?" onClose={close}>
        <p className="text-sm text-ink-2">Semua lari hasil import dihapus dari HP ini. Jurnal, sesi analisis video, dan file Strava asli tidak tersentuh. Bisa import ulang kapan saja.</p>
        <button
          type="button"
          onClick={() => void clearActivities(getDb()).then(close)}
          className="mt-4 w-full rounded-lg bg-bad px-3 py-2.5 text-sm font-semibold text-white"
        >
          Hapus {list.length} lari
        </button>
      </BottomSheet>
    </Card>
  )
}

