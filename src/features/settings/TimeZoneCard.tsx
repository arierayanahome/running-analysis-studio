import { Clock3, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { appTime, deviceTimeZone, idZoneOf, resolveZone, setTzPref, TZ_ZONES, useTzPref, type TzPref } from '../../lib/tz'

const OPTS: { v: TzPref; label: string }[] = [
  { v: 'auto', label: 'Otomatis' },
  { v: 'wib', label: 'WIB' },
  { v: 'wita', label: 'WITA' },
  { v: 'wit', label: 'WIT' },
  { v: 'device', label: 'Ikuti HP' },
]

/** 11J: Setelan › Zona waktu — tanggal lari & "hari ini" dihitung di zona ini (per HP, tidak ikut cadangan). */
export function TimeZoneCard() {
  const pref = useTzPref()
  const [now] = useState(() => Date.now())
  const device = deviceTimeZone()
  const devZone = idZoneOf(device)
  const used = resolveZone(pref, device)
  const odd = !devZone
  return (
    <Card title="Zona waktu" icon={<Clock3 size={14} aria-hidden />}>
      <div role="radiogroup" aria-label="Zona waktu" className="grid grid-cols-5 gap-1" data-tz-picker>
        {OPTS.map(({ v, label }) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={pref === v}
            onClick={() => setTzPref(v)}
            data-tz-option={v}
            className={cn('h-11 rounded-xl border px-1 text-[11px] font-medium', pref === v ? 'border-volt bg-volt/10 text-ink' : 'border-line text-ink-2')}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-2" data-tz-used={used ?? 'device'}>
        Dipakai: <b className="font-semibold text-ink">{used ? TZ_ZONES[used].label : `zona HP (${device ?? 'tidak diketahui'})`}</b> · jam sekarang <span className="tabular-nums text-ink">{appTime(now)}</span>
      </p>
      <p className="mt-0.5 text-[11px] text-ink-3" data-tz-device={device ?? ''}>
        HP melaporkan: {device ?? 'tidak diketahui'}
        {devZone ? ` (${TZ_ZONES[devZone].label})` : ''}
      </p>
      {odd && pref !== 'device' && (
        <p className="mt-2 flex gap-1.5 rounded-xl border border-warn/40 bg-warn/10 p-2 text-[11px] text-warn" data-tz-warning>
          <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden />
          <span>Zona HP bukan WIB/WITA/WIT, jadi app memakai {used ? TZ_ZONES[used].label : 'zona HP'}. Lari pagi tetap tercatat di tanggal yang benar. Cek juga setelan Tanggal & Waktu di HP.</span>
        </p>
      )}
      {odd && pref === 'device' && (
        <p className="mt-2 flex gap-1.5 rounded-xl border border-warn/40 bg-warn/10 p-2 text-[11px] text-warn" data-tz-warning>
          <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden />
          <span>Zona HP bukan WIB/WITA/WIT. Lari pagi bisa tercatat di tanggal kemarin — pilih Otomatis kalau sedang di Indonesia.</span>
        </p>
      )}
      <p className="mt-1.5 text-[11px] text-ink-3">Menentukan tanggal lari dan "hari ini". Ganti zona → tanggal lari lama dihitung ulang. Setelan di HP ini saja.</p>
    </Card>
  )
}
