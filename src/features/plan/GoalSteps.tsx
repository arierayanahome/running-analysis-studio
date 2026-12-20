/** 12B: bagian wizard program — tujuan, waktu luang, strength, data riwayat, cek coach. */
import { CheckCircle2, Dumbbell, Info, Stethoscope, Target, TriangleAlert, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { GOAL_LABEL, MAX_WEEKS, MIN_WEEKS, type CoachFacts, type CoachNote, type CoachReview } from '../../modules/plan'
import type { GoalKind, HomeEquip, PlanGoal } from '../../modules/storage/types'
import { GYM_HOME_SWAPS, templateById } from '../../modules/strength'

const input = 'w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink'
const chip = (on: boolean) => `rounded-lg border px-2.5 py-1.5 text-sm ${on ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`
const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`

const GOAL_HINT: Record<GoalKind, string> = {
  race: 'Menuju tanggal lomba: dasar → bangun → puncak → taper.',
  pace: 'Mengejar pace tertentu di jarak uji (5K/10K/…), diakhiri uji waktu.',
  hr: 'Membangun aerobik: lari santai di HR target makin cepat. Sesi berat maks 1×/minggu.',
  base: 'Rutin & volume naik bertahap — cocok untuk kembali lari atau jaga kebugaran.',
  vo2: 'Kejar VO2max: interval 1–2×/minggu di fase bangun, diakhiri uji 5 km.',
}

export interface GoalForm {
  paceText: string
  paceKm: string
  hrText: string
  weeks: number
  companion: 'none' | 'pace' | 'hr'
  compPaceText: string
  compKm: string
  compHrText: string
}

/** Langkah Tujuan: jenis tujuan utama, detailnya, lama program, tujuan pendamping. Kartu lomba (bila tujuan lomba) dirender oleh pemanggil. */
export function GoalCard({
  kind,
  onKind,
  form,
  onForm,
  endDate,
  hint,
  children,
}: {
  kind: GoalKind
  onKind: (k: GoalKind) => void
  form: GoalForm
  onForm: (p: Partial<GoalForm>) => void
  endDate: string | null
  hint: { pace: number | null; hr: number | null }
  children?: ReactNode
}) {
  return (
    <>
      <Card title="Tujuan utama" icon={<Target size={14} aria-hidden />}>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Tujuan utama">
          {(Object.keys(GOAL_LABEL) as GoalKind[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => onKind(k)} className={chip(kind === k) + ' text-left'} data-goal-kind={k}>
              {GOAL_LABEL[k]}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-ink-3">{GOAL_HINT[kind]}</p>
        {kind === 'pace' && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="text-xs text-ink-2">
              Jarak uji (km)
              <select className={input} value={form.paceKm} onChange={(e) => onForm({ paceKm: e.target.value })} aria-label="Jarak uji">
                {['3', '5', '10', '21.1'].map((v) => (
                  <option key={v} value={v}>
                    {v === '21.1' ? 'Half (21,1)' : `${v} km`}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-ink-2">
              Target pace (mm:ss /km)
              <input className={input} value={form.paceText} onChange={(e) => onForm({ paceText: e.target.value })} placeholder={hint.pace ? mmss(hint.pace) : 'mis. 5:45'} aria-label="Target pace" />
            </label>
            {hint.pace && <p className="col-span-2 text-[11px] text-ink-3">Setara kemampuan sekarang (VDOT): ±{mmss(hint.pace)}/km. Coach mengecek realistis di langkah terakhir.</p>}
          </div>
        )}
        {kind === 'hr' && (
          <label className="mt-3 block text-xs text-ink-2">
            HR maksimal saat lari santai (bpm)
            <input inputMode="numeric" className={input} value={form.hrText} onChange={(e) => onForm({ hrText: e.target.value })} placeholder={hint.hr ? String(hint.hr) : 'mis. 145'} aria-label="Target HR" />
            <span className="mt-1 block text-[11px] text-ink-3">{hint.hr ? `Batas atas Z2 kamu: ${hint.hr} bpm.` : 'Zona HR belum ada — isi HR maks/LTHR di Profil fisiologis, atau pilih tes LTHR minggu 1.'} Progres = pace di HR ini makin cepat.</span>
          </label>
        )}
        {kind !== 'race' && (
          <label className="mt-3 block text-xs text-ink-2">
            Lama program
            <select className={input} value={form.weeks} onChange={(e) => onForm({ weeks: Number(e.target.value) })} aria-label="Lama program">
              {Array.from({ length: MAX_WEEKS - MIN_WEEKS + 1 }, (_, i) => MIN_WEEKS + i).map((n) => (
                <option key={n} value={n}>
                  {n} minggu
                </option>
              ))}
            </select>
            {endDate && <span className="mt-1 block text-[11px] text-ink-3" data-goal-end>Uji akhir: {formatDate(endDate)} (hari long run minggu terakhir).</span>}
          </label>
        )}
      </Card>
      {children}
      <Card title="Tujuan pendamping (opsional)">
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Tujuan pendamping">
          {(['none', 'pace', 'hr'] as const)
            .filter((c) => c === 'none' || c !== kind)
            .map((c) => (
              <button key={c} type="button" role="radio" aria-checked={form.companion === c} onClick={() => onForm({ companion: c })} className={chip(form.companion === c)} data-goal-companion={c}>
                {c === 'none' ? 'Tidak ada' : c === 'pace' ? 'Target pace' : 'HR santai'}
              </button>
            ))}
        </div>
        {form.companion === 'pace' && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-xs text-ink-2">
              Jarak (km)
              <input inputMode="decimal" className={input} value={form.compKm} onChange={(e) => onForm({ compKm: e.target.value })} aria-label="Jarak pendamping" />
            </label>
            <label className="text-xs text-ink-2">
              Pace (mm:ss)
              <input className={input} value={form.compPaceText} onChange={(e) => onForm({ compPaceText: e.target.value })} placeholder="mis. 6:00" aria-label="Pace pendamping" />
            </label>
          </div>
        )}
        {form.companion === 'hr' && (
          <label className="mt-2 block text-xs text-ink-2">
            HR santai maks (bpm)
            <input inputMode="numeric" className={input} value={form.compHrText} onChange={(e) => onForm({ compHrText: e.target.value })} placeholder={hint.hr ? String(hint.hr) : 'mis. 145'} aria-label="HR pendamping" />
          </label>
        )}
        <p className="mt-1.5 text-[11px] text-ink-3">Pendamping hanya dipantau di progres — jadwal tetap disusun untuk tujuan utama.</p>
      </Card>
    </>
  )
}

const MINUTE_OPTS = [0, 30, 45, 60, 75, 90, 120, 150]
/** Tambahan langkah Hari & waktu: waktu luang & pengalaman. */
export function TimeFields({ goal, onGoal, suggestion }: { goal: PlanGoal; onGoal: (p: Partial<PlanGoal>) => void; suggestion: ReactNode }) {
  const m = goal.minutes
  const set = (k: 'weekday' | 'weekend', v: number) => {
    const next = { weekday: m?.weekday ?? 0, weekend: m?.weekend ?? 0, [k]: v }
    onGoal({ minutes: next.weekday || next.weekend ? next : null })
  }
  const val = (v: number | undefined) => v ?? 0
  return (
    <div className="mt-3 space-y-3">
      {suggestion}
      <div className="grid grid-cols-2 gap-2">
        {(['weekday', 'weekend'] as const).map((k) => (
          <label key={k} className="text-xs text-ink-2">
            Waktu {k === 'weekday' ? 'Sen–Jum' : 'Sab–Min'}
            <select className={input} value={val(m?.[k])} onChange={(e) => set(k, Number(e.target.value))} aria-label={`Waktu luang ${k === 'weekday' ? 'hari kerja' : 'akhir pekan'}`}>
              {MINUTE_OPTS.map((n) => (
                <option key={n} value={n}>
                  {n ? `±${n} menit` : 'Tidak dibatasi'}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div>
        <p className="text-xs text-ink-2">Pengalaman lari</p>
        <div className="mt-1 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Pengalaman lari">
          {(
            [
              ['new', 'Baru mulai'],
              ['some', 'Cukup rutin'],
              ['regular', 'Rutin > 2 thn'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={goal.experience === v} onClick={() => onGoal({ experience: v })} className={chip(goal.experience === v) + ' px-1 text-xs'}>
              {l}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

const EQUIP: { v: HomeEquip; l: string }[] = [
  { v: 'band', l: 'Resistance band' },
  { v: 'dumbbell', l: 'Dumbel' },
  { v: 'kettlebell', l: 'Kettlebell' },
]
/** Alat di rumah & akses gym → template strength otomatis. */
export function EquipmentFields({ goal, onGoal, templates, upper, onUpper }: { goal: PlanGoal; onGoal: (p: Partial<PlanGoal>) => void; templates: string[]; upper?: boolean; onUpper?: (v: boolean) => void }) {
  const eq = goal.equipment
  const toggle = (v: HomeEquip) => onGoal({ equipment: { ...eq, home: eq.home.includes(v) ? eq.home.filter((x) => x !== v) : [...eq.home, v] } })
  return (
    <div className="mt-3 space-y-2" data-equipment>
      <p className="flex items-center gap-1.5 text-xs text-ink-2">
        <Dumbbell size={12} aria-hidden /> Alat di rumah (kosongkan bila tanpa alat)
      </p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Alat di rumah">
        {EQUIP.map((e) => (
          <button key={e.v} type="button" aria-pressed={eq.home.includes(e.v)} onClick={() => toggle(e.v)} className={chip(eq.home.includes(e.v))}>
            {e.l}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={eq.gym} onChange={(e) => onGoal({ equipment: { ...eq, gym: e.target.checked } })} className="size-4 accent-volt" aria-label="Akses gym" />
        Punya akses gym
      </label>
      {onUpper && (
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={!!upper} onChange={(e) => onUpper(e.target.checked)} className="size-4 accent-volt" aria-label="Tambah badan atas" data-strength-upper />
          Tambah badan atas (lewat full body, maks ±1×/minggu)
        </label>
      )}
      <p className="text-[11px] text-ink-3" data-strength-auto>
        Template otomatis: {templates.map((t) => templateById(t)?.name ?? t).join(' · ')}.
        {eq.gym ? ' Tiap sesi di jadwal bisa ditukar Rumah/Gym — latihan diganti versi setara.' : ''}
      </p>
      {eq.gym && (
        <ul className="text-[11px] text-ink-3">
          {GYM_HOME_SWAPS.map(([g, h]) => (
            <li key={g}>
              {g} ↔ {h}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-ink-3">Dosis naik bertahap (2×10 → 3×10 → 3×8–12), lebih ringan di minggu ringan lari. Tidak dijadwalkan sehari sebelum tempo/interval/long run.</p>
    </div>
  )
}

/** Data yang dibaca otomatis dari riwayat. */
export function FactsCard({ facts }: { facts: CoachFacts | null }) {
  if (!facts) return <p className="text-xs text-ink-3">Membaca riwayat…</p>
  const rows: [string, string][] = [
    ['VDOT sekarang', facts.vdot ? `${facts.vdot.value.toFixed(1)}${facts.vdot.confidence === 'low' ? ' (keyakinan rendah)' : ''}` : 'belum ada lari usaha penuh'],
    ['Zona HR (Z2)', facts.zoneBounds ? `${facts.zoneBounds[0]}–${facts.zoneBounds[1] - 1} bpm` : 'belum ada'],
    ['Kadens rata-rata', facts.cadence ? `${facts.cadence} spm` : '—'],
    ['Cedera aktif', facts.injuries.length ? facts.injuries.join(', ') : 'tidak ada'],
    ['PAR-Q', facts.parqYes === null ? 'belum diisi' : facts.parqYes ? 'ada jawaban Ya' : 'semua Tidak'],
    ['Umur', facts.age !== null ? `${facts.age} th` : 'profil belum diisi'],
  ]
  return (
    <div className="mt-3 rounded-xl bg-surface-2 p-3" data-facts>
      <p className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
        <UserRound size={12} aria-hidden /> Dibaca dari riwayat
      </p>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-3">{k}</dt>
            <dd className="text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const TONE: Record<CoachNote['tone'], { icon: ReactNode; cls: string }> = {
  ok: { icon: <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-ok" aria-hidden />, cls: 'bg-ok/10' },
  info: { icon: <Info size={14} className="mt-0.5 shrink-0 text-sky-300" aria-hidden />, cls: 'bg-surface-2' },
  warn: { icon: <TriangleAlert size={14} className="mt-0.5 shrink-0 text-warn" aria-hidden />, cls: 'bg-warn/10' },
}

/** Langkah Cek coach: opsi program + catatan coach dengan tombol "pakai saran". */
export function CoachCard({ goal, onGoal, review, onFix, replacing, old, onOld }: { goal: PlanGoal; onGoal: (p: Partial<PlanGoal>) => void; review: CoachReview | null; onFix: (n: CoachNote) => void; replacing: boolean; old: 'archive' | 'delete'; onOld: (v: 'archive' | 'delete') => void }) {
  const toggle = (k: 'masters' | 'conservative' | 'checkpoints', label: string, hint: string) => (
    <label className="flex items-start gap-2 text-sm text-ink">
      <input type="checkbox" checked={goal[k]} onChange={(e) => onGoal({ [k]: e.target.checked })} className="mt-0.5 size-4 accent-volt" aria-label={label} />
      <span>
        {label}
        <span className="block text-[11px] text-ink-3">{hint}</span>
      </span>
    </label>
  )
  return (
    <Card title="Cek coach" icon={<Stethoscope size={14} aria-hidden />}>
      <p className="text-xs text-ink-2">Panduan intensitas</p>
      <div className="mt-1 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Panduan intensitas">
        {(['pace', 'hr'] as const).map((v) => (
          <button key={v} type="button" role="radio" aria-checked={goal.intensity === v} onClick={() => onGoal({ intensity: v })} className={chip(goal.intensity === v)} data-intensity={v}>
            {v === 'pace' ? 'Berdasar pace' : 'Berdasar HR'}
          </button>
        ))}
      </div>
      <div className="mt-3 space-y-2">
        {toggle('masters', 'Pola 40+ (Road to 40)', '2 minggu naik, 1 minggu ringan; sesi berat diberi jarak ≥ 2 hari santai.')}
        {toggle('conservative', 'Mulai hati-hati', '3 minggu pertama run-walk tanpa sesi berat; volume naik murni ±10%.')}
        {toggle('checkpoints', 'Checkpoint tiap 4 minggu', 'Uji singkat (5 km atau tes HR 30 menit) untuk mengecek progres.')}
      </div>
      <label className="mt-3 block text-xs text-ink-2">
        Tes minggu 1 (opsional)
        <select className={input} value={goal.weekOneTest} onChange={(e) => onGoal({ weekOneTest: e.target.value as PlanGoal['weekOneTest'] })} aria-label="Tes minggu 1">
          <option value="none">Tidak ada</option>
          <option value="tt5k">Uji 5 km (titik awal pace/VDOT)</option>
          <option value="lthr30">Tes LTHR 30 menit (zona HR)</option>
        </select>
      </label>
      {review && (
        <ul className="mt-3 space-y-1.5" data-coach-notes>
          {review.notes.map((n) => (
            <li key={n.id} className={`flex gap-2 rounded-lg p-2 text-xs text-ink ${TONE[n.tone].cls}`} data-coach-note={n.id} data-tone={n.tone}>
              {TONE[n.tone].icon}
              <span className="min-w-0">
                {n.text}
                {n.fix && (
                  <button type="button" onClick={() => onFix(n)} className="mt-1 block rounded-md border border-volt/60 px-2 py-1 text-[11px] font-medium text-volt" data-coach-fix={n.id}>
                    {n.fix.label}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {replacing && (
        <fieldset className="mt-3">
          <legend className="text-xs text-ink-2">Program yang sedang berjalan</legend>
          <div className="mt-1 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Program lama">
            {(['archive', 'delete'] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={old === v} onClick={() => onOld(v)} className={chip(old === v)} data-old-plan={v}>
                {v === 'archive' ? 'Arsipkan' : 'Hapus'}
              </button>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-ink-3">{old === 'archive' ? 'Jadwal & status lama tetap tersimpan sebagai riwayat.' : 'Jadwal lama dihapus dari HP ini (riwayat lari Strava tidak tersentuh).'}</p>
        </fieldset>
      )}
    </Card>
  )
}
