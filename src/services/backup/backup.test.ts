// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { updateSettings } from '../../data/repositories/settings';
import { createTestDb, disposeTestDbs, makeLot, makeMedia, makeOverride, makeRecipe } from '../../test/helpers';
import {
  BACKUP_VERSION,
  backupFileName,
  exportBackup,
  parseBackup,
  previewBackup,
  restoreBackup,
  serializeBackup,
  type BackupFile,
} from './index';

afterEach(disposeTestDbs);

async function filledDb() {
  const db = createTestDb();
  await db.recipes.add(makeRecipe({ title: 'Gratin de poireaux' }));
  await db.dietOverrides.add(makeOverride());
  await db.stockLots.add(makeLot());
  await db.media.add(makeMedia());
  await updateSettings(db, { dietPreference: 'vegan', motion: 'reduce' });
  return db;
}

describe('export', () => {
  it('produit un fichier versionné avec les 15 tables', async () => {
    const db = await filledDb();
    const backup = await exportBackup(db, new Date('2026-12-01T20:00:00Z'));
    expect(backup.format).toBe('coin-de-table-backup');
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(backup.exportedAt).toBe('2026-12-01T20:00:00.000Z');
    expect(Object.keys(backup.tables)).toHaveLength(15);
    expect(backup.tables.aisles).toHaveLength(7);
    expect(backup.tables.media[0]?.dataBase64).toBe(btoa(String.fromCharCode(1, 2, 3, 250, 251, 252)));
  });

  it('nomme le fichier avec la date locale de Paris', () => {
    expect(backupFileName(new Date('2026-11-30T23:30:00Z'))).toBe('coin-de-table-2026-12-01.json');
  });
});

describe('sauvegarde puis restauration', () => {
  it('préserve les corrections, recettes, stock, réglages et photos', async () => {
    const source = await filledDb();
    const text = serializeBackup(await exportBackup(source));

    const parsed = parseBackup(text);
    if (!parsed.ok) throw new Error(parsed.errors.join(', '));

    const target = createTestDb();
    await restoreBackup(target, parsed.backup, { saveSnapshot: () => {} });

    expect(await target.recipes.toArray()).toEqual(await source.recipes.toArray());
    expect(await target.dietOverrides.toArray()).toEqual(await source.dietOverrides.toArray());
    expect(await target.stockLots.toArray()).toEqual(await source.stockLots.toArray());
    expect(await target.settings.get('app')).toMatchObject({ dietPreference: 'vegan', motion: 'reduce' });

    const photo = await target.media.get('photo-1');
    expect(photo?.mime).toBe('image/png');
    expect(photo?.attribution).toBe('Moi');
    expect([...new Uint8Array(await photo!.blob.arrayBuffer())]).toEqual([1, 2, 3, 250, 251, 252]);
  });

  it("remplace les données existantes au lieu de les fusionner", async () => {
    const source = await filledDb();
    const backup = await exportBackup(source);
    const target = createTestDb();
    await target.recipes.add(makeRecipe({ title: 'Recette à remplacer' }));
    await restoreBackup(target, backup, { saveSnapshot: () => {} });
    expect((await target.recipes.toArray()).map((r) => r.title)).toEqual(['Gratin de poireaux']);
  });

  it("transmet l'état actuel à saveSnapshot avant d'écrire", async () => {
    const source = await filledDb();
    const backup = await exportBackup(source);
    const target = createTestDb();
    await target.recipes.add(makeRecipe({ title: 'Avant' }));

    let snapshotTitles: string[] = [];
    let recipesWhenSaving: string[] = [];
    await restoreBackup(target, backup, {
      saveSnapshot: async (snapshot) => {
        snapshotTitles = snapshot.tables.recipes.map((r) => r.title);
        recipesWhenSaving = (await target.recipes.toArray()).map((r) => r.title);
      },
    });
    expect(snapshotTitles).toEqual(['Avant']);
    expect(recipesWhenSaving).toEqual(['Avant']);
  });

  it("annule l'import si la sauvegarde préalable échoue", async () => {
    const source = await filledDb();
    const backup = await exportBackup(source);
    const target = createTestDb();
    await target.recipes.add(makeRecipe({ title: 'Intacte' }));

    await expect(
      restoreBackup(target, backup, {
        saveSnapshot: () => {
          throw new Error('disque plein');
        },
      }),
    ).rejects.toThrow('disque plein');
    expect((await target.recipes.toArray()).map((r) => r.title)).toEqual(['Intacte']);
  });

  it('est atomique : une erreur en cours de route laisse la base inchangée', async () => {
    const source = await filledDb();
    const backup = await exportBackup(source);
    // Deux recettes avec le même id : les écritures échouent après le début de la transaction.
    const recipe = backup.tables.recipes[0]!;
    const broken: BackupFile = { ...backup, tables: { ...backup.tables, recipes: [recipe, recipe] } };

    const target = createTestDb();
    await target.recipes.add(makeRecipe({ title: 'Intacte' }));
    await target.stockLots.add(makeLot({ customName: 'Lentilles' }));

    await expect(restoreBackup(target, broken, { saveSnapshot: () => {} })).rejects.toThrow();

    expect((await target.recipes.toArray()).map((r) => r.title)).toEqual(['Intacte']);
    expect((await target.stockLots.toArray()).map((l) => l.customName)).toEqual(['Lentilles']);
    expect(await target.dietOverrides.count()).toBe(0);
    expect((await target.settings.get('app'))?.dietPreference).toBe('vegetarian');
  });

  it('rétablit réglages et rayons par défaut si la sauvegarde en est dépourvue', async () => {
    const db = createTestDb();
    const backup = await exportBackup(db);
    const empty: BackupFile = { ...backup, tables: { ...backup.tables, settings: [], aisles: [] } };
    const target = createTestDb();
    await restoreBackup(target, empty, { saveSnapshot: () => {} });
    expect(await target.settings.count()).toBe(1);
    expect(await target.aisles.count()).toBe(7);
  });
});

