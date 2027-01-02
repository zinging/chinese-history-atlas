#!/usr/bin/env node
/**
 * 思想源流「诸子内部派别」数据与接入自检（二版 3.2.5）
 * 运行：node scripts/verify-thought-zhuzi.mjs
 *
 * 覆盖：兵、墨、法、名、阴阳、纵横、杂七家齐全，覆盖诸子书架全部 7 部典籍；
 * 每家写清时代局势、核心主张、与谁交锋、后世去向；四组「同一乱世，七家争什么」对照齐备；
 * 首页「学派源流」之后挂载诸子内部派别，不新增页签、不改三读法，资源版本四入口一致。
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
  { id: 'bingjia', name: '兵家', book: 'sunzi' },
  { id: 'mojia', name: '墨家', book: 'mozi' },
  { id: 'fajia', name: '法家', book: 'hanfeizi' },
  { id: 'mingjia', name: '名家', book: 'gongsunlong' },
  { id: 'yinyangjia', name: '阴阳家', book: 'zouyan' },
  { id: 'zonghengjia', name: '纵横家', book: 'zongheng' },
  { id: 'zajia', name: '杂家', book: 'lvshichunqiu' },
];

const zhuziIdx = read('data/zhuzi/index.json');
const zhuziBooks = new Map((zhuziIdx.books || []).map((b) => [b.id, b.name]));
ok(zhuziBooks.size === 7, `诸子书架共 7 部典籍（当前 ${zhuziBooks.size}）`);

const data = read('data/index/thought-zhuzi-schools.json');
ok(data.version === 'v1', 'thought-zhuzi-schools.json 版本为 v1');
ok(data.updated === '2027-01-02', '数据更新日期为 2027-01-02');
ok(typeof data.question === 'string' && data.question.includes('？') && chars(data.question) >= 12 && chars(data.question) <= 30, `共同问题为一句明确问句（当前 ${chars(data.question)} 字）`);
ok(typeof data.summary === 'string' && chars(data.summary) >= 120 && chars(data.summary) <= 220, `总览导语 120–220 字（当前 ${chars(data.summary)} 字）`);
ok(!/考据大成|集清代考据大成/.test(String(data.summary || '')), '总览导语避免生硬学术化措辞');

const schools = Array.isArray(data.schools) ? data.schools : [];
ok(schools.length === 7, `诸子内部派别共 7 家（当前 ${schools.length}）`);
ok(new Set(schools.map((s) => s.id)).size === schools.length, '七家 id 不重复');
ok(EXPECTED.every((e, i) => schools[i] && schools[i].id === e.id && schools[i].name === e.name && schools[i].book === e.book), '七家顺序与书目一一对应：兵 → 墨 → 法 → 名 → 阴阳 → 纵横 → 杂');

const seenBooks = new Set();
for (const [i, s] of schools.entries()) {
  const tag = `第 ${i + 1} 家「${s.id || '空'}」`;
  ok(typeof s.name === 'string' && s.name.length >= 2 && s.name.length <= 4, `${tag} 有派别名`);
  ok(typeof s.seal === 'string' && chars(s.seal) === 1, `${tag} 有单字印`);
  ok(typeof s.rep === 'string' && chars(s.rep) >= 2 && chars(s.rep) <= 12, `${tag} 标出代表人物（${s.rep || '空'}）`);
  ok(typeof s.period === 'string' && chars(s.period) >= 4 && chars(s.period) <= 14, `${tag} 标出活跃时期（${s.period || '空'}）`);
  ok(/^#[0-9a-fA-F]{6}$/.test(String(s.color || '')), `${tag} 有合法主题色`);
  ok(typeof s.book === 'string' && zhuziBooks.has(s.book), `${tag} 关联典籍 id 存在于诸子书架（${s.book || '空'}）`);
  if (s.book && zhuziBooks.has(s.book)) seenBooks.add(s.book);
  ok(typeof s.context === 'string' && chars(s.context) >= 35 && chars(s.context) <= 65, `${tag} 时代局势 35–65 字（当前 ${chars(s.context)} 字）`);
  ok(typeof s.claim === 'string' && chars(s.claim) >= 35 && chars(s.claim) <= 70, `${tag} 核心主张 35–70 字（当前 ${chars(s.claim)} 字）`);
  ok(typeof s.debate === 'string' && chars(s.debate) >= 45 && chars(s.debate) <= 85, `${tag} 与谁交锋 45–85 字（当前 ${chars(s.debate)} 字）`);
  ok(typeof s.legacy === 'string' && chars(s.legacy) >= 30 && chars(s.legacy) <= 80, `${tag} 后世去向 30–80 字（当前 ${chars(s.legacy)} 字）`);
}
ok(seenBooks.size === 7, `七家覆盖诸子书架全部 7 部典籍（当前 ${seenBooks.size}）`);

const points = Array.isArray(data.points) ? data.points : [];
ok(points.length === 4, `「七家争什么」对照共 4 条（当前 ${points.length}）`);
ok(new Set(points.map((p) => p.label)).size === points.length, '对照标签不重复');
for (const p of points) {
  ok(typeof p.label === 'string' && chars(p.label) >= 4 && chars(p.label) <= 8, `对照项「${p.label || '空'}」标签 4–8 字`);
  ok(typeof p.text === 'string' && chars(p.text) >= 40 && chars(p.text) <= 80, `对照项「${p.label || '空'}」说明 40–80 字（当前 ${chars(p.text)} 字）`);
}

const html = text('web/guoxue/index.html');
ok(html.includes('id="thought-zhuzi"'), '思想首页挂载 #thought-zhuzi 区块');
ok(html.includes('id="thought-zhuzi-body"'), '诸子内部派别含内容容器 #thought-zhuzi-body');
ok(html.includes('>诸子内部派别</h3>'), '区块标题为「诸子内部派别」');
ok(html.indexOf('id="thought-school-list"') < html.indexOf('id="thought-zhuzi"'), '诸子内部派别位于「学派源流」之后');
ok(html.indexOf('id="thought-zhuzi"') < html.indexOf('id="thought-debates"'), '诸子内部派别位于「师承与论争」之前');
ok((html.match(/class="tab(?:\s|")/g) || []).length === 4, '未新增顶部页签（仍为 4 个 tab）');
ok((html.match(/data-view="/g) || []).length === 3, '未新增读法（仍为按学派/按问题/按概念 3 种）');
ok(html.includes('「诸子内部派别」'), '首页导语提及诸子内部派别');

const app = text('web/guoxue/app.js');
ok(app.includes('const THOUGHT_ZHUZI_VER = "v1"'), 'app.js 声明诸子内部派别数据版本');
ok(app.includes('data/index/thought-zhuzi-schools.json'), 'app.js 加载 thought-zhuzi-schools.json');
ok(app.includes('function ensureThoughtZhuziData'), 'app.js 有诸子内部派别数据加载器');
ok(app.includes('function renderThoughtZhuzi'), 'app.js 有诸子内部派别渲染函数');
ok(app.includes('renderThoughtZhuzi();'), 'renderThoughtHome 调用 renderThoughtZhuzi');
ok(app.includes('data-thought-zhuzi'), 'app.js 绑定七家切换');
ok(app.includes('data-thought-zhuzi="${esc(s.id)}"'), '七家切换 id 做了转义');
ok(app.includes('thoughtBookHref(active.book)'), '详情内典籍链接走思想典籍深链');
ok(app.includes('params.get("zhuzi")'), 'app.js 支持 ?zhuzi=<id> 深链定位某一家');
ok(app.includes('thoughtZhuziSel = zhuziId'), 'zhuzi 深链会切换选中派别');

const mcp = text('web/tools/history-mcp-server.mjs');
ok(mcp.includes("data', 'index', 'thought-zhuzi-schools.json'"), 'MCP Server 读取诸子内部派别数据');
ok(mcp.includes("'诸子内部派别'") && mcp.includes('zhuzi=${enc(s.id)}'), 'MCP 检索索引收录诸子七家并带 zhuzi 深链');

const css = text('web/guoxue/style.css');
ok(css.includes('.thought-zhuzi-section {'), 'style.css 有诸子内部派别区块样式');
ok(css.includes('.thought-zhuzi-chips {'), 'style.css 有七家切换胶囊样式');
ok(css.includes('.thought-zhuzi-detail {'), 'style.css 有单家详情面板样式');
ok(css.includes('.thought-zhuzi-facts {'), 'style.css 有四格事实卡样式');
ok(css.includes('.thought-zhuzi-points {'), 'style.css 有七家争点对照样式');
ok(css.includes('.thought-zhuzi-section > .gw-home-section-head'), 'style.css 为「诸子内部派别」标题加了独立底色带');
const hasHeadBand = (sel) => new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^}]*background:\\s*linear-gradient').test(css);
ok(hasHeadBand('.thought-school-section > .gw-home-section-head') && hasHeadBand('.thought-debate-section > .gw-home-section-head') && hasHeadBand('.thought-zhuzi-section > .gw-home-section-head'), '三个分区标题分别使用底色带，同一页面可区分');
const zzCss = css.slice(css.indexOf('/* ---- 思想源流 3.2.5'), css.indexOf('/* ---- 诗文鉴赏 3.3.5'));
ok(zzCss.includes('linear-gradient(90deg, #e9eddf 0%, #f6f8ef 100%)') && zzCss.includes('border-left: 3px solid #7c8a63'), '诸子内部派别标题带改用竹青暖调（#e9eddf → #f6f8ef / #7c8a63）');
ok(!/#e4ecf1|#f3f8fa|#58738a|#f5f9fb|#f6fafb/.test(zzCss), '诸子内部派别不再残留冷灰蓝配色');
ok(/\.thought-zhuzi-detail \{[^}]*background: #fffdf8/.test(zzCss) && /\.thought-zhuzi-chip \{[^}]*background: #fffdf8/.test(zzCss), '诸子内部派别内部面板与胶囊回到纸白 #fffdf8');
ok(/@media \(max-width: 760px\)[\s\S]*?\.thought-zhuzi-facts \{ grid-template-columns: 1fr;/.test(css), 'style.css 有诸子内部派别移动端单列样式');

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
ok(Number((versions[0].css || '').replace(/^v/, '')) > 184, `style.css 版本号已递增（当前 ${versions[0].css}）`);
ok(Number((versions[0].js || '').replace(/^v/, '')) > 393, `app.js 版本号已递增（当前 ${versions[0].js}）`);

const pkg = read('package.json');
ok(pkg.scripts && pkg.scripts['verify:thought-zhuzi'] === 'node scripts/verify-thought-zhuzi.mjs', 'package.json 注册了 verify:thought-zhuzi');

if (errors) {
  console.error(`\n诸子内部派别自检失败：${errors} 项（共 ${checks} 项检查）`);
  process.exit(1);
}
console.log(`思想源流「诸子内部派别」自检通过：7 家覆盖诸子书架 7 部典籍，含 4 条争点对照，并入思想首页不新增页签（共 ${checks} 项检查）。`);
