#!/usr/bin/env python3
"""Importe des illustrations d'aliments dans la bibliothèque (assets/aliments).

Usage : python3 scripts/import-illustrations.py id=chemin.png [id=chemin.png ...]
Pour chaque aliment : recadre sur le sujet, recentre dans un carré 512 × 512 transparent
(marge régulière), écrit le PNG et le WebP, met à jour ingredients.json (statut) et manifest.json.
Relancer ensuite scripts/build-catalogue.py. Les images doivent déjà avoir un fond transparent.
"""
import json, os, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(ROOT, 'assets/aliments')
SIZE, MARGIN = 512, 36
AUTHOR = 'OpenAI / ChatGPT (génération assistée par IA, fournie par l\'utilisateur)'
STATUS = 'non_valide_visuellement'

ingredients = json.load(open(os.path.join(LIB, 'ingredients.json'), encoding='utf-8'))
manifest = json.load(open(os.path.join(LIB, 'manifest.json'), encoding='utf-8'))
by_id = {i['id']: i for i in ingredients}
man_by_id = {m['id']: m for m in manifest}

for arg in sys.argv[1:]:
    fid, path = arg.split('=', 1)
    if fid not in by_id:
        sys.exit(f'Identifiant inconnu : {fid}')
    im = Image.open(path).convert('RGBA')
    alpha = im.split()[3]
    if alpha.getextrema()[0] != 0:
        sys.exit(f'{fid} : pas de transparence, fond à détourer avant import')
    box = alpha.getbbox()
    if box is None:
        sys.exit(f'{fid} : image vide')
    im = im.crop(box)
    inner = SIZE - 2 * MARGIN
    scale = inner / max(im.size)
    im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
    canvas = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    canvas.alpha_composite(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    ing = by_id[fid]
    canvas.save(os.path.join(LIB, ing['image']), optimize=True)
    canvas.save(os.path.join(LIB, ing['webp']), quality=88, method=6)
    ing['qualityStatus'] = STATUS
    ing['sourceWidth'] = ing['sourceHeight'] = SIZE
    m = man_by_id[fid]
    m['author'], m['qualityStatus'] = AUTHOR, STATUS
    m['source'] = 'Bibliothèque Coin de Table, lot d\'illustrations ajouté'
    print('ok', fid)

json.dump(ingredients, open(os.path.join(LIB, 'ingredients.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump(manifest, open(os.path.join(LIB, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
