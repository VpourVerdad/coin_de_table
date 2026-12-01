import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createOffClient, type OffClient } from './client';

const OffContext = createContext<OffClient | null>(null);

/** Fournit le client Open Food Facts ; les tests injectent un faux client. */
export function OffProvider({ client, children }: { client?: OffClient; children: ReactNode }) {
  const value = useMemo(() => client ?? createOffClient(), [client]);
  return <OffContext.Provider value={value}>{children}</OffContext.Provider>;
}

export function useOffClient(): OffClient {
  const c = useContext(OffContext);
  if (!c) throw new Error('useOffClient doit être utilisé dans un <OffProvider>');
  return c;
}
