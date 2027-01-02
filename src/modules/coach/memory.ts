/**
 * Memori AI (0.11.34): model tidak "belajar" sendiri; yang membuatnya ingat adalah catatan pendek di HP ini
 * yang dikirim lagi di setiap pertanyaan, ditambah arsip tanya-jawab yang bisa dicari AI lewat alat.
 */
import { appDate } from '../../lib/tz'
import type { StudioDB } from '../storage/db'
import type { AiChatPair, AiMemory, AiMemoryKind } from '../storage/types'
import { askText, type ChatMsg } from './settings'

export const MEMORY_KINDS: readonly AiMemoryKind[] = ['kondisi', 'jadwal', 'preferensi', 'tujuan', 'kesimpulan', 'lainnya']
export const KIND_LABEL: Record<AiMemoryKind, string> = { kondisi: 'Kondisi badan', jadwal: 'Jadwal', preferensi: 'Preferensi', tujuan: 'Tujuan', kesimpulan: 'Kesimpulan', lainnya: 'Lainnya' }
/** Batas supaya blok memori tetap kecil (ikut dikirim di setiap pertanyaan). */
export const MEMORY_MAX = 100
export const MEMORY_TEXT_MAX = 300

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isId = (v: unknown) => typeof v === 'string' && /^[0-9a-zA-Z-]{8,64}$/.test(v)
export const isKind = (v: unknown): v is AiMemoryKind => MEMORY_KINDS.includes(v as AiMemoryKind)

export const validMemoryRow = (v: unknown): v is AiMemory =>
  isObj(v) && isId(v.id) && isKind(v.kind) && typeof v.text === 'string' && v.text.trim().length > 0 && v.text.length <= MEMORY_TEXT_MAX && (v.by === 'ai' || v.by === 'user') && isNum(v.createdAt) && isNum(v.updatedAt)

export const validChatRow = (v: unknown): v is AiChatPair =>
  isObj(v) && isId(v.id) && isNum(v.at) && typeof v.question === 'string' && v.question.length > 0 && v.question.length <= 4000 && typeof v.answer === 'string' && v.answer.length > 0 && v.answer.length <= 40_000

/** Kesalahan yang aman ditampilkan ke pengguna dan ke model. */
export class MemoryError extends Error {}

export function cleanMemoryText(raw: string): string {
  const t = raw.replace(/\s+/g, ' ').trim()
  if (!t) throw new MemoryError('Isi memori kosong.')
  if (t.length > MEMORY_TEXT_MAX) throw new MemoryError(`Isi memori maksimal ${MEMORY_TEXT_MAX} karakter. Ringkas dulu.`)
  if (/sk-ant-/i.test(t)) throw new MemoryError('Kunci API tidak boleh disimpan di memori.')
  return t
}

/** Satu perubahan memori, cukup untuk membatalkannya. `after` null = dihapus; `before` null = baru. */
export interface MemoryOp {
  before: AiMemory | null
  after: AiMemory | null
}

export const listMemories = async (db: StudioDB): Promise<AiMemory[]> => (await db.aiMemories.toArray()).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))

/** null = isi yang sama persis sudah ada (tidak digandakan). */
export async function addMemory(db: StudioDB, m: { kind: AiMemoryKind; text: string; by: AiMemory['by'] }, now = Date.now()): Promise<MemoryOp | null> {
  const text = cleanMemoryText(m.text)
  return db.transaction('rw', db.aiMemories, async () => {
    const all = await db.aiMemories.toArray()
    if (all.some((x) => x.text.toLowerCase() === text.toLowerCase())) return null
    if (all.length >= MEMORY_MAX) throw new MemoryError(`Memori penuh (${MEMORY_MAX}). Hapus atau gabungkan catatan lama dulu.`)
    const after: AiMemory = { id: crypto.randomUUID(), kind: m.kind, text, by: m.by, createdAt: now, updatedAt: now }
    await db.aiMemories.add(after)
    return { before: null, after }
  })
}

export async function editMemory(db: StudioDB, id: string, m: { kind?: AiMemoryKind; text: string; by: AiMemory['by'] }, now = Date.now()): Promise<MemoryOp> {
  const text = cleanMemoryText(m.text)
  return db.transaction('rw', db.aiMemories, async () => {
    const before = await db.aiMemories.get(id)
    if (!before) throw new MemoryError('Catatan dengan id itu tidak ada.')
    const after: AiMemory = { ...before, kind: m.kind ?? before.kind, text, by: m.by, updatedAt: now }
    await db.aiMemories.put(after)
    return { before, after }
  })
}

