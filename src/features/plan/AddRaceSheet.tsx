/**
 * v0.10.56: "Tambah lomba" — lomba santai tambahan tanpa ganti target/tujuan & tanpa susun ulang.
 * Pratinjau menampilkan sesi yang diganti + peringatan sebelum disimpan.
 */
import { Plus, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { formatDate } from '../../lib/format'
import { addRaceToPlan, addRaceWindow, DAY_SHORT, dayOfWeek, parseDuration, planAddRace } from '../../modules/plan'
import { getDb, newId } from '../../modules/storage'
import type { PlanWorkout, TrainingPlan } from '../../modules/storage/types'

const DISTS = [
  { v: '5', label: '5K' },
  { v: '10', label: '10K' },
  { v: '21.1', label: 'HM' },
] as const
const chip = (on: boolean) => `h-9 rounded-lg border px-3 text-xs font-medium ${on ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`
const input = 'mt-1 h-10 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink'

export function AddRaceSheet({ plan, workouts, today, onClose }: { plan: TrainingPlan; workouts: PlanWorkout[]; today: string; onClose: () => void }) {
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [dist, setDist] = useState('5')
  const [target, setTarget] = useState('')
  const [saving, setSaving] = useState(false)
  const win = useMemo(() => addRaceWindow(plan, workouts, today), [plan, workouts, today])
  const km = Number(dist.replace(',', '.'))
  const targetSec = target.trim() ? parseDuration(target) : null
  const badTarget = target.trim() !== '' && targetSec === null
  const res = useMemo(
    () => (date ? planAddRace(plan, workouts, { name, date, distanceKm: km, targetSec }, today, 'preview', 0) : null),
    [plan, workouts, name, date, km, targetSec, today],
  )
  const ok = !!res?.ok && !badTarget
  const save = async () => {
    if (!ok) return
    const r = planAddRace(plan, workouts, { name, date, distanceKm: km, targetSec }, today, newId(), Date.now())
    if (!r.ok) return
    setSaving(true)
    await addRaceToPlan(getDb(), plan, r, { newId, now: Date.now() })
    onClose()
  }
  return (
    <BottomSheet open title="Tambah lomba" onClose={onClose}>
      <div className="space-y-3" data-add-race>
        <p className="text-xs text-ink-2">
          Masuk sebagai <b className="text-ink">lomba santai</b>: target, tujuan & taper program tidak berubah. Hanya minggu lomba itu yang disesuaikan supaya volume tidak bertambah.
        </p>
        {!win ? (
          <p className="text-sm text-ink-2">Program sudah hampir selesai — tidak ada tanggal yang bisa diisi lomba.</p>
        ) : (
          <>
            <label className="block text-xs text-ink-2">
              Nama lomba (opsional)
              <input className={input} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="mis. Fun Run Kantor" data-add-race-name />
            </label>
            <label className="block text-xs text-ink-2">
              Tanggal
              <input type="date" className={input} value={date} min={win.from} max={win.to} onChange={(e) => setDate(e.target.value)} data-add-race-date />
            </label>
            <div>
              <p className="text-xs text-ink-2">Jarak</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Jarak lomba">
                {DISTS.map((d) => (
                  <button key={d.v} type="button" role="radio" aria-checked={dist === d.v} onClick={() => setDist(d.v)} className={chip(dist === d.v)} data-add-race-dist={d.v}>
                    {d.label}
                  </button>
                ))}
                <input
                  inputMode="decimal"
                  aria-label="Jarak lain (km)"
                  className="h-9 w-20 rounded-lg border border-line bg-surface-2 px-2 text-right text-sm text-ink"
                  value={DISTS.some((d) => d.v === dist) ? '' : dist}
                  onChange={(e) => setDist(e.target.value || '5')}
                  placeholder="lain"
                  data-add-race-km
                />
                <span className="text-xs text-ink-3">km</span>
              </div>
            </div>
            <label className="block text-xs text-ink-2">
              Target waktu (opsional)
              <input className={input} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="mm:ss atau j:mm:ss" aria-invalid={badTarget} data-add-race-target />
              {badTarget && <span className="mt-0.5 block text-bad">Format mm:ss atau j:mm:ss.</span>}
            </label>
            {res && !res.ok && (
              <p className="text-xs text-bad" data-add-race-error>
                {res.error}
              </p>
            )}
            {res?.ok && (
              <div className="space-y-2 rounded-xl bg-surface-2 p-3 text-xs" data-add-race-preview>
                <p className="font-medium text-ink">
                  {DAY_SHORT[dayOfWeek(date)]}, {formatDate(date)}: {res.draft.title}
                </p>
                {res.removed.length ? (
                  <div>
                    <p className="text-ink-3">Diganti / dihapus minggu itu:</p>
                    <ul className="list-disc pl-4 text-ink-2" data-add-race-removed>
                      {res.removed.map((w) => (
                        <li key={w.id}>
                          {DAY_SHORT[dayOfWeek(w.date)]} {formatDate(w.date)} · {w.title}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-ink-2">Tidak ada sesi yang perlu diganti.</p>
                )}
                {res.warnings.map((w) => (
                  <p key={w} className="flex gap-1.5 text-ink" data-add-race-warning>
                    <TriangleAlert size={13} className="mt-0.5 shrink-0 text-warn" aria-hidden />
                    {w}
                  </p>
                ))}
                <p className="text-ink-3">Bisa dihapus kapan saja sebelum hari lomba; sesi yang diganti akan kembali.</p>
              </div>
            )}
            <button type="button" disabled={!ok || saving} onClick={() => void save()} className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-semibold text-volt-ink disabled:opacity-50" data-add-race-submit>
              <Plus size={15} aria-hidden /> Tambah ke program
            </button>
          </>
        )}
      </div>
    </BottomSheet>
  )
}
