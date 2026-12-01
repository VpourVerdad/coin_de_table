import type { Aisle } from '../../domain/schemas';

/** Rayons par défaut (SPEC.md, « Courses »). L'ordre est configurable plus tard. */
export const DEFAULT_AISLES: Aisle[] = [
  { id: 'fruits-legumes', name: 'Fruits et légumes', order: 0 },
  { id: 'epicerie', name: 'Épicerie', order: 1 },
  { id: 'frais', name: 'Frais', order: 2 },
  { id: 'surgeles', name: 'Surgelés', order: 3 },
  { id: 'boulangerie', name: 'Boulangerie', order: 4 },
  { id: 'boissons', name: 'Boissons', order: 5 },
  { id: 'autres', name: 'Autres', order: 6 },
];
