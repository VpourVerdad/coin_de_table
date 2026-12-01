import { z } from 'zod';
import {
  aisle,
  dietOverride,
  food,
  foodLog,
  mealPlan,
  operation,
  product,
  recipe,
  scanHistory,
  settings,
  shoppingItem,
  shoppingList,
  stockLot,
  stockMovement,
} from '../../domain/schemas';

export const BACKUP_FORMAT = 'coin-de-table-backup' as const;
/** Version du format de sauvegarde (indépendante de la version du schéma Dexie). */
export const BACKUP_VERSION = 1;

const mediaBackup = z.object({
  id: z.string().min(1),
  mime: z.string().min(1),
  dataBase64: z.string(),
  attribution: z.string().optional(),
});

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.iso.datetime(),
  tables: z.object({
    foods: z.array(food),
    products: z.array(product),
    dietOverrides: z.array(dietOverride),
    stockLots: z.array(stockLot),
    stockMovements: z.array(stockMovement),
    recipes: z.array(recipe),
    shoppingLists: z.array(shoppingList),
    shoppingItems: z.array(shoppingItem),
    mealPlans: z.array(mealPlan),
    foodLogs: z.array(foodLog),
    scanHistory: z.array(scanHistory),
    settings: z.array(settings),
    media: z.array(mediaBackup),
    aisles: z.array(aisle),
    operations: z.array(operation),
  }),
});

export type BackupFile = z.infer<typeof backupSchema>;
export type BackupTables = BackupFile['tables'];
export type BackupTableName = keyof BackupTables;

/** Libellés français des tables, pour l'aperçu avant import. */
export const TABLE_LABELS: Record<BackupTableName, string> = {
  foods: 'Aliments personnalisés',
  products: 'Produits scannés',
  dietOverrides: 'Corrections de statut',
  stockLots: 'Lots du garde-manger',
  stockMovements: 'Mouvements de stock',
  recipes: 'Recettes',
  shoppingLists: 'Listes de courses',
  shoppingItems: 'Articles de courses',
  mealPlans: 'Repas planifiés',
  foodLogs: 'Journal alimentaire',
  scanHistory: 'Historique de scans',
  settings: 'Réglages',
  media: 'Photos',
  aisles: 'Rayons',
  operations: 'Opérations',
};
