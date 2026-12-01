/** Unités et conversions explicites (CLAUDE.md : quantités décimales non négatives, conversions explicites). */
export type Dimension = 'mass' | 'volume' | 'count' | 'none';

export interface UnitDef {
  id: string;
  label: string;
  dimension: Dimension;
  /** Facteur vers l'unité de base de la dimension (g, ml, pièce). */
  factor: number;
  /** Pas des boutons + / −. */
  step: number;
}

export const UNITS: readonly UnitDef[] = [
  { id: 'g', label: 'g', dimension: 'mass', factor: 1, step: 100 },
  { id: 'kg', label: 'kg', dimension: 'mass', factor: 1000, step: 0.5 },
  { id: 'ml', label: 'ml', dimension: 'volume', factor: 1, step: 100 },
  { id: 'l', label: 'L', dimension: 'volume', factor: 1000, step: 0.5 },
  { id: 'piece', label: 'pièce(s)', dimension: 'count', factor: 1, step: 1 },
];

const NO_UNIT: UnitDef = { id: '', label: '', dimension: 'none', factor: 1, step: 1 };

export function unitDef(unit: string): UnitDef {
  return UNITS.find((u) => u.id === unit) ?? NO_UNIT;
}

export function dimensionOf(unit: string): Dimension {
  return unitDef(unit).dimension;
}

/** Élimine les erreurs de flottants (0.1 + 0.2) sans toucher aux valeurs « propres ». */
export function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Deux unités sont additionnables si elles ont la même dimension (« pas d'unité » avec « pas d'unité »). */
export function compatible(a: string, b: string): boolean {
  return dimensionOf(a) === dimensionOf(b);
}

/** Convertit ; `null` si les dimensions diffèrent (jamais de conversion volume/masse sans densité). */
export function convert(quantity: number, from: string, to: string): number | null {
  if (!compatible(from, to)) return null;
  return round((quantity * unitDef(from).factor) / unitDef(to).factor);
}

/** Quantité exprimée dans l'unité de base de sa dimension. */
export function toBase(quantity: number, unit: string): number {
  return round(quantity * unitDef(unit).factor);
}

/** Unité de base d'une dimension (g, ml, pièce, aucune). */
export function baseUnit(dimension: Dimension): string {
  switch (dimension) {
    case 'mass':
      return 'g';
    case 'volume':
      return 'ml';
    case 'count':
      return 'piece';
    default:
      return '';
  }
}

/** Somme de deux quantités, exprimée dans l'unité de la première ; `null` si incompatibles. */
export function addQuantities(a: number, unitA: string, b: number, unitB: string): number | null {
  const converted = convert(b, unitB, unitA);
  return converted === null ? null : round(a + converted);
}

/** Affichage lisible : « 1,25 kg », « 3 pièce(s) », « 250 g ». Une base g/ml est remontée en kg/L à partir de 1000. */
export function formatQuantity(quantity: number, unit: string): string {
  let q = round(quantity);
  let u = unitDef(unit);
  if ((unit === 'g' || unit === 'ml') && q >= 1000) {
    q = round(q / 1000);
    u = unitDef(unit === 'g' ? 'kg' : 'l');
  }
  const text = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 }).format(q);
  return u.label ? `${text} ${u.label}` : text;
}
