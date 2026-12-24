/**
 * Latihan › Form (v0.10.50): animasi form lari tampak belakang (kiri) & tampak samping (kanan), sinkron per langkah.
 * Pilih model lewat dropdown; animasi berjalan terus (normal / lambat), bisa dijeda, dan ada mode "Contoh salah".
 * Figur garis dihitung dari model gerak (modules/runform), offline, warna tema. Kaki & lengan kiri berwarna volt.
 */
import { Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { formatPace } from '../../modules/journal'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { RunFormModel } from '../../modules/runform'
import { cadenceNote, COMPARE_WEEKS, formActuals, MODEL_BANDS, type FormActual, FAULT_NOTES, modelById, modelStats, poseAt, RUN_FORM_MODELS, type ArmPose, type Limb, type RunFormModelId, type RunPose, type Vec3 } from '../../modules/runform'

const KEY = 'rt40-runform-model'
const SPEEDS = [1, 0.5, 0.25] as const
type Speed = (typeof SPEEDS)[number]
/** skala: unit SVG per meter */
const S = 45
const GROUND = 93
const SIDE_HIP_X = 46

const bandLabel = (id: RunFormModelId) => {
  const [lo, hi] = MODEL_BANDS[id]
  return lo === 0 ? `lebih cepat dari ${formatPace(hi)}/km` : hi >= 720 ? `${formatPace(lo)}/km atau lebih lambat` : `${formatPace(lo)}–${formatPace(hi - 1)}/km`
}

/** v0.10.54: angka model vs lari sendiri (GPX 8 minggu, di rentang pace model ini). */
function YouVsModel({ m, stats, actual, loading }: { m: RunFormModel; stats: ReturnType<typeof modelStats>; actual: FormActual | null; loading: boolean }) {
  if (loading) return null
  const has = actual !== null && actual.cadence !== null && actual.stepM !== null
  const diff = (a: number, b: number, unit: string, dec = 0) => {
    const d = a - b
    if (Math.abs(d) < (dec ? 0.005 : 0.5)) return 'sama'
    return `${d > 0 ? '+' : '−'}${Math.abs(d).toLocaleString('id-ID', { maximumFractionDigits: dec, minimumFractionDigits: dec })}${unit}`
  }
  return (
    <div className="mt-3 rounded-xl border border-line bg-surface-2 p-2.5" data-form-you={has ? 'data' : 'empty'}>
      <p className="text-xs font-semibold text-ink">Lari kamu di pace ini</p>
      <p className="text-[11px] text-ink-3">{bandLabel(m.id)} · {COMPARE_WEEKS} minggu terakhir</p>
      {has ? (
        <>
          <table className="mt-2 w-full text-xs tabular-nums">
            <thead>
              <tr className="text-[10px] text-ink-3">
                <th className="text-left font-normal" />
                <th className="text-right font-normal">Model</th>
                <th className="text-right font-normal">Kamu</th>
                <th className="text-right font-normal">Selisih</th>
              </tr>
            </thead>
            <tbody className="text-ink">
              <tr data-form-you-cad={actual!.cadence}>
                <td className="py-0.5 text-ink-2">Cadence</td>
                <td className="text-right">{stats.cadence}</td>
                <td className="text-right font-semibold">{actual!.cadence}</td>
                <td className="text-right text-ink-2">{diff(actual!.cadence!, stats.cadence, '')}</td>
              </tr>
              <tr data-form-you-step={actual!.stepM}>
                <td className="py-0.5 text-ink-2">Langkah</td>
                <td className="text-right">{stats.stepM.toLocaleString('id-ID')} m</td>
                <td className="text-right font-semibold">{actual!.stepM!.toLocaleString('id-ID', { minimumFractionDigits: 2 })} m</td>
                <td className="text-right text-ink-2">{diff(actual!.stepM!, stats.stepM, ' m', 2)}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-ink-2">Napak</td>
                <td className="text-right">{stats.contactMs} ms</td>
                <td className="text-right text-ink-3" colSpan={2}>tidak ada di GPX</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-ink-2" data-form-you-note>{cadenceNote(stats.cadence, actual!.cadence!)}</p>
          <p className="mt-1 text-[10px] text-ink-3">
            Dari {Math.round(actual!.sec / 60)} menit di {actual!.runs} lari (median). Panjang langkah dihitung dari pace ÷ cadence. Waktu napak & pantulan butuh sensor khusus, tidak tercatat di GPX.
          </p>
        </>
      ) : (
        <p className="mt-1.5 text-xs text-ink-2" data-form-you-empty>
          {actual && actual.sec > 0 ? `Baru ${Math.max(1, Math.round(actual.sec / 60))} menit data di pace ini — perlu minimal 3 menit.` : 'Belum ada rekaman GPX dengan cadence di pace ini.'} Import GPX dari jam (Zepp/Strava) untuk membandingkan.
        </p>
      )}
    </div>
  )
}

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const readModel = (): RunFormModelId => {
  try {
    const v = localStorage.getItem(KEY)
    return RUN_FORM_MODELS.some((m) => m.id === v) ? (v as RunFormModelId) : 'pace-5-6'
  } catch {
    return 'pace-5-6'
  }
}

type Proj = (v: Vec3) => [number, number]
const side: Proj = (v) => [SIDE_HIP_X + v.x * S, GROUND - v.y * S]
const rear: Proj = (v) => [50 + v.z * S * 1.2, GROUND - v.y * S]

function Seg({ a, b, p, w = 3.2, o }: { a: Vec3; b: Vec3; p: Proj; w?: number; o?: number }) {
  const [x1, y1] = p(a)
  const [x2, y2] = p(b)
  return <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={w} strokeOpacity={o} />
}
function LegLines({ l, p, o }: { l: Limb; p: Proj; o?: number }) {
  return (
    <>
      <Seg a={l.hip} b={l.knee} p={p} o={o} />
      <Seg a={l.knee} b={l.ankle} p={p} o={o} />
      <Seg a={l.ankle} b={l.toe} p={p} w={2.6} o={o} />
    </>
  )
}
/** tampak belakang: sol sepatu terlihat saat tumit naik (kaki di udara) */
function Sole({ l, show }: { l: Limb; show: boolean }) {
  if (!show) return null
  const [x, y] = rear(l.ankle)
  return <line x1={x - 2.4} y1={y + 1.2} x2={x + 2.4} y2={y + 1.2} strokeWidth="2.2" />
}
function ArmLines({ a, p, o }: { a: ArmPose; p: Proj; o?: number }) {
  return (
    <>
      <Seg a={a.shoulder} b={a.elbow} p={p} w={2.6} o={o} />
      <Seg a={a.elbow} b={a.hand} p={p} w={2.6} o={o} />
    </>
  )
}

/** Tampak samping: pelari menghadap kanan; sisi kiri pelari (dekat penonton) volt, sisi kanan pudar. */
function SideView({ pose }: { pose: RunPose }) {
  const [hx, hy] = side(pose.head)
  const tick = 0.5 * S
  const off = -((pose.groundShift * S) % tick)
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" data-form-view="side" role="img" aria-label="Tampak samping">
      <line x1="0" y1={GROUND + 0.6} x2="100" y2={GROUND + 0.6} className="stroke-line" strokeWidth="1.2" />
      {Array.from({ length: 6 }, (_, i) => (
        <line key={i} x1={off + i * tick} y1={GROUND + 2.5} x2={off + i * tick + 4} y2={GROUND + 2.5} className="stroke-line" strokeWidth="1.2" />
      ))}
      <g strokeLinecap="round" fill="none">
        <g className="stroke-ink-2">
          <ArmLines a={pose.rightArm} p={side} o={0.45} />
          <LegLines l={pose.right} p={side} o={0.45} />
        </g>
        <g className="stroke-ink">
          <Seg a={pose.pelvis} b={pose.neck} p={side} w={3.6} />
          <Seg a={pose.neck} b={pose.head} p={side} w={2.4} />
        </g>
        <g className="stroke-volt">
          <LegLines l={pose.left} p={side} />
          <ArmLines a={pose.leftArm} p={side} />
        </g>
      </g>
      <circle cx={hx} cy={hy} r={0.11 * S * 0.9} className="fill-ink" />
    </svg>
  )
}

