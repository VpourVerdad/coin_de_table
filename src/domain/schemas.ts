import { z } from 'zod';

/**
 * Schémas du modèle de données (SPEC.md, « Modèle de données »).
 * Ils servent à la fois de types TypeScript et de validation à l'import d'une sauvegarde.
 * Domaine pur : aucune dépendance à Dexie ni à React.
 */

export const isoDateTime = z.iso.datetime();
/** Date locale Europe/Paris au format AAAA-MM-JJ. */
export const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ');
const nonNegative = z.number().finite().nonnegative();

export const ternary = z.enum(['YES', 'NO', 'UNKNOWN']);
export type Ternary = z.infer<typeof ternary>;

export const evidence = z.object({
  kind: z.string().min(1),
  text: z.string(),
  ingredient: z.string().optional(),
});

export const dietAssessment = z
  .object({
    vegetarian: ternary,
    vegan: ternary,
    evidence: z.array(evidence),
    source: z.string(),
    assessedAt: isoDateTime,
  })
  // Règles de cohérence de SPEC.md : vegan YES => végétarien YES ; végétarien NO => vegan NO.
  .refine((a) => !(a.vegan === 'YES' && a.vegetarian !== 'YES'), {
    message: 'Un produit vegan est forcément végétarien',
  })
  .refine((a) => !(a.vegetarian === 'NO' && a.vegan !== 'NO'), {
    message: 'Un produit non végétarien est forcément non vegan',
  });
export type DietAssessment = z.infer<typeof dietAssessment>;

/** Référence à un aliment du catalogue, à un produit (GTIN) ou à un nom libre : un seul des trois. */
export const itemRef = z
  .object({
    foodId: z.string().min(1).optional(),
    gtin: z.string().min(1).optional(),
    customName: z.string().min(1).optional(),
  })
  .refine((r) => [r.foodId, r.gtin, r.customName].filter((v) => v !== undefined).length === 1, {
    message: 'Une référence doit désigner exactement un aliment, un produit ou un nom libre',
  });
export type ItemRef = z.infer<typeof itemRef>;

export const nutrientValues = z.object({
  proteinG: nonNegative.nullable().optional(),
  ironMg: nonNegative.nullable().optional(),
  b12Ug: nonNegative.nullable().optional(),
});

export const nutrientsPer100 = z.object({
  per: z.enum(['100g', '100ml']),
  values: nutrientValues,
  source: z.string(),
  version: z.string().optional(),
});

/**
 * Statut d'un mois : « in_season » (de saison selon la source, sans distinction récolte / conservation),
 * « harvest » et « storage » quand une source les distingue, « all_year » (toute l'année), « out »
 * (hors saison selon la source) et « unknown » plutôt que d'inventer un mois.
 */
export const seasonStatus = z.enum(['in_season', 'harvest', 'storage', 'all_year', 'out', 'unknown']);

export const food = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  aliases: z.array(z.string()),
  category: z.string().min(1),
  aisleId: z.string().min(1),
  imageKey: z.string().optional(),
  seasonByMonth: z.array(seasonStatus).length(12),
  seasonSource: z.string().optional(),
  /** Phrase d'explication affichée avec le calendrier (provenance, limites). */
  seasonNote: z.string().optional(),
  nutrients: nutrientsPer100.optional(),
  diet: dietAssessment.optional(),
  source: z.string().optional(),
});
export type Food = z.infer<typeof food>;

