import { appDate } from '../../lib/tz'
import { addDays } from '../../lib/dates'
import { useToday } from '../../lib/today'
import { HeartPulse, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { hrefFor, navigate } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Sparkline } from '../progress/Sparkline'
import { CheckinHistory } from '../checkin/CheckinHistory'
import { CheckinTrendCard } from '../checkin/CheckinTrendCard'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { CAMERA_ANGLE_LABEL } from '../../lib/labels'
import { deleteJournal, emptyForm, formatPace, journalNumbers, listJournal, saveJournal, toForm, validateJournal, type JournalErrors, type JournalForm } from '../../modules/journal'
import { getDb, listSessions, useLiveQuery } from '../../modules/storage'
import type { Activity, PerformanceJournalEntry } from '../../modules/storage/types'
import { activityPace, listActivities, runDisplayName } from '../../modules/activities'

const today = () => appDate(Date.now())
const num = (v: number | null, d = 0) => (v === null ? '—' : v.toLocaleString('id-ID', { maximumFractionDigits: d }))

/**
 * Tab Jurnal di halaman Latihan (11C): catatan rasa badan per lari — RPE, kondisi tubuh, catatan.
 * Angka lari (jarak, pace, HR) diambil dari lari hasil import; angka manual hanya untuk lari tanpa file.
 * #training/journal/run/<activityId> membuka catatan untuk lari itu (dari detail lari).
 */
export function JournalPanel({ runId }: { runId?: string }) {
  const q = useLiveQuery(async () => {
    const db = getDb()
    const [entries, runs] = await Promise.all([listJournal(db), listActivities(db)])
    return { entries, runs }
  }, [])
  const entries = useMemo(() => (q.status === 'ready' ? q.data.entries : []), [q])
  const runs = useMemo(() => (q.status === 'ready' ? q.data.runs : []), [q])
  const runById = useMemo(() => new Map(runs.map((a) => [a.id, a])), [runs])
  const [editing, setEditing] = useState<{ id: string | null; form: JournalForm } | null>(null)
  const [removing, setRemoving] = useState<PerformanceJournalEntry | null>(null)
  const closeEdit = useCallback(() => {
    setEditing(null)
    if (window.location.hash.includes('/journal/run/')) navigate('training', 'journal')
  }, [])
  const closeRemove = useCallback(() => setRemoving(null), [])
  // dibuka dari detail lari: catatan lari itu (ubah bila sudah ada)
  const fromRun = useMemo(() => {
    if (!runId || q.status !== 'ready') return null
    const run = runById.get(runId)
    if (!run) return null
    const existing = entries.find((e) => e.activityId === runId)
    return existing ? { id: existing.id, form: toForm(existing) } : { id: null, form: { ...emptyForm(run.date), activityId: run.id } }
  }, [runId, q.status, runById, entries])
  const sheet = editing ?? fromRun
  const now = useToday()
  const todo = useMemo(() => {
    const from = addDays(now, -7)
    return runs.find((a) => a.date >= from && a.date <= now && !entries.some((e) => e.activityId === a.id)) ?? null
  }, [runs, entries, now])
  const newForm = (): JournalForm => {
    // bawaan: lari terbaru hari ini yang belum dicatat; tidak ada → catatan tanpa file
    const t = today()
    const run = runs.find((a) => a.date === t && !entries.some((e) => e.activityId === a.id))
    return { ...emptyForm(t), activityId: run?.id ?? '' }
  }

  return (
    <div className="space-y-3">
      <CheckinTrendCard />
      <CheckinHistory />

      {q.status === 'ready' && entries.length >= 2 && <Trends entries={entries} runById={runById} />}

      <Card title="Catatan per lari" icon={<HeartPulse size={14} aria-hidden />}>
        {/* 14W: lari terbaru (7 hari) yang belum dicatat langsung ditawarkan — isian sama dengan "Isi sekarang" di detail lari */}
        {todo && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-sm" data-journal-todo={todo.id}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ink">{runDisplayName(todo)}</span>
              <span className="block text-xs text-ink-2">{formatDate(todo.date)} · belum dicatat</span>
            </span>
            <button type="button" onClick={() => setEditing({ id: null, form: { ...emptyForm(todo.date), activityId: todo.id } })} className="shrink-0 rounded-full bg-volt px-3 py-1.5 text-xs font-semibold text-volt-ink" data-journal-todo-fill>
              Isi
            </button>
          </div>
        )}
        {q.status === 'loading' && <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>}
        {q.status === 'error' && (
          <p role="alert" className="text-sm text-bad">
            Gagal membaca database: {q.error.message}
          </p>
        )}
        {q.status === 'ready' &&
          (entries.length ? (
            <ul className="-mx-1 divide-y divide-line">
              {entries.map((e) => (
                <EntryRow key={e.id} e={e} run={e.activityId ? (runById.get(e.activityId) ?? null) : null} onEdit={() => setEditing({ id: e.id, form: toForm(e) })} onDelete={() => setRemoving(e)} />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<HeartPulse size={22} />}
              title="Belum ada catatan"
              description="Habis lari, catat seberapa berat rasanya (RPE 1–10), kondisi badan, dan catatan singkat. Angka lari diambil otomatis dari file yang di-import."
            />
          ))}
        <button type="button" onClick={() => setEditing({ id: null, form: newForm() })} className="mt-2 inline-flex items-center gap-1 py-1 text-xs font-medium text-ink-2" data-journal-new>
          <Plus size={14} aria-hidden /> Catatan lari lain / tanpa file
        </button>
      </Card>

      <p className="px-1 text-xs text-ink-3">
        Jarak, pace, dan HR diambil dari lari yang di-import (GPX Zepp/Amazfit, arsip Strava). Untuk lari tanpa file, angkanya bisa diisi manual. Tersimpan lokal di HP ini.
      </p>

      {sheet && <EntrySheet key={sheet.id ?? `new-${sheet.form.activityId}`} id={sheet.id} initial={sheet.form} runs={runs} entries={entries} onClose={closeEdit} />}
      <BottomSheet open={!!removing} title="Hapus catatan?" onClose={closeRemove}>
        <div className="space-y-3 text-sm">
          <p className="text-ink-2">Catatan {removing ? formatDate(removing.date) : ''} dihapus permanen.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setRemoving(null)} className="h-11 flex-1 rounded-xl border border-line text-ink-2">
              Batal
            </button>
            <button
              type="button"
              onClick={async () => {
                if (removing) await deleteJournal(getDb(), removing.id)
                setRemoving(null)
              }}
              className="h-11 flex-1 rounded-xl bg-bad font-medium text-white"
            >
              Hapus
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  )
}

