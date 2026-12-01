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

test('lot 5 : planning, courses et journal serveur arrêté', async ({ page, server }) => {
  await page.goto('/recettes');
  await swReady(page);
  await expect(page.getByRole('link', { name: /Dahl de lentilles corail/ })).toBeVisible();
  await page.waitForTimeout(300);
  await server.stop();

  await page.goto('/planning');
  await page.getByRole('button', { name: /Ajouter un repas/ }).click();
  await page.getByLabel('Recette').selectOption({ label: 'Dahl de lentilles corail' });
  await page.getByRole('button', { name: 'Ajouter au planning' }).click();
  await expect(page.getByText(/Ton garde-manger n’a pas été modifié/)).toBeVisible();

  await page.getByRole('button', { name: 'Générer la liste de courses' }).click();
  await expect(page.getByText(/Lentille corail/).first()).toBeVisible();
  await page.getByRole('button', { name: /Confirmer l’ajout/ }).click();
  await expect(page.getByText(/ajoutés aux courses/)).toBeVisible();

  await page.getByRole('button', { name: 'Mangé et noter au journal' }).click();
  await expect(page.getByText(/noté dans le journal/)).toBeVisible();
  await page.goto('/nutrition');
  await expect(page.getByRole('heading', { name: 'Total du jour' })).toBeVisible();
  await expect(page.getByText(/Protéines/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Semaine' }).click();
  await expect(page.getByRole('img', { name: /Graphique en barres/ })).toBeVisible();
  await page.goto('/courses');
  await expect(page.getByRole('checkbox', { name: /Lentille corail/ })).toBeVisible();
});

test('pas de défilement horizontal sur planning et nutrition à 360 px', async ({ page, server }) => {
  void server;
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/planning', '/nutrition', '/recettes', '/courses']) {
    await page.goto(path);
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
