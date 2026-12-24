import { Check, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { formatDate } from '../../lib/format'
import { useToday } from '../../lib/today'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { cn } from '../../lib/cn'
import { CENTER_AREAS, emptyCheckin, listCheckins, PAIN_AREAS, PAIN_LABEL, painKey, SIDE_LABEL, saveCheckin, toCheckinForm, validateCheckin, type CheckinForm } from '../../modules/checkin'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Checkin, PainArea, Side } from '../../modules/storage/types'

const SCALES = {
  sleepQuality: { label: 'Kualitas tidur', lo: 'buruk', hi: 'nyenyak' },
  fatigue: { label: 'Rasa lelah', lo: 'segar', hi: 'sangat lelah' },
  soreness: { label: 'Pegal otot', lo: 'tidak pegal', hi: 'sangat pegal' },
} as const
type ScaleKey = keyof typeof SCALES

function Scale({ k, value, onChange }: { k: ScaleKey; value: number | null; onChange: (v: number | null) => void }) {
  const s = SCALES[k]
  return (
    <fieldset data-scale={k}>
      <legend className="text-sm font-medium text-ink">{s.label}</legend>
      <div className="mt-1.5 grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            data-value={n}
            onClick={() => onChange(value === n ? null : n)}
            className={cn('h-10 rounded-lg border text-sm font-medium', value === n ? 'border-volt bg-volt text-volt-ink' : 'border-line text-ink-2')}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-ink-3">
        <span>1 = {s.lo}</span>
        <span>5 = {s.hi}</span>
      </div>
    </fieldset>
  )
}

const ZEPP_ROWS: { k: 'sleepHours' | 'hrv' | 'rhr' | 'zeppFatigue' | 'zeppFitness'; label: string; hint: string; unit: string; ph: string }[] = [
  { k: 'sleepHours', label: 'Sleep duration', hint: 'jam:menit, mis. 06:18', unit: 'j:m', ph: '6:18' },
  { k: 'hrv', label: 'Heart rate variability', hint: 'HRV', unit: 'ms', ph: '45' },
  { k: 'rhr', label: 'Resting heart rate', hint: 'RHR', unit: 'bpm', ph: '58' },
  { k: 'zeppFatigue', label: 'Fatigue level', hint: 'angka dari Zepp', unit: '', ph: '43' },
  { k: 'zeppFitness', label: 'Fitness level', hint: 'angka dari Zepp', unit: '', ph: '47' },
]

/** Form check-in pagi (satu per hari): angka Zepp + rasa badan + nyeri. */
/** v0.10.55: check-in boleh untuk hari ini s.d. 6 hari lalu (lupa isi). */
export const CHECKIN_DAYS_BACK = 6
const DAY = 86_400_000
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const WD = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const dayLabel = (d: string, today: string) => (d === today ? 'Hari ini' : d === shift(today, -1) ? 'Kemarin' : `${WD[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${Number(d.slice(8))}`)

