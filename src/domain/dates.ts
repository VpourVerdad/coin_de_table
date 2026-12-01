/** Fuseau du calendrier : les dates locales sont toujours en Europe/Paris (CLAUDE.md). */
export const APP_TIME_ZONE = 'Europe/Paris';

/** Date locale AAAA-MM-JJ à Paris pour un instant donné. */
export function toLocalDate(now: Date, timeZone: string = APP_TIME_ZONE): string {
  // La locale en-CA formate en AAAA-MM-JJ.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Numéro de mois (1 à 12) à Paris. */
export function localMonth(now: Date, timeZone: string = APP_TIME_ZONE): number {
  return Number(toLocalDate(now, timeZone).slice(5, 7));
}

/** Date longue en français, ex. « mardi 1 décembre ». */
export function formatLongDate(now: Date, timeZone: string = APP_TIME_ZONE): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
}
