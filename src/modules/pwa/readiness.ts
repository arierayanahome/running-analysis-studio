/**
 * Offline Readiness (spesifikasi §11).
 *
 * Prinsip: JANGAN menampilkan status siap offline jika aset penting belum
 * benar-benar ada di cache. Setiap item diperiksa terhadap Cache Storage.
 */

export type ReadinessState = 'ready' | 'missing' | 'not-installed' | 'unsupported' | 'checking'

export interface ReadinessItem {
  key: 'app-shell' | 'service-worker' | 'ai-model' | 'wasm'
  label: string
  state: ReadinessState
  detail: string
}

export interface ReadinessReport {
  items: ReadinessItem[]
  /** true HANYA jika semua item 'ready'. */
  offlineAnalysisReady: boolean
  /** true jika aplikasi (tanpa AI) bisa dibuka offline. */
  appShellOfflineReady: boolean
  checkedAt: number
}

export interface ReadinessProbe {
  serviceWorkerSupported: boolean
  serviceWorkerControlling: boolean
  cacheSupported: boolean
  appShellCached: boolean
  /** Phase 3: diisi pemeriksaan cache model & WASM MediaPipe. Sementara null = belum terpasang. */
  aiModelCached: boolean | null
  wasmCached: boolean | null
}

/** Logika murni, mudah diuji. Menerjemahkan hasil probe menjadi laporan. */
export function buildReadinessReport(p: ReadinessProbe, now = Date.now()): ReadinessReport {
  const swItem: ReadinessItem = !p.serviceWorkerSupported
    ? { key: 'service-worker', label: 'Service worker', state: 'unsupported', detail: 'Browser tidak mendukung service worker.' }
    : p.serviceWorkerControlling
      ? { key: 'service-worker', label: 'Service worker', state: 'ready', detail: 'Aktif dan mengontrol halaman.' }
      : { key: 'service-worker', label: 'Service worker', state: 'missing', detail: 'Belum aktif. Muat ulang aplikasi sekali saat online.' }

  const shellItem: ReadinessItem = !p.cacheSupported
    ? { key: 'app-shell', label: 'App shell', state: 'unsupported', detail: 'Cache Storage tidak tersedia.' }
    : p.appShellCached
      ? { key: 'app-shell', label: 'App shell', state: 'ready', detail: 'Antarmuka tersimpan untuk penggunaan offline.' }
      : { key: 'app-shell', label: 'App shell', state: 'missing', detail: 'Belum tersimpan di cache.' }

  const assetItem = (key: 'ai-model' | 'wasm', label: string, cached: boolean | null): ReadinessItem =>
    cached === null
      ? { key, label, state: 'not-installed', detail: 'Belum tersedia — dipasang pada Phase 3 (AI Pose Detection).' }
      : cached
        ? { key, label, state: 'ready', detail: 'Tersimpan lokal.' }
        : { key, label, state: 'missing', detail: 'Belum berhasil diunduh/di-cache.' }

  const items = [
    shellItem,
    swItem,
    assetItem('ai-model', 'Model AI (Pose Landmarker Lite)', p.aiModelCached),
    assetItem('wasm', 'MediaPipe WASM', p.wasmCached),
  ]

  const appShellOfflineReady = shellItem.state === 'ready' && swItem.state === 'ready'
  return {
    items,
    appShellOfflineReady,
    offlineAnalysisReady: items.every((i) => i.state === 'ready'),
    checkedAt: now,
  }
}

/** Probe nyata terhadap browser. */
export async function probeReadiness(): Promise<ReadinessProbe> {
  const serviceWorkerSupported = 'serviceWorker' in navigator
  const serviceWorkerControlling = serviceWorkerSupported && navigator.serviceWorker.controller !== null
  const cacheSupported = 'caches' in globalThis

  let appShellCached = false
  if (cacheSupported) {
    try {
      // Workbox menyimpan index.html dengan parameter revisi; ignoreSearch menanganinya.
      const hit = await caches.match(new URL('index.html', document.baseURI).href, { ignoreSearch: true })
      appShellCached = hit !== undefined
    } catch {
      appShellCached = false
    }
  }

  return {
    serviceWorkerSupported,
    serviceWorkerControlling,
    cacheSupported,
    appShellCached,
    aiModelCached: null,
    wasmCached: null,
  }
}

export async function checkReadiness(): Promise<ReadinessReport> {
  return buildReadinessReport(await probeReadiness())
}
