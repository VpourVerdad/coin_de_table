import { describe, expect, it } from 'vitest';
import { coverageText, offNutrients, snapshotFor, totalsOf, type NutrientsPer100 } from './nutrition';
import { addDays, shoppingPreview, weekDates, weekStart } from './planning';
import type { MealPlan, Recipe, ShoppingItem, StockLot } from './schemas';

const id = () => crypto.randomUUID();
const ing = (foodId: string, quantity: number | undefined, unit = 'g', optional = false): Recipe['ingredients'][number] => ({
  id: id(), foodId, ...(quantity !== undefined ? { quantity } : {}), unit, optional,
});
const recipe = (title: string, ingredients: Recipe['ingredients'], servings = 2): Recipe => ({
  id: id(), title, servings, prepMinutes: 1, cookMinutes: 1, ingredients, steps: ['x'], tags: [], favorite: false, source: 't', updatedAt: '2026-12-01T10:00:00.000Z',
});
const plan = (r: Recipe, servings = r.servings, over: Partial<MealPlan> = {}): MealPlan => ({ id: id(), localDate: '2026-12-02', slot: 'diner', recipeId: r.id, servings, ...over });
const lot = (o: Partial<StockLot>): StockLot => ({ id: id(), location: 'placard', quantity: 0, unit: 'g', present: true, ...o }) as StockLot;
const index = (...rs: Recipe[]) => new Map(rs.map((r) => [r.id, r]));
const item = (o: Partial<ShoppingItem>): ShoppingItem => ({ id: id(), listId: id(), unit: 'g', aisleId: 'epicerie', checked: false, origins: ['manuel'], ...o }) as ShoppingItem;

