// 年份索引构建：年份 → 朝代节点 / 在位帝王 / 该年事件。
// 输出 data/index/year-map.json —— 前端 ?year= 深链与 MCP inspect_year 都读它。
//
// 口径（与 docs/地图展示优化方案.md L1-4 一致）：
//   · nodes 为 15 个网站节点（汉拆西漢/新/東漢三段，合并为 han 展示）；节点区间按朝代纪年。
//   · gaps 为节点之间的真实空档（秦亡汉兴、新汉之际等），前端画断档带。
//   · emperors 收各朝 bundle + 明朝根目录，带 reign 与年号，供气泡与"某年在位者"。
//   · events 收帝王舆图 244 条 + 诗词 72 件 + 六学派 38 件，按年份索引。
//   · holes 为 50 年空桶（22 个），前端空段文案读它。
//
// 用法：node scripts/build-year-map.mjs [--stats]

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const rj = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));

// 年份解析：兼容 "-2070" / "815" / "约858" / "前299" / "约前138"（子项目里这四种写法都出现过）
function yearNum(s) {
  const t = String(s ?? "").trim();
  const m = t.match(/^(?:约)?(前)?(-?\d{1,4})/);
  if (!m) return null;
  const n = parseInt(m[2], 10);
  return m[1] ? -Math.abs(n) : n;
}

// 15 个网站节点与纪年区间（与前端 dynOrder 一致）
const NODES = [
  { n: "xia", label: "夏", f: -2070, t: -1600, dirs: ["xia"] },
  { n: "shang", label: "商", f: -1600, t: -1046, dirs: ["shang"] },
  { n: "zhou", label: "周", f: -1046, t: -256, dirs: ["zhou"] },
  { n: "qin", label: "秦", f: -221, t: -207, dirs: ["qin"] },
  { n: "han", label: "汉", f: -202, t: 220, dirs: ["xihan", "xin", "donghan"] },
  { n: "sanguo", label: "三国", f: 220, t: 280, dirs: ["sanguo"] },
  { n: "jin", label: "晋", f: 265, t: 420, dirs: ["jin"] },
  { n: "nanbeichao", label: "南北朝", f: 420, t: 581, dirs: ["nanbeichao"] },
  { n: "sui", label: "隋", f: 581, t: 618, dirs: ["sui"] },
  { n: "tang", label: "唐", f: 618, t: 907, dirs: ["tang"] },
  { n: "wudai", label: "五代", f: 907, t: 960, dirs: ["wudai"] },
  { n: "song", label: "宋", f: 960, t: 1279, dirs: ["song"] },
  { n: "yuan", label: "元", f: 1271, t: 1368, dirs: ["yuan"] },
  { n: "ming", label: "明", f: 1368, t: 1644, dirs: ["ming"] },
  { n: "qing", label: "清", f: 1644, t: 1912, dirs: ["qing"] },
];

// 节点间隙（自动算，特例补名）
const GAP_LABEL = {
  "-256:-221": "周秦之际",
  "-207:-202": "秦亡汉兴",
  "8:9": "西汉新莽之际",
  "23:25": "新汉之际",
  "618:618": null,
};
const gaps = [];
for (let i = 0; i < NODES.length - 1; i++) {
  const a = NODES[i];
  const b = NODES[i + 1];
  const f = a.t;
  const t = b.f;
  if (t - f > 1) {
    gaps.push({ f: f + 1, t, l: GAP_LABEL[`${f}:${t}`] || "过渡期" });
  }
}

// 帝王：各朝 bundle + 明朝根目录
const emperors = [];
for (const node of NODES) {
  for (const d of node.dirs) {
    const f = d === "ming" ? "data/emperors/index.json" : `data/${d}/emperors/bundle.json`;
    if (!existsSync(join(ROOT, f))) continue;
    const o = rj(f);
    const l = o.emperors || o;
    for (const e of l) {
      const from = yearNum(e.reign && e.reign.start);
      const to = yearNum(e.reign && e.reign.end);
      if (from == null || to == null) continue;
      emperors.push({
        i: e.id,
        n: e.name,
        o: node.n,
        f: from,
        t: to,
        e: (e.eraName || []).slice(0, 2),
      });
    }
  }
}
emperors.sort((a, b) => a.f - b.f);

// 事件：帝王舆图 + 诗词 + 六学派（m 为模块单字母：e 帝王 / s 诗词 / r 儒 / d 道 / f 佛 / l 理 / z 诸子）
const events = {};
const royalYears = {};
function add(year, rec) {
  if (year == null) return;
  (events[year] = events[year] || []).push(rec);
}
for (const node of NODES) {
  for (const d of node.dirs) {
    const f = d === "ming" ? "data/events/map-events.json" : `data/${d}/map-events.json`;
    if (!existsSync(join(ROOT, f))) continue;
    const o = rj(f);
    for (const e of o.events || o) {
      if (e.refDyn) continue;
      const y = yearNum(e.date);
      if (y == null) continue;
      royalYears[y] = true;
      add(y, { i: e.eventId || e.id, n: e.name, o: node.n, m: "e" });
    }
  }
}
for (const [tag, file] of [["s", "shiwen"], ["r", "rujia"], ["d", "daojia"], ["f", "foxue"], ["l", "lixue"], ["z", "zhuzi"]]) {
  const p = `data/${file}/index.json`;
  if (!existsSync(join(ROOT, p))) continue;
  const o = rj(p);
  for (const e of o.events || []) add(yearNum(e.date) ?? yearNum(e.year), { i: e.id, n: e.name, m: tag });
}

