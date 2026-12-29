import { appDate } from '../../lib/tz'
import { Minus, Pause, Play, Plus, Timer, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { FoldCard } from '../../components/ui/FoldCard'
import { cn } from '../../lib/cn'
import { AUTO_STOP, BPM_MAX, BPM_MIN, cadenceReference, clampBpm, ENGINE_LABEL, SOUND_LABEL, type Accent, type Engine, type MetroSettings, type Sound } from '../../modules/metronome'
import { getDb, useLiveQuery } from '../../modules/storage'
import { metroDebug, readMetro, start, stop, update, useMetroState } from './engine'
import { allStreams } from '../../modules/streams/repo'

if (typeof window !== 'undefined') (window as unknown as { __metro: typeof metroDebug }).__metro = metroDebug

const localToday = () => appDate(Date.now())
const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function Seg<T extends string | number>({ items, value, onChange, name }: { items: { v: T; label: string }[]; value: T; onChange: (v: T) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex rounded-xl border border-line bg-surface-2 p-0.5" data-metro-seg={name}>
      {items.map((it) => (
        <button
          key={String(it.v)}
          type="button"
          role="radio"
          aria-checked={it.v === value}
          onClick={() => onChange(it.v)}
          data-value={it.v}
          className={cn('h-9 flex-1 rounded-lg text-xs font-medium', it.v === value ? 'bg-volt text-volt-ink' : 'text-ink-2')}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}

/** Latihan › Metronom (9E): ketukan cadence lewat speaker/headphone yang tersambung. */
export function MetronomePanel() {
  const [s, setS] = useState<MetroSettings>(readMetro)
  const st = useMetroState()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!st.running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [st.running])

  const refQ = useLiveQuery(async () => {
    const db = getDb()
    const [acts, streams] = await Promise.all([db.activities.toArray(), allStreams(db)])
    const date = new Map(acts.map((a) => [a.id, a.date]))
    return cadenceReference(
      streams.flatMap((x) => (date.has(x.activityId) ? [{ date: date.get(x.activityId)!, stream: x }] : [])),
      localToday(),
    )
  }, [])
  const ref = refQ.status === 'loading' ? undefined : (refQ.data ?? null)

  const change = (p: Partial<MetroSettings>) => {
    const next = { ...s, ...p }
    setS(next)
    void update(next)
  }
  const bump = (d: number) => change({ bpm: clampBpm(s.bpm + d) })
  const elapsed = st.running && st.startedAt ? Math.max(0, now - st.startedAt) : 0
  const left = st.running && st.stopAt ? Math.max(0, st.stopAt - now) : null

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-label="Kurangi 5" onClick={() => bump(-5)} className="h-12 w-11 shrink-0 rounded-xl border border-line bg-surface-2 text-sm font-semibold text-ink" data-metro-bump="-5">
            −5
          </button>
          <button type="button" aria-label="Kurangi 1" onClick={() => bump(-1)} className="grid h-12 w-11 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-ink" data-metro-bump="-1">
            <Minus size={18} aria-hidden />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <p className="text-5xl font-bold tabular-nums text-ink" data-metro-bpm={s.bpm} aria-live="polite">
              {s.bpm}
            </p>
            <p className="text-xs text-ink-3">langkah/menit</p>
          </div>
          <button type="button" aria-label="Tambah 1" onClick={() => bump(1)} className="grid h-12 w-11 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-ink" data-metro-bump="1">
            <Plus size={18} aria-hidden />
          </button>
          <button type="button" aria-label="Tambah 5" onClick={() => bump(5)} className="h-12 w-11 shrink-0 rounded-xl border border-line bg-surface-2 text-sm font-semibold text-ink" data-metro-bump="5">
            +5
          </button>
        </div>
        <input
          type="range"
          min={BPM_MIN}
          max={BPM_MAX}
          value={s.bpm}
          onChange={(e) => change({ bpm: clampBpm(Number(e.target.value)) })}
          aria-label="Cadence"
          className="mt-3 w-full accent-[var(--color-volt)]"
          data-metro-slider
        />
        <div className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-xs text-ink-2" data-metro-ref={ref ? ref.spm : 'none'}>
          {ref === undefined ? (
            'Memuat cadence…'
          ) : ref ? (
            <div className="space-y-1.5">
              <p>
                Rata-rata 4 minggu: <b className="text-ink">{ref.spm} spm</b> (dari {ref.runs} lari GPX)
              </p>
              <div className="grid grid-cols-3 gap-1.5">
              <button type="button" onClick={() => change({ bpm: ref.spm })} className="rounded-lg border border-line px-2 py-1 text-ink" data-metro-preset="same">
                {ref.spm}
              </button>
              <button type="button" onClick={() => change({ bpm: ref.plus3 })} className="rounded-lg border border-line px-2 py-1 text-ink" data-metro-preset="3">
                +3% · {ref.plus3}
              </button>
              <button type="button" onClick={() => change({ bpm: ref.plus5 })} className="rounded-lg border border-line px-2 py-1 text-ink" data-metro-preset="5">
                +5% · {ref.plus5}
              </button>
              </div>
            </div>
          ) : (
            <span>Rata-rata cadence 4 minggu: — (butuh ≥ 3 lari GPX dengan data cadence).</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => (st.running ? stop('manual') : void start(s))}
          className={cn('mt-3 inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-semibold', st.running ? 'border border-line-strong bg-surface-2 text-ink' : 'bg-volt text-volt-ink')}
          data-metro-toggle={st.running ? 'running' : 'stopped'}
        >
          {st.running ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}
          {st.running ? 'Stop' : 'Mulai'}
        </button>
        <p className="mt-2 text-center text-xs text-ink-3" role="status" data-metro-status={st.running ? 'running' : st.ended ?? 'idle'}>
          {st.running
            ? `Berbunyi ${clock(elapsed)}${left !== null ? ` · berhenti dalam ${clock(left)}` : ''}`
            : st.ended === 'auto'
              ? 'Berhenti otomatis sesuai pengatur waktu.'
              : 'Suara keluar ke speaker atau headphone Bluetooth yang sedang tersambung.'}
        </p>
        {st.error && (
          <p role="alert" className="mt-2 rounded-lg bg-bad/10 p-2 text-xs text-bad">
            {st.error}
          </p>
        )}
      </Card>

      {/* 14W: setelan biasanya diatur sekali → dilipat, ringkasannya di judul */}
      <FoldCard title="Suara" icon={<Volume2 size={14} aria-hidden />} hint={`${SOUND_LABEL[s.sound]} · aksen ${s.accent ? `tiap ${s.accent}` : 'mati'} · ${Math.round(s.volume * 100)}%`} data-metro-fold="sound">
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-xs text-ink-2">Aksen (ketukan pertama lebih nyaring)</p>
            <Seg<Accent> name="aksen" value={s.accent} onChange={(v) => change({ accent: v })} items={[{ v: 0, label: 'Mati' }, { v: 2, label: 'Tiap 2' }, { v: 4, label: 'Tiap 4' }]} />
          </div>
          <div>
            <p className="mb-1 text-xs text-ink-2">Bunyi</p>
            <Seg<Sound> name="bunyi" value={s.sound} onChange={(v) => change({ sound: v })} items={(['click', 'beep', 'wood'] as Sound[]).map((v) => ({ v, label: SOUND_LABEL[v] }))} />
          </div>
          <label className="block">
            <span className="mb-1 block text-xs text-ink-2">Volume {Math.round(s.volume * 100)}%</span>
            <input type="range" min={0} max={100} value={Math.round(s.volume * 100)} onChange={(e) => change({ volume: Number(e.target.value) / 100 })} className="w-full accent-[var(--color-volt)]" data-metro-volume />
          </label>
        </div>
      </FoldCard>

      <FoldCard title="Saat lari" icon={<Timer size={14} aria-hidden />} hint={`berhenti ${s.autoStopMin ? `${s.autoStopMin}′` : 'mati'} · ${ENGINE_LABEL[s.engine].toLowerCase()}`} data-metro-fold="run">
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-xs text-ink-2">Berhenti otomatis</p>
            <Seg name="berhenti" value={s.autoStopMin} onChange={(v) => change({ autoStopMin: v })} items={AUTO_STOP.map((v) => ({ v, label: v ? `${v}′` : 'Mati' }))} />
          </div>
          <div>
            <p className="mb-1 text-xs text-ink-2">Mode suara</p>
            <Seg<Engine> name="mode" value={s.engine} onChange={(v) => change({ engine: v })} items={(['webaudio', 'media'] as Engine[]).map((v) => ({ v, label: ENGINE_LABEL[v] }))} />
            <p className="mt-1 text-[11px] text-ink-3" data-metro-engine-hint>
              {s.engine === 'webaudio'
                ? 'Bercampur dengan musik. Bila suara berhenti saat layar mati, coba "Kontrol notifikasi" atau nyalakan "Layar tetap nyala".'
                : 'Muncul di notifikasi & layar kunci (play/stop). Di Android, musik dari aplikasi lain bisa ikut terjeda.'}
            </p>
          </div>
          <label className="flex items-start gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={s.wakeLock} onChange={(e) => change({ wakeLock: e.target.checked })} className="mt-0.5 size-4 accent-[var(--color-volt)]" data-metro-wake />
            <span>
              Layar tetap nyala saat berbunyi <span className="text-ink-3">(lebih boros baterai)</span>
            </span>
          </label>
        </div>
      </FoldCard>
      <p className="px-1 text-[11px] text-ink-3">Perilaku saat layar mati dan bersama musik tergantung HP & versi Chrome — belum diuji di perangkat Android nyata.</p>
    </div>
  )
}
