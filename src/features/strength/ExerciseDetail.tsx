import { EQUIPMENT_LABEL, GROUP_LABEL, type Exercise } from '../../modules/strength'
import { ExercisePose } from './ExercisePose'

const LEVEL = ['', 'Dasar', 'Menengah', 'Lanjut']

/** Isi BottomSheet detail latihan. */
export function ExerciseDetail({ ex }: { ex: Exercise }) {
  const unit = ex.measure === 'seconds' ? 'detik' : 'rep'
  return (
    <div className="space-y-3 text-sm text-ink-2" data-exercise-detail>
      <p className="text-xs text-ink-3">
        {GROUP_LABEL[ex.group]} · {LEVEL[ex.level]} · {ex.needs.length ? ex.needs.map((n) => EQUIPMENT_LABEL[n]).join(', ') : 'tanpa alat'}
        {ex.loadable ? ' · beban opsional (dumbel/plate)' : ''}
      </p>
      <p>
        <b className="text-ink">Otot:</b> {ex.muscles}. {ex.why}
      </p>
      <p>
        <b className="text-ink">Dosis awal:</b> {ex.dose.sets} set × {ex.dose.range[0] === ex.dose.range[1] ? ex.dose.range[0] : `${ex.dose.range[0]}–${ex.dose.range[1]}`} {unit}
        {ex.unilateral ? ' per sisi' : ''}, istirahat ±{ex.dose.restSec} detik.
      </p>
      <ExercisePose exerciseId={ex.id} />
      <Section title="Cara melakukan" items={ex.steps} ordered />
      <Section title="Perhatikan" items={ex.cues} />
      <Section title="Kesalahan umum" items={ex.mistakes} />
      <p>
        <b className="text-ink">Lebih mudah:</b> {ex.easier}
      </p>
      <p>
        <b className="text-ink">Lebih berat:</b> {ex.harder}
      </p>
      <p className="text-xs text-ink-3">Berhenti bila terasa nyeri tajam atau nyeri sendi. Panduan umum, bukan pengganti pelatih/fisioterapis.</p>
    </div>
  )
}

function Section({ title, items, ordered }: { title: string; items: string[]; ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul'
  return (
    <div>
      <p className="font-medium text-ink">{title}</p>
      <List className={`mt-1 space-y-1 pl-4 ${ordered ? 'list-decimal' : 'list-disc'}`}>
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </List>
    </div>
  )
}
