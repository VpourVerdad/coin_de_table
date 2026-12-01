import { describe, expect, it } from 'vitest';
import type { Food, Recipe, StockLot } from './schemas';
import {
  canCookNow,
  checkAvailability,
  customNameDiet,
  foodDiet,
  isSeasonalRecipe,
  recipeDiet,
  scaleIngredients,
  shoppingSuggestions,
  wasteSuggestions,
} from './recipes';

const id = () => crypto.randomUUID();
const ing = (o: Partial<Recipe['ingredients'][number]> & { foodId?: string; customName?: string }): Recipe['ingredients'][number] =>
  ({ id: id(), unit: 'g', optional: false, ...o }) as Recipe['ingredients'][number];
const lot = (o: Partial<StockLot>): StockLot => ({ id: id(), location: 'placard', quantity: 0, unit: 'g', present: true, ...o }) as StockLot;
const recipe = (ingredients: Recipe['ingredients'], servings = 2): Recipe => ({
  id: id(), title: 'Test', servings, prepMinutes: 1, cookMinutes: 1, ingredients, steps: [], tags: [], favorite: false, source: 'test', updatedAt: '2026-12-01T10:00:00.000Z',
});

describe('portions', () => {
  it('2 portions vers 4 doublent les quantités, sans toucher aux quantités absentes', () => {
    const r = recipe([ing({ foodId: 'riz', quantity: 150 }), ing({ foodId: 'sel' })], 2);
    const scaled = scaleIngredients(r, 4);
    expect(scaled[0]?.quantity).toBe(300);
    expect(scaled[1]?.quantity).toBeUndefined();
    expect(scaleIngredients(r, 1)[0]?.quantity).toBe(75);
  });
  it('refuse un nombre de portions invalide', () => {
    expect(() => scaleIngredients(recipe([]), 0)).toThrow();
  });
});

describe('disponibilité', () => {
  it('500 g de riz en stock, besoin de 700 g : 200 g manquants', () => {
    const [s] = checkAvailability([ing({ foodId: 'riz', quantity: 700 })], [lot({ foodId: 'riz', quantity: 500 })]);
    expect(s?.availability).toEqual({ kind: 'partial', missing: 200, unit: 'g' });
  });
  it('deux recettes de 350 g ne déduisent pas deux fois les 500 g', () => {
    const both = [ing({ foodId: 'riz', quantity: 350 }), ing({ foodId: 'riz', quantity: 350 })];
    const res = checkAvailability(both, [lot({ foodId: 'riz', quantity: 500 })]);
    expect(res.map((r) => r.availability.kind)).toEqual(['enough', 'partial']);
    expect(res[1]?.availability).toMatchObject({ missing: 200 });
  });
  it('convertit kg et g, mais ne mélange pas g et pièces', () => {
    expect(checkAvailability([ing({ foodId: 'riz', quantity: 0.5, unit: 'kg' })], [lot({ foodId: 'riz', quantity: 500 })])[0]?.availability.kind).toBe('enough');
    expect(checkAvailability([ing({ foodId: 'citron', quantity: 1, unit: 'piece' })], [lot({ foodId: 'citron', quantity: 100 })])[0]?.availability.kind).toBe('incompatible');
  });
  it('un stock de quantité inconnue ne conclut ni à assez ni à un manque', () => {
    const present = lot({ foodId: 'riz', quantity: null, present: true });
    expect(checkAvailability([ing({ foodId: 'riz', quantity: 500 })], [present])[0]?.availability.kind).toBe('unknown');
    const absent = lot({ foodId: 'riz', quantity: null, present: false });
    expect(checkAvailability([ing({ foodId: 'riz', quantity: 500 })], [absent])[0]?.availability.kind).toBe('missing');
  });
  it('facultatif, sans quantité, nom libre', () => {
    const res = checkAvailability(
      [ing({ foodId: 'noix', optional: true }), ing({ customName: 'Sel', unit: '' }), ing({ customName: 'Poivre', unit: '' })],
      [lot({ customName: 'sel', quantity: null, unit: '' })],
    );
    expect(res.map((r) => r.availability.kind)).toEqual(['optional', 'unspecified-have', 'unspecified-missing']);
  });
  it('propose les manques aux courses, et décoche ce qui est incertain', () => {
    const res = checkAvailability(
      [ing({ foodId: 'riz', quantity: 700 }), ing({ foodId: 'citron', quantity: 1, unit: 'piece' }), ing({ customName: 'Sel', unit: '' })],
      [lot({ foodId: 'riz', quantity: 500 }), lot({ foodId: 'citron', quantity: 100 })],
    );
    const sug = shoppingSuggestions(res);
    expect(sug.map((s) => [s.quantity, s.unit, s.suggested])).toEqual([[200, 'g', true], [1, 'piece', false], [undefined, '', true]]);
    expect(canCookNow(res)).toBe(false);
  });
});

