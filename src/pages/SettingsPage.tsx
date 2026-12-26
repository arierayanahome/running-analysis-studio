import { hrefFor, useRoute } from '../app/router'
import { ChevronDown, ChevronRight, Database, Info, RefreshCw, ShieldAlert, Stethoscope, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { OfflineReadinessCard } from '../components/OfflineReadinessCard'
import { AiModelCard } from '../features/ai/AiModelCard'
import { DataCard } from '../features/backup/DataCard'
import { DataHealthCard } from '../features/settings/DataHealthCard'
import { CoachSettingsCard } from '../features/coach/CoachSettingsCard'
import { DiagnosticsCard } from '../features/diagnostics/DiagnosticsCard'
import { ProfileCard } from '../features/settings/ProfileCard'
import { AppLockCard } from '../features/lock/AppLockCard'
import { ThemeCard } from '../features/settings/ThemeCard'
import { TimeZoneCard } from '../features/settings/TimeZoneCard'
import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/PageHeader'
import { StatusBadge } from '../components/ui/StatusBadge'
import { formatBytes } from '../lib/format'
import {
  getStorageStatus,
  isInstalledApp,
  requestPersistentStorage,
  type StorageStatus,
} from '../modules/pwa/storage'
import { useReadiness } from '../modules/pwa/useReadiness'
import { LAST_BACKUP_KEY } from '../modules/backup'
import { getDb, getSetting, useLiveQuery } from '../modules/storage'
import { DAY_MS as DAY } from '../lib/dates'

export default function SettingsPage() {
  const { report, refresh } = useReadiness()
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [requesting, setRequesting] = useState(false)
  const [persistResult, setPersistResult] = useState<'granted' | 'denied' | null>(null)

  const loadStorage = useCallback(async () => setStorage(await getStorageStatus()), [])
  // 14U: #settings/backup → langsung ke Cadangan & penyimpanan (mis. dari tautan "Hapus riwayat lari" di Riwayat)
  const { params } = useRoute()
  const section = params[0]
  useEffect(() => {
    if (section !== 'backup') return
    const t = setTimeout(() => document.getElementById('settings-backup')?.scrollIntoView({ block: 'start' }), 150)
    return () => clearTimeout(t)
  }, [section])

  useEffect(() => {
    let alive = true
    void getStorageStatus().then((s) => {
      if (alive) setStorage(s)
    })
    return () => {
      alive = false
    }
  }, [])

  const onPersist = async () => {
    setRequesting(true)
    const granted = await requestPersistentStorage()
    await loadStorage()
    setPersistResult(granted ? 'granted' : 'denied')
    setRequesting(false)
  }

  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow="Aplikasi"
        title="Setelan"
        action={
          <a href={hrefFor('dashboard')} className="text-sm text-ink-2">
            ← Beranda
          </a>
        }
      />

      <AttentionBanner persisted={storage?.persisted ?? null} />

      <ProfileCard />

      <AppLockCard />
      <TimeZoneCard />

      <Card title="Kesehatan" icon={<Stethoscope size={14} aria-hidden />}>
        <a href={hrefFor('health')} className="flex items-center justify-between text-sm text-ink" data-settings-health>
          <span>
            Medical checkup, PAR-Q+ & riwayat cedera
            <span className="block text-xs text-ink-2">Disimpan hanya di HP ini, tidak dikirim ke Tanya AI.</span>
          </span>
          <ChevronRight size={16} className="text-ink-3" aria-hidden />
        </a>
      </Card>

      <Group title="Cadangan & penyimpanan" />
      <div id="settings-backup" className="scroll-mt-20 space-y-3">
        <DataCard />
        <DataHealthCard />
      <Card title="Penyimpanan lokal" icon={<Database size={14} aria-hidden />}>
        <dl className="space-y-2 text-sm">
          <Row label="Terpakai">{formatBytes(storage?.usageBytes)}</Row>
          <Row label="Kuota browser">{formatBytes(storage?.quotaBytes)}</Row>
          <Row label="Penyimpanan persisten">
            {storage === null ? (
              '…'
            ) : storage.persisted === true ? (
              <StatusBadge tone="ok">Aktif</StatusBadge>
            ) : storage.persisted === false ? (
              <StatusBadge tone="warn">Tidak aktif</StatusBadge>
            ) : (
              <StatusBadge tone="none">Tidak diketahui</StatusBadge>
            )}
          </Row>
        </dl>
        {persistResult === 'granted' && (
          <p role="status" className="mt-3 rounded-lg bg-ok/10 p-3 text-xs text-ok">
            Disetujui. Data analisa tidak akan dihapus otomatis oleh browser.
          </p>
        )}
        {storage?.persisted === false && (
          <>
            <p className="mt-3 text-xs text-ink-2">
              Tanpa penyimpanan persisten, browser dapat menghapus data analisa saat memori perangkat penuh. Chrome
              tidak menampilkan dialog izin — ia memutuskan sendiri secara diam-diam.
            </p>
            {persistResult === 'denied' && (
              <p role="status" className="mt-3 rounded-lg bg-warn/10 p-3 text-xs text-warn">
                Browser belum menyetujui.{' '}
                {isInstalledApp()
                  ? 'Biasanya disetujui setelah aplikasi dipakai beberapa kali. Coba lagi nanti.'
                  : 'Install aplikasi dulu (Chrome ⋮ → Install app), lalu buka dari ikon di layar utama — permintaan dikirim otomatis.'}{' '}
                Sambil menunggu, gunakan Export JSON di bawah sebagai cadangan data.
              </p>
            )}
            <button
              type="button"
              disabled={requesting}
              onClick={() => void onPersist()}
              className="mt-3 w-full rounded-lg border border-line-strong bg-surface-2 px-3 py-2.5 text-sm font-medium text-ink disabled:opacity-50"
            >
              {requesting ? 'Meminta…' : persistResult === 'denied' ? 'Coba lagi' : 'Minta penyimpanan persisten'}
            </button>
          </>
        )}
      </Card>

      </div>

      <Group title="Tampilan" />
      <ThemeCard />

      <Group title="AI" />
      <AiModelCard />

      <CoachSettingsCard />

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
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1 text-xs font-medium text-volt"
          >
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

      <Card title="Tentang" icon={<Info size={14} aria-hidden />}>
        <dl className="space-y-2 text-sm">
          <Row label="Versi">{`${__APP_VERSION__} · build ${__BUILD_ID__}`}</Row>
          <Row label="Edisi">Road To 40</Row>
          <Row label="Mode">{isInstalledApp() ? 'Aplikasi ter-install' : 'Tab browser'}</Row>
          <Row label="Server / akun">Tidak ada — 100% lokal</Row>
        </dl>
      </Card>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right tabular-nums text-ink">{children}</dd>
    </div>
  )
}

