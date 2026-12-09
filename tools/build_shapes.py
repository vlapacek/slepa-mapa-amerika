"""Generuje shapes.js – tvary (plochy, křivky) jednotlivých položek kvízu z dat Natural Earth.

Použití: python tools/build_shapes.py <složka se staženými ne_*.json>
Potřebné soubory (https://github.com/nvkelso/natural-earth-vector/tree/master/geojson):
  ne_10m_geography_marine_polys, ne_10m_geography_regions_polys,
  ne_50m_rivers_lake_centerlines, ne_50m_lakes
"""
import json, math, os, sys

SRC = sys.argv[1] if len(sys.argv) > 1 else "."
OUT = os.path.join(os.path.dirname(__file__), "..", "shapes.js")

def load(name):
    with open(os.path.join(SRC, name + ".json"), encoding="utf8") as f:
        return json.load(f)["features"]

LAYERS = {
    "marine": load("ne_10m_geography_marine_polys"),
    "region": load("ne_10m_geography_regions_polys"),
    "river": load("ne_50m_rivers_lake_centerlines"),
    "lake": load("ne_50m_lakes"),
}

def fname(f):
    p = f["properties"]
    return p.get("name") or p.get("NAME") or ""

def coords_iter(c):
    if c and isinstance(c[0], (int, float)):
        yield c
    elif c:
        for x in c:
            yield from coords_iter(x)

# položka -> (vrstva, [názvy], tolerance km, volitelný filtr)
KORDILLERY = ["ROCKY MOUNTAINS", "COAST MOUNTAINS", "CASCADE RANGE", "SIERRA NEVADA", "COAST RANGES", "MACKENZIE MTS.",
              "SELWYN MTS.", "ALASKA RANGE", "BROOKS RANGE", "COLUMBIA MTS.", "GREAT BASIN", "COLORADO PLATEAU",
              "YUKON PLATEAU", "FRASER PLATEAU", "COLUMBIA PLAT.", "CHUGACH MTS.", "Wrangell Mts.", "Ogilvie Mts.",
              "Cassiar Mts.", "SIERRA MADRE OCCIDENTAL", "SIERRA MADRE ORIENTAL", "ALTI-PLANICIE MEXICANA"]
