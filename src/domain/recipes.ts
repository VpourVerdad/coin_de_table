import { analyzeDiet } from './diet/analyze';
import type { DietAssessment, Food, Recipe, StockLot, Ternary } from './schemas';
import { isInSeason, statusIn } from './season';
import { groupLots, isExpiringSoon, refKey } from './stock';
import { baseUnit, dimensionOf, round, toBase } from './units';

type Ingredient = Recipe['ingredients'][number];
type DietAxes = Pick<DietAssessment, 'vegetarian' | 'vegan'>;

/* ---------- Portions ---------- */

/** Ingrédients ramenés à `servings` portions (proportionnel ; les quantités absentes restent absentes). */
export function scaleIngredients(recipe: Pick<Recipe, 'servings' | 'ingredients'>, servings: number): Ingredient[] {
  if (!Number.isFinite(servings) || servings <= 0) throw new RangeError('Nombre de portions invalide');
  const factor = servings / recipe.servings;
  return recipe.ingredients.map((i) => (i.quantity === undefined ? i : { ...i, quantity: round(i.quantity * factor) }));
}

/* ---------- Disponibilité par rapport au stock ---------- */

export type Availability =
  | { kind: 'optional' }
  | { kind: 'enough' }
  | { kind: 'partial'; missing: number; unit: string }
  | { kind: 'missing'; missing: number; unit: string }
  /** Du stock existe mais sa quantité est inconnue : on ne conclut pas. */
  | { kind: 'unknown' }
  /** Stock dans une autre dimension (g contre pièces) : pas de conversion sans densité. */
  | { kind: 'incompatible' }
  /** Ingrédient sans quantité (« au goût ») : présent ou non en stock. */
  | { kind: 'unspecified-have' }
  | { kind: 'unspecified-missing' };

export interface IngredientStatus {
  ingredient: Ingredient;
  availability: Availability;
}

/**
 * Compare les besoins au stock. Le stock est consommé virtuellement ligne après ligne :
 * deux lignes (ou deux recettes calculées ensemble) ne comptent jamais deux fois le même stock.
 * Les quantités inconnues ne sont jamais déduites ni inventées.
 */
export function checkAvailability(ingredients: readonly Ingredient[], lots: readonly StockLot[]): IngredientStatus[] {
  const groups = groupLots(lots);
  const remaining = new Map(groups.map((g) => [g.key, g.quantity]));
  const byKey = new Map(groups.map((g) => [g.key, g]));
  const hasAnyStock = (ref: Ingredient): boolean =>
    groups.some((g) => g.key.startsWith(`${refKey(ref)}|`) && (g.quantity > 0 || g.hasUnknownPresent));

  return ingredients.map((ingredient) => {
    if (ingredient.optional) return { ingredient, availability: { kind: 'optional' } };
    if (ingredient.quantity === undefined) {
      return { ingredient, availability: { kind: hasAnyStock(ingredient) ? 'unspecified-have' : 'unspecified-missing' } };
    }
    const dimension = dimensionOf(ingredient.unit);
    const key = `${refKey(ingredient)}|${dimension}`;
    const need = toBase(ingredient.quantity, ingredient.unit);
    const group = byKey.get(key);
    const unit = baseUnit(dimension);
    if (!group) {
      return { ingredient, availability: hasAnyStock(ingredient) ? { kind: 'incompatible' } : { kind: 'missing', missing: need, unit } };
    }
    const have = remaining.get(key) ?? 0;
    if (have >= need) {
      remaining.set(key, round(have - need));
      return { ingredient, availability: { kind: 'enough' } };
    }
    if (group.hasUnknownPresent) return { ingredient, availability: { kind: 'unknown' } };
    remaining.set(key, 0);
    const missing = round(need - have);
    return { ingredient, availability: have > 0 ? { kind: 'partial', missing, unit } : { kind: 'missing', missing, unit } };
  });
}

