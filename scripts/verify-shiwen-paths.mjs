#!/usr/bin/env node
/**
 * 诗文鉴赏「诗体线 + 主题线」数据与接入自检（二版 3.3.5）
 * 运行：node scripts/verify-shiwen-paths.mjs
 *
 * 覆盖：10 段诗体线、10 个主题线的条目完整、导读可读、全部作品深链落到
 * data/shiwen/books/*.json 的真实章节且标题匹配；二版 3.3.3 诗史时间线（8 个时段、
 * 六卷已收 / 未收边界、元明清新增作者）；不复制原文、不新增页签/模块；
 * 章节深度链接与首页接入、样式、四入口资源版本号、package.json 脚本同步。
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
const chars = (s) => Array.from(String(s || '')).length;

const EXPECTED_FORM_IDS = ['shijing', 'chuci', 'yuefu', 'gushi19', 'jianan', 'taoyuanming', 'nanbeichao', 'tangshi', 'ci', 'yuanqu'];
const EXPECTED_THEME_IDS = ['songbie', 'biansai', 'denggao', 'huaigu', 'tianyuan', 'yongwu', 'aiqing', 'jiaguo', 'jieling', 'xinglv'];

const paths = read('data/shiwen/paths.json');
const idx = read('data/shiwen/index.json');
const bookById = new Map((idx.books || []).map((b) => [b.id, b]));
const bookCache = new Map();
const chapterCache = new Map();
const loadBook = (id) => {
  if (!bookCache.has(id)) {
    const b = bookById.get(id);
    bookCache.set(id, b ? read(`data/shiwen/${b.src}`) : null);
  }
  return bookCache.get(id);
};
const getChapter = (bookId, chapterIdx) => {
  const key = `${bookId}#${chapterIdx}`;
  if (!chapterCache.has(key)) {
    const b = loadBook(bookId);
    chapterCache.set(key, b && Array.isArray(b.chapters) ? b.chapters[chapterIdx] : null);
  }
  return chapterCache.get(key);
};

ok(paths.version === 'v2', 'paths.json 版本为 v2（含诗史时间线与新增主题线索）');
ok(paths.formLine && paths.formLine.id === 'form' && paths.formLine.title === '诗体线', '诗体线元信息完整');
ok(paths.themes && paths.themes.id === 'theme' && paths.themes.title === '主题线', '主题线元信息完整');
ok(typeof paths.coverageNote === 'string' && paths.coverageNote.includes('本站已收') && paths.coverageNote.includes('69 部选本') && paths.coverageNote.includes('233 个章节'), '含“只编选本站已收章节”的边界说明并同步 69 部 / 233 章统计');

const formNodes = paths.formLine?.nodes || [];
const themes = paths.themes?.items || [];
ok(formNodes.length === 10, `诗体线 10 段（当前 ${formNodes.length}）`);
ok(themes.length === 10, `主题线 10 类（当前 ${themes.length}）`);
ok(JSON.stringify(formNodes.map((n) => n.id)) === JSON.stringify(EXPECTED_FORM_IDS), '诗体线顺序为 诗经→楚辞→汉乐府→古诗十九首→建安→陶渊明→南北朝→唐诗→词→元曲');
ok(JSON.stringify(themes.map((t) => t.id)) === JSON.stringify(EXPECTED_THEME_IDS), '主题线为 送别、边塞、登高、怀古、田园、咏物、爱情、家国、节令、行旅');

const seenFormIds = new Set();
const seenThemeIds = new Set();
let totalWorks = 0;

function checkEntry(entry, kind, idxNo) {
  const tag = kind === 'form' ? `诗体线第 ${idxNo + 1} 段` : `主题线第 ${idxNo + 1} 类`;
  ok(typeof entry.id === 'string' && /^[a-z0-9]+$/.test(entry.id), `${tag} id 合法`);
  ok(typeof entry.name === 'string' && chars(entry.name) >= 1 && chars(entry.name) <= 6, `${tag} 名称可读`);
  ok(typeof entry.summary === 'string' && chars(entry.summary) >= 30 && chars(entry.summary) <= 130, `${tag}「${entry.name}」导读 30–130 字`);
  if (kind === 'form') {
    ok(typeof entry.period === 'string' && chars(entry.period) >= 4, `${tag}「${entry.name}」标注时段`);
    ok(/^#[0-9a-fA-F]{6}$/.test(entry.color || ''), `${tag}「${entry.name}」有合法强调色`);
  }
  const works = Array.isArray(entry.works) ? entry.works : [];
  const [minW, maxW] = kind === 'form' ? [3, 6] : [4, 8];
  ok(works.length >= minW && works.length <= maxW, `${tag}「${entry.name}」选篇 ${minW}–${maxW} 篇（当前 ${works.length}）`);
  const seen = new Set();
  for (const [i, w] of works.entries()) {
    const wt = `${tag}「${entry.name}」第 ${i + 1} 篇`;
    const cell = `${w.book}#${w.chapter}`;
    ok(!seen.has(cell), `${wt} 组内不重复（${cell}）`);
    seen.add(cell);
    ok(bookById.has(w.book), `${wt} 书 id 存在（${w.book}）`);
    ok(Number.isInteger(w.chapter) && w.chapter >= 0, `${wt} chapter 为 0 起整数`);
    const book = loadBook(w.book);
    const ch = getChapter(w.book, w.chapter);
    ok(!!book, `${wt} 书稿可读（${w.book}）`);
    ok(!!ch, `${wt} 章节下标不越界（${cell}）`);
    if (ch) {
      ok(typeof w.label === 'string' && w.label.length >= 2 && ch.title.includes(w.label), `${wt} 标题与书稿一致（${w.label}）`);
      ok(typeof ch.original === 'string' && ch.original.length > 0 && !('original' in w) && !('lines' in w), `${wt} 不复制原文，仅做深链`);
    }
    ok(typeof w.note === 'string' && chars(w.note) >= 8 && chars(w.note) <= 36, `${wt} 一句话说明 8–36 字`);
  }
  totalWorks += works.length;
}

formNodes.forEach((n, i) => { ok(!seenFormIds.has(n.id), `诗体线 id 不重复（${n.id}）`); seenFormIds.add(n.id); checkEntry(n, 'form', i); });
themes.forEach((t, i) => { ok(!seenThemeIds.has(t.id), `主题线 id 不重复（${t.id}）`); seenThemeIds.add(t.id); checkEntry(t, 'theme', i); });
ok(totalWorks >= 98, `两条线合计至少 98 个站内篇目入口（当前 ${totalWorks}）`);
ok(new Set(formNodes.map((n) => n.name)).size === 10, '诗体线 10 段名称各不相同');
ok(new Set(themes.map((t) => t.name)).size === 10, '主题线 10 类名称各不相同');

// ---------- 二版 3.3.3：诗史时间线（本站已收 / 未收）与元明清新增作者 ----------
const CHRONO_IDS = ['preqin', 'hanwei', 'nanbeichao', 'tang', 'song', 'yuan', 'ming', 'qing'];
const CHRONO_COUNTS = { preqin: 2, hanwei: 10, nanbeichao: 3, tang: 19, song: 18, yuan: 6, ming: 5, qing: 6 };
const chrono = paths.chronology;
ok(chrono && chrono.id === 'chronology' && chrono.title === '诗史时间线', 'paths.json 含「诗史时间线」元信息');
ok(typeof chrono?.subtitle === 'string' && chars(chrono.subtitle) >= 12, '诗史时间线含说明副题');
const periods = chrono?.periods || [];
ok(periods.length === 8, `诗史时间线 8 个时段（当前 ${periods.length}）`);
ok(JSON.stringify(periods.map((p) => p.id)) === JSON.stringify(CHRONO_IDS), '诗史时间线顺序为先秦→汉魏→南北朝→唐→五代两宋→元→明→清');
const eraSet = new Set((idx.books || []).map((b) => b.era));
const matchPeriodBooks = (p) => (idx.books || []).filter((b) => b.era === p.matchEra && (!p.matchCard || String(b.cardMeta || '').includes(p.matchCard)));
const coverCount = new Map();
let matchedTotal = 0;
for (const p of periods) {
  const tag = `诗史时间线「${p.name}」`;
  ok(typeof p.name === 'string' && chars(p.name) >= 1 && chars(p.name) <= 6, `${tag}名称可读`);
  ok(typeof p.span === 'string' && chars(p.span) >= 4, `${tag}标注起止时段`);
  ok(/^#[0-9a-fA-F]{6}$/.test(p.color || ''), `${tag}有合法强调色`);
  ok(eraSet.has(p.matchEra), `${tag}匹配的 era 存在（${p.matchEra}）`);
  ok(typeof p.summary === 'string' && chars(p.summary) >= 25 && chars(p.summary) <= 80, `${tag}边界说明 25–80 字`);
  ok(typeof p.summary === 'string' && p.summary.includes('已收') && p.summary.includes('未收'), `${tag}同时交代本站已收与未收`);
  const list = matchPeriodBooks(p);
  ok(list.length === CHRONO_COUNTS[p.id], `${tag}${CHRONO_COUNTS[p.id]} 部选本（当前 ${list.length}）`);
  matchedTotal += list.length;
  for (const b of list) coverCount.set(b.id, (coverCount.get(b.id) || 0) + 1);
}
ok(matchedTotal === (idx.books || []).length, `诗史时间线覆盖全部 ${idx.books?.length} 部选本（当前匹配 ${matchedTotal}）`);
ok((idx.books || []).every((b) => coverCount.get(b.id) === 1), '诗史时间线各时段互不重复覆盖每部选本');
const periodById = new Map(periods.map((p) => [p.id, p]));
const periodGenreCount = (pid, g) => matchPeriodBooks(periodById.get(pid)).filter((b) => b.mainGenre === g).length;
ok(periodGenreCount('yuan', '诗') === 2 && periodGenreCount('yuan', '曲') === 4, '元时段：2 部诗（元好问、王冕）+ 4 部曲');
ok(periodGenreCount('ming', '诗') === 3 && periodGenreCount('ming', '小说') === 2, '明时段：3 部诗（于谦、高启、唐寅）+ 2 部小说');
ok(periodGenreCount('qing', '诗') === 4 && periodGenreCount('qing', '词') === 1 && periodGenreCount('qing', '小说') === 1, '清时段：4 部诗 + 纳兰词 + 红楼梦');
for (const [id, label, periodId] of [
  ['yuanhaowen', '元好问', 'yuan'], ['wangmian', '王冕', 'yuan'],
  ['gaoqi', '高启', 'ming'], ['tangyin', '唐寅', 'ming'],
  ['zhengxie', '郑燮', 'qing'], ['huangjingren', '黄景仁', 'qing'],
]) {
  const entry = bookById.get(id);
  ok(!!entry, `新增作者 ${label}（${id}）已登记 index.json`);
  ok(!!entry && entry.mainGenre === '诗', `新增作者 ${label} 归入诗卷`);
  ok(!!entry && matchPeriodBooks(periodById.get(periodId)).some((b) => b.id === id), `新增作者 ${label} 落在诗史时间线「${periodById.get(periodId)?.name}」段`);
  const bk = loadBook(id);
  ok(!!bk && Array.isArray(bk.chapters) && bk.chapters.length >= 3, `新增作者 ${label} 至少 3 篇代表作（当前 ${bk?.chapters?.length || 0}）`);
}
const themeNewLinks = [['yongwu', 'wangmian', 0], ['yongwu', 'zhengxie', 0], ['jiaguo', 'yuanhaowen', 0], ['jieling', 'tangyin', 1]];
for (const [tid, bid, ci] of themeNewLinks) {
  const t = themes.find((x) => x.id === tid);
  ok(!!t && t.works.some((w) => w.book === bid && w.chapter === ci), `主题线「${t?.name || tid}」已纳入新增篇目 ${bid}#${ci}`);
}

// 前端接入：首页内嵌目录层，不新增页签/模块，点击落到具体章节
const appJs = text('web/guoxue/app.js');
ok(appJs.includes('function ensureShiwenPathsData()'), 'app.js 含 ensureShiwenPathsData()');
ok(appJs.includes('function renderShiwenPaths()'), 'app.js 含 renderShiwenPaths()');
ok(appJs.includes('function shiwenPathHref('), 'app.js 含 shiwenPathHref()');
ok(appJs.includes('renderShiwenPaths();'), '首页渲染调用 renderShiwenPaths()');
ok(appJs.includes('data-shiwen-path-mode'), 'app.js 含诗体线/主题线切换');
ok(appJs.includes('data-shiwen-form'), 'app.js 含诗体节点切换');
ok(appJs.includes('data-shiwen-theme'), 'app.js 含主题切换');
ok(appJs.includes('function shiwenChronoBooks('), 'app.js 含诗史时间线分时段取书逻辑 shiwenChronoBooks()');
ok(appJs.includes('function renderShiwenChronologyHtml('), 'app.js 含诗史时间线渲染函数 renderShiwenChronologyHtml()');
ok(appJs.includes('function renderShiwenChronology('), 'app.js 含诗史时间线挂载函数 renderShiwenChronology()');
ok(appJs.includes('已收 ${total} 部') && appJs.includes('"未收"'), 'app.js 显示各时段「已收 / 未收」状态');
ok(appJs.includes('renderShiwenChronology();'), '首页渲染流程调用诗史时间线');
ok(appJs.includes('data-shiwen-form'), 'app.js 含诗体节点切换');
ok(appJs.includes('qs.set("chapter", String(chapterIdx))'), '目录深链带 chapter 参数');
ok(appJs.includes('data-ch-i="${i}"'), '章节节点带 data-ch-i 下标');
ok(appJs.includes('params.get("chapter")'), 'applyDeepLink 支持 chapter 参数滚动定位');
ok(appJs.includes('is-target-chapter'), '目标章节有定位高亮类');
ok(!/data-tab=["'](?:paths|forms|themes|shiwenpaths)/.test(appJs), '没有为两条线新增页签');

const shiciHtml = text('web/guoxue/shici.html');
ok(shiciHtml.includes('id="shiwen-paths"'), '诗文首页含 #shiwen-paths 区块');
ok(shiciHtml.includes('id="shiwen-chronology"'), '诗文脉络导读内嵌 #shiwen-chronology 诗史时间线');
ok(shiciHtml.includes('id="shiwen-paths-panel"'), '诗文首页含 #shiwen-paths-panel');
const shiciTabCount = (shiciHtml.match(/class="tab(?:\s|")/g) || []).length;
ok(shiciTabCount <= 6, `shici.html 顶层页签未新增（当前 ${shiciTabCount} 个）`);

const css = text('web/guoxue/style.css');
ok(css.includes('.shiwen-paths-section'), 'style.css 含两条线区块样式');
ok(css.includes('.shiwen-form-track'), 'style.css 含诗体线轨道样式');
ok(css.includes('.shiwen-theme-chips'), 'style.css 含主题线分类样式');
ok(css.includes('.shiwen-path-detail'), 'style.css 含目录详情样式');
ok(css.includes('.shiwen-path-work'), 'style.css 含篇目卡片样式');
ok(css.includes('.shiwen-path-works { grid-template-columns: 1fr;'), 'style.css 含移动端单列规则');
ok(css.includes('.shiwen-chronology'), 'style.css 含诗史时间线容器样式');
ok(css.includes('.shiwen-chrono-node'), 'style.css 含诗史时间线时段卡样式');
ok(css.includes('.shiwen-chrono-genre.is-on') && css.includes('.shiwen-chrono-genre.is-off'), 'style.css 区分已收 / 未收体裁格');
ok(css.includes('.chapter.is-target-chapter'), 'style.css 含章节定位高亮样式');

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
ok(Number((versions[0].css || '').replace(/^v/, '')) > 178, `style.css 版本号已从 v178 递增（当前 ${versions[0].css}）`);
ok(Number((versions[0].js || '').replace(/^v/, '')) > 386, `app.js 版本号已从 v386 递增（当前 ${versions[0].js}）`);

const pkg = read('package.json');
ok(pkg.scripts && pkg.scripts['verify:shiwen-paths'] === 'node scripts/verify-shiwen-paths.mjs', 'package.json 注册了 verify:shiwen-paths');

if (errors) {
  console.error(`\n诗文诗体线 / 主题线校验失败：${errors} 项（共 ${checks} 项检查）`);
  process.exit(1);
}
console.log(`诗文诗体线 / 主题线校验通过：10 段诗体线 + 10 个主题线、${totalWorks} 个站内章节深链全部落书落篇；首页内嵌目录层、章节定位与资源版本号均正常（共 ${checks} 项检查）。`);
