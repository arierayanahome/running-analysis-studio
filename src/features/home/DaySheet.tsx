import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { formatDate } from '../../lib/format'
import { addManualCross, deleteCross, validateManualCross } from '../../modules/cross'
import { formatPace } from '../../modules/journal'
import { getDb } from '../../modules/storage'
import type { Activity, CrossSession, PlanWorkout, StrengthSession } from '../../modules/storage/types'
import { DOT_COLOR, MARK_LABEL } from './HomeTop'
import type { DayIntensity, IntensityReason } from '../../modules/calendar'
import { RUN_TYPE_LABEL } from '../../modules/streams/classify'

const CONF_LABEL = { high: 'keyakinan tinggi', medium: 'keyakinan sedang' } as const
function reasonText(r: IntensityReason, many: boolean, names: ReadonlyMap<string, string>): string {
  const who = many && 'activityId' in r ? `${names.get(r.activityId) ?? 'Lari'}: ` : ''
  switch (r.kind) {
    case 'type':
      return `${who}${RUN_TYPE_LABEL[r.type]} (${r.source === 'confirmed' ? 'dikonfirmasi' : 'saran dari GPX'})`
    case 'hr':
      return `${who}${r.min} menit di Z4–Z5 (rekaman HR)`
    case 'avgHr':
      return `${who}HR rata-rata ${r.avgHr} bpm = Z${r.zone}`
    case 'load':
      return `Beban ${r.load} = ${r.ratio.toLocaleString('id-ID')}× rata-rata hari lari 28 hari sebelumnya (${r.avg})`
  }
}

const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const mins = (s: number | null) => (s === null ? null : `${Math.round(s / 60)} mnt`)

export interface DayData {
  activities: readonly Activity[]
  cross: readonly CrossSession[]
  strength: readonly StrengthSession[]
  workouts: readonly PlanWorkout[]
  intensity?: ReadonlyMap<string, DayIntensity>
}

/** Detail satu hari di kalender titik + catat badminton manual. */
export function DaySheet({ date, data, today, onClose }: { date: string | null; data: DayData; today: string; onClose: () => void }) {
  return (
    <BottomSheet open={date !== null} title={date ? formatDate(date) : ''} onClose={onClose}>
      {date && <DayBody key={date} date={date} data={data} today={today} />}
    </BottomSheet>
  )
}

function Dot({ c }: { c: string }) {
  return <i className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: c }} aria-hidden />
}

function DayBody({ date, data, today }: { date: string; data: DayData; today: string }) {
  const runs = data.activities.filter((a) => a.date === date)
  const cross = data.cross.filter((c) => c.date === date)
  const str = data.strength.filter((s) => s.date === date && s.finishedAt !== null)
  const plan = date >= today ? data.workouts.filter((w) => w.date === date && w.status !== 'skipped') : []
  const empty = !runs.length && !cross.length && !str.length && !plan.length
  const mark = runs.length ? (data.intensity?.get(date) ?? null) : null
  const names = new Map(runs.map((a) => [a.id, a.name]))
  return (
    <div className="space-y-3 pb-2" data-day-sheet={date}>
      {empty && <p className="text-sm text-ink-2">Tidak ada aktivitas tercatat.</p>}
      {mark && (
        <div className="rounded-xl border border-low/40 bg-low/10 px-3 py-2" data-day-intensity={mark.mark} data-confidence={mark.confidence}>
          <p className="text-sm font-medium text-low">
            {MARK_LABEL[mark.mark]} <span className="font-normal text-ink-2">· {CONF_LABEL[mark.confidence]}</span>
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-ink-2">
            {mark.reasons.map((r, i) => (
              <li key={i} data-reason={r.kind}>
                {reasonText(r, runs.length > 1, names)}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-ink-3">Penanda saja — bukan skor atau penilaian.</p>
        </div>
      )}
      <ul className="space-y-2">
        {runs.map((a) => (
          <li key={a.id}>
            <a href={hrefFor('runs', a.id)} className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2" data-day-item="run">
              <Dot c={DOT_COLOR.run} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{a.name}</span>
                <span className="block text-xs text-ink-2">
                  {a.distanceKm !== null ? `${n1(a.distanceKm)} km` : '—'}
                  {a.distanceKm && a.movingSec ? ` · ${formatPace(a.movingSec / a.distanceKm)} /km` : ''}
                </span>
              </span>
            </a>
          </li>
        ))}
        {cross.map((c) => (
          <li key={c.id} className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2" data-day-item="badminton">
            <Dot c={DOT_COLOR.badminton} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{c.name}</span>
              <span className="block text-xs text-ink-2">
                {mins(c.durationSec) ?? 'durasi —'} · {c.source === 'strava' ? 'dari Strava' : 'dicatat manual'} · tidak dihitung ke km lari
              </span>
            </span>
            {c.source === 'manual' && (
              <button type="button" aria-label="Hapus catatan badminton" onClick={() => void deleteCross(getDb(), c.id)} className="grid size-8 place-items-center text-ink-3" data-cross-delete>
                <Trash2 size={15} aria-hidden />
              </button>
            )}
          </li>
        ))}
        {str.map((s) => (
          <li key={s.id}>
            <a href={hrefFor('training', 'strength')} className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2" data-day-item="strength">
              <Dot c={DOT_COLOR.strength} />
              <span className="min-w-0 flex-1 text-sm font-medium text-ink">Strength · {s.name}</span>
            </a>
          </li>
        ))}
        {plan.map((w) => (
          <li key={w.id} className="flex items-start gap-2 rounded-xl border border-line px-3 py-2" data-day-item="plan">
            <i className="mt-1.5 size-2 shrink-0 rounded-full border border-ink-3" aria-hidden />
            <span className="min-w-0 flex-1 text-sm text-ink-2">
              Rencana: {w.title}
              {w.distanceKm !== null ? ` · ${n1(w.distanceKm)} km` : ''}
            </span>
          </li>
        ))}
      </ul>
      {date <= today && <BadmintonForm date={date} />}
    </div>
  )
}

/** Catat badminton manual (tanggal tertentu, durasi opsional). */
export function BadmintonForm({ date, onDone }: { date: string; onDone?: () => void }) {
  const [minutes, setMinutes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const submit = async () => {
    const v = validateManualCross(date, minutes)
    if ('error' in v) return setError(v.error)
    await addManualCross(getDb(), 'badminton', v.value.date, v.value.durationSec)
    setMinutes('')
    setError(null)
    setSaved(true)
    onDone?.()
  }
  return (
    <form
      className="rounded-xl border border-line p-2.5"
      data-badminton-form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <p className="text-xs font-medium text-ink">Catat badminton</p>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          inputMode="numeric"
          value={minutes}
          onChange={(e) => {
            setMinutes(e.target.value)
            setSaved(false)
          }}
          placeholder="durasi (opsional)"
          aria-label="Durasi badminton (menit)"
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
          data-badminton-minutes
        />
        <span className="text-xs text-ink-3">mnt</span>
        <button type="submit" className="h-9 shrink-0 rounded-lg bg-volt px-3 text-xs font-semibold text-volt-ink" data-badminton-save>
          Simpan
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-bad">{error}</p>}
      {saved && <p className="mt-1 text-xs text-ok" data-badminton-saved>Tersimpan — titik biru muncul di kalender.</p>}
      <p className="mt-1 text-[10.5px] text-ink-3">Hanya untuk kalender; tidak dihitung ke km atau beban lari.</p>
    </form>
  )
}
