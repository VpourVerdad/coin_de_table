import type { Food } from './schemas';

export const MONTH_NAMES = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
] as const;

export type SeasonStatus = Food['seasonByMonth'][number];

/** Filtres de catégorie de l'écran Saison (SPEC.md, « Saisonnalité »). */
export const SEASON_FILTERS = [
  { id: 'fruits', label: 'Fruits' },
  { id: 'legumes', label: 'Légumes' },
  { id: 'graines', label: 'Graines' },
  { id: 'legumineuses', label: 'Légumineuses' },
  { id: 'aromates', label: 'Aromates' },
  { id: 'champignons', label: 'Champignons' },
] as const;

export function monthName(month: number): string {
  const name = MONTH_NAMES[month - 1];
  if (!name) throw new RangeError(`Mois invalide : ${month}`);
  return name;
}

/** Statut d'un aliment pour un mois (1 à 12). */
export function statusIn(food: Pick<Food, 'seasonByMonth'>, month: number): SeasonStatus {
  const status = food.seasonByMonth[month - 1];
  if (!status) throw new RangeError(`Mois invalide : ${month}`);
  return status;
}

export function isInSeason(status: SeasonStatus): boolean {
  return status === 'in_season' || status === 'harvest' || status === 'storage';
}

export const STATUS_LABELS: Record<SeasonStatus, string> = {
  in_season: 'De saison',
  harvest: 'Récolte',
  storage: 'Conservation',
  all_year: 'Toute l’année',
  out: 'Hors saison',
  unknown: 'Saison non renseignée',
};

/** Minuscules, sans accents ni ligatures, espaces normalisés : recherche insensible aux accents. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface SeasonQuery {
  month: number;
  text?: string;
  categories?: readonly string[];
  favoritesOnly?: boolean;
  favoriteIds?: ReadonlySet<string>;
  /** Par défaut, seuls les aliments de saison sont gardés. */
  statuses?: readonly SeasonStatus[];
}

const DEFAULT_STATUSES: readonly SeasonStatus[] = ['in_season', 'harvest', 'storage'];

/** Aliments correspondant à la requête, triés par nom (ordre français). */
export function queryFoods(foods: readonly Food[], q: SeasonQuery): Food[] {
  const needle = q.text ? normalizeText(q.text) : '';
  const statuses = q.statuses ?? DEFAULT_STATUSES;
  return foods
    .filter((f) => {
      if (q.categories && q.categories.length > 0 && !q.categories.includes(f.category)) return false;
      if (q.favoritesOnly && !q.favoriteIds?.has(f.id)) return false;
      if (needle) {
        const hay = [f.name, ...f.aliases].map(normalizeText);
        if (!hay.some((h) => h.includes(needle))) return false;
      } else if (!statuses.includes(statusIn(f, q.month))) return false;
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** Suggestions pour le panier de l'accueil : vrais aliments de saison (pas « toute l'année »), avec image d'abord. */
export function seasonalBasket(foods: readonly Food[], month: number, limit: number): Food[] {
  return foods
    .filter((f) => isInSeason(statusIn(f, month)) && (f.category === 'fruits' || f.category === 'legumes'))
    .sort((a, b) => Number(Boolean(b.imageKey)) - Number(Boolean(a.imageKey)) || a.name.localeCompare(b.name, 'fr'))
    .slice(0, limit);
}
