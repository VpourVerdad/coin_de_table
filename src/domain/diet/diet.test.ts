import { describe, expect, it } from 'vitest';
import { cleanGtin, gtinCheckDigit, validateGtin } from '../gtin';
import { analyzeDiet, compatibilityWith, effectiveAssessment, presentDiet, type OffIngredient } from './analyze';

const ok = (id: string, vegan = 'yes', vegetarian = 'yes'): OffIngredient => ({ id, text: id, vegan, vegetarian, isInTaxonomy: true });
const axes = (r: { vegetarian: string; vegan: string }) => `${r.vegetarian}/${r.vegan}`;

describe('GTIN', () => {
  it('valide GTIN-8, 12, 13 et 14 avec clé de contrôle', () => {
    expect(validateGtin('96385074')).toEqual({ ok: true, gtin: '96385074' });
    expect(validateGtin('036000291452')).toMatchObject({ ok: true });
    expect(validateGtin('3017620422003')).toMatchObject({ ok: true });
    expect(validateGtin('10012345678902')).toMatchObject({ ok: true });
  });
  it('conserve les zéros de tête et nettoie espaces et tirets', () => {
    expect(validateGtin(' 0 36000 29145-2 ')).toEqual({ ok: true, gtin: '036000291452' });
    expect(cleanGtin('30 17-62')).toBe('301762');
  });
  it('refuse longueur, caractères et clé invalides avec un message', () => {
    expect(validateGtin('')).toMatchObject({ ok: false });
    expect(validateGtin('12345')).toMatchObject({ ok: false, reason: expect.stringContaining('8, 12, 13 ou 14') });
    expect(validateGtin('30176204220AB')).toMatchObject({ ok: false, reason: expect.stringContaining('chiffres') });
    expect(validateGtin('3017620422004')).toMatchObject({ ok: false, reason: expect.stringContaining('clé de contrôle') });
    expect(gtinCheckDigit('301762042200')).toBe(3);
  });
});

