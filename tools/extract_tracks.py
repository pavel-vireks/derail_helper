"""level520 (railway_w3) -> build/tracks.json: геометрия, связи путей, стрелки, круги."""
import json, math, os, collections
from common import load

LV = "level520"
env = load(LV)
objs = {o.path_id: o for o in env.objects if o.assets_file.name == LV}
TR, GO2TR, GONAME, MB = {}, {}, {}, collections.defaultdict(dict)
for pid, o in objs.items():
    t = o.type.name
    if t == "Transform":
        d = o.read_typetree()
        TR[pid] = d
        GO2TR[d["m_GameObject"]["m_PathID"]] = pid
    elif t == "GameObject":
        GONAME[pid] = o.peek_name()
    elif t == "MonoBehaviour":
        n = o.parse_monobehaviour_head().m_Script.read().m_ClassName
        if n in ("RailTrack", "BezierCurve", "BezierPoint", "Junction", "TurntableRailTrack", "TurntableOutgoingTrack"):
            MB[n][pid] = o.read_typetree(check_read=False)

def qrot(q, v):
    x, y, z, w = q; a, b, c = v
    tx, ty, tz = 2*(y*c-z*b), 2*(z*a-x*c), 2*(x*b-y*a)
    return (a+w*tx+y*tz-z*ty, b+w*ty+z*tx-x*tz, c+w*tz+x*ty-y*tx)
V = lambda d: (d["x"], d["y"], d["z"])
def to_world(trpid, v):
    while trpid:
        t = TR[trpid]; s, q, p = V(t["m_LocalScale"]), t["m_LocalRotation"], V(t["m_LocalPosition"])
        v = qrot((q["x"], q["y"], q["z"], q["w"]), (v[0]*s[0], v[1]*s[1], v[2]*s[2]))
        v = (v[0]+p[0], v[1]+p[1], v[2]+p[2])
        trpid = t["m_Father"]["m_PathID"]
    return v
def go_path(go):
    r, t = [], GO2TR[go]
    while t:
        r.append(GONAME[TR[t]["m_GameObject"]["m_PathID"]]); t = TR[t]["m_Father"]["m_PathID"]
    return r[::-1]

go2curve = {c["m_GameObject"]["m_PathID"]: c for c in MB["BezierCurve"].values()}
ids = {pid: i for i, pid in enumerate(sorted(MB["RailTrack"]))}
jids = {pid: i for i, pid in enumerate(sorted(MB["Junction"]))}
ref = lambda b: [ids[b["track"]["m_PathID"]], 1 if b["first"] else 0] if b["track"]["m_PathID"] in ids else None

tracks = []
for pid, i in ids.items():
    t = MB["RailTrack"][pid]; go = t["m_GameObject"]["m_PathID"]; c = go2curve[go]
    P = []
    for r in c["points"]:
        b = MB["BezierPoint"][r["m_PathID"]]; tr = GO2TR[b["m_GameObject"]["m_PathID"]]
        P.append((to_world(tr, V(b["_handle1"])), to_world(tr, (0, 0, 0)), to_world(tr, V(b["_handle2"]))))
    pts = [P[0][1]]
    for a, b in zip(P, P[1:]):
        c0, c1, c2, c3 = a[1], a[2], b[0], b[1]
        n = max(2, min(400, math.ceil(math.dist(c0, c3)/10)))
        for k in range(1, n+1):
            u = k/n; v = 1-u
            pts.append(tuple(v*v*v*c0[j]+3*v*v*u*c1[j]+3*v*u*u*c2[j]+u*u*u*c3[j] for j in range(3)))
    L = sum(math.dist(p, q) for p, q in zip(pts, pts[1:]))
    tracks.append(dict(id=i, n=GONAME[go], path="/".join(go_path(go)[:-1]), len=round(L, 1),
        pts=[[round(x, 2) for x in p] for p in pts],
        a=ref(t["inBranch"]), b=ref(t["outBranch"]),
        ja=jids.get(t["inJunction"]["m_PathID"]), jb=jids.get(t["outJunction"]["m_PathID"])))
junctions = []
for pid, i in jids.items():
    j = MB["Junction"][pid]; d = j["junctionData"]
    junctions.append(dict(id=i, name=d["junctionIdLong"], num=d["junctionId"],
        p=[round(x, 2) for x in to_world(GO2TR[j["m_GameObject"]["m_PathID"]], (0, 0, 0))],
        inb=ref(j["inBranch"]), out=[ref(b) for b in j["outBranches"]],
        sel=j["selectedBranch"], dsel=j["defaultSelectedBranch"], hidden=d["excludeFromJunctionMap"]))
turn = []
go2track = {t["m_GameObject"]["m_PathID"]: ids[p] for p, t in MB["RailTrack"].items()}
for pid, t in MB["TurntableRailTrack"].items():
    go = t["m_GameObject"]["m_PathID"]
    turn.append(dict(name=t["uniqueID"], track=go2track.get(go), p=[round(x, 2) for x in to_world(GO2TR[go], (0, 0, 0))],
        ends=[dict(t=ids.get(e["track"]["m_PathID"]), first=e["isFirst"], angle=round(e["angle"], 1)) for e in t["trackEnds"]]))
os.makedirs("build", exist_ok=True)
json.dump(dict(tracks=tracks, junctions=junctions, turntables=turn), open("build/tracks.json", "w", encoding="utf8"), ensure_ascii=False)

# --- самопроверка: стыки должны сходиться в пространстве
def end(i, first): return tracks[i]["pts"][0 if first else -1]
bad = collections.Counter(); worst = []
for t in tracks:
    for side, first in (("a", 1), ("b", 0)):
        if t[side]:
            g = math.dist(end(t["id"], first), end(*t[side])); bad["link_ok" if g < 1.5 else "link_GAP"] += 1
            if g >= 1.5: worst.append((round(g, 1), t["id"], t["n"], side, t[side], tracks[t[side][0]]["n"]))
        elif t["j"+side] is None: bad["dead_end"] += 1
        else: bad["junction_end"] += 1
for j in junctions:
    for r in [j["inb"]]+j["out"]:
        if r is None: bad["jnull"] += 1; continue
        g = math.dist(j["p"], end(*r)); bad["j_ok" if g < 1.5 else "j_GAP"] += 1
        if g >= 1.5: worst.append((round(g, 1), j["name"], r))
print(dict(bad), "total km", round(sum(t["len"] for t in tracks)/1000, 1), "turntables", len(turn))
print(sorted(worst, key=str)[:15])
xs = [p[0] for t in tracks for p in t["pts"]]; ys=[p[1] for t in tracks for p in t["pts"]]; zs = [p[2] for t in tracks for p in t["pts"]]
print("x", min(xs), max(xs), "y", min(ys), max(ys), "z", min(zs), max(zs))
print(collections.Counter(len(j["out"]) for j in junctions), collections.Counter(j["sel"] for j in junctions), collections.Counter(j["dsel"] for j in junctions))
print(junctions[0], [ (k, v) for k, v in tracks[5].items() if k != "pts"])
