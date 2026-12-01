import { afterEach, describe, expect, it } from 'vitest';
import { logDraftsFor, snapshotFor } from '../domain/nutrition';
import { shoppingPreview } from '../domain/planning';
import { addMeal, addPlanLinesToShopping, markEaten, removeMeal, unmarkEaten } from './repositories/planning';
import { addLogEntry, importFoodNutrients, logsBetween, parseNutrientImport, setFoodNutrients, setTargets } from './repositories/nutrition';
import { saveRecipe } from './repositories/recipes';
import { addShoppingItem } from './repositories/shopping';
import { addLot } from './repositories/stock';
import { getSettings } from './repositories/settings';
import { exportBackup, parseBackup, serializeBackup } from '../services/backup';
import { createTestDb, disposeTestDbs, makeRecipe } from '../test/helpers';

afterEach(disposeTestDbs);

async function setup() {
  const db = createTestDb();
  const { id: _i, updatedAt: _u, ...base } = makeRecipe({
    title: 'Riz lentilles',
    servings: 2,
    ingredients: [
      { id: crypto.randomUUID(), foodId: 'riz', quantity: 200, unit: 'g', optional: false },
      { id: crypto.randomUUID(), foodId: 'lentille', quantity: 100, unit: 'g', optional: false },
      { id: crypto.randomUUID(), customName: 'Sel', unit: '', optional: false },
    ],
  });
  void _i; void _u;
  const recipe = await saveRecipe(db, base);
  return { db, recipe };
}
const stockSnapshot = async (db: ReturnType<typeof createTestDb>) => JSON.stringify([await db.stockLots.toArray(), await db.stockMovements.toArray()]);

describe('planning : ne consomme rien', () => {
  it('ajouter, modifier, manger et supprimer un repas ne touche jamais le stock', async () => {
    const { db, recipe } = await setup();
    await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g' });
    const before = await stockSnapshot(db);
    const meal = await addMeal(db, { localDate: '2026-12-02', slot: 'diner', recipeId: recipe.id, servings: 4 });
    await markEaten(db, meal.id, logDraftsFor(recipe.ingredients, () => undefined, '2026-12-02'));
    expect(await stockSnapshot(db)).toBe(before);
    await unmarkEaten(db, meal.id);
    await removeMeal(db, meal.id);
    expect(await stockSnapshot(db)).toBe(before);
  });
  it('refuse un repas libre sans titre et un nombre de portions nul', async () => {
    const db = createTestDb();
    await expect(addMeal(db, { localDate: '2026-12-02', slot: 'dejeuner', servings: 2 })).rejects.toThrow();
    await expect(addMeal(db, { localDate: '2026-12-02', slot: 'dejeuner', title: 'Resto', servings: 0 })).rejects.toThrow();
  });
  it('un repas mangé garde une entrée de journal annulable, et sortir du « mangé » la retire', async () => {
    const { db, recipe } = await setup();
    await setFoodNutrients(db, 'riz', { per: '100g', values: { proteinG: 7, ironMg: null, b12Ug: null }, source: 'test' });
    const meal = await addMeal(db, { localDate: '2026-12-02', slot: 'diner', recipeId: recipe.id, servings: 2 });
    const settings = await getSettings(db);
    const drafts = logDraftsFor(recipe.ingredients, (i) => (i.foodId ? settings.foodNutrients?.[i.foodId] : undefined), '2026-12-02');
    expect(drafts).toHaveLength(2); // le sel n'a pas de quantité : non noté
    await markEaten(db, meal.id, drafts);
    const logs = await logsBetween(db, '2026-12-02', '2026-12-02');
    expect(logs.map((l) => l.nutrientSnapshot.proteinG).sort()).toEqual([14, null].sort());
    expect((await db.mealPlans.get(meal.id))?.eatenAt).toBeTruthy();
    await markEaten(db, meal.id, drafts); // idempotent : pas de doublon
    expect(await db.foodLogs.count()).toBe(2);
    await unmarkEaten(db, meal.id);
    expect(await db.foodLogs.count()).toBe(0);
    expect((await db.mealPlans.get(meal.id))?.eatenAt).toBeUndefined();
  });
  it('supprimer un repas mangé retire aussi ses entrées de journal', async () => {
    const { db, recipe } = await setup();
    const meal = await addMeal(db, { localDate: '2026-12-02', slot: 'diner', recipeId: recipe.id, servings: 2 });
    await markEaten(db, meal.id, logDraftsFor(recipe.ingredients, () => undefined, '2026-12-02'));
    await removeMeal(db, meal.id);
    expect(await db.foodLogs.count()).toBe(0);
  });
});

