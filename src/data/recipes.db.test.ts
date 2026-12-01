import { afterEach, describe, expect, it } from 'vitest';
import { addLot } from './repositories/stock';
import {
  cookRecipe,
  deleteRecipe,
  duplicateRecipe,
  ensureSeedRecipes,
  exportRecipesJson,
  importRecipes,
  parseRecipesImport,
  recentCookings,
  RecipeInUseError,
  saveRecipe,
  toggleFavoriteRecipe,
  undoCook,
} from './repositories/recipes';
import { createTestDb, disposeTestDbs, makeRecipe } from '../test/helpers';
import { exportBackup, parseBackup, serializeBackup } from '../services/backup';

afterEach(disposeTestDbs);

const base = (over = {}) => {
  const { id: _i, updatedAt: _u, ...r } = makeRecipe(over);
  void _i; void _u;
  return r;
};

describe('recettes : création, édition, copie', () => {
  it('crée, modifie, met en favori et duplique avec de nouveaux identifiants', async () => {
    const db = createTestDb();
    const created = await saveRecipe(db, base({ title: 'Soupe' }));
    expect((await db.recipes.get(created.id))?.title).toBe('Soupe');
    const edited = await saveRecipe(db, { ...created, title: 'Soupe du soir', servings: 6 });
    expect(edited.id).toBe(created.id);
    expect((await db.recipes.count())).toBe(1);
    expect(await toggleFavoriteRecipe(db, created.id)).toBe(!created.favorite);
    const copy = await duplicateRecipe(db, created.id);
    expect(copy.id).not.toBe(created.id);
    expect(copy.title).toBe('Soupe du soir (copie)');
    expect(copy.ingredients.map((i) => i.id)).not.toEqual(edited.ingredients.map((i) => i.id));
    expect(await db.recipes.count()).toBe(2);
  });
  it('refuse une recette invalide (zéro portion)', async () => {
    await expect(saveRecipe(createTestDb(), base({ servings: 0 }))).rejects.toThrow();
  });
  it('suppression : confirmation exigée si la recette est planifiée, le titre est conservé', async () => {
    const db = createTestDb();
    const r = await saveRecipe(db, base({ title: 'Curry' }));
    await db.mealPlans.add({ id: crypto.randomUUID(), localDate: '2026-12-03', slot: 'diner', recipeId: r.id, servings: 2 } as never);
    await expect(deleteRecipe(db, r.id)).rejects.toBeInstanceOf(RecipeInUseError);
    expect(await db.recipes.count()).toBe(1);
    await deleteRecipe(db, r.id, { confirmInUse: true });
    expect(await db.recipes.count()).toBe(0);
    const plan = (await db.mealPlans.toArray())[0];
    expect(plan?.recipeId).toBeUndefined();
    expect(plan?.title).toBe('Curry');
  });
});

describe('recettes d’exemple', () => {
  it('sont chargées une seule fois : une recette supprimée ne revient pas', async () => {
    const db = createTestDb();
    expect(await ensureSeedRecipes(db)).toBe(true);
    const n = await db.recipes.count();
    expect(n).toBeGreaterThanOrEqual(6);
    const [first] = await db.recipes.toArray();
    await deleteRecipe(db, first!.id);
    expect(await ensureSeedRecipes(db)).toBe(false);
    expect(await db.recipes.count()).toBe(n - 1);
  });
  it('sont valides et clairement identifiées comme originales', async () => {
    const db = createTestDb();
    await ensureSeedRecipes(db);
    for (const r of await db.recipes.toArray()) {
      expect(r.source).toContain('Recette originale');
      expect(r.steps.length).toBeGreaterThan(0);
    }
  });
});

describe('import / export JSON', () => {
  it('fait un aller-retour, régénère les identifiants et retire les photos', async () => {
    const db = createTestDb();
    const r = await saveRecipe(db, base({ title: 'Dahl', imageId: 'media-1' }));
    const json = exportRecipesJson([r]);
    expect(json).not.toContain('media-1');
    const parsed = parseRecipesImport(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.recipes[0]?.id).not.toBe(r.id);
    expect(parsed.recipes[0]?.favorite).toBe(false);
    expect(await importRecipes(db, parsed.recipes)).toBe(1);
    expect(await db.recipes.count()).toBe(2);
  });
  it('refuse un fichier illisible, étranger ou sans recette valide, et ignore les recettes invalides', () => {
    expect(parseRecipesImport('pas du json')).toMatchObject({ ok: false });
    expect(parseRecipesImport('{"a":1}')).toMatchObject({ ok: false });
    const envelope = (recipes: unknown[]) => JSON.stringify({ format: 'coin-de-table-recettes', version: 1, recipes });
    expect(parseRecipesImport(envelope([{ title: '' }]))).toMatchObject({ ok: false });
    const good = makeRecipe();
    expect(parseRecipesImport(envelope([good, { title: 'cassée' }]))).toMatchObject({ ok: true, ignored: 1 });
  });
  it('les recettes passent par la sauvegarde complète', async () => {
    const db = createTestDb();
    const r = await saveRecipe(db, base({ title: 'Dahl', difficulty: 'moyen', declaredDiet: { vegetarian: 'YES', vegan: 'UNKNOWN' } }));
    const back = parseBackup(serializeBackup(await exportBackup(db)));
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.backup.tables.recipes[0]).toMatchObject({ id: r.id, difficulty: 'moyen' });
  });
});

