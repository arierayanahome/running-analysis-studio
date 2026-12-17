import { ChevronLeft, ChevronRight, TrendingUp } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { localDate } from '../../modules/activities'
import { formatPace } from '../../modules/journal'
import { formatDuration, getActivePlan, pacesFrom } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Activity, PlanWorkout, RunType } from '../../modules/storage/types'
import {
  buildMonthly,
  classifyRun,
  CONFIDENCE_LABEL,
  defaultMonth,
  LOAD_LABEL,
  paceReference,
  QUADRANT_LABEL,
  shiftMonth,
  type Confidence,
  type Finding,
  type MonthlyReport,
} from '../../modules/streams'

const todayIso = () => localDate(Date.now())
const hm = (sec: number) => {
  const m = Math.round(sec / 60)
  return m >= 60 ? `${Math.floor(m / 60)} jam ${m % 60} mnt` : `${m} mnt`
}
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const shortYm = (ym: string) => `${SHORT[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`

interface Data {
  activities: Activity[]
  types: Map<string, RunType>
  workouts: PlanWorkout[] | null
}

async function load(): Promise<Data> {
  const db = getDb()
  const [activities, plan, streams] = await Promise.all([db.activities.toArray(), getActivePlan(db), db.activityStreams.toArray()])
  const ref = paceReference(plan ? pacesFrom(plan.plan.start.ref) : null, activities, Date.now())
  const byId = new Map(streams.map((s) => [s.activityId, s]))
  const types = new Map<string, RunType>()
  activities.forEach((a) => {
    if (a.runType) types.set(a.id, a.runType.type)
    else if (byId.has(a.id)) types.set(a.id, classifyRun(byId.get(a.id)!, ref).type)
  })
  return { activities, types, workouts: plan?.workouts ?? null }
}

const TONE_DOT: Record<Finding['tone'], string> = { ok: 'bg-ok', warn: 'bg-warn', info: 'bg-line-strong' }
const CONF_TONE: Record<Confidence, string> = { high: 'border-ok/40 text-ok', medium: 'border-warn/40 text-warn', low: 'border-line text-ink-3' }
const LOAD_TONE = { down: 'text-ink-2', stable: 'text-ok', up: 'text-ok', spike: 'text-warn' } as const

/** Perkembangan bulanan: volume & risiko lonjakan, aerobic base, jarak sama, porsi intensitas. */
export function MonthlyCard() {
  const [today] = useState(todayIso)
  const q = useLiveQuery(load, [])
  const [picked, setPicked] = useState<string | null>(null)
  const data = q.status === 'ready' ? q.data : null
  const ym = picked ?? (data ? defaultMonth(data.activities, today) : today.slice(0, 7))
  const r = useMemo(() => (data ? buildMonthly({ activities: data.activities, types: data.types, ym, today, workouts: data.workouts }) : null), [data, ym, today])
  const thisMonth = today.slice(0, 7)

  return (
    <Card title="Perkembangan bulanan" icon={<TrendingUp size={14} aria-hidden />}>
      <div data-monthly={ym}>
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Bulan sebelumnya" onClick={() => setPicked(shiftMonth(ym, -1))} className="grid size-8 place-items-center rounded-lg text-ink-2">
            <ChevronLeft size={16} aria-hidden />
          </button>
          <p className="text-sm font-medium text-ink" data-monthly-label>
            {r?.label ?? '…'}
            {r?.partial && <span className="text-ink-3"> · berjalan</span>}
          </p>
          <button type="button" aria-label="Bulan berikutnya" disabled={ym >= thisMonth} onClick={() => setPicked(shiftMonth(ym, 1))} className="grid size-8 place-items-center rounded-lg text-ink-2 disabled:opacity-30">
            <ChevronRight size={16} aria-hidden />
          </button>
        </div>
        {!r ? <p className="py-4 text-center text-sm text-ink-3">Memuat…</p> : r.current.runs === 0 ? <p className="py-4 text-center text-sm text-ink-3">Belum ada lari di bulan ini.</p> : <Body r={r} />}
      </div>
    </Card>
  )
}