describe('planning : courses', () => {
  it('génère sans doublon, fusionne avec la liste et n’écrit pas dans le stock', async () => {
    const { db, recipe } = await setup();
    await addLot(db, { foodId: 'riz', location: 'placard', quantity: 150, unit: 'g' });
    await addMeal(db, { localDate: '2026-12-02', slot: 'diner', recipeId: recipe.id, servings: 2 });
    await addMeal(db, { localDate: '2026-12-03', slot: 'diner', recipeId: recipe.id, servings: 2 });
    await addShoppingItem(db, { foodId: 'lentille', quantity: 100, unit: 'g', aisleId: 'epicerie', origin: 'manuel' });
    const before = await stockSnapshot(db);

    const preview = async () => {
      const list = await db.shoppingLists.where('status').equals('active').first();
      return shoppingPreview(await db.mealPlans.toArray(), new Map((await db.recipes.toArray()).map((r) => [r.id, r])), await db.stockLots.toArray(), list ? await db.shoppingItems.where('listId').equals(list.id).toArray() : []);
    };
    const lines = await preview();
    const by = Object.fromEntries(lines.map((l) => [l.ref.foodId ?? l.ref.customName, l]));
    expect(by['riz']).toMatchObject({ need: 250, add: 250 }); // 400 g au total - 150 g en stock
    expect(by['lentille']).toMatchObject({ need: 200, onList: 100, add: 100 });
    expect(by['Sel']).toMatchObject({ suggested: true });

    expect(await addPlanLinesToShopping(db, lines, () => 'epicerie')).toBe(3);
    const items = await db.shoppingItems.toArray();
    expect(items.find((i) => i.foodId === 'riz')).toMatchObject({ quantity: 250, origins: ['planning'] });
    expect(items.find((i) => i.foodId === 'lentille')).toMatchObject({ quantity: 200, origins: ['manuel', 'planning'] });
    expect(await stockSnapshot(db)).toBe(before);

    // Deuxième génération : tout est déjà sur la liste, rien n'est ajouté de nouveau.
    const again = await preview();
    expect(again.every((l) => l.covered)).toBe(true);
    expect(await addPlanLinesToShopping(db, again, () => 'epicerie')).toBe(0);
    expect((await db.shoppingItems.toArray()).find((i) => i.foodId === 'riz')?.quantity).toBe(250);
  });
});

describe('nutrition : journal, valeurs, import', () => {
  it('une entrée garde un instantané : changer les valeurs plus tard ne réécrit pas l’historique', async () => {
    const db = createTestDb();
    const n = { per: '100g' as const, values: { proteinG: 9, ironMg: 3, b12Ug: null }, source: 'test' };
    await setFoodNutrients(db, 'lentille', n);
    await addLogEntry(db, { localDate: '2026-12-01', ref: { foodId: 'lentille' }, amount: 200, unit: 'g', nutrientSnapshot: snapshotFor(200, 'g', n) });
    await setFoodNutrients(db, 'lentille', { ...n, values: { proteinG: 1 } });
    expect((await logsBetween(db, '2026-12-01', '2026-12-01'))[0]?.nutrientSnapshot).toEqual({ proteinG: 18, ironMg: 6, b12Ug: null });
    await setFoodNutrients(db, 'lentille', null);
    expect((await getSettings(db)).foodNutrients).toEqual({});
  });
  it('refuse des valeurs négatives et valide les objectifs', async () => {
    const db = createTestDb();
    await expect(setFoodNutrients(db, 'riz', { per: '100g', values: { proteinG: -1 }, source: 'x' })).rejects.toThrow();
    await setTargets(db, { proteinG: 50, ironMg: undefined as unknown as number });
    expect((await getSettings(db)).targets).toEqual({ proteinG: 50 });
  });
  it('import : valide, ignore les aliments inconnus, refuse un fichier étranger, passe par la sauvegarde', async () => {
    const db = createTestDb();
    const known = new Set(['riz', 'lentille']);
    expect(parseNutrientImport('nope', known)).toMatchObject({ ok: false });
    expect(parseNutrientImport('{"format":"autre"}', known)).toMatchObject({ ok: false });
    const file = JSON.stringify({ format: 'coin-de-table-nutriments', version: 1, source: 'Table de test', sourceVersion: '2020', items: [
      { foodId: 'riz', per: '100g', proteinG: 7, ironMg: 0.8, b12Ug: null },
      { foodId: 'inconnu', per: '100g', proteinG: 1 },
      { foodId: 'lentille', per: '100g', proteinG: -3 },
    ] });
    const res = parseNutrientImport(file, known);
    expect(res).toMatchObject({ ok: true, ignored: 2 });
    if (!res.ok) return;
    expect(await importFoodNutrients(db, res.entries)).toBe(1);
    expect((await getSettings(db)).foodNutrients?.['riz']).toMatchObject({ per: '100g', source: 'Table de test', version: '2020', values: { proteinG: 7, ironMg: 0.8, b12Ug: null } });
    const back = parseBackup(serializeBackup(await exportBackup(db)));
    expect(back.ok).toBe(true);
  });
});
