import { Lock } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AUTO_LOCK_MS, checkPin, clearUnlocked, LOCK_FAILS_KEY, LOCK_KEY, lockoutMs, markUnlocked, stillUnlocked, validLock, type AppLock } from '../../modules/lock'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { greeting, initialsOf, PROFILE_NAME_KEY } from '../../modules/profile'
import { verifyBiometric } from './biometric'
import { PinPad } from './PinPad'
import { PhotoOr, useProfilePhoto } from '../settings/ProfilePhoto'

export const LOCK_NOW_EVENT = 'rt40-lock-now'
/** Kunci aplikasi sekarang (tombol di Setelan). */
export const lockNow = () => window.dispatchEvent(new Event(LOCK_NOW_EVENT))

interface Fails {
  n: number
  until: number
}
const readFails = (): Fails => {
  try {
    const v = JSON.parse(localStorage.getItem(LOCK_FAILS_KEY) ?? 'null') as Fails | null
    return v && typeof v.n === 'number' && typeof v.until === 'number' ? v : { n: 0, until: 0 }
  } catch {
    return { n: 0, until: 0 }
  }
}
const session = (): Storage | null => {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}
const writeFails = (f: Fails) => {
  try {
    localStorage.setItem(LOCK_FAILS_KEY, JSON.stringify(f))
  } catch {
    /* penyimpanan penuh/diblokir: jeda hanya berlaku di sesi ini */
  }
}

/**
 * Gerbang kunci aplikasi (11F). Saat dibuka: isi aplikasi belum dirender sama sekali sampai PIN/sidik jari benar.
 * Ditinggal ≥ 1 menit di latar belakang → dikunci lagi, tapi isi tetap terpasang di bawah layar kunci (form/import
 * yang sedang berjalan tidak hilang) dan dibuat `inert` supaya tidak bisa disentuh/difokus.
 */
export function LockGate({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0)
  const q = useLiveQuery(async () => validLock(await getSetting<unknown>(getDb(), LOCK_KEY, null)), [attempt])
  // 0.11.28 (audit 31 Des nomor 8): setelan kunci GAGAL dibaca ≠ tanpa kunci. Dulu error dianggap "tanpa kunci"
  // sehingga aplikasi terbuka tanpa PIN. Kini hanya sesi yang sudah terbuka (11H) yang tetap terbuka.
  // 11H: muat ulang dalam sesi yang sama (tarik-untuk-refresh, Perbarui) tidak minta PIN lagi
  const [unlocked, setUnlocked] = useState(() => stillUnlocked(session(), Date.now()))
  // gagal dibaca: hanya sesi yang sudah terbuka diperlakukan seperti tanpa kunci; selain itu layar error (di bawah)
  const lock = q.status === 'ready' ? q.data : q.status === 'error' && unlocked ? null : undefined
  const [mounted, setMounted] = useState(unlocked)
  const unlockedRef = useRef(unlocked)
  useEffect(() => {
    unlockedRef.current = unlocked
  }, [unlocked])
  // 11G: layar kunci memudar saat terbuka (isi sudah aktif di bawahnya)
  const [fading, setFading] = useState(false)
  const hiddenAt = useRef<number | null>(null)

  useEffect(() => {
    const lockAgain = () => {
      clearUnlocked(session())
      setUnlocked(false)
    }
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now()
        if (unlockedRef.current) markUnlocked(session(), hiddenAt.current)
      } else if (hiddenAt.current !== null) {
        if (Date.now() - hiddenAt.current >= AUTO_LOCK_MS) lockAgain()
        else if (unlockedRef.current) markUnlocked(session(), Date.now())
        hiddenAt.current = null
      }
    }
    // dimuat ulang saat terbuka → catat waktunya (muat ulang < 1 menit kemudian tetap terbuka)
    const onPageHide = () => {
      if (unlockedRef.current && document.visibilityState === 'visible') markUnlocked(session(), Date.now())
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener(LOCK_NOW_EVENT, lockAgain)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener(LOCK_NOW_EVENT, lockAgain)
    }
  }, [])

  const open = useCallback(() => {
    markUnlocked(session(), Date.now())
    setUnlocked(true)
    setMounted(true)
    setFading(true)
  }, [])
  // cadangan bila animationend tidak datang (tab di latar belakang, dsb.)
  useEffect(() => {
    if (!fading) return
    const t = setTimeout(() => setFading(false), 500)
    return () => clearTimeout(t)
  }, [fading])

  // Tanpa kunci = sesi ini sudah terbuka; kunci yang baru diaktifkan di Setelan tidak langsung mengunci layar
  if (lock === null && !unlocked) {
    setUnlocked(true)
    setMounted(true)
  }
  if (q.status === 'error' && !unlocked) return <LockReadError onRetry={() => setAttempt((n) => n + 1)} />
  if (lock === undefined) return <div className="min-h-dvh bg-bg" />
  const locked = !!lock && !unlocked
  const showContent = !lock || mounted
  return (
    <>
      {showContent && (
        <div inert={locked || undefined} aria-hidden={locked || undefined}>
          {children}
        </div>
      )}
      {(locked || fading) && lock && <LockScreen lock={lock} leaving={!locked} onOpen={open} onGone={() => setFading(false)} />}
    </>
  )
}

