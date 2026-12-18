import { useState } from 'react'
import { hrefFor, useRoute } from '../app/router'
import { PageHeader } from '../components/ui/PageHeader'
import { CheckupEditor } from '../features/health/CheckupEditor'
import { CheckupOverview } from '../features/health/CheckupOverview'
import { localDate } from '../modules/activities'
import { listCheckups } from '../modules/health'
import { getDb, useLiveQuery } from '../modules/storage'

/** Kesehatan (10A): medical checkup tahunan. PAR-Q+ & riwayat cedera menyusul (10B). */
export default function HealthPage() {
  const { params } = useRoute()
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(() => listCheckups(getDb()), [])
  const checkups = q.status === 'ready' ? q.data : null
  const editId = params[0] === 'checkup' ? (params[1] ?? null) : null
  const editing = editId && editId !== 'new' ? (checkups?.find((c) => c.id === editId) ?? null) : null

  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow="Kesehatan"
        title={editId ? 'Medical checkup' : 'Kesehatan'}
        action={
          <a href={hrefFor(editId ? 'health' : 'dashboard')} className="text-sm text-ink-2">
            ← {editId ? 'Kembali' : 'Beranda'}
          </a>
        }
      />
      {q.status === 'error' && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
          Gagal membaca database lokal: {q.error.message}
        </p>
      )}
      {checkups &&
        (editId ? (
          editId !== 'new' && !editing ? (
            <p className="text-sm text-ink-2">Checkup tidak ditemukan.</p>
          ) : (
            <CheckupEditor key={editId} editing={editing} prev={checkups.filter((c) => c.id !== editing?.id).at(-1) ?? null} today={today} />
          )
        ) : (
          <CheckupOverview checkups={checkups} today={today} />
        ))}
    </div>
  )
}
