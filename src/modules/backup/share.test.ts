import { beforeAll, describe, expect, it } from 'vitest'
import { _setOffsetForTest } from '../../lib/tz'
import { backupToFile, canShareFiles, lastBackupText, MAX_BACKUP_BYTES, oversizeNote, shareFile, validBackupVia, type ShareNav } from './share'
import type { BackupFile } from './backup'

const data = { app: 'running-analysis-studio', format: 1, dbVersion: 9, exportedAt: '2026-12-18T00:00:00.000Z', includesLandmarks: false, counts: {}, data: {} } as unknown as BackupFile
const err = (name: string) => Object.assign(new Error(name), { name })
const nav = (share: ShareNav['share'], can = true): ShareNav => ({ share, canShare: () => can })


// tes lama memakai jam lokal perangkat (zona 'Ikuti HP'); zona tetap diuji di tz.test.ts
beforeAll(() => _setOffsetForTest(null))
describe('9C share cadangan', () => {
  it('file .txt (Chrome Android menolak .json) bernama tanggal lokal, isi = cadangan JSON', async () => {
    const f = backupToFile(data, new Date(2026, 11, 18, 23, 30))
    expect(f.name).toBe('road-to-40-backup-2026-12-18.txt')
    expect(f.type).toBe('text/plain')
    expect(JSON.parse(await f.text()).dbVersion).toBe(9)
  })
  it('deteksi dukungan share file', () => {
    expect(canShareFiles(undefined)).toBe(false)
    expect(canShareFiles({})).toBe(false)
    expect(canShareFiles(nav(async () => {}, false))).toBe(false)
    expect(canShareFiles(nav(async () => {}))).toBe(true)
    expect(canShareFiles({ share: async () => {}, canShare: () => { throw new Error('x') } })).toBe(false)
  })
  it('hasil share: berhasil, batal, perlu ketuk ulang, gagal, tidak didukung', async () => {
    const f = backupToFile(data)
    let got: ShareData | null = null
    expect(await shareFile(nav(async (d) => { got = d }), f)).toBe('shared')
    expect((got as unknown as ShareData).files?.[0]).toBe(f)
    expect(await shareFile(nav(async () => { throw err('AbortError') }), f)).toBe('cancelled')
    expect(await shareFile(nav(async () => { throw err('NotAllowedError') }), f)).toBe('needs-tap')
    expect(await shareFile(nav(async () => { throw err('DataError') }), f)).toBe('failed')
    expect(await shareFile(nav(async () => {}, false), f)).toBe('unsupported')
    expect(await shareFile(undefined, f)).toBe('unsupported')
  })
  it('teks cadangan terakhir jujur soal "dibagikan"', () => {
    const now = new Date(2026, 11, 18, 12).getTime()
    expect(lastBackupText(null, null, now)).toMatch(/Belum pernah/)
    expect(lastBackupText(now - 3_600_000, 'share', now)).toMatch(/hari ini.*menu share.*cek/)
    expect(lastBackupText(now - 86_400_000, 'download', now)).toMatch(/kemarin.*diunduh/)
    expect(lastBackupText(now - 5 * 86_400_000, 'x', now)).toMatch(/5 hari lalu \(dibuat\)/)
    expect(validBackupVia('share')).toBe(true)
    expect(validBackupVia('drive')).toBe(false)
  })
})

describe('audit 31 Des nomor 7 (0.11.28): ekspor di atas batas impor', () => {
  it('≤ 200 MB aman; di atasnya ada peringatan + saran sesuai landmark', () => {
    expect(oversizeNote(MAX_BACKUP_BYTES, false)).toBeNull()
    const big = oversizeNote(MAX_BACKUP_BYTES + 1, true)!
    expect(big).toMatch(/201 MB melebihi batas Import 200 MB/)
    expect(big).toMatch(/Matikan "Sertakan landmark per frame"/)
    expect(oversizeNote(250 * 1024 * 1024, false)).toMatch(/jangan hapus data di HP/)
  })
})
