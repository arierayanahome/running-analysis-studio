import { HeartPulse, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Sparkline } from '../progress/Sparkline'
import { CheckinHistory } from '../checkin/CheckinHistory'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { CAMERA_ANGLE_LABEL } from '../../lib/labels'
import { deleteJournal, emptyForm, formatPace, listJournal, saveJournal, toForm, validateJournal, type JournalErrors, type JournalForm } from '../../modules/journal'
import { getDb, listSessions, useLiveQuery } from '../../modules/storage'
import type { PerformanceJournalEntry } from '../../modules/storage/types'

const today = () => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const num = (v: number | null, d = 0) => (v === null ? '—' : v.toLocaleString('id-ID', { maximumFractionDigits: d }))

/** Tab Jurnal di halaman Latihan: catatan manual (pace, HR, RPE, kondisi). */
export function JournalPanel() {
  const q = useLiveQuery(() => listJournal(getDb()), [])
  const entries = useMemo(() => (q.status === 'ready' ? q.data : []), [q])
  const [editing, setEditing] = useState<{ id: string | null; form: JournalForm } | null>(null)
  const [removing, setRemoving] = useState<PerformanceJournalEntry | null>(null)
  const closeEdit = useCallback(() => setEditing(null), [])
  const closeRemove = useCallback(() => setRemoving(null), [])

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-2">Catatan manual: pace, HR, RPE, kondisi tubuh.</p>
        <button
          type="button"
          onClick={() => setEditing({ id: null, form: emptyForm(today()) })}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-volt px-3 text-sm font-medium text-volt-ink"
        >
          <Plus size={16} aria-hidden /> Catat
        </button>
      </div>

      <CheckinHistory />

      {q.status === 'ready' && entries.length >= 2 && <Trends entries={entries} />}

      <Card title="Catatan latihan" icon={<HeartPulse size={14} aria-hidden />}>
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
                <EntryRow key={e.id} e={e} onEdit={() => setEditing({ id: e.id, form: toForm(e) })} onDelete={() => setRemoving(e)} />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<HeartPulse size={22} />}
              title="Belum ada catatan"
              description="Catat jarak, pace, heart rate, cadence, RPE, dan kondisi tubuh secara manual. Bisa dikaitkan dengan sesi analisis video."
            />
          ))}
      </Card>

      <p className="px-1 text-xs text-ink-3">
        Input manual — tidak ada integrasi otomatis Zepp, Amazfit, atau Strava. Data tersimpan lokal di perangkat ini.
      </p>

      {editing && <EntrySheet key={editing.id ?? 'new'} id={editing.id} initial={editing.form} onClose={closeEdit} />}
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

function EntryRow({ e, onEdit, onDelete }: { e: PerformanceJournalEntry; onEdit: () => void; onDelete: () => void }) {
  const stats = [
    e.distance !== null && `${num(e.distance, 2)} km`,
    e.averagePace !== null && `${formatPace(e.averagePace)} /km`,
    e.averageHeartRate !== null && `HR ${e.averageHeartRate}${e.maxHeartRate !== null ? `/${e.maxHeartRate}` : ''}`,
    e.cadence !== null && `${e.cadence} spm`,
    e.rpe !== null && `RPE ${e.rpe}`,
  ].filter(Boolean) as string[]
  return (
    <li data-entry={e.id} className="px-1 py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{formatDate(e.date)}</p>
          <p className="mt-0.5 text-sm tabular-nums text-ink-2">{stats.length ? stats.join(' · ') : 'Tanpa angka'}</p>
          {e.bodyCondition && <p className="mt-0.5 text-xs text-ink-3">Kondisi: {e.bodyCondition}</p>}
          {e.notes && <p className="mt-0.5 line-clamp-2 text-xs text-ink-3">{e.notes}</p>}
          {e.sessionId && (
            <a href={hrefFor('history', e.sessionId)} className="mt-1 inline-block text-xs font-medium text-volt">
              Lihat analisis video terkait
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
function Trends({ entries }: { entries: PerformanceJournalEntry[] }) {
  const chrono = [...entries].reverse()
  const rows = [
    { key: 'pace', label: 'Pace', values: chrono.map((e) => e.averagePace), fmt: (v: number) => `${formatPace(v)} /km`, note: 'lebih kecil = lebih cepat' },
    { key: 'hr', label: 'HR rata-rata', values: chrono.map((e) => e.averageHeartRate), fmt: (v: number) => `${v} bpm`, note: '' },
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

function EntrySheet({ id, initial, onClose }: { id: string | null; initial: JournalForm; onClose: () => void }) {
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
  const sameDay = sessions.status === 'ready' ? sessions.data.filter((s) => s.date === f.date) : []
  const others = sessions.status === 'ready' ? sessions.data.filter((s) => s.date !== f.date) : []

  return (
    <BottomSheet open title={id ? 'Ubah catatan' : 'Catat latihan'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-3">
        {input('date', 'Tanggal', { type: 'date', required: true })}
        <div className="grid grid-cols-2 gap-3">
          {input('distance', 'Jarak', { inputMode: 'decimal', placeholder: '10,5' }, 'km')}
          {input('pace', 'Pace rata-rata', { inputMode: 'text', placeholder: '5:30' }, 'mnt/km')}
          {input('averageHeartRate', 'HR rata-rata', { inputMode: 'numeric', placeholder: '150' }, 'bpm')}
          {input('maxHeartRate', 'HR maksimum', { inputMode: 'numeric', placeholder: '172' }, 'bpm')}
          {input('cadence', 'Cadence', { inputMode: 'numeric', placeholder: '172' }, 'spm')}
          {input('rpe', 'RPE', { inputMode: 'numeric', placeholder: '1–10' }, '1–10')}
        </div>
        {input('bodyCondition', 'Kondisi tubuh', { placeholder: 'mis. segar, betis kencang', maxLength: 200 })}
        <Field id="j-notes" label="Catatan latihan" error={errors.notes}>
          <textarea id="j-notes" value={f.notes} onChange={set('notes')} rows={3} maxLength={1000} className={cn(inputCls(errors.notes), 'h-auto py-2')} />
        </Field>
        <Field id="j-session" label="Kaitkan dengan analisis video" hint="opsional">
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
        <p className="text-[11px] text-ink-3">Semua kolom opsional kecuali tanggal. Kolom kosong disimpan sebagai "tidak diketahui".</p>
        <button type="submit" disabled={busy} className="h-12 w-full rounded-xl bg-volt font-medium text-volt-ink disabled:opacity-60">
          {busy ? 'Menyimpan…' : 'Simpan'}
        </button>
      </form>
    </BottomSheet>
  )
}
