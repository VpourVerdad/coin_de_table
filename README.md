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
- `assets/aliments/` : bibliothèque de 233 illustrations d'ingrédients (PNG et WebP 512 × 512) et son catalogue `ingredients.json`, avec `manifest.json` (provenance) et `quality-report.json`.

Maquettes (logo, charte, 5 écrans, animations) : https://claude.ai/artifact/MUtK2854N5bUHmQDrNDcEN

## Bibliothèque d'aliments : état après les corrections V3

Catalogue cohérent (233 ids uniques, tous les fichiers présents, 512 × 512). Corrigé :

- Identifiants : `uf` → `oeuf`, `huile-dolive` → `huile-d-olive`, `puree-doleagineux` → `puree-d-oleagineux`, `pois-dangole` → `pois-d-angole`. Table de correspondance dans `assets/aliments/id-migration.json` (à utiliser si des données existantes référencent les anciens ids).
- Neuf illustrations refaites en haute résolution (sources d'environ 1250 px, fond transparent) : `spiruline`, `haricot-soja`, `gingembre-poudre`, `edamame`, `coriandre-graine`, `cerfeuil`, `marjolaine`, `ciboule`, `confiture`.
- Provenance : `assets/aliments/manifest.json`. L'auteur est renseigné d'après l'historique du projet (génération assistée par IA) ; **aucune licence n'est établie**, ce qui est indiqué tel quel. L'application est à usage strictement personnel (un seul utilisateur) ; ce point ne devra être clarifié que si elle est un jour diffusée à d'autres personnes.

Reste à faire :

- 118 images viennent de sources de moins de 60 px (`quality-report.json`, statut `a_remplacer`) : floues une fois agrandies. En production, afficher le pictogramme de la catégorie pour ces entrées et ne jamais montrer l'image d'un autre aliment.
- Les 115 autres images sont marquées `non_valide_visuellement` : aucune validation graphique n'a été faite.
- Le champ `alt` du manifeste `{slug, path, source, license, author, alt}` n'existe pas encore.
- Les images ne sont pas une source nutritionnelle.

## Déploiement (GitHub Pages)

L'application est publiée à https://vpourverdad.github.io/coin_de_table/ par le workflow `.github/workflows/deploy.yml` à chaque envoi sur `main` (lint, tests, build avec `BASE_PATH=/coin_de_table/`). Pour installer sur Android : ouvrir l'adresse dans Chrome, menu ⋮, « Installer l'application ». Les données restent sur l'appareil (IndexedDB) ; l'adresse de déploiement est propre à chaque navigateur, donc les données ne se partagent pas entre deux appareils (utiliser la sauvegarde JSON des Réglages).

En local, le sous-chemin est facultatif : `npm run dev` sert à la racine.

## Lot 2 : saison, garde-manger, courses

- **Saison** (`/saison`, `/saison/:id`) : 233 aliments, mois courant à Paris, navigation sur 12 mois, recherche insensible aux accents, filtres par catégorie, favoris, fiche avec calendrier annuel, provenance et ajout aux courses ou au garde-manger.
- **Garde-manger** (`/stock`) : zones placard / frigo / congélateur / autres, lots multiples, quantité exacte ou mode « présent / absent », unités g, kg, ml, L, pièce, seuil de réapprovisionnement (agrégé par aliment et dimension), DLC / DDM, boutons + / −, consommé, jeter (raison facultative), correction, historique des mouvements, vue « À racheter » avec envoi aux courses sans doublon. Jamais de stock négatif.
- **Courses** (`/courses`) : liste active groupée par rayon, fusion des mêmes aliments d'unités compatibles (provenance et notes conservées), cocher, réordonner, supprimer, progression. « Terminer » propose les quantités réellement achetées et les range dans le garde-manger ; l'opération est **idempotente** (identifiant d'opération unique par validation, liste verrouillée une fois terminée).
- **Accueil** : panier de saison du mois et nombre de produits à racheter.

### Données de saison : provenance et limites

- Source : calendrier de saison de l'ADEME dans le dépôt Impact CO2 (licence MIT, élaboré avec la Fondation GoodPlanet), copie datée du 2026-12-01 dans `data-sources/ademe-saison.json`. 65 aliments du catalogue y sont rapprochés (voir `scripts/build-catalogue.py`).
- La source ne distingue pas récolte et conservation : les mois sont « de saison » sans plus. Les produits présents sur 12 mois (banane, ananas, mangue) sont marqués « toute l'année » (essentiellement importés).
- Les produits secs ou transformés (légumineuses, céréales, graines, épices, condiments, etc.) sont classés « toute l'année » par catégorie : c'est un classement, pas une donnée de récolte. Les aliments sans source (aromates frais, champignons, pomme de terre, courge butternut…) restent « saison non renseignée » : aucun mois n'est inventé.
- Les variations régionales ne sont pas détaillées. Aucun conseil de cueillette de champignons sauvages.
- Régénération : `python3 scripts/build-catalogue.py` (Pillow) produit `src/data/seed/catalogue.json` et `public/foods/*.webp` (256 px, 115 images). Les 118 aliments dont l'illustration est trop floue affichent le pictogramme de leur catégorie.

### Limites connues du lot 2

- Pas de cache d'images distant ; les images sont embarquées (1,6 Mo).
- La quantité à racheter n'est pas calculée : un produit à racheter est ajouté sans quantité.
- Les recettes, le planning et la nutrition arrivent aux lots 3 à 5.

## Lot 3 : scanner, Open Food Facts, statut végétarien / vegan

- **Scanner** : caméra (`BarcodeDetector` si disponible, sinon ZXing chargé à la demande) ou saisie manuelle. Le code est validé (8, 12, 13 ou 14 chiffres, clé de contrôle) avant tout appel réseau. La caméra n'est demandée qu'au clic et libérée en quittant l'écran. Le refus de permission, l'absence de caméra ou un contexte non sécurisé donnent un message clair ; la saisie manuelle reste possible.
- **Open Food Facts** (API v2, lecture seule) : délai de 8 s, 2 nouvelles tentatives (réseau, délai, 5xx uniquement), limite locale de 15 requêtes/minute (limite publique d'Open Food Facts pour la lecture). Un code inconnu (404 ou `status: 0`) propose de créer une fiche locale. Les fiches consultées sont gardées 7 jours dans IndexedDB et restent lisibles hors ligne ; les images OFF sont mises en cache 30 jours.
- **Licences** : base ODbL, contenus DbCL, images CC BY-SA. L'attribution et le lien vers la fiche d'origine sont affichés sur chaque fiche.
- **Moteur de statut** (`src/domain/diet`, règles `diet-rules-1`) : deux axes indépendants, végétarien et vegan, chacun OUI / NON / INCONNU. OUI exige une liste d'ingrédients structurée et complète côté OFF ; un NON certain vient de règles locales ou des ingrédients OFF. Les indices OFF (`maybe-vegan`, etc.) ne sont que des indications. En cas de conflit, le résultat est INCONNU sauf NON certain. Traces et allergènes sont séparés du statut. Les arômes simples restent une note sans effet.
- **Classification personnelle** : visible, avec motif, réversible, stockée à part (`dietOverrides`) ; un avertissement apparaît si elle contredit l'analyse. La préférence (végétarien / vegan) ne sert que de filtre de compatibilité.
- **Limites** : les règles ne sont pas exhaustives, un statut n'est jamais une certification. Le User-Agent demandé par OFF ne peut pas être fixé depuis un navigateur. La caméra et l'API réelle n'ont été testées que par simulation (tests unitaires, UI et e2e) ; à vérifier sur Android.

## Prochaine étape

Lot 4 (voir `SPEC.md`).
