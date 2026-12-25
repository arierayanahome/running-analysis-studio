import { ArrowRight, Check, CircleHelp, HeartPulse, X } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { recoveryStage, type PostRaceDay, type Readiness, type Recovery } from '../../modules/recovery'

const STATUS_ICON = {
  ok: <Check size={14} className="text-ok" aria-label="Terpenuhi" />,
  no: <X size={14} className="text-warn" aria-label="Belum" />,
  unknown: <CircleHelp size={14} className="text-ink-3" aria-label="Belum bisa dinilai" />,
}

/** Kartu Beranda setelah lomba: tahap pemulihan hari ini + pengingat check-in H+1..H+3. */
export function RecoveryCard({ r, readiness, checkedInToday, onCheckin, flat = false }: { r: Recovery; readiness: Readiness; checkedInToday: boolean; onCheckin: () => void; flat?: boolean }) {
  const st = recoveryStage(r)
  const pct = Math.min(100, (r.day / r.windowDays) * 100)
  return (
    <section className={flat ? 'py-2' : 'snap-start rounded-2xl border border-ok/30 bg-ok/5 px-4 py-3'} data-home-recovery={st.stage} data-day={r.day}>
      <a href={hrefFor('training', 'plan', 'race', r.race.id)} className="flex items-center gap-3">
        <HeartPulse size={18} className="shrink-0 text-ok" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">Pemulihan {r.race.name}</p>
          <p className="text-xs text-ink-2">
            H+{r.day} dari ±{r.windowDays} hari{r.fun ? ' · lomba santai' : ''} · hasil & rencana vs aktual
          </p>
        </div>
        <ArrowRight size={16} className="shrink-0 text-ink-3" aria-hidden />
      </a>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className="h-full rounded-full bg-ok" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-sm font-medium text-ink" data-recovery-stage>
        {st.title}
      </p>
      <p className="text-xs text-ink-2">{st.text}</p>
      {st.stage === 'open' && (
        <p className={cn('mt-1 text-xs', readiness.ready === true ? 'text-ok' : 'text-ink-2')} data-recovery-ready={String(readiness.ready)}>
          {readiness.text}
        </p>
      )}
      {r.day <= 3 && !checkedInToday && (
        <button type="button" onClick={onCheckin} className="mt-2 h-9 w-full rounded-xl border border-ok/40 text-xs font-medium text-ok" data-recovery-checkin>
          Check-in H+{r.day}: nyeri, lelah, pegal (±30 detik)
        </button>
      )}
    </section>
  )
}

/** Bagian "Pemulihan" di halaman lomba. */
export function RecoveryDetail({ r, days, readiness }: { r: Recovery; days: PostRaceDay[]; readiness: Readiness }) {
  const st = recoveryStage(r)
  return (
    <div className="space-y-3" data-race-recovery={st.stage}>
      <div>
        <p className="text-sm font-medium text-ink">
          H+{r.day} · {st.title}
        </p>
        <p className="text-xs text-ink-2">{st.text}</p>
        <p className="mt-1 text-[11px] text-ink-3">
          Patokan umum lomba {r.fun ? 'santai' : 'Kejar PB'} {r.race.distanceKm.toLocaleString('id-ID')} km: ±{r.windowDays} hari tanpa sesi berat (sampai {formatDate(r.hardFrom)}). Bukan saran medis.
        </p>
      </div>
      <div>
        <p className="mb-1 text-xs font-medium text-ink-2">Cek H+1 – H+3</p>
        <ul className="grid grid-cols-3 gap-1.5" data-post-race-days>
          {[1, 2, 3].map((n) => {
            const d = days.find((x) => x.day === n)
            const tone = !d ? 'border-line text-ink-3' : d.pain === null ? 'border-line text-ink-3' : d.pain > 0 ? 'border-warn/50 text-warn' : 'border-ok/40 text-ok'
            return (
              <li key={n} className={cn('rounded-lg border px-2 py-1.5 text-center text-[11px]', tone)} data-post-day={n} data-pain={d?.pain ?? 'none'}>
                <p className="font-semibold">H+{n}</p>
                <p>{!d ? 'belum' : d.pain === null ? 'tanpa check-in' : d.pain > 0 ? `nyeri ${d.pain}/10` : 'tanpa nyeri'}</p>
              </li>
            )
          })}
        </ul>
        {days.some((d) => (d.pain ?? 0) > 0) && (
          <p className="mt-1 text-xs text-warn">
            {days.flatMap((d) => d.painAreas).join(', ')}. Jalan kaki/istirahat; bila nyeri tajam, bertambah, atau mengubah langkah → dokter/fisioterapis. Aplikasi tidak mendiagnosis cedera.
          </p>
        )}
      </div>
      <div>
        <p className="mb-1 text-xs font-medium text-ink-2">Kapan aman balik ke sesi berat</p>
        <ul className="space-y-1.5" data-return-checks>
          {readiness.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-xs" data-return-check={c.id} data-status={c.status}>
              <span className="mt-0.5 shrink-0">{STATUS_ICON[c.status]}</span>
              <span className="min-w-0">
                <span className="text-ink">{c.label}</span>
                <span className="block text-ink-3">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className={cn('mt-2 rounded-lg px-2 py-1.5 text-xs', readiness.ready === true ? 'bg-ok/10 text-ok' : 'bg-surface-2 text-ink-2')} data-return-ready={String(readiness.ready)}>
          {readiness.text}
        </p>
      </div>
    </div>
  )
}
