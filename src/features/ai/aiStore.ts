/**
 * Status model AI (terpasang/belum) + proses pemasangan, dibagi Setelan & Video Studio.
 * Pemasangan hanya terjadi atas tindakan pengguna (tidak mengunduh diam-diam).
 */
import { useSyncExternalStore } from 'react'
import {
  AiInstallError,
  getAiAssetStatus,
  installAiAssets,
  isAiInstalled,
  removeAiAssets,
  type InstallProgress,
} from '../../modules/pose/assets'

export interface AiState {
  status: 'checking' | 'installed' | 'missing' | 'installing' | 'error' | 'unsupported'
  progress: InstallProgress | null
  error: string | null
  /** naik setiap status berubah (untuk memicu pemeriksaan ulang readiness) */
  version: number
}

let state: AiState = { status: 'checking', progress: null, error: null, version: 0 }
const listeners = new Set<() => void>()
let abort: AbortController | null = null

function set(patch: Partial<AiState>) {
  state = { ...state, ...patch, version: state.version + 1 }
  listeners.forEach((l) => l())
}

export const ai = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },

  async refresh() {
    if (!('caches' in globalThis)) return set({ status: 'unsupported' })
    if (state.status === 'installing') return
    try {
      const s = await getAiAssetStatus(document.baseURI)
      set({ status: isAiInstalled(s) ? 'installed' : 'missing' })
    } catch {
      set({ status: 'missing' })
    }
  },

  async install() {
    if (state.status === 'installing') return
    abort = new AbortController()
    set({ status: 'installing', progress: null, error: null })
    try {
      await installAiAssets(document.baseURI, (progress) => set({ progress }), abort.signal)
      // Minta penyimpanan persisten agar model tidak dihapus browser saat memori penuh.
      void navigator.storage?.persist?.().catch(() => false)
      set({ status: 'installed', progress: null })
    } catch (e) {
      if (abort?.signal.aborted) set({ status: 'missing', progress: null })
      else
        set({
          status: 'error',
          progress: null,
          error: e instanceof AiInstallError ? e.message : 'Pemasangan gagal. Periksa koneksi lalu coba lagi.',
        })
    } finally {
      abort = null
    }
  },

  cancelInstall() {
    abort?.abort()
  },

  async remove() {
    await removeAiAssets()
    set({ status: 'missing' })
  },
}

export function useAi(): AiState {
  return useSyncExternalStore(ai.subscribe, ai.get, ai.get)
}
