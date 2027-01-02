import type { Confidence } from '../../modules/streams/monthly'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
/** "3 Jan" */
export const dd = (iso: string) => `${Number(iso.slice(8, 10))} ${SHORT[Number(iso.slice(5, 7)) - 1]}`
export const CONF_TONE: Record<Confidence, string> = { high: 'border-ok/40 text-ok', medium: 'border-warn/40 text-warn', low: 'border-line text-ink-3' }
