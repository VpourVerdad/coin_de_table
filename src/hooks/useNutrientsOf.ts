import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useDb } from '../db-context';
import type { NutrientsPer100 } from '../domain/nutrition';
import { useFoodIndex } from './useFoods';
import { useSettings } from './useSettings';

type Ref = { foodId?: string; gtin?: string; customName?: string };

/**
 * Valeurs pour 100 g / 100 ml d'une référence : tes valeurs d'abord, puis celles de la fiche de l'aliment,
 * ou celles d'Open Food Facts pour un produit scanné. Aucune valeur n'est inventée : sinon `undefined`.
 */
export function useNutrientsOf(): (ref: Ref) => NutrientsPer100 | undefined {
  const db = useDb();
  const settings = useSettings();
  const foods = useFoodIndex();
  const products = useLiveQuery(() => db.products.toArray(), [db]);
  const byGtin = useMemo(() => new Map((products ?? []).map((p) => [p.gtin, p])), [products]);
  return (ref) => {
    if (ref.foodId) return settings?.foodNutrients?.[ref.foodId] ?? foods.get(ref.foodId)?.nutrients;
    if (ref.gtin) return byGtin.get(ref.gtin)?.nutrients;
    return undefined;
  };
}
