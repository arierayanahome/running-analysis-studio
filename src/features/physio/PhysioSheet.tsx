import { useMemo, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { formatPace } from '../../modules/journal'
import { lthrFromTest, PHYSIO_KEY, toPhysioForm, validatePhysioForm, type PhysioForm, type PhysioSettings } from '../../modules/physio'
import { getDb, setSetting } from '../../modules/storage'
import type { Activity, ActivityStream, RunType } from '../../modules/storage/types'
import { dd } from '../home/PredictionCard'

type Run = { activity: Activity; type: RunType | null; stream: ActivityStream }

const FIELDS: { k: keyof PhysioForm; label: string; unit: string; hint: string; ph: string }[] = [
  { k: 'maxHr', label: 'HR maksimal', unit: 'bpm', hint: 'Dari tes/lomba yang benar-benar maksimal. Kosongkan bila tidak tahu — aplikasi memakai HR tertinggi yang tercatat.', ph: 'mis. 186' },
  { k: 'restHr', label: 'HR istirahat', unit: 'bpm', hint: 'Pagi hari setelah bangun, sebelum turun dari kasur (rata-rata beberapa hari).', ph: 'mis. 52' },
  { k: 'lthr', label: 'LTHR', unit: 'bpm', hint: 'Isi bila sudah tahu (dari tes lab/lapangan), atau pakai tes 30 menit di bawah.', ph: 'mis. 168' },
  { k: 'zeppVo2', label: 'VO2max dari jam (Zepp)', unit: '', hint: 'Opsional, hanya sebagai pembanding.', ph: 'mis. 48' },
]

export function PhysioSheet({ open, onClose, settings, runs }: { open: boolean; onClose: () => void; settings: PhysioSettings; runs: readonly Run[] }) {
  return (
    <BottomSheet open={open} title="Profil HR & VO2max" onClose={onClose}>
      {open && <PhysioFormView settings={settings} runs={runs} onDone={onClose} />}
    </BottomSheet>
  )
}

function PhysioFormView({ settings, runs, onDone }: { settings: PhysioSettings; runs: readonly Run[]; onDone: () => void }) {
  const [f, setF] = useState<PhysioForm>(() => toPhysioForm(settings))
  const [from, setFrom] = useState(settings.lthrFrom)
  const [errors, setErrors] = useState<Partial<Record<keyof PhysioForm, string>>>({})
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState(false)
  // kandidat tes: lari ber-HR dengan ≥ 30 menit bergerak, terbaru dulu
  const candidates = useMemo(
    () =>
      runs
        .filter((r) => r.stream.hr && (r.activity.movingSec ?? 0) >= 30 * 60)
        .sort((a, b) => b.activity.date.localeCompare(a.activity.date))
        .slice(0, 15)
        .map((r) => ({ r, res: lthrFromTest(r.stream) })),
    [runs],
  )

  const save = async () => {
    const res = validatePhysioForm(f, from)
    setErrors(res.errors)
    if (!res.value) return
    setBusy(true)
    await setSetting(getDb(), PHYSIO_KEY, res.value)
    setBusy(false)
    onDone()
  }

  return (
    <form
      className="space-y-4"
      data-physio-form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <p className="text-xs text-ink-3">Semua opsional. Tersimpan hanya di HP ini.</p>
      {FIELDS.map(({ k, label, unit, hint, ph }) => (
        <label key={k} className="block">
          <span className="text-sm font-medium text-ink">{label}</span>
          <div className="mt-1.5 flex items-center gap-2">
            <input
              inputMode={k === 'zeppVo2' ? 'decimal' : 'numeric'}
              value={f[k]}
              onChange={(e) => {
                setF((x) => ({ ...x, [k]: e.target.value }))
                if (k === 'lthr') setFrom(null)
              }}
              placeholder={ph}
              className="h-10 w-24 rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
              data-physio-input={k}
              aria-invalid={!!errors[k]}
            />
            {unit && <span className="text-sm text-ink-3">{unit}</span>}
            {k === 'lthr' && from && (
              <span className="text-xs text-ink-2" data-lthr-from>
                dari tes {dd(from.date)}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-ink-3">{hint}</p>
          {errors[k] && <p className="mt-1 text-xs text-bad">{errors[k]}</p>}
          {k === 'lthr' && (
            <div className="mt-2">
              <button type="button" onClick={() => setPick((p) => !p)} className="text-xs font-medium text-volt" data-lthr-test-open>
                {pick ? 'Tutup daftar' : 'Dari tes 30 menit →'}
              </button>
              {pick &&
                (candidates.length ? (
                  <ul className="mt-2 divide-y divide-line rounded-xl border border-line" data-lthr-candidates>
                    {candidates.map(({ r, res }) => (
                      <li key={r.activity.id}>
                        <button
                          type="button"
                          disabled={!res}
                          onClick={() => {
                            if (!res) return
                            setF((x) => ({ ...x, lthr: String(res.lthr) }))
                            setFrom({ activityId: r.activity.id, date: r.activity.date })
                            setPick(false)
                          }}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs disabled:opacity-50"
                          data-lthr-candidate={r.activity.id}
                        >
                          <span className="min-w-0 truncate text-ink-2">
                            {dd(r.activity.date)} · {r.activity.name}
                          </span>
                          <span className="shrink-0 tabular-nums text-ink">{res ? `${res.lthr} bpm · ${formatPace(res.paceSec)}/km` : 'HR kurang lengkap'}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-ink-3">Belum ada lari ber-HR ≥ 30 menit dengan rekaman GPX.</p>
                ))}
              {pick && <p className="mt-1 text-[11px] text-ink-3">Pilih hanya lari yang memang dilakukan sebagai tes 30 menit (usaha rata, maksimal). Lari biasa akan memberi LTHR terlalu rendah.</p>}
            </div>
          )}
        </label>
      ))}
      <button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-volt text-sm font-semibold text-volt-ink disabled:opacity-60" data-physio-save>
        Simpan
      </button>
    </form>
  )
}
