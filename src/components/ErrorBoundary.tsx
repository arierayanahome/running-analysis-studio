import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'

/**
 * Pengaman error tampilan (audit program 31 Des, nomor 2). Satu error saat menggambar halaman dulu menghapus SELURUH
 * aplikasi (layar hitam) sehingga pengguna bisa mengira datanya hilang. Sekarang yang diganti hanya bagian yang error,
 * dengan pesan bahwa data tetap tersimpan, tombol Muat ulang, dan Ke Beranda.
 * - `page`: membungkus isi halaman; menu bawah tetap ada, berganti rute (`resetKey`) = coba tampilkan lagi.
 * - `app`: jaring terakhir di akar (header/kerangka ikut error).
 * Error di handler tombol / async tidak tertangkap di sini (aturan React) — itu ditangani masing-masing fitur.
 */
interface Props {
  variant: 'page' | 'app'
  /** Berubah → error dilupakan dan anak digambar ulang (mis. pindah halaman). */
  resetKey?: string
  children: ReactNode
}

interface State {
  error: Error | null
  key: string | undefined
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { key: props.resetKey, error: null } : null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[ErrorBoundary]', this.props.variant, error.message, info.componentStack ?? '')
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return <ErrorFallback variant={this.props.variant} error={error} />
  }
}

/** Gagal memuat bagian aplikasi (biasanya setelah pembaruan saat offline) — cukup muat ulang. */
const isChunkError = (e: Error) => /dynamically imported module|Importing a module script failed|Failed to fetch|Loading chunk/i.test(e.message)

export function ErrorFallback({ variant, error }: { variant: 'page' | 'app'; error: Error }) {
  const chunk = isChunkError(error)
  const toHome = () => {
    if (variant === 'app') {
      window.location.hash = ''
      window.location.reload()
    } else window.location.hash = ''
  }
  return (
    <div
      role="alert"
      data-error-boundary={variant}
      className={variant === 'app' ? 'flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg px-6 text-center' : 'flex flex-col items-center gap-3 px-4 py-10 text-center'}
    >
      <AlertTriangle size={28} className="text-warn" aria-hidden />
      <p className="text-base font-semibold text-ink">{chunk ? 'Bagian aplikasi belum termuat' : 'Halaman ini gagal ditampilkan'}</p>
      <p className="max-w-xs text-sm text-ink-2">
        {chunk ? 'Biasanya terjadi setelah pembaruan saat sinyal lemah. ' : 'Terjadi kesalahan saat menampilkan halaman ini. '}
        Data Anda tetap tersimpan di perangkat — tidak perlu menghapus data situs. Coba muat ulang.
      </p>
      <div className="mt-1 flex gap-2">
        <button type="button" onClick={() => window.location.reload()} className="h-11 rounded-xl bg-volt px-5 text-sm font-semibold text-volt-ink" data-error-reload>
          Muat ulang
        </button>
        <button type="button" onClick={toHome} className="h-11 rounded-xl border border-line px-5 text-sm font-semibold text-ink" data-error-home>
          Ke Beranda
        </button>
      </div>
      <details className="mt-2 max-w-xs text-left text-xs text-ink-3">
        <summary className="cursor-pointer">Detail teknis</summary>
        <p className="mt-1 break-words font-mono" data-error-message>
          {error.name}: {error.message}
        </p>
      </details>
    </div>
  )
}
