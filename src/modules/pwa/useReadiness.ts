import { useCallback, useEffect, useState } from 'react'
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
    return () => {
      alive = false
      navigator.serviceWorker?.removeEventListener('controllerchange', run)
    }
  }, [])

  return { report, refresh }
}
