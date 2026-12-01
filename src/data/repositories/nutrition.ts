import { z } from 'zod';
import { foodLog, nutrientsPer100, type FoodLog, type Settings } from '../../domain/schemas';
import type { CoinDeTableDb } from '../db';
import { getSettings, updateSettings } from './settings';

/** Entrée de journal avant enregistrement (l'identifiant et l'opération sont attribués à l'écriture). */
export type LogDraft = Omit<FoodLog, 'id' | 'operationId'>;

export async function addLogEntry(db: CoinDeTableDb, draft: LogDraft, operationId?: string): Promise<FoodLog> {
  const entry = foodLog.parse({ ...draft, id: crypto.randomUUID(), ...(operationId ? { operationId } : {}) });
  await db.foodLogs.add(entry);
  return entry;
}

export async function removeLogEntry(db: CoinDeTableDb, id: string): Promise<void> {
  await db.foodLogs.delete(id);
}

/** Entrées du journal pour les dates `from` à `to` incluses (AAAA-MM-JJ). */
export async function logsBetween(db: CoinDeTableDb, from: string, to: string): Promise<FoodLog[]> {
  return db.foodLogs.where('localDate').between(from, to, true, true).toArray();
}

/** Objectifs facultatifs, saisis par l'utilisateur. Une valeur vide retire l'objectif. */
export async function setTargets(db: CoinDeTableDb, targets: NonNullable<Settings['targets']>): Promise<void> {
  const clean = Object.fromEntries(Object.entries(targets).filter(([, v]) => typeof v === 'number' && v >= 0));
  await updateSettings(db, { targets: clean });
}

/** Enregistre (ou retire avec `null`) les valeurs pour 100 g / 100 ml d'un aliment du catalogue. */
export async function setFoodNutrients(db: CoinDeTableDb, foodId: string, nutrients: z.infer<typeof nutrientsPer100> | null): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = { ...((await getSettings(db)).foodNutrients ?? {}) };
    if (nutrients === null) delete current[foodId];
    else current[foodId] = nutrientsPer100.parse(nutrients);
    await updateSettings(db, { foodNutrients: current });
  });
}

/* ---------- Import de valeurs nutritionnelles (JSON versionné) ---------- */

const FORMAT = 'coin-de-table-nutriments';
const importItem = z.object({
  foodId: z.string().min(1),
  per: z.enum(['100g', '100ml']),
  proteinG: z.number().nonnegative().nullable().optional(),
  ironMg: z.number().nonnegative().nullable().optional(),
  b12Ug: z.number().nonnegative().nullable().optional(),
});
const importFile = z.object({
  format: z.literal(FORMAT),
  version: z.literal(1),
  /** Origine des valeurs, affichée à côté de chaque total (ex. « Ciqual 2020, ANSES »). */
  source: z.string().min(1),
  sourceVersion: z.string().optional(),
  items: z.array(z.unknown()),
});

export type NutrientImport =
  | { ok: true; entries: { foodId: string; nutrients: z.infer<typeof nutrientsPer100> }[]; ignored: number }
  | { ok: false; error: string };

export function parseNutrientImport(text: string, knownFoodIds: ReadonlySet<string>): NutrientImport {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Ce fichier n’est pas un JSON lisible.' };
  }
  const file = importFile.safeParse(data);
  if (!file.success) return { ok: false, error: 'Ce fichier n’est pas un export de valeurs nutritionnelles Coin de Table.' };
  const entries: { foodId: string; nutrients: z.infer<typeof nutrientsPer100> }[] = [];
  let ignored = 0;
  for (const raw of file.data.items) {
    const item = importItem.safeParse(raw);
    if (!item.success || !knownFoodIds.has(item.data.foodId)) {
      ignored += 1;
      continue;
    }
    const { foodId, per, ...values } = item.data;
    entries.push({ foodId, nutrients: { per, values, source: file.data.source, ...(file.data.sourceVersion ? { version: file.data.sourceVersion } : {}) } });
  }
  if (entries.length === 0) return { ok: false, error: 'Aucune valeur utilisable dans ce fichier.' };
  return { ok: true, entries, ignored };
}

export async function importFoodNutrients(db: CoinDeTableDb, entries: readonly { foodId: string; nutrients: z.infer<typeof nutrientsPer100> }[]): Promise<number> {
  await db.transaction('rw', db.settings, async () => {
    const current = { ...((await getSettings(db)).foodNutrients ?? {}) };
    for (const e of entries) current[e.foodId] = e.nutrients;
    await updateSettings(db, { foodNutrients: current });
  });
  return entries.length;
}
