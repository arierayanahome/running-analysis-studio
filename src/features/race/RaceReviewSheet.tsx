import { useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { setRunType } from '../../modules/activities'
import { formatRaceTime } from '../../modules/insights'
import { parseDuration } from '../../modules/plan'
import { RACE_PLANS_KEY, type RaceAnswers, type RacePlans, type RaceRun } from '../../modules/race'
import { setActivityShoe } from '../../modules/shoes'
import { ShoeChoice } from '../shoes/ShoeChoice'
import { getDb, getSetting, setSetting } from '../../modules/storage'

type Opt<T extends string> = { v: T; l: string }
const WEATHER: Opt<NonNullable<RaceAnswers['weather']>>[] = [
  { v: 'cool', l: 'Sejuk' },
  { v: 'hot', l: 'Panas/lembap' },
  { v: 'rain', l: 'Hujan' },
]
const START: Opt<NonNullable<RaceAnswers['start']>>[] = [
  { v: 'fast', l: 'Kecepatan' },
  { v: 'ok', l: 'Pas' },
  { v: 'crowd', l: 'Ketahan keramaian' },
]
const SLEEP: Opt<NonNullable<RaceAnswers['sleep']>>[] = [
  { v: 'lt5', l: '< 5 jam' },
  { v: '5to7', l: '5–7 jam' },
  { v: 'gt7', l: '> 7 jam' },
]
const PAIN: Opt<NonNullable<RaceAnswers['pain']>>[] = [
  { v: 'none', l: 'Tidak' },
  { v: 'mild', l: 'Ringan' },
  { v: 'bad', l: 'Mengganggu' },
]

async function savePlan(raceId: string, patch: Record<string, unknown>) {
  const db = getDb()
  const plans = await getSetting<RacePlans>(db, RACE_PLANS_KEY, {})
  const cur = plans[raceId] ?? { strategy: 'conservative', checked: [], activityId: null }
  await setSetting(db, RACE_PLANS_KEY, { ...plans, [raceId]: { ...cur, ...patch } })
}

function Chips<T extends string>({ name, opts, value, onPick }: { name: string; opts: Opt<T>[]; value: T | null; onPick: (v: T | null) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={name}>
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onPick(value === o.v ? null : o.v)}
          className={cn('h-9 rounded-full border px-3 text-xs', value === o.v ? 'border-volt bg-volt font-semibold text-volt-ink' : 'border-line text-ink-2')}
          data-answer={`${name}:${o.v}`}
        >
          {o.l}
        </button>
      ))}
    </div>
  )
}

/**
 * Paket L: konfirmasi lari lomba + pertanyaan singkat setelah lomba. Semua pertanyaan boleh dilewati.
 * Jawaban disimpan di setelan lomba (racePlans) — ikut backup, tidak dikirim ke mana pun.
 */
