import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useDb } from '../db-context';
import { useFoodIndex } from './useFoods';

/** Nom d'affichage d'une référence (aliment du catalogue, produit scanné ou nom libre). */
export function useItemName(): (ref: { foodId?: string; gtin?: string; customName?: string }) => string {
  const index = useFoodIndex();
  const db = useDb();
  const products = useLiveQuery(() => db.products.toArray(), [db]);
  const byGtin = useMemo(() => new Map((products ?? []).map((p) => [p.gtin, p.name])), [products]);
  return (ref) =>
    ref.foodId ? (index.get(ref.foodId)?.name ?? ref.foodId) : ref.gtin ? (byGtin.get(ref.gtin) ?? `Produit ${ref.gtin}`) : (ref.customName ?? 'Article');
}
