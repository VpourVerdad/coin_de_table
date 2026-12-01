import AxeBuilder from '@axe-core/playwright';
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

const ROUTES = ['/', '/saison', '/saison/carotte', '/scanner', '/recettes', '/recettes/nouvelle', '/courses', '/stock', '/planning', '/nutrition', '/parametres'];

async function populate(page: Page) {
  // Quelques données pour que les écrans ne soient pas vides : stock, courses, repas.
  await page.goto('/stock');
  await page.getByText('Ajouter un produit').click();
  await page.getByLabel('Produit', { exact: true }).fill('Riz');
  await page.getByLabel('Quantité', { exact: true }).fill('500');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByText('500 g').first()).toBeVisible();
  await page.goto('/planning');
  await page.getByRole('button', { name: /Ajouter un repas/ }).click();
  await page.getByRole('button', { name: 'Ajouter au planning' }).click();
  await expect(page.getByText(/garde-manger n’a pas été modifié/)).toBeVisible();
}

for (const width of [360, 430]) {
  test(`accessibilité (axe, WCAG A/AA) et débordement à ${width} px`, async ({ page, server }) => {
    void server;
    await page.setViewportSize({ width, height: 800 });
    await populate(page);
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForTimeout(400);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const summary = results.violations.map((v) => `${v.id} (${v.impact}) : ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
      expect(summary, `${route} à ${width} px`).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${route} déborde à ${width} px`).toBeLessThanOrEqual(0);
    }
  });
}
