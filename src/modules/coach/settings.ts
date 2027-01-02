/**
 * Setelan Tanya AI (9G): disimpan per perangkat di localStorage — TIDAK ikut file cadangan JSON,
 * tidak ikut "Bagikan backup", dan tidak ditulis ke log diagnostik.
 * Kunci API milik pengguna sendiri; aplikasi tidak punya server.
 */
import { proposalNote, type Proposal } from './propose'
import type { MemoryOp } from './memory'

export const COACH_KEY = 'rt40-coach'
export const COACH_API_KEY = 'rt40-coach-key'
export const COACH_CHAT_KEY = 'rt40-coach-chat'

export type CoachModel = 'claude-opus-5-6' | 'claude-sonnet-5-6' | 'claude-haiku-5-5'

export interface ModelInfo {
  id: CoachModel
  label: string
  hint: string
  /** USD per 1 juta token */
  inUsd: number
  outUsd: number
  /** pengali harga input untuk token cache yang dibaca (Opus/Sonnet 5.6: 0,05×; lainnya 0,1×) */
  cacheReadMul: number
  /** Haiku 5.5: prompt di atas batas ini (token, termasuk cache) memakai harga panjang */
  longPrompt?: { above: number; mul: number }
  /** fallback otomatis di server bila pertanyaan ditolak filter keamanan */
  fallback: boolean
}

export const MODELS: readonly ModelInfo[] = [
  { id: 'claude-opus-5-6', label: 'Opus 5.6', hint: 'Paling cermat (bawaan)', inUsd: 4, outUsd: 20, cacheReadMul: 0.05, fallback: true },
  { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6', hint: 'Lebih hemat', inUsd: 2, outUsd: 10, cacheReadMul: 0.05, fallback: true },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', hint: 'Paling hemat', inUsd: 0.1, outUsd: 0.5, cacheReadMul: 0.1, longPrompt: { above: 100_000, mul: 5 }, fallback: false },
]
export const DEFAULT_MODEL: CoachModel = 'claude-opus-5-6'
/** 0.11.29 (audit 31 Des nomor 14): pilihan lama pengguna pindah ke penerus dengan harga sama. */
const LEGACY_MODEL: Readonly<Record<string, CoachModel>> = { 'claude-opus-5-5': 'claude-opus-5-6', 'claude-sonnet-5-5': 'claude-sonnet-5-6' }
export const modelInfo = (id: CoachModel): ModelInfo => MODELS.find((m) => m.id === id) ?? MODELS[0]!

export interface CoachSettings {
  enabled: boolean
  /** waktu persetujuan pengiriman data (epoch ms); null = belum setuju */
  consentAt: number | null
  model: CoachModel
  /** 0.11.34: Memori AI disetujui & menyala (memori, arsip tanya-jawab, seluruh riwayat latihan). Tidak ada = belum/mati. */
  memory?: boolean
  /** tawaran Memori AI di halaman Tanya AI sudah ditutup */
  memoryAsked?: boolean
}
export const DEFAULT_COACH: CoachSettings = { enabled: false, consentAt: null, model: DEFAULT_MODEL }

export function parseCoach(raw: string | null): CoachSettings {
  if (!raw) return DEFAULT_COACH
  try {
    const v = JSON.parse(raw) as Partial<CoachSettings>
    return {
      enabled: v.enabled === true,
      consentAt: typeof v.consentAt === 'number' && Number.isFinite(v.consentAt) ? v.consentAt : null,
      model: MODELS.some((m) => m.id === v.model) ? (v.model as CoachModel) : (typeof v.model === 'string' && LEGACY_MODEL[v.model]) || DEFAULT_MODEL,
      ...(v.memory === true ? { memory: true } : {}),
      ...(v.memoryAsked === true ? { memoryAsked: true } : {}),
    }
  } catch {
    return DEFAULT_COACH
  }
}

/** Siap dipakai: dinyalakan, sudah setuju, dan ada kunci. */
export const coachReady = (s: CoachSettings, hasKey: boolean): boolean => s.enabled && s.consentAt !== null && hasKey

