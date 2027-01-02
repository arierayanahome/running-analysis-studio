import { Brain, CheckCircle2, Eye, KeyRound, Loader2, MessageCircle, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { cn } from '../../lib/cn'
import { keyShapeError, maskKey, MODELS } from '../../modules/coach'
import { useOnlineStatus } from '../../modules/pwa/useOnlineStatus'
import { CoachError, testKey } from './client'
import { DataPreviewSheet } from './DataPreviewSheet'
import { MEMORY_COST, MEMORY_SENT, MemoryConsent } from './MemoryConsent'
import { MemorySheet } from './MemorySheet'
import { coachStore, useCoach } from './store'

const SENT = ['Ringkasan km mingguan & 20 lari terakhir (jarak, waktu, pace, HR, cadence, jenis lari)', 'Split per km (pace, HR, cadence, naik) dari 5 rekaman lari terbaru, serta split & waktu per zona HR dari lari yang sedang Anda bahas — tanpa rute GPS', 'Beban latihan, check-in 14 hari (tidur, RHR, HRV, lelah, skor nyeri)', 'Rencana sampai akhir minggu depan, jadwal lomba, target & prediksi waktu (per lomba dan 5K/10K/21K/42K)', 'Sesi strength & badminton 28 hari (lama, RPE, HR, kalori, training load) dan tanggal rencana badminton', 'Angka fisiologis: VDOT & pace latihan, VO2max (dari HR & dari jam), HR maks & istirahat, LTHR, zona HR']
const NOT_SENT = ['Video & hasil analisa video', 'Rute/koordinat GPS', 'Nama Anda & nama aktivitas', 'Umur, tanggal lahir & jenis kelamin', 'Catatan bebas check-in, jurnal, strength & badminton', 'Data Battle (milik orang lain)', 'Data medis']

/** Setelan › Tanya AI (9G): opsional, mati secara bawaan, kunci API milik sendiri hanya di HP ini. */
export function CoachSettingsCard() {
  const { settings, hasKey, ready } = useCoach()
  const online = useOnlineStatus()
  const [consenting, setConsenting] = useState(false)
  const [agree, setAgree] = useState(false)
  const [keyInput, setKeyInput] = useState('')
  const [keyErr, setKeyErr] = useState<string | null>(null)
  const [test, setTest] = useState<{ s: 'idle' | 'busy' | 'ok' | 'bad'; msg?: string }>({ s: 'idle' })
  const [preview, setPreview] = useState(false)
  const [memOpen, setMemOpen] = useState(false)
  const [memAsk, setMemAsk] = useState(false)
  const [confirmKeyDel, setConfirmKeyDel] = useState(false)
  const key = coachStore.apiKey()

  const toggle = () => {
    if (settings.enabled) return coachStore.setSettings({ enabled: false })
    if (settings.consentAt === null) return setConsenting(true)
    coachStore.setSettings({ enabled: true })
  }
  const saveKey = () => {
    const err = keyShapeError(keyInput)
    setKeyErr(err)
    if (err) return
    coachStore.setKey(keyInput)
    setKeyInput('')
    setTest({ s: 'idle' })
  }
  const runTest = async () => {
    if (!key) return
    setTest({ s: 'busy' })
    try {
      await testKey(key, settings.model)
      setTest({ s: 'ok', msg: 'Kunci valid dan model tersedia.' })
    } catch (e) {
      setTest({ s: 'bad', msg: e instanceof CoachError ? e.message : 'Gagal mengecek kunci.' })
    }
  }

  const badge = ready ? <StatusBadge tone="ok">Aktif</StatusBadge> : settings.enabled ? <StatusBadge tone="warn">Perlu kunci</StatusBadge> : <StatusBadge tone="none">Mati</StatusBadge>

  return (
    <Card title="Tanya AI" icon={<MessageCircle size={14} aria-hidden />} action={badge}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-ink-2">Ngobrol dengan Claude tentang data latihan. Opsional, butuh internet dan kunci API Anthropic milik sendiri (biaya ditanggung pemilik kunci).</p>
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          aria-label="Nyalakan Tanya AI"
          onClick={toggle}
          data-coach-toggle={settings.enabled ? 'on' : 'off'}
          className={cn('relative mt-0.5 h-7 w-12 shrink-0 rounded-full border transition-colors', settings.enabled ? 'border-volt bg-volt' : 'border-line-strong bg-surface-2')}
        >
          <span className={cn('absolute top-0.5 size-5.5 rounded-full bg-white shadow transition-all', settings.enabled ? 'left-[1.45rem]' : 'left-0.5')} />
        </button>
      </div>

      {consenting && (
        <div className="mt-3 space-y-2 rounded-xl border border-volt/40 bg-volt/5 p-3 text-xs" data-coach-consent>
          <p className="font-medium text-ink">Sebelum menyalakan</p>
          <p className="text-ink-2">Setiap kali Anda menekan Kirim, pertanyaan dan ringkasan angka di bawah dikirim langsung dari HP ini ke server Anthropic (tanpa server aplikasi).</p>
          <div>
            <p className="font-medium text-ok">Dikirim</p>
            <ul className="list-disc pl-4 text-ink-2">{[...SENT, ...MEMORY_SENT].map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
          <div>
            <p className="font-medium text-bad">Tidak pernah dikirim</p>
            <ul className="list-disc pl-4 text-ink-2">{NOT_SENT.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
          <p className="text-ink-2">Perkiraan biaya: Opus 5.6 ±$0,02 per pertanyaan (±Rp 350), ditagih ke akun pemilik kunci. {MEMORY_COST} Memori AI bisa dimatikan di Setelan. Jawaban AI bisa keliru dan bukan diagnosis medis.</p>
          <button type="button" onClick={() => setPreview(true)} className="inline-flex items-center gap-1 font-medium text-volt">
            <Eye size={12} aria-hidden /> Lihat data yang akan dikirim
          </button>
          <label className="flex items-start gap-2 text-ink">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" data-coach-agree-check />
            Saya mengerti dan setuju data di atas dikirim saat saya bertanya.
          </label>
          <div className="flex gap-3">
            <button
              type="button"
              disabled={!agree}
              onClick={() => {
                coachStore.setSettings({ enabled: true, consentAt: Date.now(), memory: true, memoryAsked: true })
                setConsenting(false)
              }}
              className="rounded-lg bg-volt px-3 py-2 font-medium text-volt-ink disabled:opacity-40"
              data-coach-agree
            >
              Setuju &amp; nyalakan
            </button>
            <button type="button" onClick={() => setConsenting(false)} className="px-2 font-medium text-ink-2">
              Batal
            </button>
          </div>
        </div>
      )}

      {settings.enabled && (
        <div className="mt-3 space-y-3 border-t border-line pt-3 text-sm">
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-2">
              <KeyRound size={12} aria-hidden /> Kunci API Anthropic
            </p>
            {hasKey && key ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <code className="rounded bg-surface-2 px-1.5 py-0.5 text-ink" data-coach-key-mask>
                    {maskKey(key)}
                  </code>
                  <button type="button" disabled={!online || test.s === 'busy'} onClick={() => void runTest()} className="inline-flex items-center gap-1 font-medium text-volt disabled:opacity-40" data-coach-test>
                    {test.s === 'busy' && <Loader2 size={12} className="animate-spin" aria-hidden />} Tes kunci
                  </button>
                  {confirmKeyDel ? (
                    <>
                      <button type="button" onClick={() => { coachStore.setKey(null); setConfirmKeyDel(false); setTest({ s: 'idle' }) }} className="font-medium text-bad" data-coach-key-delete-yes>
                        Ya, hapus kunci
                      </button>
                      <button type="button" onClick={() => setConfirmKeyDel(false)} className="font-medium text-ink-2">
                        Batal
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmKeyDel(true)} className="inline-flex items-center gap-1 font-medium text-ink-2" data-coach-key-delete>
                      <Trash2 size={12} aria-hidden /> Hapus kunci
                    </button>
                  )}
                </div>
                {(test.s === 'ok' || test.s === 'bad') && (
                  <p role="status" className={cn('flex items-center gap-1 text-xs', test.s === 'ok' ? 'text-ok' : 'text-bad')} data-coach-test-result={test.s}>
                    {test.s === 'ok' && <CheckCircle2 size={12} aria-hidden />}
                    {test.msg}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex gap-2">
                  <input
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={keyInput}
                    onChange={(e) => setKeyInput(e.target.value)}
                    placeholder="sk-ant-…"
                    aria-label="Kunci API Anthropic"
                    className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-sm text-ink"
                    data-coach-key-input
                  />
                  <button type="button" onClick={saveKey} className="rounded-lg bg-volt px-3 text-sm font-medium text-volt-ink" data-coach-key-save>
                    Simpan
                  </button>
                </div>
                {keyErr && (
                  <p role="alert" className="text-xs text-bad" data-coach-key-error>
                    {keyErr}
                  </p>
                )}
                <p className="text-[11px] text-ink-3">Buat kunci di console.anthropic.com › API Keys (perlu saldo/kredit API, terpisah dari langganan claude.ai).</p>
              </div>
            )}
            <p className="mt-1 text-[11px] text-ink-3">Kunci hanya disimpan di HP ini: tidak ikut file cadangan, bagikan backup, atau log diagnostik.</p>
          </div>

          <div>
            <p className="mb-1 text-xs font-medium text-ink-2">Model</p>
            <div role="radiogroup" aria-label="Model AI" className="grid grid-cols-3 gap-1.5" data-coach-models>
              {MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={settings.model === m.id}
                  onClick={() => coachStore.setSettings({ model: m.id })}
                  data-coach-model={m.id}
                  className={cn('rounded-xl border px-1.5 py-2 text-center', settings.model === m.id ? 'border-volt bg-volt/10 text-ink' : 'border-line text-ink-2')}
                >
                  <span className="block text-xs font-medium">{m.label}</span>
                  <span className="block text-[10px] text-ink-3">{m.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
                <Brain size={12} aria-hidden /> Memori AI
              </p>
              <button
                type="button"
                role="switch"
                aria-checked={settings.memory === true}
                aria-label="Nyalakan Memori AI"
                onClick={() => (settings.memory ? coachStore.setSettings({ memory: false, memoryAsked: true }) : setMemAsk(true))}
                data-memory-toggle={settings.memory ? 'on' : 'off'}
                className={cn('relative h-7 w-12 shrink-0 rounded-full border transition-colors', settings.memory ? 'border-volt bg-volt' : 'border-line-strong bg-surface-2')}
              >
                <span className={cn('absolute top-0.5 size-5.5 rounded-full bg-white shadow transition-all', settings.memory ? 'left-[1.45rem]' : 'left-0.5')} />
              </button>
            </div>
            <p className="text-[11px] text-ink-3">AI mengingat hal penting dari obrolan dan bisa membuka seluruh riwayat latihan. Bila dimatikan, catatan tetap tersimpan di HP tetapi tidak dikirim.</p>
            <button type="button" onClick={() => setMemOpen(true)} className="mt-1 min-h-11 text-xs font-medium text-volt" data-memory-open>
              Lihat &amp; ubah catatan
            </button>
            {memAsk && !settings.memory && <MemoryConsent onLater={() => setMemAsk(false)} />}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button type="button" onClick={() => setPreview(true)} className="inline-flex items-center gap-1 font-medium text-ink-2" data-coach-preview-open>
              <Eye size={12} aria-hidden /> Lihat data yang dikirim
            </button>
            {ready && (
              <a href={hrefFor('coach')} className="inline-flex items-center gap-1 font-medium text-volt" data-coach-open>
                <MessageCircle size={12} aria-hidden /> Buka Tanya AI
              </a>
            )}
          </div>
        </div>
      )}
      <DataPreviewSheet open={preview} onClose={() => setPreview(false)} />
      <MemorySheet open={memOpen} onClose={() => setMemOpen(false)} />
    </Card>
  )
}
