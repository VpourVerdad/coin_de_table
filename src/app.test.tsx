import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import type { CoinDeTableDb } from './data/db';
import { getSettings } from './data/repositories/settings';
import { DbProvider } from './db-context';
import { OffProvider } from './services/off/context';
import { exportBackup, serializeBackup } from './services/backup';
import { createTestDb, disposeTestDbs, makeRecipe } from './test/helpers';

const download = vi.hoisted(() => vi.fn());
vi.mock('./services/backup/download', () => ({ downloadTextFile: download }));

afterEach(async () => {
  await disposeTestDbs();
  download.mockClear();
  document.documentElement.removeAttribute('data-motion');
  vi.restoreAllMocks();
});

function renderApp(path = '/', db: CoinDeTableDb = createTestDb()) {
  render(
    <DbProvider db={db} seedRecipes={false}>
      <OffProvider client={{ fetchProduct: () => Promise.resolve({ kind: 'not_found' }) }}>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </OffProvider>
    </DbProvider>,
  );
  return db;
}

describe('navigation', () => {
  it('affiche les 5 entrées de la barre basse, Scanner au centre', () => {
    renderApp();
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    const names = within(nav).getAllByRole('link').map((l) => l.textContent);
    expect(names).toEqual(['Accueil', 'Saison', 'Scanner', 'Recettes', 'Courses']);
  });

  it("marque l'écran courant avec aria-current", () => {
    renderApp('/saison');
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getByRole('link', { name: 'Saison' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Accueil' })).not.toHaveAttribute('aria-current');
  });

  it('change d\'écran au clic', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('link', { name: 'Courses' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Courses' })).toBeInTheDocument();
  });

  it.each([
    ['/', 'On mange quoi ?'],
    ['/saison', 'Saison'],
    ['/scanner', 'Scanner'],
    ['/recettes', 'Recettes'],
    ['/recettes/nouvelle', 'Nouvelle recette'],
    ['/recettes/abc', 'Recette'],
    ['/courses', 'Courses'],
    ['/stock', 'Garde-manger'],
    ['/planning', 'Planning'],
    ['/nutrition', 'Nutrition'],
    ['/parametres', 'Paramètres'],
  ])('la route %s affiche « %s »', async (path, title) => {
    renderApp(path);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });

  it('affiche « Petit couac ! » sur une route inconnue', () => {
    renderApp('/nimporte-quoi');
    expect(screen.getByRole('alert')).toHaveTextContent('Petit couac !');
    expect(screen.getByRole('link', { name: "Retour à l'accueil" })).toHaveAttribute('href', '/');
  });

  it("annonce honnêtement qu'un écran n'est pas encore livré", () => {
    renderApp('/planning');
    expect(screen.getByRole('status')).toHaveTextContent('Bientôt, au lot 5');
  });

  it('propose un lien d\'évitement vers le contenu', () => {
    renderApp();
    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toHaveAttribute('href', '#contenu');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'contenu');
  });
});

describe('hors ligne', () => {
  beforeEach(() => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  });

  it('ne montre aucun bandeau en ligne', () => {
    renderApp();
    expect(screen.queryByText(/Tu es hors ligne/)).not.toBeInTheDocument();
  });

  it('montre le bandeau quand la connexion tombe, puis le retire', async () => {
    renderApp();
    const spy = vi.spyOn(navigator, 'onLine', 'get');

    spy.mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(await screen.findByText(/Tu es hors ligne/)).toBeInTheDocument();
    // L'appli reste utilisable : la navigation est toujours là.
    expect(screen.getByRole('navigation', { name: 'Navigation principale' })).toBeInTheDocument();

    spy.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(screen.queryByText(/Tu es hors ligne/)).not.toBeInTheDocument());
  });
});

