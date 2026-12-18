import { Swords, Trash2, UserPlus } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { localDate } from '../../modules/activities'
import { addBattleProfile, battleStats, battleWindows, BattleError, deleteBattleProfile, listBattleProfiles, MAX_PROFILES, metricRows, MODE_LABEL, monthlySeries, NAME_MAX, toBattleRuns, type BattleMode, type MetricRow } from '../../modules/battle'
import { formatDuration } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { BattleRun } from '../../modules/storage/types'

const C = { a: 'var(--color-sky)', b: 'var(--color-volt)', grid: 'var(--color-line)', axis: 'var(--color-ink-3)' }
const ME = 'me'
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const fmt = (r: MetricRow, v: number | null) => {
  if (v === null) return '—'
  if (r.key === 'best5k' || r.key === 'best10k') return formatDuration(v)
  if (r.key === 'km' || r.key === 'longestKm' || r.key === 'weekAvgKm') return `${n1(v)} km`
  if (r.key === 'consistencyPct') return `${v}%`
  return String(v)
}

interface Who {
  id: string
  name: string
  runs: BattleRun[]
}

/** Lari › Battle (9F): bandingkan riwayat dua profil. Profil orang lain terpisah dari data sendiri, tidak ikut cadangan. */
export default function BattlePanel() {
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(async () => {
    const db = getDb()
    const [acts, profiles] = await Promise.all([db.activities.toArray(), listBattleProfiles(db)])
    return { mine: toBattleRuns(acts, today), profiles }
  }, [today])
  const people: Who[] = useMemo(
    () => (q.status === 'ready' ? [{ id: ME, name: 'Saya', runs: q.data.mine }, ...q.data.profiles.map((p) => ({ id: p.id, name: p.name, runs: p.runs }))] : []),
    [q],
  )
  const [pick, setPick] = useState<{ a: string; b: string | null }>({ a: ME, b: null })
  const [mode, setMode] = useState<BattleMode>('12m')
  const [adding, setAdding] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [])

  if (q.status !== 'ready') return <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>
  const profiles = q.data.profiles
  const A = people.find((p) => p.id === pick.a) ?? people[0]!
  const B = people.find((p) => p.id === pick.b && p.id !== A.id) ?? people.find((p) => p.id !== A.id) ?? null

  return (
    <div className="space-y-3" data-battle>
      <Card
        title="Profil pembanding"
        icon={<Swords size={14} aria-hidden />}
        action={
          profiles.length < MAX_PROFILES ? (
            <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1 text-xs font-medium text-ink-2" data-battle-add>
              <UserPlus size={14} aria-hidden /> Tambah
            </button>
          ) : undefined
        }
      >
        {profiles.length === 0 ? (
          <p className="text-sm text-ink-2" data-battle-empty>
            Tambahkan ZIP &quot;Download your data&quot; Strava milik teman atau keluarga (dengan izin mereka) untuk adu riwayat lari. Hanya tanggal, jarak, dan waktu lari yang disimpan — terpisah dari data Anda.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {profiles.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm" data-battle-profile={p.name}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{p.name}</span>
                  <span className="block text-xs text-ink-3">
                    {p.runs.length} lari · {p.runs[0]?.date.slice(0, 4)}–{p.runs.at(-1)?.date.slice(0, 4)}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Hapus profil ${p.name}`}
                  onClick={() => {
                    if (pick.a === p.id || pick.b === p.id) setPick({ a: ME, b: null })
                    void deleteBattleProfile(getDb(), p.id)
                  }}
                  className="grid size-8 place-items-center text-ink-3"
                  data-battle-delete={p.name}
                >
                  <Trash2 size={15} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-ink-3">Hanya di HP ini. Tidak ikut file cadangan dan tidak dipakai untuk prediksi, beban, atau kalender Anda.</p>
      </Card>

      {B && (
        <>
          <Card>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Picker label="Kiri" value={A.id} people={people} exclude={B.id} color={C.a} onChange={(id) => setPick({ a: id, b: B.id })} test="a" />
              <span className="text-xs font-semibold text-ink-3">VS</span>
              <Picker label="Kanan" value={B.id} people={people} exclude={A.id} color={C.b} onChange={(id) => setPick({ a: A.id, b: id })} test="b" />
            </div>
            <div role="radiogroup" aria-label="Periode" className="mt-3 flex rounded-xl border border-line bg-surface-2 p-0.5" data-battle-mode={mode}>
              {(Object.keys(MODE_LABEL) as BattleMode[]).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} data-value={m} className={cn('h-9 flex-1 rounded-lg text-xs font-medium', mode === m ? 'bg-volt text-volt-ink' : 'text-ink-2')}>
                  {MODE_LABEL[m]}
                </button>
              ))}
            </div>
          </Card>
          <Board a={A} b={B} mode={mode} today={today} />
        </>
      )}
      {adding && <AddSheet onClose={closeAdd} today={today} onAdded={(id) => setPick({ a: ME, b: id })} />}
    </div>
  )
}

function Picker({ label, value, people, exclude, color, onChange, test }: { label: string; value: string; people: Who[]; exclude: string; color: string; onChange: (id: string) => void; test: string }) {
  return (
    <label className="min-w-0">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-full truncate rounded-xl border-2 bg-surface-2 px-2 text-sm font-medium text-ink" style={{ borderColor: color }} data-battle-pick={test}>
        {people
          .filter((p) => p.id !== exclude)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </select>
    </label>
  )
}

function Board({ a, b, mode, today }: { a: Who; b: Who; mode: BattleMode; today: string }) {
  const w = battleWindows(mode, a.runs, b.runs, today)
  if (!w.a || !w.b)
    return (
      <Card>
        <p className="text-sm text-ink-2">Mode &quot;Sejak mulai&quot; butuh lari di kedua profil.</p>
      </Card>
    )
  const sa = battleStats(a.runs, w.a)
  const sb = battleStats(b.runs, w.b)
  const rows = metricRows(sa, sb)
  const series = monthlySeries(a.runs, b.runs, w.a, w.b, mode === 'start')
  return (
    <>
      <Card title={mode === 'start' ? `${w.days} hari pertama masing-masing` : `${w.a.from} s.d. ${w.a.to}`}>
        <table className="w-full text-sm tabular-nums" data-battle-board>
          <thead>
            <tr className="text-left text-xs">
              <th className="py-1 font-normal text-ink-3" />
              <th className="text-right font-medium" style={{ color: C.a }}>
                {a.name}
              </th>
              <th className="text-right font-medium" style={{ color: C.b }}>
                {b.name}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.key} data-metric={r.key} data-lead={r.lead ?? 'none'}>
                <td className="py-1.5 text-ink-2">{r.label}</td>
                <td className={cn('text-right', r.lead === 'a' ? 'font-semibold text-ink' : 'text-ink-2')}>
                  {r.lead === 'a' && <span aria-label="unggul">🏅 </span>}
                  {fmt(r, r.a)}
                </td>
                <td className={cn('text-right', r.lead === 'b' ? 'font-semibold text-ink' : 'text-ink-2')}>
                  {r.lead === 'b' && <span aria-label="unggul">🏅 </span>}
                  {fmt(r, r.b)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-ink-3" data-battle-note>
          🏅 = unggul di baris itu saja; tidak ada skor total atau pemenang keseluruhan. 5K/10K = lari utuh 4,8–5,5 km / 9,5–11 km, waktunya dinormalisasi (bukan segmen).
          {mode === 'start' ? ' "Sejak mulai" membandingkan N hari pertama sejak lari pertama masing-masing yang tercatat.' : ''}
        </p>
      </Card>
      <Card title={mode === 'start' ? 'Volume per 30 hari' : 'Volume bulanan'}>
        <div className="h-48" data-battle-chart={series.length}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="label" tick={{ fill: C.axis, fontSize: 10 }} tickFormatter={(v: string) => (v.startsWith('Bln') ? v.slice(4) : v.slice(5))} />
              <YAxis tick={{ fill: C.axis, fontSize: 10 }} width={40} />
              <Tooltip contentStyle={{ background: 'var(--color-surface)', border: '1px solid var(--color-line)', fontSize: 12 }} formatter={(v) => `${n1(Number(v))} km`} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="a" name={a.name} stroke={C.a} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="b" name={b.name} stroke={C.b} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </>
  )
}

function AddSheet({ onClose, today, onAdded }: { onClose: () => void; today: string; onAdded: (id: string) => void }) {
  const [name, setName] = useState('')
  const [consent, setConsent] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLInputElement>(null)
  const save = async () => {
    if (!file) return setError('Pilih file ZIP Strava atau activities.csv.')
    setBusy(true)
    setError(null)
    try {
      const p = await addBattleProfile(getDb(), file, name, consent, today)
      onAdded(p.id)
      onClose()
    } catch (e) {
      setError(e instanceof BattleError ? e.message : 'Gagal menambah profil.')
      setBusy(false)
    }
  }
  return (
    <BottomSheet open title="Tambah profil pembanding" onClose={onClose}>
      <div className="space-y-3 text-sm" data-battle-form>
        <label className="block">
          <span className="text-xs text-ink-2">Nama panggilan</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX + 5} placeholder="mis. Kak Rina" className="mt-1 h-11 w-full rounded-xl border border-line bg-surface-2 px-3 text-ink" data-battle-name />
        </label>
        <div>
          <button type="button" onClick={() => ref.current?.click()} className="h-11 w-full rounded-xl border border-line-strong bg-surface-2 text-ink" data-battle-file-pick>
            {file ? file.name : 'Pilih ZIP Strava / activities.csv'}
          </button>
          <input ref={ref} type="file" accept=".zip,.csv,application/zip,text/csv" className="hidden" data-testid="battle-input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <p className="mt-1 text-xs text-ink-3">Diambil hanya tanggal, jarak, dan waktu lari. Nama aktivitas, rute, dan HR tidak disimpan. File tidak diunggah ke mana pun.</p>
        </div>
        <label className="flex items-start gap-2 text-ink-2">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-volt)]" data-battle-consent />
          <span>Saya sudah mendapat izin pemilik data untuk membandingkan riwayat larinya.</span>
        </label>
        {error && (
          <p role="alert" className="text-bad">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-xl border border-line text-ink-2">
            Batal
          </button>
          <button type="button" disabled={busy} onClick={() => void save()} className="h-11 flex-1 rounded-xl bg-volt font-semibold text-volt-ink disabled:opacity-60" data-battle-save>
            {busy ? 'Membaca…' : 'Simpan profil'}
          </button>
        </div>
      </div>
    </BottomSheet>
  )
}
