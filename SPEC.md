# Spécifications fonctionnelles et techniques

## Navigation
Barre basse : Accueil, Saison, Scanner (action centrale), Recettes, Courses. Accueil donne accès à Garde-manger, Planning, Nutrition, Paramètres. Routes /, /saison, /scanner, /produits/:gtin, /recettes, /recettes/nouvelle, /recettes/:id, /courses, /stock, /planning, /nutrition, /parametres. Retour Android cohérent, états vides/chargement/erreur/hors ligne pour chaque écran.

## Accueil
Date, Gustave, panier de saison, repas prévu, produits à racheter, dates proches, raccourcis scan et ajout stock. Pas de score moral. Préférence végétarien ou vegan (filtre, jamais modification des faits produit).

## Saisonnalité
Catalogue France métropolitaine, mois courant sélectionné, navigation 12 mois, recherche accent-insensible, filtres fruits/légumes/graines/légumineuses/aromates/champignons, favoris. Fiche avec belle image, saison, conservation, recettes, ajout courses/stock. Distinguer récolte, conservation et disponibilité toute l'année (graines sèches, légumineuses). Variations régionales et importations explicites. Données versionnées avec provenance; ne pas inventer les mois. Aucun conseil de cueillette de champignons sauvages.

## Scanner et produits
Caméra via getUserMedia HTTPS, BarcodeDetector si disponible, fallback ZXing browser, saisie manuelle et validation GTIN-8/12/13/14 (checksum, conserver zéros). Arrêter caméra à la sortie, gérer refus permission. Open Food Facts API v2 GET /api/v2/product/{barcode}.json avec fields ciblés : code, product_name, brands, ingredients_text_fr, ingredients_text, ingredients, ingredients_analysis_tags, nutriments, image_front_url, last_modified_t, quantity. Vérifier documentation et limites avant implémentation; cache local, timeout, retry borné, attribution et licences OFF (base ODbL, images CC BY-SA selon conditions applicables). Pas de scraping. Si CORS bloque, documenter et prévoir proxy optionnel; pas de contournement. Produit inconnu : création locale, nom, ingrédients, photo facultative, statut inconnu par défaut.

Deux axes indépendants : vegetarian et vegan, chacun YES / NO / UNKNOWN. Présentation : Vegan (les deux YES), Végétarien non vegan (YES/NO), Non végétarien (NO/NO), Végétarien — vegan à vérifier (YES/UNKNOWN), Non vegan — végétarien à vérifier (UNKNOWN/NO), À vérifier (UNKNOWN/UNKNOWN). Vegan YES implique vegetarian YES; vegetarian NO implique vegan NO. Afficher source, date, preuves, ingrédients incriminés et incertitudes. Règles déterministes versionnées : gélatine animale, carmin E120, viande, poisson, présure animale => NO/NO; lait, œuf, miel => vegan NO, végétarien compatible seulement si reste vérifié; présure non précisée, E471, arômes non précisés selon contexte => UNKNOWN sur axes concernés. Présure microbienne explicitement identifiée compatible en elle-même. Traces éventuelles distinctes des ingrédients; allergènes distincts du statut. Ne pas confondre acide lactique et lait. Absence de mot interdit ne prouve rien. Données manquantes ou conflit => UNKNOWN sauf incompatibilité certaine. Utiliser tags OFF comme indices sourcés, pas certification. Tester ingrédients composés, négations, accents, E-numbers, conflits et données absentes. Pas de promesse de sécurité allergique.

L'utilisateur peut préciser/corriger les deux statuts avec motif, source (étiquette, fabricant, certification, avis personnel), date et note. Enregistrer override local séparé de l'analyse automatique, afficher « Votre classification », conserver conflit et avertissement; réinitialisation possible. Ne jamais publier vers OFF automatiquement. Historique scans, favoris, ajouter stock/courses avec quantité, unité, rayon. Actualisation manuelle sans écraser correction.

## Garde-manger / inventaire
Zones placard, frigo, congélateur, autres. Recherche, filtres disponible/faible/épuisé/date proche, tri. Ajout depuis catalogue, scan ou libre. Quantité exacte ou mode simple présent/absent (ne pas inventer quantité), unité, seuil de réapprovisionnement facultatif, date achat et DLC/DDM facultatives, emplacement, lots multiples. Boutons +/- et consommé, correction, jeter (raison facultative), historique mouvements. Ne jamais autoriser stock négatif. DLC et DDM distinctes, pas de garantie de consommabilité. Produits épuisés restent visibles. Vue « À racheter » pour absent ou quantité <= seuil; bouton ajouter aux courses, sans doublons. Mode quantité inconnue ne déduit pas de quantité automatiquement. Pas de décrément au simple ajout d'un repas au planning.

## Recettes
Catalogue local initial sourcé ou recettes originales clairement identifiées; filtres vegan/végétarien, saison, durée, difficulté, anti-gaspi, favoris. Création/édition/suppression/duplication de recettes personnelles : titre, photo locale, portions, temps préparation/cuisson, ingrédients structurés (catalogue ou libre, quantité/unité, facultatif), étapes ordonnées, tags, notes. Import/export JSON; pas de scraping de recettes. Statut alimentaire calculé à partir des ingrédients, possibilité de déclaration utilisateur distincte. Adapter portions proportionnellement. Afficher ingrédients disponibles/manquants/inconnus, proposer recettes utilisant stocks proches de date. Ajouter ingrédients manquants aux courses avec aperçu et confirmation. Bouton « J'ai cuisiné » : confirmer les quantités réellement utilisées, transaction stock + journal repas optionnel, signaler insuffisances. Annulation par mouvement inverse.