describe('moteur végétarien / vegan', () => {
  it('gélatine animale => NO/NO', () => {
    const r = analyzeDiet({ ingredientsText: 'Sucre, sirop de glucose, gélatine, arômes.' });
    expect(axes(r)).toBe('NO/NO');
    expect(r.evidence.some((e) => e.ingredient === 'gelatine')).toBe(true);
  });
  it('carmin / E120 => NO/NO', () => {
    expect(axes(analyzeDiet({ ingredientsText: 'Sucre, colorant : carmin' }))).toBe('NO/NO');
    expect(axes(analyzeDiet({ ingredientsText: 'Sucre, colorant : E120' }))).toBe('NO/NO');
    expect(axes(analyzeDiet({ ingredientsText: 'Sucre, colorant : E 120' }))).toBe('NO/NO');
  });
  it('viande et poisson => NO/NO', () => {
    expect(axes(analyzeDiet({ ingredientsText: 'Pâtes, jambon, sel' }))).toBe('NO/NO');
    expect(axes(analyzeDiet({ ingredientsText: 'Riz, thon, huile' }))).toBe('NO/NO');
  });
  it('lait + liste complète vérifiée => YES/NO', () => {
    const r = analyzeDiet({
      ingredientsText: 'Farine de blé, lait écrémé, sucre, sel',
      structured: [ok('farine'), ok('lait', 'no', 'yes'), ok('sucre'), ok('sel')],
    });
    expect(axes(r)).toBe('YES/NO');
    expect(presentDiet(r).label).toBe('Végétarien non vegan');
  });
  it('lait sans liste vérifiable => UNKNOWN/NO (vegan NO certain, végétarien non démontré)', () => {
    expect(axes(analyzeDiet({ ingredientsText: 'Lait entier, sucre' }))).toBe('UNKNOWN/NO');
  });
  it('présure d’origine inconnue + fromage laitier => UNKNOWN/NO', () => {
    expect(axes(analyzeDiet({ ingredientsText: 'Lait pasteurisé, sel, présure, ferments lactiques' }))).toBe('UNKNOWN/NO');
  });
  it('présure microbienne explicite n’est pas un doute en soi', () => {
    const r = analyzeDiet({
      ingredientsText: 'Lait, sel, présure microbienne',
      structured: [ok('lait', 'no', 'yes'), ok('sel'), ok('presure')],
    });
    expect(axes(r)).toBe('YES/NO');
  });
  it('présure animale => NO/NO', () => {
    expect(axes(analyzeDiet({ ingredientsText: 'Lait, présure animale' }))).toBe('NO/NO');
  });
  it('produit sans données => UNKNOWN/UNKNOWN avec explication', () => {
    const r = analyzeDiet({});
    expect(axes(r)).toBe('UNKNOWN/UNKNOWN');
    expect(r.evidence.map((e) => e.kind)).toContain('missing');
    expect(presentDiet(r).label).toBe('À vérifier');
  });
  it('l’absence de mot interdit ne prouve rien sans liste vérifiée', () => {
    expect(axes(analyzeDiet({ ingredientsText: 'Eau, sucre, citron' }))).toBe('UNKNOWN/UNKNOWN');
  });
  it('liste complète sans ingrédient animal => YES/YES (vegan)', () => {
    const r = analyzeDiet({ ingredientsText: 'Eau, citron', structured: [ok('eau'), ok('citron')] });
    expect(axes(r)).toBe('YES/YES');
    expect(presentDiet(r).label).toBe('Vegan');
  });
  it('« peut-être vegan » (sucre) ou ingrédient non reconnu => vegan à vérifier', () => {
    const maybe = analyzeDiet({ ingredientsText: 'Sucre, eau', structured: [ok('sucre', 'maybe'), ok('eau')] });
    expect(axes(maybe)).toBe('YES/UNKNOWN');
    expect(presentDiet(maybe).label).toBe('Végétarien — vegan à vérifier');
    expect(maybe.evidence.some((e) => e.kind === 'uncertainty')).toBe(true);
    const unknownIng = analyzeDiet({ ingredientsText: 'Eau, xyz', structured: [ok('eau'), { id: 'xyz', isInTaxonomy: false }], unknownIngredientsCount: 1 });
    expect(axes(unknownIng)).toBe('UNKNOWN/UNKNOWN');
  });
  it('traces de lait seules ne changent pas le statut vegan, et sont listées à part', () => {
    const r = analyzeDiet({
      ingredientsText: 'Eau, citron. Peut contenir des traces de lait et d’œufs.',
      structured: [ok('eau'), ok('citron')],
    });
    expect(axes(r)).toBe('YES/YES');
    expect(r.traces.join(' ')).toContain('lait');
    const withTags = analyzeDiet({ ingredientsText: 'Eau', structured: [ok('eau')], traces: ['en:milk'] });
    expect(withTags.traces).toEqual(['milk']);
    expect(axes(withTags)).toBe('YES/YES');
  });
  it('ne confond pas acide lactique, lait végétal, beurre de cacao, crème de tartre, saucisse végétale', () => {
    const texts = [
      'Eau, acide lactique, lactate de calcium',
      'Boisson au lait de coco, sucre',
      'Beurre de cacao, sucre',
      'Crème de tartre, farine',
      'Saucisse végétale, blé',
      'Lait d’amande, sucre',
      'Crème de coco, eau',
      'Laitue, tomate',
    ];
    for (const t of texts) expect(axes(analyzeDiet({ ingredientsText: t })), t).toBe('UNKNOWN/UNKNOWN');
  });
  it('lait végétal et lait animal dans la même liste : le lait animal compte', () => {
    expect(axes(analyzeDiet({ ingredientsText: 'Lait de coco, lait écrémé en poudre' }))).toBe('UNKNOWN/NO');
  });
  it('gère les négations, accents, majuscules et ingrédients composés', () => {
    expect(axes(analyzeDiet({ ingredientsText: 'Eau, sucre. Sans lait, sans œufs, sans gélatine.' }))).toBe('UNKNOWN/UNKNOWN');
    expect(axes(analyzeDiet({ ingredientsText: 'Chocolat (pâte de cacao, LAIT ÉCRÉMÉ en poudre, sucre)' }))).toBe('UNKNOWN/NO');
    expect(axes(analyzeDiet({ ingredientsText: 'OEUFS frais, farine' }))).toBe('UNKNOWN/NO');
    expect(axes(analyzeDiet({ ingredientsText: 'farine, œuf entier' }))).toBe('UNKNOWN/NO');
  });
  it('miel => non vegan ; E471 et gélatine végétale => à vérifier ; arômes seuls sans effet', () => {
    expect(axes(analyzeDiet({ ingredientsText: 'Farine, miel' }))).toBe('UNKNOWN/NO');
    expect(axes(analyzeDiet({ ingredientsText: 'Farine, émulsifiant : E471' }))).toBe('UNKNOWN/UNKNOWN');
    expect(axes(analyzeDiet({ ingredientsText: 'Gélatine végétale, sucre' }))).toBe('UNKNOWN/UNKNOWN');
    const aromes = analyzeDiet({ ingredientsText: 'Eau, arômes naturels', structured: [ok('eau'), ok('aromes')] });
    expect(axes(aromes)).toBe('YES/YES');
    expect(aromes.evidence.some((e) => e.kind === 'uncertainty')).toBe(true);
  });
  it('conflit : OFF dit « vegan » mais la liste contient du lait => NO retenu, conflit signalé', () => {
    const r = analyzeDiet({ ingredientsText: 'Sucre, lait écrémé en poudre', offTags: ['en:vegan'] });
    expect(r.vegan).toBe('NO');
    expect(r.evidence.map((e) => e.kind)).toContain('conflict');
  });
  it('conflit : OFF dit « non vegan » sans preuve locale => UNKNOWN, pas NO', () => {
    const r = analyzeDiet({ ingredientsText: 'Eau, citron', structured: [ok('eau'), ok('citron')], offTags: ['en:non-vegan'] });
    expect(axes(r)).toBe('YES/UNKNOWN');
    expect(r.evidence.map((e) => e.kind)).toContain('conflict');
  });
  it('les tags OFF seuls ne suffisent pas à conclure « vegan »', () => {
    const r = analyzeDiet({ offTags: ['en:vegan', 'en:vegetarian'] });
    expect(axes(r)).toBe('UNKNOWN/UNKNOWN');
    expect(r.evidence.some((e) => e.kind === 'off-tag')).toBe(true);
  });
  it('respecte la cohérence : vegan YES implique végétarien YES, végétarien NO implique vegan NO', () => {
    for (const t of ['jambon', 'lait', 'miel', 'gélatine', '', 'riz']) {
      const r = analyzeDiet({ ingredientsText: t, structured: [ok('x')] });
      if (r.vegan === 'YES') expect(r.vegetarian).toBe('YES');
      if (r.vegetarian === 'NO') expect(r.vegan).toBe('NO');
    }
  });
});

