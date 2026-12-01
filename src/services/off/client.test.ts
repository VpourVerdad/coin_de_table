import { describe, expect, it, vi } from 'vitest';
import { createOffClient, parseOffResponse } from './client';

const found = {
  status: 1,
  status_verbose: 'product found',
  product: {
    code: '3017620422003',
    product_name: 'Nutella',
    brands: 'Ferrero',
    ingredients_text_fr: 'Sucre, huile de palme, LAIT écrémé en poudre',
    ingredients_analysis_tags: ['en:palm-oil', 'en:maybe-vegan', 'en:vegetarian'],
    ingredients: [
      { id: 'en:sugar', text: 'Sucre', vegan: 'maybe', vegetarian: 'yes', is_in_taxonomy: 1 },
      { id: 'en:milk', text: 'lait', vegan: 'no', vegetarian: 'yes', is_in_taxonomy: 1, ingredients: [{ id: 'en:skimmed-milk', vegan: 'no', vegetarian: 'yes', is_in_taxonomy: 1 }] },
    ],
    traces_tags: ['en:nuts'],
    allergens_tags: ['en:milk'],
    image_front_url: 'https://images.openfoodfacts.org/x.jpg',
    last_modified_t: 1796071156,
    quantity: '400 g',
    unknown_ingredients_n: 0,
  },
};

const res = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const noSleep = () => Promise.resolve();

describe('client Open Food Facts', () => {
  it('lit un produit et ne garde que ce qui sert', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(res(200, found));
    const r = await createOffClient({ fetchImpl, sleep: noSleep }).fetchProduct('3017620422003');
    expect(r.kind).toBe('found');
    if (r.kind !== 'found') return;
    expect(r.product).toMatchObject({ code: '3017620422003', name: 'Nutella', brand: 'Ferrero', quantity: '400 g', traces: ['en:nuts'], allergens: ['en:milk'] });
    expect(r.product.ingredients?.[1]?.ingredients?.[0]?.vegan).toBe('no');
    const url = String(fetchImpl.mock.calls[0]?.[0]);
    expect(url).toContain('/api/v2/product/3017620422003.json?fields=');
    expect(url).toContain('ingredients_analysis_tags');
  });
  it('code inconnu : statut 0 (HTTP 200) ou HTTP 404 => not_found, sans nouvelle tentative', async () => {
    const f1 = vi.fn().mockResolvedValue(res(200, { code: '1', status: 0, status_verbose: 'product not found' }));
    expect(await createOffClient({ fetchImpl: f1, sleep: noSleep }).fetchProduct('1')).toEqual({ kind: 'not_found' });
    const f2 = vi.fn().mockResolvedValue(res(404));
    expect(await createOffClient({ fetchImpl: f2, sleep: noSleep }).fetchProduct('1')).toEqual({ kind: 'not_found' });
    expect(f2).toHaveBeenCalledTimes(1);
  });
  it('délai dépassé : nouvelles tentatives bornées puis erreur « timeout »', async () => {
    const fetchImpl = vi.fn((_u: string, init?: RequestInit) => new Promise<Response>((_ok, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('abort', 'AbortError')));
    }));
    const r = await createOffClient({ fetchImpl: fetchImpl as unknown as typeof fetch, timeoutMs: 10, maxRetries: 2, sleep: noSleep }).fetchProduct('1');
    expect(r).toMatchObject({ kind: 'error', reason: 'timeout' });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
  it('erreur serveur 503 : réessaie puis réussit', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(200, found));
    const sleep = vi.fn(noSleep);
    const r = await createOffClient({ fetchImpl, sleep }).fetchProduct('3017620422003');
    expect(r.kind).toBe('found');
    expect(sleep).toHaveBeenCalledTimes(1);
  });
  it('erreur serveur persistante : abandon après les tentatives autorisées', async () => {
    const fetchImpl = vi.fn().mockImplementation(() => Promise.resolve(res(500)));
    const r = await createOffClient({ fetchImpl, maxRetries: 1, sleep: noSleep }).fetchProduct('1');
    expect(r).toMatchObject({ kind: 'error', reason: 'server' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it('réseau coupé => « network » ; 429 => « rate_limited » sans insister ; 403 => erreur sans réessai', async () => {
    const down = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await createOffClient({ fetchImpl: down, maxRetries: 1, sleep: noSleep }).fetchProduct('1')).toMatchObject({ reason: 'network' });
    const busy = vi.fn().mockResolvedValue(res(429));
    expect(await createOffClient({ fetchImpl: busy, sleep: noSleep }).fetchProduct('1')).toMatchObject({ reason: 'rate_limited' });
    expect(busy).toHaveBeenCalledTimes(1);
    const forbidden = vi.fn().mockResolvedValue(res(403));
    expect(await createOffClient({ fetchImpl: forbidden, sleep: noSleep }).fetchProduct('1')).toMatchObject({ reason: 'server' });
    expect(forbidden).toHaveBeenCalledTimes(1);
  });
  it('JSON illisible ou forme inattendue => « invalid »', async () => {
    const bad = vi.fn().mockResolvedValue(new Response('<html>', { status: 200 }));
    expect(await createOffClient({ fetchImpl: bad, sleep: noSleep }).fetchProduct('1')).toMatchObject({ reason: 'invalid' });
    expect(parseOffResponse({ status: 1 }, '1')).toMatchObject({ kind: 'error', reason: 'invalid' });
    expect(parseOffResponse(null, '1')).toMatchObject({ kind: 'error' });
  });
  it('limite locale de 15 requêtes par minute, puis reprise', async () => {
    let t = 0;
    const fetchImpl = vi.fn().mockImplementation(() => Promise.resolve(res(200, found)));
    const client = createOffClient({ fetchImpl, now: () => t, sleep: noSleep });
    for (let i = 0; i < 15; i += 1) expect((await client.fetchProduct('3017620422003')).kind).toBe('found');
    expect(await client.fetchProduct('3017620422003')).toMatchObject({ reason: 'rate_limited' });
    expect(fetchImpl).toHaveBeenCalledTimes(15);
    t = 61_000;
    expect((await client.fetchProduct('3017620422003')).kind).toBe('found');
  });
  it('ignore une image non HTTPS', () => {
    const r = parseOffResponse({ status: 1, product: { ...found.product, image_front_url: 'http://x/y.jpg' } }, '1');
    expect(r.kind === 'found' && r.product.imageUrl).toBeFalsy();
  });
});
