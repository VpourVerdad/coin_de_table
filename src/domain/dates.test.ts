import { describe, expect, it } from 'vitest';
import { formatLongDate, localMonth, toLocalDate } from './dates';

describe('dates locales Europe/Paris', () => {
  it('bascule au jour suivant à minuit heure de Paris, pas à minuit UTC', () => {
    // 30 nov 23:30 UTC = 1er déc 00:30 à Paris (UTC+1 en hiver).
    expect(toLocalDate(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01');
    expect(toLocalDate(new Date('2026-11-30T22:30:00Z'))).toBe('2026-11-30');
  });

  it("gère l'heure d'été (UTC+2)", () => {
    expect(toLocalDate(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01');
  });

  it('donne le mois local (1 à 12)', () => {
    expect(localMonth(new Date('2026-12-31T23:30:00Z'))).toBe(1);
    expect(localMonth(new Date('2026-12-15T12:00:00Z'))).toBe(12);
  });

  it('formate la date longue en français', () => {
    expect(formatLongDate(new Date('2026-12-01T12:00:00Z'))).toBe('mardi 1 décembre');
  });
});
