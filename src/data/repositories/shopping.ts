import { shoppingItem, type ShoppingItem, type ShoppingList, type StockLot } from '../../domain/schemas';
import { canMerge, mergeItem, type ItemInput } from '../../domain/shopping';
import { groupLots, needsRebuy, refKey } from '../../domain/stock';
import { toLocalDate } from '../../domain/dates';
import type { CoinDeTableDb } from '../db';
import { addLot } from './stock';

/** Liste active ; créée au besoin. */
export async function getOrCreateActiveList(db: CoinDeTableDb, now = new Date()): Promise<ShoppingList> {
  return db.transaction('rw', db.shoppingLists, async () => {
    const active = await db.shoppingLists.where('status').equals('active').first();
    if (active) return active;
    const list: ShoppingList = { id: crypto.randomUUID(), status: 'active', createdAt: now.toISOString() };
    await db.shoppingLists.add(list);
    return list;
  });
}

export interface AddItemInput extends ItemInput {
  aisleId: string;
}

/** Ajoute un article ; fusionne avec une ligne existante de même aliment et d'unité compatible. */
export async function addShoppingItem(db: CoinDeTableDb, input: AddItemInput, now = new Date()): Promise<ShoppingItem> {
  const list = await getOrCreateActiveList(db, now);
  return db.transaction('rw', db.shoppingItems, async () => {
    const items = await db.shoppingItems.where('listId').equals(list.id).toArray();
    const target = items.find((i) => !i.checked && canMerge(i, input));
    if (target) {
      const merged = mergeItem(target, input);
      await db.shoppingItems.put(merged);
      return merged;
    }
    const position = items.reduce((max, i) => Math.max(max, i.position ?? 0), 0) + 1;
    const item = shoppingItem.parse({
      id: crypto.randomUUID(),
      listId: list.id,
      ...(input.foodId ? { foodId: input.foodId } : {}),
      ...(input.gtin ? { gtin: input.gtin } : {}),
      ...(input.customName ? { customName: input.customName } : {}),
      ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
      unit: input.unit,
      aisleId: input.aisleId,
      checked: false,
      position,
      origins: [input.origin],
      ...(input.note ? { note: input.note } : {}),
    });
    await db.shoppingItems.add(item);
    return item;
  });
}

export async function setItemChecked(db: CoinDeTableDb, itemId: string, checked: boolean): Promise<void> {
  await db.shoppingItems.update(itemId, { checked });
}

export async function removeShoppingItem(db: CoinDeTableDb, itemId: string): Promise<void> {
  await db.shoppingItems.delete(itemId);
}

/** Échange la position de l'article avec son voisin dans le même rayon (haut / bas). */
export async function moveItem(db: CoinDeTableDb, itemId: string, direction: -1 | 1): Promise<void> {
  await db.transaction('rw', db.shoppingItems, async () => {
    const item = await db.shoppingItems.get(itemId);
    if (!item) return;
    const siblings = (await db.shoppingItems.where('listId').equals(item.listId).toArray())
      .filter((i) => i.aisleId === item.aisleId)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const index = siblings.findIndex((i) => i.id === itemId);
    const other = siblings[index + direction];
    if (index < 0 || !other) return;
    // Positions réaffectées de façon dense pour éviter les égalités.
    const reordered = [...siblings];
    reordered[index] = other;
    reordered[index + direction] = item;
    const base = Math.min(...siblings.map((i) => i.position ?? 0));
    await Promise.all(reordered.map((it, n) => db.shoppingItems.update(it.id, { position: base + n })));
  });
}

/**
 * Ajoute à la liste les références à racheter (absentes ou sous le seuil), sans doublon :
 * une référence déjà sur la liste active n'est pas ajoutée une seconde fois.
 */
