import { Brain, Check, Copy, Eye, Loader2, MessageCircle, Footprints, RotateCcw, Send, Settings, Square, Trash2, WifiOff, X } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { hrefFor, navigate, useRoute } from '../app/router'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { cn } from '../lib/cn'
import { useToday } from '../lib/today'
import { CoachError, streamCoach } from '../features/coach/client'
import { DataPreviewSheet } from '../features/coach/DataPreviewSheet'
import { loadAsk, loadCoachContext, loadHistory } from '../features/coach/loadContext'
import { ProposalCard } from '../features/coach/ProposalCard'
import { loadSchedule } from '../features/coach/schedule'
import { MemoryConsent } from '../features/coach/MemoryConsent'
import { MemorySheet } from '../features/coach/MemorySheet'
import { coachStore, useCoach } from '../features/coach/store'
import { archiveChat, canUndo, COACH_TOOLS, formatUsd, KIND_LABEL, listMemories, loadMemoryBlock, modelInfo, runTool, SCHEDULE_TOOL, toApiMessages, TOOL_LABEL, undoMemory, type ChatMsg, type ChatRun, type Proposal, type MemoryOp } from '../modules/coach'
import { getDb } from '../modules/storage'
import type { AiMemory } from '../modules/storage/types'
import { useLiveQuery } from '../modules/storage/useLiveQuery'
import { useOnlineStatus } from '../modules/pwa/useOnlineStatus'

const nowMs = () => Date.now()

/** **tebal** → <strong>, tanpa HTML mentah (aman dari injeksi). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={i} className="font-semibold text-ink">{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>))
}

/** Markdown minimal: paragraf, butir "- "/"1. ", judul "#". */
function Rich({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/)
  return (
    <div className="space-y-2">
      {blocks.map((b, i) => {
        const lines = b.split('\n').filter((l) => l.trim())
        if (lines.length && lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l)))
          return (
            <ul key={i} className="list-disc space-y-0.5 pl-4">
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>
              ))}
            </ul>
          )
        return (
          <p key={i} className="whitespace-pre-wrap">
            {inline(b.replace(/^#{1,4}\s+/gm, ''))}
          </p>
        )
      })}
    </div>
  )
}

