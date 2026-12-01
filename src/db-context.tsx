import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { ensureCatalogue } from './data/repositories/catalogue';
import { ensureSeedRecipes } from './data/repositories/recipes';
import { getDb, type CoinDeTableDb } from './data/db';

const DbContext = createContext<CoinDeTableDb | null>(null);

/** Fournit la base à l'arbre React ; les tests passent leur propre base. */
export function DbProvider({ db, seedRecipes = true, children }: { db?: CoinDeTableDb; seedRecipes?: boolean; children: ReactNode }) {
  const value = db ?? getDb();
  useEffect(() => {
    // Charge ou met à jour le catalogue d'aliments embarqué (idempotent).
    const ignoreClosed = (what: string) => (e: unknown) => {
      // Base fermée pendant le chargement (démontage, tests) : sans importance.
      if (e instanceof Error && e.name === 'DatabaseClosedError') return;
      console.error(what, e);
    };
    ensureCatalogue(value).catch(ignoreClosed('Catalogue non chargé'));
    // Recettes d'exemple : une seule fois par version (une recette supprimée ne revient pas).
    if (seedRecipes) ensureSeedRecipes(value).catch(ignoreClosed('Recettes d’exemple non chargées'));
  }, [value, seedRecipes]);
  return <DbContext.Provider value={value}>{children}</DbContext.Provider>;
}

export function useDb(): CoinDeTableDb {
  const db = useContext(DbContext);
  if (!db) throw new Error('useDb doit être utilisé dans un <DbProvider>');
  return db;
}
