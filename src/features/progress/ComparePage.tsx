import { AlertTriangle, ArrowLeft, Info } from 'lucide-react'
import { useMemo } from 'react'
import { hrefFor } from '../../app/router'
import { GROUPS } from '../../components/metrics/MetricItems'
import { Card } from '../../components/ui/Card'
import { CONFIDENCE } from '../../components/ui/ConfidenceBadge'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { CAMERA_ANGLE_LABEL } from '../../lib/labels'
import type { Metric } from '../../modules/biomechanics/types'
import { compareSessions, loadSessionWithMetrics, type MetricComparison } from '../../modules/progress'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Session } from '../../modules/storage/types'
import { COMPARABILITY, DOT, fmtNum, fmtWithUnit } from './shared'

function Val({ m }: { m: Metric | null }) {
  if (!m) return <span className="text-xs text-ink-3">—</span>
  return (
    <span className="inline-flex flex-col items-end">
      <span className="tabular-nums text-ink">{m.value === null ? <span className="text-xs text-ink-3">Tidak diketahui</span> : fmtWithUnit(m.value, m.unit)}</span>
      <span className="inline-flex items-center gap-1 text-[10px] text-ink-3">
        <span className={cn('size-1.5 rounded-full', DOT[m.confidence])} aria-hidden />
        {CONFIDENCE[m.confidence].label}
      </span>
    </span>
  )
}

function Delta({ c }: { c: MetricComparison }) {
  if (c.status === 'not-compared') return <span className="text-[11px] text-ink-3">Tidak dibandingkan</span>
  if (c.status === 'no-change')
    return (
      <span className="text-[11px] text-ink-2">
        Tidak berubah bermakna{c.delta !== null && <> ({c.delta >= 0 ? '+' : '−'}{fmtNum(Math.abs(c.delta), c.unit)})</>}
      </span>
    )
  const up = c.delta! > 0
  return (
    <span className="text-[11px] font-medium text-volt">
      Berubah: {up ? 'naik' : 'turun'} {up ? '+' : '−'}
      {fmtWithUnit(Math.abs(c.delta!), c.unit)}
    </span>
  )
}

function Head({ s, tag }: { s: Session; tag: string }) {
  return (
    <a href={hrefFor('history', s.id)} className="min-w-0 flex-1 rounded-xl bg-surface-2 p-2.5">
      <p className="text-[11px] text-ink-3">{tag}</p>
      <p className="truncate text-sm font-medium text-ink">{formatDate(s.date)}</p>
      <p className="truncate text-[11px] text-ink-2">{CAMERA_ANGLE_LABEL[s.cameraAngle]}</p>
    </a>
  )
}

export function ComparePage({ a, b }: { a: string; b: string }) {
  const q = useLiveQuery(async () => {
    const db = getDb()
    return Promise.all([loadSessionWithMetrics(db, a), loadSessionWithMetrics(db, b)])
  }, [a, b])
  const result = useMemo(() => (q.status === 'ready' && q.data[0] && q.data[1] ? compareSessions(q.data[0], q.data[1]) : null), [q])

  const back = (
    <a href={hrefFor('history')} className="inline-flex items-center gap-1 text-sm text-volt">
      <ArrowLeft size={15} aria-hidden /> Riwayat
    </a>
  )
  if (q.status === 'loading') return <p className="py-10 text-center text-sm text-ink-3">Memuat…</p>
  if (q.status === 'error' || !result || q.status !== 'ready')
    return (
      <div className="space-y-4 pt-2">
        {back}
        <Card>
          <p className="text-sm text-ink-2">Salah satu sesi tidak ditemukan. Mungkin sudah dihapus.</p>
        </Card>
      </div>
    )
  const [sa, sb] = q.data as [NonNullable<(typeof q.data)[0]>, NonNullable<(typeof q.data)[1]>]
  const comp = COMPARABILITY[result.comparability.level]
  const changed = result.metrics.filter((m) => m.status === 'changed').length

  return (
    <div className="space-y-3">
      <header className="pb-1 pt-2">
        {back}
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">Bandingkan sesi</h1>
      </header>
      <div className="flex gap-2">
        <Head s={sa.session} tag="A · lebih lama" />
        <Head s={sb.session} tag="B · lebih baru" />
      </div>

      <Card>
        <div data-comparability={result.comparability.level} className="flex items-center justify-between gap-2">
          <span className="text-sm text-ink-2">Keterbandingan</span>
          <StatusBadge tone={comp.tone}>{comp.label}</StatusBadge>
        </div>
        {result.comparability.reasons.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-ink-2">
            {result.comparability.reasons.map((r) => (
              <li key={r} className="flex gap-1.5">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 text-warn" aria-hidden />
                {r}
              </li>
            ))}
          </ul>
        )}
        {result.comparability.level !== 'not-comparable' && (
          <p className="mt-2 text-xs text-ink-3">
            {changed} metrik berubah melebihi variasi gabungan kedua sesi. Metrik Low/Insufficient tidak dibandingkan.
          </p>
        )}
      </Card>

      {result.comparability.level === 'not-comparable' ? (
        <Card>
          <p className="text-sm text-ink-2">Kedua sesi tidak sebanding, jadi angkanya tidak dibandingkan. Pilih dua sesi dengan sudut kamera yang sama.</p>
        </Card>
      ) : (
        GROUPS.map((g) => {
          const rows = result.metrics.filter((m) => m.category === g.category)
          if (!rows.length) return null
          return (
            <Card key={g.category} title={g.title} icon={g.icon}>
              <div className="flex gap-2 text-[11px] text-ink-3" aria-hidden>
                <span className="flex-1" />
                <span className="w-20 text-right">A</span>
                <span className="w-20 text-right">B</span>
              </div>
              <ul className="divide-y divide-line">
                {rows.map((c) => (
                  <li key={c.key} data-compare={c.key} data-status={c.status} className="py-2.5">
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 text-sm text-ink">{c.label}</p>
                      <div className="w-20 text-right text-sm">
                        <Val m={c.a} />
                      </div>
                      <div className="w-20 text-right text-sm">
                        <Val m={c.b} />
                      </div>
                    </div>
                    <div className="mt-0.5 flex justify-between gap-2">
                      <Delta c={c} />
                      {c.reason && c.status === 'not-compared' && <span className="text-right text-[10px] text-ink-3">{c.reason}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )
        })
      )}

      <p className="flex gap-1.5 px-1 text-xs text-ink-3">
        <Info size={13} className="mt-0.5 shrink-0" aria-hidden />
        "Berubah" artinya selisih lebih besar dari variasi antar-langkah kedua sesi, bukan berarti teknik membaik atau memburuk. Satu angka yang berubah
        belum cukup untuk menyimpulkan perubahan teknik — perhatikan pola di beberapa sesi yang sebanding (tab Progres).
      </p>
    </div>
  )
}