function EntryRow({ e, run, onEdit, onDelete }: { e: PerformanceJournalEntry; run: Activity | null; onEdit: () => void; onDelete: () => void }) {
  const pace = run ? activityPace(run) : null
  const stats = (
    run
      ? [run.distanceKm !== null && `${num(run.distanceKm, 2)} km`, pace !== null && `${formatPace(pace)} /km`, run.avgHr !== null && `HR ${run.avgHr}`, e.rpe !== null && `RPE ${e.rpe}`]
      : [
          e.distance !== null && `${num(e.distance, 2)} km`,
          e.averagePace !== null && `${formatPace(e.averagePace)} /km`,
          e.averageHeartRate !== null && `HR ${e.averageHeartRate}${e.maxHeartRate !== null ? `/${e.maxHeartRate}` : ''}`,
          e.cadence !== null && `${e.cadence} spm`,
          e.rpe !== null && `RPE ${e.rpe}`,
        ]
  ).filter(Boolean) as string[]
  return (
    <li data-entry={e.id} data-entry-run={e.activityId ?? undefined} className="px-1 py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">
            {formatDate(e.date)}
            {run && <span className="font-normal text-ink-2"> · {runDisplayName(run)}</span>}
            {e.activityId && !run && <span className="font-normal text-ink-3"> · lari sudah dihapus</span>}
          </p>
          <p className="mt-0.5 text-sm tabular-nums text-ink-2">{stats.length ? stats.join(' · ') : 'Tanpa angka'}</p>
          {e.bodyCondition && <p className="mt-0.5 text-xs text-ink-3">Kondisi: {e.bodyCondition}</p>}
          {e.notes && <p className="mt-0.5 line-clamp-2 text-xs text-ink-3">{e.notes}</p>}
          {run && (
            <a href={hrefFor('runs', run.id)} className="mr-3 mt-1 inline-block text-xs font-medium text-volt">
              Buka lari
            </a>
          )}
          {e.sessionId && (
            <a href={hrefFor('history', e.sessionId)} className="mt-1 inline-block text-xs font-medium text-volt">
              Lihat analisa video terkait
            </a>
          )}
        </div>
        <button type="button" onClick={onEdit} aria-label="Ubah catatan" className="grid size-9 place-items-center rounded-lg text-ink-2">
          <Pencil size={16} aria-hidden />
        </button>
        <button type="button" onClick={onDelete} aria-label="Hapus catatan" className="grid size-9 place-items-center rounded-lg text-ink-3">
          <Trash2 size={16} aria-hidden />
        </button>
      </div>
    </li>
  )
}

