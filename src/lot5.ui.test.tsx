import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AppRoutes } from './App';
import { ensureCatalogue } from './data/repositories/catalogue';
import { addLogEntry, setFoodNutrients } from './data/repositories/nutrition';
import { addMeal } from './data/repositories/planning';
import { saveRecipe } from './data/repositories/recipes';
import { addLot } from './data/repositories/stock';
import { DbProvider } from './db-context';
import { toLocalDate } from './domain/dates';
import { createTestDb, disposeTestDbs, makeRecipe } from './test/helpers';

afterEach(disposeTestDbs);

const today = toLocalDate(new Date());

async function renderAt(path: string, setup?: (db: ReturnType<typeof createTestDb>) => Promise<void>) {
  const db = createTestDb();
  await ensureCatalogue(db);
  await setup?.(db);
  render(
    <DbProvider db={db} seedRecipes={false}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </DbProvider>,
  );
  return db;
}

async function riceRecipe(db: ReturnType<typeof createTestDb>) {
  const { id: _i, updatedAt: _u, ...base } = makeRecipe({
    title: 'Riz lentilles',
    servings: 2,
    ingredients: [
      { id: crypto.randomUUID(), foodId: 'riz', quantity: 200, unit: 'g', optional: false },
      { id: crypto.randomUUID(), foodId: 'lentille', quantity: 100, unit: 'g', optional: false },
    ],
  });
  void _i; void _u;
  return saveRecipe(db, base);
}

