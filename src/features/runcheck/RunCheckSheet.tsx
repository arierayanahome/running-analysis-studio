import { useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { formatPace } from '../../modules/journal'
import { formatDuration } from '../../modules/plan'
import { CHECK_PAIN_AREAS, CHECK_TYPES, FEEL_LABEL, FEELS, parseCondition, RPE_HINT, saveRunCheck, skipRunCheck, type Feel } from '../../modules/runcheck'
import { PAIN_LABEL } from '../../modules/checkin'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { DAILY_HEAT_KEY, HEAT_SOURCE_LABEL, RUN_HEAT_LABEL, RUN_HEATS, tempText, validDailyHeat, type RunHeat } from '../../modules/heat'
import type { Activity, PainArea, PerformanceJournalEntry, RunType } from '../../modules/storage/types'
import { RUN_TYPE_LABEL } from '../../modules/streams'
import { ShoeChoice } from '../shoes/ShoeChoice'

const chip = (on: boolean) => cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-volt bg-volt font-semibold text-volt-ink' : 'border-line text-ink-2')

/**
 * Popup "Cek lari baru": jenis lari, RPE, sepatu, kondisi badan & catatan untuk satu lari.
 * Semua boleh dikosongkan; "Lewati" menandai lari tidak ditanyakan lagi lewat popup.
 */
export function RunCheckSheet({ activity, guess, journal, step, onDone, onClose }: {
  activity: Activity
  /** tebakan otomatis jenis lari (null = tidak ada rekaman detail) */
  guess: RunType | null
  journal: PerformanceJournalEntry | null
  /** "Lari 1 dari 2" (null = dibuka manual dari detail lari) */
  step: { i: number; n: number } | null
  /** saved = disimpan, false = dilewati */
  onDone: (saved: boolean) => void
  onClose: () => void
}) {
  const prev = parseCondition(journal?.bodyCondition ?? '')
  const [type, setType] = useState<RunType | null>(activity.runType?.type ?? guess)
  const [rpe, setRpe] = useState<number | null>(journal?.rpe ?? null)
  const [shoeId, setShoeId] = useState<string | null | undefined>(activity.shoeId)
  const [feel, setFeel] = useState<Feel | null>(prev.feel)
  const [pain, setPain] = useState<PainArea[]>(prev.pain)
  // teks kondisi lama yang bukan pilihan chip tetap dipertahankan di catatan agar tidak hilang
  const [notes, setNotes] = useState(journal?.notes ?? (journal?.bodyCondition && !prev.feel ? journal.bodyCondition : ''))
  // 0.11.7: suhu saat lari — terisi dari pilihan "Suhu pagi ini" di tanggal yang sama bila belum pernah diisi
  const morning = useLiveQuery(async () => {
    const m = await getSetting<unknown>(getDb(), DAILY_HEAT_KEY, {})
    return validDailyHeat(m) ? (m[activity.date] ?? null) : null
  }, [activity.date])
  const [heatPick, setHeatPick] = useState<RunHeat | null | undefined>(undefined)
  // 0.11.21: belum dipilih sendiri → suhu otomatis dari file (Strava / sensor jam), baru suhu pagi ini
  const auto = heatPick === undefined && activity.heat === undefined ? (activity.heatAuto ?? null) : null
  const heat: RunHeat | null = heatPick !== undefined ? heatPick : (activity.heat ?? auto?.level ?? (morning.status === 'ready' ? morning.data : null))
  const fromMorning = heatPick === undefined && activity.heat === undefined && !auto && heat !== null
  const save = async () => {
    // suhu otomatis yang tidak diubah tetap tercatat sebagai otomatis (tidak dijadikan pilihan manual)
    await saveRunCheck(getDb(), activity.id, { type, rpe, shoeId, feel, pain: feel === 'pain' ? pain : [], notes, heat: auto ? undefined : heat })
    onDone(true)
  }
  const skip = async () => {
    await skipRunCheck(getDb(), activity.id)
    onDone(false)
  }
  const sec = activity.movingSec ?? activity.elapsedSec
  const pace = sec && activity.distanceKm ? sec / activity.distanceKm : null
  const last = !step || step.i >= step.n
  const types = type && !CHECK_TYPES.includes(type) ? [...CHECK_TYPES, type] : CHECK_TYPES
  return (
    <BottomSheet open title="Cek lari baru" onClose={onClose}>
      <div className="space-y-3" data-run-check={activity.id}>
        <p className="-mt-1 text-xs text-ink-3" data-run-check-step={step ? `${step.i}/${step.n}` : 'manual'}>
          {step ? `Lari ${step.i} dari ${step.n} · ` : ''}File lari tidak menyimpan RPE & sepatu — isi singkat, semua boleh dilewati.
        </p>
        <div className="rounded-xl bg-surface-2 p-2.5">
          <p className="truncate text-xs text-ink-2">
            {formatDate(activity.date)}
            {activity.name ? ` · ${activity.name}` : ''}
          </p>
          <div className="mt-1 grid grid-cols-4 gap-1 tabular-nums" data-run-check-summary>
            {[
              [activity.distanceKm ? `${activity.distanceKm.toLocaleString('id-ID', { maximumFractionDigits: 2 })} km` : '—', 'jarak'],
              [sec ? formatDuration(sec) : '—', 'waktu'],
              [pace ? `${formatPace(pace)}/km` : '—', 'pace'],
              [activity.avgHr ? String(activity.avgHr) : '—', 'HR rata2'],
            ].map(([v, l]) => (
              <div key={l}>
                <b className="block text-sm text-ink">{v}</b>
                <span className="text-[10px] text-ink-3">{l}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 flex justify-between gap-2 text-xs text-ink-2">
            Jenis lari
            {guess && (
              <span className="text-volt" data-run-check-guess={guess}>
                tebakan: {RUN_TYPE_LABEL[guess]}
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Jenis lari">
            {types.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => setType(type === t ? null : t)} className={chip(type === t)} data-check-type={t}>
                {RUN_TYPE_LABEL[t]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs text-ink-2">Seberapa berat? (RPE 1–10)</p>
          <div className="grid grid-cols-10 gap-1" role="radiogroup" aria-label="RPE">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rpe === n} onClick={() => setRpe(rpe === n ? null : n)} className={cn('h-9 rounded-lg text-xs', rpe === n ? 'bg-volt font-bold text-volt-ink' : 'bg-surface-2 text-ink-2')} data-check-rpe={n}>
                {n}
              </button>
            ))}
          </div>
          <p className="mt-1 min-h-4 text-[11px] text-ink-2" data-check-rpe-hint>
            {rpe ? `${rpe} · ${RPE_HINT[rpe]}` : 'Belum dipilih'}
          </p>
        </div>
        <ShoeChoice date={activity.date} value={shoeId} onChange={setShoeId} />
        <div data-check-heat={heat ?? 'none'}>
          <p className="mb-1.5 text-xs text-ink-2">
            Suhu saat lari <span className="text-ink-3">· opsional</span>
          </p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Suhu saat lari">
            {RUN_HEATS.map((h) => (
              <button key={h} type="button" role="radio" aria-checked={heat === h} onClick={() => setHeatPick(heat === h && !auto ? null : h)} className={chip(heat === h)} data-check-heat-choice={h}>
                {RUN_HEAT_LABEL[String(h)]}
              </button>
            ))}
          </div>
          {auto && (
            <p className="mt-1 text-[11px] text-ink-3" data-check-heat-auto={auto.source}>
              Otomatis dari {HEAT_SOURCE_LABEL[auto.source]}
              {auto.tempC !== null && ` · ${tempText(auto.tempC)}`}
              {auto.source === 'watch' && ' (sensor di pergelangan bisa lebih tinggi dari suhu udara)'} · ketuk pilihan untuk mengonfirmasi atau mengganti
            </p>
          )}
          {fromMorning && (
            <p className="mt-1 text-[11px] text-ink-3" data-check-heat-morning>
              Terisi dari pilihan suhu pagi ini · boleh diubah atau dikosongkan
            </p>
          )}
        </div>
        <div>
          <p className="mb-1.5 text-xs text-ink-2">
            Kondisi badan <span className="text-ink-3">· opsional</span>
          </p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kondisi badan">
            {FEELS.map((f) => (
              <button key={f} type="button" role="radio" aria-checked={feel === f} onClick={() => setFeel(feel === f ? null : f)} className={chip(feel === f)} data-check-feel={f}>
                {FEEL_LABEL[f]}
              </button>
            ))}
          </div>
          {feel === 'pain' && (
            <div className="mt-2 rounded-xl bg-warn/10 p-2.5" data-check-pain>
              <p className="text-xs text-ink-2">Di mana?</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {CHECK_PAIN_AREAS.map((a) => (
                  <button key={a} type="button" aria-pressed={pain.includes(a)} onClick={() => setPain(pain.includes(a) ? pain.filter((x) => x !== a) : [...pain, a])} className={cn(chip(pain.includes(a)), 'px-2 py-0.5 text-[11px]')} data-check-pain-area={a}>
                    {PAIN_LABEL[a]}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-ink-2">Hanya dicatat — bukan diagnosis. Kalau nyeri berlanjut, istirahat & konsultasi ke tenaga kesehatan.</p>
            </div>
          )}
          <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Catatan singkat (opsional)" aria-label="Catatan" className="mt-2 h-10 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-ink" data-check-notes />
        </div>
        <button type="button" onClick={() => void save()} className="h-12 w-full rounded-full bg-volt text-sm font-semibold text-volt-ink" data-check-save>
          {last ? 'Simpan' : `Simpan & lanjut (${step!.i}/${step!.n})`}
        </button>
        {step && (
          <button type="button" onClick={() => void skip()} className="h-9 w-full text-xs text-ink-2" data-check-skip>
            Lewati, isi nanti di detail lari
          </button>
        )}
        <p className="text-center text-[11px] text-ink-3">Disimpan di HP ini · RPE & kondisi masuk Jurnal</p>
      </div>
    </BottomSheet>
  )
}
