import { hrefFor, useRoute } from '../app/router'
import { BrainCircuit, ChevronDown, Clock3, Lock, MessageCircle, Palette, RefreshCw, ShieldAlert, Stethoscope, Trash2, UserRound } from 'lucide-react'
import { useEffect } from 'react'
import { OfflineReadinessCard } from '../components/OfflineReadinessCard'
import { AiModelCard } from '../features/ai/AiModelCard'
import { useAi } from '../features/ai/aiStore'
import { DataDangerZone } from '../features/backup/DataCard'
import { CoachSettingsCard } from '../features/coach/CoachSettingsCard'
import { useCoach } from '../features/coach/store'
import { DiagnosticsCard } from '../features/diagnostics/DiagnosticsCard'
import { FirstSteps } from '../features/settings/FirstSteps'
import { IosInstallHint } from '../features/settings/IosInstallHint'
import { DataStatusCard } from '../features/settings/DataStatusCard'
import { setHealthOrigin } from '../features/health/origin'
import { ProfileCard } from '../features/settings/ProfileCard'
import { SettingFold, SettingGroup, SettingLink } from '../features/settings/SettingFold'
import { AppLockCard } from '../features/lock/AppLockCard'
import { ThemeCard } from '../features/settings/ThemeCard'
import { TimeZoneCard } from '../features/settings/TimeZoneCard'
import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/PageHeader'
import { formatBytes } from '../lib/format'
import { deviceTimeZone, resolveZone, TZ_ZONES, useTzPref } from '../lib/tz'
import { LOCK_KEY, validLock } from '../modules/lock'
import { AI_TOTAL_APPROX_BYTES } from '../modules/pose/assets'
import { BODY_KEY, PROFILE_NAME_KEY, validBody } from '../modules/profile'
import { isInstalledApp } from '../modules/pwa/storage'
import { useReadiness } from '../modules/pwa/useReadiness'
import { THEME_LABEL, useThemePref } from '../modules/theme'
import { getDb, getSetting, useLiveQuery } from '../modules/storage'

const TZ_LABEL = { auto: 'Otomatis', wib: 'WIB', wita: 'WITA', wit: 'WIT', device: 'Ikuti HP' } as const

/**
 * 14Y: Setelan — Status data paling atas; setelan sekali-pakai jadi baris ringkas (nilai di kanan, ketuk untuk membuka);
 * Hapus data dilipat di bawah, jauh dari tombol Export. #settings/<id> membuka & menggulir ke baris itu.
 */
