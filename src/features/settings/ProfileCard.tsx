import { UserRound } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { cleanName, greeting, PROFILE_NAME_KEY, PROFILE_NAME_MAX } from '../../modules/profile'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'

/** Nama sapaan Beranda — hanya di perangkat ini (+ file cadangan). */
export function ProfileCard() {
  const q = useLiveQuery(() => getSetting<string | null>(getDb(), PROFILE_NAME_KEY, null), [])
  if (q.status !== 'ready') return null
  return <ProfileForm current={q.data} />
}

function ProfileForm({ current }: { current: string | null }) {
  const [name, setName] = useState(current ?? '')
  const [saved, setSaved] = useState(false)
  const save = async () => {
    const v = cleanName(name)
    const db = getDb()
    if (v) await setSetting(db, PROFILE_NAME_KEY, v)
    else await db.settings.delete(PROFILE_NAME_KEY)
    setSaved(true)
  }
  return (
    <Card title="Profil" icon={<UserRound size={14} aria-hidden />}>
      <form
        data-profile-form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <label className="block text-sm text-ink" htmlFor="profile-name">
          Nama panggilan
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            id="profile-name"
            value={name}
            maxLength={PROFILE_NAME_MAX}
            onChange={(e) => {
              setName(e.target.value)
              setSaved(false)
            }}
            placeholder="mis. Budi"
            className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
            data-profile-name
          />
          <button type="submit" className="h-10 shrink-0 rounded-lg bg-volt px-4 text-sm font-semibold text-volt-ink" data-profile-save>
            Simpan
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-ink-3">
          Sapaan di Beranda: “{greeting(cleanName(name) || null)}”. Disimpan hanya di HP ini dan ikut file cadangan.
          {saved && <span className="text-ok" data-profile-saved> Tersimpan.</span>}
        </p>
      </form>
    </Card>
  )
}
