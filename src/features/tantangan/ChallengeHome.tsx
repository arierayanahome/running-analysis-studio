import { Target } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import type { ChallengeItem } from './load'

const href = hrefFor('runs', 'progress', 'tantangan')

function Bar({ it }: { it: ChallengeItem }) {
  const pct = Math.min(100, Math.round((it.p.value / it.p.target) * 100))
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
      <div className={`h-full rounded-full ${it.p.done ? 'bg-ok' : 'bg-volt'}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

function Rows({ items, rest }: { items: ChallengeItem[]; rest: boolean }) {
  return (
    <div className="space-y-3">
      {items.map((it) => (
        <div key={it.c.id} className="space-y-1.5" data-home-challenge={it.c.kind} data-done={it.p.done ? '1' : '0'}>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-ink">{it.title}</p>
            {it.p.done && <span className="text-xs font-medium text-ok">Tercapai</span>}
          </div>
          <Bar it={it} />
          <p className="text-xs text-ink-2" data-home-challenge-line>
            {it.line}
          </p>
        </div>
      ))}
      {rest && (
        <p className="text-xs text-ink-3" data-home-challenge-rest>
          Sedang pemulihan — progres tetap dicatat, tidak perlu dikejar.
        </p>
      )}
    </div>
  )
}

/** Paket C: kartu Beranda (Lengkap). Tanpa tantangan → satu baris ajakan. */
export function ChallengeCard({ items, rest }: { items: ChallengeItem[]; rest: boolean }) {
  return (
    <Card title="Tantangan bulan ini" icon={<Target size={14} aria-hidden />} action={<a href={href} className="text-xs text-volt" data-home-challenge-manage>Atur</a>}>
      {items.length ? (
        <Rows items={items} rest={rest} />
      ) : (
        <a href={href} className="block text-sm text-ink-2" data-home-challenge-empty>
          Pasang tantangan bulan ini <span className="text-volt">→</span>
        </a>
      )}
    </Card>
  )
}

/** Paket C / 15H: versi Ringkas — satu baris per tantangan (nama · bar · angka); sisa hari di judul. Hanya bila ada tantangan aktif. */
export function ChallengeStrip({ items, rest }: { items: ChallengeItem[]; rest: boolean }) {
  const open = items.find((it) => !it.p.done && !it.p.closed)
  const left = open?.p.daysLeft ?? items[0]?.p.daysLeft ?? 0
  const perDay = items.find((it) => it.c.kind === 'km' && !it.p.done && it.p.perDay !== null)
  return (
    <a href={href} className="block rounded-2xl border border-line bg-surface px-3.5 py-3" data-home-challenges="compact">
      <p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">
        <Target size={13} aria-hidden /> Tantangan bulan ini
        <span className="ml-auto font-semibold normal-case tracking-normal text-volt" data-home-challenge-left={left}>
          {left === 1 ? 'hari terakhir' : `${left} hari lagi`} ›
        </span>
      </p>
      <div className="space-y-1.5">
        {items.map((it) => (
          <div key={it.c.id} className="flex items-center gap-2" data-home-challenge={it.c.kind} data-done={it.p.done ? '1' : '0'} aria-label={`${it.title}: ${it.line}`}>
            <p className="w-[42%] min-w-0 truncate text-[13px] font-medium text-ink">{it.title}</p>
            <div className="min-w-0 flex-1">
              <Bar it={it} />
            </div>
            <span className={`w-[4.5rem] shrink-0 text-right text-[11px] tabular-nums ${it.p.done ? 'font-medium text-ok' : 'text-ink-2'}`} data-home-challenge-line>
              {it.p.done ? '✓ ' : ''}
              {fmtN(Math.min(it.p.value, 99999))}/{fmtN(it.p.target)}
            </span>
          </div>
        ))}
      </div>
      {perDay?.p.perDay != null && (
        <p className="mt-1.5 text-[11px] text-ink-3" data-home-challenge-perday>
          perlu rata-rata {fmtN(perDay.p.perDay)} km/hari untuk {perDay.title}
        </p>
      )}
      {rest && (
        <p className="mt-1.5 text-[11px] text-ink-3" data-home-challenge-rest>
          Sedang pemulihan — progres tetap dicatat, tidak perlu dikejar.
        </p>
      )}
    </a>
  )
}
const fmtN = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
