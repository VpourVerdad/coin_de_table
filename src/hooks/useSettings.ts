import { useLiveQuery } from 'dexie-react-hooks';
import { getSettings } from '../data/repositories/settings';
import { useDb } from '../db-context';
import type { Settings } from '../domain/schemas';

/** Réglages courants ; `undefined` pendant le chargement initial. */
export function useSettings(): Settings | undefined {
  const db = useDb();
  return useLiveQuery(() => getSettings(db), [db]);
}
