import type { OffIngredient } from '../../domain/diet/analyze';

/**
 * Client Open Food Facts API v2 (lecture seule).
 * Documentation vérifiée : limite de 15 requêtes par minute et par IP pour les lectures de produit,
 * identification de l'application par User-Agent, CORS ouvert (access-control-allow-origin: *).
 * Pas de scraping, pas de compte, pas d'envoi de données vers OFF.
 */
export const OFF_BASE_URL = 'https://world.openfoodfacts.org';
export const OFF_FIELDS = [
  'code',
  'product_name',
  'brands',
  'ingredients_text_fr',
  'ingredients_text',
  'ingredients',
  'ingredients_analysis_tags',
  'nutriments',
  'image_front_url',
  'last_modified_t',
  'quantity',
  'traces_tags',
  'allergens_tags',
  'labels_tags',
  'unknown_ingredients_n',
] as const;

export interface OffProduct {
  code: string;
  name: string;
  brand?: string;
  ingredientsText?: string;
  ingredients?: OffIngredient[];
  analysisTags: string[];
  nutriments?: Record<string, unknown>;
  imageUrl?: string;
  lastModified?: number;
  quantity?: string;
  traces: string[];
  allergens: string[];
  labels: string[];
  unknownIngredientsCount?: number;
}

export type OffFailure = 'timeout' | 'network' | 'rate_limited' | 'server' | 'invalid';
export type OffResult =
  | { kind: 'found'; product: OffProduct }
  | { kind: 'not_found' }
  | { kind: 'error'; reason: OffFailure; message: string };

export interface OffClientOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Nombre maximal de nouvelles tentatives (réseau, délai dépassé, 5xx). Jamais pour 4xx ni 429. */
  maxRetries?: number;
  /** Pause entre tentatives (ms), multipliée par 3 à chaque essai. */
  retryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Limite locale de requêtes par minute (OFF : 15). */
  perMinute?: number;
  now?: () => number;
  baseUrl?: string;
}

const MESSAGES: Record<OffFailure, string> = {
  timeout: 'Open Food Facts met trop de temps à répondre.',
  network: 'Impossible de joindre Open Food Facts (réseau indisponible ?).',
  rate_limited: 'Trop de recherches d’un coup : patiente une minute avant de réessayer.',
  server: 'Open Food Facts rencontre un problème temporaire.',
  invalid: 'La réponse d’Open Food Facts est illisible.',
};

const fail = (reason: OffFailure): OffResult => ({ kind: 'error', reason, message: MESSAGES[reason] });

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined);
const strArray = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function mapIngredients(v: unknown): OffIngredient[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const map = (x: unknown): OffIngredient => {
    const o = (x ?? {}) as Record<string, unknown>;
    const out: OffIngredient = {};
    const id = str(o.id);
    const text = str(o.text);
    if (id) out.id = id;
    if (text) out.text = text;
    if (typeof o.vegan === 'string') out.vegan = o.vegan;
    if (typeof o.vegetarian === 'string') out.vegetarian = o.vegetarian;
    out.isInTaxonomy = o.is_in_taxonomy === 1 || o.is_in_taxonomy === true;
    if (Array.isArray(o.ingredients)) out.ingredients = o.ingredients.map(map);
    return out;
  };
  return v.map(map);
}

/** Convertit la réponse brute en produit ; `null` si le contenu est inexploitable. */
export function parseOffResponse(json: unknown, requested: string): OffResult {
  if (typeof json !== 'object' || json === null) return fail('invalid');
  const body = json as Record<string, unknown>;
  if (body.status === 0 || body.status === 'failure') return { kind: 'not_found' };
  const p = body.product as Record<string, unknown> | undefined;
  if (body.status !== 1 || typeof p !== 'object' || p === null) return fail('invalid');
  const name = str(p.product_name) ?? str(p.generic_name) ?? `Produit ${requested}`;
  const product: OffProduct = {
    code: str(p.code) ?? requested,
    name,
    analysisTags: strArray(p.ingredients_analysis_tags),
    traces: strArray(p.traces_tags),
    allergens: strArray(p.allergens_tags),
    labels: strArray(p.labels_tags),
  };
  const brand = str(p.brands);
  const text = str(p.ingredients_text_fr) ?? str(p.ingredients_text);
  const image = str(p.image_front_url);
  const quantity = str(p.quantity);
  const ingredients = mapIngredients(p.ingredients);
  if (brand) product.brand = brand;
  if (text) product.ingredientsText = text;
  if (ingredients) product.ingredients = ingredients;
  if (image && /^https:\/\//.test(image)) product.imageUrl = image;
  if (quantity) product.quantity = quantity;
  if (typeof p.last_modified_t === 'number') product.lastModified = p.last_modified_t;
  if (typeof p.unknown_ingredients_n === 'number') product.unknownIngredientsCount = p.unknown_ingredients_n;
  if (typeof p.nutriments === 'object' && p.nutriments !== null) product.nutriments = p.nutriments as Record<string, unknown>;
  return { kind: 'found', product };
}

export interface OffClient {
  fetchProduct(gtin: string, signal?: AbortSignal): Promise<OffResult>;
}

export function createOffClient(options: OffClientOptions = {}): OffClient {
  const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRetries = options.maxRetries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 400;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const perMinute = options.perMinute ?? 15;
  const now = options.now ?? (() => Date.now());
  const base = options.baseUrl ?? OFF_BASE_URL;
  const recent: number[] = [];

  /** Fenêtre glissante d'une minute : on refuse d'envoyer plutôt que de risquer un blocage d'IP. */
  function takeSlot(): boolean {
    const t = now();
    while (recent.length > 0 && t - (recent[0] ?? t) >= 60_000) recent.shift();
    if (recent.length >= perMinute) return false;
    recent.push(t);
    return true;
  }

  async function once(url: string, gtin: string, outer?: AbortSignal): Promise<OffResult | { retry: OffFailure }> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort();
    outer?.addEventListener('abort', onAbort);
    try {
      const res = await fetchImpl(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'CoinDeTable/0.3 (usage personnel)' },
      });
      if (res.status === 404) return { kind: 'not_found' };
      if (res.status === 429) return fail('rate_limited');
      if (res.status >= 500) return { retry: 'server' };
      if (!res.ok) return fail('server');
      let json: unknown;
      try {
        json = await res.json();
      } catch {
        return fail('invalid');
      }
      return parseOffResponse(json, gtin);
    } catch {
      if (outer?.aborted) throw new DOMException('Annulé', 'AbortError');
      return { retry: timedOut ? 'timeout' : 'network' };
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    }
  }

  return {
    async fetchProduct(gtin, signal) {
      const url = `${base}/api/v2/product/${encodeURIComponent(gtin)}.json?fields=${OFF_FIELDS.join(',')}`;
      let last: OffResult = fail('network');
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        if (!takeSlot()) return fail('rate_limited');
        const r = await once(url, gtin, signal);
        if (!('retry' in r)) return r;
        last = fail(r.retry);
        if (attempt < maxRetries) await sleep(retryDelayMs * 3 ** attempt);
      }
      return last;
    },
  };
}
