import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AppRoutes } from './App';
import { ensureCatalogue } from './data/repositories/catalogue';
import { addShoppingItem } from './data/repositories/shopping';
import { addLot } from './data/repositories/stock';
import { DbProvider } from './db-context';
import { createTestDb, disposeTestDbs } from './test/helpers';

afterEach(disposeTestDbs);

async function renderAt(path: string) {
  const db = createTestDb();
  await ensureCatalogue(db);
  render(
    <DbProvider db={db}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </DbProvider>,
  );
  return db;
}

describe('écran Saison', () => {
  it('cherche sans tenir compte des accents et ouvre la fiche avec sa provenance', async () => {
    await renderAt('/saison');
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Rechercher un aliment' }), 'epinard');
    const link = await screen.findByRole('link', { name: /Épinard/ });
    await userEvent.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Épinard' })).toBeInTheDocument();
    expect(screen.getByText(/Source : ADEME/)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').filter((li) => li.className.includes('months__item'))).toHaveLength(12);
  });

  it('change de mois avec les flèches et filtre par catégorie', async () => {
    await renderAt('/saison');
    const select = await screen.findByRole('combobox', { name: 'Mois' });
    await userEvent.selectOptions(select, '7');
    await userEvent.click(screen.getByRole('button', { name: 'Fruits' }));
    expect(await screen.findByRole('link', { name: /Abricot/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Carotte/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mois suivant' }));
    expect(select).toHaveValue('8');
  });

  it('ajoute aux favoris', async () => {
    await renderAt('/saison');
    await userEvent.type(await screen.findByRole('searchbox'), 'pomme');
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter Pomme aux favoris' }));
    expect(await screen.findByRole('button', { name: 'Retirer Pomme des favoris' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('retrouve un favori hors saison avec le filtre Favoris', async () => {
    const db = await renderAt('/saison');
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Mois' }), '12');
    await userEvent.type(screen.getByRole('searchbox'), 'fraise');
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter Fraise aux favoris' }));
    await userEvent.clear(screen.getByRole('searchbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Favoris' }));
    expect(await screen.findByRole('link', { name: /Fraise/ })).toBeInTheDocument();
    expect((await db.settings.get('app'))?.favoriteFoodIds).toEqual(['fraise']);
  });

  it('ajoute un aliment aux courses depuis sa fiche', async () => {
    const db = await renderAt('/saison/carotte');
    await userEvent.type(await screen.findByLabelText(/Quantité/), '500');
    await userEvent.click(screen.getByRole('button', { name: /Aux courses/ }));
    await waitFor(async () => expect(await db.shoppingItems.toArray()).toMatchObject([{ foodId: 'carotte', quantity: 500, unit: 'g', origins: ['saison'] }]));
  });

  it('signale un aliment inconnu', async () => {
    await renderAt('/saison/nimportequoi');
    expect(await screen.findByRole('heading', { name: 'Aliment introuvable' })).toBeInTheDocument();
  });
});

describe('garde-manger', () => {
  it('ajoute un lot, retire une quantité, refuse de passer sous zéro', async () => {
    const db = await renderAt('/stock');
    await userEvent.click(await screen.findByText('Ajouter un produit'));
    await userEvent.type(screen.getByLabelText('Produit'), 'Lentille');
    await userEvent.type(screen.getByLabelText('Quantité'), '100');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByRole('heading', { name: 'Lentille' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retirer 100 g' }));
    await waitFor(async () => expect((await db.stockLots.toArray())[0]?.quantity).toBe(0));
    await userEvent.click(screen.getByRole('button', { name: 'Retirer 100 g' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Stock insuffisant');
    expect((await db.stockLots.toArray())[0]?.quantity).toBe(0);
  });

  it('liste « À racheter » et envoie aux courses sans doublon', async () => {
    const db = await renderAt('/stock');
    await addLot(db, { foodId: 'riz', location: 'placard', quantity: 0, unit: 'g' });
    await userEvent.click(await screen.findByRole('button', { name: 'À racheter' }));
    expect(await screen.findByRole('heading', { name: 'Riz' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter aux courses' }));
    expect(await screen.findByRole('status', {}, { timeout: 2000 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter aux courses' }));
    await waitFor(() => expect(screen.getByText(/0 ajouté.*1 déjà sur la liste/)).toBeInTheDocument());
    expect(await db.shoppingItems.count()).toBe(1);
  });
});

describe('courses', () => {
  it('coche, termine, et range dans le garde-manger une seule fois', async () => {
    const db = await renderAt('/courses');
    await addShoppingItem(db, { foodId: 'riz', quantity: 1, unit: 'kg', aisleId: 'epicerie', origin: 'manuel' });
    await userEvent.click(await screen.findByRole('checkbox', { name: /Riz/ }));
    expect(await screen.findByText(/1 \/ 1 article/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Terminer les courses' }));
    const panel = await screen.findByRole('dialog', { name: 'Terminer les courses' });
    const qty = within(panel).getByLabelText(/Quantité achetée/);
    await userEvent.clear(qty);
    await userEvent.type(qty, '750');
    await userEvent.selectOptions(within(panel).getByLabelText('Unité'), 'g');
    const confirm = within(panel).getByRole('button', { name: 'Ranger dans le garde-manger' });
    await userEvent.dblClick(confirm);
    await waitFor(async () => expect(await db.stockLots.toArray()).toMatchObject([{ foodId: 'riz', quantity: 750, unit: 'g' }]));
    expect(await db.stockLots.count()).toBe(1);
  });

  it('ajoute à la main, avec le rayon du catalogue', async () => {
    const db = await renderAt('/courses');
    await userEvent.type(await screen.findByLabelText('Article'), 'Carotte');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter à la liste' }));
    await waitFor(async () => expect(await db.shoppingItems.toArray()).toMatchObject([{ foodId: 'carotte', aisleId: 'fruits-legumes' }]));
    expect(await screen.findByRole('heading', { name: 'Fruits et légumes' })).toBeInTheDocument();
  });
});

describe('accueil', () => {
  it('affiche le panier du mois', async () => {
    await renderAt('/');
    expect(await screen.findByRole('heading', { name: /Panier de/ })).toBeInTheDocument();
  });
});
