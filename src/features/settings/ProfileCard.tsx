import { UserRound } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { useToday } from '../../lib/today'
import { PhotoField } from './PhotoField'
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
      <ProfileForm name0={q.data.name} body0={q.data.body} />
    </Card>
  )
}

/**
 * 11A: satu formulir, satu tombol Simpan (dulu nama & tubuh punya tombol sendiri — gampang lupa salah satunya).
 * Nama selalu tersimpan; tanggal lahir/jenis kelamin divalidasi dulu — bila keliru, tidak ada yang disimpan.
 */
function ProfileForm({ name0, body0 }: { name0: string | null; body0: BodyProfile | null }) {
  const today = useToday()
  const [name, setName] = useState(name0 ?? '')
  const [birth, setBirth] = useState(body0?.birthDate ?? '')
  const [sex, setSex] = useState<string>(body0?.sex ?? '')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setMsg(null)
  }
  const save = async () => {
    const res = validateBody(birth, sex, today)
    if (res.error) return setMsg({ ok: false, text: res.error })
    const db = getDb()
    const v = cleanName(name)
    if (v) await setSetting(db, PROFILE_NAME_KEY, v)
    else await db.settings.delete(PROFILE_NAME_KEY)
    if (res.value) await setSetting(db, BODY_KEY, res.value)
    else await db.settings.delete(BODY_KEY)
    setMsg({ ok: true, text: res.value || !body0 ? 'Tersimpan.' : 'Tersimpan — tanggal lahir & jenis kelamin dihapus.' })
  }
  return (
    <form
      data-profile-form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <PhotoField name={cleanName(name)} />
      <label className="block text-sm text-ink" htmlFor="profile-name">
        Nama panggilan
      </label>
      <input
        id="profile-name"
        value={name}
        maxLength={PROFILE_NAME_MAX}
        onChange={(e) => edit(setName)(e.target.value)}
        placeholder="mis. Budi"
        className="mt-1.5 h-10 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
        data-profile-name
      />
      <p className="mt-1.5 text-[11px] text-ink-3">Sapaan di Beranda: “{greeting(cleanName(name) || null)}”.</p>
      <BodyFields today={today} birth={birth} sex={sex} setBirth={edit(setBirth)} setSex={edit(setSex)} />
      <div className="mt-3 flex items-center gap-2">
        <button type="submit" className="h-10 rounded-lg bg-volt px-5 text-sm font-semibold text-volt-ink" data-profile-save>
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
            data-body-clear
          >
            Kosongkan tgl lahir & kelamin
          </button>
        )}
      </div>
      {msg && (
        <p className={`mt-1.5 text-xs ${msg.ok ? 'text-ok' : 'text-warn'}`} data-profile-msg={msg.ok ? 'ok' : 'error'} {...(msg.ok ? { 'data-profile-saved': '' } : {})}>
          {msg.text}
        </p>
      )}
      <p className="mt-1.5 text-[11px] text-ink-3">
        Disimpan hanya di HP ini dan ikut file cadangan. Tanggal lahir & jenis kelamin hanya untuk kategori VO2max (dewasa 20+) dan kelas age-grade VDOT (18+), serta perkiraan HR maks dari umur bila HR maks belum diisi. Keduanya tidak dikirim ke Tanya AI maupun widget; yang ikut hanya hasilnya (angka HR maks & zona ke Tanya AI, nama kelas ke widget).
      </p>
    </form>
  )
}

/** Tanggal lahir & jenis kelamin: untuk kategori VO2max, kelas age-grade VDOT, dan perkiraan HR maks. */
function BodyFields({ today, birth, sex, setBirth, setSex }: { today: string; birth: string; sex: string; setBirth: (v: string) => void; setSex: (v: string) => void }) {
  return (
    <div className="mt-4 border-t border-line pt-3" data-body-form>
      <label className="block text-sm text-ink" htmlFor="body-birth">
        Tanggal lahir
      </label>
      <input
        id="body-birth"
        type="date"
        value={birth}
        max={today}
        onChange={(e) => setBirth(e.target.value)}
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
              <input type="radio" name="body-sex" value={v} checked={sex === v} onChange={() => setSex(v)} className="sr-only" data-body-sex={v} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}
