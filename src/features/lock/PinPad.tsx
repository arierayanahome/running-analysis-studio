import { Delete, Fingerprint } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/cn'
import { PIN_LENGTH } from '../../modules/lock'

/**
 * Papan PIN 6 digit (11F): titik + tombol angka besar. PIN dikirim otomatis begitu 6 angka terisi.
 * `resetKey` berubah → isian dikosongkan (mis. setelah PIN salah). Keyboard fisik juga bisa dipakai.
 */
export function PinPad({ title, hint, error, busy = false, disabled = false, resetKey = 0, onPin, onBiometric }: {
  title: string
  hint?: string | null
  error?: string | null
  busy?: boolean
  disabled?: boolean
  resetKey?: number
  onPin: (pin: string) => void
  onBiometric?: (() => void) | null
}) {
  const [pin, setPin] = useState('')
  const [lastKey, setLastKey] = useState(resetKey)
  if (lastKey !== resetKey) {
    setLastKey(resetKey)
    setPin('')
  }
  const off = busy || disabled
  const root = useRef<HTMLDivElement>(null)
  const press = (d: string) => {
    if (off || pin.length >= PIN_LENGTH) return
    const next = pin + d
    setPin(next)
    if (next.length === PIN_LENGTH) onPin(next)
  }
  const back = () => !off && setPin((p) => p.slice(0, -1))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // papan di bawah layar kunci (inert) tidak ikut menerima ketikan
      if (root.current?.closest('[inert]') || (e.target instanceof HTMLInputElement)) return
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const key = 'grid h-16 place-items-center rounded-full text-2xl font-semibold text-ink active:bg-surface-2 disabled:opacity-40'
  return (
    <div ref={root} className="mx-auto flex w-full max-w-xs flex-col items-center" data-pinpad>
      <p className="text-lg font-semibold text-ink" data-pin-title>
        {title}
      </p>
      <p className={cn('mt-1 min-h-5 text-center text-[13px]', error ? 'text-bad' : 'text-ink-2')} role={error ? 'alert' : undefined} data-pin-error={error ? '' : undefined}>
        {error ?? hint ?? ''}
      </p>
      <div className={cn('my-6 flex gap-3', error && 'animate-[shake_0.3s]')} aria-label={`${pin.length} dari ${PIN_LENGTH} angka`} role="img" data-pin-dots={pin.length}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span key={i} className={cn('h-3.5 w-3.5 rounded-full border-2', i < pin.length ? 'border-volt bg-volt' : 'border-line-strong')} />
        ))}
      </div>
      <div className="grid w-full grid-cols-3 gap-x-6 gap-y-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" disabled={off} onClick={() => press(d)} className={key} data-pin-key={d}>
            {d}
          </button>
        ))}
        {onBiometric ? (
          <button type="button" disabled={busy} onClick={onBiometric} aria-label="Buka dengan sidik jari" className={cn(key, 'text-volt')} data-pin-bio>
            <Fingerprint size={30} aria-hidden />
          </button>
        ) : (
          <span />
        )}
        <button type="button" disabled={off} onClick={() => press('0')} className={key} data-pin-key="0">
          0
        </button>
        <button type="button" disabled={off || !pin} onClick={back} aria-label="Hapus satu angka" className={cn(key, 'text-ink-2')} data-pin-back>
          <Delete size={26} aria-hidden />
        </button>
      </div>
    </div>
  )
}
