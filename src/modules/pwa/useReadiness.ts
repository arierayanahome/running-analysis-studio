import { useCallback, useEffect, useState } from 'react'
import { ai } from '../../features/ai/aiStore'
import { checkReadiness, type ReadinessReport } from './readiness'

export function useReadiness() {
  const [report, setReport] = useState<ReadinessReport | null>(null)

  const refresh = useCallback(async () => {
    setReport(await checkReadiness())
  }, [])

  useEffect(() => {
    let alive = true
    const run = () => {
      void checkReadiness().then((r) => {
        if (alive) setReport(r)
      })
    }
    run()
    // Service worker pertama kali mengambil alih halaman -> periksa ulang.
    navigator.serviceWorker?.addEventListener('controllerchange', run)
    // Model AI dipasang/dihapus -> periksa ulang.
    let lastStatus = ai.get().status
    const unsub = ai.subscribe(() => {
      const st = ai.get().status
      if (st !== lastStatus && (st === 'installed' || st === 'missing')) run()
      lastStatus = st
    })
    return () => {
      alive = false
      unsub()
      navigator.serviceWorker?.removeEventListener('controllerchange', run)
    }
  }, [])

  return { report, refresh }
}
