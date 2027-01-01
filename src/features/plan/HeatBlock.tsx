import { ChevronDown, Thermometer } from 'lucide-react'
import { useState } from 'react'
import { cn } from '../../lib/cn'
import { HEAT_LABEL, HEAT_LEVELS, heatPace, heatPct, pctText, withDailyHeat, DAILY_HEAT_KEY, type HeatLevel, type HeatPersonal } from '../../modules/heat'
import { formatPace } from '../../modules/journal'
import { formatPaceRange, paceVsBand, setAdjustment, workoutTarget } from '../../modules/plan'
import { shortenKm } from '../../modules/plan/generate'
import { getDb, getSetting, setSetting } from '../../modules/storage'
import type { PlanWorkout } from '../../modules/storage/types'

const HARD = new Set<PlanWorkout['kind']>(['quality', 'long'])
const HEAT_REASON = 'Suhu ≥ 30°C'
const range = (r: [number, number]) => formatPaceRange(r).replace(/\s*\/km$/, '')

/** Simpan / hapus pilihan suhu pagi untuk satu tanggal (hanya berlaku hari itu). */
export async function setDailyHeat(date: string, level: HeatLevel | null) {
  const db = getDb()
  await setSetting(db, DAILY_HEAT_KEY, withDailyHeat(await getSetting<unknown>(db, DAILY_HEAT_KEY, {}), date, level))
}

/** "masuk target" / "N dtk lebih lambat" / "N dtk lebih cepat" */
function vsText(pace: number, band: [number, number]): { tone: 'in' | 'fast' | 'slow'; text: string } {
  const v = paceVsBand(pace, band)
  if (v === 'in') return { tone: v, text: 'masuk target' }
  return { tone: v, text: v === 'slow' ? `${Math.round(pace - band[1])} dtk lebih lambat` : `${Math.round(band[0] - pace)} dtk lebih cepat` }
}

/** "Jadikan easy hari ini" (≥ 30°C, sesi keras): penyesuaian harian yang sudah ada — bisa dibatalkan. */
function heatAdjust(w: PlanWorkout, decision: 'applied' | 'kept') {
  const long = w.kind === 'long'
  const km = shortenKm(w.distanceKm ?? 6, long ? 0.7 : 0.6)
  return setAdjustment(getDb(), w.id, { decision, to: long ? 'shorten' : 'easy', km, reason: HEAT_REASON, at: Date.now() })
}

/**
 * 0.11.7: target pace sesi lari hari ini + suhu pagi (satu ketuk). Pilihan suhu hanya berlaku hari itu;
 * pace program tidak berubah. 0.11.38: satu baris; pilihan suhu & keterangan terbuka lewat tombol suhu, lalu menutup
 * sendiri setelah suhu dipilih. Peringatan ≥ 30°C sesi keras tetap tampil tanpa diketuk. Sesi yang ditulis dalam HR tidak dilonggarkan (HR sudah ikut panas).
 */
