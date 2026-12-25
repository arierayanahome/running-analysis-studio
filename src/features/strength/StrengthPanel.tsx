import { BookOpenText, ChevronRight, History, Play, Plus, ShieldCheck, Trash2, TrendingUp } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { PAIN_LABEL } from '../../modules/checkin'
import { localDate } from '../../modules/activities'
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
  GROUP_LABEL,
  listStrength,
  PREVENTION_TEMPLATES,
  saveStrength,
  startSession,
  summarizeSets,
  TEMPLATES,
  type Exercise,
  type ExerciseGroup,
  type SessionTemplate,
} from '../../modules/strength'
import { ExerciseDetail } from './ExerciseDetail'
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

  return (
    <div className="space-y-3">
      <Card title="Mulai latihan" icon={<Play size={14} aria-hidden />}>
        <ul className="space-y-2" data-templates>
          {TEMPLATES.map((t) => (
            <li key={t.id}>
              <TemplateButton t={t} onOpen={() => setTpl(t)} />
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setCustom(true)} className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line-strong py-2.5 text-sm font-medium text-ink">
          <Plus size={15} aria-hidden /> Sesi kustom
        </button>
        <p className="mt-3 text-xs text-ink-3">
          Dosis di template adalah titik awal umum. Berhenti bila terasa nyeri (bukan sekadar pegal) dan konsultasikan ke tenaga kesehatan bila berlanjut.
        </p>
      </Card>

      <Card title="Program pencegahan" icon={<ShieldCheck size={14} aria-hidden />}>
        <ul className="space-y-2" data-prevention>
          {PREVENTION_TEMPLATES.map((t) => (
            <li key={t.id} id={`prevent-${t.id}`}>
              <TemplateButton t={t} focused={focus === t.id} onOpen={() => setTpl(t)} />
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-3" data-prevention-note>
          Untuk mencegah &amp; menguatkan saat tidak nyeri — bukan pengobatan. Kalau sedang cedera atau nyeri, ikuti saran dokter/fisio dulu. Mulai 2× seminggu, hari lari ringan atau libur.
        </p>
      </Card>

      <Library onOpen={setDetail} />
      <HistoryCard history={history} />
      <ProgressCard history={history} />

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

/** Tombol mulai satu template (program biasa & pencegahan). */
/** Paket G: baris pendek (nama · menit · jumlah gerakan); ketuk → popup isi template, baru Mulai. */
function TemplateButton({ t, onOpen, focused = false }: { t: SessionTemplate; onOpen: () => void; focused?: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn('flex w-full items-center gap-3 rounded-xl border bg-surface-2 px-3 py-2.5 text-left', focused ? 'border-volt ring-1 ring-volt' : 'border-line')}
      aria-label={`${t.name}, ±${t.minutes} menit, ${t.items.length} gerakan — lihat isi`}
      data-template={t.id}
      data-template-focused={focused ? '1' : undefined}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">{t.name}</span>
        <span className="block truncate text-xs text-ink-3">
          ±{t.minutes} menit · {t.items.length} gerakan{t.prevent ? ` · ${t.prevent.map((a) => PAIN_LABEL[a]).join(', ')}` : ''}
        </span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />
    </button>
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

/** 11A: library tertutup secara bawaan (22 latihan = ±4 layar) + kolom cari nama/otot. */
function Library({ onOpen }: { onOpen: (e: Exercise) => void }) {
  const groups = Object.keys(GROUP_LABEL) as ExerciseGroup[]
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const term = q.trim().toLowerCase()
  const shown = EXERCISES.filter((e) => !term || `${e.name} ${e.muscles}`.toLowerCase().includes(term))
  return (
    <Card title={`Library latihan (${EXERCISES.length})`} icon={<BookOpenText size={14} aria-hidden />}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex h-10 w-full items-center justify-between rounded-lg border border-line px-3 text-sm text-ink-2"
        data-library-toggle
      >
        {open ? 'Tutup library' : 'Lihat semua latihan & caranya'}
        <ChevronRight size={15} className={open ? '-rotate-90' : 'rotate-90'} aria-hidden />
      </button>
      {open && <div className="mt-3 space-y-3" data-library>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari latihan atau otot, mis. glute"
          aria-label="Cari latihan"
          className="h-10 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
          data-library-search
        />
        {shown.length === 0 && <p className="text-sm text-ink-3">Tidak ada latihan yang cocok.</p>}
        {groups.filter((g) => shown.some((e) => e.group === g)).map((g) => (
          <div key={g}>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-3">{GROUP_LABEL[g]}</p>
            <ul className="divide-y divide-line">
              {shown.filter((e) => e.group === g).map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => onOpen(e)} className="flex w-full items-center gap-2 py-2 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-ink">{e.name}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {e.muscles} · {e.needs.length ? e.needs.map((n) => EQUIPMENT_LABEL[n]).join(', ') : 'tanpa alat'}
                        {e.loadable && !e.needs.some((n) => n === 'dumbbell' || n === 'barbell') ? ' (+ beban opsional)' : ''}
                      </span>
                    </span>
                    <span className="text-xs text-ink-3">{'●'.repeat(e.level)}</span>
                    <ChevronRight size={15} className="text-ink-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>}
    </Card>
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

function HistoryCard({ history }: { history: StrengthSession[] }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!history.length) return null
  return (
    <Card title={`Riwayat sesi (${history.length})`} icon={<History size={14} aria-hidden />}>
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
              <button type="button" aria-label={`Hapus sesi ${s.name}`} onClick={() => void deleteStrength(getDb(), s.id)} className="grid size-9 place-items-center rounded-lg text-ink-3">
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
    </Card>
  )
}

function ProgressCard({ history }: { history: StrengthSession[] }) {
  const used = useMemo(() => EXERCISES.filter((e) => exerciseHistory(history, e.id).length > 0), [history])
  const [id, setId] = useState<string>('')
  const ex = used.find((e) => e.id === id) ?? used[0]
  if (!ex) return null
  const pts = exerciseHistory(history, ex.id)
  const useKg = ex.loadable && pts.some((p) => p.bestKg !== null)
  const values = pts.map((p) => (useKg ? (p.bestKg ?? 0) : p.total))
  const unit = useKg ? 'kg (beban terberat)' : ex.measure === 'seconds' ? 'detik (total semua set)' : 'rep (total semua set)'
  return (
    <Card title="Progres per latihan" icon={<TrendingUp size={14} aria-hidden />}>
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
    </Card>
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

