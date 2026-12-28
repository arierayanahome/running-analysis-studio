import { ChartNoAxesColumn, CircleCheck, HeartPulse, LayoutGrid, Lightbulb, Map as MapIcon, Menu, Settings, TriangleAlert, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { hrefFor } from '../../app/router'
import { cn } from '../../lib/cn'
import { groupInsights, type Insight } from '../../modules/insights'
import type { ReadinessSummary } from '../../modules/readiness'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { useToday } from '../../lib/today'
import { useWidgetLine } from '../widget/SendToWidget'
import { useActivities } from '../trainingmap/MapCards'
import { RUN_COLOR } from '../trainingmap/MapGrid'
import { TrainingMapSection } from '../trainingmap/TrainingMapSection'
import { insightLine, NEEDS_RUNS, petaLine, progressLine, readinessLine, type PetaLine } from './menuInfo'
import { readinessState, type ReadinessState } from './HomeTop'
import { ProgressSheet } from './ProgressSheet'

const STATE_LABEL: Record<ReadinessState, string> = {
  todo: 'belum diisi',
  baseline: 'baseline belum cukup',
  ok: 'dalam kisaran biasanya',
  warn: 'ada angka beda dari biasanya',
}
/** teks singkat di kanan baris kesiapan */
const STATE_SHORT: Record<ReadinessState, string> = { todo: 'belum', baseline: 'baseline', ok: 'biasa', warn: 'ada beda' }

const badgeCls = 'absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-bg px-1 text-[10px] font-bold leading-none'
const rowCls = 'flex min-h-12 w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left text-[15px] text-ink active:bg-surface-2'
const subCls = 'mt-0.5 block text-[11.5px] leading-tight text-ink-3'
const groupCls = 'px-2.5 pb-0.5 pt-2 text-[10.5px] font-medium uppercase tracking-wider text-ink-3'

function Label({ title, sub, name, clamp }: { title: string; sub: string | null; name: string; clamp?: boolean }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block">{title}</span>
      {sub && (
        <span className={clamp ? cn(subCls.replace('block', ''), 'line-clamp-2') : subCls} data-menu-sub={name}>
          {sub}
        </span>
      )}
    </span>
  )
}

function PetaLabel({ p, hasRuns }: { p: PetaLine | null; hasRuns: boolean }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block">Peta latihan</span>
      {!p && !hasRuns && (
        <span className={subCls} data-menu-sub="peta">
          {NEEDS_RUNS}
        </span>
      )}
      {p && (
        <>
          <span className={subCls} data-menu-sub="peta">
            {p.title}
          </span>
          <span className={cn(subCls, 'flex items-center gap-1.5')} data-menu-peta-week={p.weekCount}>
            Minggu ini {p.weekCount}×
            <span className="inline-flex items-center gap-[3px]" aria-hidden>
              {p.week.map((d, i) => (
                <i key={i} className={cn('block rounded-full', d ? 'size-[7px]' : 'size-1 bg-line-strong', d === null && 'opacity-50')} style={d ? { background: RUN_COLOR } : undefined} data-menu-peta-day={d === null ? 'future' : d ? 'run' : 'none'} />
              ))}
            </span>
            <span className="text-ink-3/70">Sen–Min</span>
          </span>
        </>
      )}
    </span>
  )
}

/**
 * Paket E: satu tombol menu di header (ganti 3 ikon + ↻ + pill). Badge gabungan: angka = insight, titik = check-in belum / ada angka beda.
 * Ketuk → panel daftar di bawah tombol (dirender di body supaya tidak terpotong header yang blur).
 * Tutup: ✕, ketuk latar, Escape, atau tombol Back HP. Selalu mulai tertutup (tidak diingat).
 * Isi panel tetap di DOM saat tertutup (`hidden`) — atribut data-* lama (insight, kesiapan, setelan, pill) tetap bisa dibaca.
 * Paket H: + "Progres lari" (kartu yang dulu di Beranda, kini lembar) dan baris versi aplikasi di paling bawah.
 * Paket F: "Muat ulang" dihapus (data lokal langsung tampil, tanggal ganti otomatis).
 * Paket Q: kelompok Hari ini → Progres → aplikasi; "Kirim ke widget" diganti "Peta latihan" (lembar); tiap baris punya info kecil dari data nyata.
 */