export const product = z.object({
  gtin: z.string().min(1),
  name: z.string().min(1),
  brand: z.string().optional(),
  ingredientsText: z.string().optional(),
  analysis: dietAssessment,
  evidence: z.array(evidence),
  nutrients: nutrientsPer100.optional(),
  imageUrl: z.string().optional(),
  fetchedAt: isoDateTime.optional(),
  rulesVersion: z.string().min(1),
  source: z.string().min(1),
  /** Produit créé localement (inconnu d'Open Food Facts). */
  local: z.boolean().optional(),
  quantity: z.string().optional(),
  /** Traces et allergènes : distincts des ingrédients et du statut. */
  traces: z.array(z.string()).optional(),
  allergens: z.array(z.string()).optional(),
  labels: z.array(z.string()).optional(),
  /** Indices et ingrédients structurés d'Open Food Facts, gardés pour ré-analyser hors ligne. */
  offTags: z.array(z.string()).optional(),
  offIngredients: z.array(z.any()).optional(),
  unknownIngredientsCount: nonNegative.optional(),
  /** Horodatage de dernière modification côté Open Food Facts (secondes). */
  offLastModified: z.number().optional(),
  /** Photo locale (table media). */
  imageId: z.string().optional(),
});
export type Product = z.infer<typeof product>;

/** Correction locale de l'utilisateur, séparée de l'analyse automatique. */
export const dietOverride = z.object({
  gtin: z.string().min(1),
  assessment: dietAssessment,
  reason: z.string(),
  sourceKind: z.enum(['label', 'manufacturer', 'certification', 'personal']),
  note: z.string().optional(),
  updatedAt: isoDateTime,
});
export type DietOverride = z.infer<typeof dietOverride>;

export const stockLocation = z.enum(['placard', 'frigo', 'congelateur', 'autres']);

export const stockLot = z
  .object({
    id: z.uuid(),
    foodId: z.string().min(1).optional(),
    gtin: z.string().min(1).optional(),
    customName: z.string().min(1).optional(),
    location: stockLocation,
    /** null = quantité inconnue (mode « présent / absent »). Jamais négative. */
    quantity: nonNegative.nullable(),
    unit: z.string(),
    present: z.boolean(),
    threshold: nonNegative.optional(),
    expiryDate: localDate.optional(),
    /** DLC et DDM sont distinctes. */
    expiryType: z.enum(['DLC', 'DDM']).optional(),
    acquiredAt: localDate.optional(),
  })
  .refine((l) => [l.foodId, l.gtin, l.customName].filter((v) => v !== undefined).length === 1, {
    message: 'Un lot doit référencer exactement un aliment, un produit ou un nom libre',
  });
export type StockLot = z.infer<typeof stockLot>;

export const stockState = z.object({ quantity: nonNegative.nullable(), present: z.boolean() });

export const stockMovement = z.object({
  id: z.uuid(),
  lotId: z.uuid(),
  delta: z.number().finite().optional(),
  previousState: stockState,
  nextState: stockState,
  reason: z.string(),
  operationId: z.uuid(),
  createdAt: isoDateTime,
});
export type StockMovement = z.infer<typeof stockMovement>;

export const recipeIngredient = z
  .object({
    id: z.uuid(),
    foodId: z.string().min(1).optional(),
    gtin: z.string().min(1).optional(),
    customName: z.string().min(1).optional(),
    quantity: nonNegative.optional(),
    unit: z.string(),
    optional: z.boolean(),
    note: z.string().optional(),
  })
  .refine((i) => [i.foodId, i.gtin, i.customName].filter((v) => v !== undefined).length === 1, {
    message: 'Un ingrédient doit référencer exactement un aliment, un produit ou un nom libre',
  });

export const recipe = z.object({
  id: z.uuid(),
  title: z.string().min(1),
  imageId: z.string().optional(),
  servings: z.number().int().positive(),
  prepMinutes: nonNegative,
  cookMinutes: nonNegative,
  ingredients: z.array(recipeIngredient),
  steps: z.array(z.string()),
  tags: z.array(z.string()),
  notes: z.string().optional(),
  difficulty: z.enum(['facile', 'moyen', 'difficile']).optional(),
  /** Déclaration de l'utilisateur, distincte du statut calculé à partir des ingrédients. */
  declaredDiet: z.object({ vegetarian: ternary, vegan: ternary }).optional(),
  favorite: z.boolean(),
  source: z.string(),
  updatedAt: isoDateTime,
});
export type Recipe = z.infer<typeof recipe>;

