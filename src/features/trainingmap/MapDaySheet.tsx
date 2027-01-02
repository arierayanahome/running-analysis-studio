import { lazySheet } from '../../components/ui/lazySheet'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Activity } from '../../modules/storage/types'
import type { BuildMapInput } from '../../modules/trainingmap'
import { useHomeData } from '../home/useHomeData'

const DaySheet = lazySheet(() => import('../home/DaySheet').then((m) => m.DaySheet), (p) => p.date !== null)

/**
 * 15E: bulatan peta latihan → popup hari yang sama dengan kalender Beranda, di atas peta.
 * Habis menghapus lari terakhir di hari itu popup menutup sendiri; setiap hapus memunculkan catatan singkat di peta.
 */
export function useMapDaySheet(): { open: (date: string) => void; sheet: ReactNode; notice: ReactNode } {
  const { q, today } = useHomeData()
  const [day, setDay] = useState<string | null>(null)
  const [notice, setNotice] = useState(false)
  const data = q.status === 'ready' ? q.data.calendar : null
  const runs = day && data ? data.activities.filter((a) => a.date === day).length : 0
  // bandingkan jumlah lari hari yang sama saat render (‹ › ke hari lain bukan hapus)
  const [prev, setPrev] = useState<{ day: string; n: number } | null>(null)
  if (day !== null && data && (prev?.day !== day || prev.n !== runs)) {
    if (prev && prev.day === day && runs < prev.n) {
      setNotice(true)
      if (runs === 0) setDay(null)
    }
    setPrev({ day, n: runs })
  }
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(false), 3500)
    return () => clearTimeout(t)
  }, [notice])
  const open = (date: string) => {
    setPrev(null)
    setDay(date)
  }
  return {
    open,
    sheet: data ? <DaySheet date={day} data={data} today={today} onClose={() => setDay(null)} onNavigate={setDay} /> : null,
    notice: notice ? (
      <p role="status" className="mt-2 rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-bg" data-map-deleted>
        Lari dihapus · peta diperbarui
      </p>
    ) : null,
  }
}

/**
 * 15F: jenis lari untuk warna bulatan — konfirmasi pengguna, lalu jenis yang sudah ditetapkan aplikasi,
 * lalu tebakan rekaman bila keyakinannya bukan rendah. Selain itu null → abu-abu (tidak ditebak-tebak).
 */
export function useRunTypeOf(): BuildMapInput['typeOf'] {
  const { q } = useHomeData()
  const cal = q.status === 'ready' ? q.data.calendar : null
  return useMemo(() => {
    if (!cal) return undefined
    return (a) => {
      const id = a.id
      if (!id) return null
      const own = (a as Partial<Activity>).runType?.type
      if (own) return own
      const t = cal.types?.get(id)?.type
      if (t) return t
      const h = cal.typeHints?.get(id)
      return h && h.confidence !== 'low' ? h.type : null
    }
  }, [cal])
}
