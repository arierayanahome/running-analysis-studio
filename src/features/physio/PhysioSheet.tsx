import { useMemo, useState } from 'react'
import { useToday } from '../../lib/today'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { formatPace } from '../../modules/journal'
import { lthrFromTest, PHYSIO_KEY, recordWatch, seedLog, snapOf, toPhysioForm, validatePhysioForm, type LtSource, type PhysioForm, type PhysioSettings } from '../../modules/physio'
import { getDb, setSetting } from '../../modules/storage'
import type { Activity, ActivityStream, RunType } from '../../modules/storage/types'
import { dd } from '../../components/ui/confTone'

type Run = { activity: Activity; type: RunType | null; stream: ActivityStream }

const FIELDS: { k: keyof PhysioForm; label: string; unit: string; hint: string; ph: string }[] = [
  { k: 'maxHr', label: 'HR maksimal', unit: 'bpm', hint: 'Dari jam (Zepp/Garmin/…) atau tes/lomba yang benar-benar maksimal.', ph: 'mis. 186' },
  { k: 'restHr', label: 'HR istirahat', unit: 'bpm', hint: 'Dari jam, atau pagi hari setelah bangun sebelum turun dari kasur (rata-rata beberapa hari).', ph: 'mis. 52' },
  { k: 'zeppVo2', label: 'VO2max dari jam (Zepp)', unit: '', hint: 'Opsional, hanya sebagai pembanding.', ph: 'mis. 48' },
]

interface AppVals {
  /** angka analisa app, dipakai bila isian dikosongkan */
  maxApp?: number | null
  maxFromAge?: boolean
  restApp?: number | null
  zonesAuto?: readonly number[] | null
}

export function PhysioSheet({ open, onClose, settings, runs, ...app }: { open: boolean; onClose: () => void; settings: PhysioSettings; runs: readonly Run[] } & AppVals) {
  return (
    <BottomSheet open={open} title="Profil HR & VO2max" onClose={onClose}>
      {open && <PhysioFormView settings={settings} runs={runs} onDone={onClose} {...app} />}
    </BottomSheet>
  )
}

const ZK = ['z2', 'z3', 'z4', 'z5'] as const