export default function SettingsPage() {
  const { report, refresh } = useReadiness()
  const { params } = useRoute()
  const section = params[0] ?? null
  useEffect(() => {
    if (!section) return
    const t = setTimeout(() => {
      const el = section === 'backup' ? document.getElementById('settings-backup') : document.querySelector(`[data-setting-fold="${section}"]`)
      if (el instanceof HTMLDetailsElement) el.open = true
      el?.scrollIntoView({ block: 'start' })
    }, 150)
    return () => clearTimeout(t)
  }, [section])

  const v = useLiveQuery(async () => {
    const db = getDb()
    const [name, body, lock] = await Promise.all([getSetting<string | null>(db, PROFILE_NAME_KEY, null), getSetting<unknown>(db, BODY_KEY, null), getSetting<unknown>(db, LOCK_KEY, null)])
    return { name, sex: validBody(body) ? body.sex : null, lock: validLock(lock) !== null }
  }, [])
  const d = v.status === 'ready' ? v.data : null
  const tz = useTzPref()
  const zone = resolveZone(tz, deviceTimeZone())
  const { pref } = useThemePref()
  const ai = useAi()
  const coach = useCoach()
  const profile = d ? [d.name, d.sex === 'L' ? 'Laki-laki' : d.sex === 'P' ? 'Perempuan' : null].filter(Boolean).join(' · ') || 'Belum diisi' : '…'
  const aiText = ai.status === 'installed' ? 'Terpasang' : ai.status === 'installing' ? 'Memasang…' : ai.status === 'checking' ? 'Memeriksa…' : ai.status === 'unsupported' ? 'Tidak didukung' : `Belum terpasang`

  return (
    <div className="space-y-3">
      <PageHeader
        title="Setelan"
        action={
          <a href={hrefFor('dashboard')} className="text-sm text-ink-2">
            ← Beranda
          </a>
        }
      />

      <IosInstallHint />
      <FirstSteps />
      <DataStatusCard />

      <SettingGroup title="Profil & aplikasi">
        <SettingFold id="profile" icon={<UserRound size={14} aria-hidden />} title="Profil" value={profile} warn={profile === 'Belum diisi'}>
          <ProfileCard />
        </SettingFold>
        <SettingFold id="lock" icon={<Lock size={14} aria-hidden />} title="Kunci aplikasi" value={d ? (d.lock ? 'Aktif' : 'Mati') : '…'}>
          <AppLockCard />
        </SettingFold>
        <SettingFold id="tz" icon={<Clock3 size={14} aria-hidden />} title="Zona waktu" value={`${TZ_LABEL[tz]}${tz === 'auto' && zone ? ` · ${TZ_ZONES[zone].label}` : ''}`}>
          <TimeZoneCard />
        </SettingFold>
        <SettingFold id="theme" icon={<Palette size={14} aria-hidden />} title="Tampilan" value={THEME_LABEL[pref]}>
          <ThemeCard />
        </SettingFold>
        <SettingLink href={hrefFor('health')} onClick={() => setHealthOrigin('settings')} icon={<Stethoscope size={14} aria-hidden />} title="Kesehatan" sub="Medical checkup, PAR-Q+ & riwayat cedera — tidak dikirim ke Tanya AI" data-settings-health />
      </SettingGroup>

      <SettingGroup title="AI">
        <SettingFold id="ai" icon={<BrainCircuit size={14} aria-hidden />} title="Model AI analisa video" sub={ai.status === 'installed' ? 'Analisa video jalan offline' : `±${formatBytes(AI_TOTAL_APPROX_BYTES)}, sekali unduh, lalu offline`} value={aiText} warn={ai.status === 'missing'}>
          <AiModelCard />
        </SettingFold>
        <SettingFold id="coach" icon={<MessageCircle size={14} aria-hidden />} title="Tanya AI" sub="Opsional · butuh internet & kunci API sendiri" value={coach.ready ? 'Aktif' : coach.settings.enabled ? 'Perlu kunci' : 'Mati'} warn={!coach.ready && coach.settings.enabled}>
          <CoachSettingsCard />
        </SettingFold>
      </SettingGroup>

      <details className="group rounded-2xl border border-line bg-surface" data-settings-advanced>
        <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-3 text-sm font-medium text-ink">
          <span>
            Lanjutan
            <span className="block text-xs font-normal text-ink-3">Status offline & model, diagnostik, batasan analisa</span>
          </span>
          <ChevronDown size={16} className="text-ink-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-3 px-2 pb-2">
          <OfflineReadinessCard
            report={report}
            action={
              <button type="button" onClick={() => void refresh()} className="inline-flex items-center gap-1 text-xs font-medium text-volt">
                <RefreshCw size={12} aria-hidden /> Periksa ulang
              </button>
            }
          />
          <DiagnosticsCard />
          <Card title="Batasan analisa" icon={<ShieldAlert size={14} aria-hidden />}>
            <ul className="list-disc space-y-1.5 pl-4 text-sm text-ink-2">
              <li>Estimasi 2D dari satu kamera — bukan 3D motion capture atau laboratorium biomekanika.</li>
              <li>Sudut sendi dipengaruhi perspektif kamera.</li>
              <li>Metrik tidak ditampilkan bila data tidak memadai.</li>
              <li>Aplikasi tidak mendiagnosis cedera atau penyakit.</li>
            </ul>
          </Card>
        </div>
      </details>

      <details className="group rounded-2xl border border-dashed border-bad/40 bg-surface px-3 py-2.5" data-setting-fold="hapus">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-bad [&::-webkit-details-marker]:hidden">
          <Trash2 size={15} aria-hidden /> Hapus data
          <span className="ml-auto text-[11px] text-ink-3">riwayat lari saja · semua data</span>
          <ChevronDown size={15} className="text-ink-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-3">
          <DataDangerZone />
        </div>
      </details>

      <p className="px-1 text-center text-[11px] text-ink-3" data-settings-about>
        <span data-about-version>{`v${__APP_VERSION__} · build ${__BUILD_ID__}`}</span> · {isInstalledApp() ? 'Aplikasi ter-install' : 'Tab browser'} · Run Studio · tanpa server/akun, 100% lokal
      </p>
    </div>
  )
}
