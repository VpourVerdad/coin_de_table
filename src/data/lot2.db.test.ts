import { afterEach, describe, expect, it } from 'vitest';
import { createTestDb, disposeTestDbs } from '../test/helpers';
import { CATALOGUE_VERSION, ensureCatalogue, loadCatalogue, toggleFavorite } from './repositories/catalogue';
import { getSettings } from './repositories/settings';
import { addLowStockToList, addShoppingItem, completeShoppingList, getOrCreateActiveList, moveItem, setItemChecked } from './repositories/shopping';
import { addLot, adjustLot, consumeLot, discardLot, lotHistory, setLotPresence } from './repositories/stock';
import { StockError } from '../domain/stock';

afterEach(disposeTestDbs);

describe('catalogue', () => {
  it('se charge une seule fois, valide, et conserve les favoris', async () => {
    const db = createTestDb();
    expect(await ensureCatalogue(db)).toBe(true);
    expect(await ensureCatalogue(db)).toBe(false);
    expect(await db.foods.count()).toBe(loadCatalogue().length);
    expect((await getSettings(db)).catalogueVersion).toBe(CATALOGUE_VERSION);
    expect(await toggleFavorite(db, 'pomme')).toBe(true);
    expect((await getSettings(db)).favoriteFoodIds).toEqual(['pomme']);
    expect(await toggleFavorite(db, 'pomme')).toBe(false);
  });
  it('n’invente aucun mois : seules les entrées sourcées sont « de saison »', () => {
    for (const f of loadCatalogue()) {
      if (f.seasonByMonth.includes('in_season')) expect(f.seasonSource).toMatch(/ADEME/);
      if (f.seasonByMonth.includes('unknown')) expect(f.seasonByMonth.every((s) => s === 'unknown')).toBe(true);
      expect(f.seasonNote).toBeTruthy();
    }
    const pomme = loadCatalogue().find((f) => f.id === 'pomme');
    expect(pomme?.seasonByMonth.slice(4, 7)).toEqual(['out', 'out', 'out']);
  });
});

describe('stock', () => {
  it('journalise chaque mouvement et refuse un stock négatif', async () => {
    const db = createTestDb();
    const lot = await addLot(db, { customName: 'Riz', location: 'placard', quantity: 500, unit: 'g' });
    await adjustLot(db, lot.id, -200);
    await expect(adjustLot(db, lot.id, -301)).rejects.toThrow(StockError);
    expect((await db.stockLots.get(lot.id))?.quantity).toBe(300);
    const history = await lotHistory(db, lot.id);
    expect(history).toHaveLength(2);
    expect(history.map((m) => m.delta).sort()).toEqual([-200, 500]);
  });
  it('consommé / jeté laissent le lot visible à zéro ; mode simple sans quantité inventée', async () => {
    const db = createTestDb();
    const a = await addLot(db, { customName: 'Lait', location: 'frigo', quantity: 1, unit: 'l' });
    await consumeLot(db, a.id);
    expect(await db.stockLots.get(a.id)).toMatchObject({ quantity: 0, present: false });
    const b = await addLot(db, { customName: 'Sel', location: 'placard', quantity: null, unit: '' });
    expect(b).toMatchObject({ quantity: null, present: true });
    await expect(adjustLot(db, b.id, -1)).rejects.toThrow(StockError);
    await setLotPresence(db, b.id, false);
    expect(await db.stockLots.get(b.id)).toMatchObject({ quantity: null, present: false });
    const c = await addLot(db, { customName: 'Pain', location: 'autres', quantity: 2, unit: 'piece' });
    await discardLot(db, c.id, 'moisi');
    expect((await lotHistory(db, c.id))[0]?.reason).toBe('jeté : moisi');
  });
});

