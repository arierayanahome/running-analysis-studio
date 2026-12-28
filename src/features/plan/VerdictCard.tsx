/**
 * 15P tahap 2: kartu keputusan mingguan (Lanjut / Tahan / Turunkan / Data kurang / Tidak dinilai).
 * Versi lengkap di Jadwal (sinyal + cakupan data + usulan), versi ringkas di Latihan hari ini — sumbernya satu catatan
 * `plan.holds` sehingga isinya selalu sama. Aksi membaca rencana terbaru dari database (tidak memakai salinan lama).
 */
import { Undo2 } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { formatDate } from '../../lib/format'
import { addDays, applyVerdict, DAY_SHORT, dayOfWeek, getActivePlan, keepVerdict, saveHold, undoVerdict, verdictLabel } from '../../modules/plan'
import { getDb } from '../../modules/storage'
import type { PlanHold, PlanWorkout, VerdictKind, VerdictSignalKey } from '../../modules/storage/types'

const SIGNAL_LABEL: Record<VerdictSignalKey, string> = {
  load: 'Beban 7 hari vs 4 minggu',
  rpe: 'RPE sesi kunci',
  hr: 'HR sesi kunci',
  morning: 'HRV/RHR pagi · rata-rata 7 hari',
  easy: 'Easy terlalu cepat',
}
const TONE: Record<VerdictKind, string> = {
  go: 'border-ok/40 bg-ok/10 text-ok',
  hold: 'border-warn/40 bg-warn/10 text-warn',
  down: 'border-bad/40 bg-bad/10 text-bad',
  nodata: 'border-line bg-surface-2 text-ink-2',
  skip: 'border-line bg-surface-2 text-ink-2',
}
const CONF = { high: 'Tinggi', medium: 'Sedang', low: 'Rendah' } as const
const km = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })}\u00a0km`)

export async function verdictAction(kind: 'apply' | 'keep' | 'undo', week: string, today: string): Promise<void> {
  const db = getDb()
  const a = await getActivePlan(db)
  if (!a) return
  const r = kind === 'apply' ? applyVerdict(a.plan, a.workouts, week, today) : kind === 'undo' ? undoVerdict(a.plan, a.workouts, week) : ((p) => (p ? { plan: p, changed: [] } : null))(keepVerdict(a.plan, week))
  if (r) await saveHold(db, r.plan, r.changed)
}

export function VerdictPill({ kind }: { kind: VerdictKind }) {
  return (
    <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE[kind]}`} data-verdict-pill={kind}>
      {verdictLabel(kind)}
    </span>
  )
}

const countText = (h: PlanHold) => (h.verdict === 'nodata' ? `${h.withData ?? 0} dari 5 sinyal berdata` : `${h.heavy ?? 0} berat dari ${h.withData ?? 0} sinyal berdata`)

/** Baris usulan: "Kam · Tempo 8 km → Easy 6 km". Sebelum dipakai: dari sesi sekarang; sesudahnya: dari jarak asli. */
function changeRows(h: PlanHold, workouts: readonly PlanWorkout[]) {
  const byId = new Map(workouts.map((w) => [w.id, w]))
  const orig = new Map((h.orig ?? []).map((o) => [o.id, o]))
  return (h.changes ?? []).flatMap((c) => {
    const w = byId.get(c.id)
    if (!w) return []
    const o = h.status === 'applied' ? orig.get(c.id) : undefined
    const fromTitle = o?.prev?.title ?? w.title
    const fromKm = o ? o.km : w.distanceKm
    return [{ id: c.id, day: DAY_SHORT[dayOfWeek(w.date)], from: `${fromTitle} ${km(fromKm)}`, to: c.easy ? `Easy ${km(c.km)}` : km(c.km), easy: !!c.easy, title: fromTitle }]
  })
}

function Buttons({ h, today, small = false }: { h: PlanHold; today: string; small?: boolean }) {
  const cls = small ? 'h-8 text-xs' : 'h-9 text-xs'
  if (h.status === 'pending' || h.status === 'kept')
    return (
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void verdictAction('apply', h.week, today)} className={`${cls} rounded-full bg-volt font-semibold text-volt-ink`} data-verdict-apply>
          {small ? 'Pakai' : 'Pakai penyesuaian'}
        </button>
        <button
          type="button"
          disabled={h.status === 'kept'}
          onClick={() => void verdictAction('keep', h.week, today)}
          className={`${cls} rounded-full border border-line text-ink-2 disabled:opacity-60`}
          data-verdict-keep
          aria-pressed={h.status === 'kept'}
        >
          {h.status === 'kept' ? 'Tetap dipilih' : 'Tetap sesuai rencana'}
        </button>
      </div>
    )
  if (h.status === 'applied')
    return (
      <button type="button" onClick={() => void verdictAction('undo', h.week, today)} className="mt-2 inline-flex items-center gap-1 text-xs text-ink-2" data-verdict-undo>
        <Undo2 size={12} aria-hidden /> Kembali ke rencana awal
      </button>
    )
  return null
}

