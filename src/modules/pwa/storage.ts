/**
 * Persistensi penyimpanan (mitigasi risiko P2): tanpa izin "persist",
 * browser Android dapat menghapus IndexedDB saat ruang penyimpanan menipis.
 */

export interface StorageStatus {
  supported: boolean
  persisted: boolean | null
  usageBytes: number | null
  quotaBytes: number | null
}

export async function getStorageStatus(): Promise<StorageStatus> {
  const sm = navigator.storage
  if (!sm) return { supported: false, persisted: null, usageBytes: null, quotaBytes: null }
  const [persisted, estimate] = await Promise.all([
    sm.persisted ? sm.persisted().catch(() => null) : Promise.resolve(null),
    sm.estimate ? sm.estimate().catch(() => null) : Promise.resolve(null),
  ])
  return {
    supported: true,
    persisted,
    usageBytes: estimate?.usage ?? null,
    quotaBytes: estimate?.quota ?? null,
  }
}

/** Meminta penyimpanan persisten. Mengembalikan status akhir (browser yang memutuskan). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  try {
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

/** true bila aplikasi dibuka sebagai PWA ter-install (bukan tab browser biasa). */
export function isInstalledApp(): boolean {
  return globalThis.matchMedia?.('(display-mode: standalone)').matches === true
}

/**
 * Dipanggil sekali saat aplikasi dimulai. Chrome tidak menampilkan dialog untuk persist();
 * keputusan diambil diam-diam, dan paling mungkin disetujui saat berjalan sebagai aplikasi ter-install.
 */
export async function requestPersistenceIfInstalled(): Promise<void> {
  if (!isInstalledApp() || !navigator.storage?.persisted) return
  try {
    if (!(await navigator.storage.persisted())) await requestPersistentStorage()
  } catch {
    // diabaikan: status tetap terlihat di Setelan
  }
}
