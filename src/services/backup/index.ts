import type { CoinDeTableDb } from '../../data/db';
import { DEFAULT_AISLES } from '../../data/seed/aisles';
import { DEFAULT_SETTINGS } from '../../domain/schemas';
import { toLocalDate } from '../../domain/dates';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  TABLE_LABELS,
  backupSchema,
  type BackupFile,
  type BackupTableName,
} from './schema';

export { BACKUP_FORMAT, BACKUP_VERSION, TABLE_LABELS, type BackupFile, type BackupTableName };

// ---------------------------------------------------------------- encodage

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(data: string): Uint8Array<ArrayBuffer> {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Nom du fichier : `coin-de-table-AAAA-MM-JJ.json` (date locale de Paris). */
export function backupFileName(now: Date = new Date(), prefix = 'coin-de-table'): string {
  return `${prefix}-${toLocalDate(now)}.json`;
}

// ------------------------------------------------------------------ export

/** Lit toutes les tables dans une seule transaction (instantané cohérent). */
export async function exportBackup(db: CoinDeTableDb, now: Date = new Date()): Promise<BackupFile> {
  return db.transaction('r', db.tables, async () => {
    const mediaRows = await db.media.toArray();
    const media = await Promise.all(
      mediaRows.map(async (m) => ({
        id: m.id,
        mime: m.mime,
        dataBase64: bytesToBase64(new Uint8Array(await m.blob.arrayBuffer())),
        ...(m.attribution !== undefined ? { attribution: m.attribution } : {}),
      })),
    );
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: now.toISOString(),
      tables: {
        foods: await db.foods.toArray(),
        products: await db.products.toArray(),
        dietOverrides: await db.dietOverrides.toArray(),
        stockLots: await db.stockLots.toArray(),
        stockMovements: await db.stockMovements.toArray(),
        recipes: await db.recipes.toArray(),
        shoppingLists: await db.shoppingLists.toArray(),
        shoppingItems: await db.shoppingItems.toArray(),
        mealPlans: await db.mealPlans.toArray(),
        foodLogs: await db.foodLogs.toArray(),
        scanHistory: await db.scanHistory.toArray(),
        settings: await db.settings.toArray(),
        media,
        aisles: await db.aisles.toArray(),
        operations: await db.operations.toArray(),
      },
    };
  });
}

export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

// ------------------------------------------------------------------- import

export type ParseResult = { ok: true; backup: BackupFile } | { ok: false; errors: string[] };

const MAX_REPORTED_ERRORS = 8;

function formatPath(path: PropertyKey[]): string {
  return path.map((p, i) => (typeof p === 'number' ? `[${p}]` : i === 0 ? String(p) : `.${String(p)}`)).join('');
}

/** Valide un fichier de sauvegarde sans toucher à la base. */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["Ce fichier n'est pas du JSON valide."] };
  }
  if (typeof raw !== 'object' || raw === null || (raw as { format?: unknown }).format !== BACKUP_FORMAT) {
    return { ok: false, errors: ["Ce fichier n'est pas une sauvegarde Coin de Table."] };
  }
  const version = (raw as { version?: unknown }).version;
  if (typeof version === 'number' && version > BACKUP_VERSION) {
    return { ok: false, errors: ["Cette sauvegarde vient d'une version plus récente de l'application. Mets l'appli à jour."] };
  }
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, MAX_REPORTED_ERRORS).map((i) => `${formatPath(i.path)} : ${i.message}`);
    const hidden = parsed.error.issues.length - issues.length;
    return { ok: false, errors: hidden > 0 ? [...issues, `… et ${hidden} autre(s) erreur(s)`] : issues };
  }
  const duplicates = findDuplicateIds(parsed.data);
  if (duplicates.length > 0) {
    return { ok: false, errors: duplicates.map((t) => `${TABLE_LABELS[t]} : identifiants en double`) };
  }
  return { ok: true, backup: parsed.data };
}

const KEYS: Record<BackupTableName, string> = {
  foods: 'id', products: 'gtin', dietOverrides: 'gtin', stockLots: 'id', stockMovements: 'id', recipes: 'id',
  shoppingLists: 'id', shoppingItems: 'id', mealPlans: 'id', foodLogs: 'id', scanHistory: 'id', settings: 'id',
  media: 'id', aisles: 'id', operations: 'id',
};

function findDuplicateIds(backup: BackupFile): BackupTableName[] {
  const names = Object.keys(KEYS) as BackupTableName[];
  return names.filter((name) => {
    const key = KEYS[name];
    const rows = backup.tables[name] as unknown as Record<string, string>[];
    const ids = rows.map((r) => r[key]);
    return new Set(ids).size !== ids.length;
  });
}

export interface PreviewRow {
  table: BackupTableName;
  label: string;
  incoming: number;
  current: number;
}

export interface BackupPreview {
  exportedAt: string;
  rows: PreviewRow[];
  totalIncoming: number;
}

/** Compare le contenu du fichier avec les données actuelles, avant toute écriture. */
export async function previewBackup(db: CoinDeTableDb, backup: BackupFile): Promise<BackupPreview> {
  const names = Object.keys(KEYS) as BackupTableName[];
  const rows: PreviewRow[] = [];
  for (const table of names) {
    rows.push({
      table,
      label: TABLE_LABELS[table],
      incoming: backup.tables[table].length,
      current: await db.table(table).count(),
    });
  }
  return {
    exportedAt: backup.exportedAt,
    rows,
    totalIncoming: rows.reduce((sum, r) => sum + r.incoming, 0),
  };
}

export interface RestoreOptions {
  /**
   * Appelée avec l'état actuel AVANT toute écriture (ex. pour le télécharger).
   * Si elle échoue, l'import est annulé et rien n'est modifié.
   */
  saveSnapshot: (snapshot: BackupFile) => Promise<void> | void;
}

/**
 * Remplace toutes les données par celles de la sauvegarde, dans une seule transaction :
 * en cas d'erreur, la transaction est annulée et la base reste inchangée.
 */
export async function restoreBackup(db: CoinDeTableDb, backup: BackupFile, options: RestoreOptions): Promise<void> {
  const snapshot = await exportBackup(db);
  await options.saveSnapshot(snapshot);

  const t = backup.tables;
  const media = t.media.map((m) => ({
    id: m.id,
    mime: m.mime,
    blob: new Blob([base64ToBytes(m.dataBase64)], { type: m.mime }),
    ...(m.attribution !== undefined ? { attribution: m.attribution } : {}),
  }));

  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
    await db.foods.bulkAdd(t.foods);
    await db.products.bulkAdd(t.products);
    await db.dietOverrides.bulkAdd(t.dietOverrides);
    await db.stockLots.bulkAdd(t.stockLots);
    await db.stockMovements.bulkAdd(t.stockMovements);
    await db.recipes.bulkAdd(t.recipes);
    await db.shoppingLists.bulkAdd(t.shoppingLists);
    await db.shoppingItems.bulkAdd(t.shoppingItems);
    await db.mealPlans.bulkAdd(t.mealPlans);
    await db.foodLogs.bulkAdd(t.foodLogs);
    await db.scanHistory.bulkAdd(t.scanHistory);
    await db.settings.bulkAdd(t.settings);
    await db.media.bulkAdd(media);
    await db.aisles.bulkAdd(t.aisles);
    await db.operations.bulkAdd(t.operations);
    // L'application a besoin de réglages et de rayons : on les rétablit s'ils manquent.
    if (t.settings.length === 0) await db.settings.add(DEFAULT_SETTINGS);
    if (t.aisles.length === 0) await db.aisles.bulkAdd(DEFAULT_AISLES);
  });
}
