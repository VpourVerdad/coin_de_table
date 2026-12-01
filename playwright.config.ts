import { defineConfig, devices } from '@playwright/test';

// Les tests e2e testent le build de production (le service worker n'existe pas en dev) :
// lancer `npm run test:e2e`, qui construit d'abord `dist/`. Chaque test démarre son propre
// serveur statique (voir e2e/static-server.ts) pour pouvoir le couper et vérifier le hors ligne.
// `channel: 'chrome'` utilise le Chrome installé ; retirer cette ligne pour utiliser le
// Chromium de Playwright (`npx playwright install chromium`).
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: 'http://localhost:4173',
    ...devices['Pixel 7'],
    channel: 'chrome',
    serviceWorkers: 'allow',
  },
});
