import { z } from 'zod';
import { toLocalDate } from '../../domain/dates';
import { recipe as recipeSchema, type Recipe, type StockLot } from '../../domain/schemas';
import { applyDelta, refKey, StockError } from '../../domain/stock';
import { baseUnit, convert, dimensionOf, round, toBase } from '../../domain/units';
import { buildSeedRecipes, SEED_RECIPES_VERSION } from '../seed/recipes';
import type { CoinDeTableDb } from '../db';
import { getSettings, updateSettings } from './settings';
import { newOperation, writeMovement } from './stock';

export type RecipeInput = Omit<Recipe, 'id' | 'updatedAt'> & { id?: string };

/** Enregistre (création ou modification) après validation Zod. */
export async function saveRecipe(db: CoinDeTableDb, input: RecipeInput, now = new Date()): Promise<Recipe> {
  const recipe = recipeSchema.parse({ ...input, id: input.id ?? crypto.randomUUID(), updatedAt: now.toISOString() });
  await db.recipes.put(recipe);
  return recipe;
}

export async function toggleFavoriteRecipe(db: CoinDeTableDb, id: string): Promise<boolean> {
  return db.transaction('rw', db.recipes, async () => {
    const r = await db.recipes.get(id);
    if (!r) throw new Error('Recette introuvable');
    await db.recipes.update(id, { favorite: !r.favorite });
    return !r.favorite;
  });
}

export async function duplicateRecipe(db: CoinDeTableDb, id: string, now = new Date()): Promise<Recipe> {
  const r = await db.recipes.get(id);
  if (!r) throw new Error('Recette introuvable');
  const copy: Recipe = {
    ...r,
    id: crypto.randomUUID(),
    title: `${r.title} (copie)`,
    favorite: false,
    ingredients: r.ingredients.map((i) => ({ ...i, id: crypto.randomUUID() })),
    steps: [...r.steps],
    tags: [...r.tags],
    updatedAt: now.toISOString(),
  };
  await db.recipes.add(copy);
  return copy;
}

export class RecipeInUseError extends Error {}

/**
 * Supprime une recette. Si elle figure au planning, la suppression demande une confirmation explicite
 * (`confirmInUse`) : les repas planifiés gardent alors leur titre (instantané) et perdent le lien.
 */
export async function deleteRecipe(db: CoinDeTableDb, id: string, opts: { confirmInUse?: boolean } = {}): Promise<void> {
  await db.transaction('rw', db.recipes, db.mealPlans, db.media, async () => {
    const r = await db.recipes.get(id);
    if (!r) return;
    const plans = await db.mealPlans.where('recipeId').equals(id).toArray();
    if (plans.length > 0) {
      if (!opts.confirmInUse) throw new RecipeInUseError(`Cette recette est planifiée ${plans.length} fois.`);
      for (const p of plans) {
        const { recipeId: _removed, ...rest } = p;
        void _removed;
        await db.mealPlans.put({ ...rest, title: p.title ?? r.title });
      }
    }
    await db.recipes.delete(id);
    if (r.imageId) await db.media.delete(r.imageId);
  });
}

/** Charge les recettes d'exemple une seule fois par version : une recette supprimée ne revient pas. */
export async function ensureSeedRecipes(db: CoinDeTableDb, now = new Date()): Promise<boolean> {
  if ((await getSettings(db)).seedRecipesVersion === SEED_RECIPES_VERSION) return false;
  await db.transaction('rw', db.recipes, db.settings, async () => {
    await db.recipes.bulkAdd(buildSeedRecipes(now));
    await updateSettings(db, { seedRecipesVersion: SEED_RECIPES_VERSION });
  });
  return true;
}

/* ---------- Import / export JSON (pas de scraping) ---------- */

const RECIPES_FORMAT = 'coin-de-table-recettes';
const envelope = z.object({ format: z.literal(RECIPES_FORMAT), version: z.literal(1), recipes: z.array(z.unknown()) });

