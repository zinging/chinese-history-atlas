#!/usr/bin/env node
/**
 * 诗文鉴赏「篇外名句逐条校核」数据与接入自检（二版 3.3.6）
 * 运行：node scripts/verify-shiwen-quotes.mjs
 *
 * 覆盖：55 部诗文书 109 条篇外名句的作者、篇名、来源类型（exact / excerpt / proverb / record）、
 * 版本依据（通行整理本）与存疑说明齐备；节引不得冒充完整原文，史传/笔记记载与书中引谚
 * 必须写明性质，相传/旧题作者必须保留说明；同书不重复、不互含，且不与章节原文重复；
 * 详情页按作者+篇名展示并标出节引/引谚/记载与校核说明。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'data', 'shiwen', 'books');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const text = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const norm = (s) => String(s || '')
  .replace(/[\s，。；：、！？“”‘’《》（）()「」『』·—―…,.!?;:"'[\]{}<>/\\|]/g, '');

let errors = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) { errors++; console.error('  ✗ ' + msg); }
};
const chars = (s) => Array.from(String(s || '')).length;

const VALID_TYPES = new Set(['exact', 'excerpt', 'proverb', 'record']);
const counts = { books: 0, extras: 0, exact: 0, excerpt: 0, proverb: 0, record: 0 };
const bookFiles = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();

for (const file of bookFiles) {
  const id = file.replace(/\.json$/, '');
  const book = read(`data/shiwen/books/${file}`);
  const chapters = book.chapters || [];
  const extras = Array.isArray(book.extras) ? book.extras : [];
  if (!extras.length) continue;
  counts.books += 1;
  const chapterTexts = chapters.map((c) => norm(c.original));
  const seen = [];
  for (const [i, g] of extras.entries()) {
    const tag = `${id} 篇外名句第 ${i + 1} 条`;
    counts.extras += 1;
    ok(g && typeof g === 'object', `${tag} 为结构化对象`);
    if (!g || typeof g !== 'object') continue;
    const textValue = String(g.text || '').trim();
    ok(!!textValue, `${tag} 有名句正文`);
    ok(typeof g.author === 'string' && g.author.trim().length > 0, `${tag}「${textValue.slice(0, 12)}」有作者`);
    ok(typeof g.source === 'string' && /^《[^《》]+》[^《》]*$/.test(g.source.trim()), `${tag}「${textValue.slice(0, 12)}」篇名规范（${g.source || '空'}）`);
    const type = String(g.sourceType || '');
    ok(VALID_TYPES.has(type), `${tag}「${textValue.slice(0, 12)}」来源类型合法（${type || '空'}）`);
    if (VALID_TYPES.has(type)) counts[type] += 1;
    ok(g.edition === '通行整理本', `${tag}「${textValue.slice(0, 12)}」标明版本依据为通行整理本`);
    ok(typeof g.explain === 'string' && chars(g.explain) >= 16, `${tag}「${textValue.slice(0, 12)}」保留通俗解说`);
    const hasEllipsis = /…/.test(textValue);
    if (type === 'exact') {
      ok(!hasEllipsis, `${tag}「${textValue.slice(0, 12)}」标 exact 不得含省略号`);
    }
    if (type === 'excerpt') {
      ok(hasEllipsis, `${tag}「${textValue.slice(0, 12)}」标 excerpt 应在正文保留省略号`);
      ok(!!String(g.sourceNote || '').trim(), `${tag}「${textValue.slice(0, 12)}」节引必须写校核说明`);
    }
    if (type === 'proverb' || type === 'record') {
      ok(!!String(g.sourceNote || '').trim(), `${tag}「${textValue.slice(0, 12)}」${type} 必须写校核说明`);
    }
    if (/（相传）|（旧题）/.test(String(g.author || ''))) {
      ok(/相传|旧题|存疑|一作/.test(String(g.sourceNote || '')), `${tag}「${textValue.slice(0, 12)}」存疑作者须在说明中交代依据`);
    }
    const n = norm(textValue);
    ok(n.length >= 4, `${tag} 正文长度合理`);
    for (const prev of seen) {
      ok(!(n.includes(prev.n) || prev.n.includes(n)), `${tag}「${textValue.slice(0, 12)}」与同书「${prev.text.slice(0, 12)}」不重复或互含`);
    }
    seen.push({ n, text: textValue });
    ok(!chapterTexts.some((c) => c.includes(n)), `${tag}「${textValue.slice(0, 12)}」不复述章节原文`);
  }
}

ok(counts.books === 55, `覆盖 55 部含篇外名句的诗文书（当前 ${counts.books}）`);
ok(counts.extras === 109, `逐条校核 109 条篇外名句（当前 ${counts.extras}）`);
ok(counts.excerpt === 2, `节引 2 条（当前 ${counts.excerpt}）`);
ok(counts.proverb === 3, `引谚 3 条（当前 ${counts.proverb}）`);
ok(counts.record === 3, `史传/笔记记载 3 条（当前 ${counts.record}）`);
ok(counts.exact === 101, `原文 101 条（当前 ${counts.exact}）`);

const appJs = text('web/guoxue/app.js');
ok(appJs.includes('g-extra-badge'), '详情页渲染节引/引谚/记载角标');
ok(appJs.includes('g-extra-note'), '详情页显示校核说明');
ok(appJs.includes('出处校核：'), '作者/篇名/版本依据带校核提示');
ok(appJs.includes('g.sourceType'), '详情页按来源类型区分展示');
ok(appJs.includes('语，见'), '史传/笔记记载按“某人语，见某书”展示');

const css = text('web/guoxue/style.css');
ok(css.includes('.quote-list .g-extra-badge'), 'style.css 有来源类型角标样式');
ok(css.includes('.quote-list .g-extra-note'), 'style.css 有校核说明样式');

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
ok(Number((versions[0].css || '').replace(/^v/, '')) > 179, `style.css 版本号已从 v179 递增（当前 ${versions[0].css}）`);
ok(Number((versions[0].js || '').replace(/^v/, '')) > 387, `app.js 版本号已从 v387 递增（当前 ${versions[0].js}）`);

const pkg = read('package.json');
ok(pkg.scripts && pkg.scripts['verify:shiwen-quotes'] === 'node scripts/verify-shiwen-quotes.mjs', 'package.json 注册了 verify:shiwen-quotes');

if (errors) {
  console.error(`\n篇外名句校核失败：${errors} 项（共 ${checks} 项检查）`);
  process.exit(1);
}
console.log(`诗文篇外名句校核通过：${counts.books} 部书、${counts.extras} 条（原文 ${counts.exact} / 节引 ${counts.excerpt} / 引谚 ${counts.proverb} / 记载 ${counts.record}），作者、篇名、来源类型与通行整理本依据齐备（共 ${checks} 项检查）。`);