// 50 年空桶：holes 按帝王舆图单口径（与 audit-map-data.mjs 的 244/22 对齐），holes2 为含诗词学派后的实际空桶
const BUCKET = 50;
const bucket = {};
for (const y of Object.keys(royalYears)) {
  const k = Math.floor(Number(y) / BUCKET) * BUCKET;
    bucket[k] = (bucket[k] || 0) + 1;
}
const keys = Object.keys(bucket).map(Number).sort((a, b) => a - b);
const holes = [];
for (let k = keys[0]; k <= keys[keys.length - 1]; k += BUCKET) if (!bucket[k]) holes.push(k);
const bucketAll = {};
for (const y of Object.keys(events)) {
  const k = Math.floor(Number(y) / BUCKET) * BUCKET;
  bucketAll[k] = (bucketAll[k] || 0) + 1;
}
const holesAll = [];
for (let k = keys[0]; k <= keys[keys.length - 1]; k += BUCKET) if (!bucketAll[k]) holesAll.push(k);

// 事件压成 [id, 名称, 模块, 节点?] 四元组，省键名换体积（验收要求 ≤40KB）
const evPacked = {};
for (const y of Object.keys(events)) {
  evPacked[y] = events[y].map((e) => (e.o ? [e.i, e.n, e.m, e.o] : [e.i, e.n, e.m]));
}

// 空段文案数据（方案 L2-8/L2-9）：十五个空桶逐段给出成因、所属朝代与前后最近事件，
// 前端只按 k（成因类别）套模板，措辞改起来不用重建索引。
//   k=yin：夏商二代，王世年份本身是推定；k=sparse：载记稀疏的几十年；k=gap：落在无节点的断档里。
// 判据用 holesAll（并入诗词学派后仍为空），避免出现「文案写着无大事、下面却列出诗词事件」自相矛盾。
const allYears = Object.keys(events).map(Number).sort((a, b) => a - b);
const emptyNotes = holesAll.map((k) => {
  const mid = k + 25;
  const node = NODES.find((n) => n.f <= mid && n.t >= mid) || null;
  // 断档判定必须用「区间相交」，不能只比左端：450+49 也 ≥ 周秦之际的 -255，会误判成 -255~-221。
  const gap = gaps.find((g) => g.f <= k + 49 && g.t >= k) || null;
  const next = allYears.find((y) => y >= k + 50);
  const prev = [...allYears].reverse().find((y) => y <= k - 1);
  const kind = gap ? "gap" : (node && (node.n === "xia" || node.n === "shang") ? "yin" : "sparse");
  const note = { f: k, t: k + 49, k: kind, d: node ? node.label : null, p: prev ?? null, n: next ?? null };
  if (gap) { note.gf = gap.f; note.gt = gap.t; note.gl = gap.l; }
  return note;
});

const out = {
  v: "ymap1",
  generated: new Date().toISOString().slice(0, 10),
  note: "年份索引：events 按年份聚合，值为 [id, 名称, 模块, 节点?]，模块 e 帝王舆图 / s 诗词 / r 儒 / d 道 / f 佛 / l 理 / z 诸子。holes 按帝王舆图单口径（244 条 / 22 桶），holesAll 为并入诗词学派后的空桶。emptyNotes 为 holesAll 十五段的成因数据（f/t 起止年、k 成因、d 所属朝代、p/n 前后最近事件年、gf/gt/gl 断档起止）。",
  nodes: NODES.map((n) => ({ n: n.n, l: n.label, f: n.f, t: n.t })),
  gaps,
  emperors,
  events: evPacked,
  holes,
  holesAll,
  emptyNotes,
};

const target = join(ROOT, "data/index/year-map.json");
mkdirSync(dirname(target), { recursive: true });
const json = JSON.stringify(out);
writeFileSync(target, json, "utf8");

if (process.argv.includes("--stats")) {
const kb = (Buffer.byteLength(json) / 1024).toFixed(1);
const totalEvents = Object.values(events).reduce((a, b) => a + b.length, 0);
console.log(`节点 ${out.nodes.length}｜间隙 ${gaps.length}｜帝王 ${emperors.length}｜有事件的年份 ${Object.keys(events).length} 个共 ${totalEvents} 条｜空桶 ${holes.length}（并入诗词学派后 ${holesAll.length}）｜体积 ${kb}KB`);
console.log("间隙：", gaps.map((g) => `${g.f}~${g.t} ${g.l}`).join("；"));
const e815 = events["815"] || [];
const t815 = emperors.find((e) => e.o === "tang" && e.f <= 815 && e.t >= 815);
console.log("815 年：在位", t815 ? `${t815.n}（${t815.e.join("/")}）` : "未命中", "｜事件", e815.map((x) => `${x.n}[${x.m}]`).join("、") || "无");
const e1449 = events["1449"] || [];
const t1449 = emperors.find((e) => e.o === "ming" && e.f <= 1449 && e.t >= 1449);
console.log("1449 年：在位", t1449 ? `${t1449.n}（${t1449.e.join("/")}）` : "未命中", "｜事件", e1449.map((x) => `${x.n}[${x.m}]`).join("、") || "无");
}