export function CheckinSheet({ open, date, existing, onClose }: { open: boolean; date: string; existing: Checkin | null; onClose: () => void }) {
  const today = useToday()
  const [picked, setPicked] = useState<string | null>(null)
  const day = picked ?? date
  const from = [shift(today, -CHECKIN_DAYS_BACK), date].sort()[0]!
  const q = useLiveQuery(() => listCheckins(getDb(), from), [from])
  const byDate = new Map((q.status === 'ready' ? q.data : []).map((c) => [c.date, c]))
  const ex = q.status === 'ready' ? (byDate.get(day) ?? null) : day === date ? existing : undefined
  const days = [...new Set([...Array.from({ length: CHECKIN_DAYS_BACK + 1 }, (_, i) => shift(today, -i)), date])].filter((d) => d <= today).sort().reverse()
  const close = () => {
    setPicked(null)
    onClose()
  }
  const title = day === today ? (ex ? 'Ubah check-in hari ini' : 'Check-in pagi') : `${ex ? 'Ubah check-in' : 'Check-in'} ${formatDate(day)}`
  return (
    <BottomSheet open={open} title={title} onClose={close}>
      {open && (
        <>
          <div role="radiogroup" aria-label="Tanggal check-in" className="no-scrollbar -mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1" data-checkin-days>
            {days.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={d === day}
                aria-label={`${dayLabel(d, today)}${byDate.has(d) ? ', sudah diisi' : ''}`}
                onClick={() => setPicked(d)}
                className={cn('flex h-9 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-medium', d === day ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2')}
                data-checkin-day={d}
                data-filled={byDate.has(d) ? '' : undefined}
              >
                {dayLabel(d, today)}
                {byDate.has(d) && <Check size={12} className="text-ok" aria-hidden />}
              </button>
            ))}
          </div>
          {day !== today && (
            <p className="mb-3 rounded-lg bg-surface-2 px-2.5 py-2 text-[11px] text-ink-2" data-checkin-past>
              Mengisi untuk {formatDate(day)}. Angka Zepp ambil dari hari itu (geser tanggal di Zepp), rasa badan sesuai pagi itu.
            </p>
          )}
          {/* key: form diisi ulang setiap ganti tanggal / dibuka */}
          {ex !== undefined && <CheckinFormView key={`${day}:${ex?.updatedAt ?? 'new'}`} date={day} existing={ex} onDone={close} />}
        </>
      )}
    </BottomSheet>
  )
}

