"""level521 + resources -> build/world.json: станции, погрузка, сервис, магазины, спавн локомотивов, русские названия."""
import json, struct, collections, sys
from common import load

class R:
    def __init__(s, b, p=0): s.b, s.p = b, p
    def i(s): v = struct.unpack_from("<i", s.b, s.p)[0]; s.p += 4; return v
    def f(s): v = struct.unpack_from("<f", s.b, s.p)[0]; s.p += 4; return v
    def align(s): s.p = (s.p+3) & ~3
    def s_(s):
        n = s.i(); assert 0 <= n < 200000, (n, s.p)
        v = s.b[s.p:s.p+n].decode("utf8", "replace"); s.p += n; s.align(); return v
    def pptr(s): f = s.i(); v = struct.unpack_from("<q", s.b, s.p)[0]; s.p += 8; return f, v
    def head(s): s.pptr(); s.i(); s.pptr(); return s.s_()

res = load("resources.assets")
RO = {o.path_id: o for o in res.objects if o.assets_file.name == "resources.assets"}
TERMS = {}
CARGO, LIV, CARTYPE, LICPRICE = {}, {}, {}, {}
for pid, o in RO.items():
    if o.type.name != "MonoBehaviour": continue
    h = o.parse_monobehaviour_head(); n = h.m_Script.read().m_ClassName
    if n == "LanguageSourceAsset":
        r = R(o.get_raw_data()); r.head()
        r.p = r.b.find(struct.pack("<i", 18)+b"meta_date_modified")-4
        cnt = r.i()
        for _ in range(cnt):
            k = r.s_(); r.i(); L = [r.s_() for _ in range(r.i())]
            nf = r.i(); r.p += nf; r.align()
            for _ in range(r.i()): r.s_()
            TERMS[k] = L
    elif n == "CargoType_v2": CARGO[pid] = o.read_typetree(check_read=False)
    elif n == "TrainCarLivery": LIV[pid] = o.read_typetree(check_read=False)
    elif n == "TrainCarType_v2": CARTYPE[pid] = o.read_typetree(check_read=False)
owc = TERMS["w3/owc"]
RU = next(i for i, x in enumerate(owc) if x and any(c in x for c in "ыэЫЭ") or x.startswith("Нефт") or "скважин" in x.lower())
print("terms", len(TERMS), "RU idx", RU, owc[RU], "|", [ (i,x) for i,x in enumerate(owc) if any('а'<=c<='я' for c in x)])
tr = lambda k: (TERMS.get(k) or [k]*99)[RU] or (TERMS.get(k) or [k])[0]
json.dump({k: [v[0], v[RU]] for k, v in TERMS.items()}, open("build/loc.json", "w", encoding="utf8"), ensure_ascii=False, indent=0)

LV = "level521"
env = load(LV)
objs = {o.path_id: o for o in env.objects if o.assets_file.name == LV}
TR, GO2TR, NAME, A = {}, {}, {}, collections.defaultdict(list)
WANT = {"StationController", "WarehouseMachineController", "PitStopStation", "StationLocoSpawner", "Shop", "GlobalShopController", "StationProceduralJobsRuleset",
        "StationFastTravelDestination", "GarageCarSpawner", "LocoResourceModule", "ScanItemCashRegisterModule", "JobValidator", "ShopInstantiator", "CashRegisterCareerManager", "TrainCarSpawner", "BedSleeping"}
seen = collections.Counter()
for pid, o in objs.items():
    t = o.type.name
    if t in ("Transform", "RectTransform"):
        d = o.read_typetree(); TR[pid] = d; GO2TR[d["m_GameObject"]["m_PathID"]] = pid
    elif t == "GameObject": NAME[pid] = o.peek_name()
    elif t == "MonoBehaviour":
        h = o.parse_monobehaviour_head(); n = h.m_Script.read().m_ClassName; seen[n] += 1
        if n in WANT: A[n].append((pid, h.m_GameObject.path_id, o))
def qrot(q, v):
    x, y, z, w = q["x"], q["y"], q["z"], q["w"]; a, b, c = v
    tx, ty, tz = 2*(y*c-z*b), 2*(z*a-x*c), 2*(x*b-y*a)
    return (a+w*tx+y*tz-z*ty, b+w*ty+z*tx-x*tz, c+w*tz+x*ty-y*tx)
