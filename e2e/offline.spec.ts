import { expect, test as base, type Page } from '@playwright/test';
import { startStaticServer, type StaticServer } from './static-server';

const PORT = 4173;

/** Chaque test a son serveur (et donc une origine vierge : cache et IndexedDB vides). */
const test = base.extend<{ server: StaticServer }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright impose la déstructuration ici
  server: async ({}, provide) => {
    const server = await startStaticServer(PORT);
    await provide(server);
    await server.stop().catch(() => {});
  },
});

async function waitForServiceWorkerControl(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test('installable : manifest complet et icônes', async ({ page, request, server }) => {
  void server;
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const res = await request.get(href!);
  expect(res.ok()).toBe(true);
  const manifest = await res.json();
  expect(manifest).toMatchObject({
    name: 'Coin de Table',
    lang: 'fr',
    display: 'standalone',
    theme_color: '#244B3C',
    background_color: '#FFF8E9',
  });
  const purposes = manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
  expect(purposes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
  for (const icon of manifest.icons) {
    expect((await request.get(`/${icon.src}`)).ok()).toBe(true);
  }
});

test('fonctionne hors ligne (serveur arrêté) après le premier chargement', async ({ page, context, server }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'On mange quoi ?' })).toBeVisible();
  await waitForServiceWorkerControl(page);

  // Vraie coupure : le serveur n'existe plus, seul le service worker peut répondre.
  await server.stop();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'On mange quoi ?' })).toBeVisible();

  // Gustave et les polices viennent du cache.
  const mascotLoaded = await page
    .locator('img.mascot')
    .first()
    .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
  expect(mascotLoaded).toBe(true);
  const fontsReady = await page.evaluate(async () => {
    await document.fonts.ready;
    return document.fonts.check("800 16px 'Nunito Sans'") && document.fonts.check("400 16px 'DM Sans'");
  });
  expect(fontsReady).toBe(true);

  // Lien profond hors ligne (repli sur index.html), puis navigation interne.
  await page.goto('/parametres');
  await expect(page.getByRole('heading', { level: 1, name: 'Paramètres' })).toBeVisible();
  await page.getByRole('link', { name: 'Saison' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Saison' })).toBeVisible();

  // Le navigateur se déclare hors ligne : bandeau visible, appli toujours utilisable.
  await context.setOffline(true);
  await expect(page.getByText(/Tu es hors ligne/)).toBeVisible();
  await page.getByRole('link', { name: 'Courses' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Courses' })).toBeVisible();
});

test('les données restent après un rechargement hors ligne', async ({ page, server }) => {
  await page.goto('/parametres');
  await waitForServiceWorkerControl(page);
  await page.getByRole('radio', { name: 'Vegan' }).check();
  await expect(page.getByRole('radio', { name: 'Vegan' })).toBeChecked();
  // Laisse IndexedDB finir l'écriture avant de couper.
  await page.waitForTimeout(300);

  await server.stop();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Vegan' })).toBeChecked();

  await page.getByRole('link', { name: 'Accueil' }).click();
  await expect(page.getByText('Préférence : Vegan')).toBeVisible();
});

test('affiche « Petit couac ! » sur une route inconnue', async ({ page, server }) => {
  void server;
  await page.goto('/ca-nexiste-pas');
  await expect(page.getByRole('alert')).toContainText('Petit couac !');
});

test('pas de défilement horizontal à 360 px', async ({ page, server }) => {
  void server;
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/', '/parametres', '/saison']) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `débordement sur ${path}`).toBeLessThanOrEqual(0);
  }
});

test('lot 2 : saison, courses et garde-manger fonctionnent serveur arrêté', async ({ page, server }) => {
  await page.goto('/saison');
  await waitForServiceWorkerControl(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Saison' })).toBeVisible();
  await page.getByRole('searchbox').fill('epinard');
  await expect(page.getByRole('link', { name: /Épinard/ })).toBeVisible();
  // L'image du catalogue est dans le cache du service worker.
  await page.getByRole('link', { name: /Épinard/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Épinard' })).toBeVisible();
  await page.getByRole('button', { name: /Aux courses/ }).click();
  await expect(page.getByText('Épinard ajouté aux courses.')).toBeVisible();
  await page.waitForTimeout(300);

  await server.stop();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Épinard' })).toBeVisible();
  const imageOk = await page
    .locator('img.food-image')
    .first()
    .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
  expect(imageOk).toBe(true);

  // Courses : l'article ajouté avant la coupure est là ; on coche, on termine, on retrouve le stock.
  await page.getByRole('link', { name: 'Courses' }).click();
  await page.getByRole('checkbox', { name: /Épinard/ }).click();
  await expect(page.getByRole('checkbox', { name: /Épinard/ })).toBeChecked();
  await page.getByRole('button', { name: 'Terminer les courses' }).click();
  await page.getByRole('button', { name: 'Ranger dans le garde-manger' }).click();
  await expect(page.getByText(/ajouté.* au garde-manger/)).toBeVisible();
  await page.goto('/stock');
  await expect(page.getByRole('heading', { name: 'Épinard' })).toBeVisible();
});
