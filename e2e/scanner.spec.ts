import { expect, test as base, type Page } from '@playwright/test';
import { startStaticServer, type StaticServer } from './static-server';

const GTIN = '3017620422003';

const test = base.extend<{ server: StaticServer }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright impose la déstructuration ici
  server: async ({}, provide) => {
    const server = await startStaticServer(4173);
    await provide(server);
    await server.stop().catch(() => {});
  },
});

const OFF_PRODUCT = {
  status: 1,
  code: GTIN,
  product: {
    code: GTIN,
    product_name: 'Pâte à tartiner test',
    brands: 'Marque test',
    quantity: '400 g',
    ingredients_text: 'Sucre, huile de palme, lait écrémé en poudre',
    ingredients_analysis_tags: ['en:maybe-vegan', 'en:vegetarian'],
    ingredients: [
      { id: 'en:sugar', vegan: 'yes', vegetarian: 'yes', is_in_taxonomy: 1 },
      { id: 'en:skimmed-milk-powder', vegan: 'no', vegetarian: 'yes', is_in_taxonomy: 1 },
    ],
    unknown_ingredients_n: 0,
    traces_tags: ['en:nuts'],
    allergens_tags: ['en:milk'],
  },
};

async function mockOff(page: Page, mode: 'ok' | 'down') {
  await page.context().route('**/world.openfoodfacts.org/**', (route) =>
    mode === 'ok'
      ? route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(OFF_PRODUCT) })
      : route.abort('internetdisconnected'),
  );
}

test('saisie manuelle : fiche produit avec statut et preuves', async ({ page, server }) => {
  void server;
  await mockOff(page, 'ok');
  await page.goto('/scanner');
  await page.getByLabel(/Code-barres/).fill('3017 6204 22003');
  await page.getByRole('button', { name: 'Chercher' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pâte à tartiner test' })).toBeVisible();
  await expect(page.getByText('Végétarien non vegan').first()).toBeVisible();
  await expect(page.getByText(/ODbL/)).toBeVisible();
});

test('produit déjà consulté : disponible hors ligne, serveur et API coupés', async ({ page, server }) => {
  await mockOff(page, 'ok');
  await page.goto(`/produits/${GTIN}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Pâte à tartiner test' })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.waitForTimeout(300);

  await server.stop();
  await page.context().unroute('**/world.openfoodfacts.org/**');
  await mockOff(page, 'down');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Pâte à tartiner test' })).toBeVisible();
  await expect(page.getByText('Végétarien non vegan').first()).toBeVisible();
});

test('code invalide : message, pas de navigation', async ({ page, server }) => {
  void server;
  await page.goto('/scanner');
  await page.getByLabel(/Code-barres/).fill('12345');
  await page.getByRole('button', { name: 'Chercher' }).click();
  await expect(page.getByRole('alert')).toContainText('8, 12, 13 ou 14 chiffres');
  await expect(page).toHaveURL(/\/scanner$/);
});
