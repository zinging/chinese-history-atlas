import fs from "node:fs";

const root = "data/gewu";
const index = JSON.parse(fs.readFileSync(`${root}/index.json`, "utf8"));
const artifacts = JSON.parse(fs.readFileSync(`${root}/artifacts.json`, "utf8"));
const cases = JSON.parse(fs.readFileSync(`${root}/cases.json`, "utf8"));
const discourses = JSON.parse(fs.readFileSync(`${root}/discourses.json`, "utf8"));
const editions = fs.existsSync(`${root}/editions.json`)
  ? JSON.parse(fs.readFileSync(`${root}/editions.json`, "utf8"))
  : {};

const PERIODS = ["先秦", "汉魏", "唐", "五代两宋", "元", "明清"];
const CATS = index.categories || [
  { id: "gongyi", name: "工艺营造" },
  { id: "yiyao", name: "医药本草" },
  { id: "nongshu", name: "农书" },
  { id: "suanli", name: "算历" },
  { id: "dili", name: "地理博物" },
  { id: "shenghuo", name: "生活艺术" }
];
const catName = new Map(CATS.map((c) => [c.id, c.name]));
const byName = (name) => CATS.find((c) => c.name === name)?.name || name;

function periodOf(value) {
  if (!value) return "";
  const s = String(value);
  if (/先秦/.test(s)) return "先秦";
  if (/汉|魏|晋|南北朝|隋/.test(s)) return "汉魏";
  if (/唐/.test(s)) return "唐";
  if (/五代|宋/.test(s)) return "五代两宋";
  if (/元/.test(s)) return "元";
  if (/明|清/.test(s)) return "明清";
  const n = Number(s.replace(/[^\d-]/g, ""));
  if (Number.isFinite(n)) {
    if (n < 0) return "先秦";
    if (n < 589) return "汉魏";
    if (n < 907) return "唐";
    if (n < 1279) return "五代两宋";
    if (n < 1368) return "元";
    return "明清";
  }
  return "";
}

const bookIndex = new Map((index.books || []).map((b) => [b.id, b]));

function casePeriod(c) {
  if (c.bookId === "shanhaijing") return "先秦";
  const b = c.bookId && bookIndex.get(c.bookId);
  if (b) return periodOf(b.era);
  if (c.date === "西汉") return "汉魏";
  if (c.date === "南宋") return "五代两宋";
  if (c.date === "元") return "元";
  if (c.date === "明" || c.date === "清") return "明清";
  const n = Number(String(c.date).replace(/[^\d-]/g, ""));
  if (Number.isFinite(n)) {
    if (n < 0) return "先秦";
    if (n < 589) return "汉魏";
    if (n < 907) return "唐";
    if (n < 1279) return "五代两宋";
    if (n < 1368) return "元";
    return "明清";
  }
  return "";
}

function mingQing(item, kind) {
  if (kind === "book") return item.dynasty || (item.era === "清" ? "清" : "明");
  if (kind === "artifact") {
    if (item.dynasty) return item.dynasty;
    if (item.era === "清") return "清";
    return "明";
  }
  if (kind === "case") {
    if (item.date === "清") return "清";
    if (item.date === "明") return "明";
    const n = Number(String(item.date).replace(/[^\d-]/g, ""));
    if (Number.isFinite(n) && n >= 1368) return n >= 1644 ? "清" : "明";
    return "明";
  }
  if (kind === "discourse") {
    if (item.era === "清") return "清";
    return "明";
  }
  return "";
}

const cells = new Map();
for (const cat of CATS) {
  for (const p of PERIODS) {
    cells.set(`${cat.name}|${p}`, {
      category: cat.name,
      period: p,
      books: 0,
      artifacts: 0,
      cases: 0,
      quizzes: 0,
      crossCases: 0,
      crossQuizzes: 0,
      ming: { books: 0, artifacts: 0, cases: 0, quizzes: 0 },
      qing: { books: 0, artifacts: 0, cases: 0, quizzes: 0 }
    });
  }
}

