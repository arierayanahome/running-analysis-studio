/**
 * Setelan Tanya AI (9G): disimpan per perangkat di localStorage — TIDAK ikut file cadangan JSON,
 * tidak ikut "Bagikan backup", dan tidak ditulis ke log diagnostik.
 * Kunci API milik pengguna sendiri; aplikasi tidak punya server.
 */

export const COACH_KEY = 'rt40-coach'
export const COACH_API_KEY = 'rt40-coach-key'
export const COACH_CHAT_KEY = 'rt40-coach-chat'

export type CoachModel = 'claude-opus-5-5' | 'claude-sonnet-5-5' | 'claude-haiku-5-5'

export interface ModelInfo {
  id: CoachModel
  label: string
  hint: string
  /** USD per 1 juta token */
  inUsd: number
  outUsd: number
  /** fallback otomatis di server bila pertanyaan ditolak filter keamanan */
  fallback: boolean
}

export const MODELS: readonly ModelInfo[] = [
  { id: 'claude-opus-5-5', label: 'Opus 5.5', hint: 'Paling cermat (bawaan)', inUsd: 4, outUsd: 20, fallback: true },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', hint: 'Lebih hemat', inUsd: 2, outUsd: 10, fallback: true },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', hint: 'Paling hemat', inUsd: 0.1, outUsd: 0.5, fallback: false },
]
export const DEFAULT_MODEL: CoachModel = 'claude-opus-5-5'
export const modelInfo = (id: CoachModel): ModelInfo => MODELS.find((m) => m.id === id) ?? MODELS[0]!

export interface CoachSettings {
  enabled: boolean
  /** waktu persetujuan pengiriman data (epoch ms); null = belum setuju */
  consentAt: number | null
  model: CoachModel
}
export const DEFAULT_COACH: CoachSettings = { enabled: false, consentAt: null, model: DEFAULT_MODEL }

export function parseCoach(raw: string | null): CoachSettings {
  if (!raw) return DEFAULT_COACH
  try {
    const v = JSON.parse(raw) as Partial<CoachSettings>
    return {
      enabled: v.enabled === true,
      consentAt: typeof v.consentAt === 'number' && Number.isFinite(v.consentAt) ? v.consentAt : null,
      model: MODELS.some((m) => m.id === v.model) ? (v.model as CoachModel) : DEFAULT_MODEL,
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

export interface ChatMsg {
  role: 'user' | 'assistant'
  text: string
  at: number
  /** perkiraan biaya balasan (USD), hanya assistant */
  costUsd?: number | null
  /** balasan tidak selesai (error/dibatalkan/ditolak) */
  error?: string | null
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
        if (!next.error && next.text.trim()) out.push({ role: 'user', content: m.text }, { role: 'assistant', content: next.text })
        i++
      } else if (i === chat.length - 1) out.push({ role: 'user', content: m.text })
    }
  }
  // batasi riwayat (pasangan terakhir) agar biaya tetap kecil; harus mulai dari user
  const keep = out.slice(-(maxTurns * 2 + 1))
  while (keep.length && keep[0]!.role !== 'user') keep.shift()
  return keep
}

/** Perkiraan biaya (USD) dari usage API. Token cache dibaca dihitung 10% harga input. */
export function estimateCostUsd(
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null },
  model: CoachModel,
): number {
  const m = modelInfo(model)
  const input = usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) * 1.25 + (usage.cache_read_input_tokens ?? 0) * 0.1
  return (input * m.inUsd + usage.output_tokens * m.outUsd) / 1_000_000
}

export const formatUsd = (v: number): string => (v < 0.001 ? '< $0,001' : `≈ $${v.toFixed(v < 0.1 ? 3 : 2).replace('.', ',')}`)
