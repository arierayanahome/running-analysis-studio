import { Lock, Trash2, Users } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { cleanFamilyName, decodeFamilyCard, FAMILY_MAX_MEMBERS, receiveFamilyCard, removeFamilyMember, type ReceiveOutcome } from '../../modules/family'
import { MemberRow } from './FamilyCards'
import { FamilyShareButton, updateFamily, useFamily } from './FamilyShare'

type Outcome = ReceiveOutcome | 'invalid'

const OUTCOME: Record<Outcome, (name: string) => string> = {
  added: (n) => `${n} ditambahkan ke Keluarga. Kartunya ada di Beranda.`,
  updated: (n) => `Data ${n} diperbarui.`,
  same: (n) => `Data ${n} sudah yang terbaru.`,
  older: (n) => `Tautan ini lebih lama dari data ${n} yang tersimpan — tidak dipakai.`,
  self: () => 'Ini tautan progresmu sendiri. Kirim ke keluarga lewat WhatsApp.',
  full: () => `Keluarga sudah penuh (maks ${FAMILY_MAX_MEMBERS + 1} orang termasuk kamu). Hapus salah satu di bawah, lalu buka tautannya lagi.`,
  invalid: () => 'Tautan tidak valid atau terpotong. Minta dikirim ulang.',
}

/** Tautan masuk: langsung disimpan (membuka tautan = niat), hasilnya ditampilkan. */
function Receive({ raw }: { raw: string }) {
  const card = useMemo(() => decodeFamilyCard(raw), [raw])
  const [res, setRes] = useState<{ outcome: Outcome; name: string; raw: string } | null>(null)
  const done = useRef<string | null>(null)
  useEffect(() => {
    if (!card || done.current === raw) return
    done.current = raw
    void updateFamily((st) => {
      const r = receiveFamilyCard(st, card, Date.now())
      setRes({ outcome: r.outcome, name: card.name, raw })
      return r.state
    })
  }, [raw, card])
  const shown = !card ? { outcome: 'invalid' as Outcome, name: '' } : res?.raw === raw ? res : null
  return <ReceiveResult res={shown} />
}

function ReceiveResult({ res }: { res: { outcome: Outcome; name: string } | null }) {
  if (!res) return null
  const good = res.outcome === 'added' || res.outcome === 'updated' || res.outcome === 'same'
  return (
    <div role="status" className={`rounded-xl border p-3 text-sm ${good ? 'border-ok/40 bg-ok/10 text-ink' : 'border-warn/40 bg-warn/10 text-ink'}`} data-family-outcome={res.outcome}>
      <p>{OUTCOME[res.outcome](res.name)}</p>
      {good && (
        <a href={hrefFor('dashboard')} className="mt-2 inline-block text-[13px] font-semibold text-volt" data-family-home>
          Ke Beranda →
        </a>
      )}
    </div>
  )
}

function NameField({ name }: { name: string }) {
  const [v, setV] = useState(name)
  const clean = cleanFamilyName(v)
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (clean) void updateFamily((st) => (st.me ? { ...st, me: { ...st.me, name: clean } } : st))
      }}
    >
      <label className="min-w-0 flex-1 text-xs text-ink-2">
        Nama panggilan
        <input value={v} maxLength={20} onChange={(e) => setV(e.target.value)} className="mt-1 block h-9 w-full rounded-lg border border-line-strong bg-surface-2 px-3 text-sm text-ink" data-family-rename />
      </label>
      <button type="submit" disabled={!clean || clean === name} className="h-9 shrink-0 rounded-lg border border-line-strong px-3 text-[13px] font-semibold text-ink disabled:opacity-40">
        Simpan
      </button>
    </form>
  )
}

/** #dashboard/family[/RAF1…] — kelola Keluarga & terima tautan (11E). */
export function FamilyPage({ raw }: { raw: string | null }) {
  const fam = useFamily()
  const [confirm, setConfirm] = useState<string | null>(null)
  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow="Beranda"
        title="Keluarga"
        action={
          <a href={hrefFor('dashboard')} className="text-sm text-ink-2">
            ← Beranda
          </a>
        }
      />
      {raw && <Receive raw={raw} />}

      <Card title={`Anggota (${(fam?.members.length ?? 0) + 1}/${FAMILY_MAX_MEMBERS + 1} orang)`} icon={<Users size={14} aria-hidden />}>
        {fam && fam.members.length > 0 ? (
          <ul className="divide-y divide-line" data-family-list>
            {fam.members.map((m) => (
              <MemberRow
                key={m.card.id}
                c={m.card}
                action={
                  confirm === m.card.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirm(null)
                        void updateFamily((st) => removeFamilyMember(st, m.card.id))
                      }}
                      className="h-8 shrink-0 self-center rounded-lg bg-bad px-2.5 text-[13px] font-semibold text-white"
                      data-family-remove-confirm={m.card.id}
                    >
                      Yakin hapus
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirm(m.card.id)} aria-label={`Hapus ${m.card.name}`} className="grid h-8 w-8 shrink-0 place-items-center self-center rounded-lg border border-line-strong text-ink-2" data-family-remove={m.card.id}>
                      <Trash2 size={15} aria-hidden />
                    </button>
                  )
                }
              />
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-ink-2">Belum ada. Minta pasangan/keluarga menekan "Kirim progres saya" di aplikasinya, lalu buka tautan yang dia kirim di HP ini.</p>
        )}
      </Card>

      <Card title="Progres saya">
        <div className="space-y-3">
          {fam?.me && <NameField key={fam.me.name} name={fam.me.name} />}
          <FamilyShareButton />
          <p className="text-[13px] text-ink-2">Kirim ulang kapan saja (mis. setelah import lari) — kartumu di HP mereka ikut diperbarui.</p>
        </div>
      </Card>

      <Card title="Yang dibagikan" icon={<Lock size={14} aria-hidden />}>
        <ul className="list-disc space-y-1 pl-4 text-[13px] text-ink-2" data-family-privacy>
          <li>Dibagikan: nama panggilan, km per bulan (6 bulan), lari per hari minggu ini, streak, VO2max & prediksi 5K (sekarang vs bulan lalu), tanggal lari terakhir.</li>
          <li>Tidak dibagikan: rute/GPS, HR & pace per lari, jurnal, cedera, kesehatan, umur, nama lengkap.</li>
          <li>Tanpa server & tanpa login: tautan dikirim lewat WhatsApp, data disimpan hanya di HP penerima. Data Keluarga tidak ikut file cadangan — cukup kirim ulang tautannya.</li>
        </ul>
      </Card>
    </div>
  )
}