def pos(go):
    v, t = (0, 0, 0), GO2TR[go]
    while t:
        d = TR[t]; s = d["m_LocalScale"]; v = qrot(d["m_LocalRotation"], (v[0]*s["x"], v[1]*s["y"], v[2]*s["z"])); p = d["m_LocalPosition"]
        v = (v[0]+p["x"], v[1]+p["y"], v[2]+p["z"]); t = d["m_Father"]["m_PathID"]
    return [round(x, 1) for x in v]
def path(go):
    r, t = [], GO2TR[go]
    while t: r.append(NAME[TR[t]["m_GameObject"]["m_PathID"]]); t = TR[t]["m_Father"]["m_PathID"]
    return "/".join(r[::-1])
tt = lambda o: o.read_typetree(check_read=False)

cargo_by_v1 = {c["v1"]: tr(c.get("localizationKeyFull") or c["localizationKey"]) for c in CARGO.values()}
st = {}; pid2yard = {}
for pid, go, o in A["StationController"]:
    r = R(o.get_raw_data()); r.head()
    name, typ, yard = r.s_(), r.s_(), r.s_(); col = [r.f() for _ in range(4)]; key = r.s_()
    lists = [[r.s_() for _ in range(r.i())] for _ in range(3)]
    st[yard] = dict(id=yard, name=tr(key), en=name, type=typ, key=key, color="#%02x%02x%02x" % tuple(round(c*255) for c in col[:3]),
                    p=pos(go), go=go, storage=lists[0], inp=lists[1], out=lists[2], warehouses=[], cargoIn=[], cargoOut=[])
    pid2yard[pid] = yard
go2yard = {s["go"]: y for y, s in st.items()}
for pid, go, o in A["StationProceduralJobsRuleset"]:
    d = tt(o); y = go2yard.get(go)
    for k, dst in (("inputCargoGroups", "cargoIn"), ("outputCargoGroups", "cargoOut")):
        for g in d[k]:
            st[y][dst].append(dict(cargo=[cargo_by_v1.get(c, str(c)) for c in g["cargoTypes"]], st=[pid2yard.get(s["m_PathID"]) for s in g["stations"]]))
wh = []
for pid, go, o in A["WarehouseMachineController"]:
    d = tt(o); wh.append(dict(track=d["warehouseTrackName"], p=pos(go), cargo=[cargo_by_v1.get(c, str(c)) for c in d["supportedCargoTypes"]]))
lname = lambda p: LIV[p["m_PathID"]]["id"]
spawn = []
for pid, go, o in A["StationLocoSpawner"]:
    d = tt(o); spawn.append(dict(track=d["locoSpawnTrackName"], groups=[[lname(l) for l in g["liveries"]] for g in d["locoTypeGroupsToSpawn"]], go=NAME[go]))
svc = [dict(p=pos(go), path=path(go)) for pid, go, o in A["PitStopStation"]]
other = {k: [dict(p=pos(go), path=path(go)) for pid, go, o in A[k]] for k in ("Shop", "ShopInstantiator", "GarageCarSpawner", "JobValidator", "BedSleeping", "StationFastTravelDestination")}
for s in st.values(): s.pop("go")
json.dump(dict(stations=st, warehouses=wh, spawners=spawn, service=svc, other=other,
    cars=[dict(id=c["id"], name=tr(c["localizationKey"]), mass=c["mass"], r=c["wheelRadius"]) for c in CARTYPE.values()]),
    open("build/world.json", "w", encoding="utf8"), ensure_ascii=False, indent=0)
for s in st.values(): print(s["id"], s["name"], s["en"], repr(s["type"]), s["color"], s["p"], len(s["storage"]), len(s["inp"]), len(s["out"]), "IN", [c["cargo"][:2] for c in s["cargoIn"]][:2])
for w in spawn: print(w)
print(len(svc), svc[:6]); print({k: (len(v), v[:2]) for k, v in other.items()})
print(sorted(k for k in seen if "hop" in k or "arage" in k or "Museum" in k))