describe('préférences', () => {
  it('enregistre la préférence vegan', async () => {
    const db = renderApp('/parametres');
    await userEvent.click(await screen.findByRole('radio', { name: 'Vegan' }));
    await waitFor(async () => expect((await getSettings(db)).dietPreference).toBe('vegan'));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Vegan' })).toBeChecked());
    expect(screen.getByRole('radio', { name: 'Végétarien' })).not.toBeChecked();
  });

  it('affiche la préférence sur l\'accueil', async () => {
    const db = createTestDb();
    await db.settings.update('app', { dietPreference: 'vegan' });
    renderApp('/', db);
    expect(await screen.findByText('Préférence : Vegan')).toBeInTheDocument();
  });

  it('applique le réglage de mouvement sur <html>', async () => {
    renderApp('/parametres');
    await userEvent.click(await screen.findByRole('radio', { name: 'Réduire les animations' }));
    await waitFor(() => expect(document.documentElement.dataset.motion).toBe('reduce'));
  });
});

describe('sauvegarde dans les paramètres', () => {
  function file(content: string) {
    return new File([content], 'sauvegarde.json', { type: 'application/json' });
  }

  it("exporte et télécharge un fichier nommé avec la date", async () => {
    renderApp('/parametres');
    await userEvent.click(await screen.findByRole('button', { name: 'Exporter mes données' }));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    const [name, text] = download.mock.calls[0] as [string, string];
    expect(name).toMatch(/^coin-de-table-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(text).format).toBe('coin-de-table-backup');
    expect(await screen.findByRole('status')).toHaveTextContent('Sauvegarde téléchargée');
  });

  it("refuse un fichier invalide sans toucher aux données", async () => {
    const db = renderApp('/parametres');
    await db.recipes.add(makeRecipe({ title: 'Intacte' }));
    await userEvent.upload(await screen.findByLabelText('Importer une sauvegarde'), file('{"format":"autre"}'));
    expect(await screen.findByRole('alert')).toHaveTextContent("Ce fichier ne peut pas être importé");
    expect(screen.queryByRole('button', { name: 'Remplacer mes données' })).not.toBeInTheDocument();
    expect(await db.recipes.count()).toBe(1);
  });

  it("montre un aperçu puis restaure après confirmation, avec sauvegarde préalable", async () => {
    const source = createTestDb();
    await source.recipes.add(makeRecipe({ title: 'Gratin de poireaux' }));
    const text = serializeBackup(await exportBackup(source));

    const db = renderApp('/parametres');
    await db.recipes.add(makeRecipe({ title: 'Ancienne recette' }));

    await userEvent.upload(await screen.findByLabelText('Importer une sauvegarde'), file(text));
    const preview = await screen.findByRole('region', { name: 'Aperçu de la sauvegarde' });
    const recipesRow = within(preview).getByRole('row', { name: /Recettes/ });
    expect(within(recipesRow).getAllByRole('cell').map((c) => c.textContent)).toEqual(['1', '1']);
    // Aperçu seul : rien n'a encore changé.
    expect((await db.recipes.toArray()).map((r) => r.title)).toEqual(['Ancienne recette']);
    expect(download).not.toHaveBeenCalled();

    await userEvent.click(within(preview).getByRole('button', { name: 'Remplacer mes données' }));
    expect(await screen.findByText(/Sauvegarde restaurée/)).toBeInTheDocument();
    expect((await db.recipes.toArray()).map((r) => r.title)).toEqual(['Gratin de poireaux']);

    // La copie de l'état d'avant a été téléchargée et contient l'ancienne recette.
    expect(download).toHaveBeenCalledTimes(1);
    const [name, snapshot] = download.mock.calls[0] as [string, string];
    expect(name).toMatch(/^coin-de-table-avant-restauration-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(snapshot).tables.recipes[0].title).toBe('Ancienne recette');
  });

  it("permet d'annuler après l'aperçu", async () => {
    const source = createTestDb();
    const text = serializeBackup(await exportBackup(source));
    const db = renderApp('/parametres');
    await db.recipes.add(makeRecipe({ title: 'Intacte' }));

    await userEvent.upload(await screen.findByLabelText('Importer une sauvegarde'), file(text));
    const preview = await screen.findByRole('region', { name: 'Aperçu de la sauvegarde' });
    await userEvent.click(within(preview).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('region', { name: 'Aperçu de la sauvegarde' })).not.toBeInTheDocument();
    expect(await db.recipes.count()).toBe(1);
  });
});