describe('statut végétarien / vegan', () => {
  const food = (idv: string, category: string): Pick<Food, 'id' | 'category'> => ({ id: idv, category });
  it('aliments bruts végétaux, œuf/lait, fromage à présure, produit transformé', () => {
    expect(foodDiet(food('carotte', 'legumes'))).toEqual({ vegetarian: 'YES', vegan: 'YES' });
    expect(foodDiet(food('oeuf', 'produits-laitiers-oeufs'))).toEqual({ vegetarian: 'YES', vegan: 'NO' });
    expect(foodDiet(food('fromage-a-pate-pressee', 'produits-laitiers-oeufs'))).toEqual({ vegetarian: 'UNKNOWN', vegan: 'NO' });
    expect(foodDiet(food('pesto', 'condiments'))).toEqual({ vegetarian: 'UNKNOWN', vegan: 'UNKNOWN' });
    expect(foodDiet(food('lait-vegetal', 'autres'))).toEqual({ vegetarian: 'YES', vegan: 'YES' });
  });
  it('NON l’emporte, OUI exige tout, sinon à vérifier', () => {
    const r = recipe([ing({ foodId: 'a' }), ing({ foodId: 'b' }), ing({ foodId: 'c' })]);
    const diets: Record<string, ReturnType<typeof foodDiet>> = {
      a: { vegetarian: 'YES', vegan: 'YES' }, b: { vegetarian: 'YES', vegan: 'NO' }, c: { vegetarian: 'UNKNOWN', vegan: 'UNKNOWN' },
    };
    const resolve = (i: Recipe['ingredients'][number]) => ({ diet: diets[i.foodId as string] as ReturnType<typeof foodDiet>, name: i.foodId as string });
    expect(recipeDiet(r, resolve)).toMatchObject({ vegetarian: 'UNKNOWN', vegan: 'NO', uncertain: ['c'] });
    expect(recipeDiet({ ingredients: r.ingredients.slice(0, 1) }, resolve)).toMatchObject({ vegetarian: 'YES', vegan: 'YES' });
    diets.c = { vegetarian: 'NO', vegan: 'NO' };
    expect(recipeDiet(r, resolve)).toMatchObject({ vegetarian: 'NO', vegan: 'NO' });
  });
  it('un nom libre animal est détecté, un nom inconnu reste à vérifier', () => {
    expect(customNameDiet('Jambon blanc').vegetarian).toBe('NO');
    expect(customNameDiet('Truc mystérieux')).toEqual({ vegetarian: 'UNKNOWN', vegan: 'UNKNOWN' });
  });
});

describe('saison et anti-gaspi', () => {
  const foods = new Map<string, Pick<Food, 'seasonByMonth'>>([
    ['courge', { seasonByMonth: [...Array(9).fill('out'), 'in_season', 'in_season', 'in_season'] as Food['seasonByMonth'] }],
    ['riz', { seasonByMonth: Array(12).fill('all_year') as Food['seasonByMonth'] }],
    ['fraise', { seasonByMonth: [...Array(5).fill('out'), 'in_season', 'in_season', ...Array(5).fill('out')] as Food['seasonByMonth'] }],
  ]);
  it('de saison si rien n’est hors saison et qu’au moins un aliment l’est', () => {
    expect(isSeasonalRecipe(recipe([ing({ foodId: 'courge' }), ing({ foodId: 'riz' })]), foods, 11)).toBe(true);
    expect(isSeasonalRecipe(recipe([ing({ foodId: 'courge' }), ing({ foodId: 'fraise' })]), foods, 11)).toBe(false);
    expect(isSeasonalRecipe(recipe([ing({ foodId: 'riz' })]), foods, 11)).toBe(false);
  });
  it('propose les recettes qui utilisent un stock proche de sa date', () => {
    const rs = [recipe([ing({ foodId: 'courge' })]), recipe([ing({ foodId: 'riz' })]), recipe([ing({ foodId: 'courge' }), ing({ foodId: 'riz' })])];
    const lots = [lot({ foodId: 'courge', quantity: 500, expiryDate: '2026-12-02' }), lot({ foodId: 'riz', quantity: 500, expiryDate: '2027-06-01' })];
    const res = wasteSuggestions(rs, lots, '2026-12-01');
    expect(res.map((m) => m.recipeId)).toEqual([rs[0]?.id, rs[2]?.id]);
  });
});
