import { CoinDeTableDb } from '../data/db';
import type { DietOverride, Media, Recipe, StockLot } from '../domain/schemas';

const opened: CoinDeTableDb[] = [];

/** Base isolée pour un test (fake-indexeddb, nom unique). */
export function createTestDb(name = `test-${crypto.randomUUID()}`): CoinDeTableDb {
  const db = new CoinDeTableDb(name);
  opened.push(db);
  return db;
}

export async function disposeTestDbs(): Promise<void> {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
}

const NOW = '2026-12-01T20:00:00.000Z';

export function makeRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: crypto.randomUUID(),
    title: 'Velouté de topinambour',
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 20,
    ingredients: [
      { id: crypto.randomUUID(), customName: 'Topinambours', quantity: 500, unit: 'g', optional: false },
      { id: crypto.randomUUID(), customName: 'Noisettes', unit: '', optional: true },
    ],
    steps: ['Éplucher', 'Cuire', 'Mixer'],
    tags: ['hiver'],
    favorite: true,
    source: 'Recette personnelle',
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeOverride(overrides: Partial<DietOverride> = {}): DietOverride {
  return {
    gtin: '3017620422003',
    assessment: {
      vegetarian: 'YES',
      vegan: 'NO',
      evidence: [{ kind: 'label', text: 'Étiquette relue' }],
      source: 'Correction locale',
      assessedAt: NOW,
    },
    reason: 'Présure microbienne indiquée sur le paquet',
    sourceKind: 'label',
    note: 'Photo prise en magasin',
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeLot(overrides: Partial<StockLot> = {}): StockLot {
  return {
    id: crypto.randomUUID(),
    customName: 'Riz basmati',
    location: 'placard',
    quantity: 500,
    unit: 'g',
    present: true,
    ...overrides,
  };
}

export function makeMedia(bytes: number[] = [1, 2, 3, 250, 251, 252]): Media {
  return { id: 'photo-1', mime: 'image/png', blob: new Blob([new Uint8Array(bytes)], { type: 'image/png' }), attribution: 'Moi' };
}
