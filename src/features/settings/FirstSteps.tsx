import { Check, ChevronRight, Compass, X } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { listParq } from '../../modules/health'
import { EMPTY_PHYSIO, PHYSIO_KEY, type PhysioSettings } from '../../modules/physio'
import { getActivePlan } from '../../modules/plan'
import { BODY_KEY, PROFILE_NAME_KEY, validBody } from '../../modules/profile'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'

const DISMISS_KEY = 'firstStepsDismissed'
/** Setelah lari sebanyak ini, pengguna dianggap sudah mengenal aplikasinya. */
const NEW_USER_RUNS = 10

async function load() {
  const db = getDb()
  const [dismissed, runs, name, body, physio, parq, plan] = await Promise.all([
    getSetting<boolean>(db, DISMISS_KEY, false),
    db.activities.count(),
    getSetting<string | null>(db, PROFILE_NAME_KEY, null),
    getSetting<unknown>(db, BODY_KEY, null),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
    listParq(db),
    getActivePlan(db),
  ])
  return { dismissed, runs, profile: !!name && validBody(body), maxHr: !!physio?.maxHr, parq: parq.length > 0, plan: !!plan }
}

/** 0.11.48: panduan awal untuk pengguna baru — di Lari & Setelan (Beranda sengaja tidak diubah). Hilang sendiri setelah lengkap. */
export function FirstSteps() {
  const q = useLiveQuery(load, [])
  if (q.status !== 'ready') return null
  const d = q.data
  const steps: { id: string; done: boolean; label: string; hint: string; to?: string[] }[] = [
    { id: 'profile', done: d.profile, label: 'Isi profil', hint: 'Nama, tanggal lahir, jenis kelamin', to: ['settings', 'profile'] },
    { id: 'parq', done: d.parq, label: 'Cek kesiapan (PAR-Q+)', hint: '7 pertanyaan kesehatan singkat', to: ['health', 'parq'] },
    { id: 'import', done: d.runs > 0, label: 'Masukkan lari pertama', hint: 'File GPX dari Zepp atau arsip Strava', to: ['runs', 'import'] },
    { id: 'maxhr', done: d.maxHr, label: 'Isi HR maks', hint: d.runs ? 'Supaya zona HR tepat' : 'Bisa diisi setelah lari pertama masuk', to: d.runs ? ['runs', 'progress', 'physio'] : undefined },
    { id: 'plan', done: d.plan, label: 'Pilih program', hint: 'Baru mulai? Pilih "Kembali lari / pemula"', to: ['training', 'plan'] },
  ]
  const done = steps.filter((s) => s.done).length
  if (d.dismissed || d.runs >= NEW_USER_RUNS || done === steps.length) return null
  return (
    <div data-first-steps={`${done}/${steps.length}`}>
      <Card
        title="Panduan awal"
        icon={<Compass size={14} aria-hidden />}
        action={
          <span className="flex items-center gap-1 text-xs text-ink-2">
            {done} dari {steps.length}
            <button type="button" aria-label="Tutup panduan awal" onClick={() => void setSetting(getDb(), DISMISS_KEY, true)} className="-my-2 -mr-2 grid size-9 place-items-center text-ink-3" data-first-steps-close>
              <X size={15} aria-hidden />
            </button>
          </span>
        }
      >
        <ol className="divide-y divide-line">
          {steps.map((s, i) => {
            const body = (
              <>
                <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold ${s.done ? 'bg-ok/15 text-ok' : 'bg-surface-2 text-ink'}`}>{s.done ? <Check size={14} aria-label="Selesai" /> : i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${s.done ? 'text-ink-3' : 'font-medium text-ink'}`}>{s.label}</span>
                  {!s.done && <span className="block text-xs text-ink-3">{s.hint}</span>}
                </span>
              </>
            )
            return (
              <li key={s.id} data-step={s.id} data-done={s.done || undefined}>
                {s.done || !s.to ? (
                  <div className="flex items-center gap-3 py-2.5">{body}</div>
                ) : (
                  <a href={hrefFor(...(s.to as Parameters<typeof hrefFor>))} className="flex items-center gap-3 py-2.5">
                    {body}
                    <ChevronRight size={16} className="text-ink-3" aria-hidden />
                  </a>
                )}
              </li>
            )
          })}
        </ol>
      </Card>
    </div>
  )
}
