/** 0.11.45: isi lingkaran nama — foto bila ada, selain itu inisial/ikon (`children`). */
import type { ReactNode } from 'react'
import { PROFILE_PHOTO_KEY, validPhoto } from '../../modules/profile'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'

/** undefined = masih dibaca, null = tanpa foto */
export function useProfilePhoto(): string | null | undefined {
  const q = useLiveQuery(async () => {
    const v = await getSetting<unknown>(getDb(), PROFILE_PHOTO_KEY, null)
    return validPhoto(v) ? v : null
  }, [])
  return q.status === 'ready' ? q.data : q.status === 'error' ? null : undefined
}

export function PhotoOr({ photo, children }: { photo: string | null | undefined; children: ReactNode }) {
  if (photo === undefined) return null
  return photo ? <img src={photo} alt="" className="size-full rounded-full object-cover" draggable={false} data-profile-photo /> : children
}
