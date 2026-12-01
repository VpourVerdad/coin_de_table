import type { DietAssessment, Ternary } from '../schemas';
import { RULES, RULES_VERSION, UNCERTAINTY_PATTERNS, type Rule } from './rules';

export { RULES_VERSION };

/** Ingrédient structuré d'Open Food Facts (champ `ingredients`), réduit à ce qui sert à l'analyse. */
export interface OffIngredient {
  id?: string;
  text?: string;
  vegan?: string;
  vegetarian?: string;
  isInTaxonomy?: boolean;
  /** Sous-ingrédients d'un ingrédient composé. */
  ingredients?: OffIngredient[];
}

export interface AnalysisInput {
  ingredientsText?: string | undefined;
  /** `ingredients_analysis_tags` d'OFF : indices sourcés, jamais une certification. */
  offTags?: readonly string[] | undefined;
  labels?: readonly string[] | undefined;
  structured?: readonly OffIngredient[] | undefined;
  unknownIngredientsCount?: number | undefined;
  traces?: readonly string[] | undefined;
  now?: Date;
}

export interface AnalysisResult extends DietAssessment {
  /** Traces éventuelles : distinctes des ingrédients, sans effet sur le statut. */
  traces: string[];
}

/** Minuscules, sans accents ni ligatures, apostrophes en espaces ; la ponctuation de phrase est conservée. */
export function prepare(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .toLowerCase()
    .replace(/[’'`´]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TRACES_RE = /(?:peut|peuvent|pourrait|pourraient) contenir[^.;]*|traces? (?:eventuelles? )?(?:de |d )[^.;]*|susceptible[s]? de contenir[^.;]*|fabrique (?:dans|sur)[^.;]*|produit (?:dans|sur) un[^.;]*/g;
const NEGATION_RE = /(?:^|[ ,;(])(?:sans|ne contient (?:pas|aucun)(?: de| d)?|exempt(?:e)?s? de|0 ?% de)\s[^,;.()]*/g;
/** « saucisse végétale », « fromage vegan » : le mot qui suit retire l'incompatibilité. */
const PLANT_SUFFIX = /^ (?:de |d )?(?:vegetale?s?|vegetaux|vegetarienne?s?|vegane?s?|vegan|sans viande|a base de plantes?)(?![a-z0-9])/;

function strip(text: string): { body: string; tracesText: string } {
  const prepared = prepare(text);
  const traces = [...prepared.matchAll(TRACES_RE)].map((m) => m[0]);
  const body = prepared.replace(TRACES_RE, ' ').replace(NEGATION_RE, ' ');
  return { body: body.replace(/[^a-z0-9]+/g, ' ').trim(), tracesText: traces.join(' ; ') };
}

interface Finding {
  rule: Rule;
  matched: string;
}

function matchRules(body: string): Finding[] {
  const findings: Finding[] = [];
  for (const rule of RULES) {
    const excluded: [number, number][] = [];
    for (const ex of rule.except ?? []) {
      for (const m of body.matchAll(new RegExp(ex.source, ex.flags.includes('g') ? ex.flags : `${ex.flags}g`))) {
        excluded.push([m.index, m.index + m[0].length]);
      }
    }
    for (const pattern of rule.patterns) {
      for (const m of body.matchAll(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`))) {
        const start = m.index;
        const end = start + m[0].length;
        if (excluded.some(([a, b]) => start >= a && start < b)) continue;
        if (rule.id !== 'gelatine-vegetale' && PLANT_SUFFIX.test(body.slice(end))) continue;
        findings.push({ rule, matched: m[0] });
      }
    }
  }
  return findings;
}

function leaves(list: readonly OffIngredient[]): OffIngredient[] {
  return list.flatMap((i) => (i.ingredients && i.ingredients.length > 0 ? leaves(i.ingredients) : [i]));
}

const tagAxis = (tags: readonly string[], base: 'vegan' | 'vegetarian') => ({
  yes: tags.includes(`en:${base}`),
  no: tags.includes(`en:non-${base}`),
  maybe: tags.includes(`en:maybe-${base}`),
  unknown: tags.includes(`en:${base}-status-unknown`),
});

/**
 * Statut végétarien et vegan à partir des ingrédients (SPEC.md) :
 * - une incompatibilité certaine l'emporte (règles locales ou ingrédient connu d'OFF) ;
 * - « oui » exige une liste structurée complète où chaque ingrédient est reconnu comme compatible ;
 * - l'absence de mot interdit, une donnée manquante ou un conflit donnent « inconnu » ;
 * - les tags d'OFF sont des indices affichés, jamais une certification.
 */
export function analyzeDiet(input: AnalysisInput): AnalysisResult {
  const now = input.now ?? new Date();
  const evidence: DietAssessment['evidence'] = [];
  const text = input.ingredientsText?.trim() ?? '';
  const { body, tracesText } = strip(text);
  const findings = text ? matchRules(body) : [];

  let vegNo = false;
  let veganNo = false;
  let vegUnknown = false;
  let veganUnknown = false;

  const seen = new Set<string>();
  for (const f of findings) {
    const key = `${f.rule.id}:${f.matched}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (f.rule.vegetarian === 'NO') vegNo = true;
    if (f.rule.vegan === 'NO') veganNo = true;
    if (f.rule.vegetarian === 'UNKNOWN') vegUnknown = true;
    if (f.rule.vegan === 'UNKNOWN') veganUnknown = true;
    const effect = f.rule.vegetarian === 'NO' ? 'incompatible avec le végétarisme et le véganisme' : f.rule.vegan === 'NO' ? 'incompatible avec le véganisme' : 'origine à vérifier';
    evidence.push({ kind: 'rule', ingredient: f.matched, text: `« ${f.matched} » : ${f.rule.label} (${effect}).${f.rule.note ? ` ${f.rule.note}` : ''}` });
  }

  // Ingrédients structurés d'Open Food Facts.
  const flat = input.structured ? leaves(input.structured) : [];
  let completeVeg = flat.length > 0 && (input.unknownIngredientsCount ?? 0) === 0;
  let completeVegan = completeVeg;
  for (const l of flat) {
    const name = l.text ?? l.id ?? 'ingrédient';
    if (l.isInTaxonomy === false) {
      completeVeg = false;
      completeVegan = false;
    }
    if (l.vegetarian === 'no') {
      vegNo = true;
      veganNo = true;
      evidence.push({ kind: 'off-ingredient', ingredient: name, text: `« ${name} » : Open Food Facts le classe non végétarien.` });
    } else if (l.vegetarian !== 'yes') {
      completeVeg = false;
    }
    if (l.vegan === 'no') {
      veganNo = true;
      evidence.push({ kind: 'off-ingredient', ingredient: name, text: `« ${name} » : Open Food Facts le classe non vegan.` });
    } else if (l.vegan !== 'yes') {
      completeVegan = false;
      if (l.vegan === 'maybe') evidence.push({ kind: 'uncertainty', ingredient: name, text: `« ${name} » : Open Food Facts indique « peut-être vegan » (origine ou procédé à vérifier).` });
    }
  }

  // Indices (tags / labels) d'Open Food Facts.
  const tags = input.offTags ?? [];
  const veganTag = tagAxis(tags, 'vegan');
  const vegTag = tagAxis(tags, 'vegetarian');
  const labelVegan = (input.labels ?? []).some((l) => /^en:vegan(?:-|$)/.test(l) && !l.includes('non'));
  const labelVeg = (input.labels ?? []).some((l) => /^en:vegetarian(?:-|$)/.test(l));
  // Un conflit rend l'axe concerné « inconnu » (sauf incompatibilité certaine).
  const conflicts = { vegetarian: false, vegan: false };
  const addConflict = (axis: 'vegetarian' | 'vegan', message: string) => {
    conflicts[axis] = true;
    evidence.push({ kind: 'conflict', text: message });
  };
  if ((veganTag.yes || labelVegan) && veganNo) addConflict('vegan', 'Open Food Facts ou l’étiquette indique « vegan », mais la liste d’ingrédients contient un ingrédient non vegan : le statut le plus prudent est retenu.');
  if ((vegTag.yes || labelVeg) && vegNo) addConflict('vegetarian', 'Open Food Facts ou l’étiquette indique « végétarien », mais la liste d’ingrédients contient un ingrédient non végétarien : le statut le plus prudent est retenu.');
  if (veganTag.no && !veganNo) addConflict('vegan', 'Open Food Facts indique « non vegan » sans que l’analyse locale le confirme : statut à vérifier.');
  if (vegTag.no && !vegNo) addConflict('vegetarian', 'Open Food Facts indique « non végétarien » sans que l’analyse locale le confirme : statut à vérifier.');
  if (tags.length > 0) {
    const shown = tags.filter((t) => /vegan|vegetarian/.test(t)).map((t) => t.replace('en:', ''));
    if (shown.length > 0) evidence.push({ kind: 'off-tag', text: `Indices d’Open Food Facts : ${shown.join(', ')} (indicatifs, pas une certification).` });
  }
  if (labelVegan || labelVeg) evidence.push({ kind: 'label', text: 'Mention « vegan » ou « végétarien » déclarée sur l’emballage (non vérifiée).' });

  // Incertitudes sans effet sur le statut.
  for (const u of UNCERTAINTY_PATTERNS) {
    const m = body.match(new RegExp(u.pattern.source));
    if (m) evidence.push({ kind: 'uncertainty', ingredient: m[0], text: `Mention d’${u.label} : non pris en compte dans le statut.` });
  }
  if (!text && flat.length === 0) evidence.push({ kind: 'missing', text: 'Aucune liste d’ingrédients disponible : impossible de conclure.' });

  const decide = (no: boolean, unknown: boolean, complete: boolean, conflicted: boolean): Ternary => {
    if (no) return 'NO';
    if (unknown || !complete || conflicted) return 'UNKNOWN';
    return 'YES';
  };
  const vegetarian = decide(vegNo, vegUnknown, completeVeg, conflicts.vegetarian);
  let vegan = decide(veganNo || vegNo, veganUnknown || vegUnknown, completeVegan, conflicts.vegan);
  // Cohérence : vegan « oui » suppose végétarien « oui ».
  if (vegan === 'YES' && vegetarian !== 'YES') vegan = 'UNKNOWN';

  const tracesList = [
    ...new Set([
      ...(input.traces ?? []).map((t) => t.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ')),
      ...(tracesText ? [tracesText.replace(/^.*?(?:contenir|traces?(?: eventuelles?)?(?: de| d)?)\s*/, '')] : []),
    ]),
  ].filter(Boolean);

  return {
    vegetarian,
    vegan,
    evidence,
    source: `Analyse locale des ingrédients (${RULES_VERSION}) et indices Open Food Facts`,
    assessedAt: now.toISOString(),
    traces: tracesList,
  };
}

export type DietLabelId = 'vegan' | 'vegetarian' | 'non-vegetarian' | 'vegetarian-check-vegan' | 'non-vegan-check-vegetarian' | 'check';

/** Présentation en six états (SPEC.md) à partir des deux axes indépendants. */
export function presentDiet(a: Pick<DietAssessment, 'vegetarian' | 'vegan'>): { id: DietLabelId; label: string } {
  if (a.vegan === 'YES') return { id: 'vegan', label: 'Vegan' };
  if (a.vegetarian === 'NO') return { id: 'non-vegetarian', label: 'Non végétarien' };
  if (a.vegetarian === 'YES' && a.vegan === 'NO') return { id: 'vegetarian', label: 'Végétarien non vegan' };
  if (a.vegetarian === 'YES') return { id: 'vegetarian-check-vegan', label: 'Végétarien — vegan à vérifier' };
  if (a.vegan === 'NO') return { id: 'non-vegan-check-vegetarian', label: 'Non vegan — végétarien à vérifier' };
  return { id: 'check', label: 'À vérifier' };
}

export type Compatibility = 'yes' | 'no' | 'check';

/** Compatibilité avec la préférence de l'utilisateur : un filtre, jamais une modification des faits. */
export function compatibilityWith(a: Pick<DietAssessment, 'vegetarian' | 'vegan'>, preference: 'vegetarian' | 'vegan'): Compatibility {
  const axis = preference === 'vegan' ? a.vegan : a.vegetarian;
  return axis === 'YES' ? 'yes' : axis === 'NO' ? 'no' : 'check';
}

/** Classification de l'utilisateur prioritaire à l'affichage, avec avertissement si elle contredit une certitude de l'analyse. */
export function effectiveAssessment(
  auto: DietAssessment,
  override?: { assessment: DietAssessment } | undefined,
): { assessment: DietAssessment; usesOverride: boolean; warning?: string } {
  if (!override) return { assessment: auto, usesOverride: false };
  const o = override.assessment;
  const contradicts = (a: Ternary, b: Ternary) => a !== 'UNKNOWN' && b !== 'UNKNOWN' && a !== b;
  const warning =
    contradicts(auto.vegetarian, o.vegetarian) || contradicts(auto.vegan, o.vegan)
      ? 'Ta classification diffère de l’analyse automatique : vérifie l’étiquette.'
      : undefined;
  return { assessment: o, usesOverride: true, ...(warning ? { warning } : {}) };
}
