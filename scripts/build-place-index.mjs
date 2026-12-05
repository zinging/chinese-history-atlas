// 地名索引构建：把全站有真实经纬度的地点聚成一份可查索引。
// 输出 data/places/index.json —— 前端 ?place= 深链、MCP locate_place 都读它。
//
// 口径（与 docs/地图展示优化方案.md L1-2 一致）：
//   · base = 真实经纬度（real）。神话/演义的古图示意点无经纬度，单列 myth.route（只能回到路线，不可定位）。
//   · 同名合并：去「府/郡/县/城」后缀 → 名称归一；同键且经纬度差 < 0.6° 视为同地，否则记 key#2。
//   · 沿革链 CHAIN 只收有据的通说（长安→西安等），并把古名与今名归到同一 key。
//   · 体积预算 ≤120KB，超了再按朝代分片。
//
// 用法：node scripts/build-place-index.mjs [--stats]

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const rj = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));

// 网站节点 → 数据目录（汉拆三段）
const NODES = [
  ["xia", ["xia"]],
  ["shang", ["shang"]],
  ["zhou", ["zhou"]],
  ["qin", ["qin"]],
  ["han", ["xihan", "xin", "donghan"]],
  ["sanguo", ["sanguo"]],
  ["jin", ["jin"]],
  ["sui", ["sui"]],
  ["tang", ["tang"]],
  ["wudai", ["wudai"]],
  ["song", ["song"]],
  ["yuan", ["yuan"]],
  ["ming", ["ming"]],
  ["qing", ["qing"]],
];

// 有据的古今名沿革（通说，不含争议改属）；同表兼作合并别名表
const CHAIN = [
  ["长安", "西安"], ["镐京", "西安"], ["京兆", "西安"],
  ["汴梁", "开封"], ["汴京", "开封"], ["东京", "开封"], ["大梁", "开封"],
  ["临安", "杭州"], ["钱塘", "杭州"],
  ["大都", "北京"], ["燕京", "北京"], ["北平", "北京"], ["幽州", "北京"],
  ["金陵", "南京"], ["建康", "南京"], ["建邺", "南京"], ["江宁", "南京"], ["应天府", "南京"],
  ["江州", "九江"], ["浔阳", "九江"],
  ["广陵", "扬州"], ["姑苏", "苏州"], ["益州", "成都"],
  ["番禺", "广州"], ["刺桐", "泉州"], ["明州", "宁波"], ["会稽", "绍兴"], ["京口", "镇江"],
  ["洛邑", "洛阳"], ["东都", "洛阳"], ["神都", "洛阳"],
  ["郢都", "荆州"], ["郢", "荆州"], ["云梦", "荆州"],
  ["常安", "西安"],
  ["盛京", "沈阳"], ["奉天", "沈阳"],
];

const canon = new Map(); // 名 → 规范名（今名）
for (const [oldN, nowN] of CHAIN) canon.set(oldN, nowN);

const PROVS = ["内蒙古", "黑龙江", "陕西", "河南", "江苏", "四川", "浙江", "湖北", "江西", "山东", "山西", "河北", "湖南", "安徽", "福建", "广东", "广西", "云南", "贵州", "甘肃", "辽宁", "吉林", "新疆", "西藏", "青海", "宁夏", "海南", "北京", "上海", "天津", "重庆"];

function baseName(name) {
  return String(name || "").trim().replace(/[（(].*?[）)]/g, "").replace(/^(古|今)/, "");
}
function canonOf(s) {
  let n = baseName(s);
  if (canon.has(n)) n = canon.get(n);
  n = n.replace(/(府|郡|县|城)$/, "");
  return n;
}
function stripProv(s) {
  for (const p of PROVS) if (s.startsWith(p) && s.length > p.length) return s.slice(p.length);
  return s;
}
/**
 * 归一化键：候选 = 「古名·今名」的后段 / 原名 / modern 去省名，取最短者。
 * 这样「北宋汴京·今河南开封」「汴京」「河南开封」都落到同一个「开封」。
 */
