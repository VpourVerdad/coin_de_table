import { describe, expect, it } from 'vitest';
import { makeLot } from '../test/helpers';
import { canMerge, mergeItem, type ItemInput } from './shopping';
import { applyDelta, groupLots, isExpiringSoon, levelOf, needsRebuy, StockError } from './stock';
import { addQuantities, compatible, convert, formatQuantity } from './units';
import { isInSeason, normalizeText, queryFoods, seasonalBasket, statusIn } from './season';
import type { Food, ShoppingItem } from './schemas';

describe('unités', () => {
  it('additionne 1 kg + 250 g = 1250 g', () => {
    expect(addQuantities(1, 'kg', 250, 'g')).toBe(1.25);
    expect(convert(1.25, 'kg', 'g')).toBe(1250);
  });
  it('garde séparées les dimensions : pièce et grammes, masse et volume', () => {
    expect(compatible('piece', 'g')).toBe(false);
    expect(convert(100, 'g', 'ml')).toBeNull();
    expect(addQuantities(1, 'piece', 100, 'g')).toBeNull();
  });
  it('évite les erreurs de flottants', () => {
    expect(addQuantities(0.1, 'kg', 0.2, 'kg')).toBe(0.3);
  });
  it('formate en français', () => {
    expect(formatQuantity(1250, 'g')).toBe('1,25 kg');
    expect(formatQuantity(3, 'piece')).toBe('3 pièce(s)');
  });
});

describe('stock : agrégation', () => {
  it('1 kg + 250 g de riz => 1250 g, et 1 pièce reste séparée', () => {
    const lots = [
      makeLot({ foodId: 'riz', customName: undefined, quantity: 1, unit: 'kg' }),
      makeLot({ foodId: 'riz', customName: undefined, quantity: 250, unit: 'g' }),
      makeLot({ foodId: 'riz', customName: undefined, quantity: 1, unit: 'piece' }),
    ];
    const groups = groupLots(lots);
    expect(groups).toHaveLength(2);
    expect(groups.find((g) => g.dimension === 'mass')?.quantity).toBe(1250);
    expect(groups.find((g) => g.dimension === 'count')?.quantity).toBe(1);
  });
  it('stock 0 ou sous le seuil => à racheter ; quantité inconnue présente => disponible', () => {
    const [zero] = groupLots([makeLot({ quantity: 0, present: false })]);
    const [low] = groupLots([makeLot({ quantity: 80, threshold: 100 })]);
    const [ok] = groupLots([makeLot({ quantity: 500, threshold: 100 })]);
    const [unknownPresent] = groupLots([makeLot({ quantity: null, unit: '', present: true, threshold: 100 })]);
    const [unknownAbsent] = groupLots([makeLot({ quantity: null, unit: '', present: false })]);
    expect(needsRebuy(zero!)).toBe(true);
    expect(levelOf(zero!)).toBe('empty');
    expect(levelOf(low!)).toBe('low');
    expect(needsRebuy(ok!)).toBe(false);
    expect(needsRebuy(unknownPresent!)).toBe(false);
    expect(levelOf(unknownAbsent!)).toBe('empty');
  });
  it('le seuil agrégé est le plus élevé, converti en unité de base', () => {
    const [g] = groupLots([makeLot({ quantity: 300, threshold: 0.2, unit: 'kg' }), makeLot({ quantity: 100, threshold: 250 })]);
    expect(g?.threshold).toBe(250);
  });
  it('ne déduit jamais en dessous de zéro et refuse les quantités inconnues', () => {
    expect(applyDelta({ quantity: 500, present: true }, -200)).toEqual({ quantity: 300, present: true });
    expect(applyDelta({ quantity: 100, present: true }, -100)).toEqual({ quantity: 0, present: false });
    expect(() => applyDelta({ quantity: 100, present: true }, -101)).toThrow(StockError);
    expect(() => applyDelta({ quantity: null, present: true }, -1)).toThrow(StockError);
  });
  it('dates proches : DLC dépassée ou dans 3 jours', () => {
    expect(isExpiringSoon({ expiryDate: '2026-12-03' }, '2026-12-01')).toBe(true);
    expect(isExpiringSoon({ expiryDate: '2026-11-30' }, '2026-12-01')).toBe(true);
    expect(isExpiringSoon({ expiryDate: '2026-12-10' }, '2026-12-01')).toBe(false);
    expect(isExpiringSoon({}, '2026-12-01')).toBe(false);
  });
});

