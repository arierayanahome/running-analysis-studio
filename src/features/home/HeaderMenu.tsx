import { ChartNoAxesColumn, CircleCheck, Grip, HeartPulse, LayoutGrid, Lightbulb, Settings, Smartphone, TriangleAlert, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { hrefFor } from '../../app/router'
import { cn } from '../../lib/cn'
import type { Insight } from '../../modules/insights'
import type { ReadinessSummary } from '../../modules/readiness'
import { useWidgetBehind } from '../widget/WidgetNudge'
import { WidgetSendSheet } from '../widget/WidgetSendSheet'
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
const rowCls = 'flex min-h-12 w-full items-center gap-3 rounded-xl px-2.5 text-left text-[15px] text-ink active:bg-surface-2'

/**
 * Paket E: satu tombol menu di header (ganti 3 ikon + ↻ + pill). Badge gabungan: angka = insight, titik = check-in belum / ada angka beda.
 * Ketuk → panel daftar di bawah tombol (dirender di body supaya tidak terpotong header yang blur).
 * Tutup: ✕, ketuk latar, Escape, atau tombol Back HP. Selalu mulai tertutup (tidak diingat).
 * Isi panel tetap di DOM saat tertutup (`hidden`) — atribut data-* lama (insight, kesiapan, setelan, pill) tetap bisa dibaca.
 * Paket H: + "Progres lari" (kartu yang dulu di Beranda, kini lembar) dan baris versi aplikasi di paling bawah.
 * Paket F: + "Kirim ke widget" (lembar 2 widget Android); "Muat ulang" dihapus (data lokal langsung tampil, tanggal ganti otomatis).
 */
export function HeaderMenu({
  readiness,
  checkedIn,
  insights,
  viewSwitch,
  onReadiness,
  onInsights,
}: {
  readiness: ReadinessSummary
  checkedIn: boolean
  insights: Insight[]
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
  const n = insights.length
  const warn = insights.some((i) => i.tone === 'warn')
  const behind = useWidgetBehind()
  const [widgetOpen, setWidgetOpen] = useState(false)
  const [progressOpen, setProgressOpen] = useState(false)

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

  const dot = !checkedIn || st === 'warn'
  const RIcon = st === 'ok' ? CircleCheck : st === 'warn' ? TriangleAlert : HeartPulse
  const label = `Menu — kesiapan pagi: ${STATE_LABEL[st]}${checkedIn ? '' : ' (isi check-in)'} · ${n} insight`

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
        <Grip size={21} aria-hidden />
        {n > 0 && <span className={cn(badgeCls, warn ? 'bg-warn text-bg' : 'bg-line-strong text-ink')}>{n}</span>}
        {dot && <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-bg bg-warn" data-header-menu-dot />}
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
            className="absolute right-3 w-[264px] max-w-[calc(100vw-24px)] divide-y divide-line rounded-2xl border border-line-strong bg-surface-2 p-1.5 shadow-2xl shadow-black/60"
            data-header-menu-panel
          >
            <button
              type="button"
              onClick={pick(onReadiness)}
              aria-label={`Kesiapan pagi: ${STATE_LABEL[st]}${checkedIn ? '' : ' — isi check-in'}`}
              className={rowCls}
              data-readiness-icon={st}
              data-checkin-icon={checkedIn ? 'done' : 'todo'}
            >
              <RIcon size={19} className={cn('shrink-0', st === 'ok' ? 'text-ok' : st === 'warn' || st === 'todo' ? 'text-warn' : 'text-ink-2')} aria-hidden />
              <span className="flex-1">{checkedIn ? 'Kesiapan pagi' : 'Check-in pagi'}</span>
              <span className={cn('text-xs', st === 'ok' ? 'text-ok' : st === 'warn' || st === 'todo' ? 'text-warn' : 'text-ink-3')}>{STATE_SHORT[st]}</span>
            </button>
            <button type="button" onClick={pick(() => setProgressOpen(true))} className={rowCls} data-header-menu-progress>
              <ChartNoAxesColumn size={19} className="shrink-0 text-ink-2" aria-hidden />
              <span className="flex-1">Progres lari</span>
            </button>
            <button type="button" onClick={pick(onInsights)} aria-label={`Insight (${n})`} className={rowCls} data-insight-icon={String(n)}>
              <Lightbulb size={19} className="shrink-0 text-ink-2" aria-hidden />
              <span className="flex-1">Insight</span>
              {n > 0 && (
                <span className={cn('rounded-full px-2 py-0.5 text-xs font-bold', warn ? 'bg-warn text-bg' : 'bg-line-strong text-ink')} data-insight-count>
                  {n}
                </span>
              )}
            </button>
            <button type="button" onClick={pick(() => setWidgetOpen(true))} aria-label={`Kirim ke widget${behind ? ` — ${behind} lari belum masuk` : ''}`} className={rowCls} data-header-menu-widget>
              <Smartphone size={19} className="shrink-0 text-ink-2" aria-hidden />
              <span className="flex-1">Kirim ke widget</span>
              {behind > 0 && (
                <span className="rounded-full bg-warn px-2 py-0.5 text-xs font-bold text-bg" data-header-menu-widget-behind>
                  {behind}
                </span>
              )}
            </button>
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
            <p className="px-2.5 pb-1 pt-2.5 text-xs text-ink-3" data-header-menu-version>
              Versi {__APP_VERSION__} · build {__BUILD_ID__}
            </p>
          </div>
        </div>,
        document.body,
      )}
      <ProgressSheet open={progressOpen} onClose={() => setProgressOpen(false)} />
      <WidgetSendSheet open={widgetOpen} onClose={() => setWidgetOpen(false)} behind={behind} />
    </>
  )
}
