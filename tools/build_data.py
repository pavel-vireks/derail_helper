"""build/*.json -> site/data.js + site/map.jpg"""
import json, math, re, collections
from common import load
J = lambda n: json.load(open(f"build/{n}.json", encoding="utf8"))
T, W, L, LOC = J("tracks"), J("world"), J("locos"), J("loc")
ru = lambda k: (LOC.get(k) or [k, k])[1] or (LOC.get(k) or [k])[0]

tracks = []
for t in T["tracks"]:
    m = re.fullmatch(r"\[Y\]_\[(\w+)\]_\[(.+)\]", t["n"])
    yard = code = use = sub = None
    if m:
        yard = m[1]
        if m[2] != "--":
            p = m[2].split("-")
            if len(p) == 3: sub, use = p[0], p[2]; code = f"{p[0]}-{int(p[1])}-{p[2]}"
            else: code = m[2]; use = "P"; sub = ""
    tracks.append(dict(p=[[round(x, 1), round(y, 2), round(z, 1)] for x, y, z in t["pts"]], l=t["len"], a=t["a"], b=t["b"], ja=t["ja"], jb=t["jb"],
        **({"y": yard} if yard else {}), **({"c": code, "u": use, "s": sub, "g": t["n"]} if code else {}),
        **({"r": re.sub(r"^\[#\]\s*", "", t["n"]).replace(" M", "")} if "Road" in t["n"] else {})))

def along(ref, d):
    """точка в d метрах от указанного конца пути"""
    pts = T["tracks"][ref[0]]["pts"]; pts = pts if ref[1] else pts[::-1]
    for p, q in zip(pts, pts[1:]):
        s = math.dist(p, q)
        if s >= d: return [p[k]+(q[k]-p[k])*d/s for k in range(3)]
        d -= s
    return pts[-1]
junctions, amb = [], 0
for j in T["junctions"]:
    o, back = j["p"], along(j["inb"], 8)
    h = (o[0]-back[0], o[2]-back[2]); side = []
    for r in j["out"]:
        q = along(r, 18); v = (q[0]-o[0], q[2]-o[2])
        assert h[0]*v[0]+h[1]*v[1] > 0, ("ветка смотрит назад", j["name"])
        side.append(math.atan2(h[0]*v[1]-h[1]*v[0], h[0]*v[0]+h[1]*v[1]))   # >0 = левее (x восток, z север)
    if abs(side[0]-side[1]) < 0.01: amb += 1; print("неоднозначно", j["name"], side)
    junctions.append(dict(n=j["name"], p=[round(o[0], 1), round(o[2], 1)], i=j["inb"], o=j["out"], left=0 if side[0] > side[1] else 1))
turn = [dict(n=t["name"], t=t["track"], p=[round(t["p"][0], 1), round(t["p"][2], 1)], e=[[e["t"], int(e["first"])] for e in t["ends"] if e["t"] is not None]) for t in T["turntables"]]

byname = {t["n"]: i for i, t in enumerate(T["tracks"])}
def near(p):
    return min(W["stations"].values(), key=lambda s: (s["p"][0]-p[0])**2+(s["p"][2]-p[2])**2)["id"]
stations = {}
for y, s in W["stations"].items():
    stations[y] = dict(name=re.sub(r"\s+", " ", s["name"]), color=s["color"], p=[s["p"][0], s["p"][2]], load=[], spawn=[],
        cin=[[c["cargo"], c["st"]] for c in s["cargoIn"]], cout=[[c["cargo"], c["st"]] for c in s["cargoOut"]])
for w in W["warehouses"]:
    y = re.match(r"\[Y\]_\[(\w+)\]", w["track"])[1]; stations[y]["load"].append([byname[w["track"]], sorted(set(w["cargo"]))])
for s in W["spawners"]:
    y = re.match(r"\[Y\]_\[(\w+)\]", s["track"])[1]
    stations[y]["spawn"].append([byname[s["track"]], [g[0].replace("Loco", "").replace("S282A", "S282") for g in s["groups"]]])
poi = [dict(k="svc", p=[s["p"][0], s["p"][2]], y=near(s["p"])) for s in W["service"]]
poi += [dict(k="shop", p=[s["p"][0], s["p"][2]], y=near(s["p"])) for s in W["other"]["Shop"]]
print("service kinds", collections.Counter(s["path"].split("/")[-2] for s in W["service"]), "svc/station", collections.Counter(p["y"] for p in poi if p["k"] == "svc"))

cars = {c["id"]: c for c in W["cars"]}
IDS = {"DE2-480": "DE2", "DM3-540": "DM3", "DH4-670": "DH4", "DE6-860": "DE6", "S060-440": "S060", "S282-730A": "S282", "BE2-260": "BE2", "DM1U-150": "DM1U"}
CAR = {"S282": "LocoS282A", "BE2": "LocoMicroshunter"}
locos = []
for full, i in IDS.items():
    pg = L["pages"][full]; car = cars[CAR.get(i, "Loco"+i)]
    ton = [int(t[:-1]) for p, t, _ in pg if p.endswith("TonnageText")]
    scores = {}
    for k, (p, t, loc) in enumerate(pg):
        if loc and loc.startswith("vc/score/") and "Score" in pg[k-1][0] and pg[k-1][1].strip().isdigit(): scores[loc[9:]] = int(pg[k-1][1])
    tech = [[ru(l), ru(pg[k-1][2])] for k, (p, t, l) in enumerate(pg) if l and l.startswith("vc/techtype/") and pg[k-1][2]]
    m = {("full" if "MassFull" in p else "empty"): t for p, t, _ in pg if "/Mass/" in p}
    d = dict(id=i, full=full.rstrip("A"), ton=ton, scores=scores, tech=tech, mass=m, roles=[ru(l) for p, t, l in pg if l and l.startswith("vc/role/")])
    g = L["gears"].get("Loco"+i); e = L["engines"].get("Loco"+i)
    if g: d["gear"] = dict(r=car["r"], idle=e["idle"], max=e["max"], peak=max(e["curve"], key=lambda k: k[1])[0], boxes={k: [round(x, 3) for x in v["ratios"]] for k, v in g.items()}, shift=min(v["shiftRpm"] for v in g.values()))
    locos.append(d); print(json.dumps(d, ensure_ascii=False)[:1500])
SC = {k[9:]: v[1] or v[0] for k, v in LOC.items() if k.startswith("vc/score/")}
data = dict(tracks=tracks, junctions=junctions, turntables=turn, stations=stations, poi=poi, locos=locos, scoreNames=SC, size=16384)
s = "window.DV="+json.dumps(data, ensure_ascii=False, separators=(",", ":"))+";"
open("site/data.js", "w", encoding="utf8").write(s)
env = load("resources.assets")
for o in env.objects:
    if o.type.name == "Texture2D" and o.peek_name() == "WorldMap": im = o.read().image.convert("RGB"); im.save("site/map.jpg", quality=84)
print("ambiguous", amb, "data.js", len(s)//1024, "KB", "map", im.size, "uses", collections.Counter(t.get("u") for t in tracks))

# контроль совмещения карты с путями
from PIL import ImageDraw
d = ImageDraw.Draw(im)
for t in tracks: d.line([(p[0]/8, 2048-p[2]/8) for p in t["p"]], fill=(255, 0, 0))
im.crop((150, 800, 1050, 1500)).save("build/check.png")
