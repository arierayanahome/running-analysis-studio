import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { formatDate } from '../../lib/format'
import { formatPace, parsePace } from '../../modules/journal'
import { addLate, deltaOf, PHYSIO_KEY, removeEntry, seedLog, seriesOf, snapOf, sortLog, type PhysioSettings, type WatchEntry, type WatchKey } from '../../modules/physio'
import { getDb, setSetting } from '../../modules/storage'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const dd = (iso: string) => `${Number(iso.slice(8, 10))} ${SHORT[Number(iso.slice(5, 7)) - 1]}`
const mk = () => crypto.randomUUID()
const dms = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
const fmt: Record<WatchKey, (v: number) => string> = { vo2: (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 }), ltHr: (v) => String(v), ltPace: (v) => formatPace(v) }

const save = (s: PhysioSettings, watchLog: WatchEntry[]) => setSetting(getDb(), PHYSIO_KEY, { ...s, ageMax: undefined, watchLog })

/** Perubahan yang ditulis sebagai kata: LT pace turun = lebih cepat = membaik. */
function deltaText(k: WatchKey, now: number, prev: number | null, since: string | null): { text: string; good: boolean } | null {
  if (prev === null || since === null) return null
  const d = now - prev
  if (k === 'ltPace') return { text: `${d < 0 ? '▲' : '▼'} ${Math.abs(d)} dtk ${d < 0 ? 'lebih cepat' : 'lebih lambat'}`, good: d < 0 }
  if (k === 'ltHr') return { text: `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} bpm`, good: d > 0 }
  return { text: `${d > 0 ? '▲' : '▼'} ${fmt[k](Math.abs(d))} sejak ${dd(since)}`, good: d > 0 }
}

type Line = { pts: { t: number; v: number }[]; color: string; dashed?: boolean; step?: boolean }

/** Grafik garis sederhana berbasis waktu (sumbu x = tanggal). `invert`: nilai kecil di atas (pace). */
function TimeChart({ lines, from, to, h = 120, label, invert = false, f }: { lines: Line[]; from: number; to: number; h?: number; label: string; invert?: boolean; f: (v: number) => string }) {
  const all = lines.flatMap((l) => l.pts.map((p) => p.v))
  if (!all.length) return null
  let lo = Math.min(...all)
  let hi = Math.max(...all)
  const padV = Math.max((hi - lo) * 0.15, invert ? 5 : 1)
  lo -= padV
  hi += padV
  const W = 300
  const L = 34
  const X = (t: number) => L + ((t - from) / Math.max(1, to - from)) * (W - L - 8)
  const Y = (v: number) => 6 + ((invert ? v - lo : hi - v) / (hi - lo)) * (h - 24)
  // garis bantu di angka bulat supaya label pas dengan garisnya
  const ticks = [...new Set([lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15].map((v) => Math.round(v)))]
  const months: number[] = []
  const d0 = new Date(from)
  for (let m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1)).getTime(); m <= to; m = new Date(Date.UTC(new Date(m).getUTCFullYear(), new Date(m).getUTCMonth() + 1, 1)).getTime()) months.push(m)
  const every = Math.ceil(months.length / 6)
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="block w-full" role="img" aria-label={label}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - 4} y1={Y(v)} y2={Y(v)} className="stroke-line" />
          <text x={2} y={Y(v) + 3} fontSize={9} className="fill-ink-3">
            {f(v)}
          </text>
        </g>
      ))}
      {months.map((m, i) =>
        i % every === 0 ? (
          <text key={m} x={X(m) - 8} y={h - 4} fontSize={9} className="fill-ink-3">
            {SHORT[new Date(m).getUTCMonth()]}
          </text>
        ) : null,
      )}
      {lines.map((l, li) => {
        const p: string[] = []
        l.pts.forEach((q, i) => {
          if (l.step && i > 0) p.push(`${X(q.t)},${Y(l.pts[i - 1]!.v)}`)
          p.push(`${X(q.t)},${Y(q.v)}`)
        })
        if (l.step && l.pts.length) p.push(`${X(to)},${Y(l.pts.at(-1)!.v)}`)
        return (
          <g key={li}>
            <polyline fill="none" stroke={l.color} strokeWidth={2} strokeDasharray={l.dashed ? '4 3' : undefined} points={p.join(' ')} />
            {l.pts.map((q) => (
              <circle key={q.t} cx={X(q.t)} cy={Y(q.v)} r={3} fill={l.color} />
            ))}
          </g>
        )
      })}
    </svg>
  )
}

