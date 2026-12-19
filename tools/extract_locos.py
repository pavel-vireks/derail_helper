"""resources.assets -> build/locos.json: видимые строки страниц внутриигрового каталога + параметры коробок передач."""
import json
from common import load
env = load("resources.assets")
objs = {o.path_id: o for o in env.objects if o.assets_file.name == "resources.assets"}
def walk(tr, out, path):
    go = tr.m_GameObject.read()
    if not go.m_IsActive: return
    p = path+"/"+go.m_Name; loc = t = None
    for c in go.m_Component:
        c = c.component
        if c.type.name == "MonoBehaviour":
            o = objs[c.path_id]; n = o.parse_monobehaviour_head().m_Script.read().m_ClassName
            if n == "TextMeshProUGUI": t = o.read_typetree(check_read=False).get("m_text")
            if n == "Localize": loc = o.read_typetree(check_read=False).get("key")
    if t is not None or loc: out.append([p, t, loc])
    for ch in tr.m_Children: walk(ch.read(), out, p)
pages, gears, engines = {}, {}, {}
def root(go):
    t = next(c.component.read() for c in go.m_Component if c.component.type.name == "Transform")
    while t.m_Father.path_id: t = t.m_Father.read()
    return t.m_GameObject.read().m_Name
for o in objs.values():
    if o.type.name == "GameObject":
        n = o.peek_name()
        if n and n.startswith("VCVehiclePage_"):
            tr = next(c.component.read() for c in o.read().m_Component if c.component.type.name in ("Transform", "RectTransform"))
            out = []
            for ch in tr.m_Children: walk(ch.read(), out, "")
            pages[n[14:]] = out
    elif o.type.name == "MonoBehaviour":
        h = o.parse_monobehaviour_head(); n = h.m_Script.read().m_ClassName
        if n in ("SmoothTransmissionDefinition", "DieselEngineDirectDefinition"):
            d = o.read_typetree(); r = root(h.m_GameObject.read())
            if n[0] == "S": gears.setdefault(r, {})[d["ID"]] = dict(ratios=d["gearRatios"], shiftRpm=d["powerShiftRpmThreshold"])
            else: engines[r] = dict(idle=d["engineRpmIdle"], max=d["engineRpmMax"], curve=[[k["time"], k["value"]] for k in d["rpmToPowerCurve"]["m_Curve"]], hot=d["overheatingThreshold"])
json.dump(dict(pages=pages, gears=gears, engines=engines), open("build/locos.json", "w", encoding="utf8"), ensure_ascii=False, indent=0)
print(list(pages), gears, engines)
