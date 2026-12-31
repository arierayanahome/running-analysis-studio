import { CalendarRange, ChevronLeft, ChevronRight, Download, Share2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { useToday } from '../../lib/today'
import { confidenceText } from '../../modules/rapor'
import { dayLabel, drawStory, fmtNum, fmtTime, heroKm, monthLabel, REKAP_SEEN_KEY, rekapChipYear, STORY_H, STORY_THEMES, STORY_W, storyFileName, type Rekap, type StoryTheme } from '../../modules/rekap'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'
import { loadRekap } from './load'

const BODY = "Roboto, 'Google Sans', system-ui, sans-serif"
const DISPLAY = "'Barlow Condensed', Roboto, system-ui, sans-serif"

/** tandai rekap tahun ini sudah dibuka (chip Beranda hilang) */
async function markSeen(year: string) {
  const db = getDb()
  const cur = await getSetting<unknown>(db, REKAP_SEEN_KEY, [])
  const list = Array.isArray(cur) ? cur.filter((x): x is string => typeof x === 'string') : []
  if (!list.includes(year)) await setSetting(db, REKAP_SEEN_KEY, [...list, year].slice(-10))
}

const hm = (sec: number) => `${Math.floor(sec / 3600)} j ${Math.round((sec % 3600) / 60)} m`
const signed = (sec: number) => `${sec > 0 ? '+' : sec < 0 ? '−' : '±'}${fmtTime(Math.abs(sec))}`

/** Paket B: rekap satu tahun — fakta dari data di HP, bisa dibagikan sebagai Story PNG. */
export function RekapCard() {
  const today = useToday()
  const [year, setYear] = useState(() => (today.slice(5) <= '01-31' ? String(Number(today.slice(0, 4)) - 1) : today.slice(0, 4)))
  const [sheet, setSheet] = useState(false)
  const q = useLiveQuery(() => loadRekap(year, today), [year, today])
  const data = q.status === 'ready' ? q.data : null
  // data tahun sebelumnya tidak ditampilkan di bawah label tahun yang baru dipilih
  const r = data && data.rekap.year === year ? data.rekap : null
  // hanya selama ajakan Beranda berlaku; membuka rekap di tengah tahun tidak menghilangkan ajakan akhir tahun
  useEffect(() => {
    if (rekapChipYear(today, []) === year) void markSeen(year)
  }, [year, today])
  const years = data?.years ?? []
  // tahun yang dibuka bisa tidak ada di daftar (Januari: tahun lalu tanpa lari)
  const older = years.find((y) => y < year)
  const newer = years.filter((y) => y > year).at(-1)

  return (
    <Card title="Rekap tahunan" icon={<CalendarRange size={14} aria-hidden />}>
      <div data-rekap={year}>
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Tahun sebelumnya" disabled={!older} onClick={() => older && setYear(older)} className="grid size-8 place-items-center rounded-lg text-ink-2 disabled:opacity-30" data-rekap-prev>
            <ChevronLeft size={16} aria-hidden />
          </button>
          <p className="text-sm font-medium text-ink" data-rekap-label>
            Rekap {year}
            {r?.partial && <span className="text-ink-3"> · s.d. {dayLabel(r.until)}</span>}
          </p>
          <button type="button" aria-label="Tahun berikutnya" disabled={!newer} onClick={() => newer && setYear(newer)} className="grid size-8 place-items-center rounded-lg text-ink-2 disabled:opacity-30" data-rekap-next>
            <ChevronRight size={16} aria-hidden />
          </button>
        </div>
        {!r ? (
          <p className="py-6 text-center text-sm text-ink-3" data-rekap-loading>
            Menghitung rekap {year}…
          </p>
        ) : r.total.runs === 0 ? (
          <p className="py-6 text-center text-sm text-ink-3" data-rekap-empty>
            Belum ada lari tercatat di {year}.
          </p>
        ) : (
          <>
            <Body r={r} />
            <button type="button" onClick={() => setSheet(true)} className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-semibold text-volt-ink" data-rekap-share>
              <Share2 size={15} aria-hidden /> Bagikan sebagai Story
            </button>
          </>
        )}
        <p className="mt-2 text-xs text-ink-3">Tanpa skor total. Angka yang belum diketahui ditulis "—". Rekor disebut sumbernya.</p>
      </div>
      {r && r.total.runs > 0 && (
        <BottomSheet open={sheet} title="Bagikan rekap" onClose={() => setSheet(false)}>
          {sheet && <ShareBody r={r} />}
        </BottomSheet>
      )}
    </Card>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section data-rekap-section={id}>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3">{title}</h3>
      <dl className="mt-1 divide-y divide-line rounded-xl border border-line">{children}</dl>
    </section>
  )
}
function Row({ id, label, note, value }: { id: string; label: string; note?: string | null; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 px-3 py-2" data-rekap-row={id}>
      <dt className="min-w-0 text-sm text-ink-2">
        {label}
        {note && <span className="block text-xs text-ink-3">{note}</span>}
      </dt>
      <dd className="shrink-0 text-right text-sm font-semibold tabular-nums text-ink" data-rekap-value>
        {value}
      </dd>
    </div>
  )
}

function Body({ r }: { r: Rekap }) {
  const max = Math.max(...r.months.map((m) => m.km), 0)
  const c = r.consistency
  const fit = r.fitness
  return (
    <div className="mt-2 space-y-3">
      <div>
        <p className="font-display text-6xl font-extrabold leading-none text-ink" data-rekap-km>
          {heroKm(r.total.km)} <span className="text-2xl font-bold text-ink-3">km</span>
        </p>
        <div className="mt-3 grid grid-cols-4 gap-2" data-rekap-tiles>
          {[
            ['runs', String(r.total.runs), 'lari'],
            ['days', String(r.total.days), 'hari aktif'],
            ['time', r.total.movingSec ? `${Math.round(r.total.movingSec / 3600)}j` : '—', 'bergerak'],
            ['elev', r.total.elevationM !== null ? fmtNum(r.total.elevationM, 0) : '—', 'm naik'],
          ].map(([id, v, l]) => (
            <div key={id} className="rounded-xl bg-surface-2 px-2 py-2" data-rekap-tile={id}>
              <p className="font-display text-2xl font-bold leading-none text-ink">{v}</p>
              <p className="mt-1 text-[11px] text-ink-3">{l}</p>
            </div>
          ))}
        </div>
      </div>
      <div data-rekap-months>
        <div className="flex h-24 items-end gap-1">
          {r.months.map((m) => (
            <div key={m.ym} className="flex h-full flex-1 flex-col justify-end" title={`${monthLabel(m.ym)}: ${fmtNum(m.km)} km`}>
              <i className={`block rounded-t ${m.ym === r.bestMonth?.ym ? 'bg-volt' : 'bg-line-strong'}`} style={{ height: max > 0 && m.km > 0 ? `${Math.max(4, (m.km / max) * 100)}%` : '2px' }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1 text-center text-[10px] text-ink-3">
          {r.months.map((m) => (
            <span key={m.ym} className="flex-1">
              {monthLabel(m.ym).slice(0, 1)}
            </span>
          ))}
        </div>
        {r.bestMonth && (
          <p className="mt-1 text-xs text-ink-2" data-rekap-best-month>
            Bulan terbaik: {monthLabel(r.bestMonth.ym)} · {fmtNum(r.bestMonth.km)} km
          </p>
        )}
      </div>
      <Section id="total" title="Lari">
        <Row id="longest" label="Lari terjauh" note={r.total.longest ? dayLabel(r.total.longest.date) : null} value={r.total.longest ? `${fmtNum(r.total.longest.km)} km` : '—'} />
        <Row id="moving" label="Waktu bergerak" value={r.total.movingSec ? hm(r.total.movingSec) : '—'} />
        {r.vsLast && <Row id="vslast" label={`Dibanding ${Number(r.year) - 1}`} note={`s.d. ${dayLabel(r.until)} tahun lalu: ${fmtNum(r.vsLast.km)} km · ${r.vsLast.runs} lari`} value={`${r.total.km - r.vsLast.km >= 0 ? '+' : '−'}${fmtNum(Math.abs(r.total.km - r.vsLast.km))} km`} />}
      </Section>
      <Section id="consistency" title="Konsistensi">
        <Row id="weeks" label="Minggu ada lari" value={`${c.weeksActive}/${c.weeks}`} />
        <Row id="weeks3" label="Minggu dengan ≥ 3 lari" value={String(c.weeks3)} />
        <Row id="weekStreak" label="Minggu aktif beruntun terpanjang" note="minggu dengan ≥ 1 lari" value={String(c.weekStreak)} />
        <Row id="dayStreak" label="Hari beruntun terpanjang" value={String(c.dayStreak)} />
      </Section>
      <Section id="bests" title="Rekor tahun ini">
        {r.bests.length ? (
          r.bests.map((b) => <Row key={b.key} id={`best-${b.key}`} label={b.label} note={`${b.source === 'race' ? 'lomba' : 'segmen GPS'} · ${dayLabel(b.date)}`} value={fmtTime(b.timeSec)} />)
        ) : (
          <Row id="best-none" label="Belum ada rekaman GPS atau hasil lomba" value="—" />
        )}
      </Section>
      {r.races.length > 0 && (
        <Section id="races" title="Lomba">
          {r.races.map((x) => (
            <Row key={`${x.date}-${x.name}`} id={`race-${x.date}`} label={x.name} note={`${dayLabel(x.date)} · ${fmtNum(x.distanceKm)} km${x.vsTargetSec !== null ? ` · ${signed(x.vsTargetSec)} dari target` : ''}`} value={x.timeSec !== null ? fmtTime(x.timeSec) : 'Belum ada lari yang cocok'} />
          ))}
        </Section>
      )}
      <Section id="fitness" title="Kebugaran">
        {fit.vdot.end !== null || fit.p5.end !== null ? (
          <>
            {fit.vdot.end !== null && <Row id="vdot" label="VDOT" note={fit.vdot.confidence ? confidenceText(fit.vdot.confidence) : null} value={fit.vdot.start !== null ? `${fmtNum(fit.vdot.start)} → ${fmtNum(fit.vdot.end)}` : fmtNum(fit.vdot.end)} />}
            {fit.p5.end !== null && <Row id="p5" label="Prediksi 5K" note={fit.p5.confidence ? confidenceText(fit.p5.confidence) : null} value={fit.p5.start !== null ? `${fmtTime(fit.p5.start)} → ${fmtTime(fit.p5.end)}` : fmtTime(fit.p5.end)} />}
          </>
        ) : (
          <Row id="fitness-none" label="Data belum cukup untuk perkiraan berkeyakinan sedang" value="—" />
        )}
      </Section>
      {(r.shoes.length > 0 || r.other.strength > 0 || r.other.cross > 0) && (
        <Section id="other" title="Lainnya">
          {r.shoes.slice(0, 4).map((s) => (
            <Row key={s.name} id={`shoe-${s.name}`} label={s.name} note="sepatu" value={`${fmtNum(s.km)} km`} />
          ))}
          {r.other.strength > 0 && <Row id="strength" label="Sesi strength" value={String(r.other.strength)} />}
          {r.other.cross > 0 && <Row id="cross" label="Badminton" value={`${r.other.cross} sesi${r.other.crossMin ? ` · ${hm(r.other.crossMin * 60)}` : ''}`} />}
        </Section>
      )}
      {r.health.days > 0 && (
        <Section id="health" title="Kesehatan">
          <Row id="sleep" label="Tidur rata-rata" note={`${r.health.days} hari check-in`} value={r.health.sleepHours !== null ? `${fmtNum(r.health.sleepHours)} j` : '—'} />
          <Row id="rhr" label="RHR rata-rata" value={r.health.rhr !== null ? `${r.health.rhr} bpm` : '—'} />
        </Section>
      )}
    </div>
  )
}

function ShareBody({ r }: { r: Rekap }) {
  const [theme, setTheme] = useState<StoryTheme>('dark')
  const [health, setHealth] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const name = storyFileName(r, theme)

  useEffect(() => {
    let live = true
    const draw = async () => {
      // font angka dibundel lokal — tunggu siap supaya gambar tidak memakai font cadangan
      await Promise.all([document.fonts.load(`800 100px ${DISPLAY}`), document.fonts.load(`700 100px ${DISPLAY}`)]).catch(() => undefined)
      const c = canvas.current
      const ctx = c?.getContext('2d')
      if (!live || !c || !ctx) return
      c.width = STORY_W
      c.height = STORY_H
      drawStory(ctx, r, theme, { display: DISPLAY, body: BODY }, { health })
      c.dataset.ready = '1'
    }
    void draw()
    return () => {
      live = false
    }
  }, [r, theme, health])

  const blob = () => new Promise<Blob | null>((res) => (canvas.current ? canvas.current.toBlob(res, 'image/png') : res(null)))
  const save = async () => {
    const b = await blob()
    if (!b) return
    const url = URL.createObjectURL(b)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    setMsg(`Tersimpan: ${name}`)
  }
  const share = async () => {
    const b = await blob()
    if (!b) return
    const file = new File([b], name, { type: 'image/png' })
    if (!navigator.canShare?.({ files: [file] })) {
      setMsg('Menu Bagikan tidak mendukung gambar di perangkat ini — pakai Simpan PNG.')
      return
    }
    try {
      await navigator.share({ files: [file] })
      setMsg('Terkirim ke menu Bagikan.')
    } catch (e) {
      setMsg((e as Error).name === 'AbortError' ? 'Dibatalkan.' : 'Gagal membuka menu Bagikan.')
    }
  }

  return (
    <div className="space-y-3" data-rekap-sheet>
      <div role="radiogroup" aria-label="Tema Story" className="grid grid-cols-2 gap-1.5">
        {STORY_THEMES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} onClick={() => setTheme(t.id)} className={`h-9 rounded-lg border text-sm ${theme === t.id ? 'border-volt bg-volt/15 font-medium text-ink' : 'border-line text-ink-2'}`} data-rekap-theme={t.id}>
            {t.name}
          </button>
        ))}
      </div>
      <canvas ref={canvas} className="mx-auto block max-h-[52vh] w-auto max-w-full rounded-lg" data-rekap-canvas={theme} aria-label="Pratinjau Story rekap" />
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={health} onChange={(e) => setHealth(e.currentTarget.checked)} data-rekap-health />
        Sertakan kesehatan (tidur, RHR)
      </label>
      <p className="text-xs text-ink-3">Gambar dibuat di HP. Tanpa nama, rute, GPS, atau catatan.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void share()} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-semibold text-volt-ink" data-rekap-send>
          <Share2 size={15} aria-hidden /> Bagikan
        </button>
        <button type="button" onClick={() => void save()} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-medium text-ink" data-rekap-save>
          <Download size={15} aria-hidden /> Simpan PNG
        </button>
      </div>
      {msg && (
        <p className="text-xs text-ink-2" role="status" data-rekap-msg>
          {msg}
        </p>
      )}
    </div>
  )
}