export const shoppingList = z.object({
  id: z.uuid(),
  status: z.enum(['active', 'completed', 'archived']),
  createdAt: isoDateTime,
  completedAt: isoDateTime.optional(),
});
export type ShoppingList = z.infer<typeof shoppingList>;

export const shoppingItem = z
  .object({
    id: z.uuid(),
    listId: z.uuid(),
    foodId: z.string().min(1).optional(),
    gtin: z.string().min(1).optional(),
    customName: z.string().min(1).optional(),
    quantity: nonNegative.optional(),
    unit: z.string(),
    aisleId: z.string().min(1),
    checked: z.boolean(),
    /** Ordre d'affichage dans le rayon (réordonnement manuel). */
    position: z.number().int().nonnegative().optional(),
    origins: z.array(z.string()),
    note: z.string().optional(),
  })
  .refine((i) => [i.foodId, i.gtin, i.customName].filter((v) => v !== undefined).length === 1, {
    message: 'Un article doit référencer exactement un aliment, un produit ou un nom libre',
  });
export type ShoppingItem = z.infer<typeof shoppingItem>;

export const mealSlot = z.enum(['petit-dejeuner', 'dejeuner', 'diner', 'collation']);

export const mealPlan = z.object({
  id: z.uuid(),
  localDate,
  slot: mealSlot,
  recipeId: z.uuid().optional(),
  title: z.string().optional(),
  servings: z.number().positive(),
  /** Repas marqué comme mangé (séparément de la planification). */
  eatenAt: isoDateTime.optional(),
  /** Opération du journal de nutrition créée en marquant le repas mangé (pour l'annuler). */
  logOperationId: z.uuid().optional(),
});
export type MealPlan = z.infer<typeof mealPlan>;

export const foodLog = z.object({
  id: z.uuid(),
  localDate,
  ref: itemRef,
  amount: nonNegative,
  unit: z.string(),
  /** Une valeur absente est « inconnue » (null), jamais zéro. */
  nutrientSnapshot: nutrientValues,
  operationId: z.uuid().optional(),
});
export type FoodLog = z.infer<typeof foodLog>;

export const scanHistory = z.object({
  id: z.uuid(),
  gtin: z.string().min(1),
  scannedAt: isoDateTime,
});

export const dietPreference = z.enum(['vegetarian', 'vegan']);
export const motionPreference = z.enum(['system', 'reduce', 'full']);

export const settings = z.object({
  id: z.literal('app'),
  dietPreference,
  targets: nutrientValues.optional(),
  motion: motionPreference,
  locale: z.literal('fr'),
  /** Aliments favoris du catalogue de saison. */
  favoriteFoodIds: z.array(z.string()).optional(),
  /** Produits (GTIN) favoris. */
  favoriteGtins: z.array(z.string()).optional(),
  /** Version du catalogue d'aliments déjà chargée en base. */
  catalogueVersion: z.string().optional(),
  /** Version des recettes d'exemple déjà chargées (une recette supprimée ne revient pas). */
  seedRecipesVersion: z.string().optional(),
  /** Valeurs nutritionnelles saisies ou importées par l'utilisateur, par aliment du catalogue. */
  foodNutrients: z.record(z.string(), nutrientsPer100).optional(),
});
export type Settings = z.infer<typeof settings>;

export const DEFAULT_SETTINGS: Settings = {
  id: 'app',
  dietPreference: 'vegetarian',
  motion: 'system',
  locale: 'fr',
};

export const aisle = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  order: z.number().int().nonnegative(),
});
export type Aisle = z.infer<typeof aisle>;

export const operation = z.object({
  id: z.uuid(),
  type: z.string().min(1),
  createdAt: isoDateTime,
});
export type Operation = z.infer<typeof operation>;

/** Média : le Blob n'est pas validé par Zod (il est encodé en base64 dans les sauvegardes). */
export interface Media {
  id: string;
  blob: Blob;
  mime: string;
  attribution?: string;
}
