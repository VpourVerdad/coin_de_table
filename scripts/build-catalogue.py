#!/usr/bin/env python3
"""Génère le catalogue d'aliments de l'application.

Entrées : assets/aliments/ingredients.json (+ images), data-sources/ademe-saison.json.
Sorties : src/data/seed/catalogue.json et public/foods/<id>.webp (256 px).
Aucun mois n'est inventé : sans donnée sourcée, la saison reste « unknown ».
Usage : python3 scripts/build-catalogue.py   (nécessite Pillow)
"""
import json, os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(ROOT, 'assets/aliments')
ingredients = json.load(open(os.path.join(LIB, 'ingredients.json'), encoding='utf-8'))
ademe = json.load(open(os.path.join(ROOT, 'data-sources/ademe-saison.json'), encoding='utf-8'))

# Identifiant de la bibliothèque -> clé ADEME (rapprochements certains uniquement).
MAP = {
    'carotte': 'carotte', 'poireau': 'poireau', 'courgette': 'courgette', 'aubergine': 'aubergine',
    'poivron': 'poivron', 'tomate': 'tomate', 'concombre': 'concombre', 'radis': 'radis',
    'betterave': 'betterave', 'chou-fleur': 'choufleur', 'brocoli': 'brocoli', 'chou': 'chou',
    'epinard': 'epinard', 'blette': 'blette', 'fenouil': 'fenouil', 'oignon': 'oignon', 'ail': 'ail',
    'echalote': 'echalote', 'artichaut': 'artichaut', 'asperge': 'asperge', 'haricot-vert': 'haricotvert',
    'petits-pois': 'petitpois', 'mais': 'mais', 'navet': 'navet', 'panais': 'panais',
    'chou-de-bruxelles': 'choudebruxelles', 'mache': 'mache', 'topinambour': 'topinambour',
    'salsifis': 'salsifis', 'endive': 'endive', 'cresson': 'cresson', 'salade': 'laitue', 'courge': 'courge',
    'pomme': 'pomme', 'poire': 'poire', 'orange': 'orange', 'clementine': 'clementine', 'citron': 'citron',
    'pamplemousse': 'pamplemousse', 'banane': 'banane', 'kiwi': 'kiwi', 'fraise': 'fraise',
    'framboise': 'framboise', 'myrtille': 'myrtille', 'cerise': 'cerise', 'abricot': 'abricot',
    'peche': 'peche', 'prune': 'prune', 'raisin-vert': 'raisin', 'raisin-rouge': 'raisin',
    'nectarine': 'nectarine', 'figue': 'figue', 'grenade': 'grenade', 'melon': 'melon',
    'pasteque': 'pasteque', 'mangue': 'mangue', 'ananas': 'ananas', 'kaki': 'kaki', 'coing': 'coing',
    'groseille': 'groseille', 'mure': 'mure', 'cassis': 'cassis', 'rhubarbe': 'rhubarbe',
    'noix': 'noix', 'noisette': 'noisette',
}
# Produits tropicaux : calendrier sur 12 mois = importation, pas production française.
IMPORTED = {'banane', 'ananas', 'mangue'}
# Catégories de produits secs ou transformés : disponibles toute l'année (classement, pas une donnée de récolte).
ALL_YEAR_CATEGORIES = {'legumineuses', 'cereales', 'graines', 'epices', 'condiments',
                       'proteines-vegetales', 'autres', 'produits-laitiers-oeufs'}

AISLE_BY_CATEGORY = {
    'legumes': 'fruits-legumes', 'fruits': 'fruits-legumes', 'aromates': 'fruits-legumes',
    'champignons': 'fruits-legumes', 'legumineuses': 'epicerie', 'cereales': 'epicerie',
    'graines': 'epicerie', 'epices': 'epicerie', 'condiments': 'epicerie',
    'proteines-vegetales': 'epicerie', 'produits-laitiers-oeufs': 'frais', 'autres': 'epicerie',
}
AISLE_BY_ID = {'tofu': 'frais', 'tempeh': 'frais', 'seitan': 'frais', 'yaourt-vegetal': 'frais',
               'creme-vegetale': 'frais', 'lait-vegetal': 'boissons', 'edamame': 'surgeles'}

SRC_NOTE = 'Calendrier ADEME (Impact CO2) : mois de saison en France métropolitaine, sans distinction récolte / conservation.'
os.makedirs(os.path.join(ROOT, 'public/foods'), exist_ok=True)
for f in os.listdir(os.path.join(ROOT, 'public/foods')):
    os.remove(os.path.join(ROOT, 'public/foods', f))

foods = []
for ing in ingredients:
    fid, cat = ing['id'], ing['category']
    key = MAP.get(fid)
    if key:
        months = set(ademe['items'][key])
        if fid in IMPORTED or len(months) == 12:
            season = ['all_year'] * 12
            note = SRC_NOTE + ' Présent toute l\'année : produit surtout importé.'
        else:
            season = ['in_season' if m in months else 'out' for m in range(1, 13)]
            note = SRC_NOTE
        source = ademe['source']
    elif cat in ALL_YEAR_CATEGORIES:
        season = ['all_year'] * 12
        note = 'Produit sec ou transformé, disponible toute l\'année (classement par catégorie, pas une donnée de récolte).'
        source = None
    else:
        season = ['unknown'] * 12
        note = 'Saison non renseignée : aucune source fiable intégrée pour cet aliment.'
        source = None
    entry = {'id': fid, 'name': ing['name'], 'aliases': [], 'category': cat,
             'aisleId': AISLE_BY_ID.get(fid, AISLE_BY_CATEGORY[cat]), 'seasonByMonth': season,
             'seasonNote': note}
    if source:
        entry['seasonSource'] = source
    if ing['qualityStatus'] != 'a_remplacer':
        im = Image.open(os.path.join(LIB, ing['webp'])).convert('RGBA').resize((256, 256), Image.LANCZOS)
        im.save(os.path.join(ROOT, 'public/foods', fid + '.webp'), quality=82, method=6)
        entry['imageKey'] = fid
    foods.append(entry)

json.dump({'version': 'catalogue-1', 'foods': foods},
          open(os.path.join(ROOT, 'src/data/seed/catalogue.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(foods), 'aliments,', sum('imageKey' in f for f in foods), 'images')
