import { Activity as ActivityIcon, HeartPulse, Pencil } from 'lucide-react'
import { useToday } from '../../lib/today'
import { useMemo, useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { bestSegments, mondayOf } from '../../modules/insights'
import { formatPace } from '../../modules/journal'
import {
  compareLt,
  hrReserve,
  estimateHrVo2,
  estimateVdot,
  intensityMix,
  MIX_LOW_TARGET,
  mixAdvice,
  mixByWeek,
  explainVo2,
  vdotSeries,
  ZONE_LABEL, ZONE_PERIOD_DAYS,
  ZONE_METHOD_LABEL,
  zoneMethodText,
  PHYSIO_KEY,
  type Conf,
  type IntensityMix,
  type Zones,
} from '../../modules/physio'
import { getDb, setSetting, useLiveQuery } from '../../modules/storage'
import { analyzeStream, CONFIDENCE_LABEL, shiftMonth } from '../../modules/streams'
import { CONF_TONE, dd } from '../home/PredictionCard'
import { loadPhysioBase } from './load'
import { PhysioSheet } from './PhysioSheet'
import { WatchCard } from './WatchCard'
import { DAY_MS as DAY, addDays as shiftDay } from '../../lib/dates'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

export function ConfPill({ c }: { c: Conf }) {
  return <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] ${CONF_TONE[c]}`}>{CONFIDENCE_LABEL[c]}</span>
}

async function load(today: string) {
  const base = await loadPhysioBase(today)
  const segFrom = Date.parse(`${shiftMonth(today.slice(0, 7), -6)}-01T00:00:00Z`) - 42 * DAY
  const segments = bestSegments(base.streams, segFrom)
  const hrFrom = shiftDay(today, -42)
  const analyses = base.withStreams.filter((x) => x.activity.date >= hrFrom && x.stream.hr).map((x) => ({ activity: x.activity, type: x.type, an: analyzeStream(x.stream) }))
  return { ...base, segments, analyses }
}

/** Kartu profil fisiologis di Lari › Progres: VO2max (VDOT & HR), threshold pace, LTHR, zona HR. */
export function PhysioPanel() {
  const today = useToday()
  const [edit, setEdit] = useState(false)
  const q = useLiveQuery(() => load(today), [today])
  const d = q.status === 'ready' ? q.data : null
  const view = useMemo(() => {
    if (!d) return null
    const input = { activities: d.activities, types: d.types, segments: d.segments, maxHr: d.settings.maxHr, ageMax: d.settings.ageMax }
    const vdot = estimateVdot({ ...input, asOf: today })
    const months = [5, 4, 3, 2, 1, 0].map((i) => shiftMonth(today.slice(0, 7), -i))
    const series = vdotSeries(input, months, today)
    const hrVo2 = estimateHrVo2(d.analyses, d.maxHr, d.restHr.value, today)
    return { vdot, series, hrVo2 }
  }, [d, today])
  if (!d || !view) return null
  const { vdot, series, hrVo2 } = view
  const { settings, maxHr, maxApp, restHr, restApp, lthr, lthrApp, usedSource, zones, zonesAuto } = d
  const zepp = settings.zeppLt
  const cmp = compareLt(zepp, lthrApp, vdot?.thresholdPace ?? null)

  return (
    <Card
      title="Profil fisiologis"
      icon={<HeartPulse size={14} aria-hidden />}
      action={
        <button type="button" onClick={() => setEdit(true)} className="inline-flex items-center gap-1 text-xs font-medium text-ink-2" data-physio-edit>
          <Pencil size={12} aria-hidden /> Ubah
        </button>
      }
    >
      <div className="space-y-3" data-physio-panel>
        {/* VO2max */}
        <section className="space-y-2" data-physio-vo2>
          <h3 className="text-xs font-medium text-ink-3">VO2max (estimasi)</h3>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-surface-2 p-3" data-vdot data-confidence={vdot?.confidence ?? 'none'}>
              <div className="flex items-start justify-between gap-1">
                <p className="text-xs text-ink-3">Dari pace (VDOT)</p>
                {vdot && <ConfPill c={vdot.confidence} />}
              </div>
              <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink" data-vdot-range>
                {vdot ? `${n1(vdot.range[0])}–${n1(vdot.range[1])}` : '—'}
              </p>
              {vdot && (
                <p className="text-[11px] text-ink-2">
                  dari{' '}
                  <a href={hrefFor('runs', vdot.basis.activityId)} className="underline decoration-line-strong">
                    {vdot.basis.kind === 'segment' ? `segmen ${n1(vdot.basis.km)} km` : `${n1(vdot.basis.km)} km`} · {dd(vdot.basis.date)}
                  </a>
                </p>
              )}
            </div>
            <div className="rounded-xl bg-surface-2 p-3" data-hr-vo2 data-confidence={hrVo2.confidence ?? 'none'}>
              <div className="flex items-start justify-between gap-1">
                <p className="text-xs text-ink-3">Dari HR</p>
                {hrVo2.confidence && <ConfPill c={hrVo2.confidence} />}
              </div>
              <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink" data-hr-vo2-range>
                {!hrVo2.range ? '—' : hrVo2.range[0] === hrVo2.range[1] ? n1(hrVo2.range[0]) : `${n1(hrVo2.range[0])}–${n1(hrVo2.range[1])}`}
              </p>
              <p className="text-[11px] text-ink-2">{hrVo2.missing ?? `${hrVo2.splits} split · ${hrVo2.runs} lari stabil`}</p>
            </div>
          </div>
          <WatchCard settings={settings} today={today} vdot={series} onEdit={() => setEdit(true)} />
          {!vdot && <p className="text-xs text-ink-2">Belum ada lari 12–150 menit dalam 6 minggu terakhir untuk menghitung VDOT.</p>}
          {(() => {
            const ex = explainVo2(vdot, hrVo2)
            return (
              <p className="rounded-lg bg-surface-2 p-2.5 text-xs text-ink-2" data-vo2-explain={ex.kind}>
                <b className="text-ink">Kenapa ada dua angka?</b> {ex.text}
              </p>
            )
          })()}
          <ul className="space-y-0.5 text-[11px] text-ink-3">
            {vdot?.notes.map((n) => <li key={n}>• {n}</li>)}
            {hrVo2.notes.map((n) => <li key={n}>• {n}</li>)}
          </ul>
        </section>

        {/* 11M: dasar zona HR — isian jam vs analisa app */}
        <HrBase settings={settings} maxHr={maxHr} maxApp={maxApp} restHr={restHr} restApp={restApp} />

        {/* Threshold: Zepp vs analisa app (10O) */}
        <section className="space-y-1.5" data-physio-threshold>
          <h3 className="text-xs font-medium text-ink-3">Ambang laktat</h3>
          <div className="overflow-hidden rounded-xl bg-surface-2" data-lt-compare>
            <table className="w-full table-fixed text-left text-xs">
              <thead>
                <tr className="text-ink-3">
                  <th className="w-[22%] px-3 pb-1 pt-2.5 font-medium" />
                  <th className="px-2 pb-1 pt-2.5 font-medium">
                    Zepp{usedSource === 'zepp' && zones?.method === 'lthr' && <span className="ml-1 rounded-full bg-volt/15 px-1.5 py-0.5 text-[10px] text-volt">zona</span>}
                  </th>
                  <th className="px-2 pb-1 pt-2.5 font-medium">
                    Analisa app{usedSource === 'app' && zones?.method === 'lthr' && <span className="ml-1 rounded-full bg-volt/15 px-1.5 py-0.5 text-[10px] text-volt">zona</span>}
                  </th>
                </tr>
              </thead>
              <tbody className="align-top">
                <tr data-lt-row="hr">
                  <td className="px-3 py-1 text-ink-3">HR</td>
                  <td className="px-2 py-1" data-lt-zepp-hr>
                    <span className="text-base font-semibold tabular-nums text-ink">{zepp ? zepp.hr : '—'}</span>
                    {zepp && <span className="text-ink-2"> bpm</span>}
                  </td>
                  <td className="px-2 py-1" data-lthr data-lthr-source={lthrApp?.source ?? 'none'}>
                    <span className="text-base font-semibold tabular-nums text-ink" data-lthr-value>
                      {lthrApp?.value ? `${lthrApp.value}` : lthrApp?.range ? `${lthrApp.range[0]}–${lthrApp.range[1]}` : '—'}
                    </span>
                    {lthrApp && <span className="text-ink-2"> bpm</span>}
                    {lthrApp && (
                      <span className="mt-0.5 block">
                        <ConfPill c={lthrApp.confidence} />
                      </span>
                    )}
                  </td>
                </tr>
                <tr data-lt-row="pace">
                  <td className="px-3 py-1 text-ink-3">Pace</td>
                  <td className="px-2 py-1" data-lt-zepp-pace>
                    <span className="text-base font-semibold tabular-nums text-ink">{zepp?.paceSec ? formatPace(zepp.paceSec) : '—'}</span>
                    {zepp?.paceSec && <span className="text-ink-2"> /km</span>}
                  </td>
                  <td className="px-2 py-1" data-threshold-pace>
                    <span className="text-base font-semibold tabular-nums text-ink">{vdot ? `${formatPace(vdot.thresholdPace[0])}–${formatPace(vdot.thresholdPace[1])}` : '—'}</span>
                    {vdot && <span className="text-ink-2"> /km</span>}
                  </td>
                </tr>
                <tr data-lt-row="basis">
                  <td className="px-3 pb-2.5 pt-1 text-ink-3">Dasar</td>
                  <td className="px-2 pb-2.5 pt-1 text-[11px] text-ink-2" data-lt-zepp-basis>
                    {zepp ? `perkiraan jam Zepp${zepp.date ? ` · ${dd(zepp.date)}` : ''}` : 'belum diisi'}
                  </td>
                  <td className="px-2 pb-2.5 pt-1 text-[11px] text-ink-2" data-lt-app-basis>
                    {!lthrApp
                      ? 'isi HR maks dulu'
                      : lthrApp.source === 'test'
                        ? `HR: tes 30 menit${settings.lthrFrom ? ` · ${dd(settings.lthrFrom.date)}` : ''}`
                        : lthrApp.source === 'auto' && lthrApp.basis
                          ? `HR: usaha stabil 20 mnt · ${dd(lthrApp.basis.date)} · ${formatPace(lthrApp.basis.paceSec)}/km`
                          : 'HR: perkiraan kasar 85–92% HR maks'}
                    {' · '}
                    {vdot ? `pace: VDOT (${CONFIDENCE_LABEL[vdot.confidence].toLowerCase()})` : 'pace: butuh VDOT'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {cmp.text && (
            <p className={`text-[11px] ${cmp.far ? 'text-warn' : 'text-ink-2'}`} data-lt-diff data-lt-far={cmp.far ? '1' : '0'}>
              Selisih: {cmp.text}.{cmp.far ? ' Beda cukup jauh — keduanya perkiraan; tes 30 menit bisa jadi penengah.' : ''}
            </p>
          )}
          {!zepp && <p className="text-[11px] text-ink-3" data-lt-zepp-empty>Punya angka ambang laktat dari Zepp? Isi lewat “Ubah” untuk dibandingkan.</p>}
          {zepp && lthrApp && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5" role="radiogroup" aria-label="LTHR untuk zona HR" data-lt-source>
              <span className="text-[11px] text-ink-3">Dipakai untuk zona HR:</span>
              {(['zepp', 'app'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={settings.ltSource === k}
                  onClick={() => void setSetting(getDb(), PHYSIO_KEY, { ...settings, ageMax: undefined, ltSource: k })}
                  className={`h-8 rounded-full border px-3 text-xs font-medium ${settings.ltSource === k ? 'border-volt bg-volt/15 text-volt' : 'border-line text-ink-2'}`}
                  data-lt-source-opt={k}
                >
                  {k === 'zepp' ? 'Zepp' : 'Analisa app'}
                </button>
              ))}
            </div>
          )}
                    {lthr && lthr.confidence === 'low' && zones && zones.method !== 'lthr' && (
            <p className="text-[11px] text-ink-3" data-lt-low>LTHR analisa app masih perkiraan kasar (keyakinan rendah), jadi zona memakai {ZONE_METHOD_LABEL[zones.method]}.</p>
          )}
          {lthrApp?.notes.map((n) => (
            <p key={n} className="text-[11px] text-ink-3">
              • {n}
            </p>
          ))}
          {(!lthrApp || lthrApp.source === 'rough' || lthrApp.source === 'auto') && (
            <details className="rounded-xl border border-line px-3 py-2" data-lthr-guide>
              <summary className="cursor-pointer text-xs font-medium text-ink-2">Cara tes LTHR 30 menit</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-ink-2">
                <li>Pemanasan 10–15 menit jogging santai + 3–4 akselerasi singkat.</li>
                <li>Lari 30 menit sendirian, secepat yang bisa dijaga rata sampai akhir (seperti lomba 30 menit). Jalur datar.</li>
                <li>Rekam dengan jam ber-HR, export GPX (dari Zepp) dan import di Lari.</li>
                <li>Di sini, tekan “Ubah” → “Dari tes 30 menit”, lalu pilih lari itu. LTHR = rata-rata HR 20 menit terakhir.</li>
              </ol>
              <p className="mt-2 text-[11px] text-ink-3">Jangan lakukan saat sedang nyeri, sakit, atau minggu lomba. Hindari siang hari yang panas.</p>
            </details>
          )}
        </section>

        {/* Zones */}
        <section className="space-y-1.5" data-physio-zones>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-medium text-ink-3">Zona HR</h3>
            <p className="text-[11px] text-ink-3">
              HR maks {maxHr.value ?? '—'}
              {maxHr.source === 'observed' ? ' (tertinggi tercatat)' : maxHr.source === 'age' ? ' (perkiraan dari umur)' : maxHr.source === 'estimated' ? ' (perkiraan)' : ''} · istirahat {restHr.value ?? '—'}
            </p>
          </div>
          {zones ? (
            <>
              <ZoneTable zones={zones} maxHr={maxHr.value} />
              <p className="text-[11px] text-ink-3" data-zone-method={zones.method}>
                Metode: {zoneMethodText(zones)}.
                {zones.method === 'manual'
                  ? ` Batas Z2–Z5 diisi sendiri lewat “Ubah”; kosongkan untuk kembali ke hitungan app${zonesAuto ? ` (${zonesAuto.bounds.join(' / ')})` : ''}.`
                  : zones.method !== 'lthr'
                    ? ' Zona berbasis LTHR dipakai otomatis begitu LTHR diketahui (tes / usaha stabil).'
                    : ''}
                {maxHr.source === 'observed' && zones.method !== 'manual' ? ' HR maks belum diisi — memakai nilai tertinggi yang tercatat, bisa lebih rendah dari sebenarnya.' : ''}
                {maxHr.source === 'age' && zones.method !== 'manual' ? ' HR maks belum diisi — memakai perkiraan dari umur, tiap orang bisa beda ±10 bpm. Isi HR maks supaya zona lebih tepat.' : ''}
                {maxHr.source === 'estimated' && zones.method !== 'manual' ? ' HR maks belum diisi dan belum ada lari keras — memakai perkiraan dari HR lari biasa. Isi HR maks supaya zona lebih tepat.' : ''}
              </p>
            </>
          ) : (
            <p className="text-sm text-ink-2" data-zones-missing>
              HR maks belum diketahui. Isi lewat “Ubah”, atau import lari dengan HR.
            </p>
          )}
        </section>

        {/* VDOT series */}
        <details className="rounded-xl border border-line px-3 py-2" data-vdot-series>
          <summary className="cursor-pointer text-xs font-medium text-ink-2">Arah VDOT 6 bulan</summary>
          <ul className="mt-2 space-y-1 text-xs">
            {series.map((s) => (
              <li key={s.ym} className="flex justify-between gap-2" data-series-month={s.ym}>
                <span className="text-ink-3">
                  {SHORT[Number(s.ym.slice(5, 7)) - 1]} {s.ym.slice(2, 4)}
                </span>
                <span className="tabular-nums text-ink">{s.value !== null ? n1(s.value) : '—'}</span>
                <span className="w-16 text-right">{s.confidence && <ConfPill c={s.confidence} />}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-ink-3">Tiap bulan memakai usaha terbaik 6 minggu sampai akhir bulan itu. Angka turun di bulan tanpa lari keras bukan berarti kebugaran turun.</p>
        </details>

        <p className="text-[11px] text-ink-3">Semua angka ini estimasi dari data lari, bukan hasil tes lab. Bukan diagnosis medis.</p>
      </div>
      <PhysioSheet open={edit} onClose={() => setEdit(false)} settings={settings} runs={d.withStreams} maxApp={maxApp?.value ?? null} maxFromAge={maxApp?.fromAge} restApp={restApp?.value ?? null} zonesAuto={zonesAuto?.bounds ?? null} />
    </Card>
  )
}

type Base = Awaited<ReturnType<typeof loadPhysioBase>>

/** 11M: HR maks / istirahat / cadangan — isian dari jam vs analisa app, mana yang dipakai. */
function HrBase({ settings, maxHr, maxApp, restHr, restApp }: Pick<Base, 'settings' | 'maxHr' | 'maxApp' | 'restHr' | 'restApp'>) {
  const used = <span className="ml-1 rounded-full bg-volt/15 px-1.5 py-0.5 text-[10px] text-volt">dipakai</span>
  const resApp = hrReserve(maxApp?.value ?? null, restApp?.value ?? null)
  const resManual = settings.maxHr && settings.restHr ? hrReserve(settings.maxHr, settings.restHr) : null
  const resUsed = hrReserve(maxHr.value, restHr.value)
  const cell = (v: number | null, on: boolean, attr: string) => (
    <td className="px-2 py-1" {...{ [attr]: v ?? '' }}>
      <span className="text-base font-semibold tabular-nums text-ink">{v ?? '—'}</span>
      {v !== null && on && used}
    </td>
  )
  const rows: { k: string; label: string; manual: number | null; app: number | null; manualOn: boolean; sub: string }[] = [
    {
      k: 'max',
      label: 'HR maks',
      manual: settings.maxHr,
      app: maxApp?.value ?? null,
      manualOn: maxHr.source === 'manual',
      sub: maxApp?.fromAge ? `perkiraan dari umur${maxApp.recorded ? ` · tercatat ${maxApp.recorded}` : ''}` : maxApp?.estimated ? `perkiraan · tercatat ${maxApp.recorded}` : maxApp?.basis ? `tertinggi tercatat · ${dd(maxApp.basis.date)}` : 'belum ada lari ber-HR',
    },
    {
      k: 'rest',
      label: 'HR istirahat',
      manual: settings.restHr,
      app: restApp?.value ?? null,
      manualOn: restHr.source === 'manual',
      sub: restApp ? `median RHR ${restApp.days} check-in (${restApp.windowDays} hr)` : 'isi RHR pagi di check-in',
    },
    { k: 'reserve', label: 'HR cadangan', manual: resManual, app: resApp, manualOn: maxHr.source === 'manual' && restHr.source === 'manual', sub: 'maks − istirahat' },
  ]
  return (
    <section className="space-y-1.5" data-physio-base>
      <h3 className="text-xs font-medium text-ink-3">Dasar zona HR</h3>
      <div className="overflow-hidden rounded-xl bg-surface-2">
        <table className="w-full table-fixed text-left text-xs">
          <thead>
            <tr className="text-ink-3">
              <th className="w-[28%] px-3 pb-1 pt-2.5 font-medium" />
              <th className="px-2 pb-1 pt-2.5 font-medium">Isian (jam)</th>
              <th className="px-2 pb-1 pt-2.5 font-medium">Analisa app</th>
            </tr>
          </thead>
          <tbody className="align-top">
            {rows.map((r) => (
              <tr key={r.k} data-base-row={r.k} data-base-used={r.k === 'reserve' ? (resUsed ?? '') : r.manualOn ? 'manual' : r.app !== null ? 'app' : ''}>
                <td className="px-3 py-1 text-ink-3">{r.label}</td>
                {cell(r.manual, r.manualOn, 'data-base-manual')}
                <td className="px-2 py-1" data-base-app={r.app ?? ''}>
                  <span className="text-base font-semibold tabular-nums text-ink">{r.app ?? '—'}</span>
                  {r.app !== null && !r.manualOn && (r.k !== 'reserve' || resUsed === r.app) && used}
                  <span className="block text-[10px] text-ink-3">{r.sub}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {maxApp?.skipped && (
        <p className="text-[11px] text-warn" data-maxhr-spike>
          • {maxApp.skipped.hr} bpm ({dd(maxApp.skipped.date)}) jauh di atas lari lain — dianggap lonjakan sensor, tidak dipakai.
        </p>
      )}
      <p className="text-[11px] text-ink-3">
        Isian dari jam/tes selalu didahulukan; kosongkan lewat “Ubah” untuk memakai analisa app. HR maks app = {maxApp?.fromAge ? 'perkiraan dari umur, sampai ada cukup lari termasuk yang keras' : 'tertinggi saat lari (bisa lebih rendah dari aslinya)'}. HR istirahat tidak bisa dibaca dari rekaman lari, jadi app memakai RHR pagi di check-in harian.
      </p>
    </section>
  )
}

export function ZoneTable({ zones, maxHr, sec }: { zones: Zones; maxHr: number | null; sec?: readonly number[] }) {
  const lo = [null, ...zones.bounds] as (number | null)[]
  const hi = [...zones.bounds.map((b) => b - 1), maxHr] as (number | null)[]
  const total = sec ? sec.reduce((a, b) => a + b, 0) : 0
  return (
    <table className="w-full text-xs" data-zone-table>
      <tbody>
        {ZONE_LABEL.map((label, i) => (
          <tr key={label} className="border-t border-line first:border-0" data-zone={i + 1}>
            <td className="py-1.5 text-ink-2">{label}</td>
            <td className="py-1.5 text-right tabular-nums text-ink">{lo[i] === null ? `< ${zones.bounds[0]}` : hi[i] ? `${lo[i]}–${hi[i]}` : `≥ ${lo[i]}`}</td>
            {sec && (
              <td className="w-28 py-1.5 pl-2">
                <div className="flex items-center gap-1.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full bg-volt" style={{ width: `${total ? (sec[i]! / total) * 100 : 0}%` }} />
                  </div>
                  <span className="w-9 text-right tabular-nums text-ink-2" data-zone-min>
                    {Math.round(sec[i]! / 60)}m
                  </span>
                </div>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function MixBar({ m }: { m: IntensityMix }) {
  return (
    <div className="flex h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
      <div className="bg-ok" style={{ width: `${m.lowPct}%` }} />
      <div className="bg-warn" style={{ width: `${m.midPct}%` }} />
      <div className="bg-bad" style={{ width: `${m.highPct}%` }} />
    </div>
  )
}

/** Distribusi intensitas 30 hari + 8 minggu terakhir (hanya lari ber-HR). */
export function IntensityPanel() {
  const today = useToday()
  const q = useLiveQuery(() => loadPhysioBase(today), [today])
  const d = q.status === 'ready' ? q.data : null
  const view = useMemo(() => {
    if (!d?.zones) return null
    const month = intensityMix(d.activities, d.streamById, d.zones, d.maxHr.value, shiftDay(today, 1 - ZONE_PERIOD_DAYS.month), shiftDay(today, 1))
    const weeks = mixByWeek(d.activities, d.streamById, d.zones, d.maxHr.value, mondayOf(today), 8)
    return { month, weeks }
  }, [d, today])
  if (!d) return null
  return (
    <Card title="Distribusi intensitas" icon={<ActivityIcon size={14} aria-hidden />}>
      <div className="space-y-3" data-intensity-panel>
        {!view ? (
          <p className="text-sm text-ink-2">Butuh HR maks untuk menghitung zona.</p>
        ) : !view.month ? (
          <p className="text-sm text-ink-2" data-intensity-empty>
            Belum ada lari dengan rekaman HR (GPX) dalam 30 hari terakhir.
          </p>
        ) : (
          <IntensitySummary m={view.month} />
        )}
        {view && (
          <ul className="space-y-1.5 text-xs" data-intensity-weeks>
            {view.weeks.map(({ week, mix }) => (
              <li key={week} className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-2" data-week={week}>
                <span className="text-ink-3">{dd(week)}</span>
                {mix ? <MixBar m={mix} /> : <span className="text-ink-3">—</span>}
                <span className="text-right tabular-nums text-ink-2">{mix ? `${mix.lowPct}%` : ''}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-ink-3">
          Rendah = Z1–2, sedang = Z3, tinggi = Z4–5 (waktu bergerak). Hanya lari dengan HR terisi ≥ 60%. Saran muncul bila ada ≥ 4 lari ber-HR. HR naik karena panas bukan berarti kebugaran turun.
        </p>
      </div>
    </Card>
  )
}

export function IntensitySummary({ m, compact = false }: { m: IntensityMix; compact?: boolean }) {
  const adv = mixAdvice(m)
  return (
    <div className="space-y-1.5" data-intensity-summary data-low-pct={m.lowPct}>
      <MixBar m={m} />
      <p className="flex flex-wrap gap-x-3 text-xs text-ink-2">
        <span>
          <i className="mr-1 inline-block size-2 rounded-full bg-ok" />
          Rendah {m.lowPct}%
        </span>
        <span>
          <i className="mr-1 inline-block size-2 rounded-full bg-warn" />
          Sedang {m.midPct}%
        </span>
        <span>
          <i className="mr-1 inline-block size-2 rounded-full bg-bad" />
          Tinggi {m.highPct}%
        </span>
      </p>
      <p className="text-[11px] text-ink-3" data-intensity-count>
        {m.runs} dari {m.totalRuns} lari punya rekaman HR · patokan ±{MIX_LOW_TARGET}% rendah
      </p>
      {!compact && adv && (
        <p className={`text-xs ${adv.tone === 'warn' ? 'text-warn' : 'text-ok'}`} data-intensity-advice={adv.tone}>
          {adv.text}
        </p>
      )}
      {!compact && !adv && <p className="text-xs text-ink-3">Data HR belum cukup (&lt; 4 lari) untuk memberi saran.</p>}
    </div>
  )
}
