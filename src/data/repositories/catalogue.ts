import catalogue from '../seed/catalogue.json';
import { food, type Food } from '../../domain/schemas';
import type { CoinDeTableDb } from '../db';
import { getSettings, updateSettings } from './settings';

export const CATALOGUE_VERSION: string = catalogue.version;

/** Aliments du catalogue embarqué, validés. */
export function loadCatalogue(): Food[] {
  return catalogue.foods.map((f) => food.parse(f));
}

/**
 * Charge le catalogue dans Dexie s'il est absent ou obsolète. Idempotent.
 * Le catalogue n'est pas modifiable par l'utilisateur (favoris et stock sont stockés ailleurs).
 */
export async function ensureCatalogue(db: CoinDeTableDb): Promise<boolean> {
  const current = await getSettings(db);
  if (current.catalogueVersion === CATALOGUE_VERSION && (await db.foods.count()) > 0) return false;
  await db.transaction('rw', db.foods, db.settings, async () => {
    await db.foods.bulkPut(loadCatalogue());
    await updateSettings(db, { catalogueVersion: CATALOGUE_VERSION });
  });
  return true;
}

export async function toggleFavorite(db: CoinDeTableDb, foodId: string): Promise<boolean> {
  // Transaction : lecture et écriture atomiques (pas de favori perdu si deux écritures se croisent).
  return db.transaction('rw', db.settings, async () => {
    const current = new Set((await getSettings(db)).favoriteFoodIds ?? []);
    const isFavorite = !current.has(foodId);
    if (isFavorite) current.add(foodId);
    else current.delete(foodId);
    await updateSettings(db, { favoriteFoodIds: [...current] });
    return isFavorite;
  });
}
