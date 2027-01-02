import { Check, Plus, X } from 'lucide-react'
import { useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { formatDate } from '../../lib/format'
import { useToday } from '../../lib/today'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { cn } from '../../lib/cn'
import { CENTER_AREAS, digits, emptyCheckin, entryDone, joinSleep, splitSleep, type EntryField, listCheckins, PAIN_AREAS, PAIN_LABEL, painKey, SIDE_LABEL, saveCheckin, toCheckinForm, validateCheckin, type CheckinForm } from '../../modules/checkin'
import { BODY_KEY, validBody } from '../../modules/profile'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import type { Checkin, PainArea, Side } from '../../modules/storage/types'
import { addDays as shift } from '../../lib/dates'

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

const FIELD = 'h-9 rounded-lg border border-line bg-surface-2 px-2.5 text-sm tabular-nums text-ink'
const ZEPP_ROWS: { k: 'hrv' | 'rhr' | 'zeppFatigue' | 'zeppFitness'; label: string; hint: string; unit: string; ph: string }[] = [
  { k: 'hrv', label: 'Heart rate variability', hint: 'HRV', unit: 'ms', ph: '45' },
  { k: 'rhr', label: 'Resting heart rate', hint: 'RHR', unit: 'bpm', ph: '58' },
  { k: 'zeppFatigue', label: 'Fatigue level', hint: 'angka dari Zepp', unit: '', ph: '43' },
  { k: 'zeppFitness', label: 'Fitness level', hint: 'angka dari Zepp', unit: '', ph: '47' },
]

/** Form check-in pagi (satu per hari): angka Zepp + rasa badan + nyeri. */
/** v0.10.55: check-in boleh untuk hari ini s.d. 6 hari lalu (lupa isi). */
export const CHECKIN_DAYS_BACK = 6
const WD = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const dayLabel = (d: string, today: string) => (d === today ? 'Hari ini' : d === shift(today, -1) ? 'Kemarin' : `${WD[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${Number(d.slice(8))}`)

export function CheckinSheet({ open, date, existing, onClose }: { open: boolean; date: string; existing: Checkin | null; onClose: () => void }) {
  const today = useToday()
  const [picked, setPicked] = useState<string | null>(null)
  const day = picked ?? date
  const from = [shift(today, -CHECKIN_DAYS_BACK), date].sort()[0]!
  const q = useLiveQuery(() => listCheckins(getDb(), from), [from])
  const sexQ = useLiveQuery(async () => {
    const b = await getSetting<unknown>(getDb(), BODY_KEY, null)
    return validBody(b) ? b.sex : null
  }, [])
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
          {ex !== undefined && <CheckinFormView key={`${day}:${ex?.updatedAt ?? 'new'}`} date={day} existing={ex} askHaid={sexQ.status === 'ready' && sexQ.data === 'P'} onDone={close} />}
        </>
      )}
    </BottomSheet>
  )
}

function CheckinFormView({ date, existing, askHaid, onDone }: { date: string; existing: Checkin | null; askHaid: boolean; onDone: () => void }) {
  const [f, setF] = useState<CheckinForm>(() => (existing ? toCheckinForm(existing) : emptyCheckin()))
  const [picking, setPicking] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof CheckinForm>(k: K, v: CheckinForm[K]) => setF((x) => ({ ...x, [k]: v }))

  // 0.11.43: isian cepat — kolom pindah sendiri saat angkanya lengkap (hanya saat mengetik, bukan menghapus)
  const [sleep, setSleep] = useState(() => splitSleep(f.sleepHours))
  const putSleep = (v: { h: string; m: string }) => {
    setSleep(v)
    set('sleepHours', joinSleep(v.h, v.m))
  }
  const goNext = (el: HTMLInputElement, steps = 1) => {
    const all = [...(el.form?.querySelectorAll<HTMLInputElement>('[data-entry]') ?? [])]
    const next = all[all.indexOf(el) + steps]
    if (!next) return el.blur() // kolom terakhir: keyboard ditutup
    next.focus()
    next.select()
  }
  const entry = (k: EntryField, value: string) => ({
    'data-entry': k,
    inputMode: 'numeric' as const,
    enterKeyHint: 'next' as const,
    autoComplete: 'off',
    value,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const el = e.currentTarget
      const raw = el.value
      // tempel "6:18" atau "6,5" di kolom jam → jam & menit terisi
      if (k === 'sleepH' && /^\s*\d+[:.,]\d+\s*$/.test(raw)) {
        putSleep(splitSleep(raw))
        return goNext(el, 2)
      }
      const v = digits(k, raw)
      if (k === 'sleepH') putSleep({ ...sleep, h: v })
      else if (k === 'sleepM') putSleep({ ...sleep, m: v })
      else set(k, v)
      // "6:" / "6," = jam selesai
      if (v.length > value.length ? entryDone(k, v) : k === 'sleepH' && /^\d+[:.,]$/.test(raw)) goNext(el)
    },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      goNext(e.currentTarget)
    },
  })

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
        <p className="mt-0.5 text-[11px] text-ink-3">Salin dari Zepp › Overview › Core metrics — urutannya sama. Pindah kolom otomatis; kosongkan yang tidak ada.</p>
        <div className="mt-1 divide-y divide-line">
          <div className="flex items-center gap-3 py-1.5" role="group" aria-label="Sleep duration">
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-ink">Sleep duration</span>
              <span className="block text-[11px] text-ink-3">lama tidur</span>
            </span>
            <input {...entry('sleepH', sleep.h)} placeholder="6" aria-label="Jam tidur" className={cn(FIELD, 'w-12 text-center')} data-checkin-field="sleepHours" data-checkin-sleep aria-invalid={!!errors.sleepHours} />
            <span className="-mx-1.5 text-[11px] text-ink-3">jam</span>
            <input {...entry('sleepM', sleep.m)} placeholder="18" aria-label="Menit tidur" className={cn(FIELD, 'w-12 text-center')} data-checkin-sleep-min aria-invalid={!!errors.sleepHours} />
            <span className="-ml-1.5 w-[38px] text-[11px] text-ink-3">mnt</span>
          </div>
          {ZEPP_ROWS.map((r) => (
            <label key={r.k} className="flex items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-ink">{r.label}</span>
                <span className="block text-[11px] text-ink-3">{r.hint}</span>
              </span>
              <input {...entry(r.k, f[r.k])} placeholder={r.ph} className={cn(FIELD, 'w-20 text-right')} data-checkin-field={r.k} aria-invalid={!!errors[r.k]} />
              <span className="w-8 text-[11px] text-ink-3">{r.unit}</span>
            </label>
          ))}
        </div>
        {errors.sleepHours && <p className="text-xs text-bad">Sleep duration: {errors.sleepHours}</p>}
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

      {/* 0.11.48: hanya untuk profil perempuan; konteks RHR/HRV di tren check-in */}
      {(askHaid || f.haid) && (
        <label className="flex items-center gap-3 rounded-xl border border-line p-3" data-checkin-haid>
          <input type="checkbox" checked={f.haid} onChange={(e) => set('haid', e.target.checked)} className="size-5 shrink-0 accent-volt" />
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink">Sedang haid</span>
            <span className="block text-[11px] text-ink-3">Opsional. Membantu membaca naik-turunnya RHR & HRV. Tidak dikirim ke Tanya AI.</span>
          </span>
        </label>
      )}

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
