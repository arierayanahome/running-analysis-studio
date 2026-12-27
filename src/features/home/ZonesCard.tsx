import { Activity } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { easyPrevPct, MIX_LOW_TARGET, ZONE_LABEL, zoneMethodText, type ZonePeriod, type ZoneStats } from '../../modules/physio'
import { ConfPill } from '../physio/PhysioPanel'

const VIEW_KEY = 'rt40-zones-view'
const LABEL: Record<ZonePeriod, string> = { week: 'Mingguan', month: 'Bulanan', year: 'Tahunan' }
/** label periode sebelumnya untuk perbandingan porsi Mudah */
const PREV: Record<ZonePeriod, string> = { week: 'minggu lalu', month: '30 hari sebelumnya', year: 'tahun sebelumnya' }
const SPAN: Record<ZonePeriod, string> = { week: '7 hari terakhir', month: '30 hari terakhir', year: '365 hari terakhir' }
/** Warna Z1..Z5: dingin → panas. */
const ZONE_BAR = ['bg-sky', 'bg-ok', 'bg-warn', 'bg-low', 'bg-bad'] as const

const readView = (): ZonePeriod => {
  const v = typeof localStorage !== 'undefined' ? localStorage.getItem(VIEW_KEY) : null
  return v === 'month' || v === 'year' ? v : 'week'
}

/** "4 j 12 m" / "38 m" */
function fmtDur(sec: number): string {
  const m = Math.round(sec / 60)
  return m >= 60 ? `${Math.floor(m / 60)} j ${m % 60} m` : `${m} m`
}

/**
 * Zona HR (10J): waktu di Z1–Z5 dari rekaman HR per detik, dijumlah per periode (7/30/365 hari).
 * Tidak ada angka tanpa rekaman: bila belum ada lari ber-HR → "—". Keyakinan rendah bila zona masih perkiraan.
 */