function Body({ r }: { r: MonthlyReport }) {
  const c = r.current
  return (
    <div className="mt-2 space-y-3">
      <div className="grid grid-cols-4 gap-1.5 text-center" data-monthly-stats>
        <Stat label="Jarak" value={`${n1(c.km)} km`} />
        <Stat label="Per minggu" value={`${n1(c.kmPerWeek)} km`} />
        <Stat label="Lari" value={String(c.runs)} />
        <Stat label="Terjauh" value={`${n1(c.longestKm)} km`} />
      </div>
      <p className="text-[11px] text-ink-3">
        Waktu bergerak {hm(c.movingSec)}
        {c.partial ? ` · dihitung ${c.days} hari pertama` : ''}
      </p>

      <ul className="space-y-2" data-monthly-findings>
        {r.findings.map((f) => (
          <li key={f.id} data-finding={f.id} data-tone={f.tone} data-confidence={f.confidence} className="rounded-xl border border-line bg-surface-2 px-3 py-2">
            <div className="flex items-start gap-2">
              <span className={`mt-1.5 size-2 shrink-0 rounded-full ${TONE_DOT[f.tone]}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-ink">{f.title}</p>
                  <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] ${CONF_TONE[f.confidence]}`} title="Tingkat keyakinan">
                    {CONFIDENCE_LABEL[f.confidence]}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-ink-2">{f.text}</p>
                {f.advice && (
                  <p className="mt-1.5 rounded-lg bg-volt/10 px-2 py-1 text-xs text-ink" data-advice>
                    <b>Saran:</b> {f.advice}
                  </p>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <Section title="Volume 6 bulan" attr="data-monthly-volume" extra={{ 'data-load-status': r.load.status ?? 'none' }}>
        <ul className="space-y-1">
          {r.months.map((m) => {
            const max = Math.max(...r.months.map((x) => x.kmPerWeek), 1)
            const cur = m.ym === r.ym
            return (
              <li key={m.ym} className="flex items-center gap-2 text-xs">
                <span className={`w-12 shrink-0 ${cur ? 'text-ink' : 'text-ink-3'}`}>{shortYm(m.ym)}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <span className={`block h-full rounded-full ${cur ? 'bg-volt' : 'bg-line-strong'}`} style={{ width: `${(m.kmPerWeek / max) * 100}%` }} />
                </span>
                <span className="w-24 shrink-0 text-right text-ink-2">
                  {n1(m.kmPerWeek)} km/mg{m.partial ? '*' : ''}
                </span>
              </li>
            )
          })}
        </ul>
        {r.load.status && (
          <p className="mt-2 text-xs">
            <span className={`font-medium ${LOAD_TONE[r.load.status]}`}>{LOAD_LABEL[r.load.status]}</span>
            <span className="text-ink-2"> · ×{r.load.ratio?.toLocaleString('id-ID')} dari rata-rata {r.load.baseMonths} bulan sebelumnya</span>
          </p>
        )}
        <p className="mt-1 text-[11px] text-ink-3">
          Patokan umum (bukan batas pasti): &lt; 0,8 turun · 0,8–1,1 stabil · 1,1–1,3 naik bertahap · &gt; 1,3 naik tajam.{r.months.some((m) => m.partial) ? ' * bulan berjalan.' : ''}
        </p>
        {r.plan && (
          <p className="mt-1 text-xs text-ink-2" data-monthly-plan>
            Program: {n1(r.plan.actualKm)} dari {n1(r.plan.plannedKm)} km rencana.
          </p>
        )}
      </Section>

      <Section title="Aerobic base" attr="data-monthly-aerobic">
        <table className="w-full text-xs">
          <thead className="text-left text-ink-3">
            <tr>
              <th className="py-1 font-normal">Bulan</th>
              <th className="py-1 font-normal">{r.aerobic.hrBand ? `Pace @ HR ${r.aerobic.hrBand[0]}–${r.aerobic.hrBand[1]}` : 'Pace @ HR'}</th>
              <th className="py-1 font-normal">{r.aerobic.paceBand ? `HR @ ${formatPace(r.aerobic.paceBand[0])}–${formatPace(r.aerobic.paceBand[1])}` : 'HR @ pace'}</th>
              <th className="py-1 text-right font-normal">Lari</th>
            </tr>
          </thead>
          <tbody className="text-ink-2">
            {r.aerobic.months.map((m) => (
              <tr key={m.ym} className={`border-t border-line ${m.ym === r.ym ? 'text-ink' : ''}`}>
                <td className="py-1">{shortYm(m.ym)}</td>
                <td className="py-1">{m.paceAtHr !== null ? `${formatPace(m.paceAtHr)} /km` : '—'}</td>
                <td className="py-1">{m.hrAtPace !== null ? `${m.hrAtPace} bpm` : '—'}</td>
                <td className="py-1 text-right">{m.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="mt-2 space-y-0.5 text-xs" data-monthly-indicators>
          {r.aerobic.indicators.map((i) => (
            <li key={i.id} className="flex justify-between gap-2" data-indicator={i.id} data-dir={i.dir ?? 'none'}>
              <span className="text-ink-3">{i.label}</span>
              <span className={i.dir === 'better' ? 'text-ok' : i.dir === 'worse' ? 'text-warn' : 'text-ink-2'}>
                {i.changePct === null ? '—' : `${i.changePct > 0 ? '+' : ''}${i.changePct.toLocaleString('id-ID')}% ${i.dir === 'better' ? 'membaik' : i.dir === 'worse' ? 'menurun' : 'relatif sama'}`}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-ink-3">
          Hanya lari santai/rata 3–25 km ber-HR, tidak berbukit (interval, tempo, fartlek, lomba, trail dikecualikan). Dibandingkan dengan 3 bulan sebelumnya; dari rata-rata per lari, jadi lebih kasar dari tab
          detail. Suhu, rute, tidur & akurasi sensor HR ikut berpengaruh.
        </p>
      </Section>

      <Section title="Jarak sama" attr="data-monthly-distance">
        {r.distances.length === 0 ? (
          <p className="text-xs text-ink-3">Belum ada lari ±5/10/15/21 km bulan ini.</p>
        ) : (
          <ul className="space-y-2">
            {r.distances.map((d) => (
              <li key={d.id} className="text-xs" data-distance={d.id} data-quadrant={d.quadrant ?? 'none'}>
                <p className="flex justify-between gap-2">
                  <span className="font-medium text-ink">{d.label}</span>
                  <span className={`rounded-full border px-1.5 text-[10px] ${CONF_TONE[d.confidence]}`}>{CONFIDENCE_LABEL[d.confidence]}</span>
                </p>
                <p className="text-ink-2">
                  Bulan ini {d.now.n} lari · pace {formatPace(d.now.pace)} · HR {d.now.hr ?? '—'} · terbaik {formatDuration(d.now.bestSec)}
                </p>
                {d.before && (
                  <p className="text-ink-3">
                    3 bulan sebelumnya {d.before.n} lari · pace {formatPace(d.before.pace)} · HR {d.before.hr ?? '—'} · terbaik {formatDuration(d.before.bestSec)}
                  </p>
                )}
                {d.quadrant && <p className="text-ink">{QUADRANT_LABEL[d.quadrant]}</p>}
                {d.caveat && <p className="text-ink-3">{d.caveat}</p>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Porsi intensitas" attr="data-monthly-mix">
        <MixBar r={r} />
      </Section>

      <p className="text-[11px] text-ink-3">
        Gambaran dari data, bukan penilaian atau diagnosis. Batas yang dipakai adalah patokan umum. Bila ada nyeri yang menetap, konsultasikan ke tenaga medis.
      </p>
    </div>
  )
}

function MixBar({ r }: { r: MonthlyReport }) {
  const m = r.mix
  const total = m.easyKm + m.moderateKm + m.hardKm + m.unknownKm
  if (total <= 0) return <p className="text-xs text-ink-3">—</p>
  const seg = (km: number, cls: string) => (km > 0 ? <span className={`${cls} h-full`} style={{ width: `${(km / total) * 100}%` }} /> : null)
  return (
    <>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2">
        {seg(m.easyKm, 'bg-ok')}
        {seg(m.moderateKm, 'bg-warn')}
        {seg(m.hardKm, 'bg-bad')}
        {seg(m.unknownKm, 'bg-line-strong')}
      </div>
      <p className="mt-1 text-xs text-ink-2">
        Santai {n1(m.easyKm)} · Sedang {n1(m.moderateKm)} · Keras {n1(m.hardKm)} · Belum diketahui {n1(m.unknownKm)} km
      </p>
      <p className="text-[11px] text-ink-3">Dari jenis lari (dikonfirmasi, atau saran dari rekaman GPX), bukan zona HR.</p>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-1 py-2">
      <p className="text-[10px] text-ink-3">{label}</p>
      <p className="text-sm font-medium text-ink">{value}</p>
    </div>
  )
}

function Section({ title, attr, extra, children }: { title: string; attr: string; extra?: Record<string, string>; children: ReactNode }) {
  return (
    <details className="rounded-xl border border-line px-3 py-2" {...{ [attr]: '' }} {...extra}>
      <summary className="cursor-pointer text-xs font-medium text-ink-2">{title}</summary>
      <div className="mt-2">{children}</div>
    </details>
  )
}
