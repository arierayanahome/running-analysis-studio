import { hrefFor } from '../app/router'
import { ChevronRight, Database, Info, RefreshCw, ShieldAlert, Stethoscope } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { OfflineReadinessCard } from '../components/OfflineReadinessCard'
import { AiModelCard } from '../features/ai/AiModelCard'
import { DataCard } from '../features/backup/DataCard'
import { CoachSettingsCard } from '../features/coach/CoachSettingsCard'
import { DiagnosticsCard } from '../features/diagnostics/DiagnosticsCard'
import { ProfileCard } from '../features/settings/ProfileCard'
import { ThemeCard } from '../features/settings/ThemeCard'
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

export default function SettingsPage() {
  const { report, refresh } = useReadiness()
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [requesting, setRequesting] = useState(false)
  const [persistResult, setPersistResult] = useState<'granted' | 'denied' | null>(null)

  const loadStorage = useCallback(async () => setStorage(await getStorageStatus()), [])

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

      <ProfileCard />

      <ThemeCard />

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

      <AiModelCard />

      <CoachSettingsCard />

      <Card title="Kesehatan" icon={<Stethoscope size={14} aria-hidden />}>
        <a href={hrefFor('health')} className="flex items-center justify-between text-sm text-ink" data-settings-health>
          <span>
            Medical checkup, PAR-Q+ & riwayat cedera
            <span className="block text-xs text-ink-2">Disimpan hanya di HP ini, tidak dikirim ke Tanya AI.</span>
          </span>
          <ChevronRight size={16} className="text-ink-3" aria-hidden />
        </a>
      </Card>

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
            Disetujui. Data analisis tidak akan dihapus otomatis oleh browser.
          </p>
        )}
        {storage?.persisted === false && (
          <>
            <p className="mt-3 text-xs text-ink-2">
              Tanpa penyimpanan persisten, browser dapat menghapus data analisis saat memori perangkat penuh. Chrome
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

      <DataCard />

      <DiagnosticsCard />

      <Card title="Batasan analisis" icon={<ShieldAlert size={14} aria-hidden />}>
        <ul className="list-disc space-y-1.5 pl-4 text-sm text-ink-2">
          <li>Estimasi 2D dari satu kamera — bukan 3D motion capture atau laboratorium biomekanika.</li>
          <li>Sudut sendi dipengaruhi perspektif kamera.</li>
          <li>Metrik tidak ditampilkan bila data tidak memadai.</li>
          <li>Aplikasi tidak mendiagnosis cedera atau penyakit.</li>
        </ul>
      </Card>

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