export async function deleteMemory(db: StudioDB, id: string): Promise<MemoryOp> {
  return db.transaction('rw', db.aiMemories, async () => {
    const before = await db.aiMemories.get(id)
    if (!before) throw new MemoryError('Catatan dengan id itu tidak ada.')
    await db.aiMemories.delete(id)
    return { before, after: null }
  })
}

/** Masih bisa dibatalkan? Tidak, bila catatannya sudah diubah/dihapus lagi setelah itu. */
export function canUndo(op: MemoryOp, now: readonly AiMemory[]): boolean {
  const cur = now.find((m) => m.id === (op.after ?? op.before)?.id)
  if (!op.after) return !!op.before && !cur
  return !!cur && cur.text === op.after.text && cur.kind === op.after.kind && cur.updatedAt === op.after.updatedAt
}

export async function undoMemory(db: StudioDB, op: MemoryOp): Promise<boolean> {
  return db.transaction('rw', db.aiMemories, async () => {
    if (!canUndo(op, await db.aiMemories.toArray())) return false
    if (op.before) await db.aiMemories.put(op.before)
    else await db.aiMemories.delete(op.after!.id)
    return true
  })
}

// ---------- arsip tanya-jawab ----------

/** Pasangan tanya-jawab yang berhasil dari riwayat layar. */
export function pairsOf(chat: readonly ChatMsg[]): AiChatPair[] {
  return chat.flatMap((q, i) => {
    const a = chat[i + 1]
    return q.role === 'user' && q.text.trim() && a?.role === 'assistant' && !a.error && a.text.trim() ? [{ id: `chat-${q.at}`, at: q.at, question: askText(q), answer: a.text }] : []
  }).filter(validChatRow)
}

/** Idempoten: id dari waktu pertanyaan. Dipakai setelah tiap jawaban dan untuk riwayat yang sudah ada sebelum 0.11.34. */
export async function archiveChat(db: StudioDB, chat: readonly ChatMsg[]): Promise<void> {
  const rows = pairsOf(chat)
  if (rows.length) await db.aiChats.bulkPut(rows)
}

const words = (s: string) => [...new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2))]
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}… (dipotong)` : s)

export const CHAT_HITS = 8

/** Cari di arsip: makin banyak kata cocok makin atas, lalu yang terbaru. Tanpa kata kunci = terbaru dulu. */
export function searchChats(rows: readonly AiChatPair[], q: { kata_kunci?: string; dari?: string; sampai?: string }) {
  const ws = words(q.kata_kunci ?? '')
  const hits = rows
    .map((r) => ({ r, date: appDate(r.at) }))
    .filter((x) => (!q.dari || x.date >= q.dari) && (!q.sampai || x.date <= q.sampai))
    .map((x) => {
      const hay = `${x.r.question} ${x.r.answer}`.toLowerCase()
      return { ...x, score: ws.filter((w) => hay.includes(w)).length }
    })
    .filter((x) => !ws.length || x.score > 0)
    .sort((a, b) => b.score - a.score || b.r.at - a.r.at)
  return { total_cocok: hits.length, hasil: hits.slice(0, CHAT_HITS).map((x) => ({ tanggal: x.date, tanya: cut(x.r.question, 400), jawab: cut(x.r.answer, 1200) })) }
}

// ---------- blok yang dikirim ----------

/** Blok memori di system prompt (juga ditampilkan di pratinjau data). */
export function memoryBlock(mems: readonly AiMemory[], chats: { count: number; first: number | null }): string {
  const body = {
    catatan: mems.map((m) => ({ id: m.id, jenis: m.kind, isi: m.text, dicatat: appDate(m.createdAt), ...(appDate(m.updatedAt) !== appDate(m.createdAt) ? { diperbarui: appDate(m.updatedAt) } : {}) })),
    arsip_tanya_jawab: { jumlah: chats.count, sejak: chats.first === null ? null : appDate(chats.first) },
  }
  return `<memori>\n${JSON.stringify(body, null, 1)}\n</memori>`
}

export async function loadMemoryBlock(db: StudioDB): Promise<string> {
  const [mems, count, first] = await Promise.all([listMemories(db), db.aiChats.count(), db.aiChats.orderBy('at').first()])
  return memoryBlock(mems, { count, first: first?.at ?? null })
}