export interface ShoppingSuggestion {
  ingredient: Ingredient;
  /** Quantité à acheter (unité de base) ; absente si l'ingrédient n'a pas de quantité. */
  quantity?: number;
  unit: string;
  /** Cochée par défaut dans l'aperçu : un besoin certain ; décochée si on ne peut pas conclure. */
  suggested: boolean;
}

/** Articles proposés à l'ajout aux courses (aperçu + confirmation côté interface). */
export function shoppingSuggestions(statuses: readonly IngredientStatus[]): ShoppingSuggestion[] {
  const out: ShoppingSuggestion[] = [];
  for (const { ingredient, availability: a } of statuses) {
    if (a.kind === 'partial' || a.kind === 'missing') out.push({ ingredient, quantity: a.missing, unit: a.unit, suggested: true });
    else if (a.kind === 'unspecified-missing') out.push({ ingredient, unit: ingredient.unit, suggested: true });
    else if (a.kind === 'unknown' || a.kind === 'incompatible')
      out.push({ ingredient, ...(ingredient.quantity !== undefined ? { quantity: toBase(ingredient.quantity, ingredient.unit) } : {}), unit: ingredient.quantity !== undefined ? baseUnit(dimensionOf(ingredient.unit)) : ingredient.unit, suggested: false });
  }
  return out;
}

export function canCookNow(statuses: readonly IngredientStatus[]): boolean {
  return statuses.every((s) => ['optional', 'enough', 'unspecified-have', 'unknown'].includes(s.availability.kind));
}

/* ---------- Statut végétarien / vegan ---------- */

const PLANT_CATEGORIES = new Set(['legumes', 'fruits', 'graines', 'epices', 'aromates', 'legumineuses', 'cereales', 'champignons', 'proteines-vegetales']);
const PLANT_BASED_IDS = /^(tofu|tempeh|seitan|levure-maltee|lait-vegetal|creme-vegetale|yaourt-vegetal|fromage-vegetal|mayonnaise-vegetale|bouillon-vegetal|edamame|haricot-soja|spiruline|puree-d-oleagineux|agar-agar|fecule-de-mais|bicarbonate|levure-chimique|huile-|vinaigre-de-cidre)/;
const ANIMAL_DAIRY_EGG = new Set(['lait', 'yaourt', 'fromage-frais', 'creme-fraiche', 'oeuf', 'miel']);
const RENNET_CHEESES = new Set(['fromage-a-pate-molle', 'fromage-a-pate-pressee', 'fromage-a-pate-persillee']);

const ok = (vegetarian: Ternary, vegan: Ternary): DietAxes => ({ vegetarian, vegan });

/**
 * Statut d'un aliment du catalogue : sa fiche si elle en a une, sinon une règle simple par catégorie
 * (aliment brut d'origine végétale). Les produits transformés (sauces, sucre, confiture, pesto…) restent « à vérifier ».
 */
export function foodDiet(food: Pick<Food, 'id' | 'category' | 'diet'>): DietAxes {
  if (food.diet) return food.diet;
  if (ANIMAL_DAIRY_EGG.has(food.id)) return ok('YES', 'NO');
  if (RENNET_CHEESES.has(food.id)) return ok('UNKNOWN', 'NO');
  if (PLANT_CATEGORIES.has(food.category) || PLANT_BASED_IDS.test(food.id)) return ok('YES', 'YES');
  return ok('UNKNOWN', 'UNKNOWN');
}

/** Statut d'un nom libre : les règles de dictionnaire seulement ; sans correspondance, « à vérifier ». */
export function customNameDiet(name: string): DietAxes {
  const a = analyzeDiet({ ingredientsText: name });
  return ok(a.vegetarian, a.vegan);
}

function combine(values: readonly Ternary[]): Ternary {
  if (values.includes('NO')) return 'NO';
  return values.length > 0 && values.every((v) => v === 'YES') ? 'YES' : 'UNKNOWN';
}

