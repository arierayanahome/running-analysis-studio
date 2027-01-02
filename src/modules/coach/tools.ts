/** Alat Tanya AI (0.11.34): mencatat memori, mencari arsip tanya-jawab, dan membuka riwayat latihan. Semua berjalan di HP. */
import { RUN_TYPES } from '../streams/classify'
import type { StudioDB } from '../storage/db'
import { HISTORY_KINDS, HISTORY_ROWS, HISTORY_SORTS, queryHistory, type HistoryInput, type HistoryQuery } from './history'
import { buildProposal, ProposalError, proposalResult, type Proposal, type ScheduleState } from './propose'
import { addMemory, deleteMemory, editMemory, isKind, MEMORY_KINDS, MEMORY_TEXT_MAX, MemoryError, searchChats, type MemoryOp } from './memory'

const DATE = { type: 'string', description: 'yyyy-mm-dd' } as const

export const COACH_TOOLS = [
  {
    name: 'ingat',
    description: `Simpan, perbarui, atau hapus satu catatan di memori jangka panjang tentang pengguna. Catatan ikut dibaca di semua obrolan berikutnya. Satu catatan = satu fakta, maksimal ${MEMORY_TEXT_MAX} karakter.`,
    input_schema: {
      type: 'object' as const,
      properties: {
        aksi: { type: 'string', enum: ['simpan', 'ubah', 'hapus'] },
        id: { type: 'string', description: 'id catatan dari <memori>; wajib untuk ubah dan hapus' },
        jenis: { type: 'string', enum: [...MEMORY_KINDS] },
        isi: { type: 'string', description: 'isi catatan; wajib untuk simpan dan ubah' },
      },
      required: ['aksi'],
      additionalProperties: false,
    },
  },
  {
    name: 'cari_obrolan_lama',
    description: 'Cari tanya-jawab lama di arsip (di luar obrolan yang sedang terlihat). Pakai saat pengguna merujuk pembahasan sebelumnya atau saat jawaban lama relevan. Hasil urut dari yang paling cocok.',
    input_schema: {
      type: 'object' as const,
      properties: { kata_kunci: { type: 'string', description: 'beberapa kata inti; kosongkan untuk yang terbaru' }, dari: DATE, sampai: DATE },
      additionalProperties: false,
    },
  },
  {
    name: 'riwayat_latihan',
    description: `Buka baris rinci dari seluruh riwayat latihan, periode mana pun. Pakai saat butuh data di luar lari_terakhir dan checkin_14_hari, misalnya membandingkan periode lama atau mencari lari tercepat di suatu jarak. Maksimal ${HISTORY_ROWS} baris per panggilan; persempit dengan tanggal atau jarak bila total_cocok lebih besar.`,
    input_schema: {
      type: 'object' as const,
      properties: {
        data: { type: 'string', enum: [...HISTORY_KINDS] },
        dari: DATE,
        sampai: DATE,
        jenis_lari: { type: 'string', enum: [...RUN_TYPES] },
        min_km: { type: 'number' },
        max_km: { type: 'number' },
        urut: { type: 'string', enum: [...HISTORY_SORTS], description: 'terjauh dan tercepat hanya untuk lari' },
      },
      required: ['data'],
      additionalProperties: false,
    },
  },
]

/** Label proses di layar selama alat berjalan. */
export const TOOL_LABEL: Readonly<Record<string, string>> = { ingat: 'Mencatat ke memori…', cari_obrolan_lama: 'Membuka obrolan lama…', riwayat_latihan: 'Membuka riwayat latihan…', usulkan_jadwal: 'Menyusun usulan jadwal…' }

export interface ToolDeps {
  db: StudioDB
  history: () => Promise<HistoryInput>
  /** dipanggil tiap memori berubah, untuk tanda "Diingat" + Batal */
  onMemory: (op: MemoryOp) => void
  /** 0.11.51: jadwal aktif (null = belum ada program) & penerima usulan */
  schedule?: () => Promise<ScheduleState | null>
  onProposal?: (p: Proposal) => void
}

