#!/usr/bin/env node
/**
 * 思想源流「师承与论争」数据与接入自检（二版 3.2.2）
 * 运行：node scripts/verify-thought-debates.mjs
 *
 * 覆盖：六组关系图 + 短文（孔孟荀分化、老庄与魏晋玄学、墨子韩非公孙龙回应的问题、
 * 程朱与陆王分歧、佛教中国化承接、晚清今文经学与西学东渐维新）齐备；
 * 每组有共同问题、通俗短文、3–4 个回应节点、共同点/分歧点；节点典籍 id 必须真实存在；
 * 首页「学派源流」之后挂载师承与论争，不新增页签、不改三读法，支持 debate 深链。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const text = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const chars = (s) => Array.from(String(s || '')).length;

let errors = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) { errors++; console.error('  ✗ ' + msg); }
};

const EXPECTED = [
  { id: 'kongmengxun', books: ['lunyu', 'mengzi', 'xunzi'] },
  { id: 'laozhuang-xuanxue', books: ['laozi', 'zhuangzi', 'weijin-xuanxue'] },
  { id: 'mogonghan', books: ['mozi', 'hanfeizi', 'gongsunlong'] },
  { id: 'chengzhu-luwang', books: ['yichuan', 'zhuziyulei', 'lujiuyuan-xinji', 'chuanxilu'] },
  { id: 'fojiao-zhongguohua', books: ['sengzhao-zhaolun', 'fahua', 'suitang-foxue', 'liuzutanjing'] },
  { id: 'wanqing-weixin', books: ['jingxue-wujing', 'xixue-dongjian', 'yanfu-tianyan', 'kangliang-bianfa'] },
];

const bookIds = new Set();
for (const dir of ['rujia', 'daojia', 'foxue', 'zhuzi', 'lixue', 'thread']) {
  const idx = read(`data/${dir}/index.json`);
  for (const b of idx.books || []) bookIds.add(b.id);
}
ok(bookIds.size === 39, `思想源流六个书架共 39 部典籍（当前 ${bookIds.size}）`);

const data = read('data/index/thought-debates.json');
ok(data.version === 'v1', 'thought-debates.json 版本为 v1');
const debates = Array.isArray(data.debates) ? data.debates : [];
ok(debates.length === 6, `师承与论争共 6 组（当前 ${debates.length}）`);
ok(new Set(debates.map((d) => d.id)).size === debates.length, '六组 id 不重复');
ok(EXPECTED.every((e, i) => debates[i] && debates[i].id === e.id), '六组顺序与设计一致：孔孟荀 → 老庄玄学 → 墨法名 → 程朱陆王 → 佛教中国化 → 晚清维新');

let nodeCount = 0;
const seenBooks = new Set();
for (const [i, d] of debates.entries()) {
  const tag = `第 ${i + 1} 组「${d.id || '空'}」`;
  ok(typeof d.title === 'string' && d.title.includes('：') && d.title.endsWith('？'), `${tag} 标题为“短题：问题？”句式`);
  ok(typeof d.period === 'string' && d.period.length >= 6, `${tag} 标注时期`);
  ok(/^#[0-9a-fA-F]{6}$/.test(String(d.color || '')), `${tag} 有合法主题色（不用深紫）`);
  ok(typeof d.question === 'string' && d.question.includes('？') && chars(d.question) >= 12, `${tag} 有明确的“共同问题”`);
  ok(typeof d.summary === 'string' && chars(d.summary) >= 90 && chars(d.summary) <= 240, `${tag} 短文长度适中（当前 ${chars(d.summary)} 字）`);
  ok(!/考据大成|集清代考据大成/.test(String(d.summary || '')), `${tag} 短文避免生硬学术化措辞`);
  const nodes = Array.isArray(d.nodes) ? d.nodes : [];
  ok(nodes.length >= 3 && nodes.length <= 4, `${tag} 有 3–4 个回应节点（当前 ${nodes.length}）`);
  const nodeBooks = [];
  for (const [j, n] of nodes.entries()) {
    const ntag = `${tag} 节点 ${j + 1}`;
    nodeCount++;
    ok(typeof n.name === 'string' && n.name.length >= 2, `${ntag} 有名称`);
    ok(typeof n.role === 'string' && n.role.length >= 2, `${ntag} 有角色/主张标签`);
    ok(typeof n.text === 'string' && chars(n.text) >= 18 && chars(n.text) <= 80, `${ntag} 讲解 18–80 字（当前 ${chars(n.text)} 字）`);
    ok(typeof n.book === 'string' && bookIds.has(n.book), `${ntag} 关联典籍 id 存在于思想源流（${n.book || '空'}）`);
    if (n.book) nodeBooks.push(n.book);
    if (n.book && bookIds.has(n.book)) seenBooks.add(n.book);
  }
  ok(new Set(nodeBooks).size === nodeBooks.length, `${tag} 组内不重复指向同一本书`);
  const expected = EXPECTED[i];
  if (expected) {
    ok(expected.books.every((b) => nodeBooks.includes(b)), `${tag} 覆盖设计指定典籍：${expected.books.join('、')}`);
  }
  const points = Array.isArray(d.points) ? d.points : [];
  ok(points.length === 2, `${tag} 有 2 条对照（共同点 + 分歧/变化/张力）`);
  ok(new Set(points.map((p) => p.label)).size === points.length, `${tag} 对照标签不重复`);
  for (const p of points) {
    ok(typeof p.label === 'string' && p.label.length >= 2, `${tag} 对照项有标签`);
    ok(typeof p.text === 'string' && chars(p.text) >= 15 && chars(p.text) <= 90, `${tag} 对照说明 15–90 字（当前 ${chars(p.text)} 字）`);
  }
}
ok(nodeCount === 21, `六组共 21 个回应节点（当前 ${nodeCount}）`);
ok(seenBooks.size === 21, `共关联 21 部不重复的思想典籍（当前 ${seenBooks.size}）`);

const html = text('web/guoxue/index.html');
ok(html.includes('id="thought-debates"'), '思想首页挂载 #thought-debates 区块');
ok(html.includes('id="thought-debate-chips"') && html.includes('id="thought-debate-panel"'), '师承与论争含话题胶囊与详情面板');
ok(html.indexOf('id="thought-school-list"') < html.indexOf('id="thought-debates"'), '师承与论争位于「学派源流」之后');
ok(html.includes('>师承与论争</h3>'), '区块标题为「师承与论争」');
ok((html.match(/class="tab(?:\s|")/g) || []).length === 4, '未新增顶部页签（仍为 4 个 tab）');
ok((html.match(/data-view="/g) || []).length === 3, '未新增读法（仍为按学派/按问题/按概念 3 种）');
ok(html.includes('六组「师承与论争」'), '首页导语提及六组师承与论争');
ok(html.indexOf('thought-debate-section') > html.indexOf('thought-school-list'), '师承与论争 DOM 紧随学派源流');

const app = text('web/guoxue/app.js');
ok(app.includes('data/index/thought-debates.json'), 'app.js 加载 thought-debates.json');
ok(app.includes('function ensureThoughtDebateData'), 'app.js 有师承与论争数据加载器');
ok(app.includes('function renderThoughtDebates'), 'app.js 有师承与论争渲染函数');
ok(app.includes('function thoughtBookHref'), 'app.js 提供思想典籍深链地址');
ok(app.includes('data-thought-debate'), 'app.js 绑定话题胶囊切换');
ok(app.includes('params.get("debate")'), 'app.js 支持 ?debate=<id> 深链');
ok(app.includes('data-thought-debate="${esc(d.id)}"'), '话题胶囊 id 做了转义');

const css = text('web/guoxue/style.css');
ok(css.includes('.thought-debate-section {'), 'style.css 有师承与论争区块样式');
ok(css.includes('.thought-debate-chips {'), 'style.css 有话题胶囊样式');
ok(css.includes('.thought-debate-hub {'), 'style.css 有共同问题枢纽样式');
ok(css.includes('.thought-debate-branches {'), 'style.css 有各家回应关系图样式');
ok(css.includes('.thought-debate-points {'), 'style.css 有共同点/分歧点对照样式');
ok(css.includes('.thought-school-section > .gw-home-section-head') && css.includes('.thought-debate-section > .gw-home-section-head'), 'style.css 为「学派源流」「师承与论争」分区标题加了独立底色带');
ok(/\.thought-school-section > \.gw-home-section-head \{\s*background:[\s\S]*?\.thought-debate-section > \.gw-home-section-head \{\s*background:/.test(css), '两个分区标题分别使用不同的背景色，同一页面可区分');
ok(/@media \(max-width: 760px\)[\s\S]*?\.thought-debate-branches \{ grid-template-columns: 1fr;/.test(css), 'style.css 有师承与论争移动端单列样式');

const htmlFiles = ['index.html', 'gewu.html', 'myth.html', 'shici.html'];
const versions = htmlFiles.map((f) => {
  const s = text(`web/guoxue/${f}`);
  const cssMatch = s.match(/style\.css\?v=(v\d+)/);
  const jsMatch = s.match(/app\.js\?v=(v\d+)/);
  ok(!!cssMatch && !!jsMatch, `web/guoxue/${f}: 能找到带版本号的样式与脚本引用`);
  return { f, css: cssMatch?.[1], js: jsMatch?.[1] };
});
ok(new Set(versions.map((v) => v.css)).size === 1, '四个入口 style.css 版本号一致');
ok(new Set(versions.map((v) => v.js)).size === 1, '四个入口 app.js 版本号一致');
ok(Number((versions[0].css || '').replace(/^v/, '')) > 182, `style.css 版本号已从 v182 递增（当前 ${versions[0].css}）`);
ok(Number((versions[0].js || '').replace(/^v/, '')) > 389, `app.js 版本号已从 v389 递增（当前 ${versions[0].js}）`);

const pkg = read('package.json');
ok(pkg.scripts && pkg.scripts['verify:thought-debates'] === 'node scripts/verify-thought-debates.mjs', 'package.json 注册了 verify:thought-debates');

if (errors) {
  console.error(`\n师承与论争自检失败：${errors} 项（共 ${checks} 项检查）`);
  process.exit(1);
}
console.log(`思想源流「师承与论争」自检通过：6 组关系图 + 短文、21 个回应节点关联 21 部典籍，并入思想首页不新增页签（共 ${checks} 项检查）。`);
