import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useDb } from '../db-context';
import type { Food } from '../domain/schemas';
import { useSettings } from './useSettings';

/** Catalogue d'aliments ; `undefined` pendant le chargement. */
export function useFoods(): Food[] | undefined {
  const db = useDb();
  return useLiveQuery(() => db.foods.toArray(), [db]);
}

export function useFoodIndex(): ReadonlyMap<string, Food> {
  const foods = useFoods();
  return useMemo(() => new Map((foods ?? []).map((f) => [f.id, f])), [foods]);
}

export function useFavoriteIds(): ReadonlySet<string> {
  const settings = useSettings();
  return useMemo(() => new Set(settings?.favoriteFoodIds ?? []), [settings?.favoriteFoodIds]);
}
