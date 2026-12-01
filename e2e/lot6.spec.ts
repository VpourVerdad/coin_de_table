import { expect, test as base } from '@playwright/test';
import { startStaticServer, type StaticServer } from './static-server';

const test = base.extend<{ server: StaticServer }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright impose la déstructuration ici
  server: async ({}, provide) => {
    const server = await startStaticServer(4173);
    await provide(server);
    await server.stop().catch(() => {});
  },
});

test('clavier : lien d’évitement en premier, focus toujours visible', async ({ page, server }) => {
  void server;
  await page.goto('/saison');
  await expect(page.locator('main')).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: /Aller au contenu/i });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();

  await page.goto('/parametres');
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    const visible = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return true;
      const cs = getComputedStyle(el);
      return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
    });
    const label = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80));
    expect(visible, `focus invisible sur ${label}`).toBe(true);
  }
});

test('réduction des animations : prefers-reduced-motion et réglage de l’appli', async ({ page, server }) => {
  void server;
  const duration = () =>
    page.evaluate(() => {
      const el = document.createElement('div');
      el.style.cssText = 'transition: all 2s; animation: spin 2s infinite;';
      document.body.append(el);
      const cs = getComputedStyle(el);
      const out = [cs.transitionDuration, cs.animationDuration];
      el.remove();
      return out;
    });

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/parametres');
  expect(await duration()).toEqual(['2s', '2s']);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await duration())[0]).toMatch(/^1e-06s|0\.000001s|0s$/);

  // Le réglage de l'appli peut forcer les animations même quand l'appareil demande de les réduire.
  await page.getByLabel('Garder les animations').click();
  await expect.poll(async () => (await duration())[0]).toBe('2s');
  await page.getByLabel('Réduire les animations').click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(async () => (await duration())[0]).not.toBe('2s');
});
