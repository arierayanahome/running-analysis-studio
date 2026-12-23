import { Activity, Bandage, ChevronRight, Lightbulb, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { hrefFor, navigate } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { cn } from '../../lib/cn'
import { CENTER_AREAS, PAIN_AREAS, PAIN_LABEL, SIDE_LABEL } from '../../modules/checkin'
import { deleteInjury, INJURY_LIMITS, injuryDay, injuryDraftError, injuryName, injurySuggestions, isActive, painSeries, painSummary, saveInjury, type PainPoint } from '../../modules/health'
import { getDb } from '../../modules/storage'
import { preventionFor } from '../../modules/strength'
import type { Checkin, Injury, PainArea, Side } from '../../modules/storage/types'

const fmtDate = (d: string, m: 'long' | 'short' = 'long') => new Date(`${d}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: m, year: 'numeric', timeZone: 'UTC' })

/** Batang skor nyeri 0–10 per check-in (hari tanpa check-in tidak digambar). */
function PainChart({ points, recovered }: { points: PainPoint[]; recovered: string | null }) {
  const W = 300
  const H = 100
  const P = 14
  const bw = Math.max(3, Math.min(18, (W - 2 * P) / points.length - 2))
  const x = (i: number) => P + ((i + 0.5) * (W - 2 * P)) / points.length
  const y = (v: number) => H - P - (v / 10) * (H - 2 * P)
  const ri = recovered ? points.findIndex((p) => p.date > recovered) : -1
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full" role="img" aria-label={`Skor nyeri dari ${points.length} check-in`} data-pain-chart>
      {[0, 5, 10].map((v) => (
        <g key={v}>
          <line x1={P} x2={W - P} y1={y(v)} y2={y(v)} className="stroke-line" strokeDasharray={v ? '3 3' : undefined} />
          <text x={2} y={y(v) + 3} className="fill-ink-3 text-[9px]">
            {v}
          </text>
        </g>
      ))}
      {ri > 0 && <line x1={x(ri) - (W - 2 * P) / points.length / 2} x2={x(ri) - (W - 2 * P) / points.length / 2} y1={P / 2} y2={H - P} className="stroke-ok" strokeDasharray="2 2" />}
      {points.map((p, i) => (
        <rect key={p.date} x={x(i) - bw / 2} y={y(Math.max(p.score, 0.15))} width={bw} height={H - P - y(Math.max(p.score, 0.15))} rx={1.5} className={p.score >= 4 ? 'fill-warn' : p.score > 0 ? 'fill-volt' : 'fill-ink-3'} data-pain-bar={p.score} />
      ))}
    </svg>
  )
}

function InjuryEditor({ editing, today, preset }: { editing: Injury | null; today: string; preset: { area: PainArea; side: Side | null } | null }) {
  const [area, setArea] = useState<PainArea>(editing?.area ?? preset?.area ?? 'knee')
  const [side, setSide] = useState<Side | null>(editing ? editing.side : preset ? preset.side : 'L')
  const [label, setLabel] = useState(editing?.label ?? '')
  const [start, setStart] = useState(editing?.startDate ?? today)
  const [recovered, setRecovered] = useState<string | null>(editing?.recoveredDate ?? null)
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [error, setError] = useState<string | null>(null)
  const pickArea = (a: PainArea) => {
    setArea(a)
    setSide(CENTER_AREAS.includes(a) ? null : (side ?? 'L'))
  }
  const save = async () => {
    const input = { area, side, label: label.trim(), startDate: start, recoveredDate: recovered, notes: notes.trim() }
    const err = injuryDraftError(input, today)
    if (err) return setError(err)
    const row = await saveInjury(getDb(), input, editing?.id ?? null)
    navigate('health', 'injury', row.id)
  }
  const input = 'h-10 w-full rounded-lg border border-line bg-surface-2 px-2 text-sm text-ink'
  const chip = (on: boolean) => cn('rounded-full border px-3 py-1.5 text-xs font-medium', on ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2')
  return (
    <div className="space-y-2.5" data-injury-editor={editing ? 'edit' : 'new'}>
      <Card title={editing ? 'Ubah catatan cedera' : 'Catat cedera'}>
        <div className="space-y-3 text-sm">
          <div>
            <p className="mb-1.5 text-xs text-ink-2">Area</p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Area cedera">
              {PAIN_AREAS.map((a) => (
                <button key={a} type="button" role="radio" aria-checked={area === a} onClick={() => pickArea(a)} className={chip(area === a)} data-injury-area={a}>
                  {PAIN_LABEL[a]}
                </button>
              ))}
            </div>
          </div>
          {!CENTER_AREAS.includes(area) && (
            <div>
              <p className="mb-1.5 text-xs text-ink-2">Sisi</p>
              <div className="flex gap-1.5" role="radiogroup" aria-label="Sisi">
                {(['L', 'R'] as const).map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => setSide(s)} className={chip(side === s)} data-injury-side={s}>
                    {SIDE_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="block space-y-1">
            <span className="text-xs text-ink-2">Keterangan singkat (opsional, mis. dari dokter)</span>
            <input value={label} maxLength={INJURY_LIMITS.label} onChange={(e) => setLabel(e.target.value)} className={input} data-injury-label />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-xs text-ink-2">Mulai</span>
              <input type="date" value={start} max={today} onChange={(e) => setStart(e.target.value)} className={input} data-injury-start />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-ink-2">Pulih</span>
              {recovered === null ? (
                <button type="button" onClick={() => setRecovered(today)} className="h-10 w-full rounded-lg border border-dashed border-line text-xs text-ink-2" data-injury-set-recovered>
                  Masih aktif — set pulih
                </button>
              ) : (
                <input type="date" value={recovered} min={start} max={today} onChange={(e) => setRecovered(e.target.value || null)} className={input} data-injury-recovered />
              )}
            </label>
          </div>
          {recovered !== null && (
            <button type="button" onClick={() => setRecovered(null)} className="text-xs font-medium text-ink-2">
              Hapus tanggal pulih (masih aktif)
            </button>
          )}
          <label className="block space-y-1">
            <span className="text-xs text-ink-2">Catatan dokter / fisioterapis (opsional)</span>
            <textarea value={notes} maxLength={INJURY_LIMITS.notes} onChange={(e) => setNotes(e.target.value)} rows={4} className="w-full rounded-lg border border-line bg-surface-2 p-2 text-sm text-ink" data-injury-notes />
          </label>
        </div>
      </Card>
      {error && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad" data-injury-error>
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => void save()} className="h-11 flex-1 rounded-xl bg-volt text-sm font-medium text-volt-ink" data-injury-save>
          Simpan
        </button>
        <a href={editing ? hrefFor('health', 'injury', editing.id) : hrefFor('health', 'injury')} className="px-2 text-sm font-medium text-ink-2">
          Batal
        </a>
      </div>
    </div>
  )
}

/** Saran program pencegahan untuk area cedera ini (penguatan, bukan pengobatan). */
function PreventionLinks({ inj, active }: { inj: Injury; active: boolean }) {
  const list = preventionFor(inj.area)
  if (!list.length) return null
  return (
    <Card title="Program pencegahan" icon={<ShieldCheck size={14} aria-hidden />}>
      <ul className="space-y-1" data-injury-prevention>
        {list.map((t) => (
          <li key={t.id}>
            <a href={hrefFor('training', 'strength', 'prevent', t.id)} className="flex items-center gap-2 py-1.5 text-sm font-medium text-ink" data-injury-prevention-link={t.id}>
              <span className="flex-1">{t.name}</span>
              <span className="text-xs font-normal text-ink-3">±{t.minutes} mnt</span>
              <ChevronRight size={14} className="text-ink-3" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3" data-injury-prevention-note>
        {active
          ? 'Untuk mencegah kambuh, bukan mengobati. Selama masih nyeri, mulai hanya bila dokter/fisio mengizinkan.'
          : 'Untuk mencegah kambuh, bukan pengobatan. Mulai ringan, 2× seminggu.'}
      </p>
    </Card>
  )
}

function InjuryDetail({ inj, checkins, today }: { inj: Injury; checkins: Checkin[]; today: string }) {
  const [confirm, setConfirm] = useState(false)
  const pts = painSeries(inj, checkins, today)
  const s = painSummary(pts)
  const active = isActive(inj)
  return (
    <div className="space-y-2.5" data-injury-detail={inj.id}>
      <Card title={injuryName(inj)} icon={<Bandage size={14} aria-hidden />}>
        <div className="space-y-1 text-sm">
          {inj.label && <p className="text-ink">{inj.label}</p>}
          <p className="text-ink-2" data-injury-status={active ? 'active' : 'recovered'}>
            {active ? `Aktif · hari ke-${injuryDay(inj, today)} (sejak ${fmtDate(inj.startDate)})` : `Pulih ${fmtDate(inj.recoveredDate!)} · ${injuryDay(inj, today)} hari (mulai ${fmtDate(inj.startDate)})`}
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={hrefFor('health', 'injury', inj.id, 'edit')} className="rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink" data-injury-edit>
            Ubah
          </a>
          {active && (
            <button type="button" onClick={() => void saveInjury(getDb(), { ...inj, recoveredDate: today }, inj.id)} className="rounded-lg bg-volt px-3 py-2 text-sm font-medium text-volt-ink" data-injury-recover>
              Tandai pulih hari ini
            </button>
          )}
        </div>
      </Card>
      <Card title="Nyeri dari check-in harian" icon={<Activity size={14} aria-hidden />}>
        {s.n === 0 ? (
          <p className="text-sm text-ink-2" data-pain-empty>
            Belum ada check-in sejak {fmtDate(inj.startDate, 'short')}. Isi check-in harian (ikon 🫀 di Beranda) dan catat nyeri di area ini agar grafik terisi.
          </p>
        ) : (
          <>
            {s.n >= 2 && <PainChart points={pts} recovered={inj.recoveredDate} />}
            <p className="text-xs text-ink-2" data-pain-summary>
              {s.n} check-in · tertinggi {s.max!.score}/10 ({fmtDate(s.max!.date, 'short')}) · terakhir {s.last!.score}/10 ({fmtDate(s.last!.date, 'short')}){!s.last!.reported ? ' — tidak melaporkan nyeri di area ini' : ''}
            </p>
            <p className="mt-1 text-[11px] text-ink-3">
              {s.n < 5 ? 'Data masih sedikit — belum bisa dibaca sebagai tren. ' : ''}Skor diisi sendiri; aplikasi tidak menilai pemulihan. Hari tanpa check-in tidak digambar{inj.recoveredDate ? '; garis hijau = tanggal pulih (grafik sampai 14 hari setelahnya)' : ''}.
            </p>
          </>
        )}
      </Card>
      <PreventionLinks inj={inj} active={active} />
      {inj.notes && (
        <Card title="Catatan dokter / fisio">
          <p className="whitespace-pre-wrap text-sm text-ink-2" data-injury-notes-view>
            {inj.notes}
          </p>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-3 px-1 text-xs">
        {confirm ? (
          <>
            <span className="text-ink-2">Hapus catatan cedera ini?</span>
            <button type="button" onClick={() => void deleteInjury(getDb(), inj.id).then(() => navigate('health', 'injury'))} className="font-medium text-bad" data-injury-delete-yes>
              Ya, hapus
            </button>
            <button type="button" onClick={() => setConfirm(false)} className="font-medium text-ink-2">
              Batal
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} className="inline-flex items-center gap-1 font-medium text-ink-2" data-injury-delete>
            <Trash2 size={12} aria-hidden /> Hapus catatan ini
          </button>
        )}
      </div>
    </div>
  )
}

/** Tab Cedera: daftar (aktif dulu), ajakan mencatat dari check-in, detail + grafik nyeri, form. */
export function InjuryPanel({ injuries, checkins, today, params }: { injuries: Injury[]; checkins: Checkin[]; today: string; params: string[] }) {
  const [id, sub, a, s] = params
  if (id === 'new') {
    const preset = a && PAIN_AREAS.includes(a as PainArea) ? { area: a as PainArea, side: (s === 'L' || s === 'R' ? s : null) as Side | null } : null
    return <InjuryEditor key={`new-${a ?? ''}`} editing={null} today={today} preset={preset} />
  }
  if (id) {
    const inj = injuries.find((i) => i.id === id)
    if (!inj) return <p className="text-sm text-ink-2">Catatan cedera tidak ditemukan.</p>
    return sub === 'edit' ? <InjuryEditor key={`edit-${id}`} editing={inj} today={today} preset={null} /> : <InjuryDetail inj={inj} checkins={checkins} today={today} />
  }
  const sugg = injurySuggestions(checkins, injuries, today)
  return (
    <div className="space-y-2.5">
      {sugg.map((g) => (
        <div key={`${g.area}-${g.side}`} className="rounded-2xl border border-warn/50 bg-warn/10 p-3 text-sm" data-injury-suggest={`${g.area}-${g.side ?? 'c'}`}>
          <p className="flex items-center gap-1.5 font-medium text-ink">
            <Lightbulb size={14} aria-hidden /> Nyeri {injuryName(g)} {g.scores.length} hari berturut-turut ({g.scores.join(', ')}/10)
          </p>
          <p className="mt-1 text-xs text-ink-2">Bukan diagnosis. Bila nyeri berlanjut, periksakan ke dokter/fisioterapis. Mau dicatat sebagai cedera?</p>
          <a href={hrefFor('health', 'injury', 'new', g.area, g.side ?? 'c')} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-ink underline" data-injury-suggest-add>
            Catat sebagai cedera
          </a>
        </div>
      ))}
      <a href={hrefFor('health', 'injury', 'new')} className="flex h-11 items-center justify-center gap-1 rounded-xl bg-volt text-sm font-medium text-volt-ink" data-injury-add>
        <Plus size={15} aria-hidden /> Catat cedera
      </a>
      {injuries.length === 0 ? (
        <EmptyState icon={<Bandage size={22} aria-hidden />} title="Belum ada riwayat cedera" description="Catat area, tanggal mulai & pulih, serta saran dokter/fisio. Grafik nyeri diambil dari check-in harian." />
      ) : (
        <Card title="Riwayat cedera" icon={<Bandage size={14} aria-hidden />}>
          <ul className="-my-1 divide-y divide-line">
            {injuries.map((i) => (
              <li key={i.id}>
                <a href={hrefFor('health', 'injury', i.id)} className="flex items-center gap-2 py-2 text-sm" data-injury-row={i.id}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">
                      {injuryName(i)}
                      {isActive(i) && <span className="ml-1.5 rounded bg-warn/15 px-1.5 py-0.5 text-[10px] font-semibold text-warn">AKTIF</span>}
                    </span>
                    <span className="block text-xs text-ink-3">
                      {[i.label, isActive(i) ? `hari ke-${injuryDay(i, today)}` : `${fmtDate(i.startDate, 'short')} – ${fmtDate(i.recoveredDate!, 'short')}`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <ChevronRight size={16} className="text-ink-3" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="px-1 text-[11px] text-ink-3">Riwayat cedera diisi sendiri; aplikasi tidak mendiagnosis dan tidak menilai kapan aman kembali berlari. Data hanya di HP ini, ikut file cadangan, tidak dikirim ke Tanya AI.</p>
    </div>
  )
}
