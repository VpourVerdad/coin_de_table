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
- Le planning et la nutrition arrivent aux lots 3 à 5.

## Lot 3 : scanner, Open Food Facts, statut végétarien / vegan

- **Scanner** : caméra (`BarcodeDetector` si disponible, sinon ZXing chargé à la demande) ou saisie manuelle. Le code est validé (8, 12, 13 ou 14 chiffres, clé de contrôle) avant tout appel réseau. La caméra n'est demandée qu'au clic et libérée en quittant l'écran. Le refus de permission, l'absence de caméra ou un contexte non sécurisé donnent un message clair ; la saisie manuelle reste possible.
- **Open Food Facts** (API v2, lecture seule) : délai de 8 s, 2 nouvelles tentatives (réseau, délai, 5xx uniquement), limite locale de 15 requêtes/minute (limite publique d'Open Food Facts pour la lecture). Un code inconnu (404 ou `status: 0`) propose de créer une fiche locale. Les fiches consultées sont gardées 7 jours dans IndexedDB et restent lisibles hors ligne ; les images OFF sont mises en cache 30 jours.
- **Licences** : base ODbL, contenus DbCL, images CC BY-SA. L'attribution et le lien vers la fiche d'origine sont affichés sur chaque fiche.
- **Moteur de statut** (`src/domain/diet`, règles `diet-rules-1`) : deux axes indépendants, végétarien et vegan, chacun OUI / NON / INCONNU. OUI exige une liste d'ingrédients structurée et complète côté OFF ; un NON certain vient de règles locales ou des ingrédients OFF. Les indices OFF (`maybe-vegan`, etc.) ne sont que des indications. En cas de conflit, le résultat est INCONNU sauf NON certain. Traces et allergènes sont séparés du statut. Les arômes simples restent une note sans effet.
- **Classification personnelle** : visible, avec motif, réversible, stockée à part (`dietOverrides`) ; un avertissement apparaît si elle contredit l'analyse. La préférence (végétarien / vegan) ne sert que de filtre de compatibilité.
- **Limites** : les règles ne sont pas exhaustives, un statut n'est jamais une certification. Le User-Agent demandé par OFF ne peut pas être fixé depuis un navigateur. La caméra et l'API réelle n'ont été testées que par simulation (tests unitaires, UI et e2e) ; à vérifier sur Android.

## Lot 4 : recettes, portions, anti-gaspi

- **Recettes personnelles** : création, modification, duplication, suppression, favoris, photo locale (redimensionnée, jamais envoyée), ingrédients structurés (catalogue, produit ou nom libre, quantité et unité, facultatif), étapes ordonnées, étiquettes, notes, difficulté. Une recette planifiée (lot 5) demande une confirmation avant suppression ; le repas garde son titre.
- **Recettes d'exemple** : 8 recettes originales écrites pour l'application (quantités indicatives), chargées une seule fois ; elles sont modifiables et supprimables, et une recette supprimée ne revient pas. Aucune recette n'est copiée depuis un site, et il n'y a pas de scraping.
- **Portions** : les quantités sont recalculées proportionnellement ; un ingrédient sans quantité reste sans quantité.
- **Disponibilité** : comparaison avec le garde-manger sans compter deux fois le même stock. Les unités sont converties dans la même dimension (g/kg, ml/L) mais jamais entre masse et pièces. Un stock de quantité inconnue ne permet pas de conclure : l'ingrédient est signalé « quantité inconnue », jamais « manquant ».
- **Courses** : « Ajouter les manquants » ouvre un aperçu avec cases à cocher (les lignes incertaines sont décochées), puis fusionne avec la liste sans doublon.
- **« J'ai cuisiné »** : quantités réellement utilisées modifiables, déduction en une seule transaction (date la plus proche d'abord), jamais sous zéro. Si le stock est insuffisant, rien n'est modifié tant que tu n'acceptes pas de ne déduire que ce qui existe. Les stocks de quantité inconnue ne sont jamais décrémentés. Journal de repas facultatif. Annulation par mouvements inverses, une seule fois.
- **Statut végétarien / vegan** : calculé à partir des ingrédients (un ingrédient NON suffit pour NON ; OUI exige tous les ingrédients OUI ; sinon « à vérifier »). Les aliments bruts du catalogue sont classés par catégorie ; les produits transformés (sauces, sucre, confiture, pesto…) restent « à vérifier ». Les ingrédients facultatifs comptent aussi. Ta déclaration est affichée à part du statut calculé et sert aux filtres.
- **Anti-gaspi** : les recettes qui utilisent un stock dont la DLC/DDM approche (3 jours ou moins, ou dépassée) sont proposées en tête. Une date n'est pas une garantie de consommabilité.
- **Import / export JSON** (`coin-de-table-recettes`, version 1) : validation Zod, aperçu avant import, identifiants régénérés ; les photos ne sont pas incluses (elles sont dans la sauvegarde complète des réglages).
- **Corrections** : suppression d'un lot du garde-manger (avec confirmation, historique supprimé), marge intérieure des formulaires (carte Courses, Scanner, fiche produit), réglages affichés sans attendre la base, bouton favori qui propose « Retirer des favoris ». Les réglages affichent la date de construction pour repérer une version en cache.
- **Limites** : la difficulté et l'anti-gaspi se basent uniquement sur ce que tu saisis ; pas de calcul nutritionnel avant le lot 5 ; testé en simulation (tests unitaires, interface, Playwright), pas sur Android réel.

