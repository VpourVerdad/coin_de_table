import { useId } from 'react';
import type { Food } from '../domain/schemas';
import { normalizeText } from '../domain/season';

export interface PickedRef {
  foodId?: string;
  customName?: string;
}

/** Résout un texte saisi : aliment du catalogue si le nom correspond exactement, sinon nom libre. */
export function resolveRef(text: string, foods: readonly Food[]): PickedRef | null {
  const clean = text.trim();
  if (!clean) return null;
  const n = normalizeText(clean);
  const match = foods.find((f) => normalizeText(f.name) === n);
  return match ? { foodId: match.id } : { customName: clean };
}

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  foods: readonly Food[];
}

/** Champ de saisie avec suggestions du catalogue (liste native, accessible et hors ligne). */
export function ItemPicker({ label, value, onChange, foods }: Props) {
  const listId = useId();
  return (
    <label className="field">
      <span>{label}</span>
      <input list={listId} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
      <datalist id={listId}>
        {foods.map((f) => (
          <option key={f.id} value={f.name} />
        ))}
      </datalist>
    </label>
  );
}