describe('courses', () => {
  it('fusionne les ajouts du même aliment sans doublon de ligne', async () => {
    const db = createTestDb();
    await addShoppingItem(db, { foodId: 'pomme', quantity: 500, unit: 'g', aisleId: 'fruits-legumes', origin: 'manuel' });
    await addShoppingItem(db, { foodId: 'pomme', quantity: 1, unit: 'kg', aisleId: 'fruits-legumes', origin: 'saison' });
    await addShoppingItem(db, { foodId: 'pomme', quantity: 2, unit: 'piece', aisleId: 'fruits-legumes', origin: 'manuel' });
    const items = await db.shoppingItems.toArray();
    expect(items).toHaveLength(2);
    expect(items.find((i) => i.unit === 'g')?.quantity).toBe(1500);
  });
  it('terminer deux fois ne double pas le stock (idempotent)', async () => {
    const db = createTestDb();
    const a = await addShoppingItem(db, { customName: 'Riz', quantity: 1, unit: 'kg', aisleId: 'epicerie', origin: 'manuel' });
    const b = await addShoppingItem(db, { customName: 'Thé', unit: '', aisleId: 'epicerie', origin: 'manuel' });
    await addShoppingItem(db, { customName: 'Huile', unit: '', aisleId: 'epicerie', origin: 'manuel' });
    await setItemChecked(db, a.id, true);
    await setItemChecked(db, b.id, true);
    const list = await getOrCreateActiveList(db);
    const purchases = [
      { itemId: a.id, quantity: 750, unit: 'g', location: 'placard' as const },
      { itemId: b.id, quantity: null, unit: '', location: 'placard' as const },
    ];
    const opts = { operationId: crypto.randomUUID(), carryOver: true };
    const first = await completeShoppingList(db, list.id, purchases, opts);
    const again = await completeShoppingList(db, list.id, purchases, opts);
    const withNewOperation = await completeShoppingList(db, list.id, purchases, { operationId: crypto.randomUUID(), carryOver: true });
    expect(first).toEqual({ alreadyApplied: false, transferred: 2, carriedOver: 1 });
    expect(again.alreadyApplied).toBe(true);
    expect(withNewOperation.alreadyApplied).toBe(true);
    const lots = await db.stockLots.toArray();
    expect(lots).toHaveLength(2);
    expect(lots.find((l) => l.customName === 'Riz')?.quantity).toBe(750);
    expect(lots.find((l) => l.customName === 'Thé')).toMatchObject({ quantity: null, present: true });
    expect((await db.shoppingLists.get(list.id))?.status).toBe('completed');
    const active = await getOrCreateActiveList(db);
    expect(active.id).not.toBe(list.id);
    expect((await db.shoppingItems.where('listId').equals(active.id).toArray()).map((i) => i.customName)).toEqual(['Huile']);
  });
  it('ajoute les produits à racheter sans doublon', async () => {
    const db = createTestDb();
    await addLot(db, { foodId: 'riz', location: 'placard', quantity: 0, unit: 'g' });
    await addLot(db, { foodId: 'lentille', location: 'placard', quantity: 50, unit: 'g', threshold: 100 });
    await addLot(db, { foodId: 'pates', location: 'placard', quantity: 500, unit: 'g', threshold: 100 });
    const aisle = () => 'epicerie';
    expect(await addLowStockToList(db, aisle)).toEqual({ added: 2, skipped: 0 });
    expect(await addLowStockToList(db, aisle)).toEqual({ added: 0, skipped: 2 });
    expect(await db.shoppingItems.count()).toBe(2);
  });
  it('réordonne dans un rayon', async () => {
    const db = createTestDb();
    const a = await addShoppingItem(db, { customName: 'A', unit: '', aisleId: 'epicerie', origin: 'manuel' });
    await addShoppingItem(db, { customName: 'B', unit: '', aisleId: 'epicerie', origin: 'manuel' });
    await moveItem(db, a.id, 1);
    const sorted = (await db.shoppingItems.toArray()).sort((x, y) => (x.position ?? 0) - (y.position ?? 0));
    expect(sorted.map((i) => i.customName)).toEqual(['B', 'A']);
  });
});