export function ZonesCard({ stats }: { stats: ZoneStats | null }) {
  const [view, setView] = useState<ZonePeriod>(readView)
  const pick = (v: ZonePeriod) => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* hanya berlaku sesi ini */
    }
  }
  const p = stats?.periods[view] ?? null
  const d = p?.cur ?? null
  const easyPrev = p ? easyPrevPct(p) : null
  const max = d ? Math.max(1, ...d.pct) : 1
  // Paket S: HR maks belum diketahui → satu baris + tombol (tab periode tidak berarti tanpa zona)
  if (!stats)
    return (
      <section className="snap-start rounded-2xl border border-line bg-surface p-3" data-home-zones="none" data-zones-none="no-zones">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2" aria-hidden>
            <Activity size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-medium text-ink">
              Zona HR <span className="text-ink-3">—</span>
            </p>
            <p className="text-xs text-ink-3">Isi HR maks atau import lari ber-HR</p>
          </div>
          <a href={hrefFor('runs', 'progress', 'physio')} className="inline-flex h-9 shrink-0 items-center rounded-full border border-volt/60 px-3.5 text-[13px] font-semibold text-volt" data-zones-setup>
            Isi HR maks
          </a>
        </div>
      </section>
    )
  return (
    <Card
      title="Zona HR"
      icon={<Activity size={14} aria-hidden />}
      action={
        <a href={hrefFor('runs', 'progress', 'physio')} className="text-xs font-medium text-volt">
          Detail
        </a>
      }
    >
      <div role="tablist" aria-label="Periode zona HR" className="mb-3 flex rounded-xl bg-surface-2 p-0.5" data-zones-tabs>
        {(['week', 'month', 'year'] as ZonePeriod[]).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => pick(v)} className={`h-9 flex-1 rounded-lg text-xs font-medium ${view === v ? 'bg-volt text-volt-ink' : 'text-ink-2'}`} data-zones-tab={v}>
            {LABEL[v]}
          </button>
        ))}
      </div>
      <div data-home-zones={view} data-zones-confidence={p?.confidence ?? 'none'}>
        {!d ? (
          <p className="py-3 text-sm text-ink-2" data-zones-none="no-hr" data-avg-hr-only={p?.avgHrOnly ?? 0}>
            {p && p.avgHrOnly > 0
              ? `— · ${p.avgHrOnly} dari ${p.runsInPeriod} lari dalam ${SPAN[view]} hanya punya HR rata-rata (ringkasan activities.csv Strava). Zona butuh rekaman HR per detik: impor ulang ZIP arsip Strava (rekaman per lari ikut dibaca) atau file GPX/FIT dari Zepp.`
              : p && p.runsInPeriod === 0
                ? `— · Belum ada lari dalam ${SPAN[view]}.`
                : `— · Belum ada lari dengan rekaman HR dalam ${SPAN[view]}. Import GPX/FIT dari Zepp atau ZIP arsip Strava yang menyertakan detak jantung.`}
          </p>
        ) : (
          <>
            <p className="truncate text-xs text-ink-2" data-zones-coverage>
              {SPAN[view]} · <b className="font-medium text-ink">{fmtDur(d.totalSec)}</b> terekam HR · {d.runs} dari {d.totalRuns} lari
            </p>
            <ul className="mt-2 space-y-1.5" aria-label="Waktu di tiap zona">
              {[4, 3, 2, 1, 0].map((i) => (
                <li key={i} className="grid grid-cols-[4.6rem_3.6rem_1fr_4.2rem] items-center gap-1.5 text-[11px]" data-zone-row={i + 1} data-zone-pct={d.pct[i]}>
                  <span className="truncate font-medium text-ink">{ZONE_LABEL[i]}</span>
                  <span className="truncate tabular-nums text-ink-3" data-zone-range>
                    {stats.ranges[i]}
                  </span>
                  <span className="h-3 overflow-hidden rounded-full bg-surface-2">
                    <span className={`block h-full rounded-full ${ZONE_BAR[i]}`} style={{ width: `${d.pct[i] ? Math.max(3, (d.pct[i] / max) * 100) : 0}%` }} />
                  </span>
                  <span className="text-right tabular-nums text-ink">
                    <b className="font-semibold">{d.pct[i]}%</b>
                    <span className="block text-[10px] text-ink-3">{fmtDur(d.sec[i]!)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3" data-zones-easy={d.easyPct}>
              <div className="flex justify-between text-[11px]">
                <span className="text-ink-2">
                  Mudah (Z1–2) <b className="font-semibold text-ink">{d.easyPct}%</b>
                  {easyPrev !== null && (
                    <span className="text-ink-3" data-zones-easy-prev={easyPrev}>
                      {' '}
                      · {PREV[view]} {easyPrev}%
                    </span>
                  )}
                </span>
                <span className="text-ink-2">
                  Keras (Z3–5) <b className="font-semibold text-ink">{100 - d.easyPct}%</b>
                </span>
              </div>
              <div className="relative mt-1 h-2.5 rounded-full bg-bad/50" aria-hidden>
                <span className="block h-full rounded-l-full bg-ok" style={{ width: `${d.easyPct}%` }} />
                <span className="absolute -top-1 h-[18px] w-0.5 rounded bg-ink" style={{ left: `${MIX_LOW_TARGET}%` }} title={`Pola umum ±${MIX_LOW_TARGET}/20`} />
              </div>
              <p className="mt-1 text-[10px] text-ink-3">Garis = pola umum pelari jarak jauh ±{MIX_LOW_TARGET}% waktu di Z1–2 (patokan, bukan target wajib).</p>
            </div>
          </>
        )}
        <p className="mt-2 flex items-center gap-1.5 text-[10px] text-ink-3" data-zones-method={stats.zones.method}>
            <span className="min-w-0 flex-1">
              Batas zona {zoneMethodText(stats.zones)}
              {stats.reliable ? '' : ' · masih perkiraan (isi HR maks/LTHR agar akurat)'}
            </span>
            {p && <ConfPill c={p.confidence} />}
          </p>
      </div>
    </Card>
  )
}

const CONF_TEXT = { high: 'keyakinan tinggi', medium: 'keyakinan sedang', low: 'keyakinan rendah' } as const

/**
 * 15H: Zona HR 30 hari untuk Beranda Ringkas — satu bar Z1–Z5 + porsi Mudah. Ketuk → Zona HR lengkap.
 * Tanpa rekaman HR per detik → "—" + alasan singkat; HR maks belum diisi → satu baris + tombol.
 */
export function ZonesMini({ stats }: { stats: ZoneStats | null }) {
  const link = hrefFor('runs', 'progress', 'physio')
  if (!stats)
    return (
      <section className="rounded-2xl border border-line bg-surface px-3.5 py-3" data-zones-mini="none">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-medium text-ink">
              Zona HR <span className="text-ink-3">—</span>
            </p>
            <p className="text-xs text-ink-3">Isi HR maks atau import lari ber-HR</p>
          </div>
          <a href={link} className="inline-flex h-9 shrink-0 items-center rounded-full border border-volt/60 px-3.5 text-[13px] font-semibold text-volt" data-zones-setup>
            Isi HR maks
          </a>
        </div>
      </section>
    )
  const p = stats.periods.month
  const d = p.cur
  const prev = easyPrevPct(p)
  return (
    <a href={link} className="block rounded-2xl border border-line bg-surface px-3.5 py-3" data-zones-mini={d ? 'ok' : 'no-hr'} data-zones-confidence={p.confidence}>
      <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">
        <Activity size={13} aria-hidden /> Zona HR · 30 hari
        <span className="ml-auto normal-case tracking-normal text-ink-3">{d ? CONF_TEXT[p.confidence] : ''} ›</span>
      </p>
      {d ? (
        <>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[15px] font-semibold text-ink" data-zones-mini-easy={d.easyPct}>
              Mudah (Z1–2) {d.easyPct}%
            </span>
            {prev !== null && <span className="truncate text-[11px] text-ink-3">· 30 hari sebelumnya {prev}%</span>}
          </p>
          <div className="mt-1.5 flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`Waktu di zona: ${d.pct.map((v, i) => `Z${i + 1} ${v}%`).join(', ')}`}>
            {d.pct.map((v, i) => (v > 0 ? <span key={i} className={`h-full ${ZONE_BAR[i]}`} style={{ width: `${v}%` }} /> : null))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] tabular-nums text-ink-2" aria-hidden>
            {d.pct.map((v, i) => (
              <span key={i}>
                <b className="font-semibold text-ink">Z{i + 1}</b> {v}%
              </span>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-[15px] font-semibold text-ink-3">—</p>
          <p className="text-xs text-ink-3">
            {p.runsInPeriod === 0 ? 'Belum ada lari dalam 30 hari terakhir.' : p.avgHrOnly > 0 ? 'Butuh rekaman HR per detik (GPX/FIT Zepp atau ZIP arsip Strava).' : 'Belum ada lari dengan rekaman HR dalam 30 hari terakhir.'}
          </p>
        </>
      )}
    </a>
  )
}
