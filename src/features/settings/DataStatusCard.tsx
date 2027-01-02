import { Database, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Card, CardBare } from '../../components/ui/Card'
import { formatBytes } from '../../lib/format'
import { DAY_MS as DAY } from '../../lib/dates'
import { useToday } from '../../lib/today'
import { LAST_BACKUP_KEY } from '../../modules/backup'
import { getStorageStatus, isInstalledApp, isIos, requestPersistentStorage, type StorageStatus } from '../../modules/pwa/storage'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { DataCard } from '../backup/DataCard'
import { DataHealthCard, loadDataHealth } from './DataHealthCard'

/**
 * 14Y: Setelan › Status data — gabungan banner peringatan, Data & cadangan, Cek kesehatan data & Penyimpanan lokal.
 * Tiap baris bertitik (kuning = perlu tindakan) dengan tombolnya langsung di sebelahnya.
 */
export function DataStatusCard() {
  const today = useToday()
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [requesting, setRequesting] = useState(false)
  const [persistResult, setPersistResult] = useState<'granted' | 'denied' | null>(null)
  const loadStorage = useCallback(async () => setStorage(await getStorageStatus()), [])
  useEffect(() => {
    let alive = true
    void getStorageStatus().then((s) => alive && setStorage(s))
    return () => {
      alive = false
    }
  }, [])
  const q = useLiveQuery(async () => {
    const db = getDb()
    const [at, n, health] = await Promise.all([getSetting<number | null>(db, LAST_BACKUP_KEY, null), db.activities.count(), loadDataHealth(today)])
    const days = at ? Math.floor((Date.now() - at) / DAY) : null
    return { backup: n > 0 && (days === null || days > 14), healthWarn: health.findings.filter((f) => f.level === 'warn' && f.id !== 'backup').length }
  }, [today])
  const b = q.status === 'ready' ? q.data : null
  const persistOff = storage?.persisted === false
  const todo = (b?.backup ? 1 : 0) + (persistOff ? 1 : 0) + (b?.healthWarn ?? 0)

  const onPersist = async () => {
    setRequesting(true)
    const granted = await requestPersistentStorage()
    await loadStorage()
    setPersistResult(granted ? 'granted' : 'denied')
    setRequesting(false)
  }

  return (
    <div id="settings-backup" className="scroll-mt-20" data-settings-status={b ? (todo ? todo : 'ok') : 'loading'}>
      <Card
        title="Status data"
        icon={<ShieldCheck size={14} aria-hidden />}
        action={b && <span className={`text-xs font-medium ${todo ? 'text-warn' : 'text-ok'}`} data-status-head>{todo ? `${todo} perlu tindakan` : 'Semua aman'}</span>}
      >
        <CardBare.Provider value>
          <DataCard />
          <Line warn={persistOff} data-status-row="persist">
            <span className="min-w-0 flex-1">
              Penyimpanan persisten: <b className="font-semibold">{storage === null ? '…' : storage.persisted === true ? 'aktif' : storage.persisted === false ? 'tidak aktif' : 'tidak diketahui'}</b>
              {persistOff && <span className="block text-[11px] text-ink-3">Browser bisa menghapus data diam-diam saat memori penuh{isIos() ? '. Di iPhone, pasang ke Layar Utama supaya lebih aman.' : ' — Chrome tidak menampilkan dialog izin.'}</span>}
            </span>
            {persistOff && (
              <button type="button" disabled={requesting} onClick={() => void onPersist()} className="h-8 shrink-0 rounded-lg border border-line-strong px-3 text-xs font-semibold text-ink disabled:opacity-50" data-persist-request>
                {requesting ? 'Meminta…' : persistResult === 'denied' ? 'Coba lagi' : 'Aktifkan'}
              </button>
            )}
          </Line>
          {persistResult === 'granted' && (
            <p role="status" className="mt-2 rounded-lg bg-ok/10 p-2.5 text-xs text-ok">
              Disetujui. Data analisa tidak akan dihapus otomatis oleh browser.
            </p>
          )}
          {persistOff && persistResult === 'denied' && (
            <p role="status" className="mt-2 rounded-lg bg-warn/10 p-2.5 text-xs text-warn">
              Browser belum menyetujui.{' '}
              {isInstalledApp() ? 'Biasanya disetujui setelah aplikasi dipakai beberapa kali. Coba lagi nanti.' : isIos() ? 'Pasang dulu ke Layar Utama lewat tombol Bagikan di Safari, lalu buka dari ikonnya.' : 'Install aplikasi dulu (Chrome ⋮ → Install app), lalu buka dari ikon di layar utama — permintaan dikirim otomatis.'} Sambil menunggu, gunakan Export JSON sebagai cadangan data.
            </p>
          )}
          <div className="mt-2.5 border-t border-line pt-2.5">
            <DataHealthCard />
          </div>
          <Line warn={null} data-status-row="usage">
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <Database size={13} className="text-ink-3" aria-hidden /> Terpakai di HP ini
            </span>
            <span className="text-xs tabular-nums text-ink-2" data-storage-usage>
              {formatBytes(storage?.usageBytes)} dari {formatBytes(storage?.quotaBytes)}
            </span>
          </Line>
        </CardBare.Provider>
      </Card>
    </div>
  )
}

function Line({ warn, children, ...rest }: { warn: boolean | null; children: React.ReactNode; [k: `data-${string}`]: string }) {
  return (
    <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2.5 text-sm text-ink" {...rest}>
      {warn !== null && <span className={`size-2 shrink-0 rounded-full ${warn ? 'bg-warn' : 'bg-ok'}`} aria-hidden />}
      {children}
    </div>
  )
}
