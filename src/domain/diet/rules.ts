/**
 * Règles déterministes versionnées du statut végétarien / vegan (SPEC.md, « Scanner et produits »).
 * Les motifs s'appliquent à un texte normalisé (minuscules, sans accents, ponctuation en espaces).
 * Règles non exhaustives : une liste d'ingrédients sans mot connu ne prouve rien.
 */
export const RULES_VERSION = 'diet-rules-1';

export type Effect = 'NO' | 'UNKNOWN';

export interface Rule {
  id: string;
  label: string;
  /** Motifs sur texte normalisé. */
  patterns: RegExp[];
  /** Motifs qui annulent la règle (ex. « lait de coco »). */
  except?: RegExp[];
  vegetarian?: Effect;
  vegan?: Effect;
  note?: string;
}

/** Mot(s) entier(s) sans consommer les espaces voisins (flag g : on énumère toutes les occurrences). */
const w = (s: string) => new RegExp(`(?<![a-z0-9])(?:${s})(?![a-z0-9])`, 'g');

const PLANT_MILK = 'coco|amande|soja|avoine|riz|noisette|cajou|epeautre|chanvre|noix|pois|sarrasin|quinoa|lupin';

export const RULES: readonly Rule[] = [
  // --- Incompatibles avec les deux régimes (NO / NO) ---
  {
    id: 'viande',
    label: 'viande',
    patterns: [w('viandes?|boeuf|veau|porc|jambon|lardons?|lard|bacon|saucisses?|saucisson|poulet|dinde|canard|agneau|mouton|volaille|foie gras|pate de foie|charcuterie|chorizo|salami|gibier|lapin|cheval')],
    vegetarian: 'NO',
    vegan: 'NO',
  },
  {
    id: 'poisson',
    label: 'poisson ou fruits de mer',
    patterns: [w('poissons?|thon|saumon|cabillaud|anchois|sardines?|maquereau|hareng|truite|colin|merlu|surimi|crevettes?|crabe|homard|langoustines?|moules?|huitres?|calamars?|poulpe|seiche|crustaces?|mollusques?|coquillages?|fruits de mer|huile de poisson|huile de foie de morue|sauce de poisson|nuoc mam')],
    vegetarian: 'NO',
    vegan: 'NO',
  },
  {
    id: 'gelatine',
    label: 'gélatine',
    patterns: [w('gelatines?|gelatine animale|e ?441')],
    except: [w('gelatine vegetale')],
    vegetarian: 'NO',
    vegan: 'NO',
  },
  {
    id: 'gelatine-vegetale',
    label: 'gélatine « végétale » (appellation ambiguë)',
    patterns: [w('gelatine vegetale')],
    vegetarian: 'UNKNOWN',
    vegan: 'UNKNOWN',
    note: 'Appellation ambiguë : vérifier l’étiquette (agar-agar, pectine…).',
  },
  {
    id: 'carmin',
    label: 'carmin (colorant d’origine animale)',
    patterns: [w('carmin|acide carminique|cochenille|e ?120')],
    vegetarian: 'NO',
    vegan: 'NO',
  },
  {
    id: 'graisse-animale',
    label: 'graisse animale',
    patterns: [w('saindoux|suif|graisse animale|graisses animales|graisse de porc|graisse de boeuf|graisse de canard|graisse d oie|graisse de poulet|collagene|e ?542|bouillon de viande|bouillon de boeuf|bouillon de poulet|bouillon de volaille|extrait de viande')],
    vegetarian: 'NO',
    vegan: 'NO',
  },
  {
    id: 'presure-animale',
    label: 'présure animale',
    patterns: [w('presure animale|presure de veau|caillette')],
    vegetarian: 'NO',
    vegan: 'NO',
  },
  // --- Non vegan, compatible végétarien tant que le reste est vérifié ---
  {
    id: 'lait',
    label: 'lait ou dérivé laitier',
    patterns: [w('laits?|lait entier|lait demi ecreme|lait ecreme|lait en poudre|lactoserum|petit lait|serum de lait|caseines?|caseinates?|lactose|proteines? de lait|proteines? laitieres?|proteines? lactoseriques?|matieres? grasses? laitieres?|poudre de lait|babeurre|ghee|lactoglobuline|lactalbumine')],
    except: [new RegExp(`(?<![a-z0-9])laits? (?:de |d )?(?:${PLANT_MILK})(?![a-z0-9])`, 'g')],
    vegan: 'NO',
  },
  {
    id: 'produit-laitier',
    label: 'produit laitier (crème, beurre, fromage, yaourt)',
    patterns: [
      new RegExp(`(?<![a-z0-9])(?:cremes?|beurres?|fromages?|yaourts?|yogourts?|yoghourts?|kefir)(?![a-z0-9])(?! (?:de |d )?(?:${PLANT_MILK}|cacao|karite|cacahuetes?|marrons?|tartre|vegetale?s?|vegan|vegetal)(?![a-z0-9]))`, 'g'),
      w('mozzarella|emmental|parmesan|gruyere|comte|cheddar|ricotta|mascarpone|camembert|brie|chevre|feta|lait de vache|lait de chevre|lait de brebis'),
    ],
    vegan: 'NO',
  },
  {
    id: 'oeuf',
    label: 'œuf',
    patterns: [w('oeufs?|jaune d oeuf|blanc d oeuf|oeuf entier|poudre d oeuf|albumine|ovalbumine|lysozyme|e ?1105|oeufs? de poule|oeufs? frais|ovomucoide|lecithine d oeuf')],
    vegan: 'NO',
  },
  {
    id: 'miel',
    label: 'miel ou produit de la ruche',
    patterns: [w('miel|gelee royale|propolis|pollen|cire d abeilles?|e ?901')],
    vegan: 'NO',
  },
  // --- Origine incertaine (UNKNOWN) ---
  {
    id: 'presure-inconnue',
    label: 'présure d’origine non précisée',
    patterns: [w('presure|enzymes? coagulantes?|coagulant')],
    except: [w('presure (?:microbienne|vegetale|d origine microbienne|d origine vegetale)|coagulant microbien|enzymes? coagulantes? microbiennes?')],
    vegetarian: 'UNKNOWN',
    note: 'La présure peut être animale, microbienne ou végétale.',
  },
  {
    id: 'e-incertains',
    label: 'additif d’origine animale ou végétale non précisée',
    patterns: [w('e ?47[1-5]|e ?472 ?[a-f]|e ?477|e ?481|e ?570|e ?572|e ?631|e ?627|e ?920|e ?422|mono et diglycerides|mono et diglycerides d acides gras|mono diglycerides|esters? d acides gras|acide stearique|l cysteine|cysteine')],
    vegetarian: 'UNKNOWN',
    vegan: 'UNKNOWN',
    note: 'Ces additifs peuvent être d’origine animale ou végétale ; l’étiquette ne le précise pas toujours.',
  },
  {
    id: 'gomme-laque',
    label: 'gomme laque (sécrétion d’insecte)',
    patterns: [w('gomme laque|shellac|e ?904')],
    vegetarian: 'UNKNOWN',
    vegan: 'NO',
  },
  {
    id: 'lanoline',
    label: 'lanoline (suint de mouton)',
    patterns: [w('lanoline|e ?913')],
    vegetarian: 'UNKNOWN',
    vegan: 'NO',
  },
  {
    id: 'arome-animal',
    label: 'arôme d’origine animale',
    patterns: [w('aromes? (?:de )?(?:viande|boeuf|poulet|porc|jambon|poisson|crevette|fumee de viande|canard|volaille)')],
    vegetarian: 'NO',
    vegan: 'NO',
  },
];

/** Termes qui ne changent pas le statut mais méritent d'être signalés comme incertitude. */
export const UNCERTAINTY_PATTERNS: readonly { id: string; label: string; pattern: RegExp }[] = [
  {
    id: 'aromes',
    label: 'arômes sans précision d’origine',
    pattern: w('aromes?|aromes? naturels?|aromatisants?|flavou?rings?'),
  },
];

/** Termes qui indiquent une qualité « verifiée » sans effet sur les règles. */
export const MICROBIAL_RENNET = /presure (?:microbienne|d origine microbienne)|coagulant microbien|enzymes? coagulantes? microbiennes?/;
