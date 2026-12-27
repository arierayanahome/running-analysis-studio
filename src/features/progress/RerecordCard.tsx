import { Video, X } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { formatDate } from '../../lib/format'
import { CAMERA_ANGLE_LABEL } from '../../lib/labels'
import { appDate } from '../../lib/tz'
import { formatPace } from '../../modules/journal'
import { loadSessionsWithMetrics, rerecordReminder } from '../../modules/progress'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'
import type { CameraAngle } from '../../modules/storage/types'

const KEY = 'video.rerecordDismissed'

/** v0.10.97: pengingat rekam ulang ≥ 28 hari setelah sesi dengan fokus perbaikan; bisa ditutup. */
export function RerecordCard() {
  const q = useLiveQuery(async () => {
    const db = getDb()
    const [list, dismissed] = await Promise.all([loadSessionsWithMetrics(db, {}, 60), getSetting<string[]>(db, KEY, [])])
    return { r: rerecordReminder(list, appDate(Date.now()), dismissed), list, dismissed }
  }, [])
  if (q.status !== 'ready' || !q.data.r) return null
  const r = q.data.r
  const s = q.data.list.find((x) => x.session.id === r.sessionId)?.session
  const pace = s?.run?.paceSec ?? null
  const dismiss = () => void setSetting(getDb(), KEY, [...q.data.dismissed, r.sessionId].slice(-20))
  return (
    <div className="rounded-2xl border border-volt/45 bg-surface p-3" data-rerecord={r.sessionId}>
      <div className="flex items-center gap-2">
        <p className="flex-1 text-[11px] font-semibold uppercase tracking-wider text-volt">Waktunya rekam ulang</p>
        <button type="button" onClick={dismiss} aria-label="Tutup pengingat" className="grid size-8 place-items-center rounded-lg text-ink-3" data-rerecord-dismiss>
          <X size={16} aria-hidden />
        </button>
      </div>
      <p className="text-sm font-medium text-ink">
        {Math.floor(r.days / 7)} minggu sejak fokus “{r.finding.title.toLowerCase()}”
      </p>
      <p className="mt-1 text-xs text-ink-2">
        {r.drills.length ? `Drill: ${r.drills.join(', ')}. ` : ''}Rekam dengan sudut {CAMERA_ANGLE_LABEL[r.cameraAngle as CameraAngle].toLowerCase()}
        {pace !== null ? `, pace ±${formatPace(pace)} /km` : ''} (sama dengan {formatDate(r.date)}) agar hasilnya sebanding.
      </p>
      <a href={hrefFor('analysis')} className="mt-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-volt text-sm font-semibold text-volt-ink" data-rerecord-go>
        <Video size={16} aria-hidden /> Rekam ulang
      </a>
    </div>
  )
}