describe('présentation et correction locale', () => {
  const a = (vegetarian: 'YES' | 'NO' | 'UNKNOWN', vegan: 'YES' | 'NO' | 'UNKNOWN') => ({ vegetarian, vegan });
  it('six états de présentation', () => {
    expect(presentDiet(a('YES', 'YES')).label).toBe('Vegan');
    expect(presentDiet(a('YES', 'NO')).label).toBe('Végétarien non vegan');
    expect(presentDiet(a('NO', 'NO')).label).toBe('Non végétarien');
    expect(presentDiet(a('YES', 'UNKNOWN')).label).toBe('Végétarien — vegan à vérifier');
    expect(presentDiet(a('UNKNOWN', 'NO')).label).toBe('Non vegan — végétarien à vérifier');
    expect(presentDiet(a('UNKNOWN', 'UNKNOWN')).label).toBe('À vérifier');
  });
  it('la préférence filtre sans modifier les faits', () => {
    expect(compatibilityWith(a('YES', 'NO'), 'vegetarian')).toBe('yes');
    expect(compatibilityWith(a('YES', 'NO'), 'vegan')).toBe('no');
    expect(compatibilityWith(a('YES', 'UNKNOWN'), 'vegan')).toBe('check');
  });
  it('« Votre classification » remplace l’affichage, avertit si elle contredit une certitude, reste réversible', () => {
    const auto = analyzeDiet({ ingredientsText: 'Lait, sucre' });
    const override = { assessment: { vegetarian: 'YES' as const, vegan: 'YES' as const, evidence: [], source: 'Correction locale', assessedAt: auto.assessedAt } };
    const e = effectiveAssessment(auto, override);
    expect(e.usesOverride).toBe(true);
    expect(e.assessment.vegan).toBe('YES');
    expect(e.warning).toMatch(/diffère/);
    expect(auto.vegan).toBe('NO'); // l'analyse automatique n'est jamais modifiée
    expect(effectiveAssessment(auto, undefined).assessment).toBe(auto);
  });
});