export function exportRecipesJson(recipes: readonly Recipe[], now = new Date()): string {
  // Les photos (table media) ne sont pas exportées : on retire leur référence.
  const plain = recipes.map(({ imageId: _photo, ...r }) => (void _photo, r));
  return JSON.stringify({ format: RECIPES_FORMAT, version: 1, exportedAt: now.toISOString(), recipes: plain }, null, 2);
}

export type ImportResult = { ok: true; recipes: Recipe[]; ignored: number } | { ok: false; error: string };

/** Valide un fichier d'import sans rien écrire (aperçu). Les identifiants sont régénérés. */
export function parseRecipesImport(text: string, now = new Date()): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Ce fichier n’est pas un JSON lisible.' };
  }
  const env = envelope.safeParse(data);
  if (!env.success) return { ok: false, error: 'Ce fichier n’est pas un export de recettes Coin de Table.' };
  const recipes: Recipe[] = [];
  let ignored = 0;
  for (const raw of env.data.recipes) {
    const parsed = recipeSchema.safeParse(raw);
    if (!parsed.success) {
      ignored += 1;
      continue;
    }
    // La photo (table media) n'est pas incluse dans l'export JSON : on retire sa référence.
    const { imageId: _photo, ...r } = parsed.data;
    void _photo;
    recipes.push({
      ...r,
      id: crypto.randomUUID(),
      ingredients: r.ingredients.map((i) => ({ ...i, id: crypto.randomUUID() })),
      favorite: false,
      updatedAt: now.toISOString(),
    });
  }
  if (recipes.length === 0) return { ok: false, error: ignored > 0 ? 'Aucune recette valide dans ce fichier.' : 'Ce fichier ne contient aucune recette.' };
  return { ok: true, recipes, ignored };
}

export async function importRecipes(db: CoinDeTableDb, recipes: readonly Recipe[]): Promise<number> {
  await db.recipes.bulkAdd([...recipes]);
  return recipes.length;
}

/* ---------- « J'ai cuisiné » : consommation atomique et annulation ---------- */

export interface CookUse {
  ref: { foodId?: string; gtin?: string; customName?: string };
  quantity: number;
  unit: string;
}

export interface Shortage {
  ref: CookUse['ref'];
  /** Manque, en unité de base (g, ml, pièce). */
  missing: number;
  unit: string;
}

export type CookResult =
  | { status: 'done'; operationId: string; shortages: Shortage[]; unknownRefs: CookUse['ref'][] }
  | { status: 'insufficient'; shortages: Shortage[] };

