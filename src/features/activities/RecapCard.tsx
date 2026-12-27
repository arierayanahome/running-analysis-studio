import { CalendarRange, ChevronLeft, ChevronRight } from 'lucide-react'
import { useToday } from '../../lib/today'
import { useMemo, useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { adjustedLabel, DAY_SHORT, dayOfWeek, getActivePlan, pacesFrom } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { RunType } from '../../modules/storage/types'
import { buildRecap, classifyRun, INTENSITY_LABEL, paceReference, RUN_TYPE_LABEL, STATUS_LABEL, type Recap, type RecapRun, type SessionStatus, type TypeSource } from '../../modules/streams'
import { weekStart } from '../../modules/training'
import { DAY_MS as DAY, dayMs as toUtc, isoOfMs as iso } from '../../lib/dates'

type Mode = 'week' | 'month'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const short = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`

function range(mode: Mode, offset: number, today: string): { from: string; to: string; label: string } {
  if (mode === 'week') {
    const from = iso(toUtc(weekStart(today)) + offset * 7 * DAY)
    const to = iso(toUtc(from) + 7 * DAY)
    const label = offset === 0 ? 'Minggu ini' : offset === -1 ? 'Minggu lalu' : `${short(from)} – ${short(iso(toUtc(to) - DAY))}`
    return { from, to, label: offset >= -1 && offset <= 0 ? `${label} · ${short(from)} – ${short(iso(toUtc(to) - DAY))}` : label }
  }
  const y = Number(today.slice(0, 4))
  const m = Number(today.slice(5, 7)) - 1 + offset
  const start = new Date(Date.UTC(y, m, 1))
  const end = new Date(Date.UTC(y, m + 1, 1))
  return { from: iso(start.getTime()), to: iso(end.getTime()), label: `${MONTHS_LONG[start.getUTCMonth()]} ${start.getUTCFullYear()}` }
}

async function load(from: string, to: string, today: string): Promise<Recap> {
  const db = getDb()
  const [all, plan] = await Promise.all([db.activities.toArray(), getActivePlan(db)])
  // audit 15L: sampai hari ini saja, sama dengan kartu lain (lari bertanggal ke depan tidak ikut)
  const inRange = all.filter((a) => a.date >= from && a.date < to && a.date <= today)
  const streams = await db.activityStreams.bulkGet(inRange.map((a) => a.id))
  const ref = paceReference(plan ? pacesFrom(plan.plan.start.ref) : null, all, Date.now())
  const types = new Map<string, { type: RunType; source: TypeSource }>()
  inRange.forEach((a, i) => {
    if (a.runType) types.set(a.id, { type: a.runType.type, source: 'confirmed' })
    else if (streams[i]) types.set(a.id, { type: classifyRun(streams[i]!, ref).type, source: 'suggested' })
  })
  return buildRecap({ from, to, today, activities: inRange, types, workouts: plan?.workouts ?? null })
}

const STATUS_TONE: Record<SessionStatus, string> = {
  match: 'text-ok',
  harder: 'text-warn',
  easier: 'text-warn',
  different: 'text-warn',
  'done-unknown': 'text-ink-2',
  missed: 'text-low',
  skipped: 'text-ink-3',
  adjusted: 'text-ink-2',
  upcoming: 'text-ink-3',
}
const MIX_COLOR = { easy: 'bg-ok', moderate: 'bg-warn', hard: 'bg-bad', unknown: 'bg-line-strong' } as const

/** Rekap mingguan/bulanan: rencana vs aktual, lari tambahan, volume, porsi intensitas. */
export function RecapCard({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useState<Mode>('week')
  const [offset, setOffset] = useState(0)
  // detail tetap terbuka saat pindah periode
  const [more, setMore] = useState(!compact)
  const today = useToday()
  const rg = useMemo(() => range(mode, offset, today), [mode, offset, today])
  const q = useLiveQuery(() => load(rg.from, rg.to, today), [rg.from, rg.to, today])
  const r = q.status === 'ready' && q.data.from === rg.from && q.data.to === rg.to ? q.data : null
  const switchMode = (m: Mode) => {
    setMode(m)
    setOffset(0)
  }

  return (
    <Card
      title="Rekap latihan"
      icon={<CalendarRange size={14} aria-hidden />}
      action={
        <div role="group" aria-label="Periode rekap" className="flex rounded-full border border-line p-0.5 text-xs">
          {(['week', 'month'] as Mode[]).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => switchMode(m)} className={`rounded-full px-2.5 py-1 ${mode === m ? 'bg-surface-2 text-ink' : 'text-ink-3'}`}>
              {m === 'week' ? 'Minggu' : 'Bulan'}
            </button>
          ))}
        </div>
      }
    >
      <div data-recap data-recap-mode={mode}>
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Periode sebelumnya" onClick={() => setOffset((o) => o - 1)} className="grid size-8 place-items-center rounded-lg text-ink-2">
            <ChevronLeft size={16} aria-hidden />
          </button>
          <p className="text-sm font-medium text-ink" data-recap-label>
            {rg.label}
          </p>
          <button type="button" aria-label="Periode berikutnya" disabled={offset >= 0} onClick={() => setOffset((o) => o + 1)} className="grid size-8 place-items-center rounded-lg text-ink-2 disabled:opacity-30">
            <ChevronRight size={16} aria-hidden />
          </button>
        </div>

        {!r ? (
          <p className="py-4 text-center text-sm text-ink-3">Memuat…</p>
        ) : r.runs.length === 0 && r.sessions.length === 0 ? (
          <p className="py-4 text-center text-sm text-ink-3">Belum ada lari atau sesi terencana di periode ini.</p>
        ) : (
          <RecapBody r={r} compact={compact} more={more} onToggle={() => setMore((v) => !v)} />
        )}
      </div>
    </Card>
  )
}

function RecapBody({ r, compact, more, onToggle }: { r: Recap; compact: boolean; more: boolean; onToggle: () => void }) {
  const total = r.mix.easyKm + r.mix.moderateKm + r.mix.hardKm + r.mix.unknownKm
  const seg = (k: keyof typeof MIX_COLOR, km: number) => (km > 0 ? <span key={k} className={`${MIX_COLOR[k]} h-full`} style={{ width: `${(km / total) * 100}%` }} /> : null)
  return (
    <div className="mt-2 space-y-3">
      <p className="text-sm text-ink" data-recap-headline>
        {r.headline}
      </p>

      {compact && !more ? (
        // 14U: tab Ringkasan cukup 3 angka; volume detail, porsi intensitas & rencana vs aktual ada di "Lihat detail"
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-2 px-3 py-2.5" data-recap-strip>
          <div>
            <p className="text-lg font-semibold tabular-nums text-ink" data-recap-km>
              {r.actualKm.toLocaleString('id-ID')} km
            </p>
            <p className="text-xs text-ink-2">{r.plannedKm !== null ? `rencana ${r.plannedKm.toLocaleString('id-ID')} km` : 'volume'}</p>
          </div>
          {r.counts.planned > 0 ? (
            <div>
              <p className="text-lg font-semibold tabular-nums text-ink">
                {r.counts.done}/{r.counts.planned}
              </p>
              <p className="text-xs text-ink-2">sesi program</p>
            </div>
          ) : (
            <div>
              <p className="text-lg font-semibold tabular-nums text-ink">{r.runs.filter((x) => x.km > 0).length}</p>
              <p className="text-xs text-ink-2">lari</p>
            </div>
          )}
          {r.counts.planned > 0 ? (
            <div>
              <p className="text-lg font-semibold tabular-nums text-ink">+{r.extras.length}</p>
              <p className="text-xs text-ink-2">lari tambahan</p>
            </div>
          ) : (
            <div>
              <p className="text-lg font-semibold tabular-nums text-ink">{r.mix.easyPct !== null ? `${r.mix.easyPct}%` : '—'}</p>
              <p className="text-xs text-ink-2">porsi santai</p>
            </div>
          )}
        </div>
      ) : (
        <>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-surface-2 p-3">
          <p className="text-xs text-ink-3">Volume</p>
          <p className="text-lg font-semibold tabular-nums text-ink" data-recap-km>
            {r.actualKm.toLocaleString('id-ID')} km
          </p>
          <p className="text-xs text-ink-2">{r.plannedKm !== null ? `rencana ${r.plannedKm.toLocaleString('id-ID')} km` : `${r.runs.filter((x) => x.km > 0).length} lari`}</p>
        </div>
        <div className="rounded-xl bg-surface-2 p-3">
          <p className="text-xs text-ink-3">Porsi santai</p>
          <p className="text-lg font-semibold tabular-nums text-ink" data-recap-easy>
            {r.mix.easyPct !== null ? `${r.mix.easyPct}%` : '—'}
          </p>
          <p className="text-xs text-ink-2">{r.plannedEasyPct !== null ? `rencana ${r.plannedEasyPct}%` : r.mix.easyPct === null ? 'jenis lari belum diketahui' : 'dari km'}</p>
        </div>
      </div>

      {total > 0 && (
        <div>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            {seg('easy', r.mix.easyKm)}
            {seg('moderate', r.mix.moderateKm)}
            {seg('hard', r.mix.hardKm)}
            {seg('unknown', r.mix.unknownKm)}
          </div>
          <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-2" data-recap-mix>
            <span>
              <i className="mr-1 inline-block size-2 rounded-full bg-ok" />
              {INTENSITY_LABEL.easy} {r.mix.easyKm.toLocaleString('id-ID')} km
            </span>
            <span>
              <i className="mr-1 inline-block size-2 rounded-full bg-warn" />
              {INTENSITY_LABEL.moderate} {r.mix.moderateKm.toLocaleString('id-ID')} km
            </span>
            <span>
              <i className="mr-1 inline-block size-2 rounded-full bg-bad" />
              {INTENSITY_LABEL.hard} {r.mix.hardKm.toLocaleString('id-ID')} km
            </span>
            {r.mix.unknownKm > 0 && (
              <span>
                <i className="mr-1 inline-block size-2 rounded-full bg-line-strong" />
                Belum diketahui {r.mix.unknownKm.toLocaleString('id-ID')} km
              </span>
            )}
          </p>
          {more && <p className="mt-0.5 text-[11px] text-ink-3">Santai = easy/recovery/long/lari-jalan · Sedang = moderate/progresif · Keras = tempo/fartlek/interval/lomba. Dihitung dari jenis lari, bukan zona HR.</p>}
        </div>
      )}

        </>
      )}

      {compact && (
        <button type="button" onClick={onToggle} aria-expanded={more} className="w-full rounded-lg border border-line py-2 text-xs text-ink-2" data-recap-more>
          {more ? 'Sembunyikan detail' : r.sessions.length ? `Lihat detail · ${r.sessions.length} sesi${r.extras.length ? ` + ${r.extras.length} tambahan` : ''}` : `Lihat detail · ${r.runs.length} lari`}
        </button>
      )}
      {more && r.sessions.length > 0 && (
        <div>
          <p className="text-xs font-medium text-ink-3">Rencana vs aktual</p>
          <ul className="mt-1 divide-y divide-line text-sm" data-recap-sessions>
            {r.sessions.map((s) => (
              <li key={s.workout.id} className="flex items-baseline justify-between gap-2 py-1.5" data-status={s.status}>
                <span className="min-w-0">
                  <span className="text-ink-3">
                    {DAY_SHORT[dayOfWeek(s.workout.date)]} {short(s.workout.date)} ·{' '}
                  </span>
                  <span className="text-ink">
                    {s.workout.title}
                    {s.workout.distanceKm !== null ? ` ${s.workout.distanceKm.toLocaleString('id-ID')} km` : ''}
                  </span>
                  {s.workout.adjustment?.decision === 'applied' && (
                    <span className="block text-xs text-ink-2" data-recap-adjusted>
                      ↳ disesuaikan: {adjustedLabel(s.workout.adjustment)} ({s.workout.adjustment.reason})
                    </span>
                  )}
                  {s.runs.length > 0 && (
                    <a href={hrefFor('runs', s.runs[0]!.activityId)} className="block text-xs text-ink-2">
                      → {s.actual ? RUN_TYPE_LABEL[s.actual] : 'jenis belum diketahui'}
                      {s.actualSource === 'suggested' ? ' (saran)' : ''} · {s.runs.reduce((t, x) => t + x.km, 0).toLocaleString('id-ID', { maximumFractionDigits: 1 })} km
                    </a>
                  )}
                </span>
                <span className={`shrink-0 text-xs font-medium ${STATUS_TONE[s.status]}`}>{STATUS_LABEL[s.status]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {more && r.extras.length > 0 && <RunList title="Lari tambahan (tidak ada di jadwal)" runs={r.extras} attr="data-recap-extras" />}
      {more && r.sessions.length === 0 && r.runs.length > 0 && <RunList title="Lari di periode ini" runs={r.runs} attr="data-recap-runs" />}

      {more && (r.suggestedOnly > 0 || r.untyped > 0) && (
        <p className="rounded-lg bg-warn/10 p-2 text-xs text-ink-2" data-recap-pending>
          {r.suggestedOnly > 0 && `${r.suggestedOnly} lari masih memakai saran jenis — konfirmasi di detail lari agar rekap akurat. `}
          {r.untyped > 0 && `${r.untyped} lari tanpa jenis (tanpa rekaman GPX) — pilih jenisnya di detail lari.`}
        </p>
      )}
      {more && <p className="text-[11px] text-ink-3">Rekap ini catatan, bukan penilaian. Mengganti jenis sesi kadang memang perlu (badan, cuaca, jadwal).</p>}
    </div>
  )
}

function RunList({ title, runs, attr }: { title: string; runs: RecapRun[]; attr: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-ink-3">{title}</p>
      <ul className="mt-1 divide-y divide-line text-sm" {...{ [attr]: '' }}>
        {runs.map((x) => (
          <li key={x.activityId} className="py-1.5">
            <a href={hrefFor('runs', x.activityId)} className="flex justify-between gap-2">
              <span className="min-w-0 truncate text-ink">
                <span className="text-ink-3">
                  {DAY_SHORT[dayOfWeek(x.date)]} {short(x.date)} ·{' '}
                </span>
                {x.type ? RUN_TYPE_LABEL[x.type] : 'Jenis belum diketahui'}
                {x.source === 'suggested' ? ' (saran)' : ''}
              </span>
              <span className="shrink-0 tabular-nums text-ink-2">{x.km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