/** Tren mini (SVG). Hanya nilai yang diisi; urut tanggal lama → baru. */
function Trends({ entries, runById }: { entries: PerformanceJournalEntry[]; runById: ReadonlyMap<string, Activity> }) {
  const chrono = [...entries].reverse().map((e) => ({ rpe: e.rpe, ...journalNumbers(e, e.activityId ? (runById.get(e.activityId) ?? null) : null) }))
  const rows = [
    { key: 'pace', label: 'Pace', values: chrono.map((e) => e.pace), fmt: (v: number) => `${formatPace(v)} /km`, note: 'lebih kecil = lebih cepat' },
    { key: 'hr', label: 'HR rata-rata', values: chrono.map((e) => e.hr), fmt: (v: number) => `${v} bpm`, note: '' },
    { key: 'distance', label: 'Jarak', values: chrono.map((e) => e.distance), fmt: (v: number) => `${num(v, 2)} km`, note: '' },
    { key: 'rpe', label: 'RPE', values: chrono.map((e) => e.rpe), fmt: (v: number) => String(v), note: '' },
  ]
    .map((r) => ({ ...r, values: r.values.filter((v): v is number => v !== null) }))
    .filter((r) => r.values.length >= 2)
  if (!rows.length) return null
  return (
    <Card title="Tren catatan">
      <div className="space-y-3" data-journal-trend>
        {rows.map((r) => (
          <div key={r.key} className="flex items-center gap-3">
            <div className="w-28 shrink-0">
              <p className="text-xs text-ink-3">{r.label}</p>
              <p className="text-sm font-medium tabular-nums text-ink">{r.fmt(r.values.at(-1)!)}</p>
            </div>
            <div className="min-w-0 flex-1">
              <Sparkline values={r.values} label={`${r.label}: ${r.values.length} catatan`} />
            </div>
            <span className="w-14 shrink-0 text-right text-[11px] text-ink-3">{r.values.length} catatan</span>
          </div>
        ))}
        <p className="text-[11px] text-ink-3">
          Pace dan HR dipengaruhi rute, cuaca, dan jenis latihan — bandingkan latihan yang sejenis. Grafik pace: garis naik = pace lebih lambat.
        </p>
      </div>
    </Card>
  )
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-xs text-ink-2">
        {label} {hint && <span className="text-ink-3">· {hint}</span>}
      </label>
      {children}
      {error && (
        <p id={`${id}-err`} className="mt-0.5 text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  )
}

const inputCls = (err?: string) =>
  cn('mt-1 h-11 w-full rounded-xl border bg-surface-2 px-3 text-sm text-ink placeholder:text-ink-3', err ? 'border-bad' : 'border-line')

const RECENT_DAYS = 60

function EntrySheet({ id, initial, runs, entries, onClose }: { id: string | null; initial: JournalForm; runs: Activity[]; entries: PerformanceJournalEntry[]; onClose: () => void }) {
  const [f, setF] = useState<JournalForm>(initial)
  const [errors, setErrors] = useState<JournalErrors>({})
  const [busy, setBusy] = useState(false)
  const sessions = useLiveQuery(() => listSessions(getDb(), 0, 100), [])
  const set = (k: keyof JournalForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const r = validateJournal(f)
    if (!r.ok) return setErrors(r.errors)
    setBusy(true)
    try {
      await saveJournal(getDb(), r.value, id ?? undefined)
      onClose()
    } catch (err) {
      setErrors({ notes: err instanceof Error ? err.message : 'Gagal menyimpan.' })
      setBusy(false)
    }
  }
  const input = (k: keyof JournalForm, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <Field id={`j-${k}`} label={label} hint={hint} error={errors[k]}>
      <input id={`j-${k}`} value={f[k]} onChange={set(k)} aria-invalid={!!errors[k]} className={inputCls(errors[k])} {...props} />
    </Field>
  )
  // lari yang bisa dikaitkan: 60 hari terakhir, yang belum punya catatan lain (+ lari yang sedang dikaitkan)
  const cutoff = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10)
  const taken = new Set(entries.filter((e) => e.id !== id && e.activityId).map((e) => e.activityId!))
  const pickable = runs.filter((a) => a.id === f.activityId || (a.date >= cutoff && !taken.has(a.id)))
  const run = f.activityId ? (runs.find((a) => a.id === f.activityId) ?? null) : null
  const runPace = run ? activityPace(run) : null
  const pickRun = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const a = runs.find((x) => x.id === e.target.value)
    setF((x) => ({ ...x, activityId: e.target.value, date: a ? a.date : x.date }))
    setErrors({})
  }
  const sameDay = sessions.status === 'ready' ? sessions.data.filter((s) => s.date === f.date) : []
  const others = sessions.status === 'ready' ? sessions.data.filter((s) => s.date !== f.date) : []

  return (
    <BottomSheet open title={id ? 'Ubah catatan' : 'Catat rasa badan'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <Field id="j-activity" label="Lari">
          <select id="j-activity" value={f.activityId} onChange={pickRun} className={inputCls()} data-journal-run>
            <option value="">Tanpa file — isi angka manual</option>
            {pickable.map((a) => (
              <option key={a.id} value={a.id}>
                {formatDate(a.date)} · {runDisplayName(a)}
              </option>
            ))}
          </select>
        </Field>
        {run ? (
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm tabular-nums text-ink-2" data-journal-run-summary>
            {[run.distanceKm !== null && `${num(run.distanceKm, 2)} km`, runPace !== null && `${formatPace(runPace)} /km`, run.avgHr !== null && `HR ${run.avgHr}`].filter(Boolean).join(' · ') || 'Tanpa angka'}
            <span className="block text-[11px] text-ink-3">Dari file import — tidak perlu diisi lagi.</span>
          </p>
        ) : (
          <>
            {input('date', 'Tanggal', { type: 'date', required: true })}
            <div className="grid grid-cols-2 gap-3" data-journal-manual>
              {input('distance', 'Jarak', { inputMode: 'decimal', placeholder: '10,5' }, 'km')}
              {input('pace', 'Pace rata-rata', { inputMode: 'text', placeholder: '5:30' }, 'mnt/km')}
              {input('averageHeartRate', 'HR rata-rata', { inputMode: 'numeric', placeholder: '150' }, 'bpm')}
              {input('maxHeartRate', 'HR maksimum', { inputMode: 'numeric', placeholder: '172' }, 'bpm')}
              {input('cadence', 'Cadence', { inputMode: 'numeric', placeholder: '172' }, 'spm')}
            </div>
          </>
        )}
        {input('rpe', 'Seberapa berat (RPE)', { inputMode: 'numeric', placeholder: '1–10' }, '1 = sangat ringan · 10 = maksimal')}
        {input('bodyCondition', 'Kondisi tubuh', { placeholder: 'mis. segar, betis kencang', maxLength: 200 })}
        <Field id="j-notes" label="Catatan latihan" error={errors.notes}>
          <textarea id="j-notes" value={f.notes} onChange={set('notes')} rows={3} maxLength={1000} className={cn(inputCls(errors.notes), 'h-auto py-2')} />
        </Field>
        <Field id="j-session" label="Kaitkan dengan analisa video" hint="opsional">
          <select id="j-session" value={f.sessionId} onChange={set('sessionId')} className={inputCls()}>
            <option value="">Tidak dikaitkan</option>
            {sameDay.length > 0 && (
              <optgroup label="Tanggal yang sama">
                {sameDay.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatDate(s.date)} · {CAMERA_ANGLE_LABEL[s.cameraAngle]}
                  </option>
                ))}
              </optgroup>
            )}
            {others.length > 0 && (
              <optgroup label="Sesi lain">
                {others.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatDate(s.date)} · {CAMERA_ANGLE_LABEL[s.cameraAngle]}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Field>
        <p className="text-[11px] text-ink-3">Semua kolom opsional{run ? '' : ' kecuali tanggal'}. Kolom kosong disimpan sebagai "tidak diketahui".</p>
        <button type="submit" disabled={busy} className="h-12 w-full rounded-xl bg-volt font-medium text-volt-ink disabled:opacity-60">
          {busy ? 'Menyimpan…' : 'Simpan'}
        </button>
      </form>
    </BottomSheet>
  )
}