function CheckinFormView({ date, existing, onDone }: { date: string; existing: Checkin | null; onDone: () => void }) {
  const [f, setF] = useState<CheckinForm>(() => (existing ? toCheckinForm(existing) : emptyCheckin()))
  const [picking, setPicking] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof CheckinForm>(k: K, v: CheckinForm[K]) => setF((x) => ({ ...x, [k]: v }))

  const addPain = (area: PainArea) => {
    const side: Side | null = CENTER_AREAS.includes(area) ? null : 'L'
    const taken = new Set(f.pain.map(painKey))
    const pick = taken.has(painKey({ area, side })) && side ? 'R' : side
    if (taken.has(painKey({ area, side: pick }))) return setPicking(false)
    set('pain', [...f.pain, { area, side: pick, score: 3 }])
    setPicking(false)
  }

  const submit = async () => {
    const r = validateCheckin(f)
    if ('errors' in r) return setErrors(r.errors as Record<string, string>)
    setBusy(true)
    try {
      await saveCheckin(getDb(), date, r.value)
      onDone()
    } catch (e) {
      setErrors({ empty: e instanceof Error ? e.message : 'Gagal menyimpan.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="space-y-4 pb-2"
      data-checkin-form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <p className="text-xs text-ink-3">Isi yang perlu saja. Semua tersimpan di HP ini.</p>
      <fieldset data-checkin-zepp>
        <legend className="text-[11px] font-semibold uppercase tracking-[0.12em] text-volt">Angka pagi dari Zepp</legend>
        <p className="mt-0.5 text-[11px] text-ink-3">Salin dari Zepp › Overview › Core metrics — urutannya sama. Kosongkan yang tidak ada.</p>
        <div className="mt-1 divide-y divide-line">
          {ZEPP_ROWS.map((r) => (
            <label key={r.k} className="flex items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-ink">{r.label}</span>
                <span className="block text-[11px] text-ink-3">{r.hint}</span>
              </span>
              <input
                inputMode={r.k === 'sleepHours' ? 'text' : 'numeric'}
                value={f[r.k]}
                onChange={(e) => set(r.k, e.target.value)}
                placeholder={r.ph}
                className="h-9 w-20 rounded-lg border border-line bg-surface-2 px-2.5 text-right text-sm tabular-nums text-ink"
                data-checkin-field={r.k}
                {...(r.k === 'sleepHours' ? { 'data-checkin-sleep': '' } : {})}
                aria-invalid={!!errors[r.k]}
              />
              <span className="w-8 text-[11px] text-ink-3">{r.unit}</span>
            </label>
          ))}
        </div>
        {ZEPP_ROWS.map((r) => errors[r.k] && <p key={r.k} className="text-xs text-bad">{r.label}: {errors[r.k]}</p>)}
      </fieldset>
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-volt">Rasa badan</p>
      <Scale k="sleepQuality" value={f.sleepQuality} onChange={(v) => set('sleepQuality', v)} />
      <Scale k="fatigue" value={f.fatigue} onChange={(v) => set('fatigue', v)} />
      <Scale k="soreness" value={f.soreness} onChange={(v) => set('soreness', v)} />

      <fieldset data-checkin-pain>
        <legend className="text-sm font-medium text-ink">Nyeri (bukan sekadar pegal)</legend>
        {f.pain.length > 0 && (
          <ul className="mt-2 space-y-2">
            {f.pain.map((p, i) => (
              <li key={painKey(p)} className="rounded-xl border border-line p-2.5" data-pain-entry={painKey(p)}>
                <div className="flex items-center gap-2">
                  <span className="flex-1 text-sm text-ink">{PAIN_LABEL[p.area]}</span>
                  {p.side && (
                    <div className="flex overflow-hidden rounded-lg border border-line text-xs">
                      {(['L', 'R'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={p.side === s}
                          onClick={() => set('pain', f.pain.map((x, j) => (j === i ? { ...x, side: s } : x)))}
                          className={cn('px-2.5 py-1', p.side === s ? 'bg-volt text-volt-ink' : 'text-ink-2')}
                        >
                          {SIDE_LABEL[s]}
                        </button>
                      ))}
                    </div>
                  )}
                  <button type="button" aria-label={`Hapus ${PAIN_LABEL[p.area]}`} onClick={() => set('pain', f.pain.filter((_, j) => j !== i))} className="grid size-8 place-items-center text-ink-3">
                    <X size={16} aria-hidden />
                  </button>
                </div>
                <label className="mt-2 flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={10}
                    value={p.score}
                    onChange={(e) => set('pain', f.pain.map((x, j) => (j === i ? { ...x, score: Number(e.target.value) } : x)))}
                    className="flex-1 accent-[var(--color-volt)]"
                    aria-label={`Skala nyeri ${PAIN_LABEL[p.area]}`}
                    data-pain-score
                  />
                  <span className={cn('w-12 text-right text-sm tabular-nums', p.score >= 5 ? 'text-bad' : 'text-ink')}>{p.score}/10</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {picking ? (
          <div className="mt-2 flex flex-wrap gap-1.5" data-pain-areas>
            {PAIN_AREAS.map((a) => (
              <button key={a} type="button" onClick={() => addPain(a)} data-area={a} className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-2">
                {PAIN_LABEL[a]}
              </button>
            ))}
          </div>
        ) : (
          <button type="button" onClick={() => setPicking(true)} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-volt" data-add-pain>
            <Plus size={14} aria-hidden /> Tambah area nyeri
          </button>
        )}
        {errors.pain && <p className="mt-1 text-xs text-bad">{errors.pain}</p>}
      </fieldset>

      <label className="block">
        <span className="text-sm font-medium text-ink">Catatan</span>
        <textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} rows={2} maxLength={1000} className="mt-1.5 w-full rounded-lg border border-line bg-surface-2 p-2.5 text-sm text-ink" />
      </label>

      <p className="text-[11px] text-ink-3">Aplikasi tidak mendiagnosis cedera. Nyeri yang tajam, bengkak, atau tidak membaik sebaiknya diperiksakan ke dokter/fisioterapis.</p>
      {errors.empty && <p className="text-sm text-bad">{errors.empty}</p>}
      <button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-volt text-sm font-semibold text-volt-ink disabled:opacity-60">
        Simpan check-in
      </button>
    </form>
  )
}
