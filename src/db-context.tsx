import { createContext, useContext, type ReactNode } from 'react';
import { getDb, type CoinDeTableDb } from './data/db';

const DbContext = createContext<CoinDeTableDb | null>(null);

/** Fournit la base à l'arbre React ; les tests passent leur propre base. */
export function DbProvider({ db, children }: { db?: CoinDeTableDb; children: ReactNode }) {
  return <DbContext.Provider value={db ?? getDb()}>{children}</DbContext.Provider>;
}

export function useDb(): CoinDeTableDb {
  const db = useContext(DbContext);
  if (!db) throw new Error('useDb doit être utilisé dans un <DbProvider>');
  return db;
}