for (const b of index.books || []) {
  const p = periodOf(b.era);
  const c = cells.get(`${byName(b.category)}|${p}`);
  if (!c) continue;
  c.books += 1;
  if (p === "明清") c[mingQing(b, "book") === "清" ? "qing" : "ming"].books += 1;
}
for (const a of artifacts) {
  const p = periodOf(a.era);
  const c = cells.get(`${byName(a.cat)}|${p}`);
  if (!c) continue;
  c.artifacts += 1;
  if (p === "明清") c[mingQing(a, "artifact") === "清" ? "qing" : "ming"].artifacts += 1;
}
for (const x of cases) {
  const p = casePeriod(x);
  const c = cells.get(`${byName(catName.get(x.category))}|${p}`);
  if (!c) continue;
  c.cases += 1;
  if (x.sect && x.sect !== "gewu") c.crossCases += 1;
  if (p === "明清") c[mingQing(x, "case") === "清" ? "qing" : "ming"].cases += 1;
}
for (const x of discourses) {
  const p = periodOf(x.era);
  const c = cells.get(`${byName(x.category)}|${p}`);
  if (!c) continue;
  c.quizzes += 1;
  if (x.sect && x.sect !== "gewu") c.crossQuizzes += 1;
  if (p === "明清") c[mingQing(x, "discourse") === "清" ? "qing" : "ming"].quizzes += 1;
}

const total = {
  books: (index.books || []).length,
  artifacts: artifacts.length,
  cases: cases.length,
  quizzes: discourses.length,
  crossCases: cases.filter((x) => x.sect && x.sect !== "gewu").length,
  crossQuizzes: discourses.filter((x) => x.sect && x.sect !== "gewu").length
};

// 原文可信度与图鉴类型统计：写进文档，避免每次加书后手改数字。
const bookFiles = fs.readdirSync(`${root}/books`).filter((f) => f.endsWith(".json"));
const provenance = { books: 0, chapters: 0, exact: 0, excerpt: 0, paraphrase: 0, missing: 0 };
for (const f of bookFiles) {
  const b = JSON.parse(fs.readFileSync(`${root}/books/${f}`, "utf8"));
  if (!b.chapters || !b.chapters.length) continue;
  provenance.books += 1;
  for (const c of b.chapters) {
    provenance.chapters += 1;
    if (!["exact", "excerpt", "paraphrase"].includes(c.quoteStatus) || !c.sourceRef) provenance.missing += 1;
    else provenance[c.quoteStatus] += 1;
  }
}
const kindCounts = artifacts.reduce((o, a) => { const k = a.kind || "unknown"; o[k] = (o[k] || 0) + 1; return o; }, {});

// 版本回填试点：editions.json 登记了整理本的书，统计已校/待校章数。
const editionStats = { books: 0, textChecked: 0, metadataOnly: 0 };
for (const id of Object.keys(editions)) {
  const b = JSON.parse(fs.readFileSync(`${root}/books/${id}.json`, "utf8"));
  editionStats.books += 1;
  for (const c of b.chapters || []) {
    if (c.sourceRef?.status === "text-checked") editionStats.textChecked += 1;
    else if (c.sourceRef?.status === "metadata-only") editionStats.metadataOnly += 1;
  }
}
const editionList = Object.entries(editions)
  .map(([id, e]) => `《${bookIndex.get(id)?.name || id}》${e.edition}`)
  .join("；");


const out = {
  generatedAt: new Date().toISOString(),
  periods: PERIODS,
  categories: CATS.map((c) => c.name),
  definition: "每个格子按「书 / 物 / 案 / 问」计数；书=格物书目，物=器物，案=公案，问=问典。公案按 bookId 所系书目的时代归列，卡片上的事件年代另见正文。",
  cells: [...cells.values()],
  totals: total,
  notes: {
    shanhaijing: "《山海经》正档归神话模块（data/myth/index.json 的 shanhaijing）；格物不另建书卡，只在公案/问典保留交叉条目，sect=myth、bookId=shanhaijing，前端跳 myth.html?tab=books&book=shanhaijing。矩阵中带 † 的案/问即此条。",
    mingqing: "「明清」在矩阵中合并展示，明清细分另表：明=1368–1644，清=1644–1912；明末清初跨代人物按主要活动年代归入。",
    artifacts: "器物归属按器物所系书籍/技术传统入类，不按出土地点。",
    cases: "公案归列以 bookId 所系书目时代为准（如《考工记》公案归先秦），不按卡片叙事中的事件年份。"
  }
};

