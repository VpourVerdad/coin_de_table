import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { effectiveAssessment } from '../../domain/diet/analyze';
import { customNameDiet, foodDiet } from '../../domain/recipes';
import type { Recipe } from '../../domain/schemas';
import { useDb } from '../../db-context';
import { useFoodIndex } from '../../hooks/useFoods';
import { useItemName } from '../../hooks/useItemName';

type Ingredient = Recipe['ingredients'][number];

/** Statut d'un ingrédient : aliment du catalogue, produit scanné (avec ta classification) ou nom libre. */
export function useIngredientDiet() {
  const db = useDb();
  const index = useFoodIndex();
  const nameOf = useItemName();
  const products = useLiveQuery(() => db.products.toArray(), [db]);
  const overrides = useLiveQuery(() => db.dietOverrides.toArray(), [db]);
  const byGtin = useMemo(() => new Map((products ?? []).map((p) => [p.gtin, p])), [products]);
  const overrideByGtin = useMemo(() => new Map((overrides ?? []).map((o) => [o.gtin, o])), [overrides]);
  return (i: Ingredient) => {
    const name = nameOf(i);
    if (i.foodId) {
      const f = index.get(i.foodId);
      return { name, diet: f ? foodDiet(f) : { vegetarian: 'UNKNOWN' as const, vegan: 'UNKNOWN' as const } };
    }
    if (i.gtin) {
      const p = byGtin.get(i.gtin);
      if (!p) return { name, diet: { vegetarian: 'UNKNOWN' as const, vegan: 'UNKNOWN' as const } };
      return { name, diet: effectiveAssessment(p.analysis, overrideByGtin.get(i.gtin)).assessment };
    }
    return { name, diet: customNameDiet(i.customName ?? '') };
  };
}