function PhysioFormView({ settings, runs, onDone, maxApp = null, maxFromAge = false, restApp = null, zonesAuto = null }: { settings: PhysioSettings; runs: readonly Run[]; onDone: () => void } & AppVals) {
  const [f, setF] = useState<PhysioForm>(() => toPhysioForm(settings))
  const [from, setFrom] = useState(settings.lthrFrom)
  const [errors, setErrors] = useState<Partial<Record<keyof PhysioForm, string>>>({})
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState(false)
  const [src, setSrc] = useState<LtSource>(settings.ltSource ?? 'zepp')
  const today = useToday()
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
    const res = validatePhysioForm(f, from, src, today)
    setErrors(res.errors)
    if (!res.value) return
    setBusy(true)
    // 15M: angka jam yang berubah dicatat bertanggal (riwayat), angka terbaru tetap dipakai untuk zona
    const mk = () => crypto.randomUUID()
    const watchLog = recordWatch(settings.watchLog ?? seedLog(settings, today, mk), snapOf(res.value), today, mk)
    await setSetting(getDb(), PHYSIO_KEY, { ...res.value, watchLog })
    setBusy(false)
    onDone()
  }

  return (
    <form
      className="space-y-3"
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
              }}
              placeholder={ph}
              className="h-10 w-24 rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
              data-physio-input={k}
              aria-invalid={!!errors[k]}
            />
            {unit && <span className="text-sm text-ink-3">{unit}</span>}
          </div>
          <p className="mt-1 text-[11px] text-ink-3">{hint}</p>
          {(k === 'maxHr' || k === 'restHr') && (
            <p className="mt-0.5 text-[11px] text-ink-3" data-physio-app-hint={k}>
              {(k === 'maxHr' ? maxApp : restApp) !== null
                ? `Kosongkan → pakai analisa app: ${k === 'maxHr' ? maxApp : restApp} bpm${k === 'maxHr' ? (maxFromAge ? ' (perkiraan dari umur)' : ' (dari rekaman lari)') : ' (median RHR check-in)'}.`
                : k === 'maxHr'
                  ? 'Kosongkan → app memakai HR tertinggi yang tercatat saat lari.'
                  : 'Kosongkan → app memakai median RHR pagi dari check-in harian (belum ada).'}
            </p>
          )}
          {errors[k] && <p className="mt-1 text-xs text-bad">{errors[k]}</p>}
        </label>
      ))}
      <section className="rounded-xl border border-line p-3" data-lthr-app>
        <p className="text-sm font-medium text-ink">LTHR analisa app</p>
        <p className="mt-1 text-xs text-ink-2" data-lthr-app-value>
          {from && f.lthr ? (
            <>
              <span className="font-semibold tabular-nums text-ink">{f.lthr} bpm</span> <span data-lthr-from>· dari tes {dd(from.date)}</span>
            </>
          ) : (
            'Dihitung otomatis dari rekaman lari — tidak bisa diketik.'
          )}
        </p>
        <p className="mt-1 text-[11px] text-ink-3">Hasil analisa app, bukan isian. Angka dari Zepp isi di bagian bawah.</p>
        {errors.lthr && <p className="mt-1 text-xs text-bad">{errors.lthr}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-4">
          <button type="button" onClick={() => setPick((p) => !p)} className="text-xs font-medium text-volt" data-lthr-test-open>
            {pick ? 'Tutup daftar' : 'Dari tes 30 menit →'}
          </button>
          {from && (
            <button
              type="button"
              onClick={() => {
                setFrom(null)
                setF((x) => ({ ...x, lthr: '' }))
              }}
              className="text-xs font-medium text-ink-2"
              data-lthr-reset
            >
              Kembali otomatis
            </button>
          )}
        </div>
        <div>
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
      </section>
      <fieldset className="space-y-2.5 rounded-xl border border-line p-3" data-zepp-lt-form>
        <legend className="px-1 text-sm font-medium text-ink">Ambang laktat dari jam (Zepp/Garmin/…)</legend>
        <p className="text-[11px] text-ink-3">Salin dari aplikasi jam (Ambang laktat / LTHR). Dipakai sebagai pembanding hasil analisa app.</p>
        <div className="flex flex-wrap gap-3">
          <label className="block">
            <span className="block text-xs text-ink-2">HR</span>
            <div className="mt-1 flex items-center gap-1.5">
              <input
                inputMode="numeric"
                value={f.zeppLtHr}
                onChange={(e) => setF((x) => ({ ...x, zeppLtHr: e.target.value }))}
                placeholder="mis. 168"
                className="h-10 w-24 rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
                data-physio-input="zeppLtHr"
                aria-invalid={!!errors.zeppLtHr}
              />
              <span className="text-sm text-ink-3">bpm</span>
            </div>
          </label>
          <label className="block">
            <span className="block text-xs text-ink-2">Pace</span>
            <div className="mt-1 flex items-center gap-1.5">
              <input
                inputMode="text"
                value={f.zeppLtPace}
                onChange={(e) => setF((x) => ({ ...x, zeppLtPace: e.target.value }))}
                placeholder="5:45"
                className="h-10 w-20 rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
                data-physio-input="zeppLtPace"
                aria-invalid={!!errors.zeppLtPace}
              />
              <span className="text-sm text-ink-3">/km</span>
            </div>
          </label>
          <label className="block">
            <span className="block text-xs text-ink-2">Tanggal (opsional)</span>
            <input
              type="date"
              value={f.zeppLtDate}
              max={today}
              onChange={(e) => setF((x) => ({ ...x, zeppLtDate: e.target.value }))}
              className="mt-1 h-10 rounded-lg border border-line bg-surface-2 px-2 text-sm text-ink"
              data-physio-input="zeppLtDate"
              aria-invalid={!!errors.zeppLtDate}
            />
          </label>
        </div>
        {(['zeppLtHr', 'zeppLtPace', 'zeppLtDate'] as const).map((k) => errors[k] && <p key={k} className="text-xs text-bad">{errors[k]}</p>)}
        <div role="radiogroup" aria-label="LTHR untuk zona HR" className="space-y-1" data-lt-source-form>
          <p className="text-xs text-ink-2">Dipakai untuk zona HR</p>
          <div className="flex gap-2">
            {(['zepp', 'app'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={src === k}
                onClick={() => setSrc(k)}
                className={`h-9 rounded-full border px-3 text-xs font-medium ${src === k ? 'border-volt bg-volt/15 text-volt' : 'border-line text-ink-2'}`}
                data-lt-source-form-opt={k}
              >
                {k === 'zepp' ? 'Zepp' : 'Analisa app'}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-ink-3">Bila pilihan ini belum punya angka, app memakai yang tersedia.</p>
        </div>
      </fieldset>
      <fieldset className="space-y-2.5 rounded-xl border border-line p-3" data-zones-manual-form>
        <legend className="px-1 text-sm font-medium text-ink">Zona HR dari jam (opsional)</legend>
        <p className="text-[11px] text-ink-3">
          Isi batas bawah Z2–Z5 persis seperti di aplikasi jam. Bila diisi, zona ini yang dipakai di semua kartu. Kosongkan semua untuk memakai hitungan app
          {zonesAuto ? ` (sekarang ${zonesAuto.join(' / ')})` : ''}.
        </p>
        <div className="grid grid-cols-4 gap-2">
          {ZK.map((k, i) => (
            <label key={k} className="block">
              <span className="block text-xs text-ink-2">Z{i + 2} mulai</span>
              <input
                inputMode="numeric"
                value={f[k]}
                onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))}
                placeholder={zonesAuto?.[i] ? String(zonesAuto[i]) : '—'}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-2 px-2 text-sm text-ink"
                data-physio-input={k}
                aria-invalid={!!errors.z2}
              />
            </label>
          ))}
        </div>
        <p className="text-[11px] text-ink-3">Z1 = di bawah batas Z2. Satuan bpm.</p>
        {errors.z2 && (
          <p className="text-xs text-bad" data-zones-manual-error>
            {errors.z2}
          </p>
        )}
        {ZK.some((k) => f[k]) && (
          <button type="button" onClick={() => setF((x) => ({ ...x, z2: '', z3: '', z4: '', z5: '' }))} className="text-xs font-medium text-ink-2" data-zones-manual-clear>
            Kosongkan zona → pakai hitungan app
          </button>
        )}
      </fieldset>
      <button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-volt text-sm font-semibold text-volt-ink disabled:opacity-60" data-physio-save>
        Simpan
      </button>
    </form>
  )
}