/** 15M: kartu "Angka dari jam" — angka terbaru + perubahan, grafik progres, riwayat. */
export function WatchCard({ settings, today, vdot, onEdit }: { settings: PhysioSettings; today: string; vdot: { ym: string; value: number | null }[]; onEdit: () => void }) {
  const [tab, setTab] = useState<'vo2' | 'lt'>('vo2')
  const [open, setOpen] = useState(false)
  // angka yang tersimpan sebelum riwayat ada → catatan pertama (sekali)
  useEffect(() => {
    if (settings.watchLog === undefined && (settings.zeppVo2 !== null || settings.zeppLt)) void save(settings, seedLog(settings, today, mk))
  }, [settings, today])
  const log = sortLog(settings.watchLog ?? [])
  const has = log.length > 0 || settings.zeppVo2 !== null || !!settings.zeppLt
  const cur = snapOf(settings)
  const tiles: { k: WatchKey; label: string; v: number | null }[] = [
    { k: 'vo2', label: 'VO2max', v: cur.vo2 },
    { k: 'ltHr', label: 'LT HR', v: cur.ltHr },
    { k: 'ltPace', label: 'LT pace', v: cur.ltPace },
  ]
  const first = log[0]
  const to = dms(today)
  const from = Math.min(first ? dms(first.date) : to, to - 150 * 86_400_000)
  const pts = (k: WatchKey) => seriesOf(log, k).map((p) => ({ t: dms(p.date), v: p.v }))
  const vdotPts = vdot.flatMap((p) => {
    if (p.value === null) return []
    const end = Date.UTC(Number(p.ym.slice(0, 4)), Number(p.ym.slice(5, 7)), 0)
    return [{ t: Math.min(end, to), v: p.value }]
  }).filter((p) => p.t >= from)

  return (
    <section className="space-y-2 rounded-xl border border-line p-3" data-watch-card>
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium text-ink-3">Angka dari jam (Zepp)</h3>
        <button type="button" onClick={onEdit} className="text-xs font-medium text-volt" data-watch-edit>
          Perbarui
        </button>
      </div>
      {!has ? (
        <p className="text-xs text-ink-2" data-watch-empty>
          Isi VO2max & ambang laktat dari jam lewat “Perbarui”. Setiap perubahan dicatat bertanggal, jadi progresnya terlihat di sini.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {tiles.map(({ k, label, v }) => {
              const d = deltaOf(log, k)
              const t = d && v !== null && d.now === v ? deltaText(k, d.now, d.prev, d.since) : null
              return (
                <div key={k} className="rounded-xl bg-surface-2 p-2" data-watch-tile={k}>
                  <p className="text-[11px] text-ink-3">{label}</p>
                  <p className="text-lg font-semibold tabular-nums text-ink">{v === null ? '—' : fmt[k](v)}</p>
                  {t && <p className={`text-[10.5px] leading-tight ${t.good ? 'text-ok' : 'text-warn'}`} data-watch-delta={k}>{t.text}</p>}
                </div>
              )
            })}
          </div>
          {log.length > 0 && (
            <p className="text-[11px] text-ink-2" data-watch-meta>
              Terakhir diisi {formatDate(log.at(-1)!.date)} · {log.length} catatan sejak {SHORT[Number(log[0]!.date.slice(5, 7)) - 1]} {log[0]!.date.slice(0, 4)}
            </p>
          )}
          <div role="tablist" className="flex w-max rounded-full bg-surface-2 p-0.5 text-[11px]">
            {(['vo2', 'lt'] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-3 py-1 ${tab === t ? 'bg-volt font-semibold text-volt-ink' : 'text-ink-2'}`} data-watch-tab={t}>
                {t === 'vo2' ? 'VO2max' : 'LT'}
              </button>
            ))}
          </div>
          {tab === 'vo2' ? (
            <div data-watch-chart="vo2">
              {pts('vo2').length ? (
                <>
                  <TimeChart label="VO2max jam dan VDOT app" from={from} to={to} f={(v) => String(v)} lines={[{ pts: pts('vo2'), color: '#d7ff3a', step: true }, { pts: vdotPts, color: '#60a5fa', dashed: true }]} />
                  <p className="flex flex-wrap gap-x-3 text-[11px] text-ink-2">
                    <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#d7ff3a]" />VO2max jam</span>
                    <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#60a5fa]" />VDOT app (dari lari)</span>
                  </p>
                  <p className="text-[11px] text-ink-3">Algoritma jam & app berbeda — yang dilihat arahnya (sama-sama naik?), bukan angkanya harus sama.</p>
                </>
              ) : (
                <p className="text-xs text-ink-3">Belum ada VO2max dari jam.</p>
              )}
            </div>
          ) : (
            <div className="space-y-1" data-watch-chart="lt">
              {pts('ltHr').length ? (
                <>
                  <p className="text-[11px] text-ink-3">LT HR (bpm)</p>
                  <TimeChart label="LT HR dari jam" from={from} to={to} h={100} f={(v) => String(v)} lines={[{ pts: pts('ltHr'), color: '#f472b6', step: true }]} />
                </>
              ) : null}
              {pts('ltPace').length ? (
                <>
                  <p className="text-[11px] text-ink-3">LT pace (/km, makin atas makin cepat)</p>
                  <TimeChart label="LT pace dari jam" from={from} to={to} h={100} invert f={(v) => formatPace(v)} lines={[{ pts: pts('ltPace'), color: '#a78bfa', step: true }]} />
                </>
              ) : null}
              {!pts('ltHr').length && !pts('ltPace').length && <p className="text-xs text-ink-3">Belum ada ambang laktat dari jam.</p>}
              <p className="text-[11px] text-ink-3">HR ambang naik + pace ambang lebih cepat = ambang membaik. Zona HR tetap ikut angka terbaru.</p>
            </div>
          )}
          <button type="button" onClick={() => setOpen(true)} className="h-9 w-full rounded-xl border border-line text-xs font-medium text-volt" data-watch-history>
            Lihat riwayat ({log.length}) ›
          </button>
        </>
      )}
      <BottomSheet open={open} title="Riwayat angka dari jam" onClose={() => setOpen(false)}>
        <WatchHistory settings={settings} log={log} today={today} />
      </BottomSheet>
    </section>
  )
}

function WatchHistory({ settings, log, today }: { settings: PhysioSettings; log: WatchEntry[]; today: string }) {
  const [form, setForm] = useState<{ date: string; vo2: string; ltHr: string; ltPace: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const submit = async () => {
    if (!form) return
    const vo2 = form.vo2.trim() ? Number(form.vo2.replace(',', '.')) : null
    const ltHr = form.ltHr.trim() ? Number(form.ltHr) : null
    const p = form.ltPace.trim() ? parsePace(form.ltPace) : null
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || form.date > today) return setErr('Tanggal tidak valid (tidak boleh di masa depan).')
    if (vo2 !== null && !(vo2 >= 20 && vo2 <= 90)) return setErr('VO2max 20–90.')
    if (ltHr !== null && !(Number.isInteger(ltHr) && ltHr >= 100 && ltHr <= 220)) return setErr('LT HR 100–220.')
    if (p !== null && (Number.isNaN(p) || p < 150 || p > 900)) return setErr('Tulis pace seperti 5:20.')
    if (vo2 === null && ltHr === null && p === null) return setErr('Isi minimal satu angka.')
    await save(settings, addLate(log, { date: form.date, vo2: vo2 === null ? null : Math.round(vo2 * 10) / 10, ltHr, ltPace: p }, mk))
    setForm(null)
    setErr(null)
  }
  const cls = 'h-10 w-full rounded-lg border border-line bg-bg px-2 text-sm text-ink'
  return (
    <div className="space-y-2" data-watch-list>
      {log.length === 0 && <p className="text-xs text-ink-3">Belum ada catatan.</p>}
      <ul className="divide-y divide-line">
        {[...log].reverse().map((e) => (
          <li key={e.id} className="flex items-center gap-2 py-2 text-xs" data-watch-entry={e.date}>
            <span className="w-14 shrink-0 text-ink-2">{dd(e.date)}</span>
            <span className="min-w-0 flex-1 text-ink">
              VO2max <b>{e.vo2 === null ? '—' : fmt.vo2(e.vo2)}</b> · LT <b>{e.ltHr ?? '—'}</b> · <b>{e.ltPace === null ? '—' : formatPace(e.ltPace)}</b>
            </span>
            {e.late && <span className="shrink-0 rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-2">diisi belakangan</span>}
            <button type="button" aria-label={`Hapus catatan ${dd(e.date)}`} onClick={() => void save(settings, removeEntry(log, e.id))} className="grid h-8 w-8 shrink-0 place-items-center text-ink-3" data-watch-del={e.date}>
              <X size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {form ? (
        <div className="space-y-2 rounded-xl bg-surface-2 p-2.5" data-watch-form>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-ink-3">
              Tanggal
              <input type="date" max={today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={cls} data-watch-input="date" />
            </label>
            <label className="text-[11px] text-ink-3">
              VO2max
              <input inputMode="decimal" placeholder="mis. 44" value={form.vo2} onChange={(e) => setForm({ ...form, vo2: e.target.value })} className={cls} data-watch-input="vo2" />
            </label>
            <label className="text-[11px] text-ink-3">
              LT HR
              <input inputMode="numeric" placeholder="mis. 166" value={form.ltHr} onChange={(e) => setForm({ ...form, ltHr: e.target.value })} className={cls} data-watch-input="ltHr" />
            </label>
            <label className="text-[11px] text-ink-3">
              LT pace
              <input placeholder="mis. 5:20" value={form.ltPace} onChange={(e) => setForm({ ...form, ltPace: e.target.value })} className={cls} data-watch-input="ltPace" />
            </label>
          </div>
          {err && <p className="text-xs text-bad">{err}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => setForm(null)} className="h-10 flex-1 rounded-xl border border-line text-xs text-ink-2">
              Batal
            </button>
            <button type="button" onClick={() => void submit()} className="h-10 flex-1 rounded-xl bg-volt text-xs font-semibold text-volt-ink" data-watch-save>
              Simpan catatan
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setForm({ date: '', vo2: '', ltHr: '', ltPace: '' })} className="h-10 w-full rounded-xl border border-line text-xs font-medium text-volt" data-watch-add>
          + Tambah catatan lama
        </button>
      )}
      <p className="text-[11px] text-ink-3">Kolom boleh kosong. Menghapus catatan tidak mengubah angka yang sedang dipakai untuk zona. Ikut Export JSON & backup Drive.</p>
    </div>
  )
}
