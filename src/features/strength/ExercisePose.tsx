/** 12C: ilustrasi figur garis — animasi bolak-balik antar posisi kunci (SVG, offline, warna tema). */
import { POSES, poseFor, type Pose, type Prop, type Pt } from '../../modules/strength'

type Seg = [keyof Pose, keyof Pose]
const NEAR: Seg[] = [['s', 'p'], ['p', 'k1'], ['k1', 'f1'], ['s', 'e1'], ['e1', 'w1']]
const FAR: Seg[] = [['p', 'k2'], ['k2', 'f2'], ['s', 'e2'], ['e2', 'w2']]
const DUR = '2.6s'

const pt = (p: Pose, k: keyof Pose): Pt => {
  const v = p[k]
  if (v) return v
  // ujung jari default: sedikit di depan pergelangan, di lantai
  const f = k === 't1' ? p.f1 : p.f2
  return [f[0] + 5, Math.min(74, f[1] + 1)]
}

/** Nilai animasi A;B;A (bolak-balik) untuk satu koordinat. */
const vals = (frames: Pose[], k: keyof Pose, i: 0 | 1) => [...frames, frames[0]!].map((f) => pt(f, k)[i]).join(';')

function Line({ frames, a, b, far, animate }: { frames: Pose[]; a: keyof Pose; b: keyof Pose; far?: boolean; animate: boolean }) {
  const [x1, y1] = pt(frames[0]!, a)
  const [x2, y2] = pt(frames[0]!, b)
  const many = animate && frames.length > 1
  return (
    <line x1={x1} y1={y1} x2={x2} y2={y2} strokeOpacity={far ? 0.4 : 1}>
      {many &&
        (
          [
            ['x1', a, 0],
            ['y1', a, 1],
            ['x2', b, 0],
            ['y2', b, 1],
          ] as const
        ).map(([attr, k, i]) => <animate key={attr} attributeName={attr} values={vals(frames, k, i)} dur={DUR} repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />)}
    </line>
  )
}

function Figure({ frames, animate, className, props = [] }: { frames: Pose[]; animate: boolean; className?: string; props?: readonly Prop[] }) {
  const f0 = frames[0]!
  const many = animate && frames.length > 1
  return (
    <svg viewBox="0 0 100 80" className={className} aria-hidden>
      <line x1="4" y1="75" x2="96" y2="75" className="stroke-line" strokeWidth="1.5" />
      {props.map(([x, y, w, h], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx="1" className="fill-line" />
      ))}
      <g className="stroke-current" strokeWidth="3.2" strokeLinecap="round" fill="none">
        {FAR.map(([a, b]) => (
          <Line key={`${a}${b}`} frames={frames} a={a} b={b} far animate={animate} />
        ))}
        <Line frames={frames} a="f2" b="t2" far animate={animate} />
        {NEAR.map(([a, b]) => (
          <Line key={`${a}${b}`} frames={frames} a={a} b={b} animate={animate} />
        ))}
        <Line frames={frames} a="f1" b="t1" animate={animate} />
        <Line frames={frames} a="s" b="h" animate={animate} />
      </g>
      <circle cx={f0.h[0]} cy={f0.h[1]} r="5" className="fill-current">
        {many && (
          <>
            <animate attributeName="cx" values={vals(frames, 'h', 0)} dur={DUR} repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />
            <animate attributeName="cy" values={vals(frames, 'h', 1)} dur={DUR} repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />
          </>
        )}
      </circle>
    </svg>
  )
}

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Ilustrasi gerakan: figur beranimasi + urutan posisi bernomor. Null bila belum ada ilustrasi untuk latihan ini. */
export function ExercisePose({ exerciseId, compact = false }: { exerciseId: string; compact?: boolean }) {
  const key = poseFor(exerciseId)
  if (!key) return null
  const { frames, caption, props } = POSES[key]
  const animate = !reduced()
  if (compact) return <Figure frames={frames} props={props} animate={animate} className="h-10 w-12 shrink-0 text-volt" />
  return (
    <div className="rounded-xl bg-surface-2 p-3" data-exercise-pose={key}>
      {frames.length > 1 && animate && <Figure frames={frames} props={props} animate className="mx-auto h-28 w-full max-w-[220px] text-volt" />}
      <ol className={`grid gap-2 ${frames.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} ${frames.length > 1 && animate ? 'mt-2' : ''}`} data-pose-frames={frames.length}>
        {frames.map((f, i) => (
          <li key={i} className="text-center">
            <Figure frames={[f]} props={props} animate={false} className={`mx-auto w-full text-ink ${frames.length > 1 ? 'h-16 max-w-[120px]' : 'h-24 max-w-[200px]'}`} />
            <p className="mt-0.5 text-[11px] text-ink-2">
              {frames.length > 1 ? `${i + 1}. ` : ''}
              {caption[i]}
            </p>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Paket M: figur untuk kartu library (pola gerakan tertentu); animasi hanya bila diminta & tidak "kurangi gerakan". */
export function PoseFigure({ poseKey, animate, className }: { poseKey: keyof typeof POSES; animate: boolean; className?: string }) {
  const { frames, props } = POSES[poseKey]
  return <Figure frames={frames} props={props} animate={animate && !reduced()} className={className} />
}
