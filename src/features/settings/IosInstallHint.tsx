import { Share } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { isInstalledApp, isIos } from '../../modules/pwa/storage'

/** 0.11.47: cara pasang di iPhone — hanya di Safari/iOS yang belum terpasang. Data tab dan ikon layar utama terpisah, jadi pasang dulu baru import. */
export function IosInstallHint() {
  if (!isIos() || isInstalledApp()) return null
  return (
    <div data-ios-install>
      <Card title="Pasang dulu di iPhone" icon={<Share size={14} aria-hidden />}>
        <ol className="list-decimal space-y-1 pl-4 text-sm text-ink-2">
          <li>Buka halaman ini di Safari.</li>
          <li>
            Ketuk <b className="text-ink">Bagikan</b> (kotak dengan panah ke atas).
          </li>
          <li>
            Pilih <b className="text-ink">Tambah ke Layar Utama</b>, lalu <b className="text-ink">Tambah</b>.
          </li>
          <li>Buka Run Studio dari ikonnya, baru isi data.</li>
        </ol>
        <p className="mt-2 text-xs text-ink-3">Data di Safari tidak ikut pindah ke aplikasi yang dipasang, dan Safari bisa menghapusnya bila lama tidak dibuka.</p>
      </Card>
    </div>
  )
}
