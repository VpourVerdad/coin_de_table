import {
  stockLot,
  type StockLot,
  type StockMovement,
} from '../../domain/schemas';
import { applyDelta, setPresence, StockError, stateOf, type LotState } from '../../domain/stock';
import type { CoinDeTableDb } from '../db';

export type NewLot = Omit<StockLot, 'id' | 'present'> & { present?: boolean };

export function newOperation(db: CoinDeTableDb, type: string, operationId: string, createdAt: string) {
  return db.operations.add({ id: operationId, type, createdAt });
}

export async function writeMovement(
  db: CoinDeTableDb,
  lot: StockLot,
  next: LotState,
  reason: string,
  operationId: string,
  now: Date,
): Promise<void> {
  const previous = stateOf(lot);
  const movement: StockMovement = {
    id: crypto.randomUUID(),
    lotId: lot.id,
    previousState: previous,
    nextState: next,
    reason,
    operationId,
    createdAt: now.toISOString(),
  };
  if (previous.quantity !== null && next.quantity !== null) movement.delta = next.quantity - previous.quantity;
  await db.stockMovements.add(movement);
  await db.stockLots.put({ ...lot, ...next });
}

/** Ajoute un lot (achat, saisie libre). Quantité `null` = mode « présent / absent ». */
export async function addLot(
  db: CoinDeTableDb,
  input: NewLot,
  opts: { operationId?: string; reason?: string; now?: Date } = {},
): Promise<StockLot> {
  const now = opts.now ?? new Date();
  const operationId = opts.operationId ?? crypto.randomUUID();
  const lot = stockLot.parse({ ...input, id: crypto.randomUUID(), present: input.present ?? (input.quantity === null || input.quantity > 0) });
  await db.transaction('rw', db.stockLots, db.stockMovements, db.operations, async () => {
    if (!(await db.operations.get(operationId))) await newOperation(db, 'stock-ajout', operationId, now.toISOString());
    const empty: StockLot = { ...lot, quantity: lot.quantity === null ? null : 0, present: false };
    await db.stockLots.add(empty);
    await writeMovement(db, empty, stateOf(lot), opts.reason ?? 'ajout', operationId, now);
  });
  return lot;
}

async function mustGet(db: CoinDeTableDb, lotId: string): Promise<StockLot> {
  const lot = await db.stockLots.get(lotId);
  if (!lot) throw new StockError('Lot introuvable');
  return lot;
}

/** Variation relative (+ / −) d'un lot, avec mouvement. Refuse un stock négatif. */
export async function adjustLot(db: CoinDeTableDb, lotId: string, delta: number, reason = 'correction', now = new Date()): Promise<StockLot> {
  return db.transaction('rw', db.stockLots, db.stockMovements, db.operations, async () => {
    const lot = await mustGet(db, lotId);
    const next = applyDelta(lot, delta);
    const operationId = crypto.randomUUID();
    await newOperation(db, 'stock-ajustement', operationId, now.toISOString());
    await writeMovement(db, lot, next, reason, operationId, now);
    return (await mustGet(db, lotId));
  });
}

/** Fixe la quantité exacte (correction d'inventaire). */
export async function setLotQuantity(db: CoinDeTableDb, lotId: string, quantity: number, now = new Date()): Promise<StockLot> {
  if (!Number.isFinite(quantity) || quantity < 0) throw new StockError('La quantité doit être positive ou nulle');
  return db.transaction('rw', db.stockLots, db.stockMovements, db.operations, async () => {
    const lot = await mustGet(db, lotId);
    const operationId = crypto.randomUUID();
    await newOperation(db, 'stock-correction', operationId, now.toISOString());
    await writeMovement(db, lot, { quantity, present: quantity > 0 }, 'correction', operationId, now);
    return mustGet(db, lotId);
  });
}

/** Mode simple : présent / absent. */
export async function setLotPresence(db: CoinDeTableDb, lotId: string, present: boolean, now = new Date()): Promise<StockLot> {
  return db.transaction('rw', db.stockLots, db.stockMovements, db.operations, async () => {
    const lot = await mustGet(db, lotId);
    const operationId = crypto.randomUUID();
    await newOperation(db, 'stock-presence', operationId, now.toISOString());
    await writeMovement(db, lot, setPresence(present), present ? 'présent' : 'absent', operationId, now);
    return mustGet(db, lotId);
  });
}

/** « Consommé » : le lot passe à zéro (ou absent) mais reste visible. */
export async function consumeLot(db: CoinDeTableDb, lotId: string, now = new Date()): Promise<StockLot> {
  const lot = await mustGet(db, lotId);
  if (lot.quantity === null) return setLotPresence(db, lotId, false, now);
  return db.transaction('rw', db.stockLots, db.stockMovements, db.operations, async () => {
    const current = await mustGet(db, lotId);
    const operationId = crypto.randomUUID();
    await newOperation(db, 'stock-consomme', operationId, now.toISOString());
    await writeMovement(db, current, { quantity: 0, present: false }, 'consommé', operationId, now);
    return mustGet(db, lotId);
  });
}

/** « Jeter » : comme consommé, avec une raison facultative. */
export async function discardLot(db: CoinDeTableDb, lotId: string, reason?: string, now = new Date()): Promise<StockLot> {
  return db.transaction('rw', db.stockLots, db.stockMovements, db.operations, async () => {
    const lot = await mustGet(db, lotId);
    const operationId = crypto.randomUUID();
    await newOperation(db, 'stock-jete', operationId, now.toISOString());
    const next: LotState = lot.quantity === null ? { quantity: null, present: false } : { quantity: 0, present: false };
    await writeMovement(db, lot, next, reason ? `jeté : ${reason}` : 'jeté', operationId, now);
    return mustGet(db, lotId);
  });
}

/**
 * Supprime définitivement un lot et son historique (action explicite de l'utilisateur,
 * contrairement à « Consommé » / « Jeter » qui gardent le lot visible à zéro).
 */
export async function deleteLot(db: CoinDeTableDb, lotId: string): Promise<void> {
  await db.transaction('rw', db.stockLots, db.stockMovements, async () => {
    await mustGet(db, lotId);
    await db.stockMovements.where('lotId').equals(lotId).delete();
    await db.stockLots.delete(lotId);
  });
}

/** Historique des mouvements d'un lot, du plus récent au plus ancien. */
export async function lotHistory(db: CoinDeTableDb, lotId: string): Promise<StockMovement[]> {
  const rows = await db.stockMovements.where('lotId').equals(lotId).toArray();
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
