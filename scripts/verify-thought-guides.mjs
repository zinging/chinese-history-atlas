#!/usr/bin/env node
/**
 * 思想源流「典籍导读」数据与接入自检（二版 3.2.4）
 * 运行：node scripts/verify-thought-guides.mjs
 *
 * 覆盖：全部 39 部人物/专题档（儒家 5 / 道家 4 / 佛学 5 / 诸子 7 / 理学心学 6 / 专题 12）、
 * 五栏字段完整且非空、条目键落到真实典籍、名称一致、无重复内容、
 * 文档指定的版本示例与第二批补齐条目已写到、专题键统一为 thread:<id>、
 * 前端/样式/MCP 接入与资源版本号。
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
  'zhuzi:lvshichunqiu': '吕氏春秋',
  'zhuzi:zongheng': '战国策·纵横',
  'zhuzi:gongsunlong': '公孙龙子',
  'zhuzi:zouyan': '邹子·五德终始',
  'lixue:zhuziyulei': '朱子语类',
  'lixue:chuanxilu': '传习录',
  'lixue:zhengmeng': '正蒙',
  'lixue:taitushuo': '太极图说',
  'lixue:shirenpian': '识仁篇',
  'lixue:yichuan': '伊川易传',
  'thread:weijin-xuanxue': '魏晋玄学·有无之辨',
  'thread:daojiao-yangsheng': '道教养生·抱朴与陶隐居',
  'thread:mingqing-sanjia': '明清之际三大家·天下与君',
  'thread:xixue-dongjian': '西学东渐·几何原本',
  'thread:yanfu-tianyan': '天演论·严复',
  'thread:daizhen-mengzi': '孟子字义疏证·戴震',
  'thread:kangliang-bianfa': '今文经学与变法·康梁',
  'thread:hanli-daotong': '道统与复性·韩愈李翱',
  'thread:lujiuyuan-xinji': '象山心学·陆九渊',
  'thread:sengzhao-zhaolun': '肇论·般若空义',
  'thread:jingxue-wujing': '经学·五经与两汉经师',
  'thread:suitang-foxue': '隋唐佛学·天台华严唯识',
};
const FIELDS = ['composition', 'structure', 'editions', 'entry', 'dialogue'];
const ALLOWED_KEYS = new Set(['name', ...FIELDS]);
const GROUP_COUNTS = { rujia: 5, daojia: 4, foxue: 5, zhuzi: 7, lixue: 6, thread:12 };

const data = read('data/index/thought-reading-guides.json');
const entries = data.entries || {};
const keys = Object.keys(entries);

ok(data.version === '1.2', `版本号为 1.2（当前 ${data.version}）`);
ok(data.updated === '2027-01-01', 'updated 为 2027-01-01');
ok(typeof data.note === 'string' && data.note.includes('二版 3.2.4') && data.note.includes('39 部'), 'note 说明二版 3.2.4 口径与 39 部全覆盖');
ok(keys.length === 39, `条目数应为 39（当前 ${keys.length}）`);
ok(JSON.stringify(keys.slice().sort()) === JSON.stringify(Object.keys(EXPECTED).sort()), '条目键与全部 39 部人物/专题档完全一致');

const sectGroups = {};
for (const k of keys) {
  const i = k.indexOf(':');
  const sect = i > 0 ? k.slice(0, i) : '';
  const id = i > 0 ? k.slice(i + 1) : '';
  sectGroups[sect] = (sectGroups[sect] || 0) + 1;

  const e = entries[k];
  const label = `[${k}]`;
  ok(EXPECTED[k] && e && e.name === EXPECTED[k], `${label}: 是应覆盖条目且名称正确`);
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
    ok(typeof v === 'string' && !/待补|TODO|这里填写/i.test(v), `${label}.${f}: 不含占位措辞`);
    if (typeof v === 'string') seen.add(v);
  }
  ok(typeof e.entry === 'string' && e.entry.includes('先读'), `${label}.entry: 明确写“先读”路径`);
  const total = FIELDS.reduce((n, f) => n + (typeof e[f] === 'string' ? e[f].length : 0), 0);
  ok(total >= 300, `${label}: 五栏正文合计不少于 300 字（当前 ${total}）`);
}
for (const [sect, n] of Object.entries(GROUP_COUNTS)) {
  ok(sectGroups[sect] === n, `${sect}: ${n} 部（当前 ${sectGroups[sect] || 0}）`);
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

// 第二批补齐的 19 部：抽检关键事实与版本依据
ok(has('zhuzi:lvshichunqiu', 'editions', '高诱', '毕沅') && has('zhuzi:lvshichunqiu', 'structure', '十二纪', '八览', '六论'), '《吕氏春秋》写到高诱/毕沅注与十二纪八览六论');
ok(has('zhuzi:zongheng', 'composition', '刘向', '马王堆') && has('zhuzi:zongheng', 'editions', '姚宏', '鲍彪'), '《战国策·纵横》写到刘向整理、马王堆帛书与姚宏/鲍彪注');
ok(has('zhuzi:gongsunlong', 'composition', '六篇') && has('zhuzi:gongsunlong', 'structure', '白马论', '坚白论') && has('zhuzi:gongsunlong', 'editions', '庞朴'), '《公孙龙子》写到今存六篇与白马/坚白二论');
ok(has('zhuzi:zouyan', 'structure', '五德终始', '大九州') && has('zhuzi:zouyan', 'editions', '封禅书', '顾颉刚'), '《邹子·五德终始》写到两大主线与史料/研究依据');
ok(has('lixue:taitushuo', 'composition', '周敦颐', '二百五十') && has('lixue:taitushuo', 'editions', '朱熹') && has('lixue:taitushuo', 'structure', '无极而太极', '主静'), '《太极图说》写周敦颐、二百五十字与朱熹注');
ok(has('lixue:shirenpian', 'composition', '程颢', '二程') && has('lixue:shirenpian', 'entry', '浑然与物同体') && has('lixue:shirenpian', 'editions', '二程集'), '《识仁篇》写程颢、万物一体与《二程集》');
ok(has('lixue:yichuan', 'composition', '程颐', '涪州') && has('lixue:yichuan', 'editions', '二程集') && has('lixue:yichuan', 'entry', '涵养须用敬'), '《伊川易传》写程颐、涪州成书与“涵养须用敬”');
ok(has('thread:weijin-xuanxue', 'composition', '王弼', '郭象') && has('thread:weijin-xuanxue', 'editions', '王弼集校释', '庄子集释'), '魏晋玄学专题写到王弼/郭象与两家注本');
ok(has('thread:daojiao-yangsheng', 'composition', '葛洪', '陶弘景') && has('thread:daojiao-yangsheng', 'editions', '抱朴子内篇校释', '本草经集注'), '道教养生专题写到葛洪/陶弘景与《抱朴子》《本草经集注》');
ok(has('thread:mingqing-sanjia', 'composition', '黄宗羲', '顾炎武', '王夫之') && has('thread:mingqing-sanjia', 'editions', '船山全书'), '明清三大家专题写到三人与《船山全书》');
ok(has('thread:xixue-dongjian', 'composition', '利玛窦', '徐光启') && has('thread:xixue-dongjian', 'editions', '1607', '李善兰'), '西学东渐专题写到利玛窦/徐光启与《几何原本》前六卷/后九卷');
ok(has('thread:yanfu-tianyan', 'composition', '严复', '赫胥黎') && has('thread:yanfu-tianyan', 'structure', '信、达、雅') && has('thread:yanfu-tianyan', 'editions', '天演论'), '天演论专题写到严复/赫胥黎与“信达雅”');
ok(has('thread:daizhen-mengzi', 'composition', '戴震', '孟子字义疏证') && has('thread:daizhen-mengzi', 'editions', '戴震全书'), '孟子字义疏证专题写到戴震与《戴震全书》');
ok(has('thread:kangliang-bianfa', 'composition', '康有为', '梁启超') && has('thread:kangliang-bianfa', 'editions', '康有为全集', '梁启超全集'), '康梁专题写到康有为/梁启超与两部全集');
ok(has('thread:hanli-daotong', 'composition', '韩愈', '李翱') && has('thread:hanli-daotong', 'editions', '韩昌黎文集校注'), '韩愈李翱专题写到二人与《韩昌黎文集校注》');
ok(has('thread:lujiuyuan-xinji', 'composition', '陆九渊', '鹅湖') && has('thread:lujiuyuan-xinji', 'editions', '陆九渊集'), '陆九渊专题写到鹅湖之会与《陆九渊集》');
ok(has('thread:sengzhao-zhaolun', 'composition', '僧肇', '肇论') && has('thread:sengzhao-zhaolun', 'editions', '肇论校释'), '僧肇专题写到《肇论》与《肇论校释》');
ok(has('thread:jingxue-wujing', 'composition', '五经', '汉武帝') && has('thread:jingxue-wujing', 'editions', '十三经注疏'), '经学专题写到五经、汉武帝与《十三经注疏》');
ok(has('thread:suitang-foxue', 'composition', '天台', '华严', '唯识') && has('thread:suitang-foxue', 'editions', '华严金师子章校释', '大正藏'), '隋唐佛学专题写到天台/华严/唯识与代表整理本');

// 全部 39 部已补齐，不再有“未入首批不伪造”的半覆盖分支；专题键统一为 thread:<id>
for (const k of ['zhuzi:lvshichunqiu', 'lixue:taitushuo', 'thread:weijin-xuanxue', 'thread:suitang-foxue']) {
  ok(k in entries, `补齐条目存在：${k}`);
}
ok(!keys.some((k) => /^(xuanxue|daojiao|shixue|xixue|qimeng|puxue|weixin|daotong|xinxue|banruo|jingxue|suitang):/.test(k)), '专题 12 部统一用 thread:<id> 建键，不用隐藏学派键');

// 前端、样式、MCP 接入与资源版本
const appJs = text('web/guoxue/app.js');
ok(appJs.includes('thought-reading-guides.json'), 'app.js 加载 thought-reading-guides.json');
ok(appJs.includes('const THOUGHT_GUIDE_VER = "v3"'), 'app.js 的 THOUGHT_GUIDE_VER 升到 v3');
for (const fn of ['renderThoughtGuideBlock', 'mountThoughtGuide', 'thoughtGuideKeyFor', 'THOUGHT_GUIDE_FIELDS']) {
  ok(appJs.includes(fn), `app.js 含 ${fn}`);
}
ok(appJs.includes('meta.data === "thread"') && appJs.includes('const keySect = sect === "thread"'), 'thoughtGuideKeyFor 把隐藏专题学派归一为 thread:<id>');
ok(appJs.includes('mountThoughtGuide(el, thoughtGuideKeyFor(b))'), '详情渲染实际调用 thoughtGuideKeyFor（专题节点不会误用 relatedReadingKeyFor）');
ok(appJs.includes('aria-label="典籍导读"') && appJs.includes('<h4>典籍导读</h4>') && appJs.includes('成书与作者') && appJs.includes('版本与注本'), 'app.js 含「典籍导读」标题与五栏中文标题');
ok(!appJs.includes('先选对本子') && !appJs.includes('版本与读法'), 'app.js 已移除副标题与旧标题');
const css = text('web/guoxue/style.css');
ok(css.includes('.reading-guide') && css.includes('.rg-grid') && css.includes('.rg-item'), 'style.css 含典籍导读样式');
ok(css.includes('border-left: 5px solid #d2aa55') && css.includes('background: #fffbf1') && !css.includes('border-left: 5px solid #6d4c7d'), 'style.css 已将典籍导读改为柔和黄色系');
const versions = [];
for (const html of ['index.html', 'gewu.html', 'myth.html', 'shici.html']) {
  const s = text(`web/guoxue/${html}`);
  const cssV = Number((s.match(/style\.css\?v=v(\d+)/) || [])[1] || 0);
  const jsV = Number((s.match(/app\.js\?v=v(\d+)/) || [])[1] || 0);
  versions.push({ html, cssV, jsV });
  ok(cssV > 182 && jsV > 391, `${html}: 资源版本已高于 v182 / v391（当前 v${cssV} / v${jsV}）`);
}
ok(new Set(versions.map((x) => x.cssV)).size === 1 && new Set(versions.map((x) => x.jsV)).size === 1, '四个入口资源版本保持一致');
const mcp = text('web/tools/history-mcp-server.mjs');
ok(mcp.includes('function loadThoughtReadingGuides') && mcp.includes('readingGuide'), 'MCP Server 透传 readingGuide');
ok(mcp.includes('thought-reading-guides.json') && mcp.includes('典籍导读'), 'MCP Server 读取同一份典籍导读数据');
ok(!/未入首批的思想典籍不带 readingGuide/.test(mcp), 'MCP 自测已移除“未入首批不带导读”的旧断言');

if (errors) {
  console.error(`\n✗ verify-thought-guides 失败：${errors} 项（共 ${checks} 项）`);
  process.exit(1);
}
console.log(`✓ verify-thought-guides 全部通过：${checks} 项检查，39 部人物/专题档 × 五栏 + 接入验证`);