/** Tampak belakang: kiri gambar = kiri pelari (volt). Garis tengah putus-putus di tanah; jejak kaki yang napak. */
function RearView({ pose }: { pose: RunPose }) {
  const [hx, hy] = rear(pose.head)
  const hipL = rear(pose.left.hip)
  const hipR = rear(pose.right.hip)
  const shL = rear(pose.leftArm.shoulder)
  const shR = rear(pose.rightArm.shoulder)
  const foot = (l: Limb) => {
    const [x] = rear(l.ankle)
    return <ellipse cx={x} cy={GROUND + 0.6} rx="2.6" ry="0.9" className="fill-line" />
  }
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" data-form-view="rear" role="img" aria-label="Tampak belakang">
      <line x1="10" y1={GROUND + 0.6} x2="90" y2={GROUND + 0.6} className="stroke-line" strokeWidth="1.2" />
      <line x1="50" y1={GROUND - 6} x2="50" y2={GROUND + 5} className="stroke-ink-3" strokeWidth="0.6" strokeDasharray="1.2 1.2" />
      {pose.stance.left && foot(pose.left)}
      {pose.stance.right && foot(pose.right)}
      <g strokeLinecap="round" fill="none">
        <g className="stroke-ink">
          <line x1={hipL[0]} y1={hipL[1]} x2={hipR[0]} y2={hipR[1]} strokeWidth="3.4" />
          <line x1={shL[0]} y1={shL[1]} x2={shR[0]} y2={shR[1]} strokeWidth="3.4" />
          <line x1={(hipL[0] + hipR[0]) / 2} y1={(hipL[1] + hipR[1]) / 2} x2={(shL[0] + shR[0]) / 2} y2={(shL[1] + shR[1]) / 2} strokeWidth="3.6" />
          <Seg a={pose.neck} b={pose.head} p={rear} w={2.4} />
        </g>
        <g className="stroke-ink-2">
          <LegLines l={pose.right} p={rear} />
          <Sole l={pose.right} show={!pose.stance.right} />
          <ArmLines a={pose.rightArm} p={rear} />
        </g>
        <g className="stroke-volt">
          <LegLines l={pose.left} p={rear} />
          <Sole l={pose.left} show={!pose.stance.left} />
          <ArmLines a={pose.leftArm} p={rear} />
        </g>
      </g>
      <circle cx={hx} cy={hy} r={0.11 * S * 0.9} className="fill-ink" />
    </svg>
  )
}