describe('planning', () => {
  it('ajoute un repas sans toucher au stock, puis le retire', async () => {
    const db = await renderAt('/planning', async (d) => {
      await riceRecipe(d);
      await addLot(d, { foodId: 'riz', location: 'placard', quantity: 500, unit: 'g' });
    });
    await userEvent.click(await screen.findByRole('button', { name: /Ajouter un repas/ }));
    await userEvent.selectOptions(await screen.findByLabelText('Moment'), 'diner');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter au planning' }));
    expect(await screen.findByText(/Ton garde-manger n’a pas été modifié/)).toBeInTheDocument();
    expect((await db.mealPlans.toArray())[0]).toMatchObject({ slot: 'diner', servings: 2 });
    expect((await db.stockLots.toArray())[0]?.quantity).toBe(500);
    expect(await db.stockMovements.count()).toBe(1); // le seul mouvement est l'ajout initial du lot
    await userEvent.click(await screen.findByRole('button', { name: 'Retirer Riz lentilles du planning' }));
    await waitFor(async () => expect(await db.mealPlans.count()).toBe(0));
  });

  it('ajoute un repas libre et exige un titre', async () => {
    const db = await renderAt('/planning', async (d) => void (await riceRecipe(d)));
    await userEvent.click(await screen.findByRole('button', { name: /Ajouter un repas/ }));
    await userEvent.selectOptions(await screen.findByLabelText('Recette'), '');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter au planning' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('titre');
    await userEvent.type(screen.getByLabelText('Titre du repas'), 'Restaurant');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter au planning' }));
    await waitFor(async () => expect((await db.mealPlans.toArray())[0]?.title).toBe('Restaurant'));
  });

  it('marque un repas mangé avec le journal, puis le journal le montre ; « Pas mangé » le retire', async () => {
    const db = await renderAt('/planning', async (d) => {
      const r = await riceRecipe(d);
      await setFoodNutrients(d, 'riz', { per: '100g', values: { proteinG: 7, ironMg: null, b12Ug: null }, source: 'test' });
      await addMeal(d, { localDate: today, slot: 'dejeuner', recipeId: r.id, servings: 2 });
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Mangé et noter au journal' }));
    expect(await screen.findByText(/noté dans le journal \(2 aliments\)/)).toBeInTheDocument();
    const logs = await db.foodLogs.toArray();
    expect(logs.map((l) => l.nutrientSnapshot.proteinG).sort()).toEqual([14, null].sort());
    expect(await screen.findByRole('button', { name: 'Pas mangé' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pas mangé' }));
    await waitFor(async () => expect(await db.foodLogs.count()).toBe(0));
  });

  it('génère la liste de courses après aperçu : stock soustrait, rien d’écrit avant confirmation', async () => {
    const db = await renderAt('/planning', async (d) => {
      const r = await riceRecipe(d);
      await addLot(d, { foodId: 'riz', location: 'placard', quantity: 150, unit: 'g' });
      await addMeal(d, { localDate: today, slot: 'dejeuner', recipeId: r.id, servings: 2 });
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Générer la liste de courses' }));
    expect(await screen.findByText(/Riz · 50 g/)).toBeInTheDocument();
    expect(screen.getByText(/Lentille · 100 g/)).toBeInTheDocument();
    expect(await db.shoppingItems.count()).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: /Confirmer l’ajout \(2\)/ }));
    expect(await screen.findByText(/2 articles ajoutés aux courses/)).toBeInTheDocument();
    const items = await db.shoppingItems.toArray();
    expect(items.map((i) => [i.foodId, i.quantity]).sort()).toEqual([['lentille', 100], ['riz', 50]]);
    expect((await db.stockLots.toArray())[0]?.quantity).toBe(150);
  });

  it('change de semaine', async () => {
    await renderAt('/planning');
    const label = (await screen.findByLabelText('Semaine affichée')).querySelector('.week-nav__label') as HTMLElement;
    const first = label.textContent;
    await userEvent.click(screen.getByRole('button', { name: 'Semaine suivante' }));
    expect(label.textContent).not.toBe(first);
    await userEvent.click(screen.getByRole('button', { name: 'Cette semaine' }));
    expect(label.textContent).toBe(first);
  });
});

describe('nutrition', () => {
  it('journal du jour : valeurs connues additionnées, inconnues jamais comptées comme zéro', async () => {
    await renderAt('/nutrition', async (d) => {
      await setFoodNutrients(d, 'lentille', { per: '100g', values: { proteinG: 9, ironMg: 3, b12Ug: null }, source: 'test' });
      await addLogEntry(d, { localDate: today, ref: { foodId: 'lentille' }, amount: 200, unit: 'g', nutrientSnapshot: { proteinG: 18, ironMg: 6, b12Ug: null } });
      await addLogEntry(d, { localDate: today, ref: { customName: 'Gâteau' }, amount: 1, unit: 'piece', nutrientSnapshot: { proteinG: null, ironMg: null, b12Ug: null } });
    });
    const totals = (await screen.findByRole('heading', { name: 'Total du jour' })).closest('section') as HTMLElement;
    expect(within(totals).getByText(/Protéines/).parentElement).toHaveTextContent('18 g');
    expect(within(totals).getByText(/Vitamine B12/).parentElement).toHaveTextContent('inconnu');
    expect(totals).toHaveTextContent('1 aliment sur 2 a une valeur connue : le total est partiel.');
  });

  it('note un aliment : valeur calculée si connue, sinon « inconnu » ; unité incompatible = inconnu', async () => {
    const db = await renderAt('/nutrition', async (d) => {
      await setFoodNutrients(d, 'lentille', { per: '100g', values: { proteinG: 9, ironMg: null, b12Ug: null }, source: 'test' });
    });
    await userEvent.type(await screen.findByLabelText('Aliment mangé'), 'Lentille');
    await userEvent.type(screen.getByLabelText('Quantité', { selector: 'form[aria-label="Noter un aliment"] input' }), '250');
    await userEvent.click(screen.getByRole('button', { name: 'Noter dans le journal' }));
    await waitFor(async () => expect((await db.foodLogs.toArray())[0]?.nutrientSnapshot).toEqual({ proteinG: 22.5, ironMg: null, b12Ug: null }));
    // Même aliment en ml : pas de densité, donc inconnu.
    await userEvent.type(screen.getByLabelText('Aliment mangé'), 'Lentille');
    await userEvent.type(screen.getByLabelText('Quantité', { selector: 'form[aria-label="Noter un aliment"] input' }), '100');
    await userEvent.selectOptions(screen.getByLabelText('Unité', { selector: 'form[aria-label="Noter un aliment"] select' }), 'ml');
    await userEvent.click(screen.getByRole('button', { name: 'Noter dans le journal' }));
    await waitFor(async () => expect(await db.foodLogs.count()).toBe(2));
    expect((await db.foodLogs.toArray()).filter((l) => l.unit === 'ml')[0]?.nutrientSnapshot.proteinG).toBeNull();
  });

  it('vue semaine : graphique avec alternative textuelle et tableau, jours sans valeur « inconnu »', async () => {
    await renderAt('/nutrition', async (d) => {
      await addLogEntry(d, { localDate: today, ref: { foodId: 'lentille' }, amount: 200, unit: 'g', nutrientSnapshot: { proteinG: 18, ironMg: null, b12Ug: null } });
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Semaine' }));
    const chart = await screen.findByRole('img', { name: /Graphique en barres/ });
    expect(chart.getAttribute('aria-label')).toContain('18 g');
    expect(chart.getAttribute('aria-label')).toContain('inconnu');
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(8);
    expect(table).toHaveTextContent('rien noté');
    await userEvent.click(screen.getByRole('button', { name: 'Fer' }));
    expect(screen.getByRole('heading', { name: 'Fer de la semaine' })).toBeInTheDocument();
  });

  it('enregistre des valeurs pour un aliment, et des objectifs facultatifs sans jugement', async () => {
    const db = await renderAt('/nutrition');
    await userEvent.click(await screen.findByText('Valeurs nutritionnelles de mes aliments'));
    await userEvent.type(screen.getByLabelText('Aliment du catalogue'), 'Riz');
    await userEvent.type(screen.getByLabelText(/Protéines \(g\)/), '7,5');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les valeurs' }));
    await waitFor(async () => expect((await db.settings.get('app'))?.foodNutrients?.['riz']).toMatchObject({ per: '100g', source: 'Saisie personnelle', values: { proteinG: 7.5, ironMg: null, b12Ug: null } }));
    await userEvent.click(screen.getByText('Mes objectifs (facultatifs)'));
    await userEvent.type(screen.getByLabelText(/Objectif protéines/), '60');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer mes objectifs' }));
    await waitFor(async () => expect((await db.settings.get('app'))?.targets).toEqual({ proteinG: 60 }));
    expect(await screen.findByText(/objectif que tu as fixé : 60 g/)).toBeInTheDocument();
  });

  it('refuse une valeur négative', async () => {
    await renderAt('/nutrition');
    await userEvent.click(await screen.findByText('Valeurs nutritionnelles de mes aliments'));
    await userEvent.type(screen.getByLabelText('Aliment du catalogue'), 'Riz');
    await userEvent.type(screen.getByLabelText(/Fer \(mg\)/), '-2');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les valeurs' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('nombre positif');
  });
});

describe('courses : archives', () => {
  it('montre la date complète et le détail des articles achetés', async () => {
    await renderAt('/courses', async (d) => {
      const list = { id: crypto.randomUUID(), status: 'completed' as const, createdAt: '2026-12-01T10:00:00.000Z', completedAt: '2026-12-01T18:00:00.000Z' };
      await d.shoppingLists.add(list);
      await d.shoppingItems.add({ id: crypto.randomUUID(), listId: list.id, foodId: 'riz', quantity: 500, unit: 'g', aisleId: 'epicerie', checked: true, origins: ['manuel'] });
    });
    const summary = await screen.findByText(/mardi 1 décembre 2026 · 1 article acheté/);
    await userEvent.click(summary);
    expect(await screen.findByText(/Riz · 500 g/)).toBeInTheDocument();
  });
});
