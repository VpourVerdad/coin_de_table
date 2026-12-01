import { useFoodIndex } from './useFoods';

/** Nom d'affichage d'une référence (aliment du catalogue, produit ou nom libre). */
export function useItemName(): (ref: { foodId?: string; gtin?: string; customName?: string }) => string {
  const index = useFoodIndex();
  return (ref) => (ref.foodId ? (index.get(ref.foodId)?.name ?? ref.foodId) : (ref.customName ?? ref.gtin ?? 'Article'));
}
