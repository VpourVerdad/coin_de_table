import Dexie, { type EntityTable } from 'dexie';
import {
  DEFAULT_SETTINGS,
  type Aisle,
  type DietOverride,
  type Food,
  type FoodLog,
  type MealPlan,
  type Media,
  type Operation,
  type Product,
  type Recipe,
  type Settings,
  type ShoppingItem,
  type ShoppingList,
  type StockLot,
  type StockMovement,
} from '../domain/schemas';
import { applyMigrations } from './migrations';
import { DEFAULT_AISLES } from './seed/aisles';

export interface ScanHistoryRow {
  id: string;
  gtin: string;
  scannedAt: string;
}

export class CoinDeTableDb extends Dexie {
  foods!: EntityTable<Food, 'id'>;
  products!: EntityTable<Product, 'gtin'>;
  dietOverrides!: EntityTable<DietOverride, 'gtin'>;
  stockLots!: EntityTable<StockLot, 'id'>;
  stockMovements!: EntityTable<StockMovement, 'id'>;
  recipes!: EntityTable<Recipe, 'id'>;
  shoppingLists!: EntityTable<ShoppingList, 'id'>;
  shoppingItems!: EntityTable<ShoppingItem, 'id'>;
  mealPlans!: EntityTable<MealPlan, 'id'>;
  foodLogs!: EntityTable<FoodLog, 'id'>;
  scanHistory!: EntityTable<ScanHistoryRow, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  media!: EntityTable<Media, 'id'>;
  aisles!: EntityTable<Aisle, 'id'>;
  operations!: EntityTable<Operation, 'id'>;

  constructor(name = 'coin-de-table') {
    super(name);
    applyMigrations(this);
    // Données initiales à la création de la base uniquement.
    this.on('populate', (tx) => {
      void tx.table('aisles').bulkAdd(DEFAULT_AISLES);
      void tx.table('settings').add(DEFAULT_SETTINGS);
    });
  }
}

let shared: CoinDeTableDb | undefined;

/** Base partagée de l'application (créée à la demande, jamais à l'import du module). */
export function getDb(): CoinDeTableDb {
  shared ??= new CoinDeTableDb();
  return shared;
}
