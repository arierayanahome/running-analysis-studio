import { Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { hrefFor } from '../../app/router'
import { useToday } from '../../lib/today'
import { useLiveQuery } from '../../modules/storage'
import { CHALLENGE_KINDS, KIND_TITLE, MAX_ACTIVE, newChallengeId, rampWarning, shortDate, suggest, untypedInMonth, type Challenge, type ChallengeKind, type HistoryInput } from '../../modules/tantangan'
import { loadChallenges, monthItems, saveMonth, type ChallengeItem } from './load'

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`
const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const input = 'w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink outline-none focus:border-volt'
const LIMIT: Record<ChallengeKind, number> = { km: 2000, runs: 62, days: 31, long: 31, quality: 31, weeks: 5, strength: 31, streak: 31 }

interface Form { kind: ChallengeKind; target: string; minKm: string; perWeek: string }

function formFor(kind: ChallengeKind, h: HistoryInput, ym: string, c?: Challenge): Form {
  const s = c ? null : suggest(kind, h, ym)
  return { kind, target: String(c?.target ?? s?.target ?? ''), minKm: String(c?.minKm ?? s?.minKm ?? 10), perWeek: String(c?.perWeek ?? s?.perWeek ?? 3) }
}

/** Bentuk tantangan dari isian; null bila belum valid. */
function fromForm(f: Form, base: { id: string; createdAt: string; changedAt?: string | null }): Challenge | null {
  const n = (v: string) => Number(v.replace(',', '.'))
  const target = Math.round(n(f.target))
  if (!Number.isFinite(target) || target < 1 || target > LIMIT[f.kind]) return null
  const c: Challenge = { ...base, kind: f.kind, target }
  if (f.kind === 'long') {
    const m = n(f.minKm)
    if (!Number.isFinite(m) || m < 1 || m > 100) return null
    c.minKm = Math.round(m * 10) / 10
  }
  if (f.kind === 'weeks') {
    const p = Math.round(n(f.perWeek))
    if (!(p >= 1 && p <= 7)) return null
    c.perWeek = p
  }
  return c
}

function Editor({ h, ym, today, used, ids, edit, onDone }: { h: HistoryInput; ym: string; today: string; used: ChallengeKind[]; ids: string[]; edit: Challenge | null; onDone: (c: Challenge | null) => void }) {
  const kinds = edit ? [edit.kind] : CHALLENGE_KINDS.filter((k) => !used.includes(k))
  const [f, setF] = useState<Form>(() => formFor(edit?.kind ?? kinds[0]!, h, ym, edit ?? undefined))
  const sug = edit ? null : suggest(f.kind, h, ym)
  const c = fromForm(f, edit ? { id: edit.id, createdAt: edit.createdAt, changedAt: today > edit.createdAt ? today : (edit.changedAt ?? null) } : { id: 'new', createdAt: today })
  const ramp = c && c.kind === 'km' ? rampWarning(c.target, ym, h) : null
  const unit = f.kind === 'km' ? 'km' : f.kind === 'weeks' ? 'minggu' : f.kind === 'strength' ? 'sesi' : f.kind === 'runs' || f.kind === 'long' || f.kind === 'quality' ? 'kali' : 'hari'
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-surface-2/50 p-3" data-challenge-editor={edit ? 'edit' : 'new'}>
      <label className="block space-y-1 text-xs text-ink-3">
        Jenis
        <select className={input} value={f.kind} disabled={!!edit} onChange={(e) => setF(formFor(e.target.value as ChallengeKind, h, ym))} data-challenge-kind>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {KIND_TITLE[k]}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-2">
        <label className="block flex-1 space-y-1 text-xs text-ink-3">
          Target ({unit})
          <input inputMode="decimal" className={input} value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} data-challenge-target />
        </label>
        {f.kind === 'long' && (
          <label className="block flex-1 space-y-1 text-xs text-ink-3">
            Tiap lari ≥ (km)
            <input inputMode="decimal" className={input} value={f.minKm} onChange={(e) => setF({ ...f, minKm: e.target.value })} data-challenge-minkm />
          </label>
        )}
        {f.kind === 'weeks' && (
          <label className="block flex-1 space-y-1 text-xs text-ink-3">
            Lari per minggu ≥
            <input inputMode="numeric" className={input} value={f.perWeek} onChange={(e) => setF({ ...f, perWeek: e.target.value })} data-challenge-perweek />
          </label>
        )}
      </div>
      {!edit && (
        <p className="text-xs text-ink-3" data-challenge-suggest={sug ? '1' : '0'}>
          {sug ? 'Angka awal dari rata-rata 3 bulan terakhir Anda, bisa diubah.' : 'Data belum cukup untuk usulan — isi sendiri.'}
        </p>
      )}
      {f.kind === 'weeks' && <p className="text-xs text-ink-3">Minggu dihitung Senin–Minggu; minggu milik bulan ini = yang Seninnya jatuh di bulan ini.</p>}
      {ramp && (
        <p className="rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-ink-2" data-challenge-ramp>
          Target ini ±{fmt(ramp.targetWeekly)} km/minggu, naik {ramp.pct}% dari rata-rata 4 minggu terakhir ({fmt(ramp.baseWeekly)} km/minggu). Hanya info.
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={!c} onClick={() => onDone(c && !edit ? { ...c, id: newChallengeId(Date.now(), ids) } : c)} className="flex-1 rounded-xl bg-volt px-3 py-2 text-sm font-semibold text-bg disabled:opacity-40" data-challenge-save>
          Simpan
        </button>
        <button type="button" onClick={() => onDone(null)} className="rounded-xl border border-line px-3 py-2 text-sm text-ink-2" data-challenge-cancel>
          Batal
        </button>
      </div>
    </div>
  )
}

function Item({ it, onEdit, onDelete, past = false }: { it: ChallengeItem; onEdit?: () => void; onDelete?: () => void; past?: boolean }) {
  const pct = Math.min(100, Math.round((it.p.value / it.p.target) * 100))
  return (
    <div className="space-y-1.5 py-2" {...{ [past ? 'data-challenge-past' : 'data-challenge-item']: it.c.kind }} data-done={it.p.done ? '1' : '0'}>
      <div className="flex items-center gap-2">
        <p className="flex-1 text-sm font-medium text-ink">{it.title}</p>
        <span className={`text-xs font-medium ${it.p.done ? 'text-ok' : it.p.closed ? 'text-ink-3' : 'text-ink-2'}`} data-challenge-status>
          {it.p.done ? 'Tercapai' : it.p.closed ? 'Belum' : 'Berjalan'}
        </span>
        {onEdit && (
          <button type="button" onClick={onEdit} aria-label={`Ubah ${it.title}`} className="grid size-8 place-items-center rounded-lg text-ink-3" data-challenge-edit>
            <Pencil size={14} aria-hidden />
          </button>
        )}
        {onDelete && (
          <button type="button" onClick={onDelete} aria-label={`Hapus ${it.title}`} className="grid size-8 place-items-center rounded-lg text-ink-3" data-challenge-delete>
            <Trash2 size={14} aria-hidden />
          </button>
        )}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className={`h-full rounded-full ${it.p.done ? 'bg-ok' : it.p.closed ? 'bg-ink-3' : 'bg-volt'}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-ink-2" data-challenge-line>
        {it.line}
        {it.c.changedAt && <span className="text-ink-3"> · target diubah {shortDate(it.c.changedAt)}</span>}
      </p>
    </div>
  )
}