describe('validation du fichier', () => {
  async function validBackup(): Promise<BackupFile> {
    return exportBackup(await filledDb());
  }

  it('accepte une sauvegarde valide', async () => {
    expect(parseBackup(JSON.stringify(await validBackup())).ok).toBe(true);
  });

  it('refuse un fichier qui n\'est pas du JSON', () => {
    const r = parseBackup('pas du json {');
    expect(r).toEqual({ ok: false, errors: ["Ce fichier n'est pas du JSON valide."] });
  });

  it('refuse un JSON qui n\'est pas une sauvegarde Coin de Table', () => {
    const r = parseBackup(JSON.stringify({ hello: 'world' }));
    expect(r).toEqual({ ok: false, errors: ["Ce fichier n'est pas une sauvegarde Coin de Table."] });
  });

  it("refuse une sauvegarde d'une version plus récente", async () => {
    const r = parseBackup(JSON.stringify({ ...(await validBackup()), version: BACKUP_VERSION + 1 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/version plus récente/);
  });

  it('signale le chemin de la donnée invalide', async () => {
    const backup = await validBackup();
    backup.tables.recipes[0]!.title = '';
    const r = parseBackup(JSON.stringify(backup));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.startsWith('tables.recipes[0].title'))).toBe(true);
  });

  it('refuse un stock négatif', async () => {
    const backup = await validBackup();
    backup.tables.stockLots[0]!.quantity = -3;
    expect(parseBackup(JSON.stringify(backup)).ok).toBe(false);
  });

  it('refuse un statut incohérent (vegan OUI, végétarien NON)', async () => {
    const backup = await validBackup();
    backup.tables.dietOverrides[0]!.assessment.vegetarian = 'NO';
    backup.tables.dietOverrides[0]!.assessment.vegan = 'YES';
    expect(parseBackup(JSON.stringify(backup)).ok).toBe(false);
  });

  it('refuse les identifiants en double', async () => {
    const backup = await validBackup();
    backup.tables.recipes.push(backup.tables.recipes[0]!);
    const r = parseBackup(JSON.stringify(backup));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual(['Recettes : identifiants en double']);
  });

  it('limite le nombre d\'erreurs affichées', async () => {
    const backup = await validBackup();
    backup.tables.aisles = Array.from({ length: 30 }, (_, i) => ({ id: `a${i}`, name: '', order: -1 }));
    const r = parseBackup(JSON.stringify(backup));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.at(-1)).toMatch(/^… et \d+ autre\(s\) erreur\(s\)$/);
  });
});

describe('aperçu', () => {
  it('compare le fichier et les données actuelles table par table', async () => {
    const backup = await exportBackup(await filledDb());
    const target = createTestDb();
    await target.recipes.bulkAdd([makeRecipe(), makeRecipe()]);

    const preview = await previewBackup(target, backup);
    const recipes = preview.rows.find((r) => r.table === 'recipes');
    expect(recipes).toMatchObject({ label: 'Recettes', incoming: 1, current: 2 });
    expect(preview.rows).toHaveLength(15);
    expect(preview.totalIncoming).toBe(preview.rows.reduce((s, r) => s + r.incoming, 0));
  });

  it("n'écrit rien pendant l'aperçu", async () => {
    const backup = await exportBackup(await filledDb());
    const target = createTestDb();
    const spy = vi.spyOn(target.recipes, 'bulkAdd');
    await previewBackup(target, backup);
    expect(spy).not.toHaveBeenCalled();
    expect(await target.recipes.count()).toBe(0);
  });
});
