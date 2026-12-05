"""Build P2 stage boundaries for Tang 640/669 and Ming 1407.

Dependencies: shapely (pip install shapely).
Outputs:
  data/boundaries/tang-640.geojson
  data/boundaries/tang-669.geojson
  data/boundaries/tang-669-diff.geojson
  data/boundaries/ming-1407.geojson
  data/boundaries/ming-1407-diff.geojson
  .sessions/stage-fallbacks.json  (outline arrays for web/app.js)
"""
import json
from pathlib import Path
from shapely.geometry import shape, mapping, Polygon, MultiPolygon, GeometryCollection
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
B = ROOT / "data" / "boundaries"
S = ROOT / ".sessions"

def load(name):
    return json.loads((B / name).read_text(encoding="utf-8"))

def dump(name, obj):
    (B / name).write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

def poly_coords(geom, nd=2):
    if isinstance(geom, Polygon):
        return [[round(x, nd), round(y, nd)] for x, y in geom.exterior.coords]
    if isinstance(geom, MultiPolygon):
        return poly_coords(max(geom.geoms, key=lambda g: g.area), nd)
    if isinstance(geom, GeometryCollection):
        polys = [g for g in geom.geoms if isinstance(g, (Polygon, MultiPolygon))]
        if not polys:
            return []
        return poly_coords(max(polys, key=lambda g: g.area), nd)
    return []

def largest(geom):
    if isinstance(geom, MultiPolygon):
        return max(geom.geoms, key=lambda g: g.area)
    if isinstance(geom, GeometryCollection):
        polys = [g for g in geom.geoms if isinstance(g, (Polygon, MultiPolygon))]
        return max(polys, key=lambda g: g.area) if polys else geom
    return geom

def diff_feature(a, b, name):
    d = unary_union(a).difference(unary_union(b)).simplify(0.12).buffer(0)
    # 去掉布尔运算留下的零面积碎片，只留有实际面积的差值块。
    polys = [g for g in (d.geoms if hasattr(d, "geoms") else [d]) if g.area > 0.01]
    if polys:
        d = unary_union(polys)
    return {
        "type": "Feature",
        "properties": {"name": name, "kind": "stage-diff"},
        "geometry": mapping(d),
    }

# ---------- Tang ----------
tang = load("tang.geojson")
features = tang["features"]

# 640：十道核心 + 西州/伊州初设。安西四镇、北庭、安北、安东、室韦、松漠均未纳入。
core_names = {
    "关内·京畿道", "河北道", "河东道", "陇右道", "河南道",
    "江南东道", "江南西道", "剑南道", "岭南道",
}
core640 = [json.loads(json.dumps(f)) for f in features if f["properties"]["name"] in core_names]
nan_zhao = [json.loads(json.dumps(f)) for f in features if f["properties"]["name"] == "南诏"]
for f in nan_zhao:
    # 南诏是独立政权，不并进唐的实控轮廓；换成淡灰褐，避免读成唐的一个道。
    f["properties"]["fill"] = "#e7dcc7"
    f["properties"]["stroke"] = "#9b8a68"
    f["properties"]["label"] = "南诏"

xizhou = {
    "type": "Feature",
    "properties": {
        "name": "西州·伊州（安西都护府初设）",
        "label": "西州·伊州",
        "fill": "#d8b07a",
        "stroke": "#8a5a2b",
        "note": "640 年灭高昌，设西州、安西都护府；伊州在此前后归唐。安西四镇尚未全入。",
    },
    "geometry": {
        "type": "Polygon",
        "coordinates": [[
            [88.6, 42.2], [90.0, 43.0], [92.0, 43.4], [94.0, 43.2],
            [94.4, 41.0], [93.0, 40.8], [92.6, 41.4], [90.5, 41.5],
            [89.0, 41.6], [88.6, 42.2],
        ]],
    },
}
features640 = core640 + [xizhou] + nan_zhao
tang640 = {
    "meta": {
        "source": "据谭其骧《中国历史地图集·唐时期》与《旧唐书·地理志》示意简化",
        "license": "历史示意，仅用于儿童教育展示",
        "note": "贞观十四年（640）：灭高昌，安西都护府初设；安西四镇、北庭、安北、安东尚未纳入。非精确边界。",
        "stage": "640",
    },
    "type": "FeatureCollection",
    "features": features640,
}
dump("tang-640.geojson", tang640)

