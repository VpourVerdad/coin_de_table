import type { Recipe } from '../../domain/schemas';

/** Recettes d'exemple : originales (écrites pour l'application), quantités indicatives, modifiables et supprimables. */
export const SEED_RECIPES_VERSION = 'recettes-1';
const SOURCE = 'Recette originale Coin de Table (exemple, quantités indicatives)';

type Seed = Omit<Recipe, 'id' | 'updatedAt' | 'ingredients' | 'favorite' | 'source'> & {
  ingredients: { foodId: string; quantity?: number; unit: string; optional?: boolean; note?: string }[];
};

const SEEDS: Seed[] = [
  {
    title: 'Velouté de potimarron',
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 25,
    difficulty: 'facile',
    tags: ['soupe', 'automne', 'hiver'],
    ingredients: [
      { foodId: 'potimarron', quantity: 800, unit: 'g', note: 'avec la peau, bien lavé' },
      { foodId: 'oignon', quantity: 1, unit: 'piece' },
      { foodId: 'ail', quantity: 1, unit: 'piece', note: 'une gousse' },
      { foodId: 'huile-d-olive', quantity: 15, unit: 'ml' },
      { foodId: 'lait-vegetal', quantity: 200, unit: 'ml' },
      { foodId: 'muscade', unit: '', optional: true, note: 'une pincée' },
    ],
    steps: [
      'Couper le potimarron en cubes et émincer l’oignon et l’ail.',
      'Faire revenir l’oignon et l’ail dans l’huile pendant 3 minutes.',
      'Ajouter le potimarron, couvrir d’eau à hauteur et cuire 20 minutes.',
      'Mixer avec le lait végétal, saler, poivrer et ajouter la muscade.',
    ],
  },
  {
    title: 'Curry de pois chiches',
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 25,
    difficulty: 'facile',
    tags: ['plat', 'épicé', 'riz'],
    ingredients: [
      { foodId: 'pois-chiche', quantity: 400, unit: 'g', note: 'cuits, égouttés' },
      { foodId: 'tomate', quantity: 400, unit: 'g' },
      { foodId: 'oignon', quantity: 1, unit: 'piece' },
      { foodId: 'ail', quantity: 2, unit: 'piece', note: 'gousses' },
      { foodId: 'curry', quantity: 5, unit: 'g' },
      { foodId: 'huile-d-olive', quantity: 15, unit: 'ml' },
      { foodId: 'lait-vegetal', quantity: 200, unit: 'ml' },
      { foodId: 'riz', quantity: 300, unit: 'g', note: 'pour l’accompagnement' },
      { foodId: 'coriandre', unit: '', optional: true, note: 'pour finir' },
    ],
    steps: [
      'Cuire le riz selon les indications du paquet.',
      'Faire revenir l’oignon et l’ail, puis ajouter le curry 1 minute.',
      'Ajouter les tomates en morceaux et les pois chiches, cuire 10 minutes.',
      'Verser le lait végétal, laisser mijoter 10 minutes et servir avec le riz.',
    ],
  },
  {
    title: 'Dahl de lentilles corail',
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 25,
    difficulty: 'facile',
    tags: ['plat', 'épicé', 'rapide'],
    ingredients: [
      { foodId: 'lentille-corail', quantity: 250, unit: 'g' },
      { foodId: 'oignon', quantity: 1, unit: 'piece' },
      { foodId: 'ail', quantity: 2, unit: 'piece', note: 'gousses' },
      { foodId: 'gingembre', quantity: 10, unit: 'g' },
      { foodId: 'curcuma', quantity: 3, unit: 'g' },
      { foodId: 'tomate', quantity: 200, unit: 'g' },
      { foodId: 'huile-d-olive', quantity: 15, unit: 'ml' },
    ],
    steps: [
      'Faire revenir l’oignon, l’ail et le gingembre hachés dans l’huile.',
      'Ajouter le curcuma et les tomates, cuire 5 minutes.',
      'Ajouter les lentilles rincées et 750 ml d’eau, cuire 20 minutes en remuant.',
      'Saler en fin de cuisson et servir bien chaud.',
    ],
  },
  {
    title: 'Salade de quinoa, carotte et graines',
    servings: 2,
    prepMinutes: 15,
    cookMinutes: 12,
    difficulty: 'facile',
    tags: ['salade', 'froid', 'rapide'],
    ingredients: [
      { foodId: 'quinoa', quantity: 150, unit: 'g' },
      { foodId: 'carotte', quantity: 300, unit: 'g' },
      { foodId: 'citron', quantity: 1, unit: 'piece' },
      { foodId: 'huile-d-olive', quantity: 30, unit: 'ml' },
      { foodId: 'graine-de-courge', quantity: 30, unit: 'g' },
      { foodId: 'persil', unit: '', optional: true },
    ],
    steps: [
      'Rincer le quinoa puis le cuire 12 minutes dans deux fois son volume d’eau.',
      'Râper les carottes et préparer la vinaigrette avec le jus de citron et l’huile.',
      'Mélanger le quinoa refroidi, les carottes et la vinaigrette.',
      'Parsemer de graines de courge et de persil.',
    ],
  },
  {
    title: 'Omelette aux champignons',
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 10,
    difficulty: 'facile',
    tags: ['plat', 'rapide', 'œufs'],
    ingredients: [
      { foodId: 'oeuf', quantity: 6, unit: 'piece' },
      { foodId: 'champignon-de-paris', quantity: 250, unit: 'g' },
      { foodId: 'huile-d-olive', quantity: 15, unit: 'ml' },
      { foodId: 'persil', unit: '', optional: true },
    ],
    steps: [
      'Émincer les champignons et les faire dorer 5 minutes dans l’huile.',
      'Battre les œufs avec une pincée de sel et de poivre.',
      'Verser sur les champignons et cuire à feu doux jusqu’à la prise souhaitée.',
      'Plier l’omelette et parsemer de persil.',
    ],
  },
  {
    title: 'Soupe poireaux et pommes de terre',
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 30,
    difficulty: 'facile',
    tags: ['soupe', 'hiver', 'anti-gaspi'],
    ingredients: [
      { foodId: 'poireau', quantity: 500, unit: 'g' },
      { foodId: 'pomme-de-terre', quantity: 400, unit: 'g' },
      { foodId: 'oignon', quantity: 1, unit: 'piece' },
      { foodId: 'huile-d-olive', quantity: 15, unit: 'ml' },
      { foodId: 'creme-vegetale', quantity: 100, unit: 'ml', optional: true },
    ],
    steps: [
      'Laver et émincer les poireaux, éplucher et couper les pommes de terre.',
      'Faire suer l’oignon et les poireaux dans l’huile 5 minutes.',
      'Ajouter les pommes de terre et 1 litre d’eau, cuire 25 minutes.',
      'Mixer, assaisonner et ajouter la crème végétale si souhaité.',
    ],
  },
  {
    title: 'Tofu sauté aux légumes',
    servings: 3,
    prepMinutes: 15,
    cookMinutes: 15,
    difficulty: 'moyen',
    tags: ['plat', 'poêlée', 'protéines'],
    ingredients: [
      { foodId: 'tofu', quantity: 300, unit: 'g' },
      { foodId: 'brocoli', quantity: 300, unit: 'g' },
      { foodId: 'carotte', quantity: 200, unit: 'g' },
      { foodId: 'sauce-soja', quantity: 30, unit: 'ml' },
      { foodId: 'huile-de-sesame', quantity: 15, unit: 'ml' },
    ],
    steps: [
      'Presser le tofu et le couper en dés.',
      'Le faire dorer à la poêle dans l’huile de sésame.',
      'Ajouter les carottes en bâtonnets et le brocoli en bouquets, cuire 8 minutes.',
      'Déglacer avec la sauce soja et servir.',
    ],
  },
  {
    title: 'Porridge pomme-cannelle',
    servings: 1,
    prepMinutes: 5,
    cookMinutes: 8,
    difficulty: 'facile',
    tags: ['petit-déjeuner', 'rapide'],
    ingredients: [
      { foodId: 'avoine', quantity: 80, unit: 'g' },
      { foodId: 'lait-vegetal', quantity: 300, unit: 'ml' },
      { foodId: 'pomme', quantity: 1, unit: 'piece' },
      { foodId: 'cannelle', quantity: 2, unit: 'g' },
      { foodId: 'noix', quantity: 20, unit: 'g', optional: true },
    ],
    steps: [
      'Chauffer l’avoine et le lait végétal à feu doux 5 minutes en remuant.',
      'Ajouter la pomme en petits dés et la cannelle, cuire 3 minutes.',
      'Servir avec les noix concassées.',
    ],
  },
];

export function buildSeedRecipes(now: Date): Recipe[] {
  return SEEDS.map((s) => ({
    ...s,
    id: crypto.randomUUID(),
    ingredients: s.ingredients.map(({ optional, note, ...i }) => ({
      ...i,
      id: crypto.randomUUID(),
      optional: optional ?? false,
      ...(note ? { note } : {}),
    })),
    favorite: false,
    source: SOURCE,
    updatedAt: now.toISOString(),
  }));
}
