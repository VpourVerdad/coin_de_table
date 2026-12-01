import { describe, expect, it } from 'vitest';
import { dietAssessment, itemRef, settings, shoppingItem, stockLot } from './schemas';

const assessment = (vegetarian: string, vegan: string) => ({
  vegetarian,
  vegan,
  evidence: [],
  source: 'test',
  assessedAt: '2026-12-01T20:00:00.000Z',
});

describe('dietAssessment', () => {
  it.each([
    ['YES', 'YES'],
    ['YES', 'NO'],
    ['YES', 'UNKNOWN'],
    ['NO', 'NO'],
    ['UNKNOWN', 'NO'],
    ['UNKNOWN', 'UNKNOWN'],
  ])('accepte végétarien %s / vegan %s', (v, vg) => {
    expect(dietAssessment.safeParse(assessment(v, vg)).success).toBe(true);
  });

  it('refuse vegan OUI avec végétarien NON ou inconnu', () => {
    expect(dietAssessment.safeParse(assessment('NO', 'YES')).success).toBe(false);
    expect(dietAssessment.safeParse(assessment('UNKNOWN', 'YES')).success).toBe(false);
  });

  it('refuse végétarien NON avec vegan autre que NON', () => {
    expect(dietAssessment.safeParse(assessment('NO', 'UNKNOWN')).success).toBe(false);
  });
});

describe('itemRef', () => {
  it('exige exactement une référence', () => {
    expect(itemRef.safeParse({ foodId: 'carotte' }).success).toBe(true);
    expect(itemRef.safeParse({ gtin: '3017620422003' }).success).toBe(true);
    expect(itemRef.safeParse({}).success).toBe(false);
    expect(itemRef.safeParse({ foodId: 'carotte', gtin: '3017620422003' }).success).toBe(false);
  });
});

describe('stockLot', () => {
  const base = { id: crypto.randomUUID(), customName: 'Riz', location: 'placard', unit: 'g', present: true };

  it('accepte une quantité inconnue (null) et une quantité positive', () => {
    expect(stockLot.safeParse({ ...base, quantity: null }).success).toBe(true);
    expect(stockLot.safeParse({ ...base, quantity: 0 }).success).toBe(true);
    expect(stockLot.safeParse({ ...base, quantity: 12.5 }).success).toBe(true);
  });

  it('refuse un stock négatif', () => {
    expect(stockLot.safeParse({ ...base, quantity: -1 }).success).toBe(false);
  });

  it('refuse un lot sans référence ou avec deux références', () => {
    const noRef = { id: base.id, location: base.location, unit: base.unit, present: base.present };
    expect(stockLot.safeParse({ ...noRef, quantity: 1 }).success).toBe(false);
    expect(stockLot.safeParse({ ...base, foodId: 'riz', quantity: 1 }).success).toBe(false);
  });

  it('refuse une date de péremption mal formée', () => {
    expect(stockLot.safeParse({ ...base, quantity: 1, expiryDate: '01/12/2026' }).success).toBe(false);
    expect(stockLot.safeParse({ ...base, quantity: 1, expiryDate: '2026-12-01', expiryType: 'DLC' }).success).toBe(true);
  });
});

describe('shoppingItem et settings', () => {
  it('refuse une quantité négative', () => {
    const item = {
      id: crypto.randomUUID(),
      listId: crypto.randomUUID(),
      customName: 'Tofu',
      quantity: -2,
      unit: '',
      aisleId: 'frais',
      checked: false,
      origins: [],
    };
    expect(shoppingItem.safeParse(item).success).toBe(false);
    expect(shoppingItem.safeParse({ ...item, quantity: 2 }).success).toBe(true);
  });

  it('refuse un réglage de mouvement inconnu', () => {
    expect(settings.safeParse({ id: 'app', dietPreference: 'vegan', motion: 'turbo', locale: 'fr' }).success).toBe(false);
  });
});
