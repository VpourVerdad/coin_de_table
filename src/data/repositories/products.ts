import { offNutrients } from '../../domain/nutrition';
import { analyzeDiet, RULES_VERSION, type OffIngredient } from '../../domain/diet/analyze';
import {
  dietOverride,
  product as productSchema,
  type DietAssessment,
  type DietOverride,
  type Product,
  type Ternary,
} from '../../domain/schemas';
import type { OffClient, OffProduct, OffFailure } from '../../services/off/client';
import type { CoinDeTableDb } from '../db';
import { getSettings, updateSettings } from './settings';

export const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const OFF_SOURCE = 'Open Food Facts (ODbL, contenus DbCL, images CC BY-SA)';

/** (Ré)analyse un produit à partir de ses données conservées : fonctionne hors ligne. */
export function analyzeProduct(p: Pick<Product, 'ingredientsText' | 'offTags' | 'labels' | 'offIngredients' | 'unknownIngredientsCount' | 'traces'>, now = new Date()) {
  return analyzeDiet({
    ingredientsText: p.ingredientsText,
    offTags: p.offTags,
    labels: p.labels,
    structured: p.offIngredients as OffIngredient[] | undefined,
    unknownIngredientsCount: p.unknownIngredientsCount,
    traces: p.traces,
    now,
  });
}

export function buildProductFromOff(off: OffProduct, now: Date): Product {
  const nutrients = offNutrients(off.nutriments, off.quantity, off.lastModified !== undefined ? new Date(off.lastModified * 1000).toISOString().slice(0, 10) : undefined);
  const base = {
    ingredientsText: off.ingredientsText,
    offTags: off.analysisTags,
    labels: off.labels,
    offIngredients: off.ingredients,
    unknownIngredientsCount: off.unknownIngredientsCount,
    traces: off.traces,
  };
  const { traces, ...analysis } = analyzeProduct(base, now);
  void traces;
  return productSchema.parse({
    gtin: off.code,
    name: off.name,
    ...(off.brand ? { brand: off.brand } : {}),
    ...(off.ingredientsText ? { ingredientsText: off.ingredientsText } : {}),
    analysis,
    evidence: analysis.evidence,
    ...(off.imageUrl ? { imageUrl: off.imageUrl } : {}),
    fetchedAt: now.toISOString(),
    rulesVersion: RULES_VERSION,
    source: OFF_SOURCE,
    ...(off.quantity ? { quantity: off.quantity } : {}),
    ...(nutrients ? { nutrients } : {}),
    traces: off.traces,
    allergens: off.allergens,
    labels: off.labels,
    offTags: off.analysisTags,
    ...(off.ingredients ? { offIngredients: off.ingredients } : {}),
    ...(off.unknownIngredientsCount !== undefined ? { unknownIngredientsCount: off.unknownIngredientsCount } : {}),
    ...(off.lastModified !== undefined ? { offLastModified: off.lastModified } : {}),
  });
}

export interface LocalProductInput {
  gtin: string;
  name: string;
  brand?: string;
  ingredientsText?: string;
  imageId?: string;
}

/** Produit inconnu d'OFF : création locale ; statut « inconnu » par défaut (jamais « oui » sans liste vérifiée). */
export async function createLocalProduct(db: CoinDeTableDb, input: LocalProductInput, now = new Date()): Promise<Product> {
  const text = input.ingredientsText?.trim();
  const { traces, ...analysis } = analyzeProduct({ ...(text ? { ingredientsText: text } : {}) }, now);
  void traces;
  const p = productSchema.parse({
    gtin: input.gtin,
    name: input.name.trim(),
    ...(input.brand?.trim() ? { brand: input.brand.trim() } : {}),
    ...(text ? { ingredientsText: text } : {}),
    analysis,
    evidence: analysis.evidence,
    rulesVersion: RULES_VERSION,
    source: 'Saisie locale',
    local: true,
    ...(input.imageId ? { imageId: input.imageId } : {}),
  });
  await db.products.put(p);
  return p;
}

