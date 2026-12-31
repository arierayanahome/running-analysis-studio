/**
 * Paket J: satu sumber untuk hitungan tanggal "yyyy-mm-dd". Semua dihitung di UTC (tanpa jam/zona), jadi
 * tidak bergeser oleh zona waktu perangkat. Tanggal lokal "hari ini" tetap dari lib/today (zona aplikasi).
 */
export const DAY_MS = 86_400_000

/** "yyyy-mm-dd" → epoch ms tengah malam UTC. */
export const dayMs = (iso: string): number => Date.parse(`${iso}T00:00:00Z`)

/** epoch ms → "yyyy-mm-dd" (UTC). */
export const isoOfMs = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** Geser n hari (boleh negatif). */
export const addDays = (iso: string, n: number): string => isoOfMs(dayMs(iso) + n * DAY_MS)

/** Jumlah hari dari a ke b (b − a). */
export const daysBetween = (a: string, b: string): number => Math.round((dayMs(b) - dayMs(a)) / DAY_MS)

/** Urutan hari dalam minggu Senin–Minggu: 0 = Senin … 6 = Minggu. Satu-satunya tempat rumus ini (audit 31 Des, 0.11.28). */
export const weekdayOf = (iso: string): number => (new Date(dayMs(iso)).getUTCDay() + 6) % 7

/** Senin minggu itu (minggu Senin–Minggu). */
export const mondayOf = (iso: string): string => addDays(iso, -weekdayOf(iso))
