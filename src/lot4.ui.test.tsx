import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AppRoutes } from './App';
import { ensureCatalogue } from './data/repositories/catalogue';
import { saveRecipe } from './data/repositories/recipes';
import { addLot } from './data/repositories/stock';
import { DbProvider } from './db-context';
import type { Recipe } from './domain/schemas';
import { createTestDb, disposeTestDbs } from './test/helpers';

afterEach(disposeTestDbs);

function Where() {
  return <output aria-label="chemin">{useLocation().pathname}</output>;
}

async function renderAt(path: string, setup?: (db: ReturnType<typeof createTestDb>) => Promise<void>) {
  const db = createTestDb();
  await ensureCatalogue(db);
  await setup?.(db);
  render(
    <DbProvider db={db} seedRecipes={false}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
        <Where />
      </MemoryRouter>
    </DbProvider>,
  );
  return db;
}

const ing = (foodId: string, quantity: number | undefined, unit = 'g', optional = false): Recipe['ingredients'][number] => ({
  id: crypto.randomUUID(),
  foodId,
  ...(quantity !== undefined ? { quantity } : {}),
  unit,
  optional,
});

const riceRecipe = (over: Partial<Parameters<typeof saveRecipe>[1]> = {}) => ({
  title: 'Riz aux lentilles',
  servings: 2,
  prepMinutes: 5,
  cookMinutes: 20,
  ingredients: [ing('riz', 200), ing('lentille', 100)],
  steps: ['Cuire'],
  tags: [],
  favorite: false,
  source: 'Recette personnelle',
  ...over,
});

describe('création et édition', () => {
  it('refuse une recette incomplète avec des messages clairs', async () => {
    await renderAt('/recettes/nouvelle');
    await userEvent.click(await screen.findByRole('button', { name: 'Enregistrer la recette' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Donne un titre');
    expect(alert).toHaveTextContent('au moins un ingrédient');
    expect(alert).toHaveTextContent('au moins une étape');
  });

  it('crée une recette avec ingrédient du catalogue et nom libre, puis la modifie', async () => {
    const db = await renderAt('/recettes/nouvelle');
    await userEvent.type(await screen.findByLabelText('Titre'), 'Riz sauté');
    await userEvent.type(screen.getByLabelText('Ingrédient 1'), 'Riz');
    await userEvent.type(screen.getByLabelText('Quantité'), '200');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter un ingrédient' }));
    await userEvent.type(screen.getByLabelText('Ingrédient 2'), 'Sauce maison');
    await userEvent.type(screen.getByLabelText('Étape 1'), 'Cuire le riz');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer la recette' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Riz sauté' })).toBeInTheDocument();
    const [saved] = await db.recipes.toArray();
    expect(saved?.ingredients).toMatchObject([{ foodId: 'riz', quantity: 200, unit: 'g' }, { customName: 'Sauce maison', optional: false }]);
    expect(saved?.source).toBe('Recette personnelle');

    await userEvent.click(screen.getByRole('link', { name: /Modifier/ }));
    const title = await screen.findByLabelText('Titre');
    expect(title).toHaveValue('Riz sauté');
    await userEvent.clear(title);
    await userEvent.type(title, 'Riz sauté aux légumes');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer la recette' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Riz sauté aux légumes' })).toBeInTheDocument();
    expect(await db.recipes.count()).toBe(1);
  });

  it('refuse une quantité invalide', async () => {
    await renderAt('/recettes/nouvelle');
    await userEvent.type(await screen.findByLabelText('Titre'), 'X');
    await userEvent.type(screen.getByLabelText('Ingrédient 1'), 'Riz');
    await userEvent.type(screen.getByLabelText('Quantité'), 'beaucoup');
    await userEvent.type(screen.getByLabelText('Étape 1'), 'Cuire');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer la recette' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('quantité doit être un nombre');
  });
});

