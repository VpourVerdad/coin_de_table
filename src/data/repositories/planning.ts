import { mealPlan, type MealPlan } from '../../domain/schemas';
import type { ShoppingLine } from '../../domain/planning';
import type { CoinDeTableDb } from '../db';
import { addLogEntry, type LogDraft } from './nutrition';
import { addShoppingItem } from './shopping';
import { newOperation } from './stock';

export type MealInput = Omit<MealPlan, 'id' | 'eatenAt' | 'logOperationId'>;

/** Planifier ne consomme jamais de stock : seule la table des repas est écrite. */
export async function addMeal(db: CoinDeTableDb, input: MealInput): Promise<MealPlan> {
  const meal = mealPlan.parse({ ...input, id: crypto.randomUUID() });
  if (!meal.recipeId && !meal.title?.trim()) throw new Error('Un repas libre a besoin d’un titre.');
  await db.mealPlans.add(meal);
  return meal;
}

export async function setMealServings(db: CoinDeTableDb, id: string, servings: number): Promise<void> {
  mealPlan.shape.servings.parse(servings);
  await db.mealPlans.update(id, { servings });
}

export async function mealsBetween(db: CoinDeTableDb, from: string, to: string): Promise<MealPlan[]> {
  return db.mealPlans.where('localDate').between(from, to, true, true).toArray();
}

/** Supprime le repas (et les entrées de journal créées en le marquant mangé). */
export async function removeMeal(db: CoinDeTableDb, id: string): Promise<void> {
  await db.transaction('rw', db.mealPlans, db.foodLogs, async () => {
    const meal = await db.mealPlans.get(id);
    if (!meal) return;
    if (meal.logOperationId) await db.foodLogs.where('operationId').equals(meal.logOperationId).delete();
    await db.mealPlans.delete(id);
  });
}

/**
 * Marque un repas comme mangé, séparément de la planification. Avec `entries`, les aliments sont aussi
 * ajoutés au journal de nutrition (une seule opération, annulable). Le stock n'est jamais modifié.
 */
export async function markEaten(db: CoinDeTableDb, id: string, entries: readonly LogDraft[] = [], now = new Date()): Promise<void> {
  await db.transaction('rw', db.mealPlans, db.foodLogs, db.operations, async () => {
    const meal = await db.mealPlans.get(id);
    if (!meal || meal.eatenAt) return;
    let logOperationId: string | undefined;
    if (entries.length > 0) {
      logOperationId = crypto.randomUUID();
      await newOperation(db, `repas-mange:${id}`, logOperationId, now.toISOString());
      for (const e of entries) await addLogEntry(db, e, logOperationId);
    }
    await db.mealPlans.put({ ...meal, eatenAt: now.toISOString(), ...(logOperationId ? { logOperationId } : {}) });
  });
}

export async function unmarkEaten(db: CoinDeTableDb, id: string): Promise<void> {
  await db.transaction('rw', db.mealPlans, db.foodLogs, async () => {
    const meal = await db.mealPlans.get(id);
    if (!meal?.eatenAt) return;
    if (meal.logOperationId) await db.foodLogs.where('operationId').equals(meal.logOperationId).delete();
    const { eatenAt: _e, logOperationId: _l, ...rest } = meal;
    void _e;
    void _l;
    await db.mealPlans.put(rest);
  });
}

/** Ajoute à la liste de courses active les lignes choisies dans l'aperçu (fusion sans doublon). */
export async function addPlanLinesToShopping(
  db: CoinDeTableDb,
  lines: readonly ShoppingLine[],
  aisleOf: (ref: ShoppingLine['ref']) => string,
): Promise<number> {
  let added = 0;
  for (const l of lines) {
    if (l.covered) continue;
    const quantity = l.add ?? l.need;
    await addShoppingItem(db, {
      ...l.ref,
      ...(quantity !== undefined ? { quantity } : {}),
      unit: l.unit,
      aisleId: aisleOf(l.ref),
      origin: 'planning',
      note: l.recipes.join(', '),
    });
    added += 1;
  }
  return added;
}