export function HeatBlock({ w, level, personal, bounds, pace, planned, otherSuggestion }: {
  w: PlanWorkout
  level: HeatLevel | null
  personal: HeatPersonal | null
  bounds: readonly number[] | null
  /** pace aktual hari ini (dtk/km) bila sudah lari */
  pace: number | null
  /** sesi belum dikerjakan */
  planned: boolean
  /** ada saran lain (check-in/pemulihan) untuk sesi ini → kotak ≥ 30°C tidak ditampilkan agar tidak dobel */
  otherSuggestion: boolean
}) {
  const [open, setOpen] = useState(false)
  if (!w.paceSec || w.hrBpm) return null
  const orig: [number, number] = [Math.min(...w.paceSec), Math.max(...w.paceSec)]
  const hot = level !== null && level > 0
  const { pct, source } = level !== null ? heatPct(level, personal) : { pct: 0, source: 'general' as const }
  const band = hot ? heatPace(orig, pct) : orig
  const hr = workoutTarget(w, bounds).hr
  const vs = pace !== null ? vsText(pace, band) : null
  // angka asli ditulis hanya bila tanpa kelonggaran hasilnya berbeda
  const vsOrigRaw = pace !== null && hot ? vsText(pace, orig) : null
  const vsOrig = vsOrigRaw && vsOrigRaw.text !== vsText(pace!, band).text ? vsOrigRaw : null
  const hard = HARD.has(w.kind)
  return (
    <div className="mt-2 rounded-xl bg-surface-2 px-2.5 py-[7px]" data-heat-block data-heat-level={level ?? 'none'}>
      <div className="flex min-h-[30px] flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-2">
        <span>Target</span>
        <b className={cn('whitespace-nowrap text-base font-semibold tabular-nums', hot ? 'text-warn' : 'text-ink')} data-heat-target>
          {range(band)} <span className={cn('text-[11px] font-normal text-ink-3', vs && 'max-[389px]:hidden')}>/km</span>
        </b>
        {vs && pace !== null && (
          <span className={cn('whitespace-nowrap font-semibold', vs.tone === 'in' ? 'text-ok' : 'text-warn')} aria-label={vs.text} data-heat-result={vs.tone}>
            {vs.tone === 'in' ? '✓ masuk' : vs.tone === 'slow' ? `+${Math.round(pace - band[1])} dtk` : `−${Math.round(band[0] - pace)} dtk`}
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={level === null ? 'Pilih suhu pagi ini' : `Suhu pagi ini ${HEAT_LABEL[level]}, lihat keterangan`}
          className={cn(
            'relative ml-auto inline-flex h-[30px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold after:absolute after:-inset-[7px]',
            level === null ? 'border-volt text-volt' : open ? 'border-volt text-ink' : 'border-line text-ink',
          )}
          data-heat-toggle
        >
          <Thermometer size={12} aria-hidden />
          {level === null ? 'Suhu?' : HEAT_LABEL[level]}
          <ChevronDown size={12} className={cn(open && 'rotate-180')} aria-hidden />
        </button>
      </div>
      {open && (
        <div className="mt-[7px] border-t border-line pb-1 pt-2" data-heat-detail>
          <p className="text-[11px] text-ink-3">Suhu pagi ini</p>
          <div className="mt-1 grid grid-cols-4 gap-1" role="radiogroup" aria-label="Suhu pagi ini">
            {HEAT_LEVELS.map((h) => (
              <button
                key={h}
                type="button"
                role="radio"
                aria-checked={level === h}
                onClick={() => {
                  void setDailyHeat(w.date, level === h ? null : h)
                  setOpen(false)
                }}
                className={cn('rounded-lg border px-1 py-1.5 text-[11px] font-medium', level === h ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2')}
                data-heat-choice={h}
              >
                {HEAT_LABEL[h]}
              </button>
            ))}
          </div>
          {hot && (
            <p className="mt-2 text-[11px] text-ink-2" data-heat-note>
              Pace asli <span data-heat-orig>{range(orig)}</span> /km. Dilonggarkan {pctText(pct)} untuk {HEAT_LABEL[level!]}
              {source === 'personal' ? ' (angka pribadi)' : ''} · pace program tidak berubah
            </p>
          )}
          {vs && pace !== null && (
            <p className="mt-2 text-[11px] text-ink-2" data-heat-verdict={vs.tone}>
              Hasil:{' '}
              <b className={cn('font-semibold', vs.tone === 'in' ? 'text-ok' : 'text-warn')}>
                {formatPace(pace)} · {vs.text}
              </b>
              {vsOrig && (
                <span className="block text-ink-3" data-heat-verdict-orig={vsOrig.tone}>
                  Tanpa kelonggaran: {vsOrig.text} dari {range(orig)}
                </span>
              )}
            </p>
          )}
          {level !== null && level >= 2 && (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-2" data-heat-hr>
              {hard && w.kind === 'quality' ? (
                <>
                  <b className="text-ink">Pegang usaha, bukan jam:</b> {hr ? `HR ${hr[0]}–${hr[1]} bpm. ` : ''}Bila HR sudah di batas atas, pace lebih lambat dari target tidak apa-apa.
                </>
              ) : (
                <>
                  <b className="text-ink">Easy tetap easy:</b> {hr ? `jaga HR ${hr[0]}–${hr[1]} bpm, ` : 'jaga napas santai, '}pace boleh ikut lebih lambat.
                </>
              )}
            </p>
          )}
        </div>
      )}
      {level === 3 && hard && planned && !w.adjustment && !otherSuggestion && (
        <div className="mt-2 rounded-lg border border-warn/40 bg-warn/10 p-2" data-heat-hard>
          <p className="text-[11px] text-ink-2">Sesi keras di ≥ 30°C membuat HR cepat naik. Pilihan: lari lebih pagi, atau ganti easy hari ini.</p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => void heatAdjust(w, 'kept')} className="h-8 rounded-lg border border-line text-[11px] text-ink-2" data-heat-keep>
              Tetap {w.title.toLowerCase()}
            </button>
            <button type="button" onClick={() => void heatAdjust(w, 'applied')} className="h-8 rounded-lg border border-line text-[11px] font-medium text-ink" data-heat-easy>
              {w.kind === 'long' ? 'Pendekkan hari ini' : 'Jadikan easy hari ini'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