function ordered(lots: StockLot[]): StockLot[] {
  // Les dates les plus proches d'abord (sans date en dernier), puis l'achat le plus ancien.
  return [...lots].sort((a, b) => (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999') || (a.acquiredAt ?? '').localeCompare(b.acquiredAt ?? ''));
}

/**
 * Déduit du stock les quantités réellement utilisées, en une seule transaction.
 * Jamais de stock négatif : si une quantité dépasse le stock connu, rien n'est modifié
 * (`insufficient`) sauf si l'utilisateur accepte (`allowPartial`) de ne déduire que ce qui existe.
 * Les lots à quantité inconnue ne sont jamais décrémentés (mode présent / absent).
 */
export async function cookRecipe(
  db: CoinDeTableDb,
  recipe: Pick<Recipe, 'id' | 'title'>,
  uses: readonly CookUse[],
  opts: { servings: number; allowPartial?: boolean; log?: boolean; operationId?: string; now?: Date } = { servings: 1 },
): Promise<CookResult> {
  const now = opts.now ?? new Date();
  const operationId = opts.operationId ?? crypto.randomUUID();
  return db.transaction('rw', [db.stockLots, db.stockMovements, db.operations, db.foodLogs], async () => {
    if (await db.operations.get(operationId)) throw new StockError('Cette cuisson est déjà enregistrée.');
    const lots = await db.stockLots.toArray();
    const shortages: Shortage[] = [];
    const unknownRefs: CookUse['ref'][] = [];
    const plan: { lot: StockLot; delta: number }[] = [];
    // Quantité encore disponible par lot pendant la planification (plusieurs lignes peuvent viser le même lot).
    const left = new Map(lots.map((l) => [l.id, l.quantity]));

    for (const use of uses) {
      if (!(use.quantity > 0)) continue;
      const dimension = dimensionOf(use.unit);
      const key = `${refKey(use.ref)}|${dimension}`;
      const candidates = ordered(lots.filter((l) => `${refKey(l)}|${dimensionOf(l.unit)}` === key));
      if (candidates.some((l) => l.quantity === null && l.present)) unknownRefs.push(use.ref);
      let need = toBase(use.quantity, use.unit);
      for (const lot of candidates) {
        if (need <= 0) break;
        const remaining = left.get(lot.id) ?? null;
        if (remaining === null || remaining <= 0) continue;
        const available = toBase(remaining, lot.unit);
        const take = Math.min(need, available);
        const inLotUnit = convert(take, baseUnit(dimension), lot.unit);
        if (inLotUnit === null) continue;
        plan.push({ lot, delta: -inLotUnit });
        left.set(lot.id, round(remaining - inLotUnit));
        need = round(need - take);
      }
      // Un lot « présent » de quantité inconnue ne permet pas de conclure à un manque.
      if (need > 0 && !candidates.some((l) => l.quantity === null && l.present)) {
        shortages.push({ ref: use.ref, missing: need, unit: baseUnit(dimension) });
      }
    }
    if (shortages.length > 0 && !opts.allowPartial) return { status: 'insufficient', shortages };

    await newOperation(db, `cuisine:${recipe.id}`, operationId, now.toISOString());
    // Un même lot peut être utilisé par plusieurs lignes : on cumule sur l'état courant.
    const current = new Map(lots.map((l) => [l.id, l]));
    for (const { lot, delta } of plan) {
      const latest = current.get(lot.id) as StockLot;
      const next = applyDelta(latest, delta);
      await writeMovement(db, latest, next, `cuisiné : ${recipe.title}`, operationId, now);
      current.set(lot.id, { ...latest, ...next });
    }
    if (opts.log) {
      await db.foodLogs.add({
        id: crypto.randomUUID(),
        localDate: toLocalDate(now),
        ref: { customName: recipe.title },
        amount: opts.servings,
        unit: 'portion',
        nutrientSnapshot: {},
        operationId,
      });
    }
    return { status: 'done', operationId, shortages, unknownRefs };
  });
}

/** Annule une cuisson par mouvements inverses (idempotent : une seule annulation possible). */
export async function undoCook(db: CoinDeTableDb, operationId: string, now = new Date()): Promise<{ restored: number }> {
  return db.transaction('rw', [db.stockLots, db.stockMovements, db.operations, db.foodLogs], async () => {
    const original = await db.operations.get(operationId);
    if (!original?.type.startsWith('cuisine:')) throw new StockError('Cuisson introuvable.');
    const marker = `cuisine-annulee:${operationId}`;
    if ((await db.operations.where('type').equals(marker).count()) > 0) throw new StockError('Cette cuisson est déjà annulée.');
    const undoId = crypto.randomUUID();
    await newOperation(db, marker, undoId, now.toISOString());
    const movements = await db.stockMovements.where('operationId').equals(operationId).toArray();
    let restored = 0;
    for (const m of movements) {
      const lot = await db.stockLots.get(m.lotId);
      if (!lot || m.delta === undefined) continue;
      await writeMovement(db, lot, applyDelta(lot, -m.delta), 'annulation de la cuisson', undoId, now);
      restored += 1;
    }
    await db.foodLogs.where('operationId').equals(operationId).delete();
    return { restored };
  });
}

export interface CookingEntry {
  operationId: string;
  createdAt: string;
  undone: boolean;
}

export async function recentCookings(db: CoinDeTableDb, recipeId: string, limit = 5): Promise<CookingEntry[]> {
  const ops = await db.operations.where('type').equals(`cuisine:${recipeId}`).toArray();
  const undone = new Set(
    (await db.operations.where('type').startsWith('cuisine-annulee:').toArray()).map((o) => o.type.slice('cuisine-annulee:'.length)),
  );
  return ops
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map((o) => ({ operationId: o.id, createdAt: o.createdAt, undone: undone.has(o.id) }));
}
