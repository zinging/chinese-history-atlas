#!/usr/bin/env node
/**
 * 格物图鉴「原理与工艺」档案校验（二版 3.4.3）。
 *
 * 首批覆盖 36 件核心器物（六大门类各 6 件），其余条目保持原卡面。
 * 每件档案固定六项：principle / making / usage / evolution / relics / source。
 */
import fs from "node:fs";

const ROOT = process.cwd();
const artifacts = JSON.parse(fs.readFileSync(`${ROOT}/data/gewu/artifacts.json`, "utf8"));
const index = JSON.parse(fs.readFileSync(`${ROOT}/data/gewu/index.json`, "utf8"));
const app = fs.readFileSync(`${ROOT}/web/guoxue/app.js`, "utf8");
const css = fs.readFileSync(`${ROOT}/web/guoxue/style.css`, "utf8");

const FIELDS = ["principle", "making", "usage", "evolution", "relics", "source"];
const LABELS = {
  principle: "结构与原理",
  making: "材料与工序",
  usage: "使用场景",
  evolution: "前后代变化",
  relics: "今日可见",
  source: "对应典籍章节",
};

let checks = 0;
const fails = [];
const ok = (cond, msg) => {
  checks += 1;
  if (!cond) fails.push(msg);
};

const categories = (index.categories || []).map((c) => c.name);
ok(categories.length === 6, `门类应为 6 个，实际 ${categories.length}`);

const profiled = artifacts.filter((a) => a.profile);
ok(profiled.length === 36, `首批核心器物应为 36 件，实际 ${profiled.length}`);
ok(artifacts.length === 94, `图鉴总数应保持 94 件，实际 ${artifacts.length}`);

const byCat = {};
const seen = new Set();
for (const a of profiled) {
  ok(!seen.has(a.name), `器物重名：${a.name}`);
  seen.add(a.name);
  byCat[a.cat] = (byCat[a.cat] || 0) + 1;
  const p = a.profile || {};

  ok(p && typeof p === "object" && !Array.isArray(p), `${a.name}：profile 应为对象`);
  const keys = Object.keys(p).sort();
  ok(JSON.stringify(keys) === JSON.stringify([...FIELDS].sort()),
    `${a.name}：profile 字段应恰为 ${FIELDS.join("/")}，实际 ${keys.join("/")}`);

  for (const field of FIELDS) {
    const text = String(p[field] || "").trim();
    const minLen = field === "source" ? 4 : 18;
    ok(text.length >= minLen, `${a.name}：${LABELS[field]}过短或为空（${text.length} 字）`);
    ok(!/待补|待写|TODO|占位/i.test(text), `${a.name}：${LABELS[field]}含占位文案`);
  }

  const chapter = String((a.sourceRef || {}).chapter || "").trim();
  const expectedSource = chapter && chapter !== "全书" ? `《${a.book}·${chapter}》` : `《${a.book}》`;
  ok(p.source === expectedSource, `${a.name}：source 应等于 ${expectedSource}，实际 ${p.source}`);

  // 六项之间不能互相抄袭成同一句话，避免批量填表式内容。
  const bodies = FIELDS.map((f) => String(p[f] || "").trim());
  ok(new Set(bodies).size === FIELDS.length, `${a.name}：profile 六项内容存在重复`);
}

for (const c of categories) {
  ok(byCat[c] === 6, `门类「${c}」首批应为 6 件，实际 ${byCat[c] || 0}`);
}
const totalCats = Object.keys(byCat).length;
ok(totalCats === 6, `首批档案应覆盖 6 个门类，实际 ${totalCats}`);

// 前端接入点：字段清单、入口按钮、详情层与样式缺一不可。
ok(app.includes("ARTIFACT_PROFILE_FIELDS"), "app.js 缺 ARTIFACT_PROFILE_FIELDS");
ok(app.includes("artifactProfileModalHtml") && app.includes("openArtifactProfile") && app.includes("closeArtifactProfile"),
  "app.js 缺原理与工艺详情层逻辑");
ok(app.includes("artifact-profile-open") && app.includes("data-artifact-profile"),
  "app.js 缺图鉴卡片的「原理与工艺」入口");
ok(app.includes("isGewu && a.profile"), "app.js 应只在格物页且有 profile 的条目显示入口");
ok(css.includes(".artifact-profile-open") && css.includes(".artifact-profile-modal") && css.includes(".ap-grid") && css.includes(".ap-sec-source"),
  "style.css 缺原理与工艺入口/详情层样式");
ok(css.includes("@media (max-width: 720px)") && css.includes(".ap-grid { grid-template-columns: 1fr; }"),
  "style.css 缺移动端单列适配");

if (fails.length) {
  console.error(`格物原理与工艺校验失败 ${fails.length} 项：`);
  for (const f of fails) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`格物原理与工艺校验通过：${checks} 项检查（36 件核心器物 / 6 门类 × 6 件 / 每件 6 项字段 / 其余 58 件保持原卡面）`);
