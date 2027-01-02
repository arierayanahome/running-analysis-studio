import { useScrollFade } from '../../lib/useScrollFade'
import { UntypedRunsLink } from './UntypedRuns'
import { ImportWidgetSend } from '../widget/SendToWidget'
import { ImportFamilySend } from '../family/FamilyShare'
import { ChevronRight, FileUp, Plus, Search, X } from 'lucide-react'
import { useToday } from '../../lib/today'
import { Fragment, lazy, Suspense, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { StickySubNav, subNavCls, subNavItemCls } from '../../components/ui/SubNav'
import { Card } from '../../components/ui/Card'
import { activityPace, importActivityFiles, matchRun, runMeta, listActivities, runDisplayName, type ImportReport } from '../../modules/activities'
import { DAY_SHORT, dayOfWeek } from '../../modules/plan'
import { takeSharedFiles } from '../../modules/pwa/sharedFiles'
import { isIos } from '../../modules/pwa/storage'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Activity, RunType } from '../../modules/storage/types'
import { RUN_TYPE_LABEL, RUN_TYPES, streamIds } from '../../modules/streams'
import { summarizeFitness } from '../../modules/training'
import { RecapCard } from './RecapCard'
import { ProgressView } from './ProgressView'
import { HistoryChart } from './HistoryChart'
import { FirstSteps } from '../settings/FirstSteps'
import { IosInstallHint } from '../settings/IosInstallHint'
import { ShoesCard } from '../shoes/ShoesCard'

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
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

/**
 * Tab "Lari": Ringkasan (rekap, kondisi, lari terakhir) · Riwayat (per bulan + filter) · Progres (tren, tercepat, volume) · Battle (9F).
 * Import lewat tombol "+ Import" (panel bawah); bila belum ada data, kartu import tampil penuh.
 */