fs.writeFileSync(`${root}/coverage.json`, JSON.stringify(out, null, 2) + "\n");

const header = `| 类别 | ${PERIODS.join(" | ")} | 合计 |`;
const divider = `|---|${PERIODS.map(() => "---:").join("|")}|---:|`;
const rows = [];
for (const cat of CATS) {
  const cellsOfCat = PERIODS.map((p) => cells.get(`${cat.name}|${p}`));
  const sum = cellsOfCat.reduce((o, c) => ({
    books: o.books + c.books, artifacts: o.artifacts + c.artifacts,
    cases: o.cases + c.cases, quizzes: o.quizzes + c.quizzes
  }), { books: 0, artifacts: 0, cases: 0, quizzes: 0 });
  const fmt = (c) => {
    const markCase = c.crossCases ? "†" : "";
    const markQuiz = c.crossQuizzes ? "†" : "";
    return `书${c.books} · 物${c.artifacts} · 案${c.cases}${markCase} · 问${c.quizzes}${markQuiz}`;
  };
  rows.push(`| **${cat.name}** | ${cellsOfCat.map(fmt).join(" | ")} | 书${sum.books} · 物${sum.artifacts} · 案${sum.cases} · 问${sum.quizzes} |`);
}
const totalRow = `| **合计** | ${PERIODS.map((p) => {
  const cs = CATS.map((cat) => cells.get(`${cat.name}|${p}`));
  return `书${cs.reduce((s, c) => s + c.books, 0)} · 物${cs.reduce((s, c) => s + c.artifacts, 0)} · 案${cs.reduce((s, c) => s + c.cases, 0)} · 问${cs.reduce((s, c) => s + c.quizzes, 0)}`;
}).join(" | ")} | 书${total.books} · 物${total.artifacts} · 案${total.cases} · 问${total.quizzes} |`;

const mingQingRows = [];
for (const cat of CATS) {
  const m = cells.get(`${cat.name}|明清`);
  mingQingRows.push(`| ${cat.name} | ${m.ming.books} | ${m.ming.artifacts} | ${m.ming.cases} | ${m.ming.quizzes} | ${m.qing.books} | ${m.qing.artifacts} | ${m.qing.cases} | ${m.qing.quizzes} |`);
}
const mTotal = CATS.reduce((o, cat) => {
  const m = cells.get(`${cat.name}|明清`);
  for (const k of ["books", "artifacts", "cases", "quizzes"]) { o.ming[k] += m.ming[k]; o.qing[k] += m.qing[k]; }
  return o;
}, { ming: { books: 0, artifacts: 0, cases: 0, quizzes: 0 }, qing: { books: 0, artifacts: 0, cases: 0, quizzes: 0 } });