function normKey(placeName, modern) {
  const cands = [];
  const pn = baseName(placeName);
  if (pn.includes("·")) cands.push(pn.split("·").pop());
  if (pn) cands.push(pn);
  const mo = baseName(modern);
  if (mo) cands.push(stripProv(mo));
  const norm = cands.map(canonOf).filter(Boolean);
  return norm.sort((a, b) => a.length - b.length)[0] || "未具名";
}
function yearNum(s) {
  const t = String(s ?? "").trim();
  // 国学板块的系年写「前522」，旧版只认阿拉伯数字，导致这些事件在索引里全没有年份，
  // 「一地千年」卡也就串不起来。这里补「前」与「公元前」；「前6世纪」这类约数不猜。
  let m = t.match(/^前(\d{1,4})\s*年?$/);
  if (m) return -parseInt(m[1], 10);
  m = t.match(/^公元前(\d{1,4})\s*年?$/);
  if (m) return -parseInt(m[1], 10);
  m = t.match(/^(-?\d{1,4})/);
  return m ? parseInt(m[1], 10) : null;
}

/** 收集记录：{ module, dynasty, year, id, name, modern, lat, lng } */
const rows = [];
const mythRows = [];

// 1) 帝王舆图事件
for (const [node, dirs] of NODES) {
  for (const d of dirs) {
    const f = d === "ming" ? "data/events/map-events.json" : `data/${d}/map-events.json`;
    if (!existsSync(join(ROOT, f))) continue;
    const o = rj(f);
    for (const e of o.events || o) {
      if (e.lat == null || e.lng == null) continue;
      if (e.refDyn) continue; // 引用条不重复入库
      rows.push({
        module: "emperors",
        dynasty: node,
        year: yearNum(e.date),
        id: e.eventId || e.id || "",
        name: e.name,
        placeName: (e.place && e.place.name) || e.name,
        modern: (e.place && e.place.modern) || "",
        lat: e.lat,
        lng: e.lng,
      });
    }
  }
}

// 2) 各板块 index.json（诗词 / 神话 / 六学派）
const MODULES = [
  ["shiwen", "data/shiwen/index.json"],
  ["myth", "data/myth/index.json"],
  ["rujia", "data/rujia/index.json"],
  ["daojia", "data/daojia/index.json"],
  ["foxue", "data/foxue/index.json"],
  ["lixue", "data/lixue/index.json"],
  ["zhuzi", "data/zhuzi/index.json"],
];

for (const [mod, file] of MODULES) {
  if (!existsSync(join(ROOT, file))) continue;
  const o = rj(file);
  // 2a 路线途经点
  for (const r of o.routes || []) {
    for (const p of r.points || []) {
      const nm = baseName(p.name);
      if (!nm) continue;
      if (p.lat == null || p.lng == null) {
        mythRows.push({ module: mod, route: r.id || r.name, name: nm, kind: "route" });
        continue;
      }
      rows.push({
        module: mod,
        dynasty: null,
        year: yearNum(p.year),
        id: r.id || "",
        name: nm,
        placeName: nm,
        modern: p.modern || "",
        lat: p.lat,
        lng: p.lng,
        note: p.event || "",
      });
    }
  }
  // 2b 板块事件（诗词生平事件、学派纪事）
  for (const e of o.events || []) {
    if (e.lat == null || e.lng == null) continue;
    rows.push({
      module: mod,
      dynasty: null,
      year: yearNum(e.date) ?? yearNum(e.year),
      id: e.id || "",
      name: e.name,
      placeName: (e.place && e.place.name) || e.name,
      modern: (e.place && e.place.modern) || "",
      lat: e.lat,
      lng: e.lng,
    });
  }
}

// 3) 地点故事
if (existsSync(join(ROOT, "data/places/places.json"))) {
  const o = rj("data/places/places.json");
  for (const p of o.places || o) {
    if (p.lat == null || p.lng == null) continue;
    rows.push({
      module: "story",
      dynasty: "ming",
      year: null,
      id: p.name,
      name: baseName(p.name),
      placeName: baseName(p.name),
      modern: p.modernName || "",
      lat: p.lat,
      lng: p.lng,
      note: p.story || p.note || "",
    });
  }
}