features669 = [json.loads(json.dumps(f)) for f in features]
for f in features669:
    if f["properties"]["name"] == "南诏":
        f["properties"]["fill"] = "#e7dcc7"
        f["properties"]["stroke"] = "#9b8a68"
        f["properties"]["label"] = "南诏"
tang669 = {
    "meta": {
        "source": "据谭其骧《中国历史地图集·唐时期》疆域轮廓手工简化",
        "license": "历史示意，仅用于儿童教育展示",
        "note": "总章二年（669）极盛示意：十道 + 安西/北庭/安北/安东四都护府 + 室韦·黑水靺鞨、松漠·饶乐羁縻州。非精确边界。",
        "stage": "669",
    },
    "type": "FeatureCollection",
    "features": features669,
}
dump("tang-669.geojson", tang669)

g640 = [shape(f["geometry"]) for f in features640 if f["properties"]["name"] != "南诏"]
g669 = [shape(f["geometry"]) for f in features669 if f["properties"]["name"] != "南诏"]
dump("tang-669-diff.geojson", {
    "meta": {"note": "640 → 669 新增疆域差值，朱红虚线叠在 669 图上", "stage": "669"},
    "type": "FeatureCollection",
    "features": [diff_feature(g669, g640, "640→669 新增")],
})

tang640_union = unary_union(g640 + [Polygon([
    [93.8, 40.8], [97.2, 41.0], [97.2, 41.4], [93.8, 41.2], [93.8, 40.8],
])])
tang640_outline = poly_coords(largest(tang640_union.simplify(0.22).buffer(0)))

# ---------- Ming ----------
ming = load("ming.geojson")
features_ming = [json.loads(json.dumps(f)) for f in ming["features"]]
jiaozhi = {
    "type": "Feature",
    "properties": {
        "name": "交趾布政使司",
        "label": "交趾",
        "fill": "#d8b07a",
        "stroke": "#8a5a2b",
        "note": "永乐五年（1407）设交趾布政使司，辖今越南北中部；宣德二年（1427）弃。",
    },
    "geometry": {
        "type": "Polygon",
        "coordinates": [[
            [102.2, 22.4], [103.3, 22.7], [104.6, 22.8], [106.0, 22.4],
            [107.2, 21.6], [107.8, 20.6], [107.2, 19.3], [106.2, 18.2],
            [105.0, 17.6], [103.8, 18.2], [102.8, 19.3], [102.2, 20.6], [102.2, 22.4],
        ]],
    },
}
features1407 = features_ming + [jiaozhi]
ming1407 = {
    "meta": {
        "source": "据《明史·地理志》与谭其骧《中国历史地图集·明时期》示意简化",
        "license": "历史示意，仅用于儿童教育展示",
        "note": "永乐五年（1407）：两京十三布政使司 + 辽东都司 + 交趾布政使司。奴儿干都司设于 1409，未并入此图。非精确边界。",
        "stage": "1407",
    },
    "type": "FeatureCollection",
    "features": features1407,
}
dump("ming-1407.geojson", ming1407)

g_base = [shape(f["geometry"]) for f in features_ming]
g_1407 = [shape(f["geometry"]) for f in features1407]
dump("ming-1407-diff.geojson", {
    "meta": {"note": "万历十六司 → 永乐五年新增交趾，朱红虚线叠在 1407 图上", "stage": "1407"},
    "type": "FeatureCollection",
    "features": [diff_feature(g_1407, g_base, "1407 新增交趾")],
})

ming1407_outline = poly_coords(largest(unary_union(g_1407).simplify(0.22).buffer(0)))

# ---------- fallback arrays for app.js ----------
S.mkdir(exist_ok=True)
(S / "stage-fallbacks.json").write_text(json.dumps({
    "tang-640": tang640_outline,
    "ming-1407": ming1407_outline,
}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

print("tang640 features", len(features640), "outline", len(tang640_outline))
print("tang669 features", len(features669))
print("ming1407 features", len(features1407), "outline", len(ming1407_outline))
for p in ["tang-640.geojson", "tang-669.geojson", "tang-669-diff.geojson", "ming-1407.geojson", "ming-1407-diff.geojson"]:
    print(p, (B / p).stat().st_size)
