"""Builds src/data/foods.json from the tempo-food-db dataset (CC-BY-4.0, mostly USDA SR Legacy).

Usage:  npm pack tempo-food-db@1.0.0 && tar xzf tempo-food-db-1.0.0.tgz
        python3 scripts/build-foods.py package/data/tempolife-foods.json
"""
import json
import sys

CATEGORIES = {
    'Liha ja linnuliha': 'Meat & poultry',
    'Köögivili': 'Vegetables',
    'Leivad ja pagarittooted': 'Breads & baked goods',
    'Valmistoidud': 'Prepared meals',
    'Puuviljad ja marjad': 'Fruits & berries',
    'Magustoidud ja küpsetised': 'Desserts & pastries',
    'Joogid': 'Drinks',
    'Piimatooted': 'Dairy',
    'Kaunviljad': 'Legumes',
    'Kala ja mereannid': 'Fish & seafood',
    'Rasvad ja õlid': 'Fats & oils',
    'Hommikusöögid': 'Breakfast',
    'Teravili ja pasta': 'Grains & pasta',
    'Pähklid ja seemned': 'Nuts & seeds',
    'Supid': 'Soups',
    'Snäkid ja suupisted': 'Snacks',
    'Kartulid ja mugulad': 'Potatoes',
    'Kastmed ja maitsed': 'Sauces & condiments',
    'Eesti toidud': 'Estonian dishes',
    'Vürtsid ja maitseained': 'Spices',
    'Munad': 'Eggs',
    'Salatid': 'Salads',
}

def r1(x):
    x = round(float(x or 0), 1)
    return int(x) if x == int(x) else x

src = json.load(open(sys.argv[1], encoding='utf-8'))
cats = list(dict.fromkeys(CATEGORIES.values()))
seen, rows = set(), []
for f in src:
    name = ' '.join(f['name'].split())
    key = name.lower()
    if key in seen or f['kcal_per_100g'] is None:
        continue
    seen.add(key)
    cat = cats.index(CATEGORIES.get(f['category'], 'Prepared meals'))
    rows.append([name, cat, r1(f['kcal_per_100g']), r1(f['protein_g']), r1(f['carbs_g']), r1(f['fat_g']), 1 if f['source'] else 0])

out = {'categories': cats, 'columns': ['name', 'category', 'kcal', 'protein', 'carbs', 'fat', 'usda'], 'foods': rows}
with open('src/data/foods.json', 'w', encoding='utf-8') as fh:
    json.dump(out, fh, ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'foods written')
