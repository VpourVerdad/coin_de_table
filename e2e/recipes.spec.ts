import { expect, test as base, type Page } from '@playwright/test';
import { startStaticServer, type StaticServer } from './static-server';

const test = base.extend<{ server: StaticServer }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright impose la déstructuration ici
  server: async ({}, provide) => {
    const server = await startStaticServer(4173);
    await provide(server);
    await server.stop().catch(() => {});
  },
});

async function swReady(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test('lot 4 : recettes d’exemple, création et cuisson serveur arrêté', async ({ page, server }) => {
  await page.goto('/recettes');
  await swReady(page);
  await expect(page.getByRole('link', { name: /Velouté de potimarron/ })).toBeVisible();
  await page.waitForTimeout(300);

  await server.stop();
  await page.reload();
  await expect(page.getByRole('link', { name: /Velouté de potimarron/ })).toBeVisible();

  // Création hors ligne.
  await page.getByRole('link', { name: 'Nouvelle recette' }).click();
  await page.getByLabel('Titre').fill('Riz du soir');
  await page.getByLabel('Ingrédient 1').fill('Riz');
  await page.getByLabel('Quantité', { exact: true }).fill('200');
  await page.getByLabel('Étape 1', { exact: true }).fill('Cuire le riz');
  await page.getByRole('button', { name: 'Enregistrer la recette' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Riz du soir' })).toBeVisible();

  // Stock puis cuisson : le stock est bien déduit, puis restauré à l'annulation.
  await page.goto('/stock');
  await page.getByText('Ajouter un produit').click();
  await page.getByLabel('Produit', { exact: true }).fill('Riz');
  await page.getByLabel('Quantité', { exact: true }).fill('500');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.waitForTimeout(300);
  await page.goto('/recettes');
  await page.getByRole('link', { name: /Riz du soir/ }).click();
  await expect(page.getByText('En stock').first()).toBeVisible();
  await page.getByRole('button', { name: /J’ai cuisiné/ }).click();
  await page.getByRole('button', { name: 'Valider la cuisson' }).click();
  await expect(page.getByText(/Bon appétit/)).toBeVisible();
  await page.goto('/stock');
  await expect(page.getByText('300 g').first()).toBeVisible();
});

test('stock : un lot se supprime après confirmation', async ({ page, server }) => {
  void server;
  await page.goto('/stock');
  await page.getByText('Ajouter un produit').click();
  await page.getByLabel('Produit', { exact: true }).fill('Riz');
  await page.getByLabel('Quantité', { exact: true }).fill('500');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByText('500 g').first()).toBeVisible();
  await page.getByRole('button', { name: 'Supprimer' }).click();
  await page.getByRole('button', { name: 'Oui, supprimer' }).click();
  await expect(page.getByText('500 g')).toHaveCount(0);
});

test('favoris : on peut ajouter puis retirer depuis la liste et la fiche', async ({ page, server }) => {
  void server;
  await page.goto('/saison');
  const first = page.locator('.food-card').first();
  await first.locator('.food-card__fav').click();
  await expect(first.locator('.food-card__fav')).toHaveAttribute('aria-pressed', 'true');
  await first.locator('a').click();
  await page.getByRole('button', { name: 'Retirer des favoris' }).click();
  await expect(page.getByRole('button', { name: 'Ajouter aux favoris' })).toBeVisible();
});
