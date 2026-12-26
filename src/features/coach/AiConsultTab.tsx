import { Sparkles } from 'lucide-react'
import { hrefFor } from '../../app/router'

/**
 * Paket T: pintasan AI Consult jadi ikon bulat di header (sebelah menu), tampil di semua halaman.
 * Menggantikan tab tegak di tepi kanan Beranda (10S) yang menimpa sudut kartu & tombol.
 * Belum diatur (tanpa API key) → halaman Tanya AI menampilkan pengaturannya.
 */
export function AiConsultButton() {
  return (
    <a
      href={hrefFor('coach')}
      aria-label="AI Consult — tanya AI soal data latihan"
      className="grid size-11 shrink-0 place-items-center rounded-full border border-volt/60 bg-surface text-volt"
      data-ai-consult
    >
      <Sparkles size={19} aria-hidden />
    </a>
  )
}