SPEC = {
    "o-sever": ("marine", ["Arctic Ocean"], 50),
    "o-tichy": ("marine", ["North Pacific Ocean", "South Pacific Ocean"], 50),
    "o-atlant": ("marine", ["North Atlantic Ocean", "South Atlantic Ocean"], 50),
    "o-jizni": ("marine", ["SOUTHERN OCEAN"], 50),
    "m-beaufort": ("marine", ["Beaufort Sea"], 50),
    "m-baffin": ("marine", ["Baffin Bay"], 50),
    "m-labrador": ("marine", ["Labrador Sea"], 50),
    "m-sargas": ("marine", ["Sargasso Sea"], 50),
    "m-karib": ("marine", ["Caribbean Sea"], 50),
    "z-hudson": ("marine", ["Hudson Bay"], 50),
    "z-vavrinec": ("marine", ["Gulf of Saint Lawrence"], 50),
    "z-mexicky": ("marine", ["Gulf of Mexico", "Bahía de Campeche"], 50),
    "z-aljassky": ("marine", ["Gulf of Alaska"], 50),
    "z-kalif": ("marine", ["Golfo de California"], 50),
    "z-laplata": ("marine", ["Río de la Plata"], 60),
    "p-hudson": ("marine", ["Hudson Strait"], 60),
    "p-drake": ("marine", ["Drake Passage"], 60),
    "p-panama": ("river", ["Panama Canal"], 80),
    "po-aljassky": ("region", ["ALASKA PENINSULA"], 60),
    "po-labrador": ("region", ["LABRADOR", "PÉNINSULE D’UNGAVA"], 60),
    "po-florida": ("region", ["FLORIDA"], 60),
    "po-yucatan": ("region", ["PEN. DE YUCATÁN"], 60),
    "po-kalif": ("region", ["BAJA CALIFORNIA"], 60),
    "os-baffin": ("region", ["BAFFIN ISLAND"], 50),
    "os-newfound": ("region", ["ISLAND OF NEWFOUNDLAND"], 50),
    "os-kuba": ("region", ["CUBA"], 50),
    "os-jamajka": ("region", ["Jamaica"], 60),
    "os-aleuty": ("region", ["ALEUTIAN ISLANDS"], 80),
    "os-ohnova": ("region", ["TIERRA DEL FUEGO"], 60),
    "os-galapagy": ("region", ["ARCHIPIÉLAGO DE COLÓN"], 100),
    "s-kordillery": ("region", KORDILLERY, 100),
    "s-appalace": ("region", ["APPALACHIAN MTS.", "Blue Ridge", "ALLEGHENY PLATEAU", "CUMBERLAND PLAT."], 100),
    "s-skalnate": ("region", ["ROCKY MOUNTAINS", "Front Range", "Wasatch Range", "Bitterroot Range", "Salmon River Mts."], 100),
    "s-missnizina": ("region", ["Mississippi Delta"], 200),
    "s-andy": ("region", ["ANDES", "CORDILLERA OCCIDENTAL", "CORDILLERA ORIENTAL", "CORDILLERA  REAL", "CORD. CENTRAL",
                          "CORD. OCCIDENTAL", "ALTIPLANO", "Cord. de Mérida"], 100),
    "s-brazvys": ("region", ["BRAZILIAN HIGHLANDS", "PLANALTO CENTRAL", "PLANALTO DO MATO GROSSO"], 100),
    "s-amaznizina": ("region", ["AMAZON BASIN", "SELVAS"], 100),
    "s-laplnizina": ("region", ["PAMPAS", "GRAN CHACO", "CHACO AUSTRAL", "CHACO BOREAL", "Entre Rios"], 100),
    "r-mississippi": ("river", ["Mississippi"], 80),
    "r-missouri": ("river", ["Missouri"], 80),
    "r-colorado": ("river", ["Colorado"], 80, lambda cx: cx < -100),
    "r-mackenzie": ("river", ["Mackenzie"], 80),
    "r-amazonka": ("river", ["Amazonas"], 80),
    "r-orinoko": ("river", ["Orinoco"], 80),
    "j-huron": ("lake", ["Lake Huron"], 40),
    "j-horejsi": ("lake", ["Lake Superior"], 40),
    "j-ontario": ("lake", ["Lake Ontario"], 40),
    "j-michigan": ("lake", ["Lake Michigan"], 40),
    "j-erie": ("lake", ["Lake Erie"], 40),
    "j-titicaca": ("lake", ["Lago Titicaca"], 60),
    # verze 2
    "x-jamesuv": ("marine", ["James Bay"], 50),
    "x-fundy": ("marine", ["Bay of Fundy"], 50),
    "x-chesapeake": ("marine", ["Chesapeake Bay"], 50),
    "x-davis": ("marine", ["Davis Strait"], 60),
    "x-floridapr": ("marine", ["Straits of Florida"], 60),
    "x-yucatanpr": ("marine", ["Yucatan Channel"], 60),
    "x-tehuantepec": ("region", ["Istmo de Tehuantepec"], 80),
    "x-gronsko": ("region", ["GREENLAND"], 50),
    "x-ellesmere": ("region", ["ELLESMERE  ISLAND"], 50),
    "x-victoria": ("region", ["VICTORIA ISLAND"], 50),
    "x-arktic": ("region", ["ARCTIC ARCHIPELAGO"], 80),
    "x-vancouver": ("region", ["Vancouver Island"], 50),
    "x-kodiak": ("region", ["Kodiak Island"], 50),
    "x-bahamy": ("region", ["BAHAMA ISLANDS"], 80),
    "x-hispaniola": ("region", ["HISPANIOLA"], 50),
    "x-portoriko": ("region", ["Puerto Rico"], 60),
    "x-maleantily": ("region", ["LESSER ANTILLES"], 80),
    "x-brooks": ("region", ["BROOKS RANGE"], 80),
    "x-sierranev": ("region", ["SIERRA NEVADA"], 80),
    "x-velkapanev": ("region", ["GREAT BASIN"], 80),
    "x-grandcanyon": ("region", ["Grand Canyon"], 60),
    "x-planiny": ("region", ["GREAT PLAINS"], 80),
    "x-stit": ("region", ["CANADIAN SHIELD", "Superior Upland"], 80),
    "x-mexvys": ("region", ["ALTI-PLANICIE MEXICANA"], 80),
    "x-yukon": ("river", ["Yukon"], 80),
    "x-vavrinec": ("river", ["St. Lawrence"], 80),
    "x-riogrande": ("river", ["Rio Grande"], 80),
    "x-ohio": ("river", ["Ohio"], 80),
    "x-columbia": ("river", ["Columbia"], 80),
    "x-nelson": ("river", ["Nelson"], 80),
    "x-medvedi": ("lake", ["Great Bear Lake"], 50),
    "x-otroci": ("lake", ["Great Slave Lake"], 50),
    "x-winnipeg": ("lake", ["Lake Winnipeg"], 50),
    "x-solne": ("lake", ["Great Salt Lake"], 50),
    "x-nikaragua": ("lake", ["Lago de Nicaragua"], 50),
}

# Ručně obkreslená Mississippská nížina (údolí dolní Mississippi)
EXTRA_POLY = {
    "s-missnizina": [[-89.2, 37.3], [-88.8, 36.6], [-89.6, 35.0], [-90.4, 33.0], [-90.6, 31.0], [-89.6, 30.4],
                     [-89.0, 29.0], [-91.6, 29.3], [-92.4, 30.6], [-91.9, 32.5], [-91.3, 34.5], [-90.8, 36.3],
                     [-90.3, 37.2], [-89.2, 37.3]],
}

