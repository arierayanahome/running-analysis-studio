import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { RefreshCw, X } from 'lucide-react'

/**
 * Mendaftarkan service worker dan menampilkan prompt saat versi baru tersedia.
 * Pembaruan hanya diterapkan setelah pengguna menyetujui (registerType: 'prompt').
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    // Aplikasi ter-install jarang dibuka ulang dari nol: cek versi baru saat
    // aplikasi kembali ke layar depan dan setiap 30 menit (hanya bila online).
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = () => {
        if (navigator.onLine && document.visibilityState === 'visible') void registration.update().catch(() => {})
      }
      document.addEventListener('visibilitychange', check)
      window.setInterval(check, 30 * 60 * 1000)
    },
  })

  // Info "siap offline" cukup sekilas; prompt pembaruan tetap tampil sampai ditanggapi.
  useEffect(() => {
    if (!offlineReady || needRefresh) return
    const t = window.setTimeout(() => setOfflineReady(false), 6000)
    return () => window.clearTimeout(t)
  }, [offlineReady, needRefresh, setOfflineReady])

  if (!needRefresh && !offlineReady) return null

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-xl border border-line-strong bg-surface-2 p-3 shadow-2xl shadow-black/60"
    >
      <div className="flex items-start gap-3">
        <div className="flex-1 text-sm">
          {needRefresh ? (
            <>
              <p className="font-medium text-ink">Versi baru tersedia</p>
              <p className="mt-0.5 text-ink-2">Perbarui sekarang? Data analisis tetap aman.</p>
            </>
          ) : (
            <>
              <p className="font-medium text-ink">App shell siap offline</p>
              <p className="mt-0.5 text-ink-2">Untuk analisis AI offline, pasang model AI di Setelan.</p>
            </>
          )}
        </div>
        <button
          type="button"
          aria-label="Tutup"
          onClick={() => {
            setNeedRefresh(false)
            setOfflineReady(false)
          }}
          className="-m-1 rounded-lg p-1 text-ink-3 hover:text-ink"
        >
          <X size={18} />
        </button>
      </div>
      {needRefresh && (
        <button
          type="button"
          onClick={() => void updateServiceWorker(true)}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-volt px-3 py-2 text-sm font-semibold text-volt-ink"
        >
          <RefreshCw size={16} /> Perbarui
        </button>
      )}
    </div>
  )
}
