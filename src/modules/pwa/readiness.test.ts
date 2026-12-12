import { describe, expect, it } from 'vitest'
import { buildReadinessReport, type ReadinessProbe } from './readiness'

const base: ReadinessProbe = {
  serviceWorkerSupported: true,
  serviceWorkerControlling: true,
  cacheSupported: true,
  appShellCached: true,
  aiModelCached: null,
  wasmCached: null,
}

describe('buildReadinessReport', () => {
  it('Phase 1: app shell siap, analisis offline BELUM siap karena model/WASM belum terpasang', () => {
    const r = buildReadinessReport(base, 0)
    expect(r.appShellOfflineReady).toBe(true)
    expect(r.offlineAnalysisReady).toBe(false)
    expect(r.items.find((i) => i.key === 'ai-model')?.state).toBe('not-installed')
  })

  it('tidak pernah "siap" bila satu aset penting gagal di-cache', () => {
    const r = buildReadinessReport({ ...base, aiModelCached: true, wasmCached: false }, 0)
    expect(r.offlineAnalysisReady).toBe(false)
    expect(r.items.find((i) => i.key === 'wasm')?.state).toBe('missing')
  })

  it('siap penuh hanya bila semua aset ada', () => {
    const r = buildReadinessReport({ ...base, aiModelCached: true, wasmCached: true }, 0)
    expect(r.offlineAnalysisReady).toBe(true)
  })

  it('service worker belum mengontrol halaman -> app shell belum siap offline', () => {
    const r = buildReadinessReport({ ...base, serviceWorkerControlling: false }, 0)
    expect(r.appShellOfflineReady).toBe(false)
  })

  it('browser tanpa dukungan -> unsupported', () => {
    const r = buildReadinessReport({ ...base, serviceWorkerSupported: false, cacheSupported: false }, 0)
    expect(r.items.filter((i) => i.state === 'unsupported')).toHaveLength(2)
    expect(r.appShellOfflineReady).toBe(false)
  })
})
