import { CalendarClock, SkipForward } from 'lucide-react'
import { useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { buildSkip, canSubmitSkip, DAY_LONG, dayOfWeek, SKIP_NOTE_MAX, SKIP_REASONS, skipWorkout } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import type { PlanWorkout, SkipReason } from '../../modules/storage/types'

const chip = (on: boolean) => `rounded-lg border px-2 py-2 text-xs ${on ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`
const nowMs = () => Date.now()

/** Lewati sesi: alasan wajib dipilih dulu ("Lainnya" wajib diisi keterangan), baru bisa disimpan. */
export function SkipSheet({ w, onMove, onClose }: { w: PlanWorkout; onMove?: () => void; onClose: () => void }) {
  const [reason, setReason] = useState<SkipReason | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const ok = canSubmitSkip(reason, note)
  const save = async () => {
    if (!ok || !reason) return
    setSaving(true)
    await skipWorkout(getDb(), w.id, buildSkip(reason, note, nowMs()))
    onClose()
  }
  return (
    <BottomSheet open title={`Lewati sesi · ${DAY_LONG[dayOfWeek(w.date)]}`} onClose={onClose}>
      <div className="space-y-3" data-skip-sheet>
        <p className="text-sm text-ink">{w.title}</p>
        {onMove && (
          <button type="button" onClick={onMove} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-volt/60 py-2.5 text-sm font-medium text-volt" data-skip-move>
            <CalendarClock size={14} aria-hidden /> Pindah ke hari lain saja
          </button>
        )}
        <div>
          <p className="text-xs text-ink-2">Alasan (wajib)</p>
          <div className="mt-1 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Alasan melewati sesi">
            {SKIP_REASONS.map((r) => (
              <button key={r.id} type="button" role="radio" aria-checked={reason === r.id} onClick={() => setReason(r.id)} className={chip(reason === r.id)} data-skip-reason={r.id}>
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-xs text-ink-2">
          {reason === 'other' ? 'Keterangan (wajib)' : 'Keterangan (opsional)'}
          <input
            className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink"
            value={note}
            maxLength={SKIP_NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            placeholder={reason === 'other' ? 'mis. hujan deras, antar anak' : 'mis. demam sejak semalam'}
            data-skip-note
          />
        </label>
        {(reason === 'sick' || reason === 'injury') && (
          <p className="rounded-lg bg-surface-2 p-2 text-xs text-ink-2" data-skip-health>
            Alasan kesehatan tidak mengurangi skor disiplin. Istirahat dulu; bila beberapa hari, pakai mode minggu "Sakit" di jadwal.
          </p>
        )}
        <button type="button" disabled={!ok || saving} onClick={() => void save()} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-volt py-2.5 text-sm font-semibold text-volt-ink disabled:opacity-50" data-skip-submit>
          <SkipForward size={14} aria-hidden /> Lewati sesi ini
        </button>
        {!ok && <p className="text-center text-[11px] text-ink-3">{reason === 'other' ? 'Isi keterangan dulu.' : 'Pilih alasan dulu.'}</p>}
      </div>
    </BottomSheet>
  )
}
