import { CalendarDays, History, Play, Plus, ShieldCheck, Trash2, TrendingUp, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { PAIN_LABEL } from '../../modules/checkin'
import { localDate } from '../../modules/activities'
import { useToday } from '../../lib/today'
import { getActivePlan } from '../../modules/plan'
import { getDb, newId, useLiveQuery } from '../../modules/storage'
import type { StrengthSession } from '../../modules/storage/types'
import {
  deleteStrength,
  doneSets,
  doseText,
  EQUIPMENT_LABEL,
  exerciseById,
  exerciseHistory,
  EXERCISES,
  lastDoneText,
  matchesTemplateFilter,
  painBadge,
  painCounts,
  rankPrevention,
  startTemplateId,
  STRENGTH_WEEK_TARGET,
  strengthTarget,
  TEMPLATE_FILTER_LABEL,
  TEMPLATE_FILTERS,
  templateLastDone,
  todayStrength,
  tomorrowHint,
  weekStrength,
  type PreventionPick,
  type TemplateFilter,
  listStrength,
  PREVENTION_TEMPLATES,
  saveStrength,
  startSession,
  summarizeSets,
  TEMPLATES,
  type Exercise,
  type SessionTemplate,
} from '../../modules/strength'
import { ExerciseDetail } from './ExerciseDetail'
import { Library } from './Library'
import { PreventArt } from './PreventArt'
import { SessionRunner } from './SessionRunner'

/** Alat wajib template; beban (dumbel/plate) pada latihan lain bersifat opsional. */
const equipmentOf = (t: SessionTemplate) => {
  const exs = t.items.map((i) => exerciseById(i.exerciseId)).filter((e): e is Exercise => !!e)
  const set = new Set(exs.flatMap((e) => e.needs))
  const optional = !set.has('dumbbell') && !set.has('barbell') && exs.some((e) => e.loadable)
  return `${set.size ? [...set].map((e) => EQUIPMENT_LABEL[e]).join(', ') : EQUIPMENT_LABEL.none}${optional ? ' · beban opsional' : ''}`
}

/** Buat & simpan sesi baru (di luar render: memakai waktu sekarang). */
async function beginSession(history: StrengthSession[], opts: { template?: SessionTemplate; exerciseIds?: string[] }) {
  const now = Date.now()
  await saveStrength(getDb(), startSession({ id: newId(), date: localDate(now), now, history, ...opts }))
  window.scrollTo(0, 0)
}

/** Tab Strength: mulai sesi (template/kustom), sesi berjalan, library, riwayat & progres. */
export function StrengthPanel({ focus }: { focus?: string }) {
  const q = useLiveQuery(() => listStrength(getDb()), [])
  const all = useMemo(() => (q.status === 'ready' ? q.data : []), [q])
  const active = all.find((s) => s.finishedAt === null) ?? null
  const history = useMemo(() => all.filter((s) => s.finishedAt !== null), [all])
  const [detail, setDetail] = useState<Exercise | null>(null)
  const [tpl, setTpl] = useState<SessionTemplate | null>(null)
  const [custom, setCustom] = useState(false)
  const [picker, setPicker] = useState(false)
  const closePicker = useCallback(() => setPicker(false), [])
  const today = useToday()
  const xq = useLiveQuery(() => loadExtra(today), [today])
  const extra = xq.status === 'ready' ? xq.data : { prevention: rankPrevention(PREVENTION_TEMPLATES, new Map()), planTemplateId: null, tomorrow: null, target: STRENGTH_WEEK_TARGET }
  const lastDone = useMemo(() => templateLastDone(history), [history])
  const closeDetail = useCallback(() => setDetail(null), [])
  const closeCustom = useCallback(() => setCustom(false), [])

  const start = (opts: { template?: SessionTemplate; exerciseIds?: string[] }) => beginSession(history, opts)
  const ready = q.status === 'ready' && !active
  useEffect(() => {
    if (ready && focus) document.getElementById(`prevent-${focus}`)?.scrollIntoView({ block: 'center' })
  }, [ready, focus])

  if (q.status === 'loading') return <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>
  if (q.status === 'error')
    return (
      <p role="alert" className="text-sm text-bad">
        Gagal membaca database: {q.error.message}
      </p>
    )
  if (active) return <SessionRunner key={active.id} initial={active} history={history} />

  const tplOpen = (t: SessionTemplate) => setTpl(t)
  return (
    <div className="space-y-3">
      <WeekCard history={history} today={today} target={extra.target} />
      {/* 14W: mulai sesi dulu → pencegahan → library (referensi) */}
      <StartCard history={history} last={lastDone} today={today} planTemplateId={extra.planTemplateId} tomorrow={extra.tomorrow} onOpen={tplOpen} onPick={() => setPicker(true)} onCustom={() => setCustom(true)} />
      <PreventionCard picks={extra.prevention} last={lastDone} today={today} focus={focus} onOpen={tplOpen} />
      <Library history={history} onOpen={setDetail} onOpenTemplate={tplOpen} />
      <HistoryProgressCard history={history} />

      <TemplatePicker
        open={picker}
        last={lastDone}
        today={today}
        planTemplateId={extra.planTemplateId}
        onClose={closePicker}
        onOpen={(t) => {
          setPicker(false)
          setTpl(t)
        }}
      />
      <BottomSheet open={tpl !== null} title={tpl?.name ?? ''} onClose={() => setTpl(null)}>
        {tpl && (
          <TemplateDetail
            t={tpl}
            onStart={() => {
              const t = tpl
              setTpl(null)
              void start({ template: t })
            }}
          />
        )}
      </BottomSheet>
      <BottomSheet open={detail !== null} title={detail?.name ?? ''} onClose={closeDetail}>
        {detail && <ExerciseDetail ex={detail} />}
      </BottomSheet>
      <CustomPicker open={custom} onClose={closeCustom} onStart={(ids) => void start({ exerciseIds: ids }).then(closeCustom)} />
    </div>
  )
}

const ALL_TEMPLATES = [...TEMPLATES, ...PREVENTION_TEMPLATES]
const findTemplate = (id: string) => ALL_TEMPLATES.find((t) => t.id === id)
const lastText = (last: ReadonlyMap<string, string>, id: string, today: string) => {
  const d = last.get(id)
  return d ? lastDoneText(d, today) : 'belum pernah'
}

/** Data tambahan: catatan nyeri Jurnal (14 hari) & Jadwal aktif. */
async function loadExtra(today: string) {
  const db = getDb()
  const [journal, active] = await Promise.all([db.performanceJournal.toArray(), getActivePlan(db)])
  const workouts = active?.workouts ?? []
  return {
    prevention: rankPrevention(PREVENTION_TEMPLATES, painCounts(journal, today)),
    planTemplateId: todayStrength(workouts, today)?.strengthTemplateId ?? null,
    tomorrow: tomorrowHint(workouts, today),
    target: strengthTarget(active?.plan ?? null),
  }
}

const DAY_SHORT = ['S', 'S', 'R', 'K', 'J', 'S', 'M']

/** 14O: "Strength minggu ini 1/2" — cincin + titik Senin–Minggu dari riwayat sesi. Target null = program tanpa strength. */
function WeekCard({ history, today, target }: { history: StrengthSession[]; today: string; target: number | null }) {
  const w = weekStrength(history, today)
  const frac = target ? Math.min(1, w.count / target) : 0
  const C = 2 * Math.PI * 21
  const left = (target ?? 0) - w.count
  return (
    <section className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3" data-strength-week={w.count}>
      <svg viewBox="0 0 52 52" className="size-13 shrink-0" role="img" aria-label={`Strength minggu ini ${w.count}${target ? ` dari ${target}` : ''}`}>
        <circle cx={26} cy={26} r={21} fill="none" stroke="var(--color-surface-2)" strokeWidth={6} />
        {frac > 0 && <circle cx={26} cy={26} r={21} fill="none" stroke="var(--color-volt)" strokeWidth={6} strokeLinecap="round" strokeDasharray={`${frac * C} ${C}`} transform="rotate(-90 26 26)" />}
        <text x={26} y={30} textAnchor="middle" fill="var(--color-ink)" fontSize={13} fontWeight={700}>
          {target ? `${w.count}/${target}` : w.count}
        </text>
      </svg>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">Strength minggu ini</p>
        <p className="text-xs text-ink-3">{target === null ? 'Program ini tanpa target strength' : left > 0 ? `Target ${target}× · ${left} lagi` : `Target ${target}× tercapai`}</p>
        <div className="mt-1.5 flex gap-1.5" aria-hidden>
          {DAY_SHORT.map((d, i) => (
            <span key={i} className="w-5 text-center text-[9px] text-ink-3">
              <i className={cn('mx-auto mb-0.5 block size-3.5 rounded-full', w.days[i] ? 'bg-volt' : 'bg-surface-2', !w.days[i] && i === w.todayIdx && 'ring-[1.5px] ring-inset ring-volt')} data-week-day={w.days[i] ? 'done' : i === w.todayIdx ? 'today' : 'empty'} />
              {d}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

/** 14O: program pencegahan 2×2 bergambar; yang cocok dengan catatan nyeri dipindah ke depan + badge. */
function PreventionCard({ picks, last, today, focus, onOpen }: { picks: PreventionPick[]; last: ReadonlyMap<string, string>; today: string; focus?: string; onOpen: (t: SessionTemplate) => void }) {
  return (
    <Card title="Program pencegahan" icon={<ShieldCheck size={14} aria-hidden />}>
      <ul className="grid grid-cols-2 gap-2" data-prevention>
        {picks.map((p) => {
          const badge = painBadge(p)
          const focused = focus === p.t.id
          return (
            <li key={p.t.id} id={`prevent-${p.t.id}`} className="scroll-mt-24">
              <button
                type="button"
                onClick={() => onOpen(p.t)}
                className={cn('flex h-full w-full items-center gap-2 rounded-xl bg-surface-2 p-2 text-left', badge && 'ring-[1.5px] ring-inset ring-warn', focused && 'ring-[1.5px] ring-inset ring-volt')}
                aria-label={`${p.t.name}, ±${p.t.minutes} menit, ${p.t.items.length} gerakan${badge ? `, ${badge}` : ''} — lihat isi`}
                data-template={p.t.id}
                data-template-focused={focused ? '1' : undefined}
                data-prevent-badge={badge ? p.hits[0]!.area : undefined}
              >
                {/* 14W: gambar kecil di kiri, kartu setengah tinggi */}
                <PreventArt id={p.t.id} warn={!!badge} className="h-10 w-11 shrink-0" />
                <span className="min-w-0 flex-1">
                  {badge && <span className="mb-0.5 inline-block max-w-full truncate rounded-full bg-warn px-2 py-0.5 text-[10px] font-semibold text-bg">{badge}</span>}
                  <span className="block text-[13px] font-semibold leading-tight text-ink">{p.t.name}</span>
                  <span className="mt-0.5 block text-[11px] text-ink-3">
                    ±{p.t.minutes} mnt · <span data-template-last>{last.get(p.t.id) ? `terakhir ${lastText(last, p.t.id, today)}` : 'belum pernah'}</span>
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-ink-3" data-prevention-note>
        Untuk mencegah &amp; menguatkan saat tidak nyeri — bukan pengobatan. Kalau sedang cedera atau nyeri, ikuti saran dokter/fisio dulu. Mulai 2× seminggu, hari lari ringan atau libur.
        {picks.some((p) => p.hits.length) && ' Tanda kuning dari catatan nyeri 14 hari terakhir di Jurnal — bukan diagnosis.'}
      </p>
    </Card>
  )
}

/** 14O: satu template utama (Jadwal hari ini → terakhir → pemula) + Pilih template / Sesi kustom. */
function StartCard({ history, last, today, planTemplateId, tomorrow, onOpen, onPick, onCustom }: {
  history: StrengthSession[]
  last: ReadonlyMap<string, string>
  today: string
  planTemplateId: string | null
  tomorrow: string | null
  onOpen: (t: SessionTemplate) => void
  onPick: () => void
  onCustom: () => void
}) {
  const pick = startTemplateId(history, planTemplateId, (id) => !!findTemplate(id))
  const t = findTemplate(pick.id)
  return (
    <Card title="Mulai latihan" icon={<Play size={14} aria-hidden />}>
      <div className="space-y-2" data-start-card={pick.why}>
        {pick.why === 'plan' && t && (
          <p className="flex items-center gap-1.5 rounded-lg bg-volt/10 px-2.5 py-1.5 text-xs text-volt" data-start-plan>
            <CalendarDays size={13} aria-hidden /> Jadwal hari ini: Strength — {t.name}
          </p>
        )}
        {t && (
          <div className="flex items-center gap-2 rounded-xl bg-surface-2 py-2 pl-3 pr-2">
            <button type="button" onClick={() => onOpen(t)} className="min-w-0 flex-1 text-left" data-start-template={t.id}>
              <span className="block truncate text-sm font-semibold text-ink">{t.name}</span>
              <span className="block truncate text-xs text-ink-3">
                ±{t.minutes} menit · {t.items.length} gerakan · {pick.why === 'first' ? 'cocok untuk mulai' : lastText(last, t.id, today)}
              </span>
            </button>
            <button type="button" onClick={() => onOpen(t)} className="shrink-0 rounded-full bg-volt px-4 py-2 text-xs font-bold text-volt-ink" data-start-open>
              Mulai
            </button>
          </div>
        )}
        {tomorrow && (
          <p className="flex items-start gap-1.5 rounded-lg bg-warn/10 px-2.5 py-1.5 text-xs text-warn" data-start-tomorrow>
            <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden /> {tomorrow}
          </p>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onPick} className="flex-1 rounded-full border border-line py-2.5 text-sm font-medium text-ink" data-template-picker-open>
            Pilih template ({TEMPLATES.length})
          </button>
          <button type="button" onClick={onCustom} className="inline-flex items-center justify-center gap-1 rounded-full border border-line px-4 py-2.5 text-sm font-medium text-ink">
            <Plus size={15} aria-hidden /> Sesi kustom
          </button>
        </div>
        <p className="text-[11px] text-ink-3">Dosis di template adalah titik awal umum. Berhenti bila terasa nyeri (bukan sekadar pegal) dan konsultasikan ke tenaga kesehatan bila berlanjut.</p>
      </div>
    </Card>
  )
}

/** 14O: daftar 16 template di popup, filter Rumah/Gym/Tanpa alat + "terakhir dikerjakan". */
function TemplatePicker({ open, last, today, planTemplateId, onClose, onOpen }: { open: boolean; last: ReadonlyMap<string, string>; today: string; planTemplateId: string | null; onClose: () => void; onOpen: (t: SessionTemplate) => void }) {
  const [f, setF] = useState<TemplateFilter>('all')
  const list = TEMPLATES.filter((t) => matchesTemplateFilter(t, f))
  return (
    <BottomSheet open={open} title="Pilih template" onClose={onClose}>
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1" role="group" aria-label="Tempat" data-template-filter={f}>
        {TEMPLATE_FILTERS.map((v) => (
          <button key={v} type="button" aria-pressed={v === f} onClick={() => setF(v)} className={cn('shrink-0 rounded-full px-3 py-1.5 text-xs', v === f ? 'bg-volt font-semibold text-volt-ink' : 'bg-surface-2 text-ink-2')} data-chip={v}>
            {TEMPLATE_FILTER_LABEL[v]}
            {v === 'all' ? ` ${TEMPLATES.length}` : ''}
          </button>
        ))}
      </div>
      <ul className="mt-3 max-h-[60vh] space-y-1.5 overflow-y-auto" data-templates>
        {list.map((t) => {
          const plan = t.id === planTemplateId
          return (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onOpen(t)}
                className={cn('flex w-full items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-left', plan && 'ring-1 ring-inset ring-volt')}
                aria-label={`${t.name}, ±${t.minutes} menit, ${t.items.length} gerakan — lihat isi`}
                data-template={t.id}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{t.name}</span>
                  <span className="block truncate text-xs text-ink-3">
                    ±{t.minutes} menit · {t.items.length} gerakan{plan ? ' · di Jadwal hari ini' : ''}
                  </span>
                </span>
                <span className={cn('shrink-0 text-[11px]', last.has(t.id) ? 'text-ink-2' : 'text-ink-3')} data-template-last>
                  {lastText(last, t.id, today)}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </BottomSheet>
  )
}

const TABS = [
  ['history', History],
  ['progress', TrendingUp],
] as const

/** 14O: Riwayat & Progres dalam satu kartu bertab. */
function HistoryProgressCard({ history }: { history: StrengthSession[] }) {
  const [tab, setTab] = useState<'history' | 'progress'>('history')
  if (!history.length) return null
  return (
    <section className="rounded-2xl border border-line bg-surface p-3" data-strength-tabs={tab}>
      <div className="mb-2 flex rounded-full bg-surface-2 p-1 text-xs" role="tablist">
        {TABS.map(([k, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('inline-flex flex-1 items-center justify-center gap-1 rounded-full py-1.5', tab === k ? 'bg-bg font-semibold text-ink' : 'text-ink-2')} data-strength-tab={k}>
            <Icon size={13} aria-hidden /> {k === 'history' ? `Riwayat (${history.length})` : 'Progres'}
          </button>
        ))}
      </div>
      {tab === 'history' ? <HistoryList history={history} /> : <ProgressView history={history} />}
    </section>
  )
}

function TemplateDetail({ t, onStart }: { t: SessionTemplate; onStart: () => void }) {
  return (
    <div className="space-y-3" data-template-sheet={t.id}>
      <p className="text-xs text-ink-2">
        ±{t.minutes} menit · {equipmentOf(t)} · {t.items.length} gerakan
      </p>
      <p className="text-sm text-ink-2">{t.description}</p>
      {t.prevent && <p className="text-xs text-ink-2" data-template-areas>Area: {t.prevent.map((a) => PAIN_LABEL[a]).join(', ')}</p>}
      <ul className="divide-y divide-line border-y border-line" data-template-items>
        {t.items.map((it) => {
          const e = exerciseById(it.exerciseId)
          if (!e) return null
          return (
            <li key={it.exerciseId} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate text-ink">{e.name}</span>
              <span className="shrink-0 text-xs text-ink-2">{doseText(e, { ...e.dose, ...it.dose })}</span>
            </li>
          )
        })}
      </ul>
      <button type="button" onClick={onStart} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-volt text-sm font-bold text-volt-ink" data-template-start>
        <Play size={16} aria-hidden /> Mulai latihan
      </button>
    </div>
  )
}

function CustomPicker({ open, onClose, onStart }: { open: boolean; onClose: () => void; onStart: (ids: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  return (
    <BottomSheet open={open} title="Sesi kustom" onClose={onClose}>
      <p className="text-sm text-ink-2">Pilih latihan sesuai urutan yang diinginkan.</p>
      <ul className="mt-3 max-h-[50vh] space-y-1 overflow-y-auto">
        {EXERCISES.map((e) => {
          const i = picked.indexOf(e.id)
          return (
            <li key={e.id}>
              <label className="flex items-center gap-3 rounded-lg px-1 py-1.5 text-sm text-ink">
                <input type="checkbox" checked={i >= 0} onChange={() => toggle(e.id)} className="size-4 accent-[var(--color-volt)]" />
                <span className="flex-1">{e.name}</span>
                {i >= 0 && <span className="text-xs tabular-nums text-volt">#{i + 1}</span>}
              </label>
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        disabled={!picked.length}
        onClick={() => {
          onStart(picked)
          setPicked([])
        }}
        className="mt-4 w-full rounded-lg bg-volt py-2.5 text-sm font-semibold text-volt-ink disabled:opacity-50"
      >
        Mulai ({picked.length} latihan)
      </button>
    </BottomSheet>
  )
}

const minutes = (s: StrengthSession) => (s.finishedAt ? Math.max(1, Math.round((s.finishedAt - s.startedAt) / 60000)) : null)

function HistoryList({ history }: { history: StrengthSession[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const [del, setDel] = useState<StrengthSession | null>(null)
  const closeDel = useCallback(() => setDel(null), [])
  return (
    <>
      <ul className="divide-y divide-line" data-strength-history>
        {history.slice(0, 30).map((s) => (
          <li key={s.id} className="py-2">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm font-medium text-ink">{s.name}</p>
                <p className="text-xs tabular-nums text-ink-2">
                  {formatDate(s.date)} · {minutes(s)} menit · {doneSets(s)} set{s.rpe !== null ? ` · RPE ${s.rpe}` : ''}
                </p>
              </button>
              <button type="button" aria-label={`Hapus sesi ${s.name}`} onClick={() => setDel(s)} className="grid size-9 place-items-center rounded-lg text-ink-3">
                <Trash2 size={15} aria-hidden />
              </button>
            </div>
            {open === s.id && (
              <ul className="mt-2 space-y-1 rounded-lg bg-surface-2 p-2 text-xs text-ink-2">
                {s.entries.map((e) => {
                  const ex = exerciseById(e.exerciseId)
                  return (
                    <li key={e.exerciseId}>
                      <span className="text-ink">{ex?.name ?? e.exerciseId}</span>: {ex ? summarizeSets(ex, e.sets) : `${e.sets.length} set`}
                    </li>
                  )
                })}
                {s.notes && <li className="italic">“{s.notes}”</li>}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <BottomSheet open={del !== null} title="Hapus sesi strength ini?" onClose={closeDel}>
        {del && (
          <>
            <p className="text-sm text-ink-2">
              <b className="text-ink">{del.name}</b> ({formatDate(del.date)} · {doneSets(del)} set) dihapus dari HP ini dan tidak bisa dikembalikan.
            </p>
            <button type="button" onClick={() => void deleteStrength(getDb(), del.id).then(closeDel)} className="mt-4 w-full rounded-lg bg-bad py-2.5 text-sm font-semibold text-white" data-strength-delete>
              Hapus sesi
            </button>
          </>
        )}
      </BottomSheet>
    </>
  )
}

function ProgressView({ history }: { history: StrengthSession[] }) {
  const used = useMemo(() => EXERCISES.filter((e) => exerciseHistory(history, e.id).length > 0), [history])
  const [id, setId] = useState<string>('')
  const ex = used.find((e) => e.id === id) ?? used[0]
  if (!ex) return <p className="py-2 text-sm text-ink-3">Progres tampil setelah ada set yang selesai dicatat.</p>
  const pts = exerciseHistory(history, ex.id)
  const useKg = ex.loadable && pts.some((p) => p.bestKg !== null)
  const values = pts.map((p) => (useKg ? (p.bestKg ?? 0) : p.total))
  const unit = useKg ? 'kg (beban terberat)' : ex.measure === 'seconds' ? 'detik (total semua set)' : 'rep (total semua set)'
  return (
    <div data-strength-progress>
      <select
        aria-label="Pilih latihan"
        value={ex.id}
        onChange={(e) => setId(e.target.value)}
        className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink"
      >
        {used.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
      <p className="mt-3 text-xs text-ink-3">Satuan: {unit}</p>
      <Dots values={values} label={`${ex.name}: ${unit}`} />
      <table className="mt-2 w-full text-xs tabular-nums text-ink-2" data-progress-table>
        <tbody>
          {[...pts].reverse().slice(0, 8).map((p) => (
            <tr key={p.sessionId}>
              <td>{formatDate(p.date)}</td>
              <td className="text-right">{p.sets} set</td>
              <td className="text-right">
                {p.total} {ex.measure === 'seconds' ? 'detik' : 'rep'}
              </td>
              <td className="text-right">{p.bestKg !== null ? `${p.bestKg} kg` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pts.length < 3 && <p className="mt-2 text-xs text-ink-3">Tren baru bermakna setelah beberapa sesi; satu angka yang berubah belum berarti progres.</p>}
    </div>
  )
}

/** Satu seri titik + garis (tanpa legenda). */
function Dots({ values, label }: { values: number[]; label: string }) {
  const W = 300
  const H = 80
  const pad = 8
  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => [values.length === 1 ? W / 2 : pad + (i * (W - 2 * pad)) / (values.length - 1), H - pad - ((v - min) / span) * (H - 2 * pad)] as const)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-20 w-full" role="img" aria-label={label}>
      {pts.length > 1 && <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--color-volt)" strokeWidth={2} strokeLinejoin="round" />}
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r={4} fill="var(--color-volt)" stroke="var(--color-surface)" strokeWidth={2} />
      ))}
    </svg>
  )
}