describe('semaine', () => {
  it('commence le lundi, y compris le dimanche et le changement d’heure', () => {
    expect(weekStart('2026-12-01')).toBe('2026-11-30'); // mardi
    expect(weekStart('2026-11-30')).toBe('2026-11-30'); // lundi
    expect(weekStart('2026-12-06')).toBe('2026-11-30'); // dimanche
    expect(weekStart('2027-03-28')).toBe('2027-03-22'); // dimanche du passage à l'heure d'été
    expect(weekDates('2027-03-22')).toEqual(['2027-03-22', '2027-03-23', '2027-03-24', '2027-03-25', '2027-03-26', '2027-03-27', '2027-03-28']);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('courses du planning', () => {
  it('soustrait le stock une seule fois entre deux recettes (2 × 350 g, 500 g en stock)', () => {
    const a = recipe('A', [ing('riz', 350)]);
    const b = recipe('B', [ing('riz', 350)]);
    const lines = shoppingPreview([plan(a), plan(b)], index(a, b), [lot({ foodId: 'riz', quantity: 500 })], []);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ need: 200, unit: 'g', add: 200, suggested: true, recipes: ['B'] });
  });
  it('adapte aux portions du repas et ignore les repas déjà mangés ou libres', () => {
    const a = recipe('A', [ing('riz', 100)], 2);
    const lines = shoppingPreview(
      [plan(a, 4), plan(a, 2, { eatenAt: '2026-12-02T19:00:00.000Z' }), { id: id(), localDate: '2026-12-03', slot: 'dejeuner', title: 'Resto', servings: 1 }],
      index(a), [], [],
    );
    expect(lines).toMatchObject([{ need: 200 }]);
  });
  it('ne déduit pas une quantité inconnue et ne l’affirme pas manquante', () => {
    const a = recipe('A', [ing('riz', 300)]);
    const lines = shoppingPreview([plan(a)], index(a), [lot({ foodId: 'riz', quantity: null, present: true })], []);
    expect(lines).toMatchObject([{ suggested: false, need: 300 }]);
  });
  it('unités incompatibles : à vérifier, jamais converties', () => {
    const a = recipe('A', [ing('citron', 2, 'piece')]);
    const lines = shoppingPreview([plan(a)], index(a), [lot({ foodId: 'citron', quantity: 200, unit: 'g' })], []);
    expect(lines).toMatchObject([{ suggested: false, need: 2, unit: 'piece' }]);
  });
  it('1 kg + 250 g de besoins s’additionnent, 1 pièce et 100 g restent séparés', () => {
    const a = recipe('A', [ing('farine', 1, 'kg'), ing('oeuf', 1, 'piece')]);
    const b = recipe('B', [ing('farine', 250), ing('oeuf', 100)]);
    const lines = shoppingPreview([plan(a), plan(b)], index(a, b), [], []);
    const by = Object.fromEntries(lines.map((l) => [`${l.ref.foodId}|${l.unit}`, l.need]));
    expect(by).toEqual({ 'farine|g': 1250, 'oeuf|piece': 1, 'oeuf|g': 100 });
  });
  it('évite les doublons avec la liste de courses existante', () => {
    const a = recipe('A', [ing('riz', 500), ing('lentille', 100), ing('sel', undefined)]);
    const lines = shoppingPreview([plan(a)], index(a), [], [item({ foodId: 'riz', quantity: 0.3, unit: 'kg' }), item({ foodId: 'lentille', quantity: 400 }), item({ foodId: 'sel' })]);
    const riz = lines.find((l) => l.ref.foodId === 'riz');
    expect(riz).toMatchObject({ need: 500, onList: 300, add: 200, covered: false });
    expect(lines.find((l) => l.ref.foodId === 'lentille')).toMatchObject({ add: 0, covered: true });
    expect(lines.find((l) => l.ref.foodId === 'sel')).toMatchObject({ covered: true });
  });
  it('un article déjà coché ne compte pas comme présent sur la liste', () => {
    const a = recipe('A', [ing('riz', 500)]);
    const lines = shoppingPreview([plan(a)], index(a), [], [item({ foodId: 'riz', quantity: 500, checked: true })]);
    expect(lines[0]).toMatchObject({ onList: 0, add: 500 });
  });
});

describe('nutrition', () => {
  const lentils: NutrientsPer100 = { per: '100g', values: { proteinG: 9, ironMg: 3.3, b12Ug: null }, source: 'test' };
  it('valeur × quantité / 100, avec conversion kg → g', () => {
    expect(snapshotFor(250, 'g', lentils)).toEqual({ proteinG: 22.5, ironMg: 8.25, b12Ug: null });
    expect(snapshotFor(0.1, 'kg', lentils).proteinG).toBe(9);
  });
  it('unité incompatible, aliment sans données ou pièces : inconnu, jamais zéro', () => {
    expect(snapshotFor(200, 'ml', lentils)).toEqual({ proteinG: null, ironMg: null, b12Ug: null });
    expect(snapshotFor(2, 'piece', lentils).proteinG).toBeNull();
    expect(snapshotFor(100, 'g', undefined).proteinG).toBeNull();
    expect(snapshotFor(100, 'ml', { per: '100ml', values: { proteinG: 3 }, source: 't' }).proteinG).toBe(3);
  });
  it('totaux : seules les valeurs connues sont additionnées, la couverture est donnée', () => {
    const t = totalsOf([{ nutrientSnapshot: { proteinG: 10, ironMg: null, b12Ug: null } }, { nutrientSnapshot: { proteinG: null, ironMg: null, b12Ug: null } }, { nutrientSnapshot: { proteinG: 5.5 } }]);
    expect(t.value).toEqual({ proteinG: 15.5, ironMg: null, b12Ug: null });
    expect(t.known).toEqual({ proteinG: 2, ironMg: 0, b12Ug: 0 });
    expect(coverageText(2, 3)).toBe('2 aliments sur 3 ont une valeur connue : le total est partiel.');
    expect(coverageText(0, 3)).toContain('Aucune valeur connue');
    expect(coverageText(0, 0)).toBe('Aucun aliment noté.');
  });
  it('valeurs Open Food Facts : fer et B12 convertis de g en mg et µg, base 100 g ou 100 ml selon le conditionnement', () => {
    const n = { proteins_100g: 6.3, iron_100g: 0.0015, 'vitamin-b12_100g': 0.0000024 };
    expect(offNutrients(n, '400 g', '2026-01-01')).toEqual({ per: '100g', values: { proteinG: 6.3, ironMg: 1.5, b12Ug: 2.4 }, source: 'Open Food Facts (ODbL)', version: '2026-01-01' });
    expect(offNutrients(n, '1 l', undefined)?.per).toBe('100ml');
    expect(offNutrients(n, '25 cl', undefined)?.per).toBe('100ml');
    expect(offNutrients(n, undefined, undefined)).toBeUndefined();
    expect(offNutrients({ sugars_100g: 3 }, '400 g', undefined)).toBeUndefined();
    expect(offNutrients({ proteins_100g: -1 }, '400 g', undefined)).toBeUndefined();
  });
});
