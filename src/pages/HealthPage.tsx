import { useState } from 'react'
import { hrefFor, useRoute } from '../app/router'
import { PageHeader } from '../components/ui/PageHeader'
import { CheckupEditor } from '../features/health/CheckupEditor'
import { CheckupDetail, CheckupOverview } from '../features/health/CheckupOverview'
import { InjuryPanel } from '../features/health/InjuryPanel'
import { ParqPanel } from '../features/health/ParqPanel'
import { localDate } from '../modules/activities'
import { listCheckins } from '../modules/checkin'
import { listCheckups, listInjuries, listParq } from '../modules/health'
import { getDb, useLiveQuery } from '../modules/storage'

type Tab = 'checkup' | 'parq' | 'injury'
const TABS: { id: Tab; label: string }[] = [
  { id: 'checkup', label: 'Checkup' },
  { id: 'parq', label: 'PAR-Q+' },
  { id: 'injury', label: 'Cedera' },
]

async function load() {
  const db = getDb()
  const [checkups, parq, injuries, checkins] = await Promise.all([listCheckups(db), listParq(db), listInjuries(db), listCheckins(db)])
  return { checkups, parq, injuries, checkins }
}

/** Kesehatan: medical checkup tahunan (10A), PAR-Q+ & riwayat cedera (10B). Semua lokal, tidak dikirim ke Tanya AI. */
export default function HealthPage() {
  const { params } = useRoute()
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(load, [])
  const d = q.status === 'ready' ? q.data : null
  const tab: Tab = params[0] === 'parq' || params[0] === 'injury' ? params[0] : 'checkup'
  const sub = params.slice(1)
  // #health/checkup/new → form baru · #health/checkup/<id> → detail · #health/checkup/<id>/edit → ubah
  const ckId = tab === 'checkup' && params[0] === 'checkup' ? (params[1] ?? null) : null
  const editId = ckId === 'new' || params[2] === 'edit' ? ckId : null
  const detailId = ckId && !editId ? ckId : null
  const editing = editId && editId !== 'new' ? (d?.checkups.find((c) => c.id === editId) ?? null) : null
  const deep = sub.length > 0
  const back = editing ? hrefFor('health', 'checkup', editing.id) : deep ? hrefFor('health', ...(tab === 'checkup' ? [] : [tab])) : hrefFor('dashboard')

  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow={deep ? 'Kesehatan' : undefined}
        title={tab === 'checkup' ? (editId ? (editing ? 'Ubah checkup' : 'Checkup baru') : detailId ? 'Hasil checkup' : 'Kesehatan') : tab === 'parq' ? 'PAR-Q+' : 'Riwayat cedera'}
        action={
          <a href={back} className="text-sm text-ink-2">
            ← {deep ? 'Kembali' : 'Beranda'}
          </a>
        }
      />
      {!deep && (
        <nav aria-label="Bagian kesehatan" className="flex rounded-full border border-line p-0.5 text-sm">
          {TABS.map((t) => (
            <a key={t.id} href={t.id === 'checkup' ? hrefFor('health') : hrefFor('health', t.id)} aria-current={tab === t.id ? 'page' : undefined} className={`flex-1 rounded-full py-1.5 text-center ${tab === t.id ? 'bg-surface-2 font-medium text-ink' : 'text-ink-3'}`} data-health-tab={t.id}>
              {t.label}
            </a>
          ))}
        </nav>
      )}
      {q.status === 'error' && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
          Gagal membaca database lokal: {q.error.message}
        </p>
      )}
      {d && tab === 'checkup' &&
        (editId ? (
          editId !== 'new' && !editing ? (
            <p className="text-sm text-ink-2">Checkup tidak ditemukan.</p>
          ) : (
            <CheckupEditor key={editId} editing={editing} prev={d.checkups.filter((c) => c.id !== editing?.id).at(-1) ?? null} today={today} />
          )
        ) : detailId ? (
          <CheckupDetail checkups={d.checkups} id={detailId} />
        ) : (
          <CheckupOverview checkups={d.checkups} today={today} />
        ))}
      {d && tab === 'parq' && <ParqPanel records={d.parq} today={today} mode={sub[0] === 'new' ? 'new' : 'view'} />}
      {d && tab === 'injury' && <InjuryPanel injuries={d.injuries} checkins={d.checkins} today={today} params={sub} />}
    </div>
  )
}
