import type { ShoppingItem } from './schemas';
import { refKey } from './stock';
import { addQuantities, compatible } from './units';

export type ItemInput = Pick<ShoppingItem, 'foodId' | 'gtin' | 'customName' | 'quantity' | 'unit' | 'note'> & { origin: string };

/**
 * Peut-on fusionner `incoming` dans `existing` ? Même référence, et soit deux articles sans quantité,
 * soit deux quantités d'unités compatibles. Sinon les lignes restent séparées.
 */
export function canMerge(existing: ShoppingItem, incoming: ItemInput): boolean {
  if (refKey(existing) !== refKey(incoming)) return false;
  if (existing.quantity === undefined && incoming.quantity === undefined) return true;
  if (existing.quantity === undefined || incoming.quantity === undefined) return false;
  return compatible(existing.unit, incoming.unit);
}

/** Article fusionné : quantités additionnées (unité de l'existant), provenances et notes conservées. */
export function mergeItem(existing: ShoppingItem, incoming: ItemInput): ShoppingItem {
  let quantity = existing.quantity;
  if (existing.quantity !== undefined && incoming.quantity !== undefined) {
    quantity = addQuantities(existing.quantity, existing.unit, incoming.quantity, incoming.unit) ?? existing.quantity;
  }
  const origins = existing.origins.includes(incoming.origin) ? existing.origins : [...existing.origins, incoming.origin];
  const notes = [existing.note, incoming.note].filter((n): n is string => Boolean(n));
  const note = [...new Set(notes)].join(' · ') || undefined;
  const merged: ShoppingItem = { ...existing, origins };
  if (quantity !== undefined) merged.quantity = quantity;
  if (note !== undefined) merged.note = note;
  return merged;
}

export function progress(items: readonly ShoppingItem[]): { done: number; total: number } {
  return { done: items.filter((i) => i.checked).length, total: items.length };
}
