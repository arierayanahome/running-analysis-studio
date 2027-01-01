/** 12A: ubah satu sesi — jenis, jarak/durasi, hari (pindah / tukar), dengan peringatan & tawaran coach. */
import { ArrowRightLeft, RotateCcw, Trash2, TriangleAlert, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import {
  addDays,
  buildEdit,
  DAY_SHORT,
  DAY_LONG,
  deleteAddedWorkout,
  easyKmOf,
  dayOfWeek,
  EDIT_KINDS,
  EDIT_LABEL,
  editKindOf,
  formatPaceRange,
  isHard,
  moveDays,
  moveSession,
  moveTo,
  restoreOriginal,
  saveWorkouts,
  suggestMoveDay,
  weekWarnings,
  type EditCtx,
  type EditKind,
} from '../../modules/plan'
import { getDb } from '../../modules/storage'
import type { PlanWorkout } from '../../modules/storage/types'

const input = 'w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink'
const chip = (on: boolean) => `rounded-lg border px-2 py-1.5 text-xs ${on ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`
const num = (s: string) => {
  const v = Number(s.replace(',', '.'))
  return s.trim() && Number.isFinite(v) && v > 0 ? v : null
}
const RUNS: EditKind[] = ['easy', 'long', 'tempo', 'interval', 'strides']

interface Props {
  w: PlanWorkout
  week: readonly PlanWorkout[]
  ctx: EditCtx
  today: string
  now: () => number
  /** hanya pilih hari; sesi yang dilewati jadi rencana lagi */
  moveOnly?: boolean
  /** 0.11.36: `w` = calon sesi di hari kosong (`blankSession`, belum tersimpan); harinya sudah dipilih */
  adding?: boolean
  onClose: () => void
}

/** Sheet ubah sesi. Dipasang ulang (key) tiap sesi dibuka, jadi state awal = isi sesi. */
export function WorkoutEditSheet({ w, week, ctx, today, now, moveOnly = false, adding = false, onClose }: Props) {
  const [kind, setKind] = useState<EditKind>(adding ? 'easy' : editKindOf(w))
  const [kmText, setKmText] = useState(() => {
    const km = adding ? easyKmOf(week) : w.distanceKm
    return km ? String(km).replace('.', ',') : ''
  })
  const [minText, setMinText] = useState(w.durationMin ? String(w.durationMin) : '')
  const [date, setDate] = useState(() => (moveOnly ? suggestMoveDay(w, week, today, addDays(w.date, 1)) : null) ?? w.date)
  const [saving, setSaving] = useState(false)
  const monday = w.week
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const open = moveDays(w, week, today)
  const isRun = RUNS.includes(kind)

  // hasil edit (belum disimpan) + sesi lain yang ikut berubah (tukar hari)
  const draft = useMemo(() => {
    const km = isRun ? num(kmText) : null
    const min = isRun && km === null ? num(minText) : null
    const sameKind = kind === editKindOf(w)
    const sameAmount = (w.distanceKm ?? null) === km && (km !== null || (w.durationMin ?? null) === min)
    let me: PlanWorkout = moveOnly || (sameKind && sameAmount) ? w : buildEdit(w, kind, km, min, ctx, 0)
    let changed: PlanWorkout[] = []
    if (date !== w.date) [me, ...changed] = moveSession(me, date, week, 0)
    const unchanged = me === w
    const nextWeek = week.map((x) => (x.id === me.id ? me : (changed.find((c) => c.id === x.id) ?? x)))
    return { me, changed, unchanged, warnings: weekWarnings(nextWeek), swapWith: changed[0] ? week.find((x) => x.id === changed[0]!.id) : null }
  }, [kind, kmText, minText, date, w, week, ctx, isRun, moveOnly])

  // sesi berat diturunkan/dihapus → tawarkan pindah ke hari lain yang cocok (tidak dipaksa)
  const offer = useMemo(() => {
    if (!isHard(w) || date !== w.date || w.date < today) return null
    if (kind !== 'easy' && kind !== 'rest' && kind !== 'strides') return null
    const day = suggestMoveDay(w, week, today, addDays(w.date, 1))
    return day
  }, [w, week, kind, date, today])

  const save = async (ws: PlanWorkout[]) => {
    setSaving(true)
    const t = now()
    await saveWorkouts(
      getDb(),
      ws.map((x) => (x.edit ? { ...x, edit: { ...x.edit, at: t } } : x)),
    )
    setSaving(false)
    onClose()
  }
  const remove = async () => {
    setSaving(true)
    await deleteAddedWorkout(getDb(), w.id)
    setSaving(false)
    onClose()
  }
  const applyMove = (day: string) => void save([moveTo(w, day, 0)])

  return (
    <BottomSheet open title={`${adding ? 'Tambah sesi' : moveOnly ? 'Pindah hari' : 'Ubah sesi'} · ${DAY_LONG[dayOfWeek(w.date)]}`} onClose={onClose}>
      <div className="space-y-3" data-edit-sheet={adding ? 'add' : 'edit'}>
        {moveOnly && <p className="text-sm text-ink">{w.title}{w.distanceKm !== null ? ` · ${w.distanceKm.toLocaleString('id-ID')} km` : ''}</p>}
        {!moveOnly && <div>
          <p className="text-xs text-ink-2">Jenis</p>
          <div className="mt-1 grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Jenis sesi">
            {EDIT_KINDS.filter((k) => !adding || k !== 'rest').map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={chip(kind === k)} data-edit-kind={k}>
                {EDIT_LABEL[k]}
              </button>
            ))}
          </div>
        </div>}
        {isRun && !moveOnly && (
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-ink-2">
              Jarak (km)
              <input inputMode="decimal" className={input} value={kmText} onChange={(e) => setKmText(e.target.value)} aria-label="Jarak sesi" />
            </label>
            <label className="text-xs text-ink-2">
              atau durasi (menit)
              <input inputMode="numeric" className={input} value={minText} disabled={num(kmText) !== null} onChange={(e) => setMinText(e.target.value)} aria-label="Durasi sesi" />
            </label>
          </div>
        )}
        {isRun && !moveOnly && (
          <p className="text-xs text-ink-2" data-edit-pace>
            Target otomatis: {draft.me.hrBpm ? `HR ${draft.me.hrBpm[0]}–${draft.me.hrBpm[1]} bpm · ` : ''}
            {draft.me.paceSec ? `${formatPaceRange(draft.me.paceSec)} (perkiraan)` : 'panduan effort'} · {draft.me.effort.replace(/^HR [^·]+· /, '')}
          </p>
        )}
        {!adding && <div>
          <p className="text-xs text-ink-2">Hari (minggu ini)</p>
          <div className="mt-1 grid grid-cols-7 gap-1" role="radiogroup" aria-label="Hari sesi">
            {days.map((d, i) => {
              const busy = week.some((x) => x.id !== w.id && x.date === d && x.kind !== 'strength' && !x.edit?.rest)
              return (
                <button key={d} type="button" role="radio" aria-checked={date === d} disabled={d !== w.date && !open.includes(d)} onClick={() => setDate(d)} className={chip(date === d) + ' px-0 disabled:opacity-30'} data-edit-day={i}>
                  {DAY_SHORT[i]}
                  {busy && <span className="block text-[9px] leading-none text-ink-3">ada</span>}
                </button>
              )
            })}
          </div>
          {draft.swapWith && (
            <p className="mt-1 flex items-center gap-1 text-xs text-ink-2" data-edit-swap>
              <ArrowRightLeft size={12} aria-hidden /> Tukar dengan {draft.swapWith.title} ({DAY_LONG[dayOfWeek(draft.swapWith.date)]}) — sesi itu pindah ke {DAY_LONG[dayOfWeek(w.date)]}.
            </p>
          )}
        </div>}
        {offer && (
          <div className="rounded-lg bg-surface-2 p-2 text-xs text-ink" data-edit-offer>
            <p className="flex gap-1.5">
              <Wand2 size={13} className="mt-0.5 shrink-0 text-volt" aria-hidden />
              Coach: {w.title} tidak harus hilang — {DAY_LONG[dayOfWeek(offer)]} kosong & tidak menempel sesi berat lain.
            </p>
            <button type="button" disabled={saving} onClick={() => applyMove(offer)} className="mt-1.5 rounded-md border border-volt/60 px-2 py-1 text-[11px] font-medium text-volt" data-edit-offer-move>
              Pindah {w.title} ke {DAY_LONG[dayOfWeek(offer)]}
            </button>
          </div>
        )}
        {draft.warnings.length > 0 && (
          <ul className="space-y-1 rounded-lg bg-warn/10 p-2 text-xs text-ink" role="alert" data-edit-warnings>
            {draft.warnings.map((x) => (
              <li key={x.id} className="flex gap-1.5" data-edit-warning={x.id}>
                <TriangleAlert size={13} className="mt-0.5 shrink-0 text-warn" aria-hidden /> {x.text}
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          {w.added && !adding && (
            <button type="button" disabled={saving} onClick={() => void remove()} className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-line py-2.5 text-xs text-bad" data-edit-delete>
              <Trash2 size={13} aria-hidden /> Hapus sesi
            </button>
          )}
          {w.edit && !w.added && (
            <button type="button" disabled={saving} onClick={() => void save([restoreOriginal(w)])} className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-line py-2.5 text-xs text-ink-2" data-edit-restore>
              <RotateCcw size={13} aria-hidden /> Kembalikan ke rencana awal
            </button>
          )}
          <button type="button" disabled={saving || draft.unchanged || (!moveOnly && isRun && num(kmText) === null && num(minText) === null)} onClick={() => void save([draft.me, ...draft.changed])} className="flex-[2] rounded-lg bg-volt py-2.5 text-sm font-semibold text-volt-ink disabled:opacity-50" data-edit-save>
            {adding ? 'Tambah ke jadwal' : !moveOnly ? 'Simpan perubahan' : date === w.date ? 'Pilih hari dulu' : `Pindah ke ${DAY_LONG[dayOfWeek(date)]}`}
          </button>
        </div>
      </div>
    </BottomSheet>
  )
}
