import { createPortal } from 'react-dom'
import { hrefFor } from '../../app/router'

/**
 * 10S: pintasan Tanya AI di Beranda — garis vertikal tipis menempel di tepi kanan, tengah layar.
 * Bukan tombol bulat agar tidak menutupi isi kartu & tetap rapi saat di-screenshot.
 * Catatan: di writing-mode vertikal padding Tailwind (logis) terbalik — `px` = panjang strip, `py` = tebal.
 * Di-portal ke <body> supaya `fixed` tidak ikut transform halaman (geser antar-tab).
 * Belum diatur (tanpa API key) → halaman Tanya AI menampilkan pengaturannya.
 */
export function AiConsultTab() {
  return createPortal(
    <a
      href={hrefFor('coach')}
      aria-label="AI Consult — tanya AI soal data latihan"
      className="fixed right-0 top-1/2 z-20 block -translate-y-1/2 rotate-180 rounded-r-md bg-volt/85 px-2.5 py-[3px] text-[9px] font-semibold uppercase leading-none tracking-[0.14em] text-volt-ink [writing-mode:vertical-rl]"
      data-ai-consult
    >
      AI Consult
    </a>,
    document.body,
  )
}