## Courses
Liste active et archives, regroupement par rayon configurable (fruits/légumes, épicerie, frais, surgelés, boulangerie, boissons, autres). Ajout manuel, scan, stock faible, recette ou planning. Fusion seulement même aliment/produit et unités compatibles; conserver provenance, notes et quantités. Cocher/décocher, progression, supprimer, réordonner. Terminer : proposer transfert des articles cochés vers stock, quantités réellement achetées modifiables, transaction idempotente; ne pas transférer deux fois. Articles non cochés restent actifs ou reportés avec confirmation.

## Planning
Semaine lundi-dimanche, petit déjeuner/déjeuner/dîner/collation, portions, recettes ou repas libres. Générer liste sur période choisie : agréger besoins, soustraire stock connu une seule fois, ne pas déduire les quantités inconnues, éviter doublons avec courses existantes via aperçu. Planifier ne consomme rien. Marquer repas mangé séparément, option journal nutrition.

## Nutrition
Journal des aliments réellement consommés, portions et date, protéines g, fer mg, B12 µg. Valeurs par 100 g/ml, source et version (CIQUAL ANSES pour aliments génériques, OFF pour produits lorsque disponible). Vérifier licences et correspondances. Calcul = valeur x quantité /100 si unités compatibles. Ne pas convertir volume/masse sans densité connue. Valeur absente = inconnue, jamais zéro; montrer couverture des données. Objectifs facultatifs modifiables, pas de prescription, diagnostic ou recommandation de supplément. Aucun score culpabilisant. Graphiques semaine et jour avec alternatives textuelles. Données privées locales.

## Modèle de données (TypeScript / Dexie)
- Food {id, name, aliases[], category, aisleId, imageKey?, seasonByMonth[12], seasonSource?, nutrients?, diet, source?}
- Product {gtin, name, brand?, ingredientsText?, analysis, evidence[], nutrients?, imageUrl?, fetchedAt?, rulesVersion, source}
- DietAssessment {vegetarian, vegan, evidence[], source, assessedAt}; DietOverride {gtin, assessment, note, updatedAt}
- StockLot {id, foodId? ou gtin? ou customName, location, quantity: number|null, unit, present, threshold?, expiryDate?, expiryType?, acquiredAt}; un seul type de référence; seuil agrégé par référence et unité.
- StockMovement {id, lotId, delta?, previousState, nextState, reason, operationId, createdAt}
- Recipe {id, title, imageId?, servings, prepMinutes, cookMinutes, ingredients[], steps[], tags[], notes?, favorite, source, updatedAt}; Ingredient {id, foodId?/gtin?/customName, quantity?, unit, optional, note?}
- ShoppingList {id, status, createdAt, completedAt?}; ShoppingItem {id,listId, ref, quantity?,unit, aisleId, checked, origins[], note?}
- MealPlan {id, localDate, slot, recipeId?, title?, servings}; FoodLog {id, localDate, ref, amount, unit, nutrientSnapshot, operationId?}
- ScanHistory {id, gtin, scannedAt}; Settings {dietPreference, targets?, motion, locale}; Media {id, blob, mime, attribution?}; Aisle {id,name,order}; Operation {id,type,createdAt} pour idempotence.
Index par gtin, foodId, dates, listId, statut, location. Migrations Dexie versionnées. Suppression recette référencée : conserver snapshot ou demander confirmation. Sauvegarde JSON versionnée, médias encodés ou archive, validation Zod avant import, aperçu et sauvegarde préalable, transaction atomique. Pas de synchronisation multi-appareils en V1.

## Architecture
src/domain/{diet,stock,recipes,shopping,planning,nutrition,season}; src/data/{db,migrations,repositories,seed}; src/services/{off,barcode,backup}; src/features/*; src/components; src/styles; public/assets. Service worker app shell et catalogue local, cache images borné, réseau OFF avec fallback cache horodaté. Pas de cache opaque illimité. Données utilisateur IndexedDB, expliquer risque effacement navigateur et proposer export. Permissions caméra uniquement à la demande. Photos redimensionnées, pas d'envoi externe. Aucun secret ni analytics.

## Lots et critères de réception
1. Socle PWA, navigation, thème, DB, sauvegarde; build et installation Android, offline après premier chargement.
2. Catalogue saison + images + stock + courses; seuil, unités, lots, transfert idempotent et test hors ligne.
3. Scanner OFF + moteur diet + correction locale; tests caméra refusée, GTIN invalide, 404, timeout, conflit, vegan/vegetarien/inconnu.
4. Recettes personnelles + portions + anti-gaspi; test création, édition, ingrédients manquants, consommation atomique.
5. Planning + nutrition; test stock soustrait une fois, valeurs inconnues, unités incompatibles, pas de consommation au planning.
6. Polissage, accessibilité clavier/lecteur écran, tailles 360–430 px, contrastes, offline, export/import, documentation. Tester sur Android réel si disponible; sinon indiquer non vérifié.

## Cas de test métier minimaux
- Gélatine animale => NO/NO; lait + liste complète vérifiée => YES/NO; présure inconnue => UNKNOWN/NO si fromage laitier; produit sans données => UNKNOWN/UNKNOWN; carmin => NO/NO; traces de lait seules ne changent pas statut vegan; override local visible et réversible.
- 500 g riz en stock, besoins 700 g => 200 g manquants; 2 recettes de 350 g chacune ne déduisent pas deux fois les 500 g. 1 kg + 250 g => 1250 g. 1 pièce et 100 g restent séparés.
- Stock 0 ou sous seuil => à racheter; transfert liste deux fois ne double pas stock; consommation impossible sous zéro; recette 2 portions vers 4 double quantités.
- B12 absente => inconnue, pas 0; sauvegarde puis restauration préserve corrections et recettes.