/** Paket C: kelola tantangan bulanan pribadi — dipilih sendiri, progres dari data di HP. */
export function ChallengeManager() {
  const today = useToday()
  const ym = today.slice(0, 7)
  const q = useLiveQuery(() => loadChallenges(today), [today])
  const [mode, setMode0] = useState<'list' | 'new' | string>('list')
  const [confirm, setConfirm] = useState<string | null>(null)
  const setMode = (m: string) => {
    setConfirm(null)
    setMode0(m)
  }
  if (q.status !== 'ready') return <Card title="Tantangan bulanan" icon={<Target size={14} aria-hidden />}><p className="py-4 text-center text-sm text-ink-3">Memuat…</p></Card>
  const { store, h, rest } = q.data
  const items = monthItems(store, ym, h)
  const list = store[ym] ?? []
  const save = async (next: Challenge[]) => {
    await saveMonth(ym, next)
    setMode('list')
  }
  const past = Object.keys(store).filter((k) => k < ym).sort().reverse().slice(0, 12)
  const editing = list.find((c) => c.id === mode) ?? null

  return (
    <Card title="Tantangan bulanan" icon={<Target size={14} aria-hidden />}>
      <div className="space-y-3" data-challenges={ym}>
        <p className="text-sm font-medium text-ink">{monthName(ym)}</p>
        {rest && items.length > 0 && (
          <p className="text-xs text-ink-3" data-challenge-rest>
            Sedang pemulihan — progres tetap dicatat, tidak perlu dikejar.
          </p>
        )}
        {items.some((it) => it.c.kind === 'quality') && untypedInMonth(h.runs, ym, today) > 0 && (
          <a href={hrefFor('runs', 'history')} className="block text-xs text-warn" data-challenge-untyped>
            {untypedInMonth(h.runs, ym, today)} lari bulan ini belum ada jenisnya — belum ikut dihitung interval/tempo. Isi jenisnya ›
          </a>
        )}
        {items.length === 0 && mode === 'list' && <p className="text-sm text-ink-3" data-challenge-none>Belum ada tantangan bulan ini. Pilih sendiri, maksimal {MAX_ACTIVE}.</p>}
        <div className="divide-y divide-line">
          {items.map((it) =>
            mode === it.c.id ? null : (
              <div key={it.c.id}>
                <Item it={it} onEdit={() => setMode(it.c.id)} onDelete={() => setConfirm(it.c.id)} />
                {confirm === it.c.id && (
                  <div className="flex items-center gap-2 pb-2 text-xs">
                    <span className="flex-1 text-ink-2">Hapus tantangan ini?</span>
                    <button type="button" onClick={() => void save(list.filter((c) => c.id !== it.c.id))} className="rounded-lg bg-bad/20 px-3 py-1.5 font-medium text-bad" data-challenge-delete-yes>
                      Hapus
                    </button>
                    <button type="button" onClick={() => setConfirm(null)} className="rounded-lg border border-line px-3 py-1.5 text-ink-2">
                      Batal
                    </button>
                  </div>
                )}
              </div>
            ),
          )}
        </div>
        {editing && <Editor key={editing.id} h={h} ym={ym} today={today} used={[]} ids={[]} edit={editing} onDone={(c) => (c ? void save(list.map((x) => (x.id === c.id ? c : x))) : setMode('list'))} />}
        {mode === 'new' && <Editor h={h} ym={ym} today={today} used={list.map((c) => c.kind)} ids={Object.values(store).flat().map((c) => c.id)} edit={null} onDone={(c) => (c ? void save([...list, c]) : setMode('list'))} />}
        {mode === 'list' && list.length < MAX_ACTIVE && (
          <button type="button" onClick={() => setMode('new')} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong py-2.5 text-sm text-ink-2" data-challenge-add>
            <Plus size={15} aria-hidden /> Tambah tantangan
          </button>
        )}
        {past.length > 0 && (
          <div className="space-y-2 pt-2" data-challenge-history>
            <p className="text-xs font-medium uppercase tracking-wide text-ink-3">Riwayat</p>
            {past.map((m) => {
              const its = monthItems(store, m, h)
              const hit = its.filter((x) => x.p.done).length
              return (
                <div key={m} className="rounded-xl border border-line p-3" data-challenge-month={m}>
                  <p className="text-sm text-ink">
                    {monthName(m)} <span className="text-ink-3">· {hit} dari {its.length} tercapai</span>
                  </p>
                  <div className="divide-y divide-line">
                    {its.map((it) => (
                      <Item key={it.c.id} it={it} past />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}
        <p className="text-xs text-ink-3">Tanpa poin atau peringkat. Progres dihitung ulang dari data di HP, jadi lari yang diimpor belakangan tetap terhitung.</p>
      </div>
    </Card>
  )
}