/** Tanya AI (9G): chat dengan Claude tentang ringkasan data latihan. Kunci API milik pengguna. */
export default function CoachPage() {
  const { settings, ready, chat } = useCoach()
  const online = useOnlineStatus()
  const today = useToday()
  const { params } = useRoute()
  const focusId = params[0] === 'run' ? (params[1] ?? null) : null
  const ask = useLiveQuery(() => loadAsk(today, focusId), [today, focusId]).data
  const focus = focusId ? (ask?.run ?? null) : null
  const list = ask?.list ?? []
  const [input, setInput] = useState('')
  const [live, setLive] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [memOpen, setMemOpen] = useState(false)
  const [tool, setTool] = useState<string | null>(null)
  const memoryOn = settings.memory === true
  const mems = useLiveQuery(() => listMemories(getDb()), []).data
  const [confirmClear, setConfirmClear] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const busy = live !== null

  useEffect(() => {
    // 0.11.51: sampai ujung halaman, bukan sampai pesan terakhir — kolom ketik menempel di bawah dan menutupi tombol Terapkan
    window.scrollTo(0, document.documentElement.scrollHeight)
  }, [chat.length, live])
  useEffect(() => () => abortRef.current?.abort(), [])
  // riwayat layar yang sudah ada sebelum Memori AI menyala ikut masuk arsip (idempoten)
  useEffect(() => {
    if (memoryOn) void archiveChat(getDb(), coachStore.get().chat).catch(() => {})
  }, [memoryOn])

  const send = async (raw: string, run: ChatRun | null = focus) => {
    const q = raw.trim()
    const key = coachStore.apiKey()
    if (!q || busy || !key || !online) return
    const base: ChatMsg[] = [...coachStore.get().chat, { role: 'user', text: q.slice(0, 2000), at: nowMs(), ...(run ? { run } : {}) }]
    coachStore.setChat(base)
    setInput('')
    setLive('')
    const ac = new AbortController()
    abortRef.current = ac
    let reply: ChatMsg
    const mem: MemoryOp[] = []
    let plan: Proposal | null = null
    try {
      const db = getDb()
      const [contextJson, block, sched] = await Promise.all([loadCoachContext(nowMs(), memoryOn, run?.id ?? null), memoryOn ? loadMemoryBlock(db) : null, loadSchedule(today)])
      const tools = {
        defs: [...(block !== null ? COACH_TOOLS : []), ...(sched ? [SCHEDULE_TOOL] : [])],
        run: (name: string, toolInput: unknown) => runTool(name, toolInput, { db, history: () => loadHistory(), onMemory: (op) => mem.push(op), schedule: () => loadSchedule(today), onProposal: (p) => (plan = p) }),
        onTool: setTool,
      }
      const r = await streamCoach({ apiKey: key, model: settings.model, contextJson, messages: toApiMessages(base), signal: ac.signal, onText: setLive, memoryBlock: block, tools, schedule: !!sched })
      reply = {
        role: 'assistant',
        text: r.text.trim() || !plan ? r.text : 'Ini usulan perubahan jadwalnya.',
        at: nowMs(),
        costUsd: r.costUsd,
        error: r.refused ? 'AI menolak menjawab pertanyaan ini. Coba ubah kalimatnya.' : r.truncated ? 'Jawaban terpotong karena terlalu panjang.' : !r.text.trim() && !plan ? 'AI tidak memberi jawaban.' : null,
        ...(plan && !r.refused ? { plan } : {}),
      }
    } catch (e) {
      const err = e instanceof CoachError ? e : null
      reply = { role: 'assistant', text: err?.partial ?? '', at: nowMs(), costUsd: err?.costUsd ?? null, error: err ? (err.kind === 'aborted' ? 'Dihentikan.' : err.message) : 'Terjadi kesalahan saat menghubungi AI.' }
    } finally {
      abortRef.current = null
      setTool(null)
    }
    if (mem.length) reply.mem = mem
    coachStore.setChat([...base, reply])
    // arsip gagal (mis. penyimpanan penuh) tidak boleh menghilangkan jawaban di layar
    if (memoryOn) void archiveChat(getDb(), [...base, reply]).catch(() => {})
    setLive(null)
  }

  // 15B: kirim ulang pertanyaan terakhir bila jawabannya gagal — buang pasangan tanya/jawab yang gagal dulu
  const retry = () => {
    const c = coachStore.get().chat
    const last = c.at(-1)
    const q = c.at(-2)
    if (busy || !last || last.role !== 'assistant' || !last.error || q?.role !== 'user') return
    coachStore.setChat(c.slice(0, -2))
    void send(q.text, q.run ?? null)
  }
  const setPlan = (at: number, plan: Proposal) => coachStore.setChat(coachStore.get().chat.map((m) => (m.role === 'assistant' && m.at === at ? { ...m, plan } : m)))
  const total = chat.reduce((s, m) => s + (m.costUsd ?? 0), 0)
  const lastIdx = chat.length - 1

  if (!ready)
    return (
      <div className="space-y-3">
        <PageHeader eyebrow="Asisten" title="Tanya AI" />
        <EmptyState
          icon={<MessageCircle size={22} aria-hidden />}
          title="Tanya AI belum aktif"
          description="Nyalakan di Setelan, setujui data yang dikirim, lalu simpan kunci API Anthropic milik Anda."
          action={
            <a href={hrefFor('settings', 'coach')} className="inline-flex items-center gap-1.5 rounded-lg bg-volt px-3 py-2 text-sm font-medium text-volt-ink" data-coach-setup>
              <Settings size={14} aria-hidden /> Buka Setelan
            </a>
          }
        />
      </div>
    )

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col">
      <PageHeader
        eyebrow={`Asisten · ${modelInfo(settings.model).label}`}
        title="Tanya AI"
        action={
          <div className="flex items-center gap-3 text-ink-2">
            {total > 0 && (
              <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-3" title="Perkiraan biaya semua jawaban di obrolan ini" data-coach-total>
                Total {formatUsd(total)}
              </span>
            )}
            <button type="button" onClick={() => setMemOpen(true)} aria-label="Memori AI" className={cn(memoryOn && 'text-volt')} data-memory-open>
              <Brain size={18} />
            </button>
            <button type="button" onClick={() => setPreview(true)} aria-label="Lihat data yang dikirim" data-coach-preview-open>
              <Eye size={18} />
            </button>
            {chat.length > 0 && !busy && (
              <button type="button" onClick={() => setConfirmClear(true)} aria-label="Hapus riwayat chat" data-coach-clear>
                <Trash2 size={18} />
              </button>
            )}
          </div>
        }
      />

      {confirmClear && (
        <div className="mb-2 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-2.5 text-xs" role="alertdialog" aria-label="Hapus riwayat chat">
          <span className="w-full text-ink-2">Bersihkan layar saja, atau hapus semua riwayat chat termasuk arsip yang dibaca AI? Catatan di Memori AI tidak ikut terhapus.</span>
          <button type="button" onClick={() => { coachStore.setChat([]); setConfirmClear(false) }} className="font-medium text-volt" data-coach-clear-screen>
            Bersihkan layar
          </button>
          <button type="button" onClick={() => { coachStore.setChat([]); setConfirmClear(false); void getDb().aiChats.clear() }} className="font-medium text-bad" data-coach-clear-yes>
            Hapus semua
          </button>
          <button type="button" onClick={() => setConfirmClear(false)} className="font-medium text-ink-2">
            Batal
          </button>
        </div>
      )}

      {!memoryOn && !settings.memoryAsked && <MemoryConsent onLater={() => coachStore.setSettings({ memoryAsked: true })} />}

      <div className="flex-1 space-y-2.5" data-coach-thread>
        {chat.length === 0 && !busy && (
          <div className="rounded-2xl border border-line bg-surface p-3 text-sm text-ink-2">
            <p>Tanyakan apa saja tentang latihan Anda. AI membaca ringkasan angka dari aplikasi (lihat ikon mata), bukan video atau GPS.</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {list.map((s) => (
                <button key={s.text} type="button" disabled={!online} onClick={() => void send(s.text, s.run ?? null)} className="rounded-full border border-line-strong px-2.5 py-1 text-xs text-ink disabled:opacity-40" data-coach-suggest>
                  {s.text}
                </button>
              ))}
            </div>
          </div>
        )}
        {chat.map((m, i) => (
          <Bubble key={`${m.at}-${i}`} m={m} mems={mems} onPlan={busy ? undefined : (x) => setPlan(m.at, x)} onRetry={i === lastIdx && m.role === 'assistant' && m.error && m.error !== 'Dihentikan.' && !busy && online ? retry : undefined} />
        ))}
        {busy && (
          <div className="mr-6 rounded-2xl rounded-bl-md border border-line bg-surface px-3 py-2 text-sm text-ink-2" data-coach-msg="assistant" data-coach-streaming>
            {live && <Rich text={live} />}
            {(!live || tool) && (
              <span className="inline-flex items-center gap-1.5 text-ink-3">
                <Loader2 size={14} className="animate-spin" aria-hidden /> {(tool && TOOL_LABEL[tool]) || 'Membaca data & berpikir…'}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mt-3 space-y-1.5 bg-bg/95 pt-2 backdrop-blur">
        {!online && (
          <p className="flex items-center gap-1.5 rounded-lg bg-warn/10 px-2.5 py-1.5 text-xs text-warn" data-coach-offline>
            <WifiOff size={12} aria-hidden /> Offline — Tanya AI butuh internet. Fitur lain tetap jalan.
          </p>
        )}
        {chat.length > 0 && !busy && !input && online && (
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]" data-coach-chips>
            {list.filter((s) => !chat.some((m) => m.role === 'user' && m.text === s.text && m.run?.id === s.run?.id)).map((s) => (
              <button key={s.text} type="button" onClick={() => void send(s.text, s.run ?? null)} className="shrink-0 whitespace-nowrap rounded-full border border-line-strong px-2.5 py-1 text-xs text-ink" data-coach-chip>
                {s.text}
              </button>
            ))}
          </div>
        )}
        {focus && (
          <div className="flex items-center gap-1.5 rounded-xl border border-volt/40 bg-volt/5 pl-2.5 text-xs text-ink-2" data-coach-focus={focus.id}>
            <Footprints size={13} className="shrink-0 text-volt" aria-hidden />
            <a href={hrefFor('runs', focus.id)} className="min-w-0 flex-1 truncate py-2">
              Membahas <b className="font-medium text-ink">{focus.label}</b>
            </a>
            <button type="button" onClick={() => navigate('coach')} aria-label="Berhenti membahas lari ini" className="grid size-9 shrink-0 place-items-center text-ink-3" data-coach-focus-close>
              <X size={14} aria-hidden />
            </button>
          </div>
        )}
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void send(input)
          }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send(input)
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={focus ? 'Tanya soal lari ini…' : 'Tulis pertanyaan…'}
            aria-label="Pertanyaan"
            className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink"
            data-coach-input
          />
          {busy ? (
            <button type="button" onClick={() => abortRef.current?.abort()} aria-label="Hentikan" className="grid size-11 place-items-center rounded-xl border border-line-strong text-ink" data-coach-stop>
              <Square size={16} />
            </button>
          ) : (
            <button type="submit" disabled={!online || !input.trim()} aria-label="Kirim" className="grid size-11 place-items-center rounded-xl bg-volt text-volt-ink disabled:opacity-40" data-coach-send>
              <Send size={16} />
            </button>
          )}
        </form>
        <p className="text-center text-[10.5px] text-ink-3">Jawaban AI bisa keliru dan bukan diagnosis medis. Biaya ditagih ke kunci API Anda.</p>
      </div>
      <MemorySheet open={memOpen} onClose={() => setMemOpen(false)} />
      <DataPreviewSheet runId={focus?.id ?? null} open={preview} onClose={() => setPreview(false)} />
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1500)
    return () => clearTimeout(t)
  }, [done])
  return (
    <button
      type="button"
      onClick={() => void navigator.clipboard?.writeText(text).then(() => setDone(true), () => {})}
      aria-label={done ? 'Tersalin' : 'Salin jawaban'}
      className="inline-flex items-center gap-1 text-[10.5px] text-ink-3"
      data-coach-copy={done ? 'done' : 'idle'}
    >
      {done ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />} {done ? 'Tersalin' : 'Salin'}
    </button>
  )
}

