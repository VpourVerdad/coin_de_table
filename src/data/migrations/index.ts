import type Dexie from 'dexie';

/**
 * Migrations Dexie versionnées. Règle : on n'édite jamais une version existante,
 * on ajoute une nouvelle `db.version(n)` avec son `upgrade` si des données changent.
 */
export const SCHEMA_V1 = {
  foods: 'id, name, category, aisleId, *aliases',
  products: 'gtin, name, fetchedAt',
  dietOverrides: 'gtin, updatedAt',
  stockLots: 'id, foodId, gtin, location, expiryDate',
  stockMovements: 'id, lotId, operationId, createdAt',
  recipes: 'id, title, favorite, updatedAt, *tags',
  shoppingLists: 'id, status, createdAt',
  shoppingItems: 'id, listId, aisleId, checked',
  mealPlans: 'id, localDate, slot, recipeId',
  foodLogs: 'id, localDate, operationId',
  scanHistory: 'id, gtin, scannedAt',
  settings: 'id',
  media: 'id',
  aisles: 'id, order',
  operations: 'id, type, createdAt',
} as const;

export function applyMigrations(db: Dexie): void {
  db.version(1).stores(SCHEMA_V1);
}

/** Noms des tables, dans l'ordre utilisé par les sauvegardes. */
export const TABLE_NAMES = Object.keys(SCHEMA_V1) as (keyof typeof SCHEMA_V1)[];