# Ručně nakreslené náhrady za nevhodné/neúplné tvary z Natural Earth: item -> (druh, souřadnice)
REPLACE = {
    "p-drake": ("area", [[-68.0, -56.0], [-64.0, -54.8], [-58.0, -57.0], [-56.0, -61.0], [-58.0, -63.2],
                         [-64.0, -64.0], [-69.0, -60.0], [-68.0, -56.0]]),
    "z-aljassky": ("area", [[-154.0, 57.0], [-152.0, 59.5], [-148.0, 60.8], [-144.0, 60.2], [-139.0, 59.5],
                            [-136.0, 58.0], [-134.0, 55.0], [-142.0, 53.0], [-152.0, 54.0], [-156.0, 55.5],
                            [-154.0, 57.0]]),
    "po-labrador": ("area", [[-79.0, 51.5], [-78.5, 55.0], [-77.0, 58.0], [-78.0, 60.5], [-74.0, 62.3],
                             [-70.0, 61.0], [-65.0, 60.5], [-64.5, 58.5], [-61.5, 56.0], [-57.0, 53.5],
                             [-55.7, 52.0], [-57.0, 51.4], [-60.0, 50.2], [-64.0, 50.2], [-67.0, 49.3],
                             [-69.0, 48.2], [-72.0, 48.0], [-76.0, 50.0], [-79.0, 51.5]]),
    "x-yucatanpr": ("line", [[-86.8, 21.55], [-84.95, 21.87]]),
    "x-vavrinec": ("line", [[-76.4, 44.1], [-75.6, 44.6], [-74.5, 45.2], [-73.5, 45.6], [-72.5, 46.3],
                            [-71.2, 46.8], [-70.2, 47.4], [-69.0, 48.3], [-67.5, 49.2]]),
}

def thin(ring, min_deg, closed):
    out = [ring[0]]
    for p in ring[1:-1]:
        if abs(p[0] - out[-1][0]) + abs(p[1] - out[-1][1]) >= min_deg:
            out.append(p)
    out.append(ring[-1])
    if closed and len(out) < 4:
        return ring if len(ring) >= 4 else None
    return [[round(x, 3), round(y, 3)] for x, y in out]

def signed_area(r):
    return sum(r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1] for i in range(len(r) - 1)) / 2

def orient(poly):
    # d3 (sférická geometrie) chce vnější kruh po směru hodinových ručiček
    res = []
    for i, r in enumerate(poly):
        a = signed_area(r)
        if (i == 0 and a > 0) or (i > 0 and a < 0):
            r = r[::-1]
        res.append(r)
    return res

def to_parts(geom, min_deg):
    t, c = geom["type"], geom["coordinates"]
    if t == "Polygon":
        polys = [c]
    elif t == "MultiPolygon":
        polys = c
    elif t == "LineString":
        return "line", [thin(c, min_deg, False)]
    elif t == "MultiLineString":
        return "line", [thin(l, min_deg, False) for l in c if len(l) > 1]
    else:
        raise ValueError(t)
    out = []
    for p in polys:
        rings = [thin(r, min_deg, True) for r in p]
        if rings[0]:
            out.append(orient([r for r in rings if r]))
    return "area", out

def bbox_size(geom):
    xs = [p[0] for p in coords_iter(geom["coordinates"])]
    ys = [p[1] for p in coords_iter(geom["coordinates"])]
    return max(max(xs) - min(xs), max(ys) - min(ys))

shapes = {}
for item, spec in SPEC.items():
    layer, names, tol = spec[:3]
    flt = spec[3] if len(spec) > 3 else None
    kind, parts, found = None, [], set()
    for f in LAYERS[layer]:
        n = fname(f)
        if n not in names or not f["geometry"]:
            continue
        g = f["geometry"]
        pts = list(coords_iter(g["coordinates"]))
        cx = sum(p[0] for p in pts) / len(pts)
        if not any(p[0] < -25 or p[0] > 165 for p in pts):
            continue
        if flt and not flt(cx):
            continue
        size = bbox_size(g)
        min_deg = 0.4 if size > 40 else 0.15 if size > 10 else 0.04 if size > 2 else 0.01
        k, ps = to_parts(g, min_deg)
        kind = k
        parts.extend(ps)
        found.add(n)
    if item in EXTRA_POLY:
        kind = "area"
        parts.append(orient([EXTRA_POLY[item]]))
        found.update(names)
    if item in REPLACE:
        kind, c = REPLACE[item]
        parts = [orient([c])] if kind == "area" else [c]
        found.update(names)
    missing = set(names) - found
    if missing:
        print("CHYBÍ", item, missing)
    if not parts:
        continue
    geom = {"type": "MultiPolygon", "coordinates": parts} if kind == "area" else {"type": "MultiLineString", "coordinates": parts}
    shapes[item] = {"kind": kind, "tol": tol, "geom": geom}

with open(OUT, "w", encoding="utf8") as f:
    f.write("// Vygenerováno skriptem tools/build_shapes.py z dat Natural Earth (public domain)\n")
    f.write("window.SHAPES=" + json.dumps(shapes, separators=(",", ":"), ensure_ascii=False) + ";\n")
print("položek:", len(shapes), "velikost:", os.path.getsize(OUT))
