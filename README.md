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
- `assets/aliments/` : bibliothèque de 233 illustrations d'ingrédients (PNG et WebP 512 × 512) et son catalogue `ingredients.json`.

Maquettes (logo, charte, 5 écrans, animations) : https://claude.ai/artifact/MUtK2854N5bUHmQDrNDcEN

## Bibliothèque d'aliments : points à corriger

Contrôle visuel fait sur l'ensemble des 233 images. Le catalogue est cohérent (ids uniques, tous les fichiers présents, 512 × 512), mais :

- Identifiants à corriger : `uf` devrait être `oeuf` (le « œ » a été perdu), et `huile-dolive`, `puree-doleagineux` ont perdu leur apostrophe.
- Images avec des restes de texte ou de découpe à refaire : `coriandre-graine`, `gingembre-poudre`, `edamame`, `haricot-soja`, `spiruline`, `cerfeuil`, `ciboule`, `marjolaine`, `confiture`.
- 127 images viennent de sources de moins de 60 px (champ `sourceWidth` / `sourceHeight`) et sont agrandies : elles sont floues ou pixelisées, surtout les huiles, vinaigres, sauces, fromages, épices et le lait.
- Les images ne sont pas une source nutritionnelle. Aucune licence ni auteur n'est renseigné : à compléter dans le manifeste `{slug, path, source, license, author, alt}` demandé par `DESIGN.md`.

## Prochaine étape

Donner `START.md` à Claude Code : plan d'implémentation, puis lot 1 (socle PWA, navigation, thème, base de données, sauvegarde).
