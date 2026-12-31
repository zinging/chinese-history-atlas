import fs from "node:fs";

const root = "data/gewu";
const PERIODS = ["先秦", "秦汉", "魏晋南北朝", "隋唐", "两宋", "元", "明", "清"];
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const index = read(`${root}/index.json`);
const artifacts = read(`${root}/artifacts.json`);
const cases = read(`${root}/cases.json`);
const discourses = read(`${root}/discourses.json`);
const lineages = read(`${root}/lineages.json`);
const coverage = read(`${root}/coverage.json`);

let checks = 0;
const fail = [];
const ok = (cond, msg) => { checks += 1; if (!cond) fail.push(msg); };

const bookIds = new Set(index.books.map((b) => b.id));
const bookById = new Map(index.books.map((b) => [b.id, b]));
const catNames = new Set((index.categories || []).map((c) => c.name));
ok(index.books.length === 30, `格物典籍应为 30 部，实际 ${index.books.length}`);
for (const b of index.books) {
  ok(PERIODS.includes(b.era), `书《${b.name}》era 不在八时段：${b.era}`);
  ok(!!b.dynasty, `书《${b.name}》缺 dynasty 展示朝代`);
  ok(Number.isFinite(b.sortYear), `书《${b.name}》缺 sortYear`);
  ok(catNames.has(b.category), `书《${b.name}》未知门类：${b.category}`);
  ok(bookIds.has(b.id), `书 id 重复或无效：${b.id}`);
}
ok(catNames.size === 6, `门类应为 6 个，实际 ${catNames.size}`);

ok(artifacts.length === 94, `格物图鉴应为 94 件，实际 ${artifacts.length}`);
for (const a of artifacts) {
  ok(PERIODS.includes(a.era), `图鉴「${a.name}」era 不在八时段：${a.era}`);
  ok(catNames.has(a.cat), `图鉴「${a.name}」未知门类：${a.cat}`);
}
ok(cases.length === 25, `工艺公案应为 25 条，实际 ${cases.length}`);
for (const c of cases) {
  ok(PERIODS.includes(c.era), `公案「${c.name}」era 不在八时段：${c.era}`);
  ok(c.bookId === "shanhaijing" || bookIds.has(c.bookId), `公案「${c.name}」bookId 无效：${c.bookId}`);
}
ok(discourses.length === 27, `格物问典应为 27 条，实际 ${discourses.length}`);
for (const d of discourses) {
  ok(PERIODS.includes(d.era), `问典「${d.title}」era 不在八时段：${d.era}`);
  ok(d.bookId === "shanhaijing" || bookIds.has(d.bookId), `问典「${d.title}」bookId 无效：${d.bookId}`);
}

ok(Array.isArray(lineages.lineages) && lineages.lineages.length === 6, "门类源流应为 6 条（与六大门类一一对应）");
ok(lineages.version === "v2", `门类源流数据版本应为 v2，实际 ${lineages.version}`);
const seenLineageIds = new Set();
const expectedLineages = { nongshu: "农书", yiyao: "医药本草", yingzao: "工艺营造", suanli: "算历", dili: "地理博物", shenghuo: "生活艺术" };
const lineagesByCategory = new Map();
for (const ln of lineages.lineages || []) {
  ok(!seenLineageIds.has(ln.id), `门类源流 id 重复：${ln.id}`);
  seenLineageIds.add(ln.id);
  ok(!!ln.name && !!ln.subtitle && !!ln.intro, `门类源流「${ln.name || ln.id}」缺名称/副题/导语`);
  ok(expectedLineages[ln.id] === ln.category, `门类源流「${ln.id}」门类应为 ${expectedLineages[ln.id]}，实际 ${ln.category}`);
  ok(ln.name.endsWith("源流") && ln.category && ln.name === `${ln.category}源流`, `门类源流「${ln.name}」名称应与门类「${ln.category}」对齐`);
  ok(Array.isArray(ln.nodes) && ln.nodes.length >= 4 && ln.nodes.length <= 7,
    `门类源流「${ln.name}」节点应为 4–7 站，实际 ${(ln.nodes || []).length}`);
  lineagesByCategory.set(ln.category, (lineagesByCategory.get(ln.category) || 0) + 1);
  const seenBooks = new Set();
  for (const n of ln.nodes || []) {
    const b = bookById.get(n.bookId);
    ok(!!b, `门类源流「${ln.name}」节点引用了不存在的书：${n.bookId}`);
    ok(!seenBooks.has(n.bookId), `门类源流「${ln.name}」重复节点：${n.bookId}`);
    seenBooks.add(n.bookId);
    if (b) ok(b.category === ln.category,
      `门类源流「${ln.name}」节点《${b.name}》门类不符：${b.category}`);
    ok(!!n.turn && n.turn.length >= 20, `门类源流「${ln.name}」节点《${bookById.get(n.bookId)?.name || n.bookId}》缺一句转折说明`);
  }
}
for (const c of catNames) {
  ok(lineagesByCategory.get(c) === 1, `门类「${c}」应恰有一条门类源流，实际 ${lineagesByCategory.get(c) || 0}`);
}
const lineageBookIds = new Set((lineages.lineages || []).flatMap((ln) => (ln.nodes || []).map((n) => n.bookId)));
ok(lineageBookIds.size === index.books.length && index.books.every((b) => lineageBookIds.has(b.id)),
  `六条门类源流应覆盖全部 ${index.books.length} 部典籍且不重复，实际覆盖 ${lineageBookIds.size} 部`);

