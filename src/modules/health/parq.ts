import type { ParqRecord } from '../storage/types'
import { addMonths, SOON_DAYS } from './checkup'

/**
 * 7 pertanyaan umum PAR-Q+ (terjemahan bebas ke bahasa Indonesia, bukan formulir resmi).
 * Aplikasi tidak memuat halaman lanjutan PAR-Q+ — jawaban "Ya" hanya memunculkan saran konsultasi.
 */
export const PARQ_QUESTIONS: readonly { q: string; hint?: string }[] = [
  { q: 'Apakah dokter pernah mengatakan Anda memiliki kondisi jantung ATAU tekanan darah tinggi?' },
  { q: 'Apakah Anda merasakan nyeri dada saat istirahat, saat aktivitas sehari-hari, ATAU saat aktivitas fisik?' },
  { q: 'Dalam 12 bulan terakhir, apakah Anda pernah kehilangan keseimbangan karena pusing ATAU kehilangan kesadaran?', hint: 'Jawab Tidak bila pusing hanya terkait napas terengah saat olahraga berat.' },
  { q: 'Apakah Anda pernah didiagnosis memiliki kondisi medis kronis lain (selain penyakit jantung atau tekanan darah tinggi)?' },
  { q: 'Apakah saat ini Anda mengonsumsi obat resep untuk kondisi medis kronis?' },
  { q: 'Apakah saat ini (atau dalam 12 bulan terakhir) Anda memiliki masalah tulang, sendi, atau jaringan lunak (otot, ligamen, tendon) yang bisa memburuk bila lebih aktif?', hint: 'Jawab Tidak bila masalahnya sudah lampau dan tidak membatasi aktivitas saat ini.' },
  { q: 'Apakah dokter pernah mengatakan Anda sebaiknya hanya melakukan aktivitas fisik dengan pengawasan medis?' },
]
export const PARQ_N = PARQ_QUESTIONS.length

export const PARQ_RESULT = {
  yes: 'Ada jawaban Ya. PAR-Q+ menyarankan berkonsultasi dengan dokter atau tenaga profesional olahraga yang berkualifikasi sebelum menambah intensitas aktivitas fisik. Ini bukan larangan dan bukan diagnosis.',
  no: 'Semua jawaban Tidak. Menurut PAR-Q+, Anda dapat mulai atau menambah aktivitas fisik secara bertahap. Isi ulang bila kondisi kesehatan berubah.',
} as const

export const parqHasYes = (r: Pick<ParqRecord, 'answers'>) => r.answers.some(Boolean)

export const sortParq = (rs: readonly ParqRecord[]) => [...rs].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)

export interface ParqDue {
  status: 'none' | 'ok' | 'soon' | 'overdue'
  last: ParqRecord | null
  due: string | null
  days: number | null
}

/** PAR-Q+ dianjurkan diulang tiap 12 bulan (atau saat kondisi berubah). */
export function parqDue(rs: readonly ParqRecord[], today: string): ParqDue {
  const last = sortParq(rs).filter((r) => r.date <= today).at(-1) ?? null
  if (!last) return { status: 'none', last: null, due: null, days: null }
  const due = addMonths(last.date, 12)
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  return { status: days < 0 ? 'overdue' : days <= SOON_DAYS ? 'soon' : 'ok', last, due, days }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** null = boleh disimpan; selain itu pesan kesalahan. */
export function parqDraftError(date: string, answers: readonly (boolean | null)[], today: string): string | null {
  if (!DATE.test(date)) return 'Tanggal wajib diisi.'
  if (date > today) return 'Tanggal tidak boleh di masa depan.'
  if (answers.length !== PARQ_N || answers.some((a) => a === null)) return 'Jawab ketujuh pertanyaan (Ya/Tidak).'
  return null
}

export function validParqRow(v: unknown): v is ParqRecord {
  const r = v as ParqRecord
  return (
    !!r &&
    typeof r === 'object' &&
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    r.id.length <= 64 &&
    typeof r.date === 'string' &&
    DATE.test(r.date) &&
    Array.isArray(r.answers) &&
    r.answers.length === PARQ_N &&
    r.answers.every((a) => typeof a === 'boolean') &&
    typeof r.createdAt === 'number' &&
    Number.isFinite(r.createdAt)
  )
}
