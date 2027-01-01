import { CalendarPlus, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { clock, formatDate } from '../../lib/format'
import {
  assessPlan,
  coachReview,
  createPlan,
  defaultGoal,
  goalEndDate,
  hrBands,
  paceForVdot,
  spreadRunDays,
  type CoachFacts,
  type CoachNote,
  DAY_LONG,
  DAY_SHORT,
  DIST_LABEL,
  distClass,
  formatDuration,
  generatePlan,
  parseDuration,
  rebuildPlan,
  runKm,
  type PlanInput,
} from '../../modules/plan'
import { getDb, newId } from '../../modules/storage'
import type { GoalCompanion, GoalKind, PlanGoal, PlanRace, PlanSettings, PlanStart, RaceGoal, TrainingPlan } from '../../modules/storage/types'
import { hasUpper, PREVENTION_TEMPLATES, TEMPLATES, templatesForEquipment } from '../../modules/strength'
import { CoachCard, EquipmentFields, FactsCard, GoalCard, TimeFields, type GoalForm } from './GoalSteps'
import { weekStart } from '../../modules/training'
import { PlanPreview } from './PlanPreview'

interface RaceRow {
  id: string
  name: string
  date: string
  distance: string
  target: string
  goal: RaceGoal
}
const PRESETS = [
  { v: '5', l: '5K' },
  { v: '10', l: '10K' },
  { v: '21.1', l: 'Half (21,1)' },
  { v: '42.2', l: 'Full (42,2)' },
]

const toRow = (r: PlanRace): RaceRow => ({ id: r.id, name: r.name, date: r.date, distance: String(r.distanceKm), target: r.targetSec ? formatDuration(r.targetSec) : '', goal: r.goal ?? 'pb' })
const num = (s: string) => {
  const v = Number(s.replace(',', '.'))
  return s.trim() && Number.isFinite(v) ? v : null
}

/** Simpan (di luar render: memakai waktu sekarang). */
async function savePlan(input: PlanInput, existing: TrainingPlan | null, old: 'archive' | 'delete') {
  const db = getDb()
  if (existing) await rebuildPlan(db, existing, input, { newId, now: Date.now(), week: weekStart(input.today) })
  else await createPlan(db, input, { newId, now: Date.now() }, old)
  window.scrollTo(0, 0)
}

const NO_FACTS: Pick<CoachFacts, 'age' | 'injuries' | 'parqYes' | 'zoneBounds'> = { age: null, injuries: [], parqYes: null, zoneBounds: null }
const mmss = clock // m:ss — total detik dibulatkan dulu (tidak lagi "5:60")
/** "5:45" → 345 detik/km (2:30–15:00); selain itu null. */
const parsePace = (t: string) => {
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(t.trim())
  if (!m) return null
  const sec = Number(m[1]) * 60 + Number(m[2])
  return sec >= 150 && sec <= 900 ? sec : null
}
const weeksOf = (today: string, end: string | null) => (end ? Math.max(4, Math.min(24, Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${weekStart(today)}T00:00:00Z`)) / (7 * 86_400_000)) + 1)) : 12)
function goalForm(g: PlanGoal | undefined, today: string): GoalForm {
  const c = g?.companion
  return {
    paceText: g?.targetPaceSec ? mmss(g.targetPaceSec) : '',
    paceKm: String(g?.distanceKm ?? 5),
    hrText: g?.targetHr ? String(g.targetHr) : '',
    weeks: weeksOf(today, g?.endDate ?? null),
    companion: c?.kind ?? 'none',
    compPaceText: c?.kind === 'pace' ? mmss(c.paceSec) : '',
    compKm: c?.kind === 'pace' ? String(c.distanceKm) : '5',
    compHrText: c?.kind === 'hr' ? String(c.hr) : '',
  }
}

export interface PlanFormProps {
  today: string
  /** Titik awal dari Strava (atau manual kosong) */
  suggestedStart: PlanStart
  initial: { races: PlanRace[]; settings: PlanSettings; start: PlanStart; goal?: PlanGoal } | null
  existing: TrainingPlan | null
  onDone?: () => void
  /** 12B: data asesmen dari riwayat (null = sedang dimuat) */
  facts?: CoachFacts | null
  /** 12B: ada program aktif yang akan diganti (pilih arsip / hapus) */
  replacing?: boolean
  /** 12C: program cepat — langsung ke langkah Cek coach */
  quickTitle?: string
}

/** Form buat / susun ulang program: lomba, hari lari, strength, titik awal → pratinjau → simpan. */
export function PlanForm({ today, suggestedStart, initial, existing, onDone, facts = null, replacing = false, quickTitle }: PlanFormProps) {
  const [races, setRaces] = useState<RaceRow[]>(() =>
    initial?.races.filter((r) => r.date >= today).map(toRow) ?? [{ id: newId(), name: '', date: '', distance: '10', target: '', goal: 'pb' }],
  )
  const [settings, setSettings] = useState<PlanSettings>(() => initial?.settings ?? { runDays: [1, 3, 5, 6], longRunDay: 6, strengthPerWeek: 2, recoveryEvery: 4, strengthTemplates: templatesForEquipment({ home: [], gym: false }) })
  const startInit = initial?.start ?? suggestedStart
  const [weekly, setWeekly] = useState(String(startInit.weeklyKm || ''))
  const [longest, setLongest] = useState(String(startInit.longestKm || ''))
  const [withRef, setWithRef] = useState(startInit.ref !== null)
  const [refKm, setRefKm] = useState(startInit.ref ? String(startInit.ref.distanceKm) : '')
  const [refTime, setRefTime] = useState(startInit.ref ? formatDuration(startInit.ref.timeSec) : '')
  const [refDate] = useState(startInit.ref?.date ?? today)
  // 12B: tujuan
  const [goal, setGoal] = useState<PlanGoal>(() => initial?.goal ?? defaultGoal(today, facts ?? NO_FACTS, initial?.settings.longRunDay ?? 6))
  const [gf, setGf] = useState<GoalForm>(() => goalForm(initial?.goal, today))
  const [old, setOld] = useState<'archive' | 'delete'>('archive')
  const patchGoal = (p: Partial<PlanGoal>) => setGoal((g) => ({ ...g, ...p }))
  // fakta datang belakangan (async): isi default yang bergantung padanya sekali, tanpa menimpa pilihan pengguna
  const [factsApplied, setFactsApplied] = useState(!!initial?.goal)
  if (facts && !factsApplied) {
    setFactsApplied(true)
    setGoal((g) => ({ ...g, masters: g.masters || (facts.age !== null && facts.age >= 40), conservative: g.conservative || facts.injuries.length > 0 || facts.parqYes === true }))
  }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Program baru: wizard 3 langkah. Susun ulang: semua bagian sekaligus (11C).
  const wizard = !existing
  const [step, setStepRaw] = useState<Step>(quickTitle ? LAST : 0)
  const top = useRef<HTMLDivElement>(null)
  const setStep = (n: Step) => {
    setStepRaw(n)
    // langkah baru dimulai dari atas form (tombol Lanjut ada di bawah)
    const el = top.current
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' })
  }
  const shows = (n: Step) => !wizard || step === n

  const patchRace = (id: string, p: Partial<RaceRow>) => setRaces((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)))
  const toggleDay = (d: number) =>
    setSettings((s) => {
      const has = s.runDays.includes(d)
      if (has && d === s.longRunDay) return s
      return { ...s, runDays: has ? s.runDays.filter((x) => x !== d) : [...s.runDays, d].sort((a, b) => a - b) }
    })

  const parsed = useMemo(() => {
    const tagged: { step: Step; msg: string }[] = []
    let cur: Step = 0
    const errors = { push: (msg: string) => tagged.push({ step: cur, msg }) }
    const out: PlanRace[] = []
    const isRace = goal.kind === 'race'
    if (isRace) races.forEach((r, i) => {
      const label = r.name.trim() || `Lomba ${i + 1}`
      const km = num(r.distance)
      const target = r.target.trim() ? parseDuration(r.target) : null
      if (!r.date) errors.push(`${label}: tanggal belum diisi.`)
      else if (r.date < today) errors.push(`${label}: tanggal sudah lewat.`)
      if (km === null || km <= 0 || km > 100) errors.push(`${label}: jarak 1–100 km.`)
      if (r.target.trim() && target === null) errors.push(`${label}: format target mm:ss atau j:mm:ss.`)
      if (r.date && km) out.push({ id: r.id, name: r.name.trim() || `Lomba ${DIST_LABEL[distClass(km)]}`, date: r.date, distanceKm: km, targetSec: target, goal: r.goal })
    })
    if (isRace && !races.length) errors.push('Tambahkan minimal satu lomba.')
    const dates = out.map((r) => r.date)
    if (new Set(dates).size !== dates.length) errors.push('Ada dua lomba di tanggal yang sama.')
    const targetPaceSec = goal.kind === 'pace' ? parsePace(gf.paceText) : null
    if (goal.kind === 'pace' && targetPaceSec === null) errors.push('Target pace: format mm:ss per km (2:30–15:00).')
    const hrNum = (t: string) => (/^\d{2,3}$/.test(t.trim()) && Number(t) >= 90 && Number(t) <= 210 ? Number(t) : null)
    const targetHr = goal.kind === 'hr' ? hrNum(gf.hrText) : null
    if (goal.kind === 'hr' && targetHr === null) errors.push('Target HR: angka 90–210 bpm.')
    let companion: GoalCompanion | null = null
    if (gf.companion === 'pace' && gf.companion !== goal.kind) {
      const p = parsePace(gf.compPaceText)
      const k = num(gf.compKm)
      if (p === null || !k || k <= 0 || k > 50) errors.push('Tujuan pendamping: isi jarak (km) & pace mm:ss.')
      else companion = { kind: 'pace', distanceKm: k, paceSec: p }
    } else if (gf.companion === 'hr' && gf.companion !== goal.kind) {
      const h = hrNum(gf.compHrText)
      if (h === null) errors.push('Tujuan pendamping: HR 90–210 bpm.')
      else companion = { kind: 'hr', hr: h }
    }
    cur = 1
    if (settings.runDays.length < 2) errors.push('Pilih minimal 2 hari lari.')
    cur = 2
    const w = weekly.trim() ? num(weekly) : 0
    const l = longest.trim() ? num(longest) : 0
    if (w === null || w < 0 || w > 250) errors.push('Volume mingguan tidak valid.')
    if (l === null || l < 0 || l > 60) errors.push('Lari terpanjang tidak valid.')
    let ref: PlanStart['ref'] = null
    if (withRef) {
      const rk = num(refKm)
      const rt = parseDuration(refTime)
      if (!rk || rk < 1 || rk > 50 || !rt) errors.push('Lari acuan: isi jarak (km) dan waktu (mm:ss).')
      else if (rt / rk < 150 || rt / rk > 900) errors.push('Lari acuan: pace di luar batas wajar (2:30–15:00 /km).')
      else ref = { distanceKm: rk, timeSec: rt, date: refDate }
    }
    const start: PlanStart = {
      weeklyKm: w ?? 0,
      longestKm: l ?? 0,
      runsPerWeek: startInit.runsPerWeek,
      ref,
      source: startInit.source === 'strava' && w === startInit.weeklyKm && l === startInit.longestKm && ref?.timeSec === startInit.ref?.timeSec ? 'strava' : 'manual',
    }
    const sorted = out.sort((a, b) => a.date.localeCompare(b.date))
    const endDate = isRace ? (sorted.at(-1)?.date ?? null) : goalEndDate(today, gf.weeks, settings.longRunDay)
    const fullGoal: PlanGoal = {
      ...goal,
      distanceKm: goal.kind === 'pace' ? (num(gf.paceKm) ?? 5) : goal.distanceKm,
      targetPaceSec,
      targetHr,
      companion,
      endDate,
      hr: facts?.zoneBounds ? hrBands(facts.zoneBounds) : (initial?.goal?.hr ?? null),
    }
    // 40+: 2 naik 1 turun = minggu ringan tiap 3 minggu
    const eff: PlanSettings = goal.masters ? { ...settings, recoveryEvery: 3 } : settings
    // v0.10.56: tujuan non-lomba tetap membawa lomba santai tambahan
    const keptFun = (initial?.races ?? []).filter((r) => r.goal === 'fun' && r.date >= today)
    const input: PlanInput = { today, races: isRace ? sorted : keptFun, settings: eff, start, goal: fullGoal }
    return { errors: tagged.map((e) => e.msg), byStep: (n: Step) => tagged.filter((e) => e.step === n).map((e) => e.msg), input }
  }, [races, settings, weekly, longest, withRef, refKm, refTime, refDate, today, startInit, goal, gf, facts, initial])

  const review = useMemo(
    () => (parsed.input.goal ? coachReview({ today, goal: parsed.input.goal, settings: parsed.input.settings, endDate: parsed.input.goal.endDate, facts: { ...(facts ?? { ...NO_FACTS, vdot: null, maxHr: null, cadence: null }), start: parsed.input.start } }) : null),
    [parsed, facts, today],
  )
  const applyFix = (n: CoachNote) => {
    if (!n.fix) return
    if (n.fix.goal) {
      const { targetPaceSec, targetHr, ...rest } = n.fix.goal
      patchGoal(rest)
      if (targetPaceSec) setGf((f) => ({ ...f, paceText: mmss(targetPaceSec) }))
      if (targetHr) setGf((f) => ({ ...f, hrText: String(targetHr) }))
    }
    if (n.fix.runDays) setSettings((s) => ({ ...s, runDays: spreadRunDays(n.fix!.runDays!, s.longRunDay) }))
  }
  const setKind = (k: GoalKind) => {
    patchGoal({ kind: k })
    setGf((f) => ({ ...f, companion: f.companion === k ? 'none' : f.companion, hrText: k === 'hr' && !f.hrText && facts?.zoneBounds ? String(facts.zoneBounds[1] - 1) : f.hrText }))
  }
  const setEquipment = (p: Partial<PlanGoal>) => {
    patchGoal(p)
    if (p.equipment) setSettings((s) => ({ ...s, strengthTemplates: templatesForEquipment(p.equipment!, hasUpper(s.strengthTemplates)) }))
  }
  const setUpper = (v: boolean) => setSettings((s) => ({ ...s, strengthTemplates: templatesForEquipment(goal.equipment, v) }))
  const paceHint = facts?.vdot && facts.vdot.confidence !== 'low' ? paceForVdot(facts.vdot.value, num(gf.paceKm) ?? 5) : null

  const preview = useMemo(() => {
    if (parsed.errors.length) return null
    const g = generatePlan(parsed.input)
    return { g, a: assessPlan(parsed.input, g.workouts), weeks: g.frames.map((f) => ({ week: f.week, phase: f.phase, km: runKm(g.workouts.filter((w) => w.week === f.week)) })) }
  }, [parsed])

  const submit = async () => {
    if (!preview) return
    setSaving(true)
    setError(null)
    try {
      await savePlan(parsed.input, existing, old)
      onDone?.()
    } catch (e) {
      setError(`Gagal menyimpan: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  // Di wizard: pesan langkah ini saja; di langkah terakhir, semua yang masih tersisa.
  const shownErrors = !wizard || step === LAST ? parsed.errors : parsed.byStep(step)
  const stepOk = parsed.byStep(step).length === 0

  const input = 'w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink'
  const chip = (on: boolean) => `rounded-lg border px-2.5 py-1.5 text-sm ${on ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`

  return (
    <div ref={top} className="scroll-mt-20 space-y-3" data-plan-form data-plan-step={wizard ? step : undefined}>
      {wizard && <StepTabs step={step} onPick={setStep} />}
      {quickTitle && (
        <p className="rounded-xl border border-volt/40 bg-volt/5 p-3 text-xs text-ink-2" data-quick-banner>
          <b className="text-ink">Program cepat: {quickTitle}.</b> Angka diisi otomatis dari riwayatmu. Cek saran coach di bawah lalu Simpan — atau ubah langkah lain lewat tab di atas.
        </p>
      )}
      {shows(0) && (
      <GoalCard kind={goal.kind} onKind={setKind} form={gf} onForm={(p) => setGf((f) => ({ ...f, ...p }))} endDate={goal.kind === 'race' ? null : (parsed.input.goal?.endDate ?? null)} hint={{ pace: paceHint, hr: facts?.zoneBounds ? facts.zoneBounds[1] - 1 : null }}>
      {goal.kind === 'race' && (
      <Card title="Lomba / target" icon={<CalendarPlus size={14} aria-hidden />}>
        <ul className="space-y-3">
          {races.map((r, i) => (
            <li key={r.id} data-race-row className="rounded-xl bg-surface-2 p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-ink-3">Lomba {i + 1}</p>
                {races.length > 1 && (
                  <button type="button" aria-label={`Hapus lomba ${i + 1}`} onClick={() => setRaces((rs) => rs.filter((x) => x.id !== r.id))} className="grid size-8 place-items-center rounded-lg text-ink-3">
                    <Trash2 size={14} aria-hidden />
                  </button>
                )}
              </div>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <label className="col-span-2 text-xs text-ink-2">
                  Nama (opsional)
                  <input className={input} value={r.name} maxLength={60} onChange={(e) => patchRace(r.id, { name: e.target.value })} placeholder="mis. 10K April" />
                </label>
                <label className="text-xs text-ink-2">
                  Tanggal
                  <input type="date" className={input} value={r.date} min={today} onChange={(e) => patchRace(r.id, { date: e.target.value })} aria-label={`Tanggal lomba ${i + 1}`} />
                </label>
                <label className="text-xs text-ink-2">
                  Jarak (km)
                  <input inputMode="decimal" className={input} value={r.distance} onChange={(e) => patchRace(r.id, { distance: e.target.value })} aria-label={`Jarak lomba ${i + 1}`} />
                </label>
                <div className="col-span-2 flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <button key={p.v} type="button" className={chip(r.distance === p.v)} onClick={() => patchRace(r.id, { distance: p.v })}>
                      {p.l}
                    </button>
                  ))}
                </div>
                <div className="col-span-2">
                  <p className="text-xs text-ink-2">Tujuan</p>
                  <div className="mt-1 grid grid-cols-2 gap-1.5" role="group" aria-label={`Tujuan lomba ${i + 1}`}>
                    {(['pb', 'fun'] as const).map((g) => (
                      <button key={g} type="button" aria-pressed={r.goal === g} className={chip(r.goal === g)} onClick={() => patchRace(r.id, { goal: g })} data-race-goal={g}>
                        {g === 'pb' ? 'Kejar PB' : 'Santai / fun run'}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-ink-3">{r.goal === 'pb' ? 'Program memuncak & taper menjelang lomba ini.' : 'Tanpa taper & pemulihan — menggantikan satu lari di minggu itu.'}</p>
                </div>
                <label className="col-span-2 text-xs text-ink-2">
                  Target waktu (opsional, mm:ss atau j:mm:ss)
                  <input className={input} value={r.target} onChange={(e) => patchRace(r.id, { target: e.target.value })} placeholder="mis. 55:00" aria-label={`Target lomba ${i + 1}`} />
                </label>
              </div>
            </li>
          ))}
        </ul>
        {races.length < 8 && (
          <button
            type="button"
            onClick={() => setRaces((rs) => [...rs, { id: newId(), name: '', date: '', distance: '10', target: '', goal: 'pb' }])}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line py-2 text-sm text-ink-2"
          >
            <Plus size={14} aria-hidden /> Tambah lomba
          </button>
        )}
        <p className="mt-2 text-xs text-ink-3">Jarak lomba berikutnya belum pasti? Isi perkiraan dulu — program bisa disusun ulang kapan saja.</p>
      </Card>
      )}
      </GoalCard>
      )}

      {shows(1) && (
      <Card title="Hari latihan">
        <p className="text-xs text-ink-2">Hari lari</p>
        <div className="mt-1.5 grid grid-cols-7 gap-1" role="group" aria-label="Hari lari">
          {DAY_SHORT.map((d, i) => (
            <button key={d} type="button" aria-pressed={settings.runDays.includes(i)} onClick={() => toggleDay(i)} className={chip(settings.runDays.includes(i)) + ' px-0'}>
              {d}
            </button>
          ))}
        </div>
        <label className="mt-3 block text-xs text-ink-2">
          Hari long run
          <select
            className={input}
            value={settings.longRunDay}
            onChange={(e) => {
              const d = Number(e.target.value)
              setSettings((s) => ({ ...s, longRunDay: d, runDays: s.runDays.includes(d) ? s.runDays : [...s.runDays, d].sort((a, b) => a - b) }))
            }}
          >
            {DAY_LONG.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <TimeFields
          goal={goal}
          onGoal={patchGoal}
          suggestion={
            review && (
              <p className="rounded-lg bg-surface-2 p-2 text-xs text-ink-2" data-days-suggest>
                Saran coach: {review.suggestedRunDays} hari lari/minggu (riwayat ±{Math.round(parsed.input.start.runsPerWeek)}×).
                {review.suggestedRunDays !== settings.runDays.length && (
                  <button type="button" onClick={() => setSettings((s) => ({ ...s, runDays: spreadRunDays(review.suggestedRunDays, s.longRunDay) }))} className="ml-1 font-medium text-volt">
                    Pakai saran
                  </button>
                )}
              </p>
            )
          }
        />
      </Card>
      )}

      {shows(3) && (
      <Card title="Strength">
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-2">
            Strength / minggu
            <select className={input} value={settings.strengthPerWeek} onChange={(e) => setSettings((s) => ({ ...s, strengthPerWeek: Number(e.target.value) as 0 | 1 | 2 }))}>
              <option value={0}>Tidak ada</option>
              <option value={1}>1×</option>
              <option value={2}>2×</option>
            </select>
          </label>
          <label className="text-xs text-ink-2">
            Minggu ringan tiap
            <select className={input} value={goal.masters ? 3 : settings.recoveryEvery} disabled={goal.masters} onChange={(e) => setSettings((s) => ({ ...s, recoveryEvery: Number(e.target.value) as 3 | 4 }))}>
              <option value={3}>3 minggu</option>
              <option value={4}>4 minggu</option>
            </select>
          </label>
        </div>
        {goal.masters && <p className="mt-1 text-[11px] text-ink-3">Pola 40+: minggu ringan tiap 3 minggu (2 naik 1 turun).</p>}
        <fieldset className="mt-3" data-plan-prevent>
          <legend className="text-xs text-ink-2">Program pencegahan di jadwal (1× / minggu)</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {[{ id: null, name: 'Tidak ada' }, ...PREVENTION_TEMPLATES].map((t) => {
              const on = (settings.preventTemplate ?? null) === t.id
              return (
                <button key={t.id ?? 'none'} type="button" aria-pressed={on} className={chip(on)} onClick={() => setSettings((s) => ({ ...s, preventTemplate: t.id }))} data-plan-prevent-opt={t.id ?? 'none'}>
                  {t.name}
                </button>
              )
            })}
          </div>
          <p className="mt-1.5 text-xs text-ink-3">±20 menit tanpa beban berat, di hari libur atau easy run, tidak menggeser strength biasa. Dilewati di minggu taper &amp; lomba. Untuk mencegah, bukan mengobati.</p>
        </fieldset>
        {settings.strengthPerWeek > 0 && <EquipmentFields goal={goal} onGoal={setEquipment} templates={settings.strengthTemplates} upper={hasUpper(settings.strengthTemplates)} onUpper={setUpper} />}
        {settings.strengthPerWeek > 0 && (
          <details className="mt-3">
          <summary className="cursor-pointer text-xs text-ink-2">Atur template manual</summary>
          <fieldset className="mt-2">
            <legend className="text-xs text-ink-2">Template strength yang dirotasi</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {TEMPLATES.map((t) => {
                const on = settings.strengthTemplates.includes(t.id)
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    className={chip(on)}
                    onClick={() =>
                      setSettings((s) => ({
                        ...s,
                        strengthTemplates: on ? (s.strengthTemplates.length > 1 ? s.strengthTemplates.filter((x) => x !== t.id) : s.strengthTemplates) : [...s.strengthTemplates, t.id],
                      }))
                    }
                  >
                    {t.name}
                  </button>
                )
              })}
            </div>
            <p className="mt-1.5 text-xs text-ink-3">Menjelang & setelah lomba otomatis diganti versi ringan (Core & stabilitas).</p>
          </fieldset>
          </details>
        )}
      </Card>
      )}

      {shows(2) && (
      <Card title="Titik awal">
        <p className="text-xs text-ink-2">
          {suggestedStart.source === 'strava' ? 'Terisi dari riwayat Strava (4–8 minggu terakhir). Ubah bila tidak sesuai.' : 'Belum ada riwayat Strava — isi sendiri (boleh 0 bila baru mulai).'}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-2">
            Volume / minggu (km)
            <input inputMode="decimal" className={input} value={weekly} onChange={(e) => setWeekly(e.target.value)} aria-label="Volume per minggu" />
          </label>
          <label className="text-xs text-ink-2">
            Lari terpanjang (km)
            <input inputMode="decimal" className={input} value={longest} onChange={(e) => setLongest(e.target.value)} aria-label="Lari terpanjang" />
          </label>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={withRef} onChange={(e) => setWithRef(e.target.checked)} className="size-4 accent-volt" />
          Pakai lari acuan untuk perkiraan pace
        </label>
        {withRef && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-xs text-ink-2">
              Jarak acuan (km)
              <input inputMode="decimal" className={input} value={refKm} onChange={(e) => setRefKm(e.target.value)} aria-label="Jarak acuan" />
            </label>
            <label className="text-xs text-ink-2">
              Waktu (mm:ss)
              <input className={input} value={refTime} onChange={(e) => setRefTime(e.target.value)} aria-label="Waktu acuan" />
            </label>
            <p className="col-span-2 text-xs text-ink-3">Acuan: {formatDate(refDate)}. Sebaiknya lari dengan usaha penuh/hampir penuh; lari santai membuat perkiraan pace terlalu lambat.</p>
          </div>
        )}
        <FactsCard facts={facts} />
      </Card>
      )}

      {shownErrors.length > 0 && (
        <ul role="alert" data-plan-errors className="space-y-1 rounded-xl bg-warn/10 p-3 text-sm text-ink">
          {shownErrors.map((e) => (
            <li key={e} className="flex gap-2">
              <TriangleAlert size={14} className="mt-0.5 shrink-0 text-warn" aria-hidden /> {e}
            </li>
          ))}
        </ul>
      )}

      {shows(LAST) && <CoachCard goal={goal} onGoal={patchGoal} review={review} onFix={applyFix} replacing={replacing && !existing} old={old} onOld={setOld} />}

      {preview && shows(LAST) && <PlanPreview assessment={preview.a} weeks={preview.weeks} workouts={preview.g.workouts.length} />}

      {error && (
        <p role="alert" className="rounded-lg bg-bad/10 p-3 text-sm text-bad">
          {error}
        </p>
      )}
      {wizard && step < LAST ? (
        <div className="flex gap-2">
          {step > 0 && (
            <button type="button" onClick={() => setStep((step - 1) as Step)} className="flex-1 rounded-lg border border-line py-2.5 text-sm text-ink-2" data-plan-back>
              Kembali
            </button>
          )}
          <button type="button" disabled={!stepOk} onClick={() => setStep((step + 1) as Step)} className="flex-[2] rounded-lg bg-volt py-2.5 text-sm font-semibold text-volt-ink disabled:opacity-50" data-plan-next>
            Lanjut: {STEPS[step + 1]}
          </button>
        </div>
      ) : (
      <div className="flex gap-2">
        {wizard && (
          <button type="button" onClick={() => setStep((LAST - 1) as Step)} className="flex-1 rounded-lg border border-line py-2.5 text-sm text-ink-2" data-plan-back>
            Kembali
          </button>
        )}
        {onDone && existing && (
          <button type="button" onClick={onDone} className="flex-1 rounded-lg border border-line py-2.5 text-sm text-ink-2">
            Batal
          </button>
        )}
        <button type="button" disabled={!preview || saving} onClick={() => void submit()} className="flex-[2] rounded-lg bg-volt py-2.5 text-sm font-semibold text-volt-ink disabled:opacity-50">
          {saving ? 'Menyimpan…' : existing ? 'Susun ulang mulai hari ini' : 'Simpan program'}
        </button>
      </div>
      )}
      {existing && <p className="text-xs text-ink-3">Jadwal sebelum hari ini (beserta status Selesai/Lewati) tetap tersimpan; mulai hari ini disusun ulang. Sesi yang sudah ditandai Selesai/Lewati tetap, dan sesi yang kamu tambah sendiri tetap selama harinya kosong di program baru.</p>}
    </div>
  )
}

// 12B: urutan langkah. Indeks 0–2 tetap (Tujuan/lomba, Hari, Titik awal); Strength & Cek coach ditambahkan.
const STEPS = ['Tujuan', 'Hari & waktu', 'Titik awal', 'Strength', 'Cek coach'] as const
type Step = 0 | 1 | 2 | 3 | 4
const LAST: Step = 4

/** Penanda langkah wizard; tiap langkah bisa diketuk untuk kembali/loncat. */
function StepTabs({ step, onPick }: { step: Step; onPick: (s: Step) => void }) {
  return (
    <ol className="grid grid-cols-5 gap-1" aria-label="Langkah buat program">
      {STEPS.map((label, i) => (
        <li key={label}>
          <button
            type="button"
            onClick={() => onPick(i as Step)}
            aria-current={step === i ? 'step' : undefined}
            data-plan-step-tab={i}
            className={`w-full rounded-lg border px-0.5 py-1.5 text-[11px] leading-tight ${step === i ? 'border-volt bg-volt/15 font-semibold text-ink' : 'border-line text-ink-3'}`}
          >
            {i + 1}. {label}
          </button>
        </li>
      ))}
    </ol>
  )
}
