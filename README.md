# Coin de Table

*Le végétal, sans prise de bec.*

Compagnon végétarien et vegan, en français, pensé pour Android (PWA installable), sans compte ni serveur. Mascotte : Gustave.

## État

**Lot 1 livré (socle)** : PWA installable, navigation (barre basse à 5 entrées, routes de `SPEC.md`), thème de la charte, polices auto-hébergées, base locale Dexie avec migrations, réglages, export et import de sauvegarde JSON validé, états vide / chargement / erreur / hors ligne. Les écrans des lots 2 à 5 sont des états vides explicites (« Bientôt, au lot N ») : aucune fausse donnée.

## Lancer le projet

Node 22 ou plus.

```bash
npm install
npm run dev          # serveur de développement (pas de service worker en dev)
npm run build        # typecheck + build de production + service worker
npm run preview      # sert le build sur http://localhost:4173
npm run typecheck    # TypeScript strict
npm run lint         # ESLint
npm test             # tests unitaires et composants (Vitest)
npm run test:e2e     # build puis tests de bout en bout (Playwright, dont le hors ligne)
```

`npm run test:e2e` utilise le Chrome installé (`channel: 'chrome'` dans `playwright.config.ts`). Sans Chrome, retirer cette ligne et lancer `npx playwright install chromium`.

## Choix techniques du lot 1

- **Stack** : React 19, TypeScript strict, Vite, React Router, Dexie (IndexedDB), Zod, vite-plugin-pwa. Versions exactes verrouillées (`package.json` et `package-lock.json`).
- **Architecture** : `src/domain` (types et règles pures, sans React ni Dexie), `src/data` (base, migrations, dépôts, données initiales), `src/services` (sauvegarde), `src/features` (écrans), `src/components`, `src/styles`.
- **Données** : tout est local, sans compte ni serveur. Le schéma Zod de `src/domain/schemas.ts` sert de types et de validation à l'import. Un mois de saison inconnu s'écrit `unknown`, jamais inventé.
- **Sauvegarde** : fichier JSON versionné (`format` et `version`). L'import valide tout le fichier, montre un aperçu (fichier contre données actuelles), télécharge d'abord une copie de l'état actuel, puis remplace les données dans une seule transaction : en cas d'erreur, rien ne change.
- **Hors ligne** : le service worker précache l'application, les polices et les images de Gustave. Les mises à jour sont automatiques.
- **Accessibilité** : lien d'évitement, focus ramené au contenu à chaque changement d'écran, cibles de 48 px, `aria-current` sur la navigation, `prefers-reduced-motion` respecté et réglage dédié.
- **Polices** : Nunito Sans et DM Sans (licence OFL) via `@fontsource`, auto-hébergées.

## Limites connues

- Les tests ont tourné sur Chrome de bureau. **Aucun test sur un vrai appareil Android** : installation depuis Chrome Android et comportement hors ligne à vérifier à la main.
- L'application doit être servie en HTTPS (ou `localhost`) pour que le service worker et l'installation fonctionnent.
- Les données sont dans le navigateur : effacer les données du site les supprime. Il n'y a pas encore de rappel de sauvegarde ni de demande de stockage persistant.
- Les images de Gustave sont des prototypes (pas des masters vectoriels). Les images d'aliments ne sont pas encore branchées (lot 2).
- Pas de synchronisation entre appareils (hors périmètre de la V1).

## Où trouver quoi

- `CLAUDE.md` : instructions permanentes pour Claude Code (méthode, contraintes).
- `SPEC.md` : fonctionnalités, modèle de données, architecture, lots et critères de réception.
- `DESIGN.md` : charte graphique, tokens CSS, microcopy, animations.
- `START.md` : prompt de démarrage à donner à Claude Code.
- `assets/` : logo, icône et poses de Gustave (prototypes issus d'une planche, pas des masters vectoriels).
- `assets/aliments/` : bibliothèque de 233 illustrations d'ingrédients (PNG et WebP 512 × 512) et son catalogue `ingredients.json`.

Maquettes (logo, charte, 5 écrans, animations) : https://claude.ai/artifact/MUtK2854N5bUHmQDrNDcEN

## Bibliothèque d'aliments : points à corriger

Contrôle visuel fait sur l'ensemble des 233 images. Le catalogue est cohérent (ids uniques, tous les fichiers présents, 512 × 512), mais :

- Identifiants à corriger : `uf` devrait être `oeuf` (le « œ » a été perdu), et `huile-dolive`, `puree-doleagineux` ont perdu leur apostrophe.
- Images avec des restes de texte ou de découpe à refaire : `coriandre-graine`, `gingembre-poudre`, `edamame`, `haricot-soja`, `spiruline`, `cerfeuil`, `ciboule`, `marjolaine`, `confiture`.
- 127 images viennent de sources de moins de 60 px (champ `sourceWidth` / `sourceHeight`) et sont agrandies : elles sont floues ou pixelisées, surtout les huiles, vinaigres, sauces, fromages, épices et le lait.
- Les images ne sont pas une source nutritionnelle. Aucune licence ni auteur n'est renseigné : à compléter dans le manifeste `{slug, path, source, license, author, alt}` demandé par `DESIGN.md`.

## Prochaine étape

Lot 2 (voir `SPEC.md`) : catalogue de saison avec images, garde-manger et courses (seuils, unités, lots, transfert idempotent, test hors ligne).
