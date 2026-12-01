/**
 * Validation des codes-barres GTIN-8/12/13/14 (clé de contrôle modulo 10).
 * Les codes restent des chaînes : les zéros de tête sont significatifs et conservés.
 */
export const GTIN_LENGTHS = [8, 12, 13, 14] as const;

/** Retire espaces, tirets et points ; ne garde que ce que l'utilisateur a saisi comme chiffres. */
export function cleanGtin(input: string): string {
  return input.replace(/[\s.-]/g, '');
}

export function gtinCheckDigit(body: string): number {
  // Pondération 3, 1, 3, 1… en partant de la droite du corps (sans clé).
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    const digit = Number(body[body.length - 1 - i]);
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export type GtinResult = { ok: true; gtin: string } | { ok: false; reason: string };

export function validateGtin(input: string): GtinResult {
  const gtin = cleanGtin(input);
  if (gtin === '') return { ok: false, reason: 'Saisis le code-barres (8, 12, 13 ou 14 chiffres).' };
  if (!/^\d+$/.test(gtin)) return { ok: false, reason: 'Un code-barres ne contient que des chiffres.' };
  if (!(GTIN_LENGTHS as readonly number[]).includes(gtin.length)) {
    return { ok: false, reason: `Un code-barres compte 8, 12, 13 ou 14 chiffres (ici ${gtin.length}).` };
  }
  if (gtinCheckDigit(gtin.slice(0, -1)) !== Number(gtin.slice(-1))) {
    return { ok: false, reason: 'La clé de contrôle ne correspond pas : vérifie les chiffres.' };
  }
  return { ok: true, gtin };
}
