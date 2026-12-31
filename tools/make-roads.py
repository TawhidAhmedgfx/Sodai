"""Roads and place names of Bera for the satellite view, from OpenStreetMap (ODbL). Input: an Overpass answer with "out geom". python3 tools/make-roads.py osm.json"""
import json, math, sys
d = json.load(open(sys.argv[1]))['elements']; kind = {'trunk': 1, 'trunk_link': 1, 'primary': 1, 'secondary': 2, 'tertiary': 2, 'unclassified': 3, 'residential': 3, 'living_street': 3}
def thin(p, e=4e-5):
    if len(p) < 3: return p
    (a, b), (c, f) = p[0], p[-1]; l = math.hypot(c - a, f - b) or 1e-12
    k, m = max(((i, abs((c - a) * (b - y) - (a - x) * (f - b)) / l if l > 1e-9 else math.hypot(x - a, y - b)) for i, (x, y) in enumerate(p[1:-1], 1)), key=lambda t: t[1])
    return thin(p[:k + 1], e)[:-1] + thin(p[k:], e) if m > e else [p[0], p[-1]]
def enc(p):
    o = []; a = b = 0
    for x, y in p: x, y = round(x * 1e5), round(y * 1e5); o += [x - a, y - b]; a, b = x, y
    return o
roads = [[kind.get(e['tags']['highway'], 4)] + enc(thin([(g['lat'], g['lon']) for g in e['geometry']])) for e in d if e['type'] == 'way']
bn = lambda s: any('\u0980' <= c <= '\u09ff' for c in s); names = []
for e in d:
    t = e['tags']; n = t.get('name')
    if e['type'] != 'node' or not n: continue
    names.append([t.get('name:bn') or n, t.get('name:en') or (n if not bn(n) else ''), round(e['lat'], 5), round(e['lon'], 5), {'town': 1, 'suburb': 2, 'village': 2}.get(t.get('place'), 3)])
json.dump({'roads': sorted(roads), 'names': names}, open('src/lib/bera-map.json', 'w'), ensure_ascii=False, separators=(',', ':')); print(len(roads), 'roads', len(names), 'names')
