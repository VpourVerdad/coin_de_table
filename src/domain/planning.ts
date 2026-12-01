import { checkAvailability, scaleIngredients } from './recipes';
import type { MealPlan, Recipe, ShoppingItem, StockLot } from './schemas';
import { refKey } from './stock';
import { baseUnit, dimensionOf, round, toBase } from './units';

type Ingredient = Recipe['ingredients'][number];

/* ---------- Dates locales (AAAA-MM-JJ, sans fuseau : arithmétique en UTC pour éviter tout décalage d'heure d'été) ---------- */

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Lundi de la semaine contenant `date`. */
export function weekStart(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = dimanche
  return addDays(date, -((day + 6) % 7));
}

export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function formatDay(date: string): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T00:00:00Z`));
}

export const SLOTS: { id: MealPlan['slot']; label: string }[] = [
  { id: 'petit-dejeuner', label: 'Petit déjeuner' },
  { id: 'dejeuner', label: 'Déjeuner' },
  { id: 'diner', label: 'Dîner' },
  { id: 'collation', label: 'Collation' },
];

/* ---------- Besoins d'une période ---------- */

/** Ingrédients des repas planifiés non encore mangés, ramenés au nombre de portions de chaque repas. */
export function planNeeds(plans: readonly MealPlan[], recipes: ReadonlyMap<string, Recipe>): { ingredient: Ingredient; title: string }[] {
  const out: { ingredient: Ingredient; title: string }[] = [];
  for (const p of plans) {
    if (p.eatenAt || !p.recipeId) continue;
    const r = recipes.get(p.recipeId);
    if (!r) continue;
    for (const ingredient of scaleIngredients(r, p.servings)) out.push({ ingredient, title: r.title });
  }
  return out;
}

export interface ShoppingLine {
  key: string;
  ref: { foodId?: string; gtin?: string; customName?: string };
  /** Besoin non couvert par le stock, en unité de base ; absent si aucune quantité n'est connue. */
  need?: number;
  unit: string;
  /** Déjà présent sur la liste de courses active (non coché), même référence et même dimension. */
  onList: number;
  /** Quantité à ajouter : besoin moins ce qui est déjà sur la liste, jamais négative. */
  add?: number;
  /** Cochée par défaut : un besoin certain ; décochée si le stock ne permet pas de conclure. */
  suggested: boolean;
  /** Rien à faire : déjà couvert par la liste. */
  covered: boolean;
  recipes: string[];
}

/**
 * Courses nécessaires pour une période : agrège les besoins de tous les repas, soustrait le stock connu
 * UNE seule fois (partagé entre les recettes), ne déduit jamais une quantité inconnue, puis retire ce qui
 * est déjà sur la liste active pour éviter les doublons. Rien n'est écrit : c'est un aperçu.
 */
export function shoppingPreview(
  plans: readonly MealPlan[],
  recipes: ReadonlyMap<string, Recipe>,
  lots: readonly StockLot[],
  listItems: readonly ShoppingItem[],
): ShoppingLine[] {
  const needs = planNeeds(plans, recipes);
  const statuses = checkAvailability(needs.map((n) => n.ingredient), lots);
  const titleOf = new Map(needs.map((n) => [n.ingredient.id, n.title]));
  const lines = new Map<string, ShoppingLine>();

  for (const { ingredient, availability: a } of statuses) {
    let quantity: number | undefined;
    let suggested = true;
    if (a.kind === 'partial' || a.kind === 'missing') quantity = a.missing;
    else if (a.kind === 'unspecified-missing') quantity = undefined;
    else if (a.kind === 'unknown' || a.kind === 'incompatible') {
      suggested = false;
      if (ingredient.quantity !== undefined) quantity = toBase(ingredient.quantity, ingredient.unit);
    } else continue; // couvert par le stock, facultatif ou présent sans quantité demandée

    const dimension = dimensionOf(ingredient.unit);
    const unit = quantity !== undefined ? baseUnit(dimension) : ingredient.unit;
    const key = `${refKey(ingredient)}|${quantity !== undefined ? dimension : 'none-qty'}`;
    const existing = lines.get(key);
    const title = titleOf.get(ingredient.id) ?? '';
    if (existing) {
      if (quantity !== undefined) existing.need = round((existing.need ?? 0) + quantity);
      existing.suggested = existing.suggested && suggested;
      if (title && !existing.recipes.includes(title)) existing.recipes.push(title);
      continue;
    }
    lines.set(key, {
      key,
      ref: { ...(ingredient.foodId ? { foodId: ingredient.foodId } : {}), ...(ingredient.gtin ? { gtin: ingredient.gtin } : {}), ...(ingredient.customName ? { customName: ingredient.customName } : {}) },
      ...(quantity !== undefined ? { need: quantity } : {}),
      unit,
      onList: 0,
      suggested,
      covered: false,
      recipes: title ? [title] : [],
    });
  }

  const open = listItems.filter((i) => !i.checked);
  return [...lines.values()].map((l) => {
    const same = open.filter((i) => refKey(i) === refKey(l.ref));
    if (l.need === undefined) {
      // Sans quantité : présent sur la liste (quelle que soit la quantité) = déjà couvert.
      return { ...l, covered: same.length > 0 };
    }
    const dimension = dimensionOf(l.unit);
    const onList = round(
      same
        .filter((i) => dimensionOf(i.unit) === dimension && i.quantity !== undefined)
        .reduce((sum, i) => sum + toBase(i.quantity as number, i.unit), 0),
    );
    const add = round(Math.max(0, l.need - onList));
    return { ...l, onList, add, covered: add === 0 };
  });
}
