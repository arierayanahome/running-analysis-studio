import { cn } from '../../lib/cn'
import { HEAT_LABEL, HEAT_LEVELS, heatPace, heatPct, pctText, withDailyHeat, DAILY_HEAT_KEY, type HeatLevel, type HeatPersonal } from '../../modules/heat'
import { formatPace } from '../../modules/journal'
import { formatPaceRange, paceVsBand, setAdjustment, workoutTarget } from '../../modules/plan'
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
  const half = (x: number) => Math.round(x * 2) / 2
  const long = w.kind === 'long'
  const km = Math.max(3, half((w.distanceKm ?? 6) * (long ? 0.7 : 0.6)))
  return setAdjustment(getDb(), w.id, { decision, to: long ? 'shorten' : 'easy', km, reason: HEAT_REASON, at: Date.now() })
}

/**
 * 0.11.7: target pace sesi lari hari ini + suhu pagi (satu ketuk). Pilihan suhu hanya berlaku hari itu;
 * pace program tidak berubah. Sesi yang ditulis dalam HR tidak dilonggarkan (HR sudah ikut panas).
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
    <div className="mt-2 rounded-xl bg-surface-2 p-2.5" data-heat-block data-heat-level={level ?? 'none'}>
      <div className="flex items-baseline justify-between gap-2 text-[11px] text-ink-2">
        <span>
          Target pace {hot && <s className="text-ink-3" data-heat-orig>{range(orig)}</s>}
        </span>
        <b className={cn('text-base font-semibold tabular-nums', hot ? 'text-warn' : 'text-ink')} data-heat-target>
          {range(band)} <span className="text-[11px] font-normal text-ink-3">/km</span>
        </b>
      </div>
      {hot && (
        <p className="text-[11px] text-ink-3" data-heat-note>
          Dilonggarkan {pctText(pct)} untuk {HEAT_LABEL[level!]}
          {source === 'personal' ? ' (angka pribadi)' : ''} · pace program tidak berubah
        </p>
      )}
      {/* 10S: baris hasil selalu ada (sebelum lari "—") agar tinggi kartu tidak bergeser setelah lari */}
      <p className="mt-1 text-[11px] text-ink-2" data-heat-verdict={vs?.tone ?? 'none'}>
        {vs && pace !== null ? (
          <>
            <b className={cn('font-semibold', vs.tone === 'in' ? 'text-ok' : 'text-warn')}>
              {formatPace(pace)} · {vs.text}
            </b>
            {hot && ` (sudah dilonggarkan ${HEAT_LABEL[level!]})`}
          </>
        ) : (
          <span className="text-ink-3">Hasil: — · belum lari</span>
        )}
        {hot && (
          <span className={cn('block text-ink-3', !vsOrig && 'invisible')} aria-hidden={!vsOrig} data-heat-verdict-orig={vsOrig?.tone ?? 'none'}>
            Tanpa kelonggaran: {vsOrig ? `${vsOrig.text} dari ${range(orig)}` : '—'}
          </span>
        )}
      </p>
      <p className="mt-1.5 text-[11px] text-ink-3">Suhu pagi ini</p>
      <div className="mt-1 grid grid-cols-4 gap-1" role="radiogroup" aria-label="Suhu pagi ini">
        {HEAT_LEVELS.map((h) => (
          <button
            key={h}
            type="button"
            role="radio"
            aria-checked={level === h}
            onClick={() => void setDailyHeat(w.date, level === h ? null : h)}
            className={cn('rounded-lg border px-1 py-1.5 text-[11px] font-medium', level === h ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2')}
            data-heat-choice={h}
          >
            {HEAT_LABEL[h]}
          </button>
        ))}
      </div>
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
