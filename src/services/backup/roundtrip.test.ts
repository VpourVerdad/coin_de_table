// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { logDraftsFor } from '../../domain/nutrition';
import { addLogEntry, setFoodNutrients, setTargets } from '../../data/repositories/nutrition';
import { addMeal, markEaten } from '../../data/repositories/planning';
import { addShoppingItem } from '../../data/repositories/shopping';
import { getSettings } from '../../data/repositories/settings';
import { addLot } from '../../data/repositories/stock';
import { saveRecipe } from '../../data/repositories/recipes';
import { createTestDb, disposeTestDbs, makeLot, makeMedia, makeOverride, makeRecipe } from '../../test/helpers';
import { exportBackup, parseBackup, restoreBackup, serializeBackup } from './index';

afterEach(disposeTestDbs);

describe('sauvegarde complète (lots 1 à 5)', () => {
  it('restaure à l’identique stock, courses, recettes, planning, journal, nutriments, médias', async () => {
    const db = createTestDb();
    const recipe = makeRecipe({ title: 'Riz aux lentilles' });
    await saveRecipe(db, recipe);
    const lot: Parameters<typeof addLot>[1] = makeLot();
    delete (lot as { id?: string }).id;
    await addLot(db, lot);
    await db.dietOverrides.add(makeOverride());
    await db.media.add(makeMedia());
    await addShoppingItem(db, { customName: 'Citron', quantity: 2, unit: 'piece', origin: 'manuel', aisleId: (await db.aisles.toCollection().first())!.id });
    await setFoodNutrients(db, 'riz', { per: '100g', values: { proteinG: 7, ironMg: 0.8, b12Ug: null }, source: 'Table de test', version: '2020' });
    await setTargets(db, { proteinG: 50 });
    const meal = await addMeal(db, { localDate: '2026-12-02', slot: 'diner', recipeId: recipe.id, servings: 2 });
    const settings = await getSettings(db);
    const drafts = logDraftsFor(recipe.ingredients, (i) => (i.foodId ? settings.foodNutrients?.[i.foodId] : undefined), '2026-12-02');
    await markEaten(db, meal.id, drafts);
    await addLogEntry(db, { ...drafts[0]!, localDate: '2026-12-03' });

    const original = await exportBackup(db, new Date('2026-12-01T10:00:00Z'));
    const parsed = parseBackup(serializeBackup(original));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const fresh = createTestDb();
    await restoreBackup(fresh, parsed.backup, { saveSnapshot: () => undefined });
    const restored = await exportBackup(fresh, new Date('2026-12-01T10:00:00Z'));

    expect(restored.tables).toEqual(original.tables);
    for (const t of ['stockLots', 'stockMovements', 'shoppingItems', 'recipes', 'mealPlans', 'media', 'dietOverrides', 'operations'] as const) {
      expect(restored.tables[t].length, t).toBeGreaterThan(0);
    }
    expect(restored.tables.settings[0]?.targets).toEqual({ proteinG: 50 });
    expect(restored.tables.foodLogs.length).toBeGreaterThan(0);
    expect((await getSettings(fresh)).foodNutrients?.['riz']?.values.proteinG).toBe(7);
  });

  it('couvre toutes les tables de la base (garde-fou si une table est ajoutée)', async () => {
    const db = createTestDb();
    const backup = await exportBackup(db);
    expect(Object.keys(backup.tables).sort()).toEqual(db.tables.map((t) => t.name).sort());
  });
});
