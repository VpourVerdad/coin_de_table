import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AppRoutes } from './App';
import { ensureCatalogue } from './data/repositories/catalogue';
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

describe('garde-manger : suppression', () => {
  it('supprime un lot et son historique après confirmation, et peut annuler', async () => {
    const db = createTestDb();
    await ensureCatalogue(db);
    const lot = await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g', acquiredAt: '2026-12-01' });
    render(
      <DbProvider db={db}>
        <MemoryRouter initialEntries={['/stock']}>
          <AppRoutes />
        </MemoryRouter>
      </DbProvider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(await db.stockLots.get(lot.id)).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Oui, supprimer' }));
    await waitFor(async () => expect(await db.stockLots.count()).toBe(0));
    expect(await db.stockMovements.count()).toBe(0);
  });
});

describe('favoris : fiche aliment', () => {
  it('le bouton propose de retirer un favori, et le retire', async () => {
    const db = await renderAt('/saison/orange');
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter aux favoris' }));
    const remove = await screen.findByRole('button', { name: 'Retirer des favoris' });
    expect(remove).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(remove);
    expect(await screen.findByRole('button', { name: 'Ajouter aux favoris' })).toHaveAttribute('aria-pressed', 'false');
    expect((await db.settings.get('app'))?.favoriteFoodIds).toEqual([]);
  });
});

describe('réglages', () => {
  it("s'affichent sans attendre la base", async () => {
    await renderAt('/parametres');
    expect(screen.queryByText('Chargement des réglages…')).not.toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: 'Vegan' })).toBeInTheDocument();
  });
});
