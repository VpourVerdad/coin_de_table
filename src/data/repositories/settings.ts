import { DEFAULT_SETTINGS, settings as settingsSchema, type Settings } from '../../domain/schemas';
import type { CoinDeTableDb } from '../db';

export async function getSettings(db: CoinDeTableDb): Promise<Settings> {
  return (await db.settings.get('app')) ?? DEFAULT_SETTINGS;
}

/** Met à jour les réglages après validation ; rejette si la valeur est invalide. */
export async function updateSettings(
  db: CoinDeTableDb,
  patch: Partial<Omit<Settings, 'id' | 'locale'>>,
): Promise<Settings> {
  const next = settingsSchema.parse({ ...(await getSettings(db)), ...patch });
  await db.settings.put(next);
  return next;
}
