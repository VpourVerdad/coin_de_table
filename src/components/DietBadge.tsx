import { Check, CircleHelp, X } from 'lucide-react';
import { presentDiet, type DietLabelId } from '../domain/diet/analyze';
import type { DietAssessment } from '../domain/schemas';

const ICON: Record<DietLabelId, typeof Check> = {
  vegan: Check,
  vegetarian: Check,
  'non-vegetarian': X,
  'vegetarian-check-vegan': CircleHelp,
  'non-vegan-check-vegetarian': CircleHelp,
  check: CircleHelp,
};

/** Statut en six états : texte + icône + couleur (jamais la couleur seule). */
export function DietBadge({ assessment, large }: { assessment: Pick<DietAssessment, 'vegetarian' | 'vegan'>; large?: boolean }) {
  const { id, label } = presentDiet(assessment);
  const Icon = ICON[id];
  return (
    <span className={`diet diet--${id}${large ? ' diet--large' : ''}`}>
      <Icon size={large ? 22 : 16} aria-hidden="true" />
      {label}
    </span>
  );
}