describe('« J’ai cuisiné » : consommation atomique', () => {
  const recipe = { id: crypto.randomUUID(), title: 'Riz sauté' };
  const use = (quantity: number, foodId = 'riz', unit = 'g') => ({ ref: { foodId }, quantity, unit });

  it('déduit en une transaction, d’abord le lot à la date la plus proche, avec mouvements', async () => {
    const db = createTestDb();
    const late = await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g', expiryDate: '2027-06-01' });
    const soon = await addLot(db, { foodId: 'riz', location: 'placard', quantity: 200, unit: 'g', expiryDate: '2026-12-05' });
    const res = await cookRecipe(db, recipe, [use(300)], { servings: 2 });
    expect(res.status).toBe('done');
    expect((await db.stockLots.get(soon.id))?.quantity).toBe(0);
    expect((await db.stockLots.get(late.id))?.quantity).toBe(400);
    const moves = await db.stockMovements.filter((m) => m.reason.startsWith('cuisiné')).toArray();
    expect(moves).toHaveLength(2);
    expect(new Set(moves.map((m) => m.operationId)).size).toBe(1);
  });
  it('convertit les unités (kg utilisés sur un lot en g)', async () => {
    const db = createTestDb();
    const l = await addLot(db, { foodId: 'riz', location: 'placard', quantity: 1500, unit: 'g' });
    await cookRecipe(db, recipe, [use(1, 'riz', 'kg')], { servings: 2 });
    expect((await db.stockLots.get(l.id))?.quantity).toBe(500);
  });
  it('stock insuffisant : rien n’est modifié et les manques sont signalés', async () => {
    const db = createTestDb();
    const a = await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g' });
    const b = await addLot(db, { foodId: 'lentille', location: 'placard', quantity: 1000, unit: 'g' });
    const res = await cookRecipe(db, recipe, [use(200, 'lentille'), use(700)], { servings: 2 });
    expect(res).toEqual({ status: 'insufficient', shortages: [{ ref: { foodId: 'riz' }, missing: 200, unit: 'g' }] });
    expect((await db.stockLots.get(a.id))?.quantity).toBe(500);
    expect((await db.stockLots.get(b.id))?.quantity).toBe(1000);
    expect(await db.operations.count()).toBe(2);
  });
  it('avec accord (allowPartial) : déduit ce qui existe, jamais sous zéro', async () => {
    const db = createTestDb();
    const a = await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g' });
    const res = await cookRecipe(db, recipe, [use(700)], { servings: 2, allowPartial: true });
    expect(res).toMatchObject({ status: 'done', shortages: [{ missing: 200 }] });
    expect((await db.stockLots.get(a.id))?.quantity).toBe(0);
  });
  it('ne décrémente jamais un lot de quantité inconnue et ne l’affirme pas manquant', async () => {
    const db = createTestDb();
    const l = await addLot(db, { foodId: 'riz', location: 'placard', quantity: null, unit: 'g' });
    const res = await cookRecipe(db, recipe, [use(300)], { servings: 2 });
    expect(res).toMatchObject({ status: 'done', shortages: [], unknownRefs: [{ foodId: 'riz' }] });
    expect(await db.stockLots.get(l.id)).toMatchObject({ quantity: null, present: true });
  });
  it('plusieurs lignes sur le même lot se cumulent sans passer sous zéro', async () => {
    const db = createTestDb();
    const l = await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g' });
    const res = await cookRecipe(db, recipe, [use(350), use(350)], { servings: 2 });
    expect(res.status).toBe('insufficient');
    expect((await db.stockLots.get(l.id))?.quantity).toBe(500);
  });
  it('journal repas facultatif', async () => {
    const db = createTestDb();
    await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g' });
    const entry = { localDate: '2026-12-01', ref: { foodId: 'riz' }, amount: 100, unit: 'g', nutrientSnapshot: { proteinG: null, ironMg: null, b12Ug: null } };
    await cookRecipe(db, recipe, [use(100)], { servings: 2, logEntries: [entry] });
    expect(await db.foodLogs.toArray()).toMatchObject([{ ref: { foodId: 'riz' }, amount: 100, unit: 'g', nutrientSnapshot: { proteinG: null } }]);
    await cookRecipe(db, recipe, [use(100)], { servings: 2 });
    expect(await db.foodLogs.count()).toBe(1);
  });
  it('annulation par mouvement inverse, une seule fois', async () => {
    const db = createTestDb();
    const l = await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g' });
    const res = await cookRecipe(db, recipe, [use(300)], { servings: 2, logEntries: [{ localDate: '2026-12-01', ref: { foodId: 'riz' }, amount: 300, unit: 'g', nutrientSnapshot: {} }] });
    if (res.status !== 'done') throw new Error('attendu');
    expect((await recentCookings(db, recipe.id))[0]).toMatchObject({ operationId: res.operationId, undone: false });
    expect((await undoCook(db, res.operationId)).restored).toBe(1);
    expect((await db.stockLots.get(l.id))?.quantity).toBe(500);
    expect(await db.foodLogs.count()).toBe(0);
    await expect(undoCook(db, res.operationId)).rejects.toThrow('déjà annulée');
    expect((await recentCookings(db, recipe.id))[0]?.undone).toBe(true);
    expect((await db.stockLots.get(l.id))?.quantity).toBe(500);
  });
  it('une même opération ne s’enregistre pas deux fois', async () => {
    const db = createTestDb();
    await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g' });
    const operationId = crypto.randomUUID();
    await cookRecipe(db, recipe, [use(100)], { servings: 2, operationId });
    await expect(cookRecipe(db, recipe, [use(100)], { servings: 2, operationId })).rejects.toThrow();
    expect((await db.stockLots.toArray())[0]?.quantity).toBe(400);
  });
});
