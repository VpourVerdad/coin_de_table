import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { ensureCatalogue } from './data/repositories/catalogue';
import { DbProvider } from './db-context';
import type { OffClient, OffProduct, OffResult } from './services/off/client';
import { OffProvider } from './services/off/context';
import { createTestDb, disposeTestDbs } from './test/helpers';
import { classifyCameraError } from './services/barcode/scan';

const GTIN = '3017620422003';
const off = (over: Partial<OffProduct> = {}): OffProduct => ({
  code: GTIN,
  name: 'Pâte à tartiner',
  brand: 'Marque',
  quantity: '400 g',
  ingredientsText: 'Sucre, huile de palme, LAIT écrémé en poudre, vanilline',
  analysisTags: ['en:maybe-vegan', 'en:vegetarian'],
  traces: ['en:nuts'],
  allergens: ['en:milk'],
  labels: [],
  ingredients: [
    { id: 'en:sugar', vegan: 'maybe', vegetarian: 'yes', isInTaxonomy: true },
    { id: 'en:milk', vegan: 'no', vegetarian: 'yes', isInTaxonomy: true },
  ],
  unknownIngredientsCount: 0,
  ...over,
});

function fakeClient(result: OffResult | (() => Promise<OffResult>)): OffClient & { fetchProduct: ReturnType<typeof vi.fn> } {
  return { fetchProduct: vi.fn(() => (typeof result === 'function' ? result() : Promise.resolve(result))) };
}

function Where() {
  return <output aria-label="chemin">{useLocation().pathname}</output>;
}

async function renderAt(path: string, client: OffClient = fakeClient({ kind: 'not_found' })) {
  const db = createTestDb();
  await ensureCatalogue(db);
  render(
    <DbProvider db={db}>
      <OffProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
          <Where />
        </MemoryRouter>
      </OffProvider>
    </DbProvider>,
  );
  return db;
}

const setSecure = (v: boolean) => Object.defineProperty(window, 'isSecureContext', { value: v, configurable: true });

beforeEach(() => setSecure(true));
afterEach(async () => {
  await disposeTestDbs();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(window, 'BarcodeDetector');
});