export function RunsPanel({ view = 'summary', filter, openImport = false, shared = false }: { view?: RunsView; filter?: string; openImport?: boolean; shared?: boolean }) {
  const q = useLiveQuery(async () => ({ list: await listActivities(getDb()), streams: await streamIds(getDb()) }), [])
  const list = useMemo(() => (q.status === 'ready' ? q.data.list : []), [q])
  const streams = useMemo(() => (q.status === 'ready' ? q.data.streams : new Set<string>()), [q])
  const today = useToday()
  const summary = useMemo(() => summarizeFitness(list, today), [list, today])
  const imp = useImport(shared)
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
      {q.status === 'ready' && !hasData && <IosInstallHint />}
      {q.status === 'ready' && view === 'summary' && !hasData && <FirstSteps />}
      {q.status === 'ready' && !hasData && (
        <Card title="Import riwayat lari" icon={<FileUp size={14} aria-hidden />}>
          <ImportHelp busy={imp.busy} onPick={imp.pick} />
        </Card>
      )}
      {hasData && (
        <StickySubNav className="-my-1 flex items-center gap-2">
          <nav aria-label="Bagian lari" className={subNavCls}>
            {VIEWS.map((v) => (
              <a key={v.id} href={viewHref(v.id)} aria-current={view === v.id ? 'page' : undefined} className={subNavItemCls(view === v.id)}>
                {v.label}
              </a>
            ))}
          </nav>
          {/* 14U: ikon saja supaya tab "Ringkasan" muat satu baris */}
          <button type="button" onClick={() => setSheet(true)} aria-label="Import" title="Import lari" className="grid size-9 shrink-0 place-items-center rounded-full bg-volt text-volt-ink" data-import-open>
            <Plus size={18} strokeWidth={2.5} aria-hidden />
          </button>
        </StickySubNav>
      )}
      {imp.error && (
        <p role="alert" className="rounded-lg bg-bad/10 p-3 text-sm text-bad">
          {imp.error}
        </p>
      )}
      {imp.report && <ImportResult r={imp.report} onClose={imp.clear} />}

      {q.status === 'ready' && hasData && view === 'summary' && (
        <>
          <FirstSteps />
          {pending > 0 && (
            <a href={viewHref('history', 'pending')} className="flex items-center justify-between rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-ink" data-pending-confirm>
              <span>
                <b>{pending} lari</b> menunggu konfirmasi jenis
              </span>
              <ChevronRight size={16} className="text-ink-3" aria-hidden />
            </a>
          )}
          {/* 11B: satu kartu periode (minggu/bulan, bisa mundur). Prediksi, kebiasaan & ringkasan minggu lalu pindah ke Progres. */}
          <RecapCard compact />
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
      {q.status === 'ready' && hasData && view === 'progress' && <ProgressView key={filter ?? ''} summary={summary} hasStreams={streams.size > 0} section={filter} />}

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

function useImport(shared: boolean) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const onFiles = async (files: Iterable<File> & { length: number }) => {
    if (!files.length) return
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
  // 0.11.40: file dari menu Bagikan Android — diimpor sekali, lalu alamat kembali ke #runs agar muat ulang tidak mengulang
  const taken = useRef(false)
  const fromShare = useEffectEvent(async () => {
    try {
      const files = await takeSharedFiles()
      if (files.length) await onFiles(files)
      else setError('Tidak ada file yang diterima. Coba bagikan lagi, atau pilih filenya lewat tombol Import.')
    } catch (e) {
      setError(`File yang dibagikan tidak bisa dibaca. ${e instanceof Error ? e.message : ''}`)
    }
    window.location.replace(hrefFor('runs'))
  })
  useEffect(() => {
    if (!shared || taken.current) return
    taken.current = true
    void fromShare()
  }, [shared])
  const input = (
    <input
      ref={ref}
      data-testid="activity-input"
      type="file"
      multiple
      // 0.11.47: iOS bisa menganggap .gpx/.fit tipe tak dikenal dan mengabu-abukannya — di sana semua file boleh dipilih, isi tetap diperiksa saat dibaca
      accept={isIos() ? undefined : '.zip,.csv,.gpx,.fit,.tcx,.gz,application/zip,text/csv,application/gpx+xml,application/gzip,application/octet-stream'}
      className="hidden"
      onChange={(e) => e.target.files && void onFiles(e.target.files)}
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
  const ok = r.added > 0 || r.duplicates > 0 || r.streamsAdded > 0 || r.crossAdded > 0 || r.heatFilled > 0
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
      {r.heatFilled > 0 && (
        <p className="mt-1" data-heat-filled={r.heatFilled}>
          <b>{r.heatFilled}</b> lari mendapat suhu otomatis dari file (cuaca Strava / sensor jam). Suhu yang Anda pilih sendiri tidak diubah.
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
      {(r.added > 0 || r.streamsAdded > 0) && (
        <>
          <ImportWidgetSend />
          <ImportFamilySend />
        </>
      )}
    </div>
  )
}

// ---------- baris lari ----------

function RunRow({ a, stream, dateStyle }: { a: Activity; stream: boolean; dateStyle: 'short' | 'day' }) {
  const pace = activityPace(a)
  const name = runDisplayName(a)
  return (
    <li data-activity data-has-stream={stream || undefined}>
      <a href={hrefFor('runs', a.id)} className="flex items-center gap-3 px-1 py-2.5">
        <span className="w-9 shrink-0 text-center leading-tight">
          <span className="block text-[10px] uppercase text-ink-3">{dateStyle === 'day' ? DAY_SHORT[dayOfWeek(a.date)] : MONTHS_SHORT[Number(a.date.slice(5, 7)) - 1]}</span>
          <span className="block text-base font-semibold tabular-nums text-ink">{Number(a.date.slice(8, 10))}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-ink">{name}</span>
          {/* 0.11.19: bagian yang tak muat pindah utuh ke baris berikut (dulu terpotong jadi "HR 1…") */}
          <span className="block text-xs tabular-nums text-ink-2" data-run-meta>
            {runMeta(a, name, pace)
              .split(' · ')
              .map((part, i) => (
                <Fragment key={i}>
                  {i > 0 && ' · '}
                  <span className="whitespace-nowrap">{part}</span>
                </Fragment>
              ))}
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

/** 0.11.40: daftar lari satu bulan baru disiapkan saat bulannya dibuka (dulu semua bulan sekaligus). */
function MonthGroup({ ym, runs, streams, initialOpen }: { ym: string; runs: Activity[]; streams: Set<string>; initialOpen: boolean }) {
  const [ready, setReady] = useState(initialOpen)
  return (
    <details open={initialOpen} onToggle={(e) => e.currentTarget.open && setReady(true)} className="rounded-2xl border border-line bg-surface px-3 py-2" data-month={ym}>
      <summary className="flex cursor-pointer list-none items-center justify-between py-1">
        <span className="text-sm font-medium text-ink">
          {MONTHS[Number(ym.slice(5, 7)) - 1]} {ym.slice(0, 4)}
        </span>
        <span className="text-xs tabular-nums text-ink-2">
          {runs.length} lari · {km(Math.round(runs.reduce((t, a) => t + (a.distanceKm ?? 0), 0) * 10) / 10)}
        </span>
      </summary>
      {ready && (
        <ul className="-mx-1 mt-1 divide-y divide-line">
          {runs.map((a) => (
            <RunRow key={a.id} a={a} stream={streams.has(a.id)} dateStyle="day" />
          ))}
        </ul>
      )}
    </details>
  )
}

function History({ list, streams, filter }: { list: Activity[]; streams: Set<string>; filter: string }) {
  const [query, setQuery] = useState('')
  const pending = list.filter((a) => streams.has(a.id) && !a.runType)
  const typesPresent = RUN_TYPES.filter((t) => list.some((a) => a.runType?.type === t))
  const byFilter = filter === 'pending' ? pending : (RUN_TYPES as string[]).includes(filter) ? list.filter((a) => a.runType?.type === (filter as RunType)) : list
  const shown = useMemo(() => (query.trim() ? byFilter.filter((a) => matchRun(a, query)) : byFilter), [byFilter, query])
  const months = useMemo(() => {
    const m = new Map<string, Activity[]>()
    for (const a of shown) m.set(a.date.slice(0, 7), [...(m.get(a.date.slice(0, 7)) ?? []), a])
    return [...m.entries()]
  }, [shown])
  const fade = useScrollFade<HTMLDivElement>()
  const chip = (id: string, label: string) => (
    <a key={id} href={id === 'all' ? viewHref('history') : viewHref('history', id)} aria-current={filter === id ? 'true' : undefined} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${filter === id ? 'border-volt text-ink' : 'border-line text-ink-3'}`}>
      {label}
    </a>
  )

  const today = useToday()
  const filterLabel = filter === 'pending' ? 'perlu konfirmasi' : (RUN_TYPES as string[]).includes(filter) ? RUN_TYPE_LABEL[filter as RunType] : null

  return (
    <>
      <UntypedRunsLink className="rounded-2xl px-4 py-3 text-sm" />
      <HistoryChart list={shown} today={today} filterLabel={filterLabel} />
      <label className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm">
        <Search size={15} className="shrink-0 text-ink-3" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama atau tanggal (mis. 13 Des)"
          aria-label="Cari lari"
          className="min-w-0 flex-1 bg-transparent text-ink placeholder:text-ink-3 focus:outline-none"
          data-history-search
        />
      </label>
      <div ref={fade} className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1" data-history-filters>
        {chip('all', `Semua ${list.length}`)}
        {pending.length > 0 && chip('pending', `Perlu konfirmasi ${pending.length}`)}
        {typesPresent.map((t) => chip(t, RUN_TYPE_LABEL[t]))}
      </div>
      {shown.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-2" data-history-empty>{query.trim() ? `Tidak ada lari yang cocok dengan "${query.trim()}".` : 'Tidak ada lari untuk filter ini.'}</p>
        </Card>
      ) : (
        <div className="space-y-2" data-history>
          {months.map(([ym, runs], i) => (
            <MonthGroup
              key={`${filter}-${query.trim() ? 'q' : ''}-${ym}`}
              ym={ym}
              runs={runs}
              streams={streams}
              initialOpen={i === 0 || filter !== 'all' || !!query.trim()}
            />
          ))}
        </div>
      )}
      {/* 14U/14Y: "Hapus semua" ada di Setelan › Hapus data (jauh dari daftar, tidak tersentuh tak sengaja) */}
      <p className="text-center text-[11px] text-ink-3">
        Hapus riwayat lari ada di{' '}
        <a href={hrefFor('settings', 'hapus')} className="underline" data-history-clear-link>
          Setelan › Hapus data
        </a>
      </p>
    </>
  )
}

// ---------- kondisi, tercepat, volume ----------