function item(over: Partial<ShoppingItem>): ShoppingItem {
  return { id: crypto.randomUUID(), listId: crypto.randomUUID(), foodId: 'pomme', unit: 'g', aisleId: 'fruits-legumes', checked: false, origins: ['manuel'], ...over };
}
const incoming = (over: Partial<ItemInput>): ItemInput => ({ foodId: 'pomme', unit: 'g', origin: 'saison', ...over });

describe('courses : fusion', () => {
  it('fusionne même aliment et unités compatibles, en conservant provenances et notes', () => {
    const existing = item({ quantity: 500, unit: 'g', note: 'bio' });
    const next = incoming({ quantity: 1, unit: 'kg', note: 'tarte' });
    expect(canMerge(existing, next)).toBe(true);
    const merged = mergeItem(existing, next);
    expect(merged.quantity).toBe(1500);
    expect(merged.unit).toBe('g');
    expect(merged.origins).toEqual(['manuel', 'saison']);
    expect(merged.note).toBe('bio · tarte');
  });
  it('ne fusionne pas des unités incompatibles ni des aliments différents', () => {
    expect(canMerge(item({ quantity: 2, unit: 'piece' }), incoming({ quantity: 100, unit: 'g' }))).toBe(false);
    expect(canMerge(item({ quantity: 1 }), incoming({ foodId: 'poire', quantity: 1 }))).toBe(false);
    expect(canMerge(item({}), incoming({ quantity: 100 }))).toBe(false);
  });
  it('fusionne deux articles sans quantité', () => {
    const existing = item({ unit: '' });
    expect(canMerge(existing, incoming({ unit: '' }))).toBe(true);
    expect(mergeItem(existing, incoming({ unit: '' })).quantity).toBeUndefined();
  });
});

const food = (over: Partial<Food>): Food => ({
  id: 'pomme', name: 'Pomme', aliases: [], category: 'fruits', aisleId: 'fruits-legumes',
  seasonByMonth: Array(12).fill('out') as Food['seasonByMonth'], ...over,
});

describe('saison', () => {
  it('recherche insensible aux accents et aux ligatures', () => {
    expect(normalizeText('Épinard')).toBe('epinard');
    expect(normalizeText('Œuf  de  poule')).toBe('oeuf de poule');
    const foods = [food({ id: 'epinard', name: 'Épinard', seasonByMonth: Array(12).fill('in_season') as Food['seasonByMonth'] })];
    expect(queryFoods(foods, { month: 12, text: 'epin' })).toHaveLength(1);
    expect(queryFoods(foods, { month: 12, text: 'ÉPIN' })).toHaveLength(1);
  });
  it('filtre par mois, catégorie et favoris ; la recherche voit aussi le hors-saison', () => {
    const jan = Array(12).fill('out') as Food['seasonByMonth'];
    jan[0] = 'in_season';
    const foods = [food({ id: 'orange', name: 'Orange', seasonByMonth: jan }), food({ id: 'fraise', name: 'Fraise' }), food({ id: 'carotte', name: 'Carotte', category: 'legumes', seasonByMonth: jan })];
    expect(queryFoods(foods, { month: 1 }).map((f) => f.id)).toEqual(['carotte', 'orange']);
    expect(queryFoods(foods, { month: 1, statuses: ['all_year'] })).toHaveLength(0);
    expect(queryFoods(foods, { month: 12 })).toHaveLength(0);
    expect(queryFoods(foods, { month: 1, categories: ['legumes'] }).map((f) => f.id)).toEqual(['carotte']);
    expect(queryFoods(foods, { month: 1, favoritesOnly: true, favoriteIds: new Set(['orange']) }).map((f) => f.id)).toEqual(['orange']);
    expect(queryFoods(foods, { month: 12, text: 'fraise' })).toHaveLength(1);
  });
  it('« toute l’année » et « inconnu » ne sont pas du « de saison » ; le panier ne contient que de vrais produits de saison', () => {
    expect(isInSeason('all_year')).toBe(false);
    expect(isInSeason('unknown')).toBe(false);
    expect(isInSeason('in_season')).toBe(true);
    const foods = [food({ id: 'banane', name: 'Banane', seasonByMonth: Array(12).fill('all_year') as Food['seasonByMonth'] }), food({ id: 'pomme', seasonByMonth: Array(12).fill('in_season') as Food['seasonByMonth'] })];
    expect(seasonalBasket(foods, 12, 5).map((f) => f.id)).toEqual(['pomme']);
    expect(statusIn(foods[0]!, 12)).toBe('all_year');
    expect(() => statusIn(foods[0]!, 13)).toThrow(RangeError);
  });
});