export type LoadResult =
  | { status: 'ok'; product: Product; from: 'network' | 'cache' | 'local' }
  | { status: 'stale'; product: Product; reason: OffFailure; message: string }
  | { status: 'not_found' }
  | { status: 'error'; reason: OffFailure; message: string };

/**
 * Charge un produit : cache frais d'abord, sinon réseau, sinon cache périmé signalé comme tel.
 * Un produit créé localement n'est jamais écrasé sans actualisation explicite (`force`).
 */
export async function loadProduct(
  db: CoinDeTableDb,
  client: OffClient,
  gtin: string,
  opts: { force?: boolean; now?: Date; signal?: AbortSignal } = {},
): Promise<LoadResult> {
  const now = opts.now ?? new Date();
  const cached = await db.products.get(gtin);
  if (cached && !opts.force) {
    if (cached.local) return { status: 'ok', product: cached, from: 'local' };
    const age = cached.fetchedAt ? now.getTime() - new Date(cached.fetchedAt).getTime() : Infinity;
    if (age < CACHE_MAX_AGE_MS) return { status: 'ok', product: cached, from: 'cache' };
  }
  const r = await client.fetchProduct(gtin, opts.signal);
  if (r.kind === 'found') {
    const next = buildProductFromOff({ ...r.product, code: gtin }, now);
    await db.products.put(next);
    return { status: 'ok', product: next, from: 'network' };
  }
  if (r.kind === 'not_found') {
    if (cached) return cached.local ? { status: 'ok', product: cached, from: 'local' } : { status: 'ok', product: cached, from: 'cache' };
    return { status: 'not_found' };
  }
  if (cached) return { status: 'stale', product: cached, reason: r.reason, message: r.message };
  return { status: 'error', reason: r.reason, message: r.message };
}

export interface OverrideInput {
  vegetarian: Ternary;
  vegan: Ternary;
  reason: string;
  sourceKind: DietOverride['sourceKind'];
  note?: string;
}

/** Correction locale, séparée de l'analyse automatique ; cohérence imposée par le schéma. */
export async function setOverride(db: CoinDeTableDb, gtin: string, input: OverrideInput, now = new Date()): Promise<DietOverride> {
  const o = dietOverride.parse({
    gtin,
    assessment: {
      vegetarian: input.vegetarian,
      vegan: input.vegan,
      evidence: [{ kind: 'override', text: `Classification personnelle : ${input.reason}` }],
      source: 'Correction locale',
      assessedAt: now.toISOString(),
    },
    reason: input.reason.trim(),
    sourceKind: input.sourceKind,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    updatedAt: now.toISOString(),
  });
  await db.dietOverrides.put(o);
  return o;
}

export async function clearOverride(db: CoinDeTableDb, gtin: string): Promise<void> {
  await db.dietOverrides.delete(gtin);
}

export async function recordScan(db: CoinDeTableDb, gtin: string, now = new Date()): Promise<void> {
  await db.scanHistory.add({ id: crypto.randomUUID(), gtin, scannedAt: now.toISOString() });
}

export async function recentScans(db: CoinDeTableDb, limit = 20): Promise<{ gtin: string; scannedAt: string }[]> {
  const rows = await db.scanHistory.orderBy('scannedAt').reverse().toArray();
  const seen = new Set<string>();
  const out: { gtin: string; scannedAt: string }[] = [];
  for (const r of rows) {
    if (seen.has(r.gtin)) continue;
    seen.add(r.gtin);
    out.push({ gtin: r.gtin, scannedAt: r.scannedAt });
    if (out.length >= limit) break;
  }
  return out;
}

export async function toggleFavoriteProduct(db: CoinDeTableDb, gtin: string): Promise<boolean> {
  return db.transaction('rw', db.settings, async () => {
    const current = new Set((await getSettings(db)).favoriteGtins ?? []);
    const added = !current.has(gtin);
    if (added) current.add(gtin);
    else current.delete(gtin);
    await updateSettings(db, { favoriteGtins: [...current] });
    return added;
  });
}

export type { DietAssessment };
