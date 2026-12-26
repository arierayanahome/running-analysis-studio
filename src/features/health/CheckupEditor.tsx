import { Calculator, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { hrefFor, navigate } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { CATALOG, checkupDraftError, customKey, deleteCheckup, GROUP_LABEL, LIMITS, OTHER_GROUP, parseNum, saveCheckup, templateFrom, type ItemKind } from '../../modules/health'
import { getDb } from '../../modules/storage'
import type { Checkup, CheckupItem } from '../../modules/storage/types'

interface Draft {
  key: string
  label: string
  group: string
  kind: ItemKind
  value: string
  text: string
  unit: string
  lo: string
  hi: string
  refText: string
}

const numStr = (v: number | null) => (v === null ? '' : String(v).replace('.', ','))

function initialDrafts(editing: Checkup | null, prev: Checkup | null): Draft[] {
  const tpl = templateFrom(editing ?? prev)
  const own = new Map((editing?.items ?? []).map((i) => [i.key, i]))
  const fromItem = (key: string, label: string, group: string, kind: ItemKind, unit: string | null): Draft => {
    const t = tpl.get(key)
    const i = own.get(key)
    return {
      key,
      label: t?.label ?? label,
      group,
      kind,
      value: numStr(i?.value ?? null),
      text: i?.text ?? '',
      unit: (t ? t.unit : unit) ?? '',
      lo: numStr(t?.refLow ?? null),
      hi: numStr(t?.refHigh ?? null),
      refText: t?.refText ?? '',
    }
  }
  const out = CATALOG.flatMap((g) => g.items.map((c) => fromItem(c.key, c.label, g.key, c.kind, c.unit)))
  const known = new Set(out.map((d) => d.key))
  // item tambahan (dari checkup ini / checkup terakhir) — jenis dari hasil sebelumnya
  for (const src of [editing, prev])
    for (const i of src?.items ?? [])
      if (!known.has(i.key)) {
        known.add(i.key)
        out.push(fromItem(i.key, i.label, OTHER_GROUP.key, i.value !== null || (i.refLow ?? i.refHigh) !== null ? 'num' : 'text', i.unit))
      }
  return out
}

const filled = (d: Draft) => (d.kind === 'num' ? d.value.trim() !== '' : d.text.trim() !== '')

/** Form isi/ubah hasil checkup (diketik manual dari laporan). Satuan & rujukan disalin dari checkup terakhir. */
export function CheckupEditor({ editing, prev, today }: { editing: Checkup | null; prev: Checkup | null; today: string }) {
  const [date, setDate] = useState(editing?.date ?? '')
  const [place, setPlace] = useState(editing?.place ?? prev?.place ?? '')
  const [notes, setNotes] = useState(editing?.doctorNotes ?? '')
  const [drafts, setDrafts] = useState<Draft[]>(() => initialDrafts(editing, prev))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newUnit, setNewUnit] = useState('')
  const [newKind, setNewKind] = useState<ItemKind>('num')
  // 14Z: hanya Tanda vital & Antropometri terbuka di awal (juga saat Ubah); lainnya dibuka sendiri / lewat Cari item
  const [openG, setOpenG] = useState<ReadonlySet<string>>(() => new Set(['vital', 'anthro']))
  const [query, setQuery] = useState('')
  const toggleG = (g: string, open: boolean) => setOpenG((s) => (s.has(g) === open ? s : open ? new Set([...s, g]) : new Set([...s].filter((x) => x !== g))))
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const q = norm(query.trim())
  const matches = q.length >= 2 ? drafts.filter((d) => norm(d.label).includes(q) || norm(GROUP_LABEL[d.group] ?? '').includes(q)).slice(0, 8) : []
  const jump = (d: Draft) => {
    toggleG(d.group, true)
    setQuery('')
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(d.key)}"]`)
      el?.scrollIntoView({ block: 'center' })
      el?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true })
    }, 60)
  }

  const set = (key: string, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)))
  const groups = useMemo(() => [...CATALOG.map((g) => g.key), OTHER_GROUP.key], [])
  const nFilled = drafts.filter(filled).length
  const get = (k: string) => drafts.find((d) => d.key === k)

  const calcBmi = () => {
    const h = parseNum(get('height')?.value ?? '')
    const w = parseNum(get('weight')?.value ?? '')
    if (h && w && h > 50 && w > 10) set('bmi', { value: numStr(Math.round((w / (h / 100) ** 2) * 100) / 100) })
  }

  const addCustom = () => {
    const label = newLabel.trim()
    if (!label) return
    if (label.length > LIMITS.label) return setError(`Nama item maksimal ${LIMITS.label} karakter.`)
    const key = customKey(label, new Set(drafts.map((d) => d.key)))
    setDrafts((ds) => [...ds, { key, label, group: OTHER_GROUP.key, kind: newKind, value: '', text: '', unit: newUnit.trim(), lo: '', hi: '', refText: '' }])
    setNewLabel('')
    setNewUnit('')
    setError(null)
  }

  const save = async () => {
    const items: CheckupItem[] = []
    for (const d of drafts.filter(filled)) {
      const value = d.kind === 'num' ? parseNum(d.value) : null
      const lo = parseNum(d.lo)
      const hi = parseNum(d.hi)
      if (Number.isNaN(value) || Number.isNaN(parseNum(d.lo)) || Number.isNaN(parseNum(d.hi))) toggleG(d.group, true)
      if (Number.isNaN(value)) return setError(`${d.label}: hasil harus angka (koma/titik desimal boleh).`)
      if (Number.isNaN(lo) || Number.isNaN(hi)) return setError(`${d.label}: rujukan harus angka.`)
      items.push({
        key: d.key,
        label: d.label,
        group: d.group,
        value,
        text: d.kind === 'text' ? d.text.trim().slice(0, LIMITS.text) : null,
        unit: d.unit.trim().slice(0, LIMITS.unit) || null,
        refLow: lo,
        refHigh: hi,
        refText: d.refText.trim().slice(0, LIMITS.refText) || null,
      })
    }
    const input = { date, place: place.trim(), items, doctorNotes: notes.trim() }
    const err = checkupDraftError(input, today)
    if (err) return setError(err)
    setBusy(true)
    try {
      await saveCheckup(getDb(), input, editing?.id ?? null)
      // ubah → kembali ke detail checkup itu; baru → daftar
      if (editing) navigate('health', 'checkup', editing.id)
      else navigate('health')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan.')
      setBusy(false)
    }
  }

  const input = 'h-10 min-w-0 rounded-lg border border-line bg-surface-2 px-2 text-sm text-ink'
  return (
    <div className="space-y-2.5" data-checkup-editor={editing ? 'edit' : 'new'}>
      <Card title={editing ? 'Ubah hasil checkup' : 'Hasil checkup baru'}>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <label className="space-y-1">
            <span className="text-xs text-ink-2">Tanggal checkup</span>
            <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={cn(input, 'w-full')} data-checkup-date />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-ink-2">Tempat / paket (opsional)</span>
            <input value={place} maxLength={LIMITS.place} onChange={(e) => setPlace(e.target.value)} className={cn(input, 'w-full')} data-checkup-place />
          </label>
        </div>
        <p className="mt-2 text-[11px] text-ink-3">
          Ketik hasil dari laporan; item yang tidak diperiksa biarkan kosong. Rujukan disalin dari laporan (tiap lab bisa beda){prev && !editing ? ' — satuan & rujukan sudah diisi dari checkup terakhir, cek lagi bila lab berbeda' : ''}. PDF tidak diunggah ke mana pun.
        </p>
      </Card>

      <div className="space-y-1.5" data-checkup-search-box>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder='Cari item — mis. "kolesterol", "HbA1c"' aria-label="Cari item checkup" className={cn(input, 'w-full')} data-checkup-search />
        {q.length >= 2 && (
          <ul className="overflow-hidden rounded-xl border border-line bg-surface" data-search-results={matches.length}>
            {matches.length === 0 ? (
              <li className="px-3 py-2 text-xs text-ink-3">Tidak ada item "{query.trim()}". Tambahkan di Item tambahan.</li>
            ) : (
              matches.map((d) => (
                <li key={d.key} className="border-t border-line first:border-t-0">
                  <button type="button" onClick={() => jump(d)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm text-ink" data-search-result={d.key}>
                    <span className="min-w-0 truncate">{d.label}</span>
                    <span className="shrink-0 text-[11px] text-ink-3">{GROUP_LABEL[d.group]}{filled(d) ? ' · terisi' : ''}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      {groups.map((g) => {
        const ds = drafts.filter((d) => d.group === g)
        if (!ds.length && g !== OTHER_GROUP.key) return null
        const n = ds.filter(filled).length
        return (
          <details key={g} open={openG.has(g)} onToggle={(e) => toggleG(g, e.currentTarget.open)} className="group rounded-2xl border border-line bg-surface p-3" data-group={g}>
            <summary className="flex cursor-pointer list-none items-center justify-between text-[12px] font-medium uppercase tracking-wide text-ink-2">
              {GROUP_LABEL[g]}
              <span className={cn('text-[11px] normal-case tracking-normal', n ? 'text-ok' : 'text-ink-3')} data-group-count>
                {n}/{ds.length} terisi
              </span>
            </summary>
            <div className="mt-2 space-y-2.5">
              {ds.map((d) => (
                <div key={d.key} data-item={d.key}>
                  <p className="mb-1 text-xs text-ink">{d.label}</p>
                  {d.kind === 'num' ? (
                    <div className="flex items-center gap-1.5">
                      <input inputMode="decimal" value={d.value} onChange={(e) => set(d.key, { value: e.target.value })} placeholder="Hasil" aria-label={`${d.label} hasil`} className={cn(input, 'w-[5.5rem]')} data-field="value" />
                      <input value={d.unit} onChange={(e) => set(d.key, { unit: e.target.value })} placeholder="satuan" aria-label={`${d.label} satuan`} className={cn(input, 'w-[4.5rem] text-xs')} data-field="unit" />
                      <span className="ml-auto text-[10px] text-ink-3">rujukan</span>
                      <input inputMode="decimal" value={d.lo} onChange={(e) => set(d.key, { lo: e.target.value })} placeholder="min" aria-label={`${d.label} rujukan bawah`} className={cn(input, 'w-12 text-xs')} data-field="lo" />
                      <input inputMode="decimal" value={d.hi} onChange={(e) => set(d.key, { hi: e.target.value })} placeholder="maks" aria-label={`${d.label} rujukan atas`} className={cn(input, 'w-12 text-xs')} data-field="hi" />
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input value={d.text} maxLength={LIMITS.text} onChange={(e) => set(d.key, { text: e.target.value })} placeholder="Hasil (mis. Normal)" aria-label={`${d.label} hasil`} className={cn(input, 'flex-1')} data-field="text" />
                      <input value={d.refText} maxLength={LIMITS.refText} onChange={(e) => set(d.key, { refText: e.target.value })} placeholder="rujukan" aria-label={`${d.label} rujukan`} className={cn(input, 'w-24 text-xs')} data-field="reftext" />
                    </div>
                  )}
                </div>
              ))}
              {g === 'anthro' && (
                <button type="button" onClick={calcBmi} className="inline-flex items-center gap-1 text-xs font-medium text-volt" data-calc-bmi>
                  <Calculator size={12} aria-hidden /> Hitung IMT dari tinggi & berat
                </button>
              )}
              {g === OTHER_GROUP.key && (
                <div className="space-y-1.5 border-t border-line pt-2.5">
                  <p className="text-xs text-ink-2">Tambah item yang tidak ada di daftar</p>
                  <div className="flex items-center gap-1.5">
                    <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Nama item" aria-label="Nama item tambahan" className={cn(input, 'flex-1')} data-new-label />
                    <input value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="satuan" aria-label="Satuan item tambahan" className={cn(input, 'w-20 text-xs')} />
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    {(['num', 'text'] as const).map((k) => (
                      <label key={k} className="flex items-center gap-1 text-ink-2">
                        <input type="radio" name="new-kind" checked={newKind === k} onChange={() => setNewKind(k)} /> {k === 'num' ? 'Angka' : 'Teks'}
                      </label>
                    ))}
                    <button type="button" onClick={addCustom} className="ml-auto inline-flex items-center gap-1 font-medium text-volt" data-new-add>
                      <Plus size={12} aria-hidden /> Tambah
                    </button>
                  </div>
                </div>
              )}
            </div>
          </details>
        )
      })}

      <Card title="Diagnosis & saran dokter (opsional)">
        <textarea value={notes} maxLength={LIMITS.notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Disalin dari laporan, apa adanya" className="w-full rounded-lg border border-line bg-surface-2 p-2 text-sm text-ink" data-checkup-notes />
        <p className="mt-1 text-[11px] text-ink-3">Hanya disimpan di HP ini (ikut file cadangan). Tidak dikirim ke Tanya AI.</p>
      </Card>

      {error && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad" data-checkup-error>
          {error}
        </p>
      )}

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex items-center gap-3 bg-bg/95 py-2 backdrop-blur">
        <button type="button" disabled={busy} onClick={() => void save()} className="h-11 flex-1 rounded-xl bg-volt text-sm font-medium text-volt-ink disabled:opacity-50" data-checkup-save>
          {busy ? 'Menyimpan…' : `Simpan (${nFilled} item)`}
        </button>
        <a href={editing ? hrefFor('health', 'checkup', editing.id) : hrefFor('health')} className="px-2 text-sm font-medium text-ink-2">
          Batal
        </a>
      </div>

      {editing && (
        <div className="flex flex-wrap items-center gap-3 px-1 pb-2 text-xs">
          {confirmDel ? (
            <>
              <span className="text-ink-2">Hapus checkup {editing.date}?</span>
              <button type="button" onClick={() => void deleteCheckup(getDb(), editing.id).then(() => navigate('health'))} className="font-medium text-bad" data-checkup-delete-yes>
                Ya, hapus
              </button>
              <button type="button" onClick={() => setConfirmDel(false)} className="font-medium text-ink-2">
                Batal
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="inline-flex items-center gap-1 font-medium text-ink-2" data-checkup-delete>
              <Trash2 size={12} aria-hidden /> Hapus checkup ini
            </button>
          )}
        </div>
      )}
    </div>
  )
}