/** Tanda "Diingat" di bawah jawaban; Batal hanya selama catatannya belum berubah lagi. */
function MemoryNotes({ ops, mems }: { ops: readonly MemoryOp[]; mems: readonly AiMemory[] | undefined }) {
  return (
    <ul className="mt-2 space-y-1 border-t border-line pt-1.5 text-xs text-ink-3" data-memory-notes>
      {ops.map((op, i) => {
        const m = op.after ?? op.before
        if (!m) return null
        return (
          <li key={i} className="flex items-start gap-1.5" data-memory-note>
            <Brain size={12} className="mt-0.5 shrink-0 text-volt" aria-hidden />
            <span className="min-w-0 flex-1 break-words">
              {op.after ? (op.before ? 'Diperbarui' : 'Diingat') : 'Dilupakan'} ({KIND_LABEL[m.kind]}): {m.text}
            </span>
            {mems && canUndo(op, mems) && (
              <button type="button" onClick={() => void undoMemory(getDb(), op).catch(() => {})} className="-my-1 px-1.5 py-1 font-medium text-volt" data-memory-undo>
                Batal
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Bubble({ m, mems, onRetry, onPlan }: { m: ChatMsg; mems: readonly AiMemory[] | undefined; onRetry?: () => void; onPlan?: (p: Proposal) => void }) {
  if (m.role === 'user')
    return (
      <div className="ml-8 whitespace-pre-wrap rounded-2xl rounded-br-md bg-volt/15 px-3 py-2 text-sm text-ink" data-coach-msg="user">
        {m.run && <span className="block text-[11px] text-ink-3">Tentang {m.run.label}</span>}
        {m.text}
      </div>
    )
  return (
    <div className={cn('mr-6 rounded-2xl rounded-bl-md border bg-surface px-3 py-2 text-sm text-ink-2', m.error ? 'border-bad/40' : 'border-line')} data-coach-msg="assistant">
      {m.text && <Rich text={m.text} />}
      {m.error && (
        <p className={cn('text-xs text-bad', m.text && 'mt-1.5')} role="alert" data-coach-error>
          {m.error}
        </p>
      )}
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-2.5 py-1 text-xs text-ink" data-coach-retry>
          <RotateCcw size={12} aria-hidden /> Coba lagi
        </button>
      )}
      {m.plan && <ProposalCard p={m.plan} onChange={onPlan} />}
      {m.mem && <MemoryNotes ops={m.mem} mems={mems} />}
      {(m.costUsd != null || (m.text && !m.error)) && (
        <div className="mt-1 flex items-center justify-end gap-3">
          {m.text && !m.error && <CopyButton text={m.text} />}
          {m.costUsd != null && (
            <span className="text-[10px] text-ink-3" data-coach-cost>
              {formatUsd(m.costUsd)}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
