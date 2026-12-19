import { UserRound } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { useToday } from '../../lib/today'
import { BODY_KEY, cleanName, greeting, PROFILE_NAME_KEY, PROFILE_NAME_MAX, validateBody, validBody, type BodyProfile } from '../../modules/profile'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'

/** Nama sapaan Beranda + tanggal lahir & jenis kelamin (10U) — hanya di perangkat ini (+ file cadangan). */
export function ProfileCard() {
  const q = useLiveQuery(async () => {
    const db = getDb()
    const [name, body] = await Promise.all([getSetting<string | null>(db, PROFILE_NAME_KEY, null), getSetting<unknown>(db, BODY_KEY, null)])
    return { name, body: validBody(body) ? body : null }
  }, [])
  if (q.status !== 'ready') return null
  return (
    <Card title="Profil" icon={<UserRound size={14} aria-hidden />}>
      <ProfileForm current={q.data.name} />
      <BodyForm current={q.data.body} />
    </Card>
  )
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
  )
}

/** Tanggal lahir & jenis kelamin: hanya untuk kategori VO2max dan kelas age-grade VDOT. */
function BodyForm({ current }: { current: BodyProfile | null }) {
  const today = useToday()
  const [birth, setBirth] = useState(current?.birthDate ?? '')
  const [sex, setSex] = useState<string>(current?.sex ?? '')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const save = async () => {
    const res = validateBody(birth, sex, today)
    if (res.error) return setMsg({ ok: false, text: res.error })
    const db = getDb()
    if (res.value) await setSetting(db, BODY_KEY, res.value)
    else await db.settings.delete(BODY_KEY)
    setMsg({ ok: true, text: res.value ? 'Tersimpan.' : 'Dihapus.' })
  }
  return (
    <form
      className="mt-4 border-t border-line pt-3"
      data-body-form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <label className="block text-sm text-ink" htmlFor="body-birth">
        Tanggal lahir
      </label>
      <input
        id="body-birth"
        type="date"
        value={birth}
        max={today}
        onChange={(e) => {
          setBirth(e.target.value)
          setMsg(null)
        }}
        className="mt-1.5 h-10 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
        data-body-birth
      />
      <fieldset className="mt-3">
        <legend className="text-sm text-ink">Jenis kelamin</legend>
        <div className="mt-1.5 flex gap-2">
          {(
            [
              ['L', 'Laki-laki'],
              ['P', 'Perempuan'],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className={`flex h-10 flex-1 cursor-pointer items-center justify-center rounded-lg border text-sm ${sex === v ? 'border-volt bg-volt/15 font-semibold text-ink' : 'border-line bg-surface-2 text-ink-2'}`}>
              <input
                type="radio"
                name="body-sex"
                value={v}
                checked={sex === v}
                onChange={() => {
                  setSex(v)
                  setMsg(null)
                }}
                className="sr-only"
                data-body-sex={v}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3 flex items-center gap-2">
        <button type="submit" className="h-10 rounded-lg bg-volt px-4 text-sm font-semibold text-volt-ink" data-body-save>
          Simpan
        </button>
        {(birth || sex) && (
          <button
            type="button"
            onClick={() => {
              setBirth('')
              setSex('')
              setMsg(null)
            }}
            className="h-10 rounded-lg border border-line px-3 text-sm text-ink-2"
          >
            Kosongkan
          </button>
        )}
        {msg && (
          <span className={`text-xs ${msg.ok ? 'text-ok' : 'text-warn'}`} data-body-msg>
            {msg.text}
          </span>
        )}
      </div>
      <p className="mt-1.5 text-[11px] text-ink-3">
        Hanya untuk kategori VO2max dan kelas age-grade VDOT. Disimpan hanya di HP ini dan ikut file cadangan — tidak dikirim ke Tanya AI maupun widget (widget hanya menerima nama kelasnya).
      </p>
    </form>
  )
}
