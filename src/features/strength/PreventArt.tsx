/**
 * 14O: ilustrasi flat untuk kartu program pencegahan — kaki tampak samping dengan area tujuan disorot.
 * Penanda area saja, bukan gambar anatomi medis. Warna mengikuti tema (volt; kuning bila cocok dengan catatan nyeri).
 */
import { ShieldCheck } from 'lucide-react'

// tungkai bawah + kaki, tampak samping (jari ke kanan)
const LEG = 'M44 2 C40 14 38 26 41 38 C42 43 42 47 40 50 C39 54 41 58 46 58 L94 58 C99 58 100 53 96 51 C86 47 72 46 64 42 C60 39 59 34 60 28 C61 18 62 10 62 2 Z'

const Glow = ({ x, y, c }: { x: number; y: number; c: string }) => (
  <>
    <circle cx={x} cy={y} r={13} fill="none" stroke={c} strokeWidth={1.5} opacity={0.45} />
    <circle cx={x} cy={y} r={8} fill={c} opacity={0.9} />
  </>
)

export function PreventArt({ id, warn = false, className }: { id: string; warn?: boolean; className?: string }) {
  const c = warn ? 'var(--color-warn)' : 'var(--color-volt)'
  const body = 'var(--color-line-strong)'
  let art
  switch (id) {
    case 'prevent-shin':
      art = (
        <>
          <path d={LEG} fill={body} />
          <path d="M60 6 C59 16 58 26 59 36" stroke={c} strokeWidth={5} strokeLinecap="round" fill="none" />
        </>
      )
      break
    case 'prevent-ankle':
      art = (
        <>
          <path d={LEG} fill={body} />
          <Glow x={51} y={45} c={c} />
        </>
      )
      break
    case 'prevent-knee':
      art = (
        <>
          <path d="M20 10 L62 30" stroke={body} strokeWidth={15} strokeLinecap="round" />
          <path d="M62 30 L56 52" stroke={body} strokeWidth={12} strokeLinecap="round" />
          <path d="M50 50 C52 47 60 47 62 50 L64 52 C72 53 82 53 88 55 C93 56 93 60 88 60 L52 60 C49 60 48 56 50 50 Z" fill={body} />
          <Glow x={62} y={30} c={c} />
        </>
      )
      break
    case 'prevent-achilles':
      art = (
        <>
          <path d={LEG} fill={body} />
          <path d="M42 22 C43 32 44 40 42 49" stroke={c} strokeWidth={5} strokeLinecap="round" fill="none" />
          <path d="M52 58 L90 58" stroke={c} strokeWidth={4} strokeLinecap="round" opacity={0.75} />
        </>
      )
      break
    default:
      return <ShieldCheck className={className} aria-hidden />
  }
  return (
    <svg viewBox="0 0 120 62" className={className} aria-hidden data-prevent-art={id}>
      {art}
    </svg>
  )
}
