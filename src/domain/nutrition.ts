import type { FoodLog, Recipe } from './schemas';
import { dimensionOf, round, toBase } from './units';

export type NutrientKey = 'proteinG' | 'ironMg' | 'b12Ug';

export const NUTRIENTS: { key: NutrientKey; label: string; unit: string; step: string }[] = [
  { key: 'proteinG', label: 'Protéines', unit: 'g', step: '0.1' },
  { key: 'ironMg', label: 'Fer', unit: 'mg', step: '0.1' },
  { key: 'b12Ug', label: 'Vitamine B12', unit: 'µg', step: '0.01' },
];

export interface NutrientsPer100 {
  per: '100g' | '100ml';
  values: Partial<Record<NutrientKey, number | null>>;
  source: string;
  version?: string | undefined;
}

export type Snapshot = Partial<Record<NutrientKey, number | null>>;

/**
 * Valeurs d'une quantité consommée : valeur × quantité / 100. Une valeur absente, une unité incompatible
 * (volume contre masse sans densité, pièces) ou un aliment sans données donnent « inconnu » (null), jamais zéro.
 */
export function snapshotFor(amount: number, unit: string, nutrients: NutrientsPer100 | undefined): Record<NutrientKey, number | null> {
  const unknown = { proteinG: null, ironMg: null, b12Ug: null } as Record<NutrientKey, number | null>;
  if (!nutrients || !(amount >= 0)) return unknown;
  const dimension = dimensionOf(unit);
  const compatibleUnit = (nutrients.per === '100g' && dimension === 'mass') || (nutrients.per === '100ml' && dimension === 'volume');
  if (!compatibleUnit) return unknown;
  const base = toBase(amount, unit);
  const out = { ...unknown };
  for (const { key } of NUTRIENTS) {
    const v = nutrients.values[key];
    out[key] = v === null || v === undefined ? null : round((v * base) / 100);
  }
  return out;
}

export interface Totals {
  /** Somme des seules valeurs connues ; null si aucune n'est connue. */
  value: Record<NutrientKey, number | null>;
  /** Nombre d'entrées dont la valeur est connue, par nutriment. */
  known: Record<NutrientKey, number>;
  entries: number;
}

export function totalsOf(logs: readonly Pick<FoodLog, 'nutrientSnapshot'>[]): Totals {
  const value = { proteinG: null, ironMg: null, b12Ug: null } as Record<NutrientKey, number | null>;
  const known = { proteinG: 0, ironMg: 0, b12Ug: 0 };
  for (const l of logs) {
    for (const { key } of NUTRIENTS) {
      const v = l.nutrientSnapshot[key];
      if (v === null || v === undefined) continue;
      value[key] = round((value[key] ?? 0) + v);
      known[key] += 1;
    }
  }
  return { value, known, entries: logs.length };
}

/** Phrase de couverture, toujours affichée avec un total : « 3 aliments sur 5 ont une valeur connue ». */
export function coverageText(known: number, entries: number): string {
  if (entries === 0) return 'Aucun aliment noté.';
  if (known === entries) return `Les ${entries} aliments notés ont une valeur connue.`;
  if (known === 0) return `Aucune valeur connue pour les ${entries} aliments notés.`;
  return `${known} aliment${known > 1 ? 's' : ''} sur ${entries} ${known > 1 ? 'ont' : 'a'} une valeur connue : le total est partiel.`;
}

/** Valeurs Open Food Facts (par 100 g ou 100 ml) ; rien si l'unité de référence ne peut pas être déterminée. */
export function offNutrients(
  nutriments: Record<string, unknown> | undefined,
  quantity: string | undefined,
  version: string | undefined,
): NutrientsPer100 | undefined {
  if (!nutriments) return undefined;
  const q = (quantity ?? '').toLowerCase();
  // « 400 g », « 1 l », « 25 cl » : l'unité du conditionnement indique si les valeurs sont par 100 g ou par 100 ml.
  const per: NutrientsPer100['per'] | undefined = /\b\d+([.,]\d+)?\s*(ml|cl|l)\b/.test(q) ? '100ml' : /\b\d+([.,]\d+)?\s*(g|kg)\b/.test(q) ? '100g' : undefined;
  if (!per) return undefined;
  const num = (k: string): number | null => {
    const v = nutriments[k];
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  };
  const protein = num('proteins_100g');
  const iron = num('iron_100g');
  const b12 = num('vitamin-b12_100g');
  const values: Partial<Record<NutrientKey, number | null>> = {
    proteinG: protein,
    // OFF exprime le fer et la B12 en grammes pour 100 g.
    ironMg: iron === null ? null : round(iron * 1000),
    b12Ug: b12 === null ? null : round(b12 * 1_000_000),
  };
  if (Object.values(values).every((v) => v === null)) return undefined;
  return { per, values, source: 'Open Food Facts (ODbL)', ...(version ? { version } : {}) };
}

type RecipeIngredient = Recipe['ingredients'][number];

/**
 * Entrées de journal pour des ingrédients déjà ramenés aux portions mangées. Les ingrédients facultatifs et
 * ceux sans quantité ne sont pas notés (on ne devine pas ce qui a été mangé).
 */
export function logDraftsFor(
  ingredients: readonly RecipeIngredient[],
  nutrientsOf: (i: RecipeIngredient) => NutrientsPer100 | undefined,
  localDate: string,
): Omit<FoodLog, 'id' | 'operationId'>[] {
  const out: Omit<FoodLog, 'id' | 'operationId'>[] = [];
  for (const i of ingredients) {
    if (i.optional || i.quantity === undefined) continue;
    out.push({
      localDate,
      ref: { ...(i.foodId ? { foodId: i.foodId } : {}), ...(i.gtin ? { gtin: i.gtin } : {}), ...(i.customName ? { customName: i.customName } : {}) },
      amount: i.quantity,
      unit: i.unit,
      nutrientSnapshot: snapshotFor(i.quantity, i.unit, nutrientsOf(i)),
    });
  }
  return out;
}
