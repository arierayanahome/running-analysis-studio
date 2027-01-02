import { useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { cn } from '../../lib/cn'
import { crossForm, EMPTY_LOG, LOG_FIELDS, parseLog, saveCrossLog, saveStrengthLog, strengthForm, type LogForm } from '../../modules/cross'
import { getDb } from '../../modules/storage'
import type { CrossSession, StrengthSession } from '../../modules/storage/types'

/** Kotak angka dari jam (0.11.54). `only` membatasi kolom, mis. tanpa menit saat sesi dihitung aplikasi. */
export function LogFields({ f, set, prefix, only }: { f: LogForm; set: (f: LogForm) => void; prefix: string; only?: readonly (typeof LOG_FIELDS)[number]['key'][] }) {
  const xs = LOG_FIELDS.filter((x) => !only || only.includes(x.key))
  return (
    <div className={cn('grid gap-2', xs.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
      {xs.map((x) => (
        <label key={x.key} className="block min-w-0 text-xs text-ink-2">
          <span className="block truncate">
            {x.label}
            {x.unit && <span className="text-ink-3"> ({x.unit})</span>}
          </span>
          <input
            inputMode="numeric"
            value={f[x.key]}
            onChange={(e) => set({ ...f, [x.key]: e.target.value })}
            placeholder="—"
            className="mt-1 h-11 w-full min-w-0 rounded-lg border border-line bg-surface-2 px-3 text-base tabular-nums text-ink"
            data-log-field={x.key}
            {...{ [`data-${prefix}-${x.key}`]: '' }}
          />
        </label>
      ))}
    </div>
  )
}

export type LogTarget =
  | { kind: 'badminton'; date: string; prev: CrossSession | null }
  | { kind: 'strength'; date: string; prev: StrengthSession | null; plan: { templateId: string | null; name: string } }

/** Popup isian hasil sesi strength / badminton: semua kolom opsional. */
export function SessionLogForm({ t, maxDate, onDone }: { t: LogTarget; /** terisi = tanggal bisa diganti, paling akhir tanggal ini */ maxDate?: string; onDone?: () => void }) {
  const [f, setForm] = useState<LogForm>(() => (t.prev ? (t.kind === 'badminton' ? crossForm(t.prev) : strengthForm(t.prev)) : EMPTY_LOG))
  const [date, setDate] = useState(t.date)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (x: LogForm) => {
    setForm(x)
    setError(null)
    setSaved(false)
  }
  const submit = async () => {
    const v = parseLog(f)
    if ('error' in v) return setError(v.error)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (maxDate && date > maxDate)) return setError('Tanggal tidak valid.')
    setBusy(true)
    try {
      if (t.kind === 'badminton') await saveCrossLog(getDb(), date, v.value, t.prev)
      else await saveStrengthLog(getDb(), date, v.value, t.prev, t.plan)
      if (!t.prev) setForm(EMPTY_LOG)
      setError(null)
      setSaved(true)
      onDone?.()
    } catch {
      setError('Gagal menyimpan. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="space-y-3"
      {...{ [`data-${t.kind}-form`]: '' }}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {maxDate && (
        <label className="block text-xs text-ink-2">
          Tanggal
          <input
            type="date"
            value={date}
            max={maxDate}
            onChange={(e) => {
              setDate(e.target.value)
              setSaved(false)
            }}
            className="mt-1 block h-11 w-full min-w-0 rounded-lg border border-line bg-surface-2 px-3 text-base text-ink"
            {...{ [`data-${t.kind}-date`]: '' }}
          />
        </label>
      )}
      <LogFields f={f} set={set} prefix={t.kind} />
      <fieldset>
        <legend className="text-xs text-ink-2">
          RPE — seberapa berat? <span className="text-ink-3">1 sangat ringan · 10 maksimal</span>
        </legend>
        <div className="mt-1 grid grid-cols-10 gap-1">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={f.rpe === v}
              onClick={() => set({ ...f, rpe: f.rpe === v ? null : v })}
              className={cn('h-11 rounded-lg border text-sm tabular-nums', f.rpe === v ? 'border-volt bg-volt font-semibold text-volt-ink' : 'border-line text-ink-2')}
              data-log-rpe={v}
            >
              {v}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="block text-xs text-ink-2">
        Catatan
        <textarea value={f.notes} onChange={(e) => set({ ...f, notes: e.target.value })} rows={2} maxLength={1000} className="mt-1 w-full rounded-lg border border-line bg-surface-2 p-2 text-base text-ink" data-log-notes />
      </label>
      {error && (
        <p role="alert" className="text-xs text-bad" data-log-error>
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-xs text-ok" {...{ [`data-${t.kind}-saved`]: '' }}>
          Tersimpan — muncul di kalender.
        </p>
      )}
      <button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-volt text-sm font-semibold text-volt-ink disabled:opacity-60" {...{ [`data-${t.kind}-save`]: '' }}>
        Simpan
      </button>
      <p className="text-[11px] text-ink-3">Semua kolom boleh kosong; salin dari jam. Tidak dihitung ke km atau beban lari.</p>
    </form>
  )
}

/** Lembar isian di atas popup hari. */
export function SessionLogSheet({ target, onClose }: { target: LogTarget | null; onClose: () => void }) {
  const name = target?.kind === 'strength' ? 'strength' : 'badminton'
  return (
    <BottomSheet open={target !== null} title={target?.prev ? `Hasil ${name}` : `Catat ${name}`} onClose={onClose}>
      {target && <SessionLogForm key={`${target.kind}-${target.date}-${target.prev?.id ?? 'baru'}`} t={target} onDone={onClose} />}
    </BottomSheet>
  )
}
