/**
 * Paket M: Library latihan sebagai kotak kategori + kartu 2 kolom dengan figur bergerak.
 * Filter alat (diingat) & level, cari nama/otot, favorit ⭐ (diingat, ikut backup), "terakhir dikerjakan",
 * tanda "Di template" hanya untuk template yang pernah dipakai. Animasi hanya jalan di kartu yang terlihat.
 */
import { BookOpenText, ChevronLeft, ChevronRight, Dumbbell, Search, ShieldCheck, Star } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { useToday } from '../../lib/today'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'
import type { StrengthSession } from '../../modules/storage/types'
import {
  EMPTY_LIBRARY,
  EQUIP_SHORT,
  EXERCISES,
  exerciseById,
  exerciseUse,
  filterExercises,
  GROUP_LABEL,
  GROUP_POSE,
  isFiltered,
  LIB_EQUIP_LABEL,
  LIB_EQUIPS,
  lastDoneText,
  poseFor,
  PREVENTION_TEMPLATES,
  searchTemplates,
  TEMPLATES,
  type SessionTemplate,
  STRENGTH_LIBRARY_KEY,
  toggleFavorite,
  validLibraryPrefs,
  type Exercise,
  type ExerciseGroup,
  type ExerciseUse,
  type LibraryPrefs,
  type LibEquip,
  type PoseKey,
} from '../../modules/strength'
import { PoseFigure } from './ExercisePose'

const GROUPS = Object.keys(GROUP_LABEL) as ExerciseGroup[]

/** true selama elemen terlihat di layar (hemat baterai: animasi berhenti di luar layar). */
function useInView<T extends Element>() {
  const ref = useRef<T>(null)
  const [vis, setVis] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setVis(!!e?.isIntersecting), { rootMargin: '40px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return [ref, vis] as const
}

function Fig({ poseKey, className }: { poseKey: PoseKey | undefined; className: string }) {
  const [ref, vis] = useInView<HTMLDivElement>()
  return (
    <div ref={ref} className={className} data-lib-anim={vis ? '1' : '0'}>
      {poseKey && <PoseFigure poseKey={poseKey} animate={vis} className="h-full w-full text-volt" />}
    </div>
  )
}

const Level = ({ n }: { n: number }) => (
  <span className="inline-flex gap-0.5" aria-label={`Level ${n} dari 3`}>
    {[1, 2, 3].map((i) => (
      <i key={i} className={cn('h-1.5 w-1.5 rounded-full', i <= n ? 'bg-volt' : 'bg-line-strong')} />
    ))}
  </span>
)

function ExerciseCard({ e, fav, use, today, onOpen, onFav }: { e: Exercise; fav: boolean; use: ExerciseUse | undefined; today: string; onOpen: () => void; onFav: () => void }) {
  const eq = [...(e.needs.length ? e.needs.map((n) => EQUIP_SHORT[n]) : ['Tanpa alat']), ...(e.loadable && !e.needs.some((n) => n === 'dumbbell' || n === 'barbell') ? ['+ beban'] : [])]
  return (
    <li className="relative rounded-xl bg-surface-2" data-lib-card={e.id}>
      <button type="button" onClick={onOpen} className="block w-full p-2.5 pr-3 text-left" aria-label={`${e.name} — lihat cara`}>
        <Fig poseKey={poseFor(e.id)} className="mx-auto h-14 w-full max-w-[110px]" />
        <span className="mt-1.5 block text-[13px] font-semibold leading-tight text-ink">{e.name}</span>
        <span className="mt-0.5 block truncate text-[11px] text-ink-3">{e.muscles}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1">
          <Level n={e.level} />
          {eq.map((t) => (
            <span key={t} className="rounded-md bg-bg px-1.5 py-0.5 text-[10px] text-ink-2">
              {t}
            </span>
          ))}
        </span>
        {(use?.inUsedTemplate || use?.last) && (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {use.inUsedTemplate && <span className="rounded-md bg-volt/12 px-1.5 py-0.5 text-[10px] text-volt" data-lib-badge="template">Di template</span>}
            {use.last && <span className="rounded-md bg-sky/12 px-1.5 py-0.5 text-[10px] text-sky" data-lib-badge="last">{lastDoneText(use.last, today)}</span>}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onFav}
        aria-pressed={fav}
        aria-label={fav ? `Hapus ${e.name} dari favorit` : `Jadikan ${e.name} favorit`}
        className="absolute right-0.5 top-0.5 grid h-9 w-9 place-items-center"
        data-lib-fav={fav ? '1' : '0'}
      >
        <Star size={16} className={fav ? 'fill-warn text-warn' : 'text-ink-3'} aria-hidden />
      </button>
    </li>
  )
}

/** Satu kelompok chip (tanpa garis tepi); baris geser & ujung pudar diatur pembungkus. */
function Chips<T extends string | number>({ items, value, label, onPick, attr, name }: { items: readonly T[]; value: T; label: (v: T) => string; onPick: (v: T) => void; attr: string; name: string }) {
  return (
    <div className="flex shrink-0 gap-1.5" role="group" aria-label={name} {...{ [attr]: String(value) }}>
      {items.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onPick(v)}
          aria-pressed={v === value}
          className={cn('shrink-0 rounded-full px-3 py-1.5 text-xs', v === value ? 'bg-volt font-semibold text-volt-ink' : 'bg-surface-2 text-ink-2')}
          data-chip={v}
        >
          {label(v)}
        </button>
      ))}
    </div>
  )
}

