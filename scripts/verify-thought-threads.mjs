#!/usr/bin/env node
/**
 * 思想源流「问题线平衡」数据与接入自检（二版 3.2.3）
 * 运行：node scripts/verify-thought-threads.mjs
 *
 * 覆盖：六条问题线节点数 11 / 12 / 10 / 10 / 8 / 8（合计 59），无偏薄线；
 * 每条线的节点都指向已有 39 本思想人物档，单线内不重复、无待补占位；
 * 出世 / 中外 / 晚清补入的节点齐备，晚清线已改名为「晚清古今之变」；
 * 数据版本、THREAD_VER、四个入口资源版本和校验脚本说明保持同步。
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
  { id: 'order', label: '秩序', count: 11 },
  { id: 'sage', label: '成圣', count: 12 },
  { id: 'being', label: '有无', count: 10 },
  { id: 'world', label: '出世', count: 10, must: ['laozi', 'daxue-zhongyong', 'jingangjing', 'zhuziyulei'] },
  { id: 'china_world', label: '中外', count: 8, must: ['sengzhao-zhaolun', 'suitang-foxue', 'liuzutanjing'] },
  { id: 'modern', label: '晚清', count: 8, must: ['hanli-daotong', 'xixue-dongjian', 'yanfu-tianyan'] },
];

const bookKeys = new Map();
for (const dir of ['rujia', 'daojia', 'foxue', 'zhuzi', 'lixue', 'thread']) {
  const idx = read(`data/${dir}/index.json`);
  for (const b of idx.books || []) bookKeys.set(`${dir}/${b.id}`, b);
}
ok(bookKeys.size === 39, `思想源流六个书架共 39 本人物档（当前 ${bookKeys.size}）`);

const doc = read('data/index/thought-threads.json');
ok(doc.meta && doc.meta.version === '1.7', `问题线数据版本更新到 1.7（当前 ${doc.meta && doc.meta.version}）`);
ok(doc.meta && doc.meta.updated === '2027-01-01', `问题线数据日期为 2027-01-01（当前 ${doc.meta && doc.meta.updated}）`);
ok(doc.meta && typeof doc.meta.rule === 'string' && doc.meta.rule.includes('39 本'), '保留“节点只指向站内已有 39 本人物档”的规则说明');

const threads = Array.isArray(doc.threads) ? doc.threads : [];
ok(threads.length === 6, `问题线仍为 6 条（当前 ${threads.length}）`);
ok(EXPECTED.every((e, i) => threads[i] && threads[i].id === e.id), '六条问题线顺序保持：秩序 → 成圣 → 有无 → 出世 → 中外 → 晚清');

const covered = new Set();
let totalNodes = 0;
for (const [i, exp] of EXPECTED.entries()) {
  const t = threads[i] || {};
  const tag = `第 ${i + 1} 条「${exp.id}」`;
  ok(t.label === exp.label, `${tag} 标签为「${exp.label}」（当前「${t.label}」）`);
  ok(typeof t.title === 'string' && chars(t.title) >= 5 && chars(t.title) <= 26, `${tag} 标题长度适中（当前 ${chars(t.title)} 字）`);
  ok(typeof t.question === 'string' && t.question.includes('？') && chars(t.question) >= 10 && chars(t.question) <= 36, `${tag} 问题句清楚且不过长`);
  ok(typeof t.intro === 'string' && chars(t.intro) >= 50 && chars(t.intro) <= 150, `${tag} 导语长度适中（当前 ${chars(t.intro)} 字）`);
  ok(!/待补|暂未收录|TODO/i.test(`${t.title}${t.question}${t.intro}`), `${tag} 导语无待补或占位措辞`);

  const nodes = Array.isArray(t.nodes) ? t.nodes : [];
  ok(nodes.length === exp.count, `${tag} 节点数为 ${exp.count}（当前 ${nodes.length}）`);
  totalNodes += nodes.length;

  const seenBooks = new Set();
  const seenLabels = new Set();
  for (const [idx, n] of nodes.entries()) {
    const ntag = `${tag} 第 ${idx + 1} 个节点「${n.label || '空'}」`;
    ok(!n.gap && typeof n.bookId === 'string' && n.bookId.length > 0, `${ntag} 为真实节点（无待补占位）`);
    ok(typeof n.year === 'string' && n.year.trim().length > 0 && chars(n.year) <= 16, `${ntag} 有年代标注`);
    ok(typeof n.label === 'string' && n.label.trim().length > 0, `${ntag} 有名称`);
    ok(typeof n.tag === 'string' && n.tag.trim().length > 0 && chars(n.tag) <= 12, `${ntag} 有短标签`);
    ok(!seenBooks.has(n.bookId), `${ntag} 单条问题线内不重复引用同一人物档（${n.bookId}）`);
    ok(!seenLabels.has(n.label), `${ntag} 单条问题线内节点名称不重复`);
    seenBooks.add(n.bookId);
    seenLabels.add(n.label);

    const key = n.dataSect === 'thread' ? `thread/${n.bookId}` : `${n.sect}/${n.bookId}`;
    ok(bookKeys.has(key), `${ntag} 指向的真实人物档存在（${key}）`);
    if (bookKeys.has(key)) covered.add(key);

    ok(typeof n.stance === 'string' && chars(n.stance) >= 20 && chars(n.stance) <= 88, `${ntag} 白话评述长度适中（当前 ${chars(n.stance)} 字）`);
    ok(typeof n.turn === 'string' && chars(n.turn) >= 10 && chars(n.turn) <= 68, `${ntag} 转折说明长度适中（当前 ${chars(n.turn)} 字）`);
    ok(!/待补|暂未收录|TODO/i.test(`${n.stance}${n.turn}`), `${ntag} 评述与转折无待补或占位措辞`);
  }
  for (const bookId of exp.must || []) {
    ok(seenBooks.has(bookId), `${tag} 已补入节点 ${bookId}`);
  }
  if (exp.id === 'modern') {
    ok(String(t.title).includes('晚清古今之变'), '第六条标题已改为「晚清古今之变」，避免标题大于内容');
    ok(!String(t.question).includes('重估一切'), '第六条问题句不再承诺尚未展开的「重估一切」');
    ok(String(t.intro).includes('晚清维新'), '第六条导语明确这条线看到晚清维新');
  }
  if (exp.id === 'world') {
    ok(String(t.intro).includes('《大学》') && String(t.intro).includes('朱熹'), '出世线导语同步纳入《大学》与朱熹');
  }
  if (exp.id === 'china_world') {
    ok(String(t.intro).includes('僧肇') && String(t.intro).includes('禅宗'), '中外线导语同步补出僧肇与禅宗');
  }
}

ok(totalNodes === 59, `六条问题线合计 59 个节点（当前 ${totalNodes}）`);
const widths = threads.map((t) => (Array.isArray(t.nodes) ? t.nodes.length : 0));
ok(Math.min(...widths) >= 8 && Math.max(...widths) <= 12, `节点数分布均衡，无偏薄或臃肿线（当前 ${widths.join(' / ')}）`);
ok(covered.size === 39, `59 个节点覆盖全部 39 本人物档（当前 ${covered.size}）`);

const appJs = text('web/guoxue/app.js');
const threadVer = Number((appJs.match(/const THREAD_VER = "v(\d+)";/) || [])[1] || 0);
ok(threadVer >= 9, `app.js 的 THREAD_VER 已升到 v9 或更高（当前 v${threadVer}）`);

const entryVersions = ['index.html', 'gewu.html', 'myth.html', 'shici.html'].map((name) => {
  const html = text(`web/guoxue/${name}`);
  const m = html.match(/app\.js\?v=v(\d+)/);
  return { name, v: Number(m ? m[1] : 0) };
});
ok(entryVersions.every((e) => e.v >= 391), `四个思想入口 app.js 版本升至 v391 或更高（当前 ${entryVersions.map((e) => `${e.name}:v${e.v}`).join(' / ')}）`);
ok(new Set(entryVersions.map((e) => e.v)).size === 1, '四个思想入口 app.js 版本保持一致');

const peopleDoc = text('docs/思想源流人物档.md');
ok(peopleDoc.includes('59 个节点') && peopleDoc.includes('verify:thought-threads'), '思想源流人物档说明同步到 59 个节点与新校验脚本');
const designDoc = text('docs/二版内容优化设计.md');
ok(designDoc.includes('晚清古今之变') && designDoc.includes('59 个节点'), '二版设计文档记录 3.2.3 已落地（59 个节点 / 晚清古今之变）');
const pkg = read('package.json');
ok(pkg.scripts && pkg.scripts['verify:thought-threads'] === 'node scripts/verify-thought-threads.mjs', 'package.json 已注册 verify:thought-threads');

if (errors) {
  console.error(`\n失败：${errors} 项未通过（共 ${checks} 项检查）`);
  process.exit(1);
}
console.log(`问题线平衡检查通过：${checks} 项`);
console.log(`六条线节点数 ${widths.join(' / ')}，合计 ${totalNodes} 个节点；覆盖 ${covered.size} 本人物档`);
console.log(`THREAD_VER v${threadVer}；四个入口 app.js v${entryVersions[0].v}`);