export function HeaderMenu({
  readiness,
  checkedIn,
  insights,
  hasRuns,
  viewSwitch,
  onReadiness,
  onInsights,
}: {
  readiness: ReadinessSummary
  checkedIn: boolean
  insights: Insight[]
  hasRuns: boolean
  /** pill Ringkas | Lengkap — hanya di Beranda utama */
  viewSwitch: ReactNode
  onReadiness: () => void
  onInsights: () => void
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 12, left: 0 })
  const btn = useRef<HTMLButtonElement>(null)
  const pushed = useRef(false)
  const st = readinessState(readiness)
  // 15A: badge = hanya yang perlu perhatian (bukan info, bukan pengingat setup)
  const n = groupInsights(insights).attention.length
  const [petaOpen, setPetaOpen] = useState(false)
  const [progressOpen, setProgressOpen] = useState(false)
  const today = useToday()
  const acts = useActivities()
  const { s: ws } = useWidgetLine()
  const peta = acts ? petaLine(acts, today) : null

  const close = useCallback(() => {
    setOpen(false)
    // entri riwayat milik menu dibuang supaya Back berikutnya tidak "kosong"
    if (pushed.current) {
      pushed.current = false
      history.back()
    }
  }, [])
  const openMenu = () => {
    history.pushState({ ...(history.state ?? {}), rt40Menu: true }, '')
    pushed.current = true
    setOpen(true)
  }
  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    setPos({ top: Math.round(r.top), left: Math.round(r.left) })
  }, [open])
  useEffect(() => {
    if (!open) return
    const onPop = () => {
      pushed.current = false
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, close])
  const pick = (fn: () => void) => () => {
    close()
    fn()
  }

  const RIcon = st === 'ok' ? CircleCheck : st === 'warn' ? TriangleAlert : HeartPulse
  const label = `Menu — kesiapan pagi: ${STATE_LABEL[st]}${checkedIn ? '' : ' (isi check-in)'} · ${n} perlu perhatian`

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={openMenu}
        aria-label={label}
        aria-expanded={open}
        aria-controls="header-menu"
        className="relative grid size-11 shrink-0 place-items-center rounded-full border border-line-strong bg-surface text-ink"
        data-header-menu={open ? 'open' : 'closed'}
        data-home-readiness={readiness.hasMorning ? 'done' : 'todo'}
      >
        <Menu size={21} aria-hidden />
        {n > 0 && (
          <span className={cn(badgeCls, 'bg-warn text-bg')} data-header-menu-badge={n}>
            {n}
          </span>
        )}
      </button>
      {createPortal(
        <div className="fixed inset-0 z-40" hidden={!open} data-header-menu-layer>
          <button type="button" aria-label="Tutup menu" tabIndex={-1} onClick={close} className="absolute inset-0 bg-black/60" />
          {/* ✕ tepat di atas tombol menu, terang di atas latar gelap */}
          <button
            type="button"
            onClick={close}
            aria-label="Tutup menu"
            style={{ top: pos.top, left: pos.left }}
            className="absolute grid size-11 place-items-center rounded-full bg-volt text-volt-ink"
            data-header-menu-close
          >
            <X size={21} aria-hidden />
          </button>
          <div
            id="header-menu"
            role={open ? 'dialog' : undefined}
            aria-label="Menu"
            style={{ top: pos.top + 52 }}
            className="absolute right-3 w-[288px] max-w-[calc(100vw-24px)] rounded-2xl border border-line-strong bg-surface-2 p-1.5 shadow-2xl shadow-black/60"
            data-header-menu-panel
          >
            <p className={groupCls} data-menu-group="today">
              Hari ini
            </p>
            <button
              type="button"
              onClick={pick(onReadiness)}
              aria-label={`Kesiapan pagi: ${STATE_LABEL[st]}${checkedIn ? '' : ' — isi check-in'}`}
              className={rowCls}
              data-readiness-icon={st}
              data-checkin-icon={checkedIn ? 'done' : 'todo'}
            >
              <RIcon size={19} className={cn('shrink-0', st === 'ok' ? 'text-ok' : st === 'warn' || st === 'todo' ? 'text-warn' : 'text-ink-2')} aria-hidden />
              <Label title={checkedIn ? 'Kesiapan pagi' : 'Check-in pagi'} sub={readinessLine(readiness)} name="readiness" />
              <span className={cn('text-xs', st === 'ok' ? 'text-ok' : st === 'warn' || st === 'todo' ? 'text-warn' : 'text-ink-3')}>{STATE_SHORT[st]}</span>
            </button>
            <button type="button" onClick={pick(onInsights)} aria-label={n ? `Perlu perhatian (${n})` : 'Insight'} className={rowCls} data-insight-icon={String(n)}>
              <Lightbulb size={19} className={cn('shrink-0', n ? 'text-warn' : 'text-ink-2')} aria-hidden />
              <Label title={n ? 'Perlu perhatian' : 'Insight'} sub={insightLine(insights, hasRuns)} name="insight" clamp />
              {n > 0 && (
                <span className="rounded-full bg-warn px-2 py-0.5 text-xs font-bold text-bg" data-insight-count>
                  {n}
                </span>
              )}
            </button>
            <p className={groupCls} data-menu-group="progress">
              Progres
            </p>
            <button type="button" onClick={pick(() => setPetaOpen(true))} className={rowCls} data-header-menu-peta>
              <MapIcon size={19} className="shrink-0" style={{ color: RUN_COLOR }} aria-hidden />
              <PetaLabel p={peta} hasRuns={hasRuns} />
            </button>
            <button type="button" onClick={pick(() => setProgressOpen(true))} className={rowCls} data-header-menu-progress>
              <ChartNoAxesColumn size={19} className="shrink-0 text-ink-2" aria-hidden />
              <Label title="Progres lari" sub={progressLine(ws) ?? (hasRuns ? null : NEEDS_RUNS)} name="progress" />
            </button>
            <div className="mx-[-6px] my-1 border-t border-line-strong" aria-hidden data-menu-group="app" />
            {viewSwitch && (
              <div className={cn(rowCls, 'active:bg-transparent')} data-header-menu-view>
                <LayoutGrid size={19} className="shrink-0 text-ink-2" aria-hidden />
                <span className="flex-1">Tampilan</span>
                {viewSwitch}
              </div>
            )}
            <a href={hrefFor('settings')} onClick={() => {
                // entri menu dipakai ulang oleh halaman Setelan (tanpa Back ganda)
                pushed.current = false
                history.replaceState(null, '')
              }} className={rowCls} data-settings-link>
              <Settings size={19} className="shrink-0 text-ink-2" aria-hidden />
              <span className="flex-1">Setelan</span>
            </a>
            <p className="px-2.5 pb-1 pt-1.5 text-xs text-ink-3" data-header-menu-version>
              {`v${__APP_VERSION__} · build ${__BUILD_ID__}`}
            </p>
          </div>
        </div>,
        document.body,
      )}
      <ProgressSheet open={progressOpen} onClose={() => setProgressOpen(false)} />
      <BottomSheet open={petaOpen} title="Peta latihan" onClose={() => setPetaOpen(false)}>
        <div data-peta-sheet>{petaOpen && <TrainingMapSection bare />}</div>
      </BottomSheet>
    </>
  )
}
