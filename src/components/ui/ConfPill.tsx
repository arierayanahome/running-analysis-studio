import { CONFIDENCE_LABEL } from '../../modules/streams/monthly'
import { CONF_TONE } from './confTone'

export function ConfPill({ c }: { c: keyof typeof CONF_TONE }) {
  return <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] ${CONF_TONE[c]}`}>{CONFIDENCE_LABEL[c]}</span>
}