## Lot 5 : planning et nutrition

- **Planning** : semaine du lundi au dimanche (dates locales Europe/Paris, calcul sans décalage d'heure d'été), quatre moments par jour, recettes ou repas libres, portions modifiables. **Planifier ne consomme rien** : ni ajout, ni modification, ni suppression, ni « mangé » ne touche au garde-manger (testé en comparant les lots et les mouvements avant et après).
- **Liste de courses du planning** : sur la période choisie, les besoins de tous les repas non mangés sont agrégés, le stock connu est soustrait une seule fois (partagé entre les recettes), les quantités de stock inconnues ne sont jamais déduites (la ligne est décochée « à vérifier »), les unités incompatibles (g contre pièces) ne sont jamais converties, et ce qui est déjà sur la liste active n'est pas ajouté une seconde fois. Aperçu avec cases à cocher et confirmation avant toute écriture.
- **Repas mangé** : marqué séparément de la planification ; l'option « noter au journal » crée une entrée par ingrédient avec quantité (les facultatifs et les ingrédients sans quantité ne sont pas notés), et « Pas mangé » les retire.
- **Journal de nutrition** : aliments réellement consommés, quantité, date, protéines (g), fer (mg), vitamine B12 (µg). Chaque entrée garde un **instantané** : modifier les valeurs d'un aliment plus tard ne réécrit pas l'historique. Valeur = valeur pour 100 g (ou 100 ml) × quantité / 100 ; pas de conversion volume/masse sans densité, et les pièces ne se convertissent pas.
- **Valeur absente = inconnue, jamais zéro.** Les totaux n'additionnent que les valeurs connues et affichent leur couverture (« 2 aliments sur 3 ont une valeur connue : le total est partiel »). Le graphique de la semaine (barres, avec alternative textuelle et tableau) montre les jours sans valeur connue par un « ? » hachuré, pas par une barre à zéro.
- **Sources des valeurs** : **aucune table nutritionnelle n'est embarquée.** Le site de l'ANSES (Ciqual) et data.gouv.fr n'étaient pas joignables depuis l'environnement de développement, et je n'ai pas voulu embarquer une copie tierce impossible à vérifier. Les valeurs viennent donc (1) des produits scannés (Open Food Facts, base ODbL ; le fer et la B12, exprimés en g/100 g, sont convertis en mg et µg ; la base 100 g ou 100 ml est déduite du conditionnement, sinon les valeurs sont ignorées), (2) de ta saisie (étiquette, table officielle), (3) d'un import JSON `coin-de-table-nutriments` (version 1, avec source et version affichées) pour charger plus tard une table officielle comme Ciqual (licence Etalab) après vérification des correspondances.
- **Objectifs** : facultatifs, fixés par toi, affichés sans score ni jugement. L'application ne donne ni diagnostic, ni recommandation, ni conseil de supplément.
- **Corrections** : alignement vertical des champs quantité/unité quand un libellé passe sur deux lignes ; « Courses terminées » affiche maintenant la date complète et, en dépliant, les articles achetés.
- **Limites** : un repas libre ne peut pas être noté au journal (aucune donnée) ; les valeurs de recettes viennent uniquement des ingrédients dont tu as renseigné les valeurs ; testé en simulation, pas sur Android réel.

## Prochaine étape

Lot 6 (voir `SPEC.md`) : polissage, accessibilité, tailles 360–430 px, documentation, test sur Android réel.