export function RaceReviewSheet({ run, open, onClose, onSaved, confirm = true }: { run: RaceRun; open: boolean; onClose: () => void; onSaved?: () => void; confirm?: boolean }) {
  const prev = run.state.review
  const [official, setOfficial] = useState(prev?.officialSec ? formatRaceTime(prev.officialSec) : '')
  const [rpe, setRpe] = useState<number | null>(prev?.rpe ?? null)
  const [weather, setWeather] = useState(prev?.weather ?? null)
  const [start, setStart] = useState(prev?.start ?? null)
  const [sleep, setSleep] = useState(prev?.sleep ?? null)
  const [pain, setPain] = useState(prev?.pain ?? null)
  const [shoeId, setShoeId] = useState<string | null | undefined>(run.activity?.shoeId)
  const a = run.activity
  const offSec = official.trim() ? parseDuration(official) : null
  const bad = official.trim() !== '' && offSec === null
  const fun = run.race.goal === 'fun'
  const submit = async () => {
    const review: RaceAnswers = { officialSec: offSec, rpe, weather, start, sleep, pain, at: Date.now() }
    await savePlan(run.race.id, { review, dismissed: false, activityId: run.state.activityId ?? a?.id ?? null })
    if (a && !fun && a.runType?.type !== 'race') await setRunType(getDb(), a.id, 'race', Date.now())
    // sepatu lomba + tandai sudah dicek (popup Cek lari baru tidak menanyakan lari ini lagi)
    if (a) await setActivityShoe(getDb(), a.id, shoeId).then(() => getDb().activities.update(a.id, { checkedAt: Date.now() }))
    onSaved?.()
    onClose()
  }
  const notRace = async () => {
    await savePlan(run.race.id, { dismissed: true })
    onClose()
  }
  return (
    <BottomSheet open={open} title={confirm ? 'Lomba terdeteksi' : 'Evaluasi lomba'} onClose={onClose}>
      <div className="space-y-3" data-race-review-sheet={run.race.id}>
        <div>
          <p className="text-base font-semibold text-ink">{confirm ? `${run.race.name} — benar ini lombanya?` : run.race.name}</p>
          {a && (
            <p className="text-xs text-ink-2 tabular-nums">
              {formatDate(a.date)} · {a.distanceKm?.toLocaleString('id-ID', { maximumFractionDigits: 2 }) ?? '—'} km (GPS) · {formatRaceTime(a.elapsedSec ?? a.movingSec ?? 0)}
              {a.avgHr ? ` · HR rata-rata ${a.avgHr}` : ''}
            </p>
          )}
        </div>
        <label className="block text-xs text-ink-2">
          Waktu resmi (chip time) — opsional
          <input
            value={official}
            onChange={(e) => setOfficial(e.target.value)}
            inputMode="numeric"
            placeholder="mis. 27:12"
            className={cn('mt-1 h-11 w-full rounded-xl border bg-surface-2 px-3 text-base tabular-nums text-ink', bad ? 'border-bad' : 'border-line')}
            data-answer-official
          />
          {bad && <span className="mt-1 block text-bad">Format mm:ss atau j:mm:ss</span>}
        </label>
        <div>
          <p className="mb-1.5 text-xs text-ink-2">Seberapa berat? (RPE 1–10)</p>
          <div className="grid grid-cols-10 gap-1" role="radiogroup" aria-label="RPE">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rpe === n} onClick={() => setRpe(rpe === n ? null : n)} className={cn('h-9 rounded-lg text-xs', rpe === n ? 'bg-volt font-bold text-volt-ink' : 'bg-surface-2 text-ink-2')} data-answer={`rpe:${n}`}>
                {n}
              </button>
            ))}
          </div>
        </div>
        {a && <ShoeChoice date={a.date} value={shoeId} onChange={setShoeId} />}
        <div>
          <p className="mb-1.5 text-xs text-ink-2">Cuaca</p>
          <Chips name="weather" opts={WEATHER} value={weather} onPick={setWeather} />
        </div>
        <div>
          <p className="mb-1.5 text-xs text-ink-2">Start</p>
          <Chips name="start" opts={START} value={start} onPick={setStart} />
        </div>
        <div>
          <p className="mb-1.5 text-xs text-ink-2">Tidur malam sebelumnya</p>
          <Chips name="sleep" opts={SLEEP} value={sleep} onPick={setSleep} />
        </div>
        <div>
          <p className="mb-1.5 text-xs text-ink-2">Ada nyeri?</p>
          <Chips name="pain" opts={PAIN} value={pain} onPick={setPain} />
        </div>
        <button type="button" disabled={bad} onClick={() => void submit()} className="h-12 w-full rounded-full bg-volt text-sm font-semibold text-volt-ink disabled:opacity-50" data-review-save>
          {confirm ? 'Ya, lihat evaluasi' : 'Simpan jawaban'}
        </button>
        {confirm && (
          <div className="flex gap-2">
            <button type="button" onClick={() => void notRace()} className="h-10 flex-1 rounded-full border border-line text-xs text-ink-2" data-review-not-race>
              Ini latihan biasa
            </button>
            <button type="button" onClick={onClose} className="h-10 flex-1 rounded-full border border-line text-xs text-ink-2" data-review-later>
              Nanti
            </button>
          </div>
        )}
        <p className="text-center text-[11px] text-ink-3">Semua pertanyaan boleh dilewati · disimpan di HP ini</p>
      </div>
    </BottomSheet>
  )
}
