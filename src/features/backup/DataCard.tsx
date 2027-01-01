import { Download, HardDriveDownload, Share2, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { coachStore } from '../coach/store'
import { backupJsonFile, backupToFile, BackupError, buildBackup, canShareFiles, clearAllData, importBackup, LAST_BACKUP_VIA_KEY, lastBackupText, MAX_BACKUP_BYTES, oversizeNote, shareFile, validBackupVia, TABLE_LABEL, TABLES, type BackupFile, type BackupVia, type ImportReport } from '../../modules/backup'
import { formatBytes } from '../../lib/format'
import { AI_TOTAL_APPROX_BYTES } from '../../modules/pose/assets'
import { ai } from '../ai/aiStore'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'
import { clearActivities } from '../../modules/activities'
import { LAST_BACKUP_KEY } from '../../modules/backup'

async function readLast() {
  const db = getDb()
  const [at, via] = await Promise.all([getSetting<number | null>(db, LAST_BACKUP_KEY, null), getSetting<unknown>(db, LAST_BACKUP_VIA_KEY, null)])
  return { at, via, now: Date.now() }
}


/** Export / Import JSON & hapus semua data lokal (Setelan). */
export function DataCard() {
  const [landmarks, setLandmarks] = useState(false)
  const [busy, setBusy] = useState<'export' | 'import' | 'share' | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null)
  const [report, setReport] = useState<ImportReport | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const [canShare] = useState(() => canShareFiles(typeof navigator === 'undefined' ? undefined : navigator))
  /** file siap dibagikan ulang (izin ketukan kedaluwarsa saat file besar dibuat) */
  const [pending, setPending] = useState<{ file: File; data: BackupFile } | null>(null)
  const [last, setLast] = useState<{ at: number | null; via: unknown; now: number } | null>(null)

  const loadLast = useCallback(async () => setLast(await readLast()), [])
  useEffect(() => {
    let alive = true
    void readLast().then((v) => alive && setLast(v))
    return () => {
      alive = false
    }
  }, [])

  const summary = (data: BackupFile, size: number) => {
    const c = data.counts
    return `${c.sessions} sesi, ${c.analysisResults} metrik, ${c.performanceJournal} jurnal, ${c.activities} lari, ${c.strengthSessions} sesi strength, ${c.trainingPlans} program, ${c.activityStreams} rekaman detail lari, ${c.checkins} check-in, ${c.crossSessions} badminton, ${c.shoes} sepatu${c.checkups ? `, ${c.checkups} medical checkup` : ''}${c.parq ? `, ${c.parq} PAR-Q+` : ''}${c.injuries ? `, ${c.injuries} catatan cedera` : ''}${c.checkups || c.parq || c.injuries ? ' (data kesehatan — bagikan dengan hati-hati)' : ''}${landmarks ? `, ${c.landmarks} frame landmark` : ''} (${(size / 1024).toFixed(0)} KB). Video tidak ikut.`
  }

  /** file di atas batas impor tidak dihitung sebagai cadangan (tidak bisa dipulihkan) */
  const markDone = async (via: BackupVia, size: number) => {
    if (size > MAX_BACKUP_BYTES) return
    const db = getDb()
    await setSetting(db, LAST_BACKUP_KEY, Date.now())
    await setSetting(db, LAST_BACKUP_VIA_KEY, via)
    await loadLast()
  }

  const download = (file: File) => {
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const prepare = async () => {
    const data = await buildBackup(getDb(), { landmarks })
    return { data, file: backupToFile(data) }
  }

  const onExport = async () => {
    setBusy('export')
    setMsg(null)
    setReport(null)
    setPending(null)
    try {
      const { data } = await prepare()
      const file = backupJsonFile(data)
      download(file)
      await markDone('download', file.size)
      const big = oversizeNote(file.size, landmarks)
      setMsg(big ? { tone: 'bad', text: big } : { tone: 'ok', text: `Cadangan diunduh: ${summary(data, file.size)}` })
    } catch (e) {
      setMsg({ tone: 'bad', text: e instanceof Error ? e.message : 'Export gagal.' })
    } finally {
      setBusy(null)
    }
  }

  const doShare = async (file: File, data: BackupFile) => {
    const r = await shareFile(navigator, file)
    if (r === 'shared') {
      setPending(null)
      await markDone('share', file.size)
      const big = oversizeNote(file.size, landmarks)
      setMsg(big ? { tone: 'bad', text: big } : { tone: 'ok', text: `Cadangan dibagikan: ${summary(data, file.size)} Pastikan memilih Drive (atau tujuan aman lain) lalu tekan Simpan/Upload di sana.` })
    } else if (r === 'cancelled') {
      setPending(null)
      setMsg({ tone: 'bad', text: 'Menu share ditutup — cadangan belum disimpan ke mana pun.' })
    } else if (r === 'needs-tap') {
      setPending({ file, data })
      setMsg({ tone: 'ok', text: 'File cadangan siap. Tekan "Bagikan sekarang" untuk membuka menu share.' })
    } else {
      setPending(null)
      download(backupJsonFile(data))
      await markDone('download', file.size)
      const big = oversizeNote(file.size, landmarks)
      setMsg(big ? { tone: 'bad', text: big } : { tone: 'ok', text: `Menu share tidak tersedia, cadangan diunduh: ${summary(data, file.size)} Unggah file dari folder Download ke Drive secara manual.` })
    }
  }

  const onShare = async () => {
    setBusy('share')
    setMsg(null)
    setReport(null)
    try {
      if (pending) await doShare(pending.file, pending.data)
      else {
        const { data, file } = await prepare()
        await doShare(file, data)
      }
    } catch (e) {
      setMsg({ tone: 'bad', text: e instanceof Error ? e.message : 'Gagal membuat cadangan.' })
    } finally {
      setBusy(null)
    }
  }

  const onImport = async (file: File | undefined) => {
    if (!file) return
    setBusy('import')
    setMsg(null)
    setReport(null)
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new BackupError('File terlalu besar (> 200 MB).')
      const r = await importBackup(getDb(), await file.text())
      setReport(r)
    } catch (e) {
      setMsg({ tone: 'bad', text: e instanceof BackupError ? e.message : `Import gagal, tidak ada data yang berubah. ${e instanceof Error ? e.message : ''}` })
    } finally {
      setBusy(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <Card title="Data & cadangan" icon={<HardDriveDownload size={14} aria-hidden />}>
      <p className="flex items-start gap-2 text-sm text-ink">
        <Dot warn={!last?.at || (last ? last.now - last.at > 14 * 86_400_000 : false)} />
        <span>
          <span data-last-backup={last ? (last.at ? (validBackupVia(last.via) ? last.via : 'unknown') : 'never') : 'loading'}>{last ? lastBackupText(last.at, last.via, last.now) : 'Memeriksa cadangan…'}</span>
          <span className="block text-[11px] text-ink-3">Sesi, metrik, jurnal, riwayat lari (termasuk rekaman detail GPX), strength, program, check-in & badminton → 1 file JSON. Video tidak pernah ikut. Simpan file di tempat aman.</span>
        </span>
      </p>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        {canShare && (
          <button
            type="button"
            data-share-backup={pending ? 'ready' : 'idle'}
            disabled={busy !== null}
            onClick={() => void onShare()}
            className="col-span-2 inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-semibold text-volt-ink disabled:opacity-60"
          >
            <Share2 size={16} aria-hidden /> {busy === 'share' ? 'Menyiapkan…' : pending ? 'Bagikan sekarang' : 'Simpan ke Drive / bagikan'}
          </button>
        )}
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void onExport()}
          className={
            canShare
              ? 'inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface-2 text-sm font-medium text-ink disabled:opacity-60'
              : 'inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-medium text-volt-ink disabled:opacity-60'
          }
        >
          <Download size={16} aria-hidden /> {busy === 'export' ? 'Membuat…' : 'Export JSON'}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => fileRef.current?.click()}
          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface-2 text-sm font-medium text-ink disabled:opacity-60"
        >
          <Upload size={16} aria-hidden /> {busy === 'import' ? 'Mengimpor…' : 'Import JSON'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json,text/plain,.txt"
          data-testid="import-input"
          className="hidden"
          onChange={(e) => void onImport(e.target.files?.[0])}
        />
      </div>
      <details className="group mt-2 rounded-xl border border-line px-3 py-2" data-export-options>
        <summary className="flex cursor-pointer list-none items-center gap-2 text-xs text-ink-2 [&::-webkit-details-marker]:hidden">
          <span className="transition-transform group-open:rotate-90">▸</span> Opsi export
          <span className="ml-auto text-ink-3">{landmarks ? 'dengan landmark per frame' : 'tanpa landmark per frame'}</span>
        </summary>
        <label className="mt-2 flex items-start gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={landmarks} onChange={(e) => setLandmarks(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-volt)]" data-export-landmarks />
          <span>
            Sertakan landmark per frame <span className="text-ink-3">(file jauh lebih besar; tidak perlu untuk laporan & grafik)</span>
          </span>
        </label>
      </details>
      <p data-restore-hint className="mt-2 text-xs text-ink-3">
        {canShare ? 'Pulihkan: Import JSON → di pemilih file, buka Drive lalu pilih file cadangan.' : 'Menu share file tidak tersedia di browser ini — pakai Export JSON lalu unggah file ke Drive secara manual.'}
      </p>
      {msg && (
        <p role="status" data-backup-msg={msg.tone} className={msg.tone === 'ok' ? 'mt-3 rounded-lg bg-ok/10 p-3 text-xs text-ok' : 'mt-3 rounded-lg bg-bad/10 p-3 text-xs text-bad'}>
          {msg.text}
        </p>
      )}
      {report && (
        <div role="status" data-import-report className="mt-3 rounded-lg bg-surface-2 p-3 text-xs">
          <p className="mb-1.5 font-medium text-ink">Import selesai</p>
          <table className="w-full text-ink-2">
            <thead>
              <tr className="text-left text-ink-3">
                <th className="font-normal" />
                <th className="text-right font-normal">Ditambah</th>
                <th className="text-right font-normal">Sudah ada</th>
                <th className="text-right font-normal">Dilewati</th>
              </tr>
            </thead>
            <tbody>
              {TABLES.map((t) => (
                <tr key={t} data-row={t}>
                  <td>{TABLE_LABEL[t]}</td>
                  <td className="text-right tabular-nums text-ink">{report.added[t]}</td>
                  <td className="text-right tabular-nums">{report.skipped[t]}</td>
                  <td className="text-right tabular-nums">{report.invalid[t]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1.5 text-ink-3">Data yang sudah ada tidak ditimpa. "Dilewati" = baris rusak atau tanpa sesi.</p>
          {report.physio && (
            <p className="mt-1 text-ink-3" data-import-physio={report.physio}>
              Profil HR & VO2max: {report.physio === 'added' ? 'dipulihkan' : 'sudah ada di perangkat, tidak ditimpa'}.
            </p>
          )}
        </div>
      )}
    </Card>
  )
}

function Dot({ warn }: { warn: boolean }) {
  return <span className={`mt-1.5 size-2 shrink-0 rounded-full ${warn ? 'bg-warn' : 'bg-ok'}`} aria-hidden />
}

/** 14Y: hapus data — dipisah dari tombol Export, dilipat di bawah Setelan. Konfirmasi tetap sama. */
export function DataDangerZone() {
  const [msg, setMsg] = useState<string | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const closeClear = useCallback(() => setClearOpen(false), [])
  return (
    <div data-danger-zone>
      <ClearRuns onDone={setMsg} />
      <button type="button" onClick={() => setClearOpen(true)} className="inline-flex items-center gap-1.5 text-sm text-bad">
        <Trash2 size={15} aria-hidden /> Hapus semua data lokal
      </button>
      <p className="mt-1.5 text-[11px] text-ink-3">Export dulu bila ingin menyimpan cadangan. Model AI bisa ikut dihapus atau tetap terpasang.</p>
      {msg && (
        <p role="status" className="mt-3 rounded-lg bg-ok/10 p-3 text-xs text-ok">
          {msg}
        </p>
      )}
      {clearOpen && <ClearSheet onClose={closeClear} onDone={setMsg} />}
    </div>
  )
}

/** 14U: dulu tombol "Hapus semua" di bawah daftar Riwayat lari — kini di sini, jauh dari daftar. */
function ClearRuns({ onDone }: { onDone: (text: string) => void }) {
  const q = useLiveQuery(() => getDb().activities.count(), [])
  const n = q.status === 'ready' ? q.data : 0
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  if (n === 0) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mb-2 flex items-center gap-1.5 text-sm text-ink-2" data-clear-runs>
        <Trash2 size={15} aria-hidden /> Hapus riwayat lari saja ({n})
      </button>
      <BottomSheet open={open} title="Hapus semua riwayat lari?" onClose={close}>
        <p className="text-sm text-ink-2">Semua lari hasil import dihapus dari HP ini, termasuk rekaman detail serta jenis lari, sepatu, dan suhu yang dicatat per lari. Import ulang tidak mengembalikan isian itu (kecuali dari file cadangan). Jurnal, sesi analisa video, dan file asli tidak tersentuh; jurnal disambungkan lagi ke larinya bila tanggalnya cocok dengan tepat satu lari.</p>
        <button
          type="button"
          onClick={() =>
            void clearActivities(getDb()).then(() => {
              close()
              onDone(`${n} lari dihapus.`)
            })
          }
          className="mt-4 w-full rounded-lg bg-bad px-3 py-2.5 text-sm font-semibold text-white"
        >
          Hapus {n} lari
        </button>
      </BottomSheet>
    </>
  )
}

function ClearSheet({ onClose, onDone }: { onClose: () => void; onDone: (text: string) => void }) {
  const [typed, setTyped] = useState('')
  const [model, setModel] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ok = typed.trim() === 'HAPUS'
  const run = async () => {
    setBusy(true)
    try {
      await clearAllData(getDb())
      coachStore.clearAll()
      if (model) await ai.remove()
      onDone(model ? 'Semua data lokal & model AI dihapus.' : 'Semua data lokal dihapus. Model AI tetap terpasang.')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menghapus.')
      setBusy(false)
    }
  }
  return (
    <BottomSheet open title="Hapus semua data lokal?" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-ink-2">
          Seluruh sesi, metrik, landmark, laporan, catatan, jurnal, riwayat lari & rekaman detail, sesi strength, program latihan, hasil medical checkup, PAR-Q+, riwayat cedera, setelan tampilan, serta kunci API, riwayat &amp; memori Tanya AI dihapus permanen dari perangkat ini. Tidak bisa dibatalkan —
          export dulu bila ingin menyimpan cadangan.
        </p>
        <label className="flex items-start gap-2 text-ink-2">
          <input type="checkbox" checked={model} onChange={(e) => setModel(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-bad)]" />
          <span>
            Hapus juga model AI <span className="text-ink-3">(±{formatBytes(AI_TOTAL_APPROX_BYTES)}; perlu dipasang ulang dengan internet)</span>
          </span>
        </label>
        <div>
          <label htmlFor="confirm-clear" className="text-xs text-ink-2">
            Ketik <b className="text-ink">HAPUS</b> untuk konfirmasi
          </label>
          <input
            id="confirm-clear"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            className="mt-1 h-11 w-full rounded-xl border border-line bg-surface-2 px-3 text-ink"
          />
        </div>
        {error && (
          <p role="alert" className="text-bad">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-xl border border-line text-ink-2">
            Batal
          </button>
          <button type="button" disabled={!ok || busy} onClick={() => void run()} className="h-11 flex-1 rounded-xl bg-bad font-medium text-white disabled:opacity-40">
            {busy ? 'Menghapus…' : 'Hapus semua'}
          </button>
        </div>
      </div>
    </BottomSheet>
  )
}
