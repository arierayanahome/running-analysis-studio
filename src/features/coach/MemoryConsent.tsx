import { coachStore } from './store'

/** Data tambahan yang dikirim bila Memori AI menyala. Satu sumber untuk semua panel persetujuan. */
export const MEMORY_SENT = [
  'Catatan di Memori AI (dikirim di setiap pertanyaan)',
  'Ringkasan seluruh riwayat per bulan: km, pace, HR, strength, badminton, RHR, HRV, tidur',
  'Bila AI memerlukannya: rincian lari, check-in, strength, atau badminton dari periode lama, dan potongan tanya-jawab lama',
]
export const MEMORY_COST = 'Saat AI membuka data lama atau mencatat, satu pertanyaan memakai beberapa panggilan API, jadi biayanya bisa beberapa kali lipat. Biaya tiap jawaban tetap ditampilkan.'

/** Tawaran menyalakan Memori AI untuk pengguna yang sudah menyetujui versi lama Tanya AI. */
export function MemoryConsent({ onLater }: { onLater: () => void }) {
  return (
    <div className="mb-3 space-y-2 rounded-2xl border border-volt/40 bg-volt/5 p-3 text-xs text-ink-2" data-memory-consent>
      <p className="text-sm font-medium text-ink">Nyalakan Memori AI?</p>
      <p>AI akan mengingat hal penting dari obrolan, membuka tanya-jawab lama, dan melihat seluruh riwayat latihan. Catatan disimpan di HP ini. Yang ikut dikirim ke server Anthropic:</p>
      <ul className="list-disc pl-4">
        {MEMORY_SENT.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      <p>{MEMORY_COST}</p>
      <div className="flex gap-3 text-sm">
        <button type="button" onClick={() => coachStore.setSettings({ memory: true, memoryAsked: true })} className="min-h-11 rounded-lg bg-volt px-4 font-medium text-volt-ink" data-memory-agree>
          Setuju &amp; nyalakan
        </button>
        <button type="button" onClick={onLater} className="min-h-11 px-2 font-medium text-ink-2" data-memory-later>
          Nanti saja
        </button>
      </div>
    </div>
  )
}
