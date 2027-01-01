#!/usr/bin/env node
/**
 * 思想源流 / 诗文鉴赏「全部」总览首页自检（二版 3.2.6 / 3.3.7）
 * 运行：node scripts/verify-homepages.mjs
 *
 * 检查：两份首页导读数据字段完整、分类键与现有数据一致、代表典籍画像存在、
 * 收录数与现有书架 / 体裁统计吻合，HTML 中首页并入既有页签（不新增页签）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

let errors = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) { errors++; console.error('  ✗ ' + msg); }
};

// ---------- 思想源流 ----------
const thoughtSects = ['rujia', 'daojia', 'foxue', 'zhuzi', 'lixue', 'thread'];
const thoughtBooks = [];
for (const s of thoughtSects) {
  const d = read(`data/${s}/index.json`);
  for (const b of d.books || []) thoughtBooks.push({ ...b, _sect: s });
}
const thought = read('data/index/thought-home.json');
const schools = Array.isArray(thought.schools) ? thought.schools : [];
console.log(`\n思想源流首页：${schools.length} 类书架 / ${thoughtBooks.length} 部典籍`);
ok(schools.length === 6, `思想首页六类书架（当前 ${schools.length}）`);
ok(schools.map((s) => s.id).join('|') === thoughtSects.join('|'), '思想首页书架顺序与顶部分类条一致');
const thoughtBookById = new Map(thoughtBooks.map((b) => [b.id, b]));
const thoughtCounts = {};
for (const s of schools) {
  ok(s && typeof s.name === 'string' && s.name.trim(), `${s.id}: name 非空`);
  ok(typeof s.seal === 'string' && s.seal.trim(), `${s.id}: seal 非空`);
  ok(thoughtSects.includes(s.id), `${s.id}: 分类键存在于 six shelves`);
  ok(/^#[0-9a-fA-F]{6}$/.test(s.color || ''), `${s.id}: color 为六位十六进制色`);
  ok(typeof s.rep === 'string' && s.rep.trim(), `${s.id}: 代表文案非空`);
  ok(typeof s.period === 'string' && s.period.trim(), `${s.id}: 断代非空`);
  ok(typeof s.tagline === 'string' && s.tagline.length >= 6, `${s.id}: 定位语完整`);
  ok(typeof s.desc === 'string' && s.desc.length >= 30, `${s.id}: 源流说明完整`);
  ok(Array.isArray(s.steps) && s.steps.length >= 4, `${s.id}: 源流节点至少 4 个`);
  const rep = thoughtBookById.get(s.repBookId);
  ok(!!rep && rep._sect === s.id, `${s.id}: 代表典籍 ${s.repBookId} 属于本书架`);
  ok(!!rep && !!rep.portrait && exists(`data/portraits/${rep.portrait}`), `${s.id}: 代表典籍画像文件存在`);
  thoughtCounts[s.id] = thoughtBooks.filter((b) => b._sect === s.id).length;
}
ok(Object.values(thoughtCounts).join('|') === '5|4|5|7|6|12', `思想六类书架收录数为 5/4/5/7/6/12（当前 ${Object.values(thoughtCounts).join('/')}）`);
const concepts = read('data/index/thought-concepts.json');
ok((concepts.concepts || []).length === 20, '核心概念数仍为 20');
const threads = read('data/index/thought-threads.json');
ok((threads.threads || []).length === 6, '问题线仍为 6 条');

// ---------- 诗文鉴赏 ----------
const shiwenIndex = read('data/shiwen/index.json');
const shiwenBooks = shiwenIndex.books || [];
const shiwen = read('data/shiwen/home.json');
const genres = Array.isArray(shiwen.genres) ? shiwen.genres : [];
console.log(`诗文鉴赏首页：${genres.length} 卷 / ${shiwenBooks.length} 部选本`);
ok(genres.length === 6, `诗文首页六卷（当前 ${genres.length}）`);
ok(genres.map((g) => g.id).join('|') === '诗|词|曲|赋|文|小说', '诗文首页六卷顺序与顶部体裁条一致');
const shiwenBookById = new Map(shiwenBooks.map((b) => [b.id, b]));
const genreCounts = {};
for (const g of genres) {
  ok(g && typeof g.name === 'string' && g.name.trim(), `${g.id}: name 非空`);
  ok(typeof g.seal === 'string' && g.seal.trim(), `${g.id}: seal 非空`);
  ok(/^#[0-9a-fA-F]{6}$/.test(g.color || ''), `${g.id}: color 为六位十六进制色`);
  ok(typeof g.rep === 'string' && g.rep.trim(), `${g.id}: 代表文案非空`);
  ok(typeof g.period === 'string' && g.period.trim(), `${g.id}: 断代非空`);
  ok(typeof g.tagline === 'string' && g.tagline.length >= 6, `${g.id}: 定位语完整`);
  ok(typeof g.desc === 'string' && g.desc.length >= 30, `${g.id}: 源流说明完整`);
  ok(Array.isArray(g.steps) && g.steps.length >= 4, `${g.id}: 源流节点至少 4 个`);
  const rep = shiwenBookById.get(g.repBookId);
  ok(!!rep && rep.mainGenre === g.id, `${g.id}: 代表文人 ${g.repBookId} 主类为 ${g.id}`);
  ok(!!rep && !!rep.portrait && exists(`data/portraits/${rep.portrait}`), `${g.id}: 代表文人画像文件存在`);
  genreCounts[g.id] = shiwenBooks.filter((b) => b.mainGenre === g.id).length;
}
ok(Object.values(genreCounts).join('|') === '30|15|4|4|7|3', `诗文六卷收录数为 30/15/4/4/7/3（当前 ${Object.values(genreCounts).join('/')}）`);
const collections = shiwenBooks.filter((b) => b.cardType === 'collection').length;
ok(shiwenBooks.length === 63 && shiwenBooks.length - collections === 57 && collections === 6, `诗文总览口径 63 部 = 57 位文人 + 6 部作品集（当前 ${shiwenBooks.length}/${shiwenBooks.length - collections}/${collections}）`);

// ---------- 页面并入既有默认态（不新增页签） ----------
const thoughtHtml = fs.readFileSync(path.join(ROOT, 'web/guoxue/index.html'), 'utf8');
const shiciHtml = fs.readFileSync(path.join(ROOT, 'web/guoxue/shici.html'), 'utf8');
const tabCount = (html) => (html.match(/class="tab(?:"| )/g) || []).length;
ok(thoughtHtml.includes('id="thought-home"') && tabCount(thoughtHtml) === 4, '思想源流首页并入典籍长廊，仍为 4 个页签');
ok(shiciHtml.includes('id="shiwen-home"') && tabCount(shiciHtml) === 4, '诗文鉴赏首页并入作者长廊，仍为 4 个页签');
ok(thoughtHtml.includes('id="view-switch"') && thoughtHtml.includes('id="sect-switch"'), '思想源流保留三种读法与学派条');
ok(shiciHtml.includes('id="era-switch"') && shiciHtml.includes('id="shelf-switch"'), '诗文鉴赏保留体裁条与人物/作品集二级条');

if (errors) {
  console.error(`\n失败：${errors} 项未通过（共 ${checks} 项检查）`);
  process.exit(1);
}
console.log(`\n通过：${checks} 项检查全部通过（思想源流、诗文鉴赏首页数据与页面入口一致）。`);