/** Kartu lengkap — Jadwal. */
export function VerdictCard({ h, workouts, today }: { h: PlanHold; workouts: readonly PlanWorkout[]; today: string }) {
  const kind = h.verdict!
  if (kind === 'skip')
    return (
      <p className="rounded-xl border border-line px-3 py-2 text-xs text-ink-3" data-verdict={kind}>
        <b className="font-medium text-ink-2">Penilaian minggu: tidak dinilai.</b> {h.reason}
      </p>
    )
  const prev = addDays(h.week, -7)
  const rows = changeRows(h, workouts)
  return (
    <section className="rounded-2xl border border-line bg-surface p-3" data-verdict={kind} data-verdict-status={h.status ?? 'none'}>
      <p className="flex items-center justify-between text-[11px] tracking-wide text-ink-3">
        <span>PENILAIAN MINGGU LALU</span>
        <span className="font-medium text-volt">
          {formatDate(prev)} – {formatDate(addDays(prev, 6))}
        </span>
      </p>
      <div className="mt-2 flex items-center gap-2">
        <VerdictPill kind={kind} />
        <span className="min-w-0 flex-1 text-xs text-ink-2">{countText(h)}</span>
        {h.confidence && <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-2" data-verdict-conf>{CONF[h.confidence]}</span>}
      </div>
      <p className="mt-2 text-sm text-ink">{h.reason}</p>
      {h.signals && (
        <ul className="mt-2" data-verdict-signals>
          {h.signals.map((s) => (
            <li key={s.key} className="grid grid-cols-[10px_1fr_auto] items-start gap-2 border-t border-line py-1.5 text-xs" data-verdict-signal={s.key} data-heavy={s.heavy === null ? 'none' : s.heavy ? '1' : '0'}>
              <span className={`mt-1 size-2 rounded-full ${s.heavy === null ? 'bg-line' : s.heavy ? 'bg-warn' : 'bg-ok'}`} aria-label={s.heavy === null ? 'tanpa data' : s.heavy ? 'berat' : 'wajar'} />
              <span className="min-w-0">
                <span className="text-ink">{SIGNAL_LABEL[s.key]}</span>
                <span className="block text-[11px] text-ink-3">{s.detail}</span>
                <span className={`block text-[11px] ${s.partial || s.heavy === null ? 'text-warn' : 'text-ink-3'}`} data-verdict-cov>
                  {s.cov}
                </span>
              </span>
              <span className="font-semibold tabular-nums text-ink">{s.value}</span>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && (
        <div className="mt-2 rounded-xl border border-line bg-surface-2 p-2.5 text-xs" data-verdict-changes>
          <p className="mb-1 text-ink-3">{h.status === 'applied' ? 'Diterapkan minggu ini' : 'Usulan minggu ini'}</p>
          {rows.map((r) => (
            <p key={r.id} className="flex justify-between gap-2 py-0.5">
              <span className="text-ink-2">{r.day}</span>
              <span>
                <span className="mr-1.5 text-ink-3 line-through">{r.from}</span>
                <span className="text-ink">{r.to}</span>
              </span>
            </p>
          ))}
          <p className="mt-1 flex justify-between border-t border-line pt-1.5">
            <b className="font-semibold">Total</b>
            <span>
              <span className="mr-1.5 text-ink-3 line-through">{km(h.fromKm)}</span>
              <b className="font-semibold">{km(h.toKm)}</b>
            </span>
          </p>
        </div>
      )}
      <Buttons h={h} today={today} />
      {h.status === 'pending' && <p className="mt-2 text-[11px] text-ink-3">Belum dipilih = jadwal tetap rencana awal. Bisa diubah kapan saja minggu ini.</p>}
    </section>
  )
}

/** Versi ringkas — Latihan hari ini. null = tidak ada yang perlu ditampilkan (baris program biasa dipakai). */
export function VerdictStrip({ h, workouts, today }: { h: PlanHold; workouts: readonly PlanWorkout[]; today: string }) {
  const kind = h.verdict!
  if (h.status === 'pending' && (kind === 'hold' || kind === 'down' || kind === 'go')) {
    const easy = changeRows(h, workouts).filter((r) => r.easy)
    return (
      <div className="mt-3 rounded-xl border border-warn/35 bg-warn/5 p-2.5" data-verdict-strip="pending">
        <div className="flex items-center gap-2 text-xs">
          <VerdictPill kind={kind} />
          <span className="min-w-0 flex-1 text-ink-2">Minggu ini · {kind === 'go' ? 'kenaikan dibatasi' : `${h.heavy ?? 0} dari ${h.withData ?? 0} berat`}</span>
          {h.confidence && <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-2">{CONF[h.confidence]}</span>}
        </div>
        <p className="mt-1.5 text-xs text-ink">
          Usulan: total <b className="font-semibold">{km(h.toKm)}</b> (rencana {km(h.fromKm)})
          {easy.map((r) => `, ${r.title} ${r.day} → ${r.to}`).join('')}.
        </p>
        <Buttons h={h} today={today} small />
        <a href={hrefFor('training', 'plan')} className="mt-1.5 block text-xs text-volt" data-verdict-detail>
          Detail sinyal di Jadwal ›
        </a>
      </div>
    )
  }
  if (h.status === 'applied')
    return (
      <p className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2 text-xs text-ink-2" data-verdict-strip="applied">
        <span className="flex items-center gap-2">
          <VerdictPill kind={kind} /> Minggu ini {km(h.toKm)} (rencana {km(h.fromKm)})
        </span>
        <button type="button" onClick={() => void verdictAction('undo', h.week, today)} className="inline-flex shrink-0 items-center gap-1 text-ink-2" data-verdict-undo>
          <Undo2 size={12} aria-hidden /> Kembali
        </button>
      </p>
    )
  return null
}