ok(Array.isArray(coverage.periods) && coverage.periods.length === 8, "覆盖矩阵应为八时段");
const periodTotals = Object.fromEntries(PERIODS.map((p) => [p, { books: 0, artifacts: 0, cases: 0, quizzes: 0 }]));
for (const c of coverage.cells || []) {
  if (!periodTotals[c.period]) continue;
  for (const k of ["books", "artifacts", "cases", "quizzes"]) periodTotals[c.period][k] += c[k];
}
ok(PERIODS.reduce((s, p) => s + periodTotals[p].books, 0) === 30, "覆盖矩阵 books 合计应为 30");
ok(PERIODS.reduce((s, p) => s + periodTotals[p].artifacts, 0) === 94, "覆盖矩阵 artifacts 合计应为 94");
ok(PERIODS.reduce((s, p) => s + periodTotals[p].cases, 0) === 25, "覆盖矩阵 cases 合计应为 25");
ok(PERIODS.reduce((s, p) => s + periodTotals[p].quizzes, 0) === 27, "覆盖矩阵 quizzes 合计应为 27");

const html = fs.readFileSync("web/guoxue/gewu.html", "utf8");
const js = fs.readFileSync("web/guoxue/app.js", "utf8");
const css = fs.readFileSync("web/guoxue/style.css", "utf8");
const mcp = fs.readFileSync("web/tools/history-mcp-server.mjs", "utf8");
ok(html.includes('data-page="books"') && !html.includes('data-page="lineages"') && !html.includes('id="page-lineages"'),
  "gewu.html 应只设 4 个页签，门类源流不单设页签");
ok(/<button class="tab active" data-page="books">格致典籍<\/button>/.test(html), "格致典籍应为格物首屏页签");
ok(html.includes('<main id="page-books" class="page">') && html.includes('<section id="gewu-home"') && html.includes('id="lineages-list"'),
  "格致典籍内缺门类源流首页容器");
ok(html.includes('class="gw-home-strip"') && html.includes('id="gewu-home-strip"') && html.includes('中华格物典籍总览') && !html.includes('按门类进入') && !html.includes('gewu-home-cats'),
  "格物首页应是顶部门类条下的门类头像卡横排 + 总览卡（不再重复「按门类进入」入口区）");
ok(html.includes("这里的「格物」指古代科技、医药、农学、地理与生活技艺，不是宋明理学「格物致知」的哲学概念"),
  "格物首页口径行缺板块范围说明");
ok(js.includes("function isGewuHome") && js.includes("function syncGewuHomeView") && js.includes("function renderGewuHome") && js.includes("data-gewu-home-cat") && js.includes("gw-home-cat-portrait"),
  "app.js 缺「全部门类 = 门类源流首页」切换逻辑或首页门类头像卡渲染逻辑");
ok(css.includes(".gw-home-card") && css.includes(".gw-home-strip") && css.includes(".gw-home-cat-portrait") && css.includes(".gw-home-stat"),
  "style.css 缺格物首页头像卡横排/总览卡样式");
ok(js.includes("data-gewu-home-back") && js.includes("返回格物首页") && js.includes("function returnToGewuHome"),
  "格物典籍详情缺返回格物首页按钮逻辑");
ok(js.includes("格致典籍不设朝代筛选"),
  "格致典籍门类页缺取消朝代筛选的守卫");
ok(css.includes(".dh-back-btn") && css.includes(".detail-title-row"),
  "style.css 缺详情标题行返回首页按钮样式");
ok(js.includes('const initialTab = document.querySelector(".tab.active")'),
  "app.js 初始页签应由当前 active 页签推导");
ok(html.includes('id="gewu-period-select"'), "gewu.html 缺朝代筛选控件");
ok(js.includes("GEWU_ERAS") && js.includes("sortGewuBooks") && js.includes("renderLineages"), "app.js 缺格物八时段/门类源流逻辑");
ok(js.includes("openGewuBookFromLineage") && js.includes('rawTab === "lineages"'), "app.js 缺门类源流跳转/旧深链兼容");
ok(css.includes(".lineage-card") && css.includes(".gewu-period-row"), "style.css 缺门类源流或朝代筛选样式");
ok(mcp.includes("loadGewuLineages") && mcp.includes("门类源流") && mcp.includes('tab=books&lineage='), "MCP 缺门类源流接入或仍用旧深链");
ok(mcp.includes("94 件格物图鉴") || !mcp.includes("82 件格物图鉴"), "MCP 仍残留 82 件格物图鉴旧数");

if (fail.length) {
  console.error(`格物自检失败 ${fail.length} 项：`);
  for (const m of fail) console.error(`  - ${m}`);
  process.exit(1);
}
console.log(`格物自检通过：${checks} 项检查（30 部书 / 94 件图鉴 / 25 条公案 / 27 道问典 / 6 条门类源流 / 8 时段覆盖矩阵）`);
