/**
 * Panggilan langsung browser → api.anthropic.com memakai SDK resmi (tanpa server perantara).
 * SDK dimuat dinamis hanya saat dipakai agar bundle utama tidak membesar.
 * Kunci API tidak pernah ditulis ke log/diagnostik.
 */
import { dataBlock, estimateCostUsd, MAX_TOKENS, modelInfo, SYSTEM_PROMPT, type CoachModel } from '../../modules/coach'

/** Alamat API bisa diganti hanya untuk uji otomatis (window.__coachBaseURL). */
const baseURL = () => (globalThis as { __coachBaseURL?: string }).__coachBaseURL

async function makeClient(apiKey: string) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  return { Anthropic, client: new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, baseURL: baseURL() }) }
}

export type CoachErrorKind = 'auth' | 'billing' | 'permission' | 'rate' | 'overloaded' | 'network' | 'bad' | 'aborted' | 'other'
export class CoachError extends Error {
  kind: CoachErrorKind
  /** teks yang sempat diterima sebelum gagal */
  partial = ''
  constructor(kind: CoachErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

type SdkModule = typeof import('@anthropic-ai/sdk')
function toCoachError(A: SdkModule['default'], e: unknown): CoachError {
  if (e instanceof CoachError) return e
  if (e instanceof A.APIUserAbortError) return new CoachError('aborted', 'Dibatalkan.')
  if (e instanceof A.AuthenticationError) return new CoachError('auth', 'Kunci API ditolak (401). Periksa kunci di Setelan › Tanya AI.')
  if (e instanceof A.PermissionDeniedError) return new CoachError('permission', 'Kunci API tidak punya izin untuk model ini (403).')
  if (e instanceof A.RateLimitError) return new CoachError('rate', 'Terlalu banyak permintaan (429). Tunggu sebentar lalu coba lagi.')
  if (e instanceof A.APIConnectionError) return new CoachError('network', 'Tidak bisa terhubung ke server Anthropic. Periksa koneksi internet.')
  if (e instanceof A.InternalServerError) return new CoachError('overloaded', 'Server Anthropic sedang sibuk. Coba lagi beberapa saat lagi.')
  if (e instanceof A.BadRequestError) {
    const msg = e.message.toLowerCase()
    if (msg.includes('credit') || msg.includes('billing') || msg.includes('balance')) return new CoachError('billing', 'Kredit API habis atau penagihan belum diatur di Console Anthropic.')
    return new CoachError('bad', 'Permintaan ditolak server (400). Coba pertanyaan lain atau hapus riwayat chat.')
  }
  if (e instanceof A.APIError && e.status === 402) return new CoachError('billing', 'Kredit API habis atau penagihan belum diatur di Console Anthropic.')
  return new CoachError('other', 'Terjadi kesalahan saat menghubungi AI.')
}

/** Cek kunci tanpa memakai token (GET /v1/models/{id}). */
export async function testKey(apiKey: string, model: CoachModel): Promise<void> {
  const { Anthropic, client } = await makeClient(apiKey)
  try {
    await client.models.retrieve(model)
  } catch (e) {
    throw toCoachError(Anthropic, e)
  }
}

export interface StreamResult {
  text: string
  costUsd: number | null
  /** jawaban ditolak filter keamanan */
  refused: boolean
  truncated: boolean
}

export async function streamCoach(opts: {
  apiKey: string
  model: CoachModel
  contextJson: string
  messages: { role: 'user' | 'assistant'; content: string }[]
  signal: AbortSignal
  onText: (fullText: string) => void
}): Promise<StreamResult> {
  const { Anthropic, client } = await makeClient(opts.apiKey)
  const info = modelInfo(opts.model)
  let text = ''
  try {
    const stream = client.beta.messages.stream(
      {
        model: opts.model,
        max_tokens: MAX_TOKENS,
        // instruksi tetap + data latihan; ditandai cache agar pertanyaan lanjutan lebih murah
        system: [
          { type: 'text', text: SYSTEM_PROMPT },
          { type: 'text', text: dataBlock(opts.contextJson), cache_control: { type: 'ephemeral' } },
        ],
        output_config: { effort: 'low' },
        messages: opts.messages,
        // fallback otomatis di server bila ditolak filter keamanan (Opus/Sonnet)
        ...(info.fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      },
      { signal: opts.signal },
    )
    stream.on('text', (delta) => {
      text += delta
      opts.onText(text)
    })
    const msg = await stream.finalMessage()
    return {
      text,
      costUsd: msg.usage ? estimateCostUsd(msg.usage, opts.model) : null,
      refused: msg.stop_reason === 'refusal',
      truncated: msg.stop_reason === 'max_tokens',
    }
  } catch (e) {
    const err = toCoachError(Anthropic, e)
    err.partial = text
    throw err
  }
}