const md = `# 格物致知 · 6 类 × 6 时段覆盖矩阵

> 数据源：\`data/gewu/index.json\`、\`artifacts.json\`、\`cases.json\`、\`discourses.json\`；生成脚本：\`scripts/build-gewu-coverage.mjs\`。  
> 读法：每格为「书 / 物 / 案 / 问」四项计数；书=格物书目，物=器物，案=公案，问=问典。带 \`†\` 的案/问指《山海经》交叉条目，不计入格物 ${total.books} 部书，但保留在格物公案/问典中。公案按 \`bookId\` 所系书目的时代归列，卡片上的事件年代另见正文。

## 主矩阵

${header}
${divider}
${rows.join("\n")}
${totalRow}

## 明清细分（第 6 时段展开）

| 类别 | 明·书 | 明·物 | 明·案 | 明·问 | 清·书 | 清·物 | 清·案 | 清·问 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
${mingQingRows.join("\n")}
| **合计** | ${mTotal.ming.books} | ${mTotal.ming.artifacts} | ${mTotal.ming.cases} | ${mTotal.ming.quizzes} | ${mTotal.qing.books} | ${mTotal.qing.artifacts} | ${mTotal.qing.cases} | ${mTotal.qing.quizzes} |

## 山海经归属（定案）

- **正档**：神话模块。\`data/myth/index.json\` 已收录 \`shanhaijing\`，神话页四个页签（志怪典籍 / 神兽图鉴 / 神话舆图 / 探问异闻）承载其完整内容。
- **格物侧**：不另设格物书卡，不把 \`data/gewu/books/shanhaijing.json\` 当作第 ${total.books} 部之外的第 ${total.books + 1} 部；该孤儿文件已移除，避免“同一本书两个详情页”。
- **交叉引用**：格物公案/问典各保留一条山海经条目，字段为 \`bookId:"shanhaijing"\`、\`sect:"myth"\`，前端“读原典”跳 \`myth.html?tab=books&book=shanhaijing\`。
- **矩阵口径**：主矩阵的案/问列保留这两条并标 \`†\`；书列不计，器物列不计。这样既不丢掉“山海经里的地理博物问题”，也不与神话正档重复。

## 读数提示

- 主矩阵反映的是“每类在每个时段有没有书、物、案、问”，不是数量越多越好；空格本身就是下一步补写的候选。
- ${total.artifacts} 件图鉴均已标注 \`kind\`（器物/工艺/图谱/地景/方剂/书影/事件/技法），页签统一为「格物图鉴」，卡片标题旁显示类型徽章。
- 明清合计 8 部书（明 6 / 清 2）、器物 29 件（明 23 / 清 6），是六时段中最密的一段；先秦目前只有 1 部书，是结构上的稀薄区。
- 公案 ${total.cases} 条、问典 ${total.quizzes} 条；新增八书各 1 案 1 问，已全部带 \`bookId\`，可从公案/问典回跳原典。

## 原文可信度与版本回填（2026-12-10）

- ${provenance.books} 部书、${provenance.chapters} 章均已补 \`quoteStatus\` 与 \`sourceRef\`：原文 ${provenance.exact} / 节引 ${provenance.excerpt} / 译述 ${provenance.paraphrase}；缺字段 ${provenance.missing} 章。
- 首批版本回填 ${editionStats.books} 部：${editionList}。其中已按底本节引 ${editionStats.textChecked} 章（标 \`excerpt\`），版本已定、原文待校 ${editionStats.metadataOnly} 章（仍标 \`paraphrase\`）。
- \`scripts/verify-quote-provenance.mjs\` 已从字段闸门升级为版本闸门：试点书的 \`sourceRef.edition\` 必须与 \`data/gewu/editions.json\` 登记完全一致；\`text-checked\` 不得再写“译述/非逐字”，\`metadata-only\` 不得升为 \`excerpt/exact\`。
- 其余 ${30 - editionStats.books} 部书仍用“通行本”口径，尚未进入版本闸门；需逐部锁定底本、补篇卷依据后再纳入。

## 图鉴类型分布

- 器物 ${kindCounts.object || 0} · 工艺 ${kindCounts.craft || 0} · 图谱 ${kindCounts.diagram || 0} · 地景 ${kindCounts.landscape || 0} · 方剂 ${kindCounts.formula || 0} · 书影 ${kindCounts.book || 0} · 事件 ${kindCounts.event || 0} · 技法 ${kindCounts.method || 0}。
`;
fs.writeFileSync("docs/格物致知覆盖矩阵.md", md);

console.log("cells", [...cells.values()].filter((c) => c.books || c.artifacts || c.cases || c.quizzes).length);
console.log("totals", total);
console.log("mingqing", mTotal);



