/**
 * Panggilan langsung browser → api.anthropic.com memakai SDK resmi (tanpa server perantara).
 * SDK dimuat dinamis hanya saat dipakai agar bundle utama tidak membesar.
 * Kunci API tidak pernah ditulis ke log/diagnostik.
 */
import type { BetaMessageParam, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta/messages'
import { dataBlock, estimateCostUsd, MAX_TOKENS, modelInfo, systemPrompt, type CoachModel } from '../../modules/coach'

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
  /** biaya putaran yang sudah selesai sebelum gagal */
  costUsd: number | null = null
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

/** Batas putaran alat per pertanyaan (tiap putaran = satu panggilan API berbayar). */
export const MAX_TOOL_ROUNDS = 5

export interface CoachTool {
  name: string
  description: string
  input_schema: { type: 'object'; [k: string]: unknown }
}
export interface CoachTools {
  defs: readonly CoachTool[]
  run: (name: string, input: unknown) => Promise<{ content: string; isError: boolean }>
  onTool: (name: string | null) => void
}

export async function streamCoach(opts: {
  apiKey: string
  model: CoachModel
  contextJson: string
  messages: { role: 'user' | 'assistant'; content: string }[]
  signal: AbortSignal
  onText: (fullText: string) => void
  /** 0.11.34: blok <memori>, hanya bila Memori AI menyala; dibekukan selama satu pertanyaan */
  memoryBlock?: string | null
  /** 0.11.51: alat yang boleh dipakai (memori/riwayat dan/atau usulan jadwal) */
  tools?: CoachTools | null
  /** aturan usulan jadwal ikut (ada program aktif) */
  schedule?: boolean
}): Promise<StreamResult> {
  const { Anthropic, client } = await makeClient(opts.apiKey)
  const info = modelInfo(opts.model)
  const mem = opts.memoryBlock ?? null
  const tools = opts.tools?.defs.length ? opts.tools : null
  // Awalan (alat, system, pesan lama) tidak diubah selama putaran alat; hanya ditambah di belakang.
  const system = [
    { type: 'text' as const, text: systemPrompt(mem !== null, opts.schedule) },
    { type: 'text' as const, text: dataBlock(opts.contextJson), cache_control: { type: 'ephemeral' as const } },
    // sesudah tanda cache: memori berubah tidak membatalkan cache data latihan
    ...(mem !== null ? [{ type: 'text' as const, text: mem }] : []),
  ]
  const messages: BetaMessageParam[] = [...opts.messages]
  let text = ''
  let cost: number | null = null
  try {
    for (let round = 0; ; round++) {
      const before = text
      const stream = client.beta.messages.stream(
        {
          model: opts.model,
          max_tokens: MAX_TOKENS,
          // instruksi tetap + data latihan; ditandai cache agar pertanyaan lanjutan lebih murah
          system,
          output_config: { effort: 'low' },
          messages: [...messages],
          ...(tools ? { tools: [...tools.defs] } : {}),
          // fallback otomatis di server bila ditolak filter keamanan (Opus/Sonnet)
          ...(info.fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        },
        { signal: opts.signal },
      )
      stream.on('text', (delta) => {
        if (text === before && before) text += '\n\n'
        text += delta
        opts.onText(text)
      })
      const msg = await stream.finalMessage()
      if (msg.usage) cost = (cost ?? 0) + estimateCostUsd(msg.usage, opts.model)
      // alat hanya dijalankan pada stop_reason tool_use (bukan saat terpotong atau ditolak)
      const calls = tools && msg.stop_reason === 'tool_use' ? msg.content.filter((b) => b.type === 'tool_use') : []
      if (!tools || !calls.length || round > MAX_TOOL_ROUNDS) return { text, costUsd: cost, refused: msg.stop_reason === 'refusal', truncated: msg.stop_reason === 'max_tokens' }

      const results: BetaToolResultBlockParam[] = []
      for (const c of calls) {
        if (opts.signal.aborted) throw new CoachError('aborted', 'Dibatalkan.')
        tools.onTool(c.name)
        const r = round >= MAX_TOOL_ROUNDS ? { content: 'Batas alat untuk pertanyaan ini tercapai. Jawab sekarang dengan data yang sudah ada.', isError: true } : tools.defs.some((d) => d.name === c.name) ? await tools.run(c.name, c.input) : { content: 'Alat tidak dikenal.', isError: true }
        results.push({ type: 'tool_result', tool_use_id: c.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })
      }
      tools.onTool(null)
      messages.push({ role: 'assistant', content: msg.content }, { role: 'user', content: results })
    }
  } catch (e) {
    const err = toCoachError(Anthropic, e)
    err.partial = text
    err.costUsd = cost
    throw err
  }
}
