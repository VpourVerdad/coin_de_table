# Coin de Table

*Le végétal, sans prise de bec.*

Compagnon végétarien et vegan, en français, pensé pour Android (PWA installable), sans compte ni serveur. Mascotte : Gustave.

## État

Le repo contient les spécifications, la charte et les assets. Aucun code d'application pour l'instant : le lot 1 (voir `SPEC.md`) reste à implémenter.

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

## Prochaine étape

Donner `START.md` à Claude Code : plan d'implémentation, puis lot 1 (socle PWA, navigation, thème, base de données, sauvegarde).
