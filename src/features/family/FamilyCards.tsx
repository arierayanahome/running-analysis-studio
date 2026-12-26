import { Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { useToday } from '../../lib/today'
import { agoText, cardWeek, daysBetween, type FamilyCard } from '../../modules/family'
import { formatRaceTime } from '../../modules/insights'
import { FamilyShareButton, useFamily, useMyFamilyCard } from './FamilyShare'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** ▲/▼ kecil: better = 1 naik membaik (VO2max), -1 turun membaik (waktu 5K). */
function Arrow({ now, prev, better }: { now: number | null; prev: number | null; better: 1 | -1 }) {
  if (now === null || prev === null || now === prev) return null
  const up = now > prev
  return <span className={cn('font-semibold', up === better > 0 ? 'text-ok' : 'text-low')}>{up ? ' ▲' : ' ▼'}</span>
}

/** Satu orang: km bulan ini, lari minggu ini / target, streak, VO2max & 5K (arah saja), lari terakhir. Tanpa detail. */
export function MemberRow({ c, me = false, action }: { c: FamilyCard; me?: boolean; action?: ReactNode }) {
  const today = useToday()
  const km = c.km[c.km.length - 1] ?? 0
  const prevKm = c.km[c.km.length - 2] ?? null
  const pct = prevKm ? Math.round(((km - prevKm) / prevKm) * 100) : null
  const { runs, thisWeek } = cardWeek(c, today)
  const stale = !me && daysBetween(c.t, today) > 14
  const facts = [
    c.streak > 0 && `Streak ${c.streak} minggu`,
    c.vo2[0] !== null && (
      <span key="vo2">
        VO2max {n1(c.vo2[0])}
        <Arrow now={c.vo2[0]} prev={c.vo2[1]} better={1} />
      </span>
    ),
    c.p5[0] !== null && (
      <span key="p5">
        5K {formatRaceTime(c.p5[0])}
        <Arrow now={c.p5[0]} prev={c.p5[1]} better={-1} />
      </span>
    ),
  ].filter(Boolean)
  return (
    <li className={cn('space-y-1.5 py-2.5', stale && 'opacity-60')} data-family-member={me ? 'me' : c.id}>
      <div className="flex items-baseline gap-2">
        <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
          {me ? 'Kamu' : c.name}
          {!me && <span className="ml-2 text-[13px] font-normal text-ink-3">update {agoText(c.t, today)}</span>}
        </p>
        <p className="shrink-0 text-[13px] text-ink-2">{c.last ? `Lari ${agoText(c.last, today)}` : 'Belum lari'}</p>
        {action}
      </div>
      <div className="flex items-center gap-3">
        <p className="shrink-0 text-[20px] font-bold leading-none text-ink tabular-nums" data-family-km>
          {n1(km)} km
          <span className="ml-1.5 text-[13px] font-normal text-ink-3">{SHORT[Number(c.t.slice(5, 7)) - 1]}</span>
          {pct !== null && pct !== 0 && <span className={cn('ml-1.5 text-[13px] font-semibold', pct > 0 ? 'text-ok' : 'text-low')}>{pct > 0 ? '▲' : '▼'} {Math.abs(pct)}%</span>}
        </p>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <div className="flex flex-1 gap-0.5" aria-hidden>
            {Array.from({ length: c.target }, (_, i) => (
              <span key={i} className={cn('h-2 flex-1 rounded-full', i < runs ? (thisWeek ? 'bg-volt' : 'bg-ink-3') : 'bg-line-strong')} />
            ))}
          </div>
          <span className="shrink-0 text-[13px] text-ink-2 tabular-nums" data-family-week>
            {runs}/{c.target} {thisWeek ? 'minggu ini' : 'minggu lalu'}
          </span>
        </div>
      </div>
      {facts.length > 0 && (
        <p className="flex flex-wrap gap-x-3 text-[13px] text-ink-2 tabular-nums">
          {facts.map((f, i) => (
            <span key={i}>{f}</span>
          ))}
        </p>
      )}
    </li>
  )
}

/** Kartu Beranda "Keluarga" (11E): saya + anggota yang pernah mengirim tautan. */
export function FamilyHomeCard() {
  const fam = useFamily()
  const mine = useMyFamilyCard()
  if (!fam) return null
  // Paket S: belum ada anggota → satu baris ringkas + tombol garis "Kirim" (bukan tombol kuning besar)
  if (fam.members.length === 0)
    return (
      <section className="snap-start rounded-2xl border border-line bg-surface p-3" data-family-card data-family-row>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2" aria-hidden>
            <Users size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-medium text-ink">
              Keluarga{' '}
              <a href={hrefFor('dashboard', 'family')} className="ml-1 text-xs font-medium text-volt" data-family-manage>
                Kelola
              </a>
            </p>
            <p className="text-xs text-ink-3">Kirim progres umum via WhatsApp · tanpa GPS</p>
          </div>
          <FamilyShareButton pill />
        </div>
      </section>
    )
  return (
    <Card
      title="Keluarga"
      icon={<Users size={14} aria-hidden />}
      action={
        <a href={hrefFor('dashboard', 'family')} className="text-xs font-medium text-volt" data-family-manage>
          Kelola
        </a>
      }
    >
      <div className="space-y-2" data-family-card>
        <ul className="divide-y divide-line">
          {mine && <MemberRow c={mine} me />}
          {fam.members.map((m) => (
            <MemberRow key={m.card.id} c={m.card} />
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <FamilyShareButton pill />
        </div>
      </div>
    </Card>
  )
}