// 合并成地点
const places = new Map(); // key → place
function near(a, b) {
  return Math.abs(a.lat - b.lat) < 0.6 && Math.abs(a.lng - b.lng) < 0.6;
}
for (const r of rows) {
  const key0 = normKey(r.placeName || r.name, r.modern);
  let key = key0;
  let p = places.get(key);
  if (p && !near(p, r)) {
    // 同名异地：找已有后缀
    let i = 2;
    while (places.has(`${key0}#${i}`)) {
      const alt = places.get(`${key0}#${i}`);
      if (near(alt, r)) { p = alt; key = `${key0}#${i}`; break; }
      i++;
    }
    if (!p || !near(p, r)) { key = `${key0}#${i}`; p = undefined; }
  }
  if (!p) {
    p = { key, name: key0, modern: r.modern, lat: r.lat, lng: r.lng, names: [key0], recs: [] };
    places.set(key, p);
  }
  p.lat = (p.lat + r.lat) / 2;
  p.lng = (p.lng + r.lng) / 2;
  if (r.modern && !p.modern) p.modern = r.modern;
  if (r.modern && !p.names.includes(r.modern)) p.names.push(r.modern);
  // 别名只收地名（placeName / modern），事件名不算别名，避免「贬江州闻琵琶」被当地名
  if (r.placeName && r.placeName !== p.name && !p.names.includes(r.placeName)) p.names.push(r.placeName);
  p.recs.push({
    m: r.module,
    d: r.dynasty || undefined,
    y: r.year ?? undefined,
    i: r.id || undefined,
    n: r.name !== p.name ? r.name : undefined,
    o: r.note ? r.note.slice(0, 40) : undefined,
  });
}

// 收尾：去 undefined、同名异地可区分、按记录数排序
const OUT_CHAIN = CHAIN.map(([a, b]) => [a, b]);

// 同 key0 出现多组，说明同名异地（或源数据坐标有偏差）：其余组名后附今名，避免前端两个「开封」
const groupCount = new Map();
for (const p of places.values()) {
  const k0 = p.key.split("#")[0];
  groupCount.set(k0, (groupCount.get(k0) || 0) + 1);
}
const seen = new Map();
const mismatch = [];
const list = [...places.values()]
  .map((p) => {
    const k0 = p.key.split("#")[0];
    let name = p.name;
    if (groupCount.get(k0) > 1) {
      const idx = (seen.get(k0) || 0) + 1;
      seen.set(k0, idx);
      if (idx > 1) name = `${k0}（${p.modern || "另记"}）`;
      mismatch.push({ key: k0, name, at: [Math.round(p.lat * 100) / 100, Math.round(p.lng * 100) / 100], c: p.recs.length, modern: p.modern });
    }
    return {
      k: p.key,
      n: name,
      nm: p.names.filter((x) => x !== p.name),
      mo: p.modern || undefined,
      la: Math.round(p.lat * 1000) / 1000,
      lo: Math.round(p.lng * 1000) / 1000,
      c: p.recs.length,
      r: p.recs,
    };
  })
  .sort((a, b) => b.c - a.c);

const out = {
  v: "pindex1",
  generated: new Date().toISOString().slice(0, 10),
  note: "地名索引：real 层为真实经纬度，myth.route 为无坐标的示意点（只能回路线）。",
  chain: OUT_CHAIN,
  total: list.length,
  places: list,
  myth: mythRows.map((x) => ({ m: x.module, r: x.route, n: x.name })),
  mismatch,
};

const target = join(ROOT, "data/places/index.json");
mkdirSync(dirname(target), { recursive: true });
const json = JSON.stringify(out);
writeFileSync(target, json, "utf8");

if (process.argv.includes("--stats")) {
  const kb = (Buffer.byteLength(json) / 1024).toFixed(1);
  const byMod = {};
  for (const p of list) for (const r of p.r) byMod[r.m] = (byMod[r.m] || 0) + 1;
  console.log(`地点 ${list.length} 个，记录 ${rows.length + 0} 条，myth 示意点 ${mythRows.length} 个，体积 ${kb}KB`);
  console.log("按模块：", Object.entries(byMod).map(([k, v]) => `${k}=${v}`).join("  "));
  console.log("前 10：", list.slice(0, 10).map((p) => `${p.n}(${p.c})`).join("  "));
  const jz = list.find((p) => p.n === "九江" || p.nm.includes("江州"));
  console.log("江州/九江：", jz ? JSON.stringify(jz).slice(0, 400) : "未命中");
}
