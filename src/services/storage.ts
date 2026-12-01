/** Stockage persistant du navigateur : évite (sans garantie) l'effacement automatique en cas de manque de place. */
export type PersistState = 'persisted' | 'not-persisted' | 'unsupported';

export async function persistState(storage: StorageManager | undefined = globalThis.navigator?.storage): Promise<PersistState> {
  if (!storage || typeof storage.persisted !== 'function') return 'unsupported';
  try {
    return (await storage.persisted()) ? 'persisted' : 'not-persisted';
  } catch {
    return 'unsupported';
  }
}

/** Demande la persistance. Le navigateur peut refuser sans explication : le résultat est relu ensuite. */
export async function requestPersist(storage: StorageManager | undefined = globalThis.navigator?.storage): Promise<PersistState> {
  if (!storage || typeof storage.persist !== 'function') return 'unsupported';
  try {
    await storage.persist();
  } catch {
    return 'unsupported';
  }
  return persistState(storage);
}
