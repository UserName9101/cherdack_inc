#!/usr/bin/env python3
"""Готовит геометрию мира (Robinson projection) + сухопутные границы для Cherdak Inc."""
import json, math, collections

SRC = 'data/ne50m.geojson'
OUT = 'data/geo.json'

EXCLUDE = set("""ATA ATF SGS HMD PCN NIU COK WLF SPM MSR SHN IOT IOA NFK ATC KAS BLM MAF SXM AIA
TCA VGB VIR GGY JEY IMN ALD CYN ABW CUW CYM BMU GUM ASM MNP MSR VCT? """.split())
EXCLUDE.discard('VCT?')

# --- Robinson ---
TAB = [(0,1.0000,0.0000),(5,0.9986,0.0620),(10,0.9954,0.1240),(15,0.9900,0.1860),
       (20,0.9822,0.2480),(25,0.9730,0.3100),(30,0.9600,0.3720),(35,0.9427,0.4340),
       (40,0.9216,0.4958),(45,0.8962,0.5571),(50,0.8679,0.6176),(55,0.8350,0.6769),
       (60,0.7986,0.7346),(65,0.7597,0.7903),(70,0.7186,0.8435),(75,0.6732,0.8936),
       (80,0.6213,0.9394),(85,0.5722,0.9761),(90,0.5322,1.0000)]

def robinson(lon, lat):
    a = abs(lat)
    i = min(int(a // 5), 17)
    f = (a - TAB[i][0]) / 5.0
    X = TAB[i][1] + (TAB[i+1][1] - TAB[i][1]) * f
    Y = TAB[i][2] + (TAB[i+1][2] - TAB[i][2]) * f
    x = 0.8487 * X * math.radians(lon)
    y = 1.3523 * Y * (1 if lat >= 0 else -1)
    return x, y

# fit into 1000 x H canvas
RX = 0.8487 * math.pi          # half-width at equator
SCALE = 1000.0 / (2 * RX)
CX, CY = 500.0, 0.0

def proj(lon, lat):
    x, y = robinson(lon, lat)
    return (CX + x * SCALE, CY - y * SCALE)

def dp(pts, tol):
    """Douglas-Peucker"""
    if len(pts) < 3: return pts
    keep = [False]*len(pts); keep[0] = keep[-1] = True
    stack = [(0, len(pts)-1)]
    while stack:
        s, e = stack.pop()
        if e <= s+1: continue
        x1,y1 = pts[s]; x2,y2 = pts[e]
        dx, dy = x2-x1, y2-y1
        L = math.hypot(dx, dy)
        best, bi = -1, -1
        for i in range(s+1, e):
            px, py = pts[i]
            if L == 0: d = math.hypot(px-x1, py-y1)
            else: d = abs(dy*px - dx*py + x2*y1 - y2*x1)/L
            if d > best: best, bi = d, i
        if best > tol:
            keep[bi] = True
            stack.append((s, bi)); stack.append((bi, e))
    return [p for i,p in enumerate(pts) if keep[i]]

def ring_area(r):
    a = 0.0
    for i in range(len(r)):
        x1,y1 = r[i]; x2,y2 = r[(i+1) % len(r)]
        a += x1*y2 - x2*y1
    return abs(a)/2

def rings_of(geom):
    t = geom['type']; c = geom['coordinates']
    if t == 'Polygon': return [c[0]] + c[1:]
    out = []
    for poly in c:
        out.append(poly[0])
        out.extend(poly[1:])
    return out

def main():
    d = json.load(open(SRC))
    feats = []
    for f in d['features']:
        p = f['properties']
        a3 = p['ADM0_A3']
        if a3 in EXCLUDE: continue
        if (p['POP_EST'] or 0) < 40000 and a3 not in ('MCO','LIE','SMR','AND','VAT','NRU','TUV','PLW'):
            continue
        feats.append(f)

    # adjacency via shared vertices at full resolution
    vmap = collections.defaultdict(set)
    for f in feats:
        a3 = f['properties']['ADM0_A3']
        for r in rings_of(f['geometry']):
            for lon, lat in r:
                vmap[(round(lon,4), round(lat,4))].add(a3)
    shared = collections.Counter()
    for k, s in vmap.items():
        if len(s) > 1:
            s = sorted(s)
            for i in range(len(s)):
                for j in range(i+1, len(s)):
                    shared[(s[i], s[j])] += 1
    nb = collections.defaultdict(set)
    for (a,b), n in shared.items():
        if n >= 3:
            nb[a].add(b); nb[b].add(a)

    out = {}
    ymin, ymax = 1e9, -1e9
    for f in feats:
        p = f['properties']; a3 = p['ADM0_A3']
        rings = rings_of(f['geometry'])
        areas = sorted((ring_area(r) for r in rings), reverse=True)
        big = areas[0] if areas else 0
        # drop specks: keep rings >= 0.6% of country's largest ring, and >= 0.02 deg^2
        keep = []
        for r in rings:
            A = ring_area(r)
            if A < max(0.02, big*0.006) and A < big*0.05: continue
            if len(r) < 4: continue
            keep.append(r)
        if not keep: keep = [max(rings, key=ring_area)]
        tol = 0.10 if big > 30 else (0.06 if big > 3 else 0.03)
        parts = []
        for r in keep:
            s = dp(r, tol)
            if len(s) < 4: s = r[:4]
            pts = [proj(lon, lat) for lon, lat in s]
            for _, y in pts:
                ymin = min(ymin, y); ymax = max(ymax, y)
            seg = 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + 'Z'
            parts.append(seg)
        lx, ly = proj(p['LABEL_X'], p['LABEL_Y'])
        out[a3] = {
            'id': a3,
            'name': (p['NAME_RU'] or p['NAME']).replace('  ',' '),
            'cont': p['CONTINENT'],
            'sub': p['SUBREGION'],
            'pop': int(p['POP_EST']),
            'income': p['INCOME_GRP'][0] if p['INCOME_GRP'] else '5',
            'econ': p['ECONOMY'][0] if p['ECONOMY'] else '6',
            'gdp': p['GDP_MD'] or 0,
            'lon': round(p['LABEL_X'],2), 'lat': round(p['LABEL_Y'],2),
            'x': round(lx,1), 'y': round(ly,1),
            'area': round(big,2),
            'nb': sorted(nb[a3]),
            'd': ''.join(parts),
        }
    # normalize y so map starts at 0
    shift = -ymin + 6
    for c in out.values():
        c['y'] = round(c['y'] + shift, 1)
        dd = c['d']
        # shift path y
        def fix(m):
            return m.group(1) + ' ' + f'{float(m.group(2)) + shift:.1f}'
        import re
        c['d'] = re.sub(r'(-?\d+\.?\d*) (-?\d+\.?\d*)', lambda m: f'{m.group(1)} {float(m.group(2))+shift:.1f}', dd)
    H = round(ymax - ymin + 12, 1)
    json.dump({'h': H, 'w': 1000, 'countries': out}, open(OUT,'w'), ensure_ascii=False, separators=(',',':'))
    print('countries:', len(out), 'height:', H, 'bytes:', len(open(OUT,'rb').read()))
    for k in ('FRA','DEU','RUS','CHN','USA','IND','BRA','EGY','ZAF','THA','JPN','GBR','ITA','KAZ','POL'):
        if k in out: print(k, out[k]['name'], '->', out[k]['nb'])

main()
