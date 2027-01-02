#!/usr/bin/env node
/**
 * 诗文鉴赏「单篇阅读辅助」数据与接入自检（二版 3.3.4 第二批）
 * 运行：node scripts/verify-shiwen-reading-aids.mjs
 *
 * 覆盖：两批 50 篇（按站点六卷口径：诗 10 篇；词 / 曲 / 赋 / 文 / 小说 各 8 篇）、
 * 每篇六类内容（字词注音、典故·人物·地名、诗体·格律、异文·版本、
 * 同题对照 2–3 条、后世回响）完整可读；字词条目能在原文中落地、
 * 对照目标为本站真实章节且无自链、章节内直接嵌入且不新增模块/页签、
 * 样式与四个 HTML 入口的资源版本号同步。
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
  // 诗 10 篇（含诗人卷下的《洛神赋》《阿房宫赋》）
  'shijing#0': '诗', 'quyuan#0': '诗', 'libai#0': '诗', 'dufu#2': '诗',
  'shijing#1': '诗', 'caocao#0': '诗', 'dufu#0': '诗', 'lishangyin#0': '诗',
  'caozhi#1': '诗', 'dumu#0': '诗',
  // 词 8 篇
  'liyu#1': '词', 'sushi#0': '词', 'liqingzhao#1': '词', 'xinqiji#2': '词',
  'sushi#2': '词', 'liuyong#0': '词', 'xinqiji#1': '词', 'qinguan#0': '词',
  // 曲 8 篇
  'baipu#0': '曲', 'guanhanqing#0': '曲', 'mazhiyuan#0': '曲', 'zhangkejiu#1': '曲',
  'baipu#1': '曲', 'guanhanqing#2': '曲', 'mazhiyuan#1': '曲', 'zhangkejiu#0': '曲',
  // 赋 8 篇
  'simaxiangru#0': '赋', 'bangu#0': '赋', 'zhangheng#0': '赋', 'yangxiong#0': '赋',
  'simaxiangru#1': '赋', 'bangu#1': '赋', 'zhangheng#1': '赋', 'yangxiong#1': '赋',
  // 文 8 篇
  'zhugeliang#2': '文', 'hanyu#0': '文', 'liuzongyuan#0': '文', 'fanzhongyan#0': '文',
  'zhugeliang#0': '文', 'hanyu#1': '文', 'ouyangxiu#0': '文', 'liuzongyuan#2': '文',
  // 小说 8 篇
  'luoguanzhong#1': '小说', 'luoguanzhong#3': '小说', 'shinaian#2': '小说', 'caoxueqin#2': '小说',
  'shinaian#1': '小说', 'shinaian#0': '小说', 'luoguanzhong#0': '小说', 'caoxueqin#1': '小说',
};
const FIELDS = ['words', 'references', 'form', 'edition', 'comparisons', 'reception'];

const idx = read('data/shiwen/index.json');
const genreById = new Map((idx.books || []).map((b) => [b.id, b.mainGenre]));
const bookCache = new Map();
const getBook = (id) => {
  if (!bookCache.has(id)) bookCache.set(id, read(`data/shiwen/books/${id}.json`));
  return bookCache.get(id);
};
const getChapter = (bookId, chapterIdx) => {
  const b = getBook(bookId);
  return b && Array.isArray(b.chapters) ? b.chapters[chapterIdx] : null;
};

const found = [];
const genreCounts = {};
let totalWords = 0;
let totalRefs = 0;
let totalComparisons = 0;

for (const id of [...new Set(Object.keys(EXPECTED).map((k) => k.split('#')[0]))]) {
  const book = getBook(id);
  ok(!!book, `[${id}] 详情文件存在`);
  (book.chapters || []).forEach((c, i) => {
    const key = `${id}#${i}`;
    const has = Object.prototype.hasOwnProperty.call(c, 'readingAids');
    if (!has) return;
    found.push(key);
    const label = `[${key}]`;
    const genre = genreById.get(id);
    ok(EXPECTED[key] === genre, `${label}: 属于阅读辅助清单，且书目标签为「${genre}」`);
    ok(genre === EXPECTED[key], `${label}: 归入预期分卷（${EXPECTED[key]}）`);
    genreCounts[genre] = (genreCounts[genre] || 0) + 1;

    const aids = c.readingAids;
    ok(aids && typeof aids === 'object' && !Array.isArray(aids), `${label}: readingAids 为对象`);
    if (!aids || typeof aids !== 'object') return;
    ok(Object.keys(aids).sort().join(',') === FIELDS.slice().sort().join(','), `${label}: 只含六类辅助字段`);
    ok(Object.keys(aids).length === FIELDS.length, `${label}: 六类字段齐全`);

    ok(Array.isArray(aids.words) && aids.words.length >= 4, `${label}.words: 至少 4 条字词注音`);
    for (const item of Array.isArray(aids.words) ? aids.words : []) {
      const w = String(item.w || '').trim();
      const p = String(item.p || '').trim();
      const note = String(item.note || '').trim();
      ok(!!w && !!p && !!note, `${label}.words: 条目含 w / p / note`);
      ok(c.original.includes(w), `${label}.words: 「${w}」出自本章原文`);
      ok(!/[\u4e00-\u9fff]/.test(p), `${label}.words: 「${w}」拼音不含汉字`);
      ok(!/[\r\n\t]/.test(note), `${label}.words: 「${w}」释义为单段文本`);
      totalWords++;
    }

    ok(Array.isArray(aids.references) && aids.references.length >= 2, `${label}.references: 至少 2 条典故/人物/地名或背景说明`);
    for (const item of Array.isArray(aids.references) ? aids.references : []) {
      const w = String(item.w || '').trim();
      const note = String(item.note || '').trim();
      ok(!!w && !!note, `${label}.references: 条目含 w / note`);
      ok(note.length >= 12, `${label}.references: 「${w}」注释为非空完整说明`);
      ok(!/[\r\n\t]/.test(note), `${label}.references: 「${w}」注释为单段文本`);
      totalRefs++;
    }

    for (const f of ['form', 'edition']) {
      const v = aids[f];
      ok(typeof v === 'string' && v.trim().length >= 30, `${label}.${f}: 为非空文本且不少于 30 字`);
      ok(typeof v === 'string' && !/[\r\n\t]/.test(v), `${label}.${f}: 单段无换行`);
    }

    const body = [aids.form, aids.edition].join('');
    ok(body.length >= 80, `${label}: 格律与版本两类说明合计不少于 80 字`);

    // 同题对照：2–3 条，目标为站内真实章节，不能自链
    const cmps = Array.isArray(aids.comparisons) ? aids.comparisons : [];
    ok(cmps.length >= 2 && cmps.length <= 3, `${label}.comparisons: 2–3 条同题对照（当前 ${cmps.length}）`);
    for (const cmp of cmps) {
      const targetKey = `${cmp.book}#${cmp.chapter}`;
      const target = getChapter(cmp.book, cmp.chapter);
      ok(!!String(cmp.label || '').trim(), `${label}.comparisons: 目标 ${targetKey} 有标题`);
      ok(!!String(cmp.note || '').trim() && String(cmp.note).trim().length >= 10, `${label}.comparisons: 目标 ${targetKey} 有完整对照说明`);
      ok(!/[\r\n\t]/.test(String(cmp.note || '')), `${label}.comparisons: 目标 ${targetKey} 的说明为单段文本`);
      ok(!!target, `${label}.comparisons: 目标章节 ${targetKey} 存在`);
      ok(targetKey !== key, `${label}.comparisons: 不与自身对照（${targetKey}）`);
      totalComparisons++;
    }

    // 后世回响（可选字段在数据中统一填写）
    const reception = aids.reception;
    ok(typeof reception === 'string' && reception.trim().length >= 30, `${label}.reception: 后世回响不少于 30 字`);
    ok(typeof reception === 'string' && reception.trim().length <= 240, `${label}.reception: 后世回响不超过 240 字`);
    ok(typeof reception === 'string' && !/[\r\n\t]/.test(reception), `${label}.reception: 单段无换行`);
  });
}

ok(found.length === 50, `阅读辅助篇数应为 50（当前 ${found.length}）`);
ok(JSON.stringify(found.slice().sort()) === JSON.stringify(Object.keys(EXPECTED).sort()), '实际带 readingAids 的章节与 50 篇清单完全一致');
for (const [genre, n] of [['诗', 10], ['词', 8], ['曲', 8], ['赋', 8], ['文', 8], ['小说', 8]]) {
  ok(genreCounts[genre] === n, `${genre}卷阅读辅助 ${n} 篇（当前 ${genreCounts[genre] || 0}）`);
}

// 前端接入：章节内直接渲染，不新增页签/模块
const appJs = text('web/guoxue/app.js');
ok(appJs.includes('function renderReadingAids(c)'), 'app.js 含 renderReadingAids(c)');
ok(appJs.includes('function renderReadingAidExtras(aids)'), 'app.js 含 renderReadingAidExtras(aids)');
ok(appJs.includes('const READING_AID_FIELDS'), 'app.js 定义四类阅读辅助标题');
ok(appJs.includes('${renderReadingAids(c)}'), '章节模板调用 renderReadingAids(c)');
ok(appJs.includes('${renderReadingAidExtras(aids)}'), 'renderReadingAids 调用 renderReadingAidExtras(aids)');
ok(appJs.includes('同题对照') && appJs.includes('后世回响'), 'app.js 渲染同题对照与后世回响');
const glossPos = appJs.indexOf('${renderChapterBox("gloss"');
const aidsPos = appJs.indexOf('${renderReadingAids(c)}');
const notesPos = appJs.indexOf('${renderChapterNotes(c)}');
ok(glossPos > 0 && aidsPos > glossPos && notesPos > aidsPos, '阅读辅助紧接译文，位于名句旁批之前');
ok(!/data-tab=["'](?:aids|reading|shiwenaids)/.test(appJs), '没有为阅读辅助新增页签');

const css = text('web/guoxue/style.css');
ok(css.includes('.chapter .reading-aids'), 'style.css 含阅读辅助容器样式');
ok(css.includes('.chapter .reading-aid-card'), 'style.css 含阅读辅助四格卡片样式');
ok(css.includes('.chapter .reading-aid-extras'), 'style.css 含同题对照/后世回响扩展区样式');
ok(css.includes('.chapter .reading-aid-compare-item'), 'style.css 含对照条目样式');
ok(css.includes('.chapter .reading-aid-compare-arrow'), 'style.css 含对照箭头样式');
ok(css.includes('grid-template-columns: 1fr'), 'style.css 含移动端单列规则');

// 四个入口的静态资源版本号同步
const htmlFiles = ['index.html', 'gewu.html', 'myth.html', 'shici.html'];
const versions = htmlFiles.map((f) => {
  const s = text(`web/guoxue/${f}`);
  const cssMatch = s.match(/style\.css\?v=(v\d+)/);
  const jsMatch = s.match(/app\.js\?v=(v\d+)/);
  ok(!!cssMatch && !!jsMatch, `web/guoxue/${f}: 能在页面中找到带版本号的样式与脚本引用`);
  return { f, css: cssMatch?.[1], js: jsMatch?.[1] };
});
ok(new Set(versions.map((v) => v.css)).size === 1, '四个入口 style.css 版本号一致');
ok(new Set(versions.map((v) => v.js)).size === 1, '四个入口 app.js 版本号一致');
const cssNum = Number((versions[0].css || '').replace(/^v/, ''));
const jsNum = Number((versions[0].js || '').replace(/^v/, ''));
ok(cssNum > 186, `style.css 版本号已从 v186 递增（当前 ${versions[0].css}）`);
ok(jsNum > 395, `app.js 版本号已从 v395 递增（当前 ${versions[0].js}）`);

const pkg = read('package.json');
ok(pkg.scripts && pkg.scripts['verify:shiwen-reading-aids'] === 'node scripts/verify-shiwen-reading-aids.mjs', 'package.json 注册了 verify:shiwen-reading-aids');

if (errors) {
  console.error(`\n诗文阅读辅助校验失败：${errors} 项（共 ${checks} 项检查）`);
  process.exit(1);
}
console.log(`诗文阅读辅助校验通过：${found.length} 篇（诗 10 篇，词/曲/赋/文/小说各 8 篇）、${totalWords} 条字词注音、${totalRefs} 条典故/人物/地名说明、${totalComparisons} 条同题对照；六类字段、章节内嵌入与资源版本均正常（共 ${checks} 项检查）。`);
