import { Fingerprint, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { checkPin, LOCK_KEY, makeLock, validLock, weakPin, type AppLock } from '../../modules/lock'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'
import { biometricAvailable, registerBiometric } from './biometric'
import { lockNow } from './LockGate'
import { PinPad } from './PinPad'

type Mode = 'idle' | 'new1' | 'new2' | 'verifyChange' | 'verifyOff'

const saveLock = (l: AppLock | null) => (l ? setSetting(getDb(), LOCK_KEY, l) : getDb().settings.delete(LOCK_KEY))

/** Setelan › Keamanan: kunci aplikasi dengan PIN 6 digit + sidik jari opsional (11F). */
export function AppLockCard() {
  const q = useLiveQuery(async () => validLock(await getSetting<unknown>(getDb(), LOCK_KEY, null)), [])
  const lock = q.status === 'ready' ? q.data : null
  const [mode, setMode] = useState<Mode>('idle')
  const [first, setFirst] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [reset, setReset] = useState(0)
  const [busy, setBusy] = useState(false)
  const [bioOk, setBioOk] = useState<boolean | null>(null)

  useEffect(() => {
    void biometricAvailable().then(setBioOk)
  }, [])

  const go = (m: Mode, e: string | null = null) => {
    setMode(m)
    setError(e)
    setReset((r) => r + 1)
  }
  const cancel = () => {
    setFirst(null)
    go('idle')
  }

  const onPin = async (pin: string) => {
    if (mode === 'new1') {
      if (weakPin(pin)) return go('new1', 'PIN terlalu mudah ditebak (angka sama/berurutan). Pilih yang lain.')
      setFirst(pin)
      return go('new2')
    }
    if (mode === 'new2') {
      if (pin !== first) {
        setFirst(null)
        return go('new1', 'PIN tidak sama. Ulangi dari awal.')
      }
      setBusy(true)
      await saveLock(await makeLock(pin, lock?.credId ?? null))
      setBusy(false)
      setFirst(null)
      setMsg(lock ? 'PIN diganti.' : 'Kunci aktif. Aplikasi minta PIN setiap dibuka.')
      return go('idle')
    }
    if (!lock) return
    setBusy(true)
    const ok = await checkPin(lock, pin)
    setBusy(false)
    if (!ok) return go(mode, 'PIN salah.')
    if (mode === 'verifyChange') return go('new1')
    await saveLock(null)
    setMsg('Kunci dimatikan.')
    go('idle')
  }

  const enableBio = async () => {
    if (!lock) return
    setBusy(true)
    const id = await registerBiometric()
    setBusy(false)
    if (!id) return setMsg('Sidik jari batal didaftarkan.')
    await saveLock({ ...lock, credId: id })
    setMsg('Sidik jari aktif.')
  }

  const flow = mode !== 'idle'
  const title = { new1: lock ? 'PIN baru (6 angka)' : 'Buat PIN 6 angka', new2: 'Ulangi PIN', verifyChange: 'Masukkan PIN lama', verifyOff: 'Masukkan PIN untuk mematikan', idle: '' }[mode]

  return (
    <Card title="Kunci aplikasi" icon={<Lock size={14} aria-hidden />} action={lock ? <StatusBadge tone="ok">Aktif</StatusBadge> : <StatusBadge tone="none">Mati</StatusBadge>}>
      <div className="space-y-3" data-applock-card={lock ? 'on' : 'off'}>
        {flow ? (
          <>
            <PinPad title={title} error={error} busy={busy} resetKey={reset} onPin={(p) => void onPin(p)} />
            <button type="button" onClick={cancel} className="h-10 w-full rounded-lg border border-line-strong text-sm font-semibold text-ink" data-applock-cancel>
              Batal
            </button>
          </>
        ) : lock ? (
          <>
            <p className="text-[13px] text-ink-2">Aplikasi minta PIN{lock.credId ? ' atau sidik jari' : ''} setiap dibuka, dan lagi bila ditinggal lebih dari 1 menit.</p>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
              <span className="flex min-w-0 items-center gap-2 text-sm text-ink">
                <Fingerprint size={18} className="shrink-0 text-volt" aria-hidden />
                <span>
                  Sidik jari
                  <span className="block text-xs text-ink-2">{bioOk === false ? 'Tidak didukung di HP/browser ini' : lock.credId ? 'Aktif' : 'Belum aktif'}</span>
                </span>
              </span>
              {bioOk &&
                (lock.credId ? (
                  <button type="button" disabled={busy} onClick={() => void saveLock({ ...lock, credId: null }).then(() => setMsg('Sidik jari dimatikan. Buka dengan PIN.'))} className="h-9 shrink-0 rounded-lg border border-line-strong px-3 text-[13px] font-semibold text-ink" data-applock-bio-off>
                    Matikan
                  </button>
                ) : (
                  <button type="button" disabled={busy} onClick={() => void enableBio()} className="h-9 shrink-0 rounded-lg bg-volt px-3 text-[13px] font-semibold text-volt-ink disabled:opacity-50" data-applock-bio-on>
                    Aktifkan
                  </button>
                ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={lockNow} className="h-10 rounded-lg border border-line-strong text-[13px] font-semibold text-ink" data-applock-now>
                Kunci sekarang
              </button>
              <button type="button" onClick={() => go('verifyChange')} className="h-10 rounded-lg border border-line-strong text-[13px] font-semibold text-ink" data-applock-change>
                Ganti PIN
              </button>
              <button type="button" onClick={() => go('verifyOff')} className="h-10 rounded-lg border border-bad/50 text-[13px] font-semibold text-bad" data-applock-off>
                Matikan
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-[13px] text-ink-2">Kunci aplikasi dengan PIN 6 angka{bioOk ? ', lalu bisa dibuka pakai sidik jari' : ''}. PIN hanya tersimpan (sebagai hash) di HP ini.</p>
            <button type="button" onClick={() => go('new1')} className="h-10 w-full rounded-lg bg-volt text-sm font-semibold text-volt-ink" data-applock-enable>
              Aktifkan kunci PIN
            </button>
          </>
        )}
        {msg && !flow && (
          <p role="status" className="text-xs text-ink-2" data-applock-msg>
            {msg}
          </p>
        )}
        {!flow && <p className="text-[11px] text-ink-3">Kunci layar, bukan enkripsi: mencegah orang lain membuka aplikasi di HP ini. Lupa PIN = data di HP ini harus dihapus (simpan file cadangan).</p>}
      </div>
    </Card>
  )
}
