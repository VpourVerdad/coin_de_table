import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { ensureCatalogue } from './data/repositories/catalogue';
import { getDb, type CoinDeTableDb } from './data/db';

const DbContext = createContext<CoinDeTableDb | null>(null);

/** Fournit la base à l'arbre React ; les tests passent leur propre base. */
export function DbProvider({ db, children }: { db?: CoinDeTableDb; children: ReactNode }) {
  const value = db ?? getDb();
  useEffect(() => {
    // Charge ou met à jour le catalogue d'aliments embarqué (idempotent).
    ensureCatalogue(value).catch((e: unknown) => {
      // Base fermée pendant le chargement (démontage, tests) : sans importance.
      if (e instanceof Error && e.name === 'DatabaseClosedError') return;
      console.error('Catalogue non chargé', e);
    });
  }, [value]);
  return <DbContext.Provider value={value}>{children}</DbContext.Provider>;
}

export function useDb(): CoinDeTableDb {
  const db = useContext(DbContext);
  if (!db) throw new Error('useDb doit être utilisé dans un <DbProvider>');
  return db;
}