describe('liste', () => {
  it('filtre par régime, durée et favoris, et cherche sans accents', async () => {
    await renderAt('/recettes', async (db) => {
      await saveRecipe(db, riceRecipe({ title: 'Soupe vegan', cookMinutes: 10, ingredients: [ing('carotte', 300)] }));
      await saveRecipe(db, riceRecipe({ title: 'Omelette', cookMinutes: 40, ingredients: [ing('oeuf', 4, 'piece')] }));
    });
    expect(await screen.findByRole('link', { name: /Soupe vegan/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Omelette/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Vegan' }));
    expect(screen.queryByRole('link', { name: /Omelette/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Vegan' }));
    await userEvent.click(screen.getByRole('button', { name: 'Végétarien' }));
    expect(screen.getByRole('link', { name: /Omelette/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '30 min max' }));
    expect(screen.queryByRole('link', { name: /Omelette/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter Soupe vegan aux favoris' }));
    await userEvent.click(screen.getByRole('button', { name: 'Favoris' }));
    expect(await screen.findByRole('button', { name: 'Retirer Soupe vegan des favoris' })).toBeInTheDocument();
  });

  it('propose des idées anti-gaspi pour un stock proche de sa date', async () => {
    await renderAt('/recettes', async (db) => {
      await saveRecipe(db, riceRecipe({ title: 'Riz express', ingredients: [ing('riz', 200)] }));
      await saveRecipe(db, riceRecipe({ title: 'Salade', ingredients: [ing('salade', 1, 'piece')] }));
      const soon = new Date();
      soon.setDate(soon.getDate() + 1);
      await addLot(db, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g', expiryDate: soon.toISOString().slice(0, 10), expiryType: 'DLC' });
    });
    const section = (await screen.findByRole('heading', { name: 'Idées anti-gaspi' })).closest('section') as HTMLElement;
    expect(within(section).getByRole('link', { name: 'Riz express' })).toBeInTheDocument();
    expect(within(section).queryByText('Salade')).not.toBeInTheDocument();
  });

  it('importe un fichier après aperçu et refuse un fichier étranger', async () => {
    const db = await renderAt('/recettes');
    const input = await screen.findByLabelText('Fichier de recettes à importer');
    await userEvent.upload(input, new File(['{"x":1}'], 'x.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('pas un export de recettes');
    const good = JSON.stringify({
      format: 'coin-de-table-recettes',
      version: 1,
      recipes: [{ ...riceRecipe({ title: 'Importée' }), id: crypto.randomUUID(), updatedAt: new Date().toISOString() }],
    });
    await userEvent.upload(input, new File([good], 'r.json', { type: 'application/json' }));
    expect(await screen.findByText('Importer 1 recette ?')).toBeInTheDocument();
    expect(await db.recipes.count()).toBe(0);
    const preview = screen.getByRole('heading', { name: 'Importer 1 recette ?' }).closest('section') as HTMLElement;
    await userEvent.click(within(preview).getByRole('button', { name: 'Importer' }));
    await waitFor(async () => expect(await db.recipes.count()).toBe(1));
    expect((await db.recipes.toArray())[0]).toMatchObject({ title: 'Importée', favorite: false });
  });
});

describe('fiche recette', () => {
  async function withRecipe(setup?: (db: ReturnType<typeof createTestDb>) => Promise<void>, over = {}) {
    let id = '';
    const db = await renderAt('/recettes', async (d) => {
      await setup?.(d);
      id = (await saveRecipe(d, riceRecipe(over))).id;
    });
    await userEvent.click(await screen.findByRole('link', { name: /Riz aux lentilles/ }));
    await screen.findByRole('heading', { level: 1, name: 'Riz aux lentilles' });
    return { db, id };
  }

  it('adapte les portions proportionnellement', async () => {
    await withRecipe();
    const hasLine = (text: string) => screen.getAllByRole('listitem').some((li) => li.textContent?.startsWith(text));
    await waitFor(() => expect(hasLine('Riz · 200 g')).toBe(true));
    await userEvent.click(screen.getByRole('button', { name: 'Plus de portions' }));
    await userEvent.click(screen.getByRole('button', { name: 'Plus de portions' }));
    expect(screen.getByText('4 portions')).toBeInTheDocument();
    await waitFor(() => expect(hasLine('Riz · 400 g')).toBe(true));
    expect(hasLine('Lentille · 200 g')).toBe(true);
  });

  it('affiche disponibles, manquants et statut, puis ajoute les manquants après aperçu', async () => {
    const { db } = await withRecipe(async (d) => {
      await addLot(d, { foodId: 'riz', location: 'placard', quantity: 150, unit: 'g' });
    });
    const line = (text: string) => screen.getAllByRole('listitem').some((li) => li.textContent?.includes(text));
    await waitFor(() => expect(line('Il manque 50 g')).toBe(true));
    expect(line('À acheter : 100 g')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: /Ajouter les manquants aux courses/ }));
    expect(await screen.findByRole('heading', { name: 'Ajouter aux courses' })).toBeInTheDocument();
    expect(await db.shoppingItems.count()).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: /Confirmer l’ajout \(2\)/ }));
    await waitFor(async () => expect(await db.shoppingItems.count()).toBe(2));
    const rows = await db.shoppingItems.toArray();
    expect(rows.map((r) => [r.foodId, r.quantity, r.origins[0]]).sort()).toEqual([['lentille', 100, 'recette'], ['riz', 50, 'recette']]);
    expect(await screen.findByText(/2 articles ajoutés aux courses/)).toBeInTheDocument();
  });

  it('« J’ai cuisiné » déduit le stock réel, puis se laisse annuler', async () => {
    const { db } = await withRecipe(async (d) => {
      await addLot(d, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g' });
      await addLot(d, { foodId: 'lentille', location: 'placard', quantity: 300, unit: 'g' });
    });
    await userEvent.click(screen.getByRole('button', { name: /J’ai cuisiné/ }));
    const qty = await screen.findByLabelText(/Quantité utilisée .* pour Riz/);
    await userEvent.clear(qty);
    await userEvent.type(qty, '180');
    await userEvent.click(screen.getByRole('button', { name: 'Valider la cuisson' }));
    expect(await screen.findByText(/Bon appétit/)).toBeInTheDocument();
    const quantities = Object.fromEntries((await db.stockLots.toArray()).map((l) => [l.foodId, l.quantity]));
    expect(quantities).toEqual({ riz: 320, lentille: 200 });
    await userEvent.click(await screen.findByRole('button', { name: /Annuler cette cuisson/ }));
    expect(await screen.findByText(/Cuisson annulée/)).toBeInTheDocument();
    const restored = Object.fromEntries((await db.stockLots.toArray()).map((l) => [l.foodId, l.quantity]));
    expect(restored).toEqual({ riz: 500, lentille: 300 });
  });

  it('stock insuffisant : rien n’est déduit tant que l’utilisateur ne l’accepte pas', async () => {
    const { db } = await withRecipe(async (d) => {
      await addLot(d, { foodId: 'riz', location: 'placard', quantity: 100, unit: 'g' });
    });
    await userEvent.click(screen.getByRole('button', { name: /J’ai cuisiné/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Valider la cuisson' }));
    expect(await screen.findByText(/Stock insuffisant, rien n’a été modifié/)).toBeInTheDocument();
    expect((await db.stockLots.toArray())[0]?.quantity).toBe(100);
    await userEvent.click(screen.getByRole('button', { name: 'Déduire seulement ce qui existe' }));
    expect(await screen.findByText(/seul le stock existant a été déduit/)).toBeInTheDocument();
    expect((await db.stockLots.toArray())[0]?.quantity).toBe(0);
  });

  it('supprime après confirmation', async () => {
    const { db } = await withRecipe();
    await userEvent.click(screen.getByRole('button', { name: /Supprimer la recette/ }));
    expect(await db.recipes.count()).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: 'Oui, supprimer' }));
    await waitFor(() => expect(screen.getByLabelText('chemin')).toHaveTextContent('/recettes'));
    expect(await db.recipes.count()).toBe(0);
  });

  it('duplique avec une copie éditable', async () => {
    const { db } = await withRecipe();
    await userEvent.click(screen.getByRole('button', { name: /Dupliquer/ }));
    await waitFor(() => expect(screen.getByLabelText('chemin')).toHaveTextContent(/modifier$/));
    expect(await screen.findByLabelText('Titre')).toHaveValue('Riz aux lentilles (copie)');
    expect(await db.recipes.count()).toBe(2);
  });

  it('montre le statut calculé et la déclaration séparément', async () => {
    await withRecipe(undefined, { ingredients: [ing('oeuf', 2, 'piece')], declaredDiet: { vegetarian: 'YES', vegan: 'YES' } });
    expect((await screen.findAllByText('Vegan')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Déclaré par toi/)).toBeInTheDocument();
    expect((await screen.findAllByText('Végétarien non vegan')).length).toBeGreaterThan(0);
  });
});