export interface RecipeDiet extends DietAxes {
  /** Noms des ingrédients dont le statut n'est pas certain (pour l'expliquer). */
  uncertain: string[];
}

/**
 * Statut calculé : un ingrédient NON suffit pour NON ; OUI exige tous les ingrédients OUI.
 * Les ingrédients facultatifs comptent aussi (choix prudent).
 */
export function recipeDiet(
  recipe: Pick<Recipe, 'ingredients'>,
  resolve: (i: Ingredient) => { diet: DietAxes; name: string },
): RecipeDiet {
  const rows = recipe.ingredients.map((i) => resolve(i));
  let vegetarian = combine(rows.map((r) => r.diet.vegetarian));
  let vegan = combine(rows.map((r) => r.diet.vegan));
  if (vegetarian === 'NO') vegan = 'NO';
  if (vegan === 'YES') vegetarian = 'YES';
  const uncertain = rows.filter((r) => r.diet.vegetarian === 'UNKNOWN' || r.diet.vegan === 'UNKNOWN').map((r) => r.name);
  return { vegetarian, vegan, uncertain };
}

/* ---------- Filtres, saison, anti-gaspi ---------- */

export function totalMinutes(r: Pick<Recipe, 'prepMinutes' | 'cookMinutes'>): number {
  return r.prepMinutes + r.cookMinutes;
}

/** « De saison » : au moins un aliment du catalogue et aucun d'entre eux hors saison ce mois-ci. */
export function isSeasonalRecipe(recipe: Pick<Recipe, 'ingredients'>, foods: ReadonlyMap<string, Pick<Food, 'seasonByMonth'>>, month: number): boolean {
  const known = recipe.ingredients.filter((i) => !i.optional && i.foodId && foods.has(i.foodId));
  if (known.length === 0) return false;
  let seasonal = 0;
  for (const i of known) {
    const f = foods.get(i.foodId as string) as Pick<Food, 'seasonByMonth'>;
    const status = statusIn(f, month);
    if (status === 'out') return false;
    if (isInSeason(status)) seasonal += 1;
  }
  return seasonal > 0;
}

export interface WasteMatch {
  recipeId: string;
  /** Références de stock proches de leur date utilisées par la recette. */
  refs: string[];
}

/**
 * Recettes utilisant des stocks proches de leur date (DLC / DDM dans `days` jours ou dépassée),
 * les plus concernées d'abord. Une date n'est jamais une garantie de consommabilité.
 */
export function wasteSuggestions(recipes: readonly Recipe[], lots: readonly StockLot[], today: string, days = 3): WasteMatch[] {
  const soon = new Map<string, true>();
  for (const l of lots) if (l.present && isExpiringSoon(l, today, days)) soon.set(refKey(l), true);
  if (soon.size === 0) return [];
  const out: WasteMatch[] = [];
  for (const r of recipes) {
    const refs = [...new Set(r.ingredients.filter((i) => !i.optional && soon.has(refKey(i))).map((i) => refKey(i)))];
    if (refs.length > 0) out.push({ recipeId: r.id, refs });
  }
  return out.sort((a, b) => b.refs.length - a.refs.length);
}

export function formatMinutes(total: number): string {
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

/**
 * Statut affiché et utilisé par les filtres : la déclaration de l'utilisateur prime, axe par axe,
 * quand elle n'est pas « à vérifier » ; le statut calculé reste visible à côté.
 */
export function effectiveRecipeDiet(computed: DietAxes, declared?: DietAxes): DietAxes {
  if (!declared) return computed;
  let vegetarian = declared.vegetarian !== 'UNKNOWN' ? declared.vegetarian : computed.vegetarian;
  let vegan = declared.vegan !== 'UNKNOWN' ? declared.vegan : computed.vegan;
  if (vegetarian === 'NO') vegan = 'NO';
  if (vegan === 'YES') vegetarian = 'YES';
  return { vegetarian, vegan };
}