/** Judul kelompok kecil di Setelan (11B). */
function Group({ title }: { title: string }) {
  return <h2 className="px-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{title}</h2>
}

/** 11B: hal yang perlu perhatian di paling atas — belum dicadangkan (> 14 hari) & penyimpanan persisten tidak aktif. */
function AttentionBanner({ persisted }: { persisted: boolean | null }) {
  const q = useLiveQuery(async () => {
    const db = getDb()
    const [at, n] = await Promise.all([getSetting<number | null>(db, LAST_BACKUP_KEY, null), db.activities.count()])
    return { hasData: n > 0, days: at ? Math.floor((Date.now() - at) / DAY) : null }
  }, [])
  const b = q.status === 'ready' ? q.data : null
  const days = b?.days ?? null
  const backup = b?.hasData && (days === null || days > 14)
  if (!backup && persisted !== false) return null
  const go = () => document.getElementById('settings-backup')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  return (
    <div className="space-y-1.5 rounded-2xl border border-warn/40 bg-warn/10 p-3" data-settings-attention>
      {backup && (
        <p className="flex gap-2 text-sm text-ink" data-attention="backup">
          <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
          <span>
            {days === null ? 'Data belum pernah dicadangkan.' : `Cadangan terakhir ${days} hari lalu.`} Data hanya ada di HP ini.{' '}
            <button type="button" onClick={go} className="font-semibold text-ink underline">
              Cadangkan sekarang
            </button>
          </span>
        </p>
      )}
      {persisted === false && (
        <p className="flex gap-2 text-sm text-ink" data-attention="persist">
          <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
          <span>
            Penyimpanan persisten tidak aktif — browser bisa menghapus data saat memori penuh.{' '}
            <button type="button" onClick={go} className="font-semibold text-ink underline">
              Lihat
            </button>
          </span>
        </p>
      )}
    </div>
  )
}
