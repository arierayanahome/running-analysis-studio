import { Send } from 'lucide-react'
import { useState } from 'react'
import { buildFamilyCard, cleanFamilyName, EMPTY_FAMILY, FAMILY_KEY, familyLink, familyShareText, newFamilyId, validFamily, type FamilyCard, type FamilyState } from '../../modules/family'
import { PROFILE_NAME_KEY } from '../../modules/profile'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'
import { shareText, type TextShareOutcome } from '../../modules/widget'
import { useHomeData } from '../home/useHomeData'
import { useWidgetLine } from '../widget/SendToWidget'

/** Setelan Keluarga (selalu bentuk aman). null = masih dibaca. */
export function useFamily(): FamilyState | null {
  const q = useLiveQuery(async () => validFamily(await getSetting<unknown>(getDb(), FAMILY_KEY, null)), [])
  return q.status === 'ready' ? q.data : q.status === 'error' ? EMPTY_FAMILY : null
}

/** Baca–ubah–tulis setelan Keluarga dari data terbaru di DB. */
export async function updateFamily(fn: (s: FamilyState) => FamilyState): Promise<void> {
  const db = getDb()
  const cur = validFamily(await getSetting<unknown>(db, FAMILY_KEY, null))
  await setSetting(db, FAMILY_KEY, fn(cur))
}

/** Kartu saya, dihitung langsung dari data di HP (dipakai untuk kirim & pratinjau di Beranda). */
export function useMyFamilyCard(): FamilyCard | null {
  const fam = useFamily()
  const { s } = useWidgetLine()
  const { q } = useHomeData()
  const last = q.status === 'ready' ? q.data.home.lastRunDate : null
  if (!s || !fam) return null
  return buildFamilyCard(s, fam.me ?? { id: 'Saya000000', name: 'Saya' }, last)
}

const MSG: Record<TextShareOutcome, string> = {
  shared: 'Terkirim. Penerima cukup membuka tautannya — kartumu muncul di Beranda mereka.',
  cancelled: 'Dibatalkan.',
  copied: 'Menu Bagikan tidak tersedia — pesan + tautan disalin. Tempel di WhatsApp.',
  failed: 'Gagal membuka menu Bagikan atau menyalin.',
}

/**
 * "Kirim progres saya" (11E). Pertama kali: minta nama panggilan (bawaan: kata pertama nama di Setelan).
 * Menu Bagikan dibuka langsung dari tap (butuh aktivasi pengguna), baru setelah itu setelan disimpan.
 */
/** `pill` (Paket S): tombol garis kecil untuk baris Keluarga di Beranda — aksi sesekali, bukan tombol kuning besar. */
export function FamilyShareButton({ compact = false, label = 'Kirim progres saya', pill = false }: { compact?: boolean; label?: string; pill?: boolean }) {
  const fam = useFamily()
  const { s } = useWidgetLine()
  const { q } = useHomeData()
  const last = q.status === 'ready' ? q.data.home.lastRunDate : null
  const profile = useLiveQuery(() => getSetting<string>(getDb(), PROFILE_NAME_KEY, ''), [])
  const [asking, setAsking] = useState(false)
  const [name, setName] = useState<string | null>(null)
  const [out, setOut] = useState<TextShareOutcome | null>(null)
  const ready = !!s && !!fam

  const send = (meName: string) => {
    if (!s || !fam) return
    const me = { id: fam.me?.id ?? newFamilyId(), name: meName }
    const card = buildFamilyCard(s, me, last)
    const link = familyLink(window.location.href, card)
    const p = shareText(navigator, familyShareText(card, link))
    void updateFamily((st) => ({ ...st, me }))
    void p.then(setOut)
  }
  const onClick = () => {
    if (!fam) return
    if (fam.me) send(fam.me.name)
    else {
      setAsking(true)
      if (name === null) setName(cleanFamilyName((profile.status === 'ready' ? profile.data : '').split(' ')[0] ?? ''))
    }
  }
  const h = compact ? 'h-9 text-[13px]' : 'h-10 text-sm'

  if (asking && !fam?.me) {
    const v = cleanFamilyName(name ?? '')
    return (
      <form
        className={pill ? 'basis-full space-y-1.5' : 'space-y-1.5'}
        onSubmit={(e) => {
          e.preventDefault()
          if (v) {
            setAsking(false)
            send(v)
          }
        }}
      >
        <label className="block text-xs text-ink-2" htmlFor="family-name">
          Nama panggilan yang dilihat keluarga
        </label>
        <div className="flex gap-2">
          <input
            id="family-name"
            value={name ?? ''}
            maxLength={20}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            placeholder="mis. Ayah"
            className={`min-w-0 flex-1 rounded-lg border border-line-strong bg-surface-2 px-3 text-ink ${h}`}
            data-family-name
          />
          <button type="submit" disabled={!v || !ready} className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-volt px-3 font-semibold text-volt-ink disabled:opacity-50 ${h}`} data-family-send>
            <Send size={14} aria-hidden /> Kirim
          </button>
        </div>
      </form>
    )
  }
  if (pill)
    return (
      <>
        <button type="button" disabled={!ready} onClick={onClick} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-[13px] font-semibold text-ink disabled:opacity-50" data-family-send data-family-pill>
          <Send size={13} aria-hidden /> Kirim
        </button>
        {out && (
          <p className={`basis-full text-xs ${out === 'failed' ? 'text-warn' : 'text-ink-2'}`} data-family-msg={out}>
            {MSG[out]}
          </p>
        )}
      </>
    )
  return (
    <div className="space-y-1.5">
      <button type="button" disabled={!ready} onClick={onClick} className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-volt font-semibold text-volt-ink disabled:opacity-50 ${h}`} data-family-send>
        <Send size={compact ? 14 : 15} aria-hidden /> {ready ? label : 'Menyiapkan ringkasan…'}
      </button>
      {out && (
        <p className={`text-xs ${out === 'failed' ? 'text-warn' : 'text-ink-2'}`} data-family-msg={out}>
          {MSG[out]}
        </p>
      )}
    </div>
  )
}

/** Setelah import lari baru: kirim update ke keluarga dengan satu tap (hanya bila sudah pernah berbagi). */
export function ImportFamilySend() {
  const fam = useFamily()
  if (!fam?.me || fam.members.length === 0) return null
  return (
    <div className="mt-2 border-t border-line pt-2" data-import-family>
      <p className="mb-1.5 text-xs text-ink-2">Kabari keluarga progres terbarumu:</p>
      <FamilyShareButton compact label="Kirim update ke keluarga" />
    </div>
  )
}
