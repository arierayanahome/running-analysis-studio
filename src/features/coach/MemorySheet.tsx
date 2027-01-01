import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { appDate } from '../../lib/tz'
import { addMemory, deleteMemory, editMemory, KIND_LABEL, listMemories, MEMORY_KINDS, MEMORY_MAX, MEMORY_TEXT_MAX, MemoryError } from '../../modules/coach'
import { getDb } from '../../modules/storage'
import type { AiMemoryKind } from '../../modules/storage/types'
import { useLiveQuery } from '../../modules/storage/useLiveQuery'

interface Draft {
  id: string | null
  kind: AiMemoryKind
  text: string
}

/** Memori AI (0.11.34): lihat, tambah, ubah, hapus catatan yang dibaca AI di setiap pertanyaan. */
export function MemorySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const q = useLiveQuery(async () => ({ mems: await listMemories(getDb()), chats: await getDb().aiChats.count() }), [])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const mems = q.data?.mems ?? []

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null)
    try {
      await fn()
      return true
    } catch (e) {
      setErr(e instanceof MemoryError ? e.message : 'Gagal menyimpan di HP.')
      return false
    }
  }
  const save = async () => {
    if (!draft) return
    const ok = await run(async () => {
      if (draft.id) return editMemory(getDb(), draft.id, { kind: draft.kind, text: draft.text, by: 'user' })
      if (!(await addMemory(getDb(), { kind: draft.kind, text: draft.text, by: 'user' }))) throw new MemoryError('Catatan yang sama sudah ada.')
    })
    if (ok) setDraft(null)
  }

  const form = draft && (
    <div className="space-y-2 rounded-xl border border-volt/40 bg-volt/5 p-3" data-memory-form>
      <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as AiMemoryKind })} aria-label="Jenis catatan" className="w-full rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-sm text-ink">
        {MEMORY_KINDS.map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k]}
          </option>
        ))}
      </select>
      <textarea
        value={draft.text}
        onChange={(e) => setDraft({ ...draft, text: e.target.value })}
        maxLength={MEMORY_TEXT_MAX}
        rows={3}
        aria-label="Isi catatan"
        placeholder="mis. Hanya bisa lari pagi sebelum jam 7"
        className="w-full resize-none rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-sm text-ink"
        data-memory-input
      />
      <div className="flex gap-3 text-sm">
        <button type="button" disabled={!draft.text.trim()} onClick={() => void save()} className="min-h-11 rounded-lg bg-volt px-4 font-medium text-volt-ink disabled:opacity-40" data-memory-save>
          Simpan
        </button>
        <button type="button" onClick={() => { setDraft(null); setErr(null) }} className="min-h-11 px-2 font-medium text-ink-2">
          Batal
        </button>
      </div>
    </div>
  )

  return (
    <BottomSheet open={open} title="Memori AI" onClose={onClose}>
      <p className="text-xs text-ink-2">Catatan ini dibaca AI di setiap pertanyaan. AI menambahkannya sendiri dari obrolan; Anda bisa mengubah atau menghapusnya kapan saja.</p>
      <p className="mt-1 text-xs text-ink-3" data-memory-archive>
        {mems.length} dari {MEMORY_MAX} catatan · {q.data?.chats ?? 0} tanya-jawab di arsip. Keduanya ikut Export JSON.
      </p>
      {err && (
        <p role="alert" className="mt-2 text-xs text-bad" data-memory-error>
          {err}
        </p>
      )}
      <div className="mt-3 space-y-2">
        {q.status === 'error' && <p className="text-sm text-bad">Gagal membaca memori di HP.</p>}
        {q.status === 'ready' && !mems.length && !draft && <p className="rounded-xl border border-line px-3 py-3 text-sm text-ink-2">Belum ada catatan. Ceritakan kebiasaan, keluhan, atau tujuan Anda di obrolan, atau tulis sendiri di sini.</p>}
        {mems.map((m) =>
          draft?.id === m.id ? (
            <div key={m.id}>{form}</div>
          ) : (
            <div key={m.id} className="rounded-xl border border-line px-3 py-2" data-memory-item>
              <p className="break-words text-sm text-ink">{m.text}</p>
              <div className="mt-0.5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-ink-3">
                  {KIND_LABEL[m.kind]} · {m.by === 'ai' ? 'dicatat AI' : 'ditulis Anda'} · {appDate(m.updatedAt)}
                </span>
                {confirm === m.id ? (
                  <span className="flex text-xs font-medium">
                    <button type="button" onClick={() => { setConfirm(null); void run(() => deleteMemory(getDb(), m.id)) }} className="min-h-11 px-2 text-bad" data-memory-delete-yes>
                      Hapus
                    </button>
                    <button type="button" onClick={() => setConfirm(null)} className="min-h-11 px-2 text-ink-2">
                      Batal
                    </button>
                  </span>
                ) : (
                  <span className="flex text-ink-2">
                    <button type="button" aria-label="Ubah catatan" onClick={() => { setErr(null); setDraft({ id: m.id, kind: m.kind, text: m.text }) }} className="grid size-11 place-items-center" data-memory-edit>
                      <Pencil size={15} />
                    </button>
                    <button type="button" aria-label="Hapus catatan" onClick={() => setConfirm(m.id)} className="grid size-11 place-items-center" data-memory-delete>
                      <Trash2 size={15} />
                    </button>
                  </span>
                )}
              </div>
            </div>
          ),
        )}
        {draft && !draft.id && form}
        {!draft && (
          <button type="button" onClick={() => { setErr(null); setDraft({ id: null, kind: 'preferensi', text: '' }) }} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-volt" data-memory-add>
            <Plus size={15} aria-hidden /> Tambah catatan
          </button>
        )}
      </div>
    </BottomSheet>
  )
}
