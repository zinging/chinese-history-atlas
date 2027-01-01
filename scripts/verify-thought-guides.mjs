#!/usr/bin/env node
/**
 * 思想源流「典籍导读」数据与接入自检（二版 3.2.4）
 * 运行：node scripts/verify-thought-guides.mjs
 *
 * 覆盖：首批 20 部核心原典（儒家 5 / 道家 4 / 佛学 5 / 诸子 3 / 理学 3）、
 * 五栏字段完整且非空、条目键落到真实典籍、名称一致、无重复内容、
 * 文档指定的几个版本示例已写到、未入首批典籍不伪造、前端/样式/MCP 接入与资源版本号。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const text = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let errors = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) { errors++; console.error('  ✗ ' + msg); }
};

const EXPECTED = {
  'rujia:lunyu': '论语',
  'rujia:mengzi': '孟子',
  'rujia:daxue-zhongyong': '大学·中庸',
  'rujia:xunzi': '荀子',
  'rujia:chunqiulu': '春秋繁露',
  'daojia:laozi': '道德经',
  'daojia:zhuangzi': '庄子',
  'daojia:huainanzi': '淮南子',
  'daojia:liezi': '列子',
  'foxue:xinjing': '心经',
  'foxue:jingangjing': '金刚经',
  'foxue:liuzutanjing': '六祖坛经',
  'foxue:fahua': '法华经',
  'foxue:weimojie': '维摩诘经',
  'zhuzi:sunzi': '孙子兵法',
  'zhuzi:hanfeizi': '韩非子',
  'zhuzi:mozi': '墨子',
  'lixue:zhuziyulei': '朱子语类',
  'lixue:chuanxilu': '传习录',
  'lixue:zhengmeng': '正蒙',
};
const FIELDS = ['composition', 'structure', 'editions', 'entry', 'dialogue'];
const ALLOWED_KEYS = new Set(['name', ...FIELDS]);
const GROUP_COUNTS = { rujia: 5, daojia: 4, foxue: 5, zhuzi: 3, lixue: 3 };

const data = read('data/index/thought-reading-guides.json');
const entries = data.entries || {};
const keys = Object.keys(entries);

ok(data.version === '1.1', '版本号为 1.1');
ok(typeof data.updated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.updated), 'updated 为 YYYY-MM-DD');
ok(typeof data.note === 'string' && data.note.includes('二版 3.2.4'), 'note 说明二版 3.2.4 口径');
ok(keys.length === 20, `首批条目数应为 20（当前 ${keys.length}）`);
ok(JSON.stringify(keys.slice().sort()) === JSON.stringify(Object.keys(EXPECTED).sort()), '条目键与首批 20 部核心原典完全一致');

const sectGroups = {};
for (const k of keys) {
  const i = k.indexOf(':');
  const sect = i > 0 ? k.slice(0, i) : '';
  const id = i > 0 ? k.slice(i + 1) : '';
  sectGroups[sect] = (sectGroups[sect] || 0) + 1;

  const e = entries[k];
  const label = `[${k}]`;
  ok(EXPECTED[k] && e && e.name === EXPECTED[k], `${label}: 是首批条目且名称正确`);
  if (!e) continue;
  ok(Object.keys(e).every((x) => ALLOWED_KEYS.has(x)), `${label}: 不含多余字段`);
  ok(Object.keys(e).length === ALLOWED_KEYS.size, `${label}: 含 name 与五栏字段`);

  const idx = read(`data/${sect}/index.json`);
  const card = (idx.books || []).find((b) => b.id === id);
  ok(!!card, `${label}: 对应典籍存在于 data/${sect}/index.json`);
  ok(card && card.name === e.name, `${label}: 名称与典籍清单一致`);
  if (card && card.src) {
    const full = read(`data/${sect}/${card.src}`);
    ok(full.id === id, `${label}: 详情文件 id 一致`);
  }

  const seen = new Set();
  for (const f of FIELDS) {
    const v = e[f];
    ok(typeof v === 'string' && v.trim().length >= 30, `${label}.${f}: 为非空文本且不少于 30 字`);
    ok(typeof v === 'string' && !/[\r\n\t]/.test(v), `${label}.${f}: 单段无换行`);
    ok(typeof v === 'string' && !seen.has(v), `${label}.${f}: 条目内五栏互不重复`);
    if (typeof v === 'string') seen.add(v);
  }
  ok(typeof e.entry === 'string' && e.entry.includes('先读'), `${label}.entry: 明确写“先读”路径`);
  const total = FIELDS.reduce((n, f) => n + (typeof e[f] === 'string' ? e[f].length : 0), 0);
  ok(total >= 300, `${label}: 五栏正文合计不少于 300 字（当前 ${total}）`);
}
for (const [sect, n] of Object.entries(GROUP_COUNTS)) {
  ok(sectGroups[sect] === n, `${sect}: 首批 ${n} 部（当前 ${sectGroups[sect] || 0}）`);
}

// 文档明确举出的版本/注本示例必须写到
const has = (key, field, ...needles) => needles.every((n) => (entries[key]?.[field] || '').includes(n));
ok(has('rujia:lunyu', 'editions', '朱熹', '刘宝楠'), '《论语》注本写到朱熹与刘宝楠');
ok(has('daojia:laozi', 'editions', '王弼', '帛书') && has('daojia:laozi', 'structure', '八十一章', '德经'), '《道德经》写到王弼本、帛书本与八十一章/德经次序');
ok(has('daojia:zhuangzi', 'editions', '郭象'), '《庄子》注本写到郭象注');
ok(has('foxue:liuzutanjing', 'composition', '法海') && has('foxue:liuzutanjing', 'editions', '敦煌', '宗宝'), '《六祖坛经》写到法海本、敦煌本与宗宝本');
ok(has('foxue:jingangjing', 'structure', '三十二分') && has('foxue:jingangjing', 'editions', '鸠摩罗什'), '《金刚经》写到鸠摩罗什译本与三十二分');
ok(has('foxue:fahua', 'editions', '智顗') && has('foxue:weimojie', 'structure', '入不二法门品'), '《法华经》写到智顗疏、《维摩诘经》写到入不二法门品');
ok(has('zhuzi:sunzi', 'editions', '曹操', '十一家注'), '《孙子兵法》写到曹操注与十一家注');
ok(has('zhuzi:hanfeizi', 'structure', '五蠹') && has('zhuzi:mozi', 'structure', '兼爱'), '《韩非子》《墨子》写到核心篇目');
ok(has('lixue:zhuziyulei', 'editions', '黎靖德') && has('lixue:chuanxilu', 'editions', '邓艾民') && has('lixue:zhengmeng', 'editions', '王夫之'), '三部理学典籍写到代表注本');

// 未入首批的条目不得提前出现（不伪造）
for (const k of ['zhuzi:lvshichunqiu', 'lixue:taitushuo', 'thread:weijinxuanxue', 'rujia:liji']) {
  ok(!(k in entries), `未入首批条目不出现：${k}`);
}

// 前端、样式、MCP 接入与资源版本
const appJs = text('web/guoxue/app.js');
ok(appJs.includes('thought-reading-guides.json'), 'app.js 加载 thought-reading-guides.json');
for (const fn of ['renderThoughtGuideBlock', 'mountThoughtGuide', 'thoughtGuideKeyFor', 'THOUGHT_GUIDE_FIELDS']) {
  ok(appJs.includes(fn), `app.js 含 ${fn}`);
}
ok(appJs.includes('aria-label="典籍导读"') && appJs.includes('<h4>典籍导读</h4>') && appJs.includes('成书与作者') && appJs.includes('版本与注本'), 'app.js 含「典籍导读」标题与五栏中文标题');
ok(!appJs.includes('先选对本子') && !appJs.includes('版本与读法'), 'app.js 已移除副标题与旧标题');
const css = text('web/guoxue/style.css');
ok(css.includes('.reading-guide') && css.includes('.rg-grid') && css.includes('.rg-item'), 'style.css 含典籍导读样式');
ok(css.includes('border-left: 5px solid #d2aa55') && css.includes('background: #fffbf1') && !css.includes('border-left: 5px solid #6d4c7d'), 'style.css 已将典籍导读改为柔和黄色系');
for (const html of ['index.html', 'gewu.html', 'myth.html', 'shici.html']) {
  const s = text(`web/guoxue/${html}`);
  ok(s.includes('style.css?v=v177') && s.includes('app.js?v=v385'), `${html}: 资源版本已升到 v177 / v385`);
}
const mcp = text('web/tools/history-mcp-server.mjs');
ok(mcp.includes('function loadThoughtReadingGuides') && mcp.includes('readingGuide'), 'MCP Server 透传 readingGuide');
ok(mcp.includes('thought-reading-guides.json') && mcp.includes('典籍导读'), 'MCP Server 读取同一份典籍导读数据');

if (errors) {
  console.error(`\n✗ verify-thought-guides 失败：${errors} 项（共 ${checks} 项）`);
  process.exit(1);
}
console.log(`✓ verify-thought-guides 全部通过：${checks} 项检查，20 部典籍 × 五栏 + 接入验证`);