export async function addLowStockToList(
  db: CoinDeTableDb,
  resolveAisle: (ref: { foodId?: string }) => string,
): Promise<{ added: number; skipped: number }> {
  const lots = await db.stockLots.toArray();
  const list = await getOrCreateActiveList(db);
  const existing = await db.shoppingItems.where('listId').equals(list.id).toArray();
  const onList = new Set(existing.filter((i) => !i.checked).map((i) => refKey(i)));
  let added = 0;
  let skipped = 0;
  const seen = new Set<string>();
  for (const g of groupLots(lots).filter(needsRebuy)) {
    const first = g.lots[0];
    if (!first) continue;
    const key = refKey(first);
    if (onList.has(key) || seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);
    const aisleId = resolveAisle({ ...(first.foodId ? { foodId: first.foodId } : {}) });
    await addShoppingItem(db, {
      ...(first.foodId ? { foodId: first.foodId } : {}),
      ...(first.gtin ? { gtin: first.gtin } : {}),
      ...(first.customName ? { customName: first.customName } : {}),
      unit: '',
      aisleId,
      origin: 'stock-faible',
    });
    added += 1;
  }
  return { added, skipped };
}

export interface Purchase {
  itemId: string;
  /** Quantité réellement achetée ; `null` si elle n'est pas connue (mode « présent »). */
  quantity: number | null;
  unit: string;
  location: StockLot['location'];
}

export interface CompleteResult {
  alreadyApplied: boolean;
  transferred: number;
  carriedOver: number;
}

/**
 * Termine la liste active : les articles cochés rejoignent le stock avec les quantités réellement
 * achetées. Idempotent : le même `operationId` (ou une liste déjà terminée) ne transfère rien de plus.
 * Les articles non cochés sont reportés sur une nouvelle liste active si `carryOver`, sinon supprimés.
 */
export async function completeShoppingList(
  db: CoinDeTableDb,
  listId: string,
  purchases: readonly Purchase[],
  opts: { operationId: string; carryOver: boolean; now?: Date },
): Promise<CompleteResult> {
  const now = opts.now ?? new Date();
  return db.transaction(
    'rw',
    [db.shoppingLists, db.shoppingItems, db.stockLots, db.stockMovements, db.operations],
    async () => {
      const list = await db.shoppingLists.get(listId);
      if (!list || list.status !== 'active' || (await db.operations.get(opts.operationId))) {
        return { alreadyApplied: true, transferred: 0, carriedOver: 0 };
      }
      await db.operations.add({ id: opts.operationId, type: 'courses-terminees', createdAt: now.toISOString() });
      const items = await db.shoppingItems.where('listId').equals(listId).toArray();
      const byId = new Map(purchases.map((p) => [p.itemId, p]));
      let transferred = 0;
      for (const item of items.filter((i) => i.checked)) {
        const purchase = byId.get(item.id);
        if (!purchase) continue;
        if (purchase.quantity !== null && purchase.quantity === 0) continue;
        await addLot(
          db,
          {
            ...(item.foodId ? { foodId: item.foodId } : {}),
            ...(item.gtin ? { gtin: item.gtin } : {}),
            ...(item.customName ? { customName: item.customName } : {}),
            location: purchase.location,
            quantity: purchase.quantity,
            unit: purchase.quantity === null ? '' : purchase.unit,
            present: true,
            acquiredAt: toLocalDate(now),
          },
          { operationId: opts.operationId, reason: 'courses', now },
        );
        transferred += 1;
      }
      await db.shoppingLists.update(listId, { status: 'completed', completedAt: now.toISOString() });
      const rest = items.filter((i) => !i.checked);
      let carriedOver = 0;
      if (opts.carryOver && rest.length > 0) {
        const next: ShoppingList = { id: crypto.randomUUID(), status: 'active', createdAt: now.toISOString() };
        await db.shoppingLists.add(next);
        await db.shoppingItems.bulkPut(rest.map((i) => ({ ...i, listId: next.id })));
        carriedOver = rest.length;
      }
      return { alreadyApplied: false, transferred, carriedOver };
    },
  );
}
