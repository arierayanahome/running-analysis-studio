import { Smartphone } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { formatRaceTime } from '../../modules/insights'
import { formatPace } from '../../modules/journal'
import { AG_CLASS_LABEL, VO2_CLASS_LABEL } from '../../modules/profile'
import { SendToWidgetButton, useWidgetLine, WIDGET_NAME } from './SendToWidget'

const n1 = (v: number | null) => (v === null ? '—' : v.toLocaleString('id-ID', { maximumFractionDigits: 1 }))
/** Kirim ringkasan progres ke widget Android "Progres Lari" lewat menu Bagikan (Phase 10U; tombol bersama 10V). */
export function WidgetCard() {
  const { s, line } = useWidgetLine()
  const cur = s?.months[s.months.length - 1]
  const runsWeek = s ? s.week.filter((d) => (d.km ?? 0) > 0).length : 0
  return (
    <Card title="Widget Android" icon={<Smartphone size={14} aria-hidden />}>
      <div className="space-y-2" data-widget-card>
        <p className="text-xs text-ink-2">Kirim ringkasan progres ke widget "{WIDGET_NAME}" di layar utama. Yang dikirim hanya angka di bawah — tanpa GPS, nama, rute, umur, atau data kesehatan.</p>
        {s && (
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs" data-widget-preview>
            <dt className="text-ink-3">Km bulan ini</dt>
            <dd className="text-right tabular-nums text-ink">{n1(cur?.km ?? null)}</dd>
            <dt className="text-ink-3">HR rata-rata / sesi</dt>
            <dd className="text-right tabular-nums text-ink">{cur?.hr ? `${cur.hr} bpm${s.zone ? ` · Z${s.zone}` : ''}` : '—'}</dd>
            <dt className="text-ink-3">VO2max (dari HR)</dt>
            <dd className="text-right tabular-nums text-ink">
              {n1(s.vo2.now)}
              {s.vo2.cls ? ` · ${VO2_CLASS_LABEL[s.vo2.cls]}` : ''}
            </dd>
            <dt className="text-ink-3">VDOT</dt>
            <dd className="text-right tabular-nums text-ink">
              {n1(s.vdot.now)}
              {s.vdot.ag ? ` · ${AG_CLASS_LABEL[s.vdot.ag.cls]} ${Math.round(s.vdot.ag.pct)}%` : ''}
            </dd>
            <dt className="text-ink-3">Threshold</dt>
            <dd className="text-right tabular-nums text-ink">{s.lt.pace ? `${formatPace(s.lt.pace)}/km` : '—'}{s.lt.hr ? ` · ${s.lt.hr} bpm` : ''}</dd>
            <dt className="text-ink-3">Prediksi 5K</dt>
            <dd className="text-right tabular-nums text-ink">{s.pred5k.now ? formatRaceTime(s.pred5k.now) : '—'}</dd>
            <dt className="text-ink-3">Minggu ini</dt>
            <dd className="text-right tabular-nums text-ink">
              {runsWeek}/{s.target} hari lari{s.streak ? ` · streak ${s.streak} minggu` : ''}
            </dd>
          </dl>
        )}
        {s && (!s.vo2.cls || !s.vdot.ag) && (
          <p className="text-[11px] text-ink-3" data-widget-hint>
            Kategori VO2max / kelas VDOT tampil bila{' '}
            <a href={hrefFor('settings')} className="underline">
              tanggal lahir & jenis kelamin
            </a>{' '}
            sudah diisi dan estimasinya tidak berkeyakinan rendah.
          </p>
        )}
        <SendToWidgetButton line={line} />
        {line && (
          <details className="text-[11px] text-ink-3">
            <summary className="cursor-pointer">Lihat teks yang dikirim</summary>
            <code className="mt-1 block break-all rounded bg-surface-2 p-2 text-ink-2" data-widget-line>
              {line}
            </code>
          </details>
        )}
      </div>
    </Card>
  )
}