/** Pemeriksaan bentuk kunci (bukan validasi ke server). */
export function keyShapeError(key: string): string | null {
  const k = key.trim()
  if (!k) return 'Kunci API masih kosong.'
  if (/\s/.test(k)) return 'Kunci API tidak boleh berisi spasi.'
  if (!k.startsWith('sk-ant-')) return 'Kunci API Anthropic biasanya diawali "sk-ant-".'
  if (k.length < 20) return 'Kunci API terlalu pendek.'
  return null
}

/** Tampilan tersamar: sk-ant-…ABCD */
export const maskKey = (key: string): string => (key.length > 12 ? `sk-ant-…${key.slice(-4)}` : '••••')

// ---------- riwayat chat ----------

/** 0.11.50: lari yang dibahas dalam satu pertanyaan */
export interface ChatRun {
  id: string
  /** tanggal & jarak, tanpa nama aktivitas */
  label: string
}

export interface ChatMsg {
  role: 'user' | 'assistant'
  text: string
  run?: ChatRun
  at: number
  /** perkiraan biaya balasan (USD), hanya assistant */
  costUsd?: number | null
  /** balasan tidak selesai (error/dibatalkan/ditolak) */
  error?: string | null
  /** 0.11.34: perubahan memori selama balasan ini (untuk tanda "Diingat" + Batal) */
  mem?: MemoryOp[]
  /** 0.11.51: usulan ubah jadwal di bawah balasan ini */
  plan?: Proposal
}

export const CHAT_MAX = 60

export function parseChat(raw: string | null): ChatMsg[] {
  if (!raw) return []
  try {
    const v = JSON.parse(raw) as unknown
    if (!Array.isArray(v)) return []
    return v
      .filter((m): m is ChatMsg => !!m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && typeof m.at === 'number')
      .slice(-CHAT_MAX)
  } catch {
    return []
  }
}

/** Teks pertanyaan seperti yang dibaca AI & disimpan di arsip: penanda lari ikut supaya tetap jelas di obrolan berikutnya. */
export const askText = (m: Pick<ChatMsg, 'text' | 'run'>): string => (m.run ? `[Tentang ${m.run.label}] ${m.text}` : m.text)

/**
 * Pesan yang dikirim ke API: hanya pasangan yang berhasil, bergantian user/assistant, diakhiri user.
 * Balasan gagal beserta pertanyaannya tidak dikirim ulang.
 */
export function toApiMessages(chat: readonly ChatMsg[], maxTurns = 10): { role: 'user' | 'assistant'; content: string }[] {
  const out: { role: 'user' | 'assistant'; content: string }[] = []
  for (let i = 0; i < chat.length; i++) {
    const m = chat[i]!
    if (m.role === 'user') {
      const next = chat[i + 1]
      if (next?.role === 'assistant') {
        if (!next.error && next.text.trim()) out.push({ role: 'user', content: askText(m) }, { role: 'assistant', content: next.plan ? `${next.text}\n\n${proposalNote(next.plan)}` : next.text })
        i++
      } else if (i === chat.length - 1) out.push({ role: 'user', content: askText(m) })
    }
  }
  // batasi riwayat (pasangan terakhir) agar biaya tetap kecil; harus mulai dari user
  const keep = out.slice(-(maxTurns * 2 + 1))
  while (keep.length && keep[0]!.role !== 'user') keep.shift()
  return keep
}

/**
 * Perkiraan biaya (USD) dari usage API. Tulis cache 5 menit 1,25× harga input; baca cache memakai pengali
 * per model (0.11.29, audit 31 Des nomor 13: dulu 0,1× untuk semua, padahal Opus/Sonnet 0,05×).
 */
export function estimateCostUsd(
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null },
  model: CoachModel,
): number {
  const m = modelInfo(model)
  const write = usage.cache_creation_input_tokens ?? 0
  const read = usage.cache_read_input_tokens ?? 0
  const input = usage.input_tokens + write * 1.25 + read * m.cacheReadMul
  const long = m.longPrompt && usage.input_tokens + write + read > m.longPrompt.above ? m.longPrompt.mul : 1
  return ((input * m.inUsd + usage.output_tokens * m.outUsd) * long) / 1_000_000
}

export const formatUsd = (v: number): string => (v < 0.001 ? '< $0,001' : `≈ $${v.toFixed(v < 0.1 ? 3 : 2).replace('.', ',')}`)
