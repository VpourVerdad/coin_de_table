import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OffClient, OffProduct } from '../services/off/client';
import { createTestDb, disposeTestDbs } from '../test/helpers';
import { effectiveAssessment } from '../domain/diet/analyze';
import { clearOverride, createLocalProduct, loadProduct, recentScans, recordScan, setOverride, toggleFavoriteProduct, CACHE_MAX_AGE_MS } from './repositories/products';
import { getSettings } from './repositories/settings';
import { exportBackup, parseBackup, restoreBackup, serializeBackup } from '../services/backup';

afterEach(disposeTestDbs);

const GTIN = '3017620422003';
const off = (over: Partial<OffProduct> = {}): OffProduct => ({
  code: GTIN,
  name: 'Biscuit',
  ingredientsText: 'Farine, sucre, lait écrémé en poudre',
  analysisTags: ['en:maybe-vegan', 'en:vegetarian'],
  traces: ['en:nuts'],
  allergens: ['en:milk'],
  labels: [],
  ingredients: [
    { id: 'en:flour', vegan: 'yes', vegetarian: 'yes', isInTaxonomy: true },
    { id: 'en:milk', vegan: 'no', vegetarian: 'yes', isInTaxonomy: true },
  ],
  unknownIngredientsCount: 0,
  ...over,
});
const clientReturning = (r: Awaited<ReturnType<OffClient['fetchProduct']>>): OffClient & { calls: number } => {
  const c = { calls: 0, fetchProduct: vi.fn(() => { c.calls += 1; return Promise.resolve(r); }) };
  return c;
};

describe('produits : cache et chargement', () => {
  it('récupère, analyse, met en cache puis relit sans réseau', async () => {
    const db = createTestDb();
    const client = clientReturning({ kind: 'found', product: off() });
    const first = await loadProduct(db, client, GTIN);
    expect(first).toMatchObject({ status: 'ok', from: 'network' });
    if (first.status !== 'ok') return;
    expect(first.product.analysis).toMatchObject({ vegetarian: 'YES', vegan: 'NO' });
    expect(first.product.allergens).toEqual(['en:milk']);
    const second = await loadProduct(db, client, GTIN);
    expect(second).toMatchObject({ status: 'ok', from: 'cache' });
    expect(client.calls).toBe(1);
  });
  it('cache périmé + réseau en échec : renvoie la version horodatée et l’erreur', async () => {
    const db = createTestDb();
    const t0 = new Date('2026-12-01T10:00:00Z');
    await loadProduct(db, clientReturning({ kind: 'found', product: off() }), GTIN, { now: t0 });
    const later = new Date(t0.getTime() + CACHE_MAX_AGE_MS + 1000);
    const r = await loadProduct(db, clientReturning({ kind: 'error', reason: 'network', message: 'hors ligne' }), GTIN, { now: later });
    expect(r).toMatchObject({ status: 'stale', reason: 'network' });
    if (r.status === 'stale') expect(r.product.fetchedAt).toBe(t0.toISOString());
  });
  it('actualisation manuelle : refait la requête et conserve la correction locale', async () => {
    const db = createTestDb();
    await loadProduct(db, clientReturning({ kind: 'found', product: off() }), GTIN);
    await setOverride(db, GTIN, { vegetarian: 'YES', vegan: 'YES', reason: 'Étiquette relue', sourceKind: 'label' });
    const client = clientReturning({ kind: 'found', product: off({ name: 'Biscuit v2' }) });
    const r = await loadProduct(db, client, GTIN, { force: true });
    expect(client.calls).toBe(1);
    expect(r.status === 'ok' && r.product.name).toBe('Biscuit v2');
    expect((await db.dietOverrides.get(GTIN))?.assessment.vegan).toBe('YES');
  });
  it('inconnu : not_found sans cache ; erreur sans cache', async () => {
    const db = createTestDb();
    expect(await loadProduct(db, clientReturning({ kind: 'not_found' }), '96385074')).toEqual({ status: 'not_found' });
    expect(await loadProduct(db, clientReturning({ kind: 'error', reason: 'timeout', message: 'lent' }), '96385074')).toMatchObject({ status: 'error', reason: 'timeout' });
  });
  it('produit local : statut inconnu par défaut, jamais écrasé sans actualisation', async () => {
    const db = createTestDb();
    const p = await createLocalProduct(db, { gtin: '96385074', name: '  Pâté végétal  ', ingredientsText: 'Pois chiches, huile' });
    expect(p).toMatchObject({ name: 'Pâté végétal', local: true });
    expect(p.analysis).toMatchObject({ vegetarian: 'UNKNOWN', vegan: 'UNKNOWN' });
    const client = clientReturning({ kind: 'found', product: off({ code: '96385074' }) });
    expect(await loadProduct(db, client, '96385074')).toMatchObject({ status: 'ok', from: 'local' });
    expect(client.calls).toBe(0);
    const risky = await createLocalProduct(db, { gtin: '036000291452', name: 'Gâteau', ingredientsText: 'Farine, gélatine' });
    expect(risky.analysis).toMatchObject({ vegetarian: 'NO', vegan: 'NO' });
  });
});

