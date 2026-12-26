import { useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { RefreshCw, X } from 'lucide-react'

/**
 * Mendaftarkan service worker dan menampilkan prompt saat versi baru tersedia.
 * Pembaruan hanya diterapkan setelah pengguna menyetujui (registerType: 'prompt').
 */
export function UpdatePrompt() {
  const regRef = useRef<ServiceWorkerRegistration | null>(null)
  const [updating, setUpdating] = useState(false)
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    // Aplikasi ter-install jarang dibuka ulang dari nol: cek versi baru saat
    // aplikasi kembali ke layar depan dan setiap 30 menit (hanya bila online).
    onRegisteredSW(_url, registration) {
      if (!registration) return
      regRef.current = registration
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

  /**
   * 11H: di iPhone (Safari/PWA iOS) `updateServiceWorker(true)` kadang tidak memuat ulang karena event "controlling"
   * tidak datang — tombol terasa tidak bisa diketuk. Cadangan: kirim SKIP_WAITING langsung ke service worker yang
   * menunggu, lalu muat ulang sendiri. Tombol menampilkan "Memperbarui…" supaya ketukan terasa.
   */
  const update = () => {
    if (updating) return
    setUpdating(true)
    void updateServiceWorker(true).catch(() => {})
    window.setTimeout(() => {
      void (async () => {
        try {
          const reg = regRef.current ?? (await navigator.serviceWorker?.getRegistration())
          reg?.waiting?.postMessage({ type: 'SKIP_WAITING' })
        } catch {
          /* tetap muat ulang */
        }
        window.setTimeout(() => window.location.reload(), 700)
      })()
    }, 2000)
  }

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
              <p className="mt-0.5 text-ink-2">Perbarui sekarang? Data analisa tetap aman.</p>
            </>
          ) : (
            <>
              <p className="font-medium text-ink">Aplikasi siap dipakai offline</p>
              <p className="mt-0.5 text-ink-2">Untuk analisa video offline, pasang model AI di Setelan.</p>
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
          onClick={update}
          disabled={updating}
          className="relative z-10 mt-3 inline-flex min-h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-lg bg-volt px-3 py-2 text-sm font-semibold text-volt-ink disabled:opacity-70"
          data-update-sw
        >
          <RefreshCw size={16} className={updating ? 'animate-spin' : undefined} /> {updating ? 'Memperbarui…' : 'Perbarui'}
        </button>
      )}
    </div>
  )
}
