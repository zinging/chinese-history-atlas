// 舆图事件年代审计：按 50 年分桶统计 244 条地图事件，输出空桶清单与按朝汇总。
// 用途：为「时间轴 / 年份游标」方案提供可复现基线；方案里的任何年代数字都应出自本脚本，禁止手算。
//
// 用法：node scripts/audit-map-data.mjs [--json]
//   --json  以 JSON 输出，便于测试断言（不含人类可读表）
//
// 口径说明：
//   · 明朝舆图事件在 data/events/map-events.json，其余各朝在 data/<dyn>/map-events.json
//   · 汉朝网站上是西汉 / 新莽 / 东汉三个节点，审计时合并为 han 一行，同时保留分段数据
//   · refDyn 非空的条目是「参见某朝」的引用条，计入总数但单独计数

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUCKET = 50; // 年

// 网站节点 → 数据目录（汉为三段）
const NODES = [
  { node: "xia", dirs: ["xia"] },
  { node: "shang", dirs: ["shang"] },
  { node: "zhou", dirs: ["zhou"] },
  { node: "qin", dirs: ["qin"] },
  { node: "han", dirs: ["xihan", "xin", "donghan"] },
  { node: "sanguo", dirs: ["sanguo"] },
  { node: "jin", dirs: ["jin"] },
  { node: "sui", dirs: ["sui"] },
  { node: "tang", dirs: ["tang"] },
  { node: "wudai", dirs: ["wudai"] },
  { node: "song", dirs: ["song"] },
  { node: "yuan", dirs: ["yuan"] },
  { node: "ming", dirs: ["ming"] },
  { node: "qing", dirs: ["qing"] },
];

// 与前端 yearNum 一致：只取字符串前缀的整数，农历纪年串（如「约前1600」）取不到则为 NaN
function yearNum(s) {
  const m = String(s ?? "").trim().match(/^(-?\d{1,4})/);
  return m ? parseInt(m[1], 10) : NaN;
}

function fileOf(dir) {
  return dir === "ming"
    ? join(ROOT, "data/events/map-events.json")
    : join(ROOT, "data", dir, "map-events.json");
}

function loadEvents(dir) {
  const f = fileOf(dir);
  if (!existsSync(f)) return { dir, missing: true, list: [] };
  const o = JSON.parse(readFileSync(f, "utf8"));
  return { dir, missing: false, list: o.events || o };
}

const perNode = [];
const buckets = new Map();
let total = 0;
let refs = 0;
let undated = 0;

for (const { node, dirs } of NODES) {
  const rows = dirs.map(loadEvents);
  let count = 0;
  const years = [];
  for (const r of rows) {
    for (const e of r.list) {
      total++;
      count++;
      if (e.refDyn) refs++;
      const y = yearNum(e.date);
      if (!Number.isFinite(y)) { undated++; continue; }
      years.push(y);
      const k = Math.floor(y / BUCKET) * BUCKET;
      buckets.set(k, (buckets.get(k) || 0) + 1);
    }
  }
  const seg = rows.map((r) => `${r.dir}${r.missing ? "(缺)" : `=${r.list.length}`}`).join("+");
  perNode.push({
    node,
    segs: seg,
    count,
    from: years.length ? Math.min(...years) : null,
    to: years.length ? Math.max(...years) : null,
  });
}

const keys = [...buckets.keys()].sort((a, b) => a - b);
const spanFrom = keys[0];
const spanTo = keys[keys.length - 1] + BUCKET - 1;
const bucketCount = Math.round((keys[keys.length - 1] - keys[0]) / BUCKET) + 1;
const holes = [];
for (let k = spanFrom; k <= keys[keys.length - 1]; k += BUCKET) {
  if (!buckets.has(k)) holes.push(k);
}

// 空桶按成因分组：判断办法是看该桶落在哪些节点的年份覆盖内
const groups = [
  { key: "shang-early", label: "早商·甲骨缺载", test: (k) => k >= -2000 && k < -1300 },
  { key: "shang-late", label: "晚商·王世推定", test: (k) => k >= -1300 && k < -1046 },
  { key: "zhou-west", label: "西周中段", test: (k) => k >= -1046 && k < -771 },
  { key: "chunqiu", label: "春秋战国", test: (k) => k >= -771 && k < -221 },
  { key: "han-late", label: "西汉末·新莽", test: (k) => k >= -100 && k <= 25 },
  { key: "nanbei", label: "南北朝断档（无朝代节点）", test: (k) => k >= 420 && k < 589 },
  { key: "yuan-late", label: "元末", test: (k) => k >= 1300 && k < 1352 },
];
const holeGroups = {};
for (const h of holes) {
  const g = groups.find((x) => x.test(h));
  const key = g ? g.key : "other";
  (holeGroups[key] = holeGroups[key] || []).push(h);
}

const result = {
  // 稳定字段：测试与方案文档都依赖这几个数
  total,
  refs,
  undated,
  span: { from: spanFrom, to: spanTo },
  bucketYears: BUCKET,
  bucketCount,
  holeCount: holes.length,
  holes,
  holeGroups,
  perNode,
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`舆图事件总数 ${total}（引用条 ${refs}，年份不可解析 ${undated}）`);
  console.log(`年代跨度 前${Math.abs(spanFrom)}—${spanTo}｜${BUCKET} 年一桶，共 ${bucketCount} 桶，空桶 ${holes.length}`);
  console.log("\n按节点：");
  for (const r of perNode) {
    console.log(`  ${r.node.padEnd(7)} ${String(r.count).padStart(3)} 条  ${r.from ?? "-"} ~ ${r.to ?? "-"}  (${r.segs})`);
  }
  console.log("\n空桶分组：");
  for (const g of groups) {
    const hs = holeGroups[g.key];
    if (hs && hs.length) console.log(`  ${g.label}: ${hs.length} 个 → ${hs.join(", ")}`);
  }
  if (holeGroups.other) console.log(`  未归类: ${holeGroups.other.length} 个 → ${holeGroups.other.join(", ")}`);
  console.log("\n空桶全表：", holes.join(", "));
}