describe('correction locale, historique, favoris, sauvegarde', () => {
  it('l’override est séparé, visible, réversible, et refuse une combinaison incohérente', async () => {
    const db = createTestDb();
    const loaded = await loadProduct(db, clientReturning({ kind: 'found', product: off() }), GTIN);
    if (loaded.status !== 'ok') throw new Error('attendu');
    await setOverride(db, GTIN, { vegetarian: 'YES', vegan: 'YES', reason: 'Fabricant contacté', sourceKind: 'manufacturer', note: 'mail du 1er' });
    const o = await db.dietOverrides.get(GTIN);
    const eff = effectiveAssessment(loaded.product.analysis, o);
    expect(eff).toMatchObject({ usesOverride: true });
    expect(eff.warning).toBeTruthy();
    expect((await db.products.get(GTIN))?.analysis.vegan).toBe('NO');
    await clearOverride(db, GTIN);
    expect(effectiveAssessment(loaded.product.analysis, await db.dietOverrides.get(GTIN)).usesOverride).toBe(false);
    await expect(setOverride(db, GTIN, { vegetarian: 'NO', vegan: 'YES', reason: 'x', sourceKind: 'personal' })).rejects.toThrow();
  });
  it('historique sans doublon, du plus récent au plus ancien ; favoris', async () => {
    const db = createTestDb();
    await recordScan(db, 'A', new Date('2026-12-01T10:00:00Z'));
    await recordScan(db, 'B', new Date('2026-12-01T11:00:00Z'));
    await recordScan(db, 'A', new Date('2026-12-01T12:00:00Z'));
    expect((await recentScans(db)).map((s) => s.gtin)).toEqual(['A', 'B']);
    expect(await toggleFavoriteProduct(db, 'A')).toBe(true);
    expect((await getSettings(db)).favoriteGtins).toEqual(['A']);
  });
  it('sauvegarde puis restauration préserve corrections et produits', async () => {
    const db = createTestDb();
    await loadProduct(db, clientReturning({ kind: 'found', product: off() }), GTIN);
    await setOverride(db, GTIN, { vegetarian: 'YES', vegan: 'NO', reason: 'Étiquette', sourceKind: 'label' });
    const text = serializeBackup(await exportBackup(db));
    const parsed = parseBackup(text);
    if (!parsed.ok) throw new Error(parsed.errors.join());
    const other = createTestDb();
    await restoreBackup(other, parsed.backup, { saveSnapshot: () => Promise.resolve() });
    expect((await other.dietOverrides.get(GTIN))?.reason).toBe('Étiquette');
    expect((await other.products.get(GTIN))?.name).toBe('Biscuit');
  });
});
