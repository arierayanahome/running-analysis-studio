import { Bell, BellOff, Check, Info, Plus, Timer, X } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { getDb } from '../../modules/storage'
import type { SessionExtras, StrengthEntry, StrengthSession, StrengthSet } from '../../modules/storage/types'
import { addSet, deleteStrength, doneSets, exerciseById, finishSession, lastPerformance, progressionHint, saveStrength, summarizeSets, type Exercise } from '../../modules/strength'
import { EMPTY_LOG, parseLog, type LogForm } from '../../modules/cross'
import { LogFields } from '../home/SessionLog'
import { ExerciseDetail } from './ExerciseDetail'
import { armRestSound, readRestSound, restDone, saveRestSound, useKeepAwake } from './restAlert'

const restUntil = (sec: number) => Date.now() + sec * 1000
const saveFinished = (s: StrengthSession, rpe: number | null, notes: string, x: SessionExtras) => saveStrength(getDb(), { ...finishSession(s, rpe, notes, Date.now()), ...x })
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, Math.floor(sec % 60))).padStart(2, '0')}`
const parse = (v: string, max: number): number | null => {
  const n = Number(v.replace(',', '.'))
  return v.trim() === '' || !Number.isFinite(n) || n < 0 ? null : Math.min(max, Math.round(n * 10) / 10)
}

/** Mode latihan: isi set, centang selesai, timer istirahat. Setiap perubahan langsung tersimpan (draf). */
export function SessionRunner({ initial, history }: { initial: StrengthSession; history: StrengthSession[] }) {
  const [s, setS] = useState(initial)
  const [now, setNow] = useState(() => Date.now())
  const [restEnd, setRestEnd] = useState<number | null>(null)
  const [info, setInfo] = useState<Exercise | null>(null)
  const [finishing, setFinishing] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const closeInfo = useCallback(() => setInfo(null), [])
  const closeFinish = useCallback(() => setFinishing(false), [])
  const closeDiscard = useCallback(() => setDiscarding(false), [])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const restLeft = restEnd !== null ? Math.ceil((restEnd - now) / 1000) : null
  const [sound, setSound] = useState(readRestSound)
  const onRestDone = useEffectEvent(() => restDone(sound))
  useKeepAwake()
  // sekali per istirahat (dulu getar berulang tiap detik sampai timer ditutup)
  useEffect(() => {
    if (restEnd === null) return
    const t = setTimeout(() => onRestDone(), Math.max(0, restEnd - Date.now()))
    return () => clearTimeout(t)
  }, [restEnd])

  const update = (next: StrengthSession) => {
    setS(next)
    void saveStrength(getDb(), next)
  }
  const updateEntry = (i: number, entry: StrengthEntry) => update({ ...s, entries: s.entries.map((e, k) => (k === i ? entry : e)) })
  const updateSet = (i: number, j: number, patch: Partial<StrengthSet>) => {
    const e = s.entries[i]!
    updateEntry(i, { ...e, sets: e.sets.map((x, k) => (k === j ? { ...x, ...patch } : x)) })
    if (patch.done) {
      armRestSound()
      setRestEnd(restUntil(e.target.restSec))
    }
  }

  const total = doneSets(s)
  return (
    <div className="space-y-3" data-session-runner>
      <div className="sticky top-0 z-10 -mx-4 flex items-center justify-between gap-3 border-b border-line bg-bg/95 px-4 py-3 backdrop-blur">
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{s.name}</p>
          <p className="text-xs tabular-nums text-ink-2">
            {clock((now - s.startedAt) / 1000)} · {total} set selesai
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => setDiscarding(true)} className="h-10 rounded-xl border border-line px-3 text-sm text-ink-2">
            Buang
          </button>
          <button type="button" onClick={() => setFinishing(true)} className="h-10 rounded-xl bg-volt px-3 text-sm font-semibold text-volt-ink">
            Selesai
          </button>
        </div>
      </div>

      {s.entries.map((e, i) => {
        const ex = exerciseById(e.exerciseId)
        if (!ex) return null
        return <EntryCard key={`${e.exerciseId}-${i}`} ex={ex} entry={e} history={history} onInfo={() => setInfo(ex)} onSet={(j, p) => updateSet(i, j, p)} onAdd={() => updateEntry(i, addSet(e))} />
      })}

      {restLeft !== null && (
        <div role="timer" aria-live="polite" className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-line-strong bg-surface p-3 shadow-lg">
          <Timer size={18} className={restLeft <= 0 ? 'text-ok' : 'text-volt'} aria-hidden />
          <p className="flex-1 text-sm text-ink">{restLeft > 0 ? <>Istirahat <b className="tabular-nums">{clock(restLeft)}</b></> : 'Istirahat selesai — set berikutnya'}</p>
          <button
            type="button"
            aria-pressed={sound}
            aria-label="Bunyi saat istirahat selesai"
            onClick={() => {
              saveRestSound(!sound)
              setSound(!sound)
              armRestSound()
            }}
            className={cn('grid size-9 place-items-center rounded-lg', sound ? 'text-volt' : 'text-ink-3')}
            data-rest-sound={sound ? 'on' : 'off'}
          >
            {sound ? <Bell size={16} aria-hidden /> : <BellOff size={16} aria-hidden />}
          </button>
          <button type="button" onClick={() => setRestEnd(null)} aria-label="Tutup timer" className="grid size-9 place-items-center rounded-lg text-ink-2">
            <X size={16} aria-hidden />
          </button>
        </div>
      )}

      <BottomSheet open={info !== null} title={info?.name ?? ''} onClose={closeInfo}>
        {info && <ExerciseDetail ex={info} />}
      </BottomSheet>
      <FinishSheet open={finishing} onClose={closeFinish} sets={total} onSave={(rpe, notes, x) => void saveFinished(s, rpe, notes, x)} />
      <BottomSheet open={discarding} title="Buang sesi ini?" onClose={closeDiscard}>
        <p className="text-sm text-ink-2">Sesi yang sedang berjalan dihapus tanpa disimpan ke riwayat.</p>
        <button type="button" onClick={() => void deleteStrength(getDb(), s.id)} className="mt-4 w-full rounded-lg bg-bad py-2.5 text-sm font-semibold text-white">
          Buang sesi
        </button>
      </BottomSheet>
    </div>
  )
}

function EntryCard({
  ex,
  entry,
  history,
  onInfo,
  onSet,
  onAdd,
}: {
  ex: Exercise
  entry: StrengthEntry
  history: StrengthSession[]
  onInfo: () => void
  onSet: (j: number, p: Partial<StrengthSet>) => void
  onAdd: () => void
}) {
  const last = lastPerformance(history, ex.id)
  const hint = progressionHint(history, ex, entry.target)
  const unit = ex.measure === 'seconds' ? 'detik' : 'rep'
  const r = entry.target.range
  const valueKey = ex.measure === 'seconds' ? 'seconds' : 'reps'
  return (
    <Card>
      <div data-entry-card className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">{ex.name}</p>
          <p className="text-xs text-ink-2">
            Target {entry.target.sets} × {r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`} {unit}
            {ex.unilateral ? ' per sisi' : ''} · istirahat {entry.target.restSec} dtk
          </p>
          {last && (
            <p className="text-xs text-ink-3">
              Terakhir {formatDate(last.date)}: {summarizeSets(ex, last.sets)}
            </p>
          )}
        </div>
        <button type="button" onClick={onInfo} aria-label={`Cara melakukan ${ex.name}`} className="grid size-9 place-items-center rounded-lg text-ink-2">
          <Info size={17} aria-hidden />
        </button>
      </div>
      {hint && <p className="mt-2 rounded-lg bg-volt/10 p-2 text-xs text-ink-2" data-hint>{hint}</p>}
      <table className="mt-3 w-full text-sm">
        <thead className="text-xs text-ink-3">
          <tr>
            <th className="w-14 text-left font-normal">Set</th>
            {ex.loadable && <th className="text-left font-normal">kg</th>}
            <th className="text-left font-normal">{unit}</th>
            <th className="w-12" />
          </tr>
        </thead>
        <tbody>
          {entry.sets.map((x, j) => {
            const n = ex.unilateral ? Math.floor(j / 2) + 1 : j + 1
            const label = `Set ${n}${x.side ? (x.side === 'L' ? ' kiri' : ' kanan') : ''} ${ex.name}`
            return (
              <tr key={j} data-set-row className={cn(x.done && 'text-ink-3')}>
                <td className="py-1 text-xs tabular-nums text-ink-2">
                  {n}
                  {x.side && <span className="ml-1 text-ink-3">{x.side === 'L' ? 'Ki' : 'Ka'}</span>}
                </td>
                {ex.loadable && (
                  <td className="py-1 pr-2">
                    <NumInput label={`Beban ${label}`} value={x.weightKg} max={300} onChange={(v) => onSet(j, { weightKg: v })} placeholder="—" />
                  </td>
                )}
                <td className="py-1 pr-2">
                  <NumInput label={`${unit} ${label}`} value={x[valueKey]} max={ex.measure === 'seconds' ? 3600 : 500} onChange={(v) => onSet(j, { [valueKey]: v })} />
                </td>
                <td className="py-1 text-right">
                  <button
                    type="button"
                    aria-label={`${x.done ? 'Batal selesai' : 'Selesai'} ${label}`}
                    aria-pressed={x.done}
                    onClick={() => onSet(j, { done: !x.done })}
                    className={cn('grid size-10 place-items-center rounded-xl border', x.done ? 'border-ok bg-ok/15 text-ok' : 'border-line-strong text-ink-3')}
                  >
                    <Check size={18} aria-hidden />
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <button type="button" onClick={onAdd} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-volt">
        <Plus size={13} aria-hidden /> Tambah set
      </button>
    </Card>
  )
}

/** Input angka yang menyimpan saat blur/enter (teks sementara di state lokal). */
function NumInput({ label, value, max, onChange, placeholder }: { label: string; value: number | null; max: number; onChange: (v: number | null) => void; placeholder?: string }) {
  const [text, setText] = useState<string | null>(null)
  const shown = text ?? (value === null ? '' : String(value).replace('.', ','))
  const commit = () => {
    if (text === null) return
    const v = parse(text, max)
    if (v !== value) onChange(v)
    setText(null)
  }
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      value={shown}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className="h-10 w-full min-w-0 rounded-lg border border-line bg-surface-2 px-2 text-center tabular-nums text-ink"
    />
  )
}

function FinishSheet({ open, onClose, sets, onSave }: { open: boolean; onClose: () => void; sets: number; onSave: (rpe: number | null, notes: string, x: SessionExtras) => void }) {
  const [rpe, setRpe] = useState<number | null>(null)
  const [notes, setNotes] = useState('')
  // 0.11.54: angka dari jam; lama waktu dihitung aplikasi dari mulai sampai selesai
  const [f, setF] = useState<LogForm>(EMPTY_LOG)
  const [error, setError] = useState<string | null>(null)
  const submit = () => {
    const v = parseLog(f)
    if ('error' in v) return setError(v.error)
    onSave(rpe, notes, { calories: v.value.calories, trainingLoad: v.value.trainingLoad, avgHr: v.value.avgHr })
  }
  return (
    <BottomSheet open={open} title="Selesaikan sesi" onClose={onClose}>
      {sets === 0 ? (
        <p className="text-sm text-warn">Belum ada set yang dicentang selesai. Centang set yang sudah dilakukan, atau pilih "Buang".</p>
      ) : (
        <>
          <p className="text-sm text-ink-2">{sets} set akan disimpan. Set yang tidak dicentang tidak ikut.</p>
          <fieldset className="mt-4">
            <legend className="text-sm font-medium text-ink">Seberapa berat sesi ini? (RPE)</legend>
            <p className="text-xs text-ink-3">1 = sangat ringan · 5 = sedang · 7 = berat tapi terkendali · 10 = maksimal. Dipakai untuk saran naik level.</p>
            <div className="mt-2 grid grid-cols-5 gap-1.5">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={rpe === v}
                  onClick={() => setRpe(rpe === v ? null : v)}
                  className={cn('h-10 rounded-lg border text-sm tabular-nums', rpe === v ? 'border-volt bg-volt text-volt-ink' : 'border-line text-ink-2')}
                >
                  {v}
                </button>
              ))}
            </div>
          </fieldset>
          <p className="mb-1.5 mt-4 text-sm font-medium text-ink">Dari jam (opsional)</p>
          <LogFields f={f} set={setF} prefix="strength" only={['calories', 'load', 'avgHr']} />
          <label className="mt-4 block text-sm font-medium text-ink">
            Catatan (opsional)
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000} className="mt-1 w-full rounded-lg border border-line bg-surface-2 p-2 text-sm font-normal text-ink" />
          </label>
          {error && (
            <p role="alert" className="mt-2 text-xs text-bad">
              {error}
            </p>
          )}
          <button type="button" onClick={submit} className="mt-4 w-full rounded-lg bg-volt py-2.5 text-sm font-semibold text-volt-ink">
            Simpan sesi
          </button>
        </>
      )}
    </BottomSheet>
  )
}