describe('scanner : saisie manuelle', () => {
  it('refuse un code invalide avec un message, puis ouvre la fiche pour un code valide', async () => {
    await renderAt('/scanner');
    const input = await screen.findByLabelText(/Code-barres/);
    await userEvent.type(input, '12345');
    await userEvent.click(screen.getByRole('button', { name: 'Chercher' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('8, 12, 13 ou 14 chiffres');
    await userEvent.clear(input);
    await userEvent.type(input, '3017620422004');
    await userEvent.click(screen.getByRole('button', { name: 'Chercher' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('clé de contrôle');
    expect(screen.getByLabelText('chemin')).toHaveTextContent('/scanner');
    await userEvent.clear(input);
    await userEvent.type(input, '3017 6204 22003');
    await userEvent.click(screen.getByRole('button', { name: 'Chercher' }));
    await waitFor(() => expect(screen.getByLabelText('chemin')).toHaveTextContent(`/produits/${GTIN}`));
  });
  it('liste les derniers scans avec leur statut', async () => {
    const db = await renderAt('/scanner');
    expect(await screen.findByText('Aucun scan pour le moment.')).toBeInTheDocument();
    void db;
  });
});

describe('scanner : caméra', () => {
  it('permission refusée : message clair et saisie manuelle toujours possible', async () => {
    class Detector { detect = vi.fn(); }
    vi.stubGlobal('BarcodeDetector', Detector);
    const getUserMedia = vi.fn().mockRejectedValue(Object.assign(new Error('refus'), { name: 'NotAllowedError' }));
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    await renderAt('/scanner');
    await userEvent.click(await screen.findByRole('button', { name: /Scanner un code-barres/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('refusé');
    expect(screen.getByLabelText(/Code-barres/)).toBeEnabled();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
  it('contexte non sécurisé ou sans caméra : explication, aucune demande de permission', async () => {
    setSecure(false);
    const getUserMedia = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    await renderAt('/scanner');
    await userEvent.click(await screen.findByRole('button', { name: /Scanner un code-barres/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('HTTPS');
    expect(getUserMedia).not.toHaveBeenCalled();
  });
  it('lit un code valide, arrête la caméra et ouvre la fiche ; un code invalide est signalé', async () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn().mockResolvedValue(stream) }, configurable: true });
    let calls = 0;
    class Detector { detect = vi.fn(() => Promise.resolve([{ rawValue: ++calls === 1 ? '3017620422004' : GTIN }])); }
    vi.stubGlobal('BarcodeDetector', Detector);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { get: () => 4, configurable: true });
    await renderAt('/scanner');
    await userEvent.click(await screen.findByRole('button', { name: /Scanner un code-barres/ }));
    expect(await screen.findByText(/n’est pas valide/, {}, { timeout: 3000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('chemin')).toHaveTextContent(`/produits/${GTIN}`), { timeout: 3000 });
    expect(stop).toHaveBeenCalled();
  });
  it('libère la caméra quand on quitte l’écran', async () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn().mockResolvedValue(stream) }, configurable: true });
    vi.stubGlobal('BarcodeDetector', class { detect = vi.fn(() => Promise.resolve([])); });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    await renderAt('/scanner');
    await userEvent.click(await screen.findByRole('button', { name: /Scanner un code-barres/ }));
    await screen.findByRole('button', { name: 'Arrêter la caméra' });
    await userEvent.click(screen.getByRole('link', { name: 'Saison' }));
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });
  it('classe les erreurs du navigateur', () => {
    expect(classifyCameraError({ name: 'NotAllowedError' }).problem).toBe('denied');
    expect(classifyCameraError({ name: 'NotFoundError' }).problem).toBe('no-camera');
    expect(classifyCameraError({ name: 'NotReadableError' }).problem).toBe('busy');
    expect(classifyCameraError(new Error('?')).problem).toBe('unknown');
  });
});

describe('fiche produit', () => {
  it('affiche statut, preuves, traces séparées et attribution', async () => {
    await renderAt(`/produits/${GTIN}`, fakeClient({ kind: 'found', product: off() }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Pâte à tartiner' })).toBeInTheDocument();
    expect(screen.getAllByText('Végétarien non vegan').length).toBeGreaterThan(0);
    expect(screen.getByText(/« lait » : lait ou dérivé laitier/)).toBeInTheDocument();
    expect(screen.getByText(/Indices d’Open Food Facts/)).toBeInTheDocument();
    expect(screen.getByText(/Traces possibles :/).parentElement).toHaveTextContent('nuts');
    expect(screen.getByText(/Allergènes :/).parentElement).toHaveTextContent('milk');
    expect(screen.getByText(/ODbL/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /fiche d’origine/ })).toHaveAttribute('href', expect.stringContaining(GTIN));
  });
  it('code invalide dans l’adresse : erreur explicite sans appel réseau', async () => {
    const client = fakeClient({ kind: 'not_found' });
    await renderAt('/produits/123', client);
    expect(await screen.findByRole('heading', { name: 'Code-barres invalide' })).toBeInTheDocument();
    expect(client.fetchProduct).not.toHaveBeenCalled();
  });
  it('404 : propose de créer la fiche, statut « à vérifier » par défaut', async () => {
    const db = await renderAt(`/produits/${GTIN}`, fakeClient({ kind: 'not_found' }));
    expect(await screen.findByRole('heading', { name: 'Produit inconnu' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Créer la fiche' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('nom');
    await userEvent.type(screen.getByLabelText('Nom du produit'), 'Pâté maison');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la fiche' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Pâté maison' })).toBeInTheDocument();
    expect(screen.getAllByText('À vérifier').length).toBeGreaterThan(0);
    expect((await db.products.get(GTIN))?.local).toBe(true);
  });
  it('délai dépassé sans cache : erreur claire, puis « Réessayer » réussit', async () => {
    const results: OffResult[] = [{ kind: 'error', reason: 'timeout', message: 'Open Food Facts met trop de temps à répondre.' }, { kind: 'found', product: off() }];
    const client = fakeClient(() => Promise.resolve(results.shift() as OffResult));
    await renderAt(`/produits/${GTIN}`, client);
    expect(await screen.findByRole('alert')).toHaveTextContent('trop de temps');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Pâte à tartiner' })).toBeInTheDocument();
  });
  it('conflit : OFF dit vegan mais le lait est trouvé => non vegan et conflit expliqué', async () => {
    const p = off({ analysisTags: ['en:vegan', 'en:vegetarian'], ingredients: undefined, unknownIngredientsCount: undefined });
    await renderAt(`/produits/${GTIN}`, fakeClient({ kind: 'found', product: p }));
    expect(await screen.findByText(/le statut le plus prudent est retenu/)).toBeInTheDocument();
    expect(screen.getAllByText('Non vegan — végétarien à vérifier').length).toBeGreaterThan(0);
  });
  it('« Votre classification » : visible, avertit en cas de contradiction, réversible', async () => {
    const db = await renderAt(`/produits/${GTIN}`, fakeClient({ kind: 'found', product: off() }));
    await screen.findByRole('heading', { level: 1, name: 'Pâte à tartiner' });
    await userEvent.click(screen.getByText('Corriger la classification'));
    await userEvent.click(screen.getAllByRole('radio', { name: 'Oui' })[1] as HTMLElement);
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer ma classification' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('motif');
    await userEvent.type(screen.getByLabelText('Motif'), 'Fabricant contacté');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer ma classification' }));
    expect(await screen.findByRole('heading', { name: 'Votre classification' })).toBeInTheDocument();
    expect(screen.getByText(/Ta classification diffère/)).toBeInTheDocument();
    expect((await db.products.get(GTIN))?.analysis.vegan).toBe('NO');
    await userEvent.click(screen.getByRole('button', { name: 'Réinitialiser ma classification' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Votre classification' })).not.toBeInTheDocument());
    expect(await db.dietOverrides.count()).toBe(0);
  });
  it('indique la compatibilité avec la préférence, sans modifier le statut', async () => {
    const db = await renderAt(`/produits/${GTIN}`, fakeClient({ kind: 'found', product: off() }));
    expect(await screen.findByText(/Compatible avec ta préférence végétarienne/)).toBeInTheDocument();
    await db.settings.update('app', { dietPreference: 'vegan' });
    expect(await screen.findByText(/Non compatible avec ta préférence vegan/)).toBeInTheDocument();
  });
  it('ajoute au garde-manger et aux courses avec le nom du produit', async () => {
    const db = await renderAt(`/produits/${GTIN}`, fakeClient({ kind: 'found', product: off() }));
    await screen.findByRole('heading', { level: 1, name: 'Pâte à tartiner' });
    await userEvent.type(screen.getByLabelText(/Quantité/), '400');
    await userEvent.click(screen.getByRole('button', { name: /Au garde-manger/ }));
    await userEvent.click(screen.getByRole('button', { name: /Aux courses/ }));
    await waitFor(async () => expect(await db.stockLots.toArray()).toMatchObject([{ gtin: GTIN, quantity: 400, unit: 'g' }]));
    expect(await db.shoppingItems.toArray()).toMatchObject([{ gtin: GTIN, origins: ['scan'] }]);
  });
  it('favori de produit : listé sur l’écran Scanner', async () => {
    await renderAt(`/produits/${GTIN}`, fakeClient({ kind: 'found', product: off() }));
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter aux favoris' }));
    await userEvent.click(screen.getByRole('link', { name: 'Scanner' }));
    const favs = await screen.findByRole('heading', { name: /Favoris/ });
    expect(within(favs.parentElement as HTMLElement).getByText('Pâte à tartiner')).toBeInTheDocument();
  });
});