class InputError extends Error {}
const optDate = (v: unknown, k: string): string | undefined => {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new InputError(`${k} harus yyyy-mm-dd.`)
  return v
}
const optNum = (v: unknown, k: string): number | undefined => {
  if (v === undefined || v === null) return undefined
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new InputError(`${k} harus angka.`)
  return v
}
function optEnum<T extends string>(v: unknown, xs: readonly T[], k: string): T | undefined {
  if (v === undefined || v === null || v === '') return undefined
  if (!(xs as readonly unknown[]).includes(v)) throw new InputError(`${k} harus salah satu dari: ${xs.join(', ')}.`)
  return v as T
}

/** Jalankan satu alat. Input dari model selalu diperiksa; kesalahan dikembalikan ke model, tidak dilempar. */
export async function runTool(name: string, raw: unknown, deps: ToolDeps): Promise<{ content: string; isError: boolean }> {
  const ok = (v: unknown) => ({ content: JSON.stringify(v), isError: false })
  try {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new InputError('Input alat tidak valid.')
    const i = raw as Record<string, unknown>
    if (name === 'ingat') {
      const jenis = i.jenis === undefined ? undefined : isKind(i.jenis) ? i.jenis : null
      if (jenis === null) throw new InputError(`jenis harus salah satu dari: ${MEMORY_KINDS.join(', ')}.`)
      const isi = typeof i.isi === 'string' ? i.isi : ''
      const id = typeof i.id === 'string' ? i.id : ''
      if (i.aksi === 'simpan') {
        const op = await addMemory(deps.db, { kind: jenis ?? 'lainnya', text: isi, by: 'ai' })
        if (!op) return ok({ status: 'sudah ada, tidak digandakan' })
        deps.onMemory(op)
        return ok({ status: 'tersimpan', id: op.after!.id })
      }
      if (i.aksi === 'ubah') {
        deps.onMemory(await editMemory(deps.db, id, { kind: jenis, text: isi, by: 'ai' }))
        return ok({ status: 'diperbarui' })
      }
      if (i.aksi === 'hapus') {
        deps.onMemory(await deleteMemory(deps.db, id))
        return ok({ status: 'dihapus' })
      }
      throw new InputError('aksi harus simpan, ubah, atau hapus.')
    }
    if (name === 'cari_obrolan_lama')
      return ok(searchChats(await deps.db.aiChats.toArray(), { kata_kunci: typeof i.kata_kunci === 'string' ? i.kata_kunci : undefined, dari: optDate(i.dari, 'dari'), sampai: optDate(i.sampai, 'sampai') }))
    if (name === 'riwayat_latihan') {
      const data = optEnum(i.data, HISTORY_KINDS, 'data')
      if (!data) throw new InputError(`data wajib diisi: ${HISTORY_KINDS.join(', ')}.`)
      const q: HistoryQuery = { data, dari: optDate(i.dari, 'dari'), sampai: optDate(i.sampai, 'sampai'), jenis_lari: optEnum(i.jenis_lari, RUN_TYPES, 'jenis_lari'), min_km: optNum(i.min_km, 'min_km'), max_km: optNum(i.max_km, 'max_km'), urut: optEnum(i.urut, HISTORY_SORTS, 'urut') }
      return ok(queryHistory(await deps.history(), q))
    }
    if (name === 'usulkan_jadwal' && deps.schedule && deps.onProposal) {
      const s = await deps.schedule()
      if (!s) throw new InputError('Belum ada program aktif.')
      const p = buildProposal(raw, s)
      deps.onProposal(p)
      return ok(proposalResult(p))
    }
    throw new InputError('Alat tidak dikenal.')
  } catch (e) {
    return { content: e instanceof InputError || e instanceof MemoryError || e instanceof ProposalError ? e.message : 'Gagal membaca data di HP.', isError: true }
  }
}