export function RunFormPanel() {
  const [id, setId] = useState<RunFormModelId>(readModel)
  const [speed, setSpeed] = useState<Speed>(1)
  const [playing, setPlaying] = useState(() => !reduced())
  const [faults, setFaults] = useState(false)
  const [phase, setPhase] = useState(0.12)
  const m = modelById(id)
  const stats = modelStats(m)
  const actuals = useLiveQuery(async () => {
    const now = Date.now()
    const since = now - COMPARE_WEEKS * 7 * 86_400_000
    return formActuals(await getDb().activityStreams.where('startTime').aboveOrEqual(since).toArray(), now)
  }, [])
  const cycleSec = 120 / m.cadence / speed

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last: number | null = null
    const step = (t: number) => {
      if (last !== null) {
        const dt = Math.min(0.1, (t - last) / 1000)
        setPhase((p) => (p + dt / cycleSec) % 1)
      }
      last = t
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, cycleSec])

  const pick = (v: RunFormModelId) => {
    setId(v)
    try {
      localStorage.setItem(KEY, v)
    } catch {
      /* hanya sesi ini */
    }
  }
  const pose = poseAt(m, phase, faults)

  return (
    <div className="space-y-3" data-run-form={id} data-form-faults={faults ? '1' : '0'} data-form-speed={speed} data-form-playing={playing ? '1' : '0'}>
      <Card>
        <label className="block text-xs font-medium text-ink-2" htmlFor="run-form-model">
          Model
        </label>
        <select id="run-form-model" value={id} onChange={(e) => pick(e.target.value as RunFormModelId)} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-ink" data-form-select>
          {RUN_FORM_MODELS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>

        <div className="mt-3 grid grid-cols-2 gap-2" data-form-phase={phase.toFixed(3)}>
          <figure className="rounded-xl bg-surface-2 p-1.5">
            <div className="aspect-square">
              <RearView pose={pose} />
            </div>
            <figcaption className="text-center text-[11px] text-ink-2">Tampak belakang</figcaption>
          </figure>
          <figure className="rounded-xl bg-surface-2 p-1.5">
            <div className="aspect-square">
              <SideView pose={pose} />
            </div>
            <figcaption className="text-center text-[11px] text-ink-2">Tampak samping</figcaption>
          </figure>
        </div>
        <p className="mt-1.5 text-center text-[10px] text-ink-3">
          <span className="font-semibold text-volt">Hijau</span> = kaki & lengan kiri, abu = kanan
        </p>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying((v) => !v)}
            aria-label={playing ? 'Jeda animasi' : 'Putar animasi'}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-volt text-volt-ink"
            data-form-play
          >
            {playing ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
          </button>
          <div role="radiogroup" aria-label="Kecepatan animasi" className="flex flex-1 rounded-xl bg-surface-2 p-0.5">
            {SPEEDS.map((v) => (
              <button key={v} type="button" role="radio" aria-checked={speed === v} onClick={() => setSpeed(v)} className={`h-9 flex-1 rounded-lg text-xs font-medium ${speed === v ? 'bg-surface text-ink' : 'text-ink-2'}`} data-form-speed-opt={v}>
                {v === 1 ? 'Normal' : `${v.toLocaleString('id-ID')}×`}
              </button>
            ))}
          </div>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={faults} onChange={(e) => setFaults(e.target.checked)} className="size-4 accent-[var(--color-bad)]" data-form-faults-toggle />
          Tampilkan contoh salah
        </label>
      </Card>

      <Card title={m.label}>
        <dl className="grid grid-cols-4 gap-1 text-center" data-form-stats={`${stats.cadence}|${stats.stepM}|${stats.contactMs}|${stats.vertOscCm}`}>
          {[
            ['Pace', `${formatPace(m.paceSec)}`],
            ['Cadence', `${stats.cadence}`],
            ['Langkah', `${stats.stepM.toLocaleString('id-ID')} m`],
            ['Napak', `${stats.contactMs} ms`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[10px] text-ink-3">{k}</dt>
              <dd className="text-sm font-semibold tabular-nums text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <YouVsModel m={m} stats={stats} actual={actuals.status === 'ready' ? actuals.data[m.id] : null} loading={actuals.status === 'loading'} />
        {faults ? (
          <div className="mt-3 rounded-xl border border-bad/40 bg-bad/10 p-2.5" data-form-fault-notes>
            <p className="text-xs font-semibold text-bad">Contoh salah yang ditampilkan</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-2">Tampak samping</p>
            <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-2">
              {FAULT_NOTES.side.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <p className="mt-1.5 text-[11px] font-medium text-ink-2">Tampak belakang</p>
            <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-2">
              {FAULT_NOTES.rear.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-3 grid gap-3" data-form-cues>
            <div>
              <p className="text-[11px] font-medium text-ink-3">Tampak samping</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-2">
                {m.side.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[11px] font-medium text-ink-3">Tampak belakang</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-2">
                {m.rear.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <p className="mt-3 text-[10px] leading-snug text-ink-3">
          Pantulan ±{stats.vertOscCm} cm{stats.flight ? ' · ada fase melayang' : ''}. Angka = rentang umum pelari rekreasi, bukan patokan wajib — tinggi badan, kaki & pengalaman membuat tiap orang berbeda. Animasi
          normal = kecepatan langkah asli.
        </p>
      </Card>
    </div>
  )
}