export function Library({ history, onOpen, onOpenTemplate }: { history: readonly StrengthSession[]; onOpen: (e: Exercise) => void; onOpenTemplate: (t: SessionTemplate) => void }) {
  const today = useToday()
  const q = useLiveQuery(() => getSetting<unknown>(getDb(), STRENGTH_LIBRARY_KEY, null), [])
  const prefs: LibraryPrefs = q.status === 'ready' && validLibraryPrefs(q.data) ? q.data : EMPTY_LIBRARY
  const save = (p: LibraryPrefs) => void setSetting(getDb(), STRENGTH_LIBRARY_KEY, p)
  const [cat, setCat] = useState<ExerciseGroup | null>(null)
  const [term, setTerm] = useState('')
  const [level, setLevel] = useState<0 | 1 | 2 | 3>(0)
  const filter = { term, equip: prefs.equip, level }
  const filtered = isFiltered(filter)
  const shown = useMemo(() => filterExercises(EXERCISES, { term, equip: prefs.equip, level }), [term, prefs.equip, level])
  const use = useMemo(() => exerciseUse(history), [history])
  const favs = prefs.favorites.map(exerciseById).filter((e): e is Exercise => !!e)
  const topRef = useRef<HTMLDivElement>(null)
  // 14O: kata kunci juga mencari program/template (mis. "lutut" → Lutut pelari)
  const tpls = useMemo(() => searchTemplates([...PREVENTION_TEMPLATES, ...TEMPLATES], term), [term])

  const [browse, setBrowse] = useState(false)
  const openCat = (g: ExerciseGroup | null) => {
    setCat(g)
    topRef.current?.scrollIntoView({ block: 'nearest' })
  }
  const card = (e: Exercise) => <ExerciseCard key={e.id} e={e} fav={prefs.favorites.includes(e.id)} use={use.get(e.id)} today={today} onOpen={() => onOpen(e)} onFav={() => save(toggleFavorite(prefs, e.id))} />
  const grid = (list: Exercise[]) => <ul className="grid grid-cols-2 gap-2">{list.map(card)}</ul>
  const section = (title: string, n: number) => <p className="mb-1.5 mt-3 text-xs font-medium uppercase tracking-wide text-ink-3">{title}{n ? ` · ${n}` : ''}</p>

  let body
  if (cat) {
    const list = shown.filter((e) => e.group === cat)
    body = (
      <div data-lib-view="category" data-lib-cat={cat}>
        {list.length ? <div className="mt-3">{grid(list)}</div> : <p className="mt-3 text-sm text-ink-3">Tidak ada latihan di kategori ini yang cocok dengan filter.</p>}
      </div>
    )
  } else if (filtered) {
    const groups = GROUPS.filter((g) => shown.some((e) => e.group === g))
    body = (
      <div data-lib-view="results">
        {tpls.length > 0 && (
          <div data-lib-templates={tpls.length}>
            {section('Program', tpls.length)}
            <ul className="space-y-1.5">
              {tpls.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => onOpenTemplate(t)} className="flex w-full items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-left" data-lib-template={t.id}>
                    {t.prevent ? <ShieldCheck size={14} className="shrink-0 text-volt" aria-hidden /> : <Dumbbell size={14} className="shrink-0 text-volt" aria-hidden />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-ink">{t.name}</span>
                      <span className="block text-[11px] text-ink-3">{t.prevent ? 'Pencegahan' : 'Template'} · ±{t.minutes} menit · {t.items.length} gerakan</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {section('Gerakan', shown.length)}
          </div>
        )}
        <p className="mt-2 text-xs text-ink-2" data-lib-count={shown.length}>
          {shown.length ? `${shown.length} latihan${prefs.equip === 'none' && !term.trim() && !level ? ' bisa tanpa alat — cocok di rumah / hotel' : ''}.` : 'Tidak ada latihan yang cocok.'}
        </p>
        {groups.map((g) => (
          <div key={g}>
            {section(GROUP_LABEL[g], shown.filter((e) => e.group === g).length)}
            {grid(shown.filter((e) => e.group === g))}
          </div>
        ))}
      </div>
    )
  } else {
    body = (
      <div data-lib-view="home">
        {favs.length > 0 && (
          <>
            {section('Favorit', 0)}
            <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" data-lib-favorites={favs.length}>
              {favs.map((e) => (
                <li key={e.id} className="w-[30%] min-w-[96px] shrink-0">
                  <button type="button" onClick={() => onOpen(e)} className="block w-full rounded-xl bg-surface-2 p-1.5 text-center" data-lib-fav-item={e.id}>
                    <Fig poseKey={poseFor(e.id)} className="mx-auto h-10 w-full" />
                    <span className="mt-0.5 block truncate text-[11px] text-ink-2">{e.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {!browse ? (
          // 14W: Library = referensi → kategori bergambar dibuka bila perlu; cari & filter tetap terlihat
          <button type="button" onClick={() => setBrowse(true)} className="flex w-full items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5 text-left text-sm text-ink" data-lib-browse>
            <span>
              Telusuri per kategori <span className="text-ink-3">· {GROUPS.length} kategori</span>
            </span>
            <ChevronRight size={15} className="text-ink-3" aria-hidden />
          </button>
        ) : (
          <>
        {section('Kategori', 0)}
        <ul className="grid grid-cols-2 gap-2">
          {GROUPS.map((g) => {
            const list = EXERCISES.filter((e) => e.group === g)
            return (
              <li key={g}>
                <button type="button" onClick={() => openCat(g)} className="block w-full rounded-xl bg-surface-2 p-2.5 text-left" data-lib-category={g}>
                  <Fig poseKey={GROUP_POSE[g]} className="mx-auto h-14 w-full max-w-[110px]" />
                  <span className="mt-1.5 block text-[13px] font-semibold leading-tight text-ink">{GROUP_LABEL[g]}</span>
                  <span className="mt-0.5 block text-[11px] text-ink-3">
                    {list.length} latihan · {list.filter((e) => !e.needs.length).length} tanpa alat
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
          </>
        )}
      </div>
    )
  }

  return (
    <Card title={`Library latihan (${EXERCISES.length})`} icon={<BookOpenText size={14} aria-hidden />}>
      <div ref={topRef} className="scroll-mt-20 space-y-2" data-library>
        {cat && (
          <button type="button" onClick={() => openCat(null)} className="inline-flex items-center gap-1 text-sm text-volt" data-lib-back>
            <ChevronLeft size={15} aria-hidden /> Kategori <span className="font-semibold text-ink">· {GROUP_LABEL[cat]} ({EXERCISES.filter((e) => e.group === cat).length})</span>
          </button>
        )}
        <label className="relative block">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
          <input
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Cari latihan, otot atau program"
            aria-label="Cari latihan"
            className="h-10 w-full rounded-xl bg-surface-2 pl-8 pr-3 text-sm text-ink placeholder:text-ink-3"
            data-library-search
          />
        </label>
        <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 [mask-image:linear-gradient(90deg,#000_85%,transparent)]" data-lib-chips>
          <Chips<LibEquip> name="Alat" items={LIB_EQUIPS} value={prefs.equip} label={(v) => (v === 'all' ? 'Semua alat' : LIB_EQUIP_LABEL[v])} onPick={(v) => save({ ...prefs, equip: v })} attr="data-lib-equip" />
          <span className="mx-0.5 h-5 w-px shrink-0 bg-line" aria-hidden />
          <Chips<0 | 1 | 2 | 3> name="Level" items={[0, 1, 2, 3]} value={level} label={(v) => (v ? `Level ${'●'.repeat(v)}` : 'Semua level')} onPick={setLevel} attr="data-lib-level" />
          <span className="w-6 shrink-0" aria-hidden />
        </div>
        {body}
      </div>
    </Card>
  )
}
