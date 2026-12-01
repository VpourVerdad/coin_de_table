# Coin de Table — instructions permanentes
Application personnelle francophone, Android-first, PWA installable, compagnon végétarien et vegan. Slogan : Le végétal, sans prise de bec. Mascotte Gustave. Lire SPEC.md et DESIGN.md avant de coder. Les assets sont des prototypes issus d'une planche, pas des masters vectoriels.

## Méthode
- Inspecter le dépôt existant avant de modifier quoi que ce soit. Si vide, initialiser React + TypeScript strict + Vite, React Router, Dexie/IndexedDB, vite-plugin-pwa, Zod, Vitest, Testing Library, Playwright. Utiliser versions stables compatibles, verrouiller les dépendances. npm par défaut.
- Architecture local-first sans compte ni serveur obligatoire. Pas de secrets dans le client. Ne pas inventer de données externes, ni prétendre qu'un service fonctionne sans test. Documenter les sources et licences.
- Séparer domaine pur, persistance, adaptateurs API, UI. Pas de logique métier dans les composants. Dates locales Europe/Paris pour calendrier; timestamps UTC pour événements. Identifiants UUID. Quantités décimales non négatives, conversions explicites.
- Développer par lots, vérifier build, lint, typecheck, tests à chaque lot. Ne pas remplacer des fonctionnalités existantes sans justification. Documenter les choix et limites dans README. Ne pas publier ni créer de compte externe sans accord.
- Interface intégralement française, accessible, mobile-first, utilisable hors ligne sauf recherche distante. Ne jamais présenter une donnée inconnue comme sûre. Respecter prefers-reduced-motion. Aucun suivi publicitaire.
