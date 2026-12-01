import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../domain/schemas';
import { createTestDb, disposeTestDbs } from '../test/helpers';
import { CoinDeTableDb } from './db';
import { TABLE_NAMES } from './migrations';
import { getSettings, updateSettings } from './repositories/settings';

afterEach(disposeTestDbs);

describe('base Dexie', () => {
  it('crée toutes les tables du modèle de données', async () => {
    const db = createTestDb();
    await db.open();
    expect(db.tables.map((t) => t.name).sort()).toEqual([...TABLE_NAMES].sort());
  });

  it('crée les 7 rayons par défaut dans l\'ordre', async () => {
    const db = createTestDb();
    const aisles = await db.aisles.orderBy('order').toArray();
    expect(aisles.map((a) => a.id)).toEqual([
      'fruits-legumes',
      'epicerie',
      'frais',
      'surgeles',
      'boulangerie',
      'boissons',
      'autres',
    ]);
  });

  it('crée les réglages par défaut : végétarien, mouvement système', async () => {
    const db = createTestDb();
    expect(await getSettings(db)).toEqual(DEFAULT_SETTINGS);
  });

  it('ne duplique pas les données initiales à la réouverture', async () => {
    const name = `test-${crypto.randomUUID()}`;
    const first = createTestDb(name);
    await first.open();
    first.close();
    const second = new CoinDeTableDb(name);
    await second.open();
    expect(await second.aisles.count()).toBe(7);
    expect(await second.settings.count()).toBe(1);
    await second.delete();
  });
});

describe('réglages', () => {
  it('enregistre et relit la préférence et le mouvement', async () => {
    const db = createTestDb();
    await updateSettings(db, { dietPreference: 'vegan', motion: 'reduce' });
    expect(await getSettings(db)).toMatchObject({ dietPreference: 'vegan', motion: 'reduce', locale: 'fr' });
  });

  it('rejette une valeur invalide sans rien écrire', async () => {
    const db = createTestDb();
    await expect(updateSettings(db, { motion: 'turbo' as never })).rejects.toThrow();
    expect((await getSettings(db)).motion).toBe('system');
  });
});
