import type { StockLot } from './schemas';
import { baseUnit, dimensionOf, round, toBase, type Dimension } from './units';

/** Clé d'une référence (aliment, produit ou nom libre). */
export function refKey(ref: { foodId?: string; gtin?: string; customName?: string }): string {
  if (ref.foodId) return `food:${ref.foodId}`;
  if (ref.gtin) return `gtin:${ref.gtin}`;
  return `custom:${(ref.customName ?? '').trim().toLowerCase()}`;
}

/** Quantités agrégées d'une référence pour une dimension (SPEC.md : « 1 pièce et 100 g restent séparés »). */
export interface StockGroup {
  key: string;
  dimension: Dimension;
  /** Unité de base (g, ml, pièce) dans laquelle `quantity` et `threshold` sont exprimés. */
  unit: string;
  lots: StockLot[];
  /** Somme des quantités connues, en unité de base. Les quantités inconnues ne sont jamais ajoutées. */
  quantity: number;
  /** Au moins un lot présent dont la quantité est inconnue (mode simple présent / absent). */
  hasUnknownPresent: boolean;
  /** Seuil de réapprovisionnement agrégé (le plus élevé des seuils renseignés), en unité de base. */
  threshold?: number;
}

export type StockLevel = 'available' | 'low' | 'empty';

export function groupLots(lots: readonly StockLot[]): StockGroup[] {
  const groups = new Map<string, StockGroup>();
  for (const lot of lots) {
    const dimension = dimensionOf(lot.unit);
    const key = `${refKey(lot)}|${dimension}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, dimension, unit: baseUnit(dimension), lots: [], quantity: 0, hasUnknownPresent: false };
      groups.set(key, g);
    }
    g.lots.push(lot);
    if (lot.quantity === null) {
      if (lot.present) g.hasUnknownPresent = true;
    } else {
      g.quantity = round(g.quantity + toBase(lot.quantity, lot.unit));
    }
    if (lot.threshold !== undefined) {
      const t = toBase(lot.threshold, lot.unit);
      g.threshold = g.threshold === undefined ? t : Math.max(g.threshold, t);
    }
  }
  return [...groups.values()];
}

/** Niveau d'un groupe : épuisé (rien de disponible), faible (<= seuil) ou disponible. */
export function levelOf(g: StockGroup): StockLevel {
  if (g.quantity === 0 && !g.hasUnknownPresent) return 'empty';
  if (g.threshold !== undefined && !g.hasUnknownPresent && g.quantity <= g.threshold) return 'low';
  return 'available';
}

/** « À racheter » : absent ou quantité <= seuil (SPEC.md). */
export function needsRebuy(g: StockGroup): boolean {
  return levelOf(g) !== 'available';
}

/** Un lot daté : proche si la date est dans `days` jours (inclus) ou dépassée. Dates locales AAAA-MM-JJ. */
export function isExpiringSoon(lot: Pick<StockLot, 'expiryDate'>, today: string, days = 3): boolean {
  if (!lot.expiryDate) return false;
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + days);
  return lot.expiryDate <= limit.toISOString().slice(0, 10);
}

export class StockError extends Error {}

export interface LotState {
  quantity: number | null;
  present: boolean;
}

export function stateOf(lot: Pick<StockLot, 'quantity' | 'present'>): LotState {
  return { quantity: lot.quantity, present: lot.present };
}

/**
 * Nouvel état après variation de `delta` (dans l'unité du lot). Jamais de stock négatif :
 * un retrait supérieur au stock est refusé. Un lot de quantité inconnue ne se calcule pas.
 */
export function applyDelta(lot: Pick<StockLot, 'quantity' | 'present'>, delta: number): LotState {
  if (!Number.isFinite(delta)) throw new StockError('Variation invalide');
  if (lot.quantity === null) throw new StockError('Quantité inconnue : impossible de calculer, utilise « présent / absent »');
  const next = round(lot.quantity + delta);
  if (next < 0) throw new StockError('Stock insuffisant : la quantité ne peut pas être négative');
  return { quantity: next, present: next > 0 };
}

/** Mode simple : bascule présent / absent sans inventer de quantité. */
export function setPresence(present: boolean): LotState {
  return { quantity: null, present };
}
