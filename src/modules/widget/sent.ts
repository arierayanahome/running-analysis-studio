/**
 * Kapan ringkasan terakhir dikirim ke widget Android "Progres Lari" (Phase 10V).
 *
 * Widget tidak bisa membaca data aplikasi, jadi app hanya bisa MENGINGATKAN bila ada lari yang di-import setelah
 * pengiriman terakhir. Disimpan di setelan perangkat ini saja (tidak ikut file cadangan): pengingat baru muncul
 * setelah pengguna pernah mengirim ke widget, supaya yang tidak memakai widget tidak terganggu.
 */
export const WIDGET_SENT_KEY = 'widgetSent'

export interface WidgetSent {
  /** epoch ms saat terkirim (menu Bagikan selesai atau teks disalin) */
  at: number
}

export function validWidgetSent(v: unknown): v is WidgetSent {
  return typeof v === 'object' && v !== null && typeof (v as { at?: unknown }).at === 'number' && Number.isFinite((v as { at: number }).at)
}

type RunImport = { distanceKm: number | null; importedAt: number }

/** Jumlah lari yang di-import setelah pengiriman terakhir. 0 bila belum pernah mengirim (tidak ada pengingat). */
export function runsSinceSent(sent: unknown, runs: readonly RunImport[]): number {
  if (!validWidgetSent(sent)) return 0
  return runs.filter((a) => (a.distanceKm ?? 0) > 0 && a.importedAt > sent.at).length
}