/** Setelan kunci tidak bisa dibaca: aplikasi tidak dibuka (bisa saja ada PIN). */
function LockReadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg px-6 text-center" role="alert" data-lock-error>
      <Lock size={28} className="text-ink-3" aria-hidden />
      <p className="text-base font-semibold text-ink">Pengaturan kunci tidak dapat dibaca</p>
      <p className="max-w-xs text-sm text-ink-2">Demi keamanan, aplikasi tidak dibuka sebelum pengaturan PIN terbaca. Data Anda tidak diubah. Coba lagi, atau tutup lalu buka kembali aplikasinya.</p>
      <button type="button" onClick={onRetry} className="mt-2 h-11 rounded-xl bg-volt px-6 text-sm font-semibold text-volt-ink" data-lock-retry>
        Coba lagi
      </button>
    </div>
  )
}

function LockScreen({ lock, leaving, onOpen, onGone }: { lock: AppLock; leaving: boolean; onOpen: () => void; onGone: () => void }) {
  const nameQ = useLiveQuery(() => getSetting<string | null>(getDb(), PROFILE_NAME_KEY, null), [])
  const name = nameQ.status === 'ready' ? nameQ.data : undefined
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [reset, setReset] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [fails, setFails] = useState(readFails)
  const [forgot, setForgot] = useState(false)
  const waitMs = Math.max(0, fails.until - now)
  const tried = useRef(false)

  useEffect(() => {
    if (fails.until <= Date.now()) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [fails.until])

  // Sidik jari berjalan terpisah dari PIN: papan PIN tetap bisa dipakai selama dialog sensor terbuka/menggantung
  const [bioBusy, setBioBusy] = useState(false)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const bio = useCallback(async () => {
    if (!lock.credId || abort.current) return
    const ac = new AbortController()
    abort.current = ac
    setBioBusy(true)
    const ok = await verifyBiometric(lock.credId, ac.signal)
    abort.current = null
    setBioBusy(false)
    if (ac.signal.aborted) return
    if (ok) {
      writeFails({ n: 0, until: 0 })
      onOpen()
    } else setError('Sidik jari tidak dikenali atau dibatalkan. Pakai PIN.')
  }, [lock.credId, onOpen])

  // sidik jari langsung diminta sekali saat layar kunci muncul
  useEffect(() => {
    if (tried.current || !lock.credId) return
    tried.current = true
    const t = setTimeout(() => void bio(), 300)
    return () => clearTimeout(t)
  }, [bio, lock.credId])

  const onPin = async (pin: string) => {
    setBusy(true)
    const ok = await checkPin(lock, pin)
    setBusy(false)
    if (ok) {
      abort.current?.abort()
      writeFails({ n: 0, until: 0 })
      onOpen()
      return
    }
    const n = fails.n + 1
    const f = { n, until: Date.now() + lockoutMs(n) }
    writeFails(f)
    setFails(f)
    setNow(Date.now())
    setError(lockoutMs(n) ? `PIN salah ${n}×. Coba lagi sebentar lagi.` : `PIN salah. Sisa ${5 - n} percobaan sebelum dijeda.`)
    setReset((r) => r + 1)
  }

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-bg px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))] ${leaving ? 'lock-out pointer-events-none' : 'lock-in'}`}
      onAnimationEnd={(e) => leaving && e.target === e.currentTarget && onGone()}
      role="dialog"
      aria-modal="true"
      aria-label="Aplikasi terkunci"
      data-lock-screen={leaving ? 'leaving' : ''}
    >
      <LockHello name={name} />
      {forgot ? (
        <ForgotPin onBack={() => setForgot(false)} />
      ) : (
        <>
          <PinPad
            title="Masukkan PIN"
            hint={lock.credId ? 'atau sentuh ikon sidik jari' : null}
            error={waitMs ? `Terlalu banyak salah. Coba lagi dalam ${Math.ceil(waitMs / 1000)} detik.` : error}
            busy={busy}
            disabled={waitMs > 0}
            resetKey={reset}
            onPin={(p) => void onPin(p)}
            onBiometric={lock.credId && !bioBusy ? () => void bio() : null}
          />
          <button type="button" onClick={() => setForgot(true)} className="mx-auto mt-6 text-[13px] text-ink-2 underline" data-lock-forgot>
            Lupa PIN?
          </button>
        </>
      )}
    </div>
  )
}

/** PIN tidak bisa dipulihkan (tidak ada server). Satu-satunya jalan: hapus semua data di HP ini. */
function ForgotPin({ onBack }: { onBack: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="mx-auto w-full max-w-xs space-y-3 text-sm text-ink-2" data-lock-forgot-panel>
      <p className="text-lg font-semibold text-ink">Lupa PIN</p>
      <p>PIN hanya tersimpan di HP ini (tanpa akun/server), jadi tidak bisa dipulihkan. Kalau sidik jari aktif, kembali dan pakai sidik jari.</p>
      <p>
        Jalan terakhir: <strong className="text-ink">hapus semua data di HP ini</strong> (lari, jurnal, program, video, setelan). Data bisa dikembalikan dari file cadangan JSON kalau
        pernah Export.
      </p>
      <label className="block text-xs">
        Ketik HAPUS untuk menghapus semua data
        <input value={text} onChange={(e) => setText(e.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-line-strong bg-surface-2 px-3 text-ink" data-lock-wipe-input />
      </label>
      <button
        type="button"
        disabled={text !== 'HAPUS' || busy}
        onClick={() => {
          setBusy(true)
          void import('../../modules/backup')
            .then((m) => m.clearAllData(getDb()))
            .then(
              () => {
                writeFails({ n: 0, until: 0 })
                location.reload()
              },
              () => setBusy(false),
            )
        }}
        className="h-10 w-full rounded-lg bg-bad font-semibold text-white disabled:opacity-40"
        data-lock-wipe
      >
        Hapus semua data
      </button>
      <button type="button" onClick={onBack} className="h-10 w-full rounded-lg border border-line-strong font-semibold text-ink">
        Kembali
      </button>
    </div>
  )
}

/** 11G: sapaan + inisial dari nama di Setelan (supaya jelas HP siapa); tanpa nama → "Hi, Pelari" + ikon gembok. */
function LockHello({ name }: { name: string | null | undefined }) {
  const ini = initialsOf(name)
  const photo = useProfilePhoto()
  return (
    <div className="mb-6 flex min-h-[5.5rem] flex-col items-center gap-2 text-center" data-lock-hello>
      {name !== undefined && (
        <>
          <span className="relative grid h-14 w-14 place-items-center rounded-full bg-volt text-lg font-bold text-volt-ink" aria-hidden>
            <PhotoOr photo={photo}>{ini ?? <Lock size={22} />}</PhotoOr>
            {(ini || photo) && (
              <span className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full border-2 border-bg bg-surface-2 text-ink">
                <Lock size={10} />
              </span>
            )}
          </span>
          <p className="text-lg font-semibold text-ink" data-lock-greeting>
            {greeting(name)}
          </p>
          <p className="-mt-1.5 text-[12px] text-ink-3">Run Studio</p>
        </>
      )}
    </div>
  )
}
