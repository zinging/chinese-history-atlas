#!/usr/bin/env node
/**
 * 帝王谱系「读帝王之前必知」数据与接入自检（二版 3.1.3）
 * 运行：node scripts/verify-emperor-primer.mjs
 *
 * 覆盖：13 个术语齐全且按四组排布；每张卡有白话定义、读史时用法与常见误解；
 * 总览首页挂载 #emperor-primer，各朝首页提供「术语速查」入口，不新增页签；
 * MCP 检索收录 13 个术语并带 primer 深链；资源版本与样式/文档同步。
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

const EXPECTED_GROUPS = [
  { id: 'names', name: '称谓与纪年', count: 4 },
  { id: 'succession', name: '皇位继承', count: 3 },
  { id: 'court', name: '宫廷权力', count: 5 },
  { id: 'local', name: '地方与军权', count: 1 },
];

const EXPECTED_TERMS = [
  ['miaohao', '庙号', 'names'],
  ['shihao', '谥号', 'names'],
  ['nianhao', '年号', 'names'],
  ['zhuizun', '追尊', 'names'],
  ['dizhangzi', '嫡长子继承', 'succession'],
  ['xiongzhongdidiji', '兄终弟及', 'succession'],
  ['shanrang', '禅让与改朝换代', 'succession'],
  ['taihou', '太后临朝', 'court'],
  ['shezheng', '摄政', 'court'],
  ['quanchen', '权臣', 'court'],
  ['waiqi', '外戚', 'court'],
  ['huanguan', '宦官', 'court'],
  ['fanzhen', '藩镇', 'local'],
];

const data = read('data/index/emperor-primer.json');
ok(data.version === 'v1', 'emperor-primer.json 版本为 v1');
ok(data.updated === '2027-01-02', '数据更新日期为 2027-01-02');
ok(data.title === '读帝王之前必知', '标题为「读帝王之前必知」');
ok(typeof data.subtitle === 'string' && chars(data.subtitle) >= 8 && chars(data.subtitle) <= 24, `副标题 8–24 字（当前 ${chars(data.subtitle)} 字）`);
ok(!('intro' in data), '总览导语字段已删除（不显示大段导语）');

const groups = Array.isArray(data.groups) ? data.groups : [];
ok(groups.length === 4, `术语分 4 组（当前 ${groups.length}）`);
ok(EXPECTED_GROUPS.every((e, i) => groups[i] && groups[i].id === e.id && groups[i].name === e.name), '四组顺序与名称为：称谓与纪年 → 皇位继承 → 宫廷权力 → 地方与军权');
for (const g of groups) {
  ok(typeof g.note === 'string' && chars(g.note) >= 6 && chars(g.note) <= 24, `分组「${g.name || g.id}」说明 6–24 字`);
  ok(/^#[0-9a-fA-F]{6}$/.test(String(g.color || '')), `分组「${g.name || g.id}」主题色为合法六位十六进制色`);
}

const terms = Array.isArray(data.terms) ? data.terms : [];
ok(terms.length === 13, `读史术语共 13 个（当前 ${terms.length}）`);
ok(new Set(terms.map((t) => t.id)).size === terms.length, '术语 id 不重复');
ok(new Set(terms.map((t) => t.name)).size === terms.length, '术语名称不重复');
ok(EXPECTED_TERMS.every((e, i) => terms[i] && terms[i].id === e[0] && terms[i].name === e[1] && terms[i].group === e[2]), '13 个术语顺序、名称与所属分组与设计一致');

const groupIds = new Set(groups.map((g) => g.id));
for (const [i, t] of terms.entries()) {
  const tag = `第 ${i + 1} 个术语「${t.name || t.id}」`;
  ok(groupIds.has(t.group), `${tag} group 落在四组内`);
  ok(chars(t.name) >= 2 && chars(t.name) <= 8, `${tag} 名称 2–8 字（当前 ${chars(t.name)} 字）`);
  ok(typeof t.oneLine === 'string' && chars(t.oneLine) >= 18 && chars(t.oneLine) <= 40, `${tag} 白话定义 18–40 字（当前 ${chars(t.oneLine)} 字）`);
  ok(typeof t.usage === 'string' && chars(t.usage) >= 34 && chars(t.usage) <= 65, `${tag} 读史时用法 34–65 字（当前 ${chars(t.usage)} 字）`);
  ok(typeof t.misread === 'string' && chars(t.misread) >= 28 && chars(t.misread) <= 55, `${tag} 常见误解 28–55 字（当前 ${chars(t.misread)} 字）`);
  ok(String(t.usage).includes('“'), `${tag} 读史用法带具体例子`);
}
for (const e of EXPECTED_GROUPS) {
  const n = terms.filter((t) => t.group === e.id).length;
  ok(n === e.count, `分组「${e.name}」共 ${e.count} 张（当前 ${n}）`);
}

// 页面与交互接入（不新增页签）
const html = text('web/index.html');
ok(html.includes('id="dynasty-home"'), '总览首页容器 #dynasty-home 存在');
ok((html.match(/class="tab(?:\s|")/g) || []).length === 4, '未新增帝王谱系页签（仍为 4 个页签）');
ok(html.includes('style.css?v=gapp177'), 'web/index.html 样式版本升到 gapp177');
ok(html.includes('app.js?v=gapp203'), 'web/index.html 脚本版本升到 gapp203');

const app = text('web/app.js');
ok(app.includes("data/index/emperor-primer.json"), 'app.js 读取 data/index/emperor-primer.json');
ok(app.includes('function loadEmperorPrimer'), 'app.js 有读史术语数据加载器');
ok(app.includes('function renderEmperorPrimer'), 'app.js 有读史术语渲染函数');
ok(app.includes('renderEmperorPrimer()'), '总览首页调用 renderEmperorPrimer');
ok(app.includes('id="emperor-primer"'), '渲染输出带 #emperor-primer 锚点');
ok(app.includes('data-primer-card="${escapeHtml(t.id)}"'), '术语卡带 data-primer-card 定位属性');
ok(app.includes('data-primer-tab="${escapeHtml(g.id)}"'), '分组按钮带 data-primer-tab 切换属性');
ok(app.includes('data-primer-term="${escapeHtml(t.id)}"'), '组内术语按钮带 data-primer-term 切换属性');
ok(app.includes('function setEmperorPrimerSelection'), 'app.js 有分组 / 术语按钮切换函数');
ok(app.includes('function bindEmperorPrimerControls'), 'app.js 绑定分组 / 术语按钮与方向键切换');
ok(app.includes('bindEmperorPrimerControls(host)'), '总览首页渲染后绑定术语切换控件');
ok(app.includes('emperorPrimerLastTerm'), '切换分组时记住各组上次查看的术语');
ok(app.includes('card.hidden = !on'), '同一时间只显示当前选中的一张术语卡');
ok(app.includes('function openEmperorPrimer'), 'app.js 有各朝首页「术语速查」跳转函数');
ok(app.includes('data-open-primer'), '各朝首页提供「术语速查」入口');
ok(app.includes('>术语速查</button>'), '入口文案为「术语速查」');
ok(app.includes("params.get('primer')"), 'app.js 深链支持 ?primer=<id>');
ok(app.includes('if (term) setEmperorPrimerSelection'), '深链会先切到目标术语所属分组与卡片');
ok(app.includes('loadEmperorPrimer()'), '初始化与切换朝代均加载读史术语数据');
ok(app.includes('card.classList.add(\'is-focus\')'), '深链定位术语卡会高亮目标');
ok(app.includes('<dt>提醒</dt>') && !app.includes('<dt>别误会</dt>'), '卡片第二行标签使用「提醒」而非「别误会」');
ok(!app.includes('dh-primer-intro'), '渲染输出不再包含导语段落');
{
  const headIdx = app.indexOf('<div class="dh-primer-head">');
  const tabsIdx = app.indexOf('<div class="dh-primer-tabs"', headIdx);
  const panelsIdx = app.indexOf('<div class="dh-primer-panels">', headIdx);
  ok(headIdx >= 0 && tabsIdx > headIdx && tabsIdx < panelsIdx, '分组切换按钮位于标题右侧的 .dh-primer-head 内');
  ok(!app.includes('dh-primer-count'), '标题右侧不再保留统计胶囊，空白处直接放切换按钮');
}

const css = text('web/style.css');
ok(css.includes('.dh-primer {'), 'style.css 有读史术语区块样式');
ok(css.includes('.dh-primer-tabs {'), 'style.css 有分组按钮条样式');
ok(css.includes('flex: 1 1 420px;'), 'style.css 让分组按钮在标题行右侧自适应铺开，空间不足时换行');
ok(!css.includes('.dh-primer-count'), 'style.css 已移除统计胶囊样式');
ok(css.includes('.dh-primer-tab {'), 'style.css 有分组按钮样式');
ok(css.includes('.dh-primer-term {'), 'style.css 有组内术语按钮样式');
ok(css.includes('.dh-primer-panel[hidden], .dh-primer-card[hidden]'), 'style.css 隐藏未选中的分组与卡片');
ok(css.includes('.dh-primer-card {'), 'style.css 有读史术语卡片样式');
ok(css.includes('.dh-primer-rows dt {'), 'style.css 有「读史时 / 提醒」标签样式');
ok(css.includes('.dh-primer-jump {'), 'style.css 有各朝首页「术语速查」按钮样式');
ok(css.includes('.dh-primer-card.is-focus'), 'style.css 有深链高亮样式');
ok(/@media \(max-width: 760px\) \{[\s\S]*?\.dh-primer-tabs \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/.test(css), 'style.css 有移动端 2×2 分组按钮布局');
const cold = ['#e4ecf1', '#f3f8fa', '#58738a', '#f5f9fb', '#f6fafb'];
ok(!cold.some((c) => css.slice(css.indexOf('.dh-primer {')).includes(c)), '读史术语区块不使用冷灰蓝，保持暖纸色系');

const mcp = text('web/tools/history-mcp-server.mjs');
ok(mcp.includes("data', 'index', 'emperor-primer.json'"), 'MCP Server 读取 emperor-primer.json');
ok(mcp.includes("'读史术语'") && mcp.includes('?dynasty=all&primer=${enc(t.id)}'), 'MCP 检索收录 13 个读史术语并带 primer 深链');
ok(mcp.includes('t.misread ? `提醒：${t.misread}`') && !mcp.includes('别误会：${t.misread}'), 'MCP 检索摘要使用「提醒：」标签');
ok(mcp.includes("primerData.items.some") && mcp.includes("dynasty=all.*primer=dizhangzi"), 'MCP 自测覆盖「嫡长子继承」检索与深链');

const pkg = read('package.json');
ok(pkg.scripts && pkg.scripts['verify:emperor-primer'] === 'node scripts/verify-emperor-primer.mjs', 'package.json 注册了 verify:emperor-primer');

const designDoc = text('docs/二版内容优化设计.md');
ok(designDoc.includes('emperor-primer.json') && designDoc.includes('读帝王之前必知') && designDoc.includes('已落地（2027-01-02）'), '设计文档 3.1.3 已补落地记录');
const llms = text('llms.txt');
ok(llms.includes('| `primer` |') && llms.includes('读帝王之前必知'), 'llms.txt 补充 primer 参数与口径');
const webReadme = text('web/README.md');
ok(webReadme.includes('读帝王之前必知') && webReadme.includes('emperor-primer.json'), 'web/README.md 同步读史术语说明');

if (errors) {
  console.error(`\n读帝王之前必知自检失败：${errors} 项（共 ${checks} 项检查）`);
  process.exit(1);
}
console.log(`帝王谱系「读帝王之前必知」自检通过：13 个术语分 4 组，分组按钮 + 组内术语按钮逐张切换，各朝首页术语速查可直达，MCP 收录并带 primer 深链（共 ${checks} 项检查）。`);
