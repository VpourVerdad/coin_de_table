import { describe, expect, it } from 'vitest';
import { persistState, requestPersist } from './storage';

const fake = (persisted: boolean, grant: boolean) => {
  let state = persisted;
  return { persisted: async () => state, persist: async () => { if (grant) state = true; return state; } } as unknown as StorageManager;
};

describe('stockage persistant', () => {
  it('signale un navigateur sans API', async () => {
    expect(await persistState(undefined)).toBe('unsupported');
    expect(await requestPersist(undefined)).toBe('unsupported');
  });
  it('lit l’état sans le modifier', async () => {
    expect(await persistState(fake(true, false))).toBe('persisted');
    expect(await persistState(fake(false, true))).toBe('not-persisted');
  });
  it('relit l’état réel après la demande (un refus n’est pas présenté comme un succès)', async () => {
    expect(await requestPersist(fake(false, true))).toBe('persisted');
    expect(await requestPersist(fake(false, false))).toBe('not-persisted');
  });
});
