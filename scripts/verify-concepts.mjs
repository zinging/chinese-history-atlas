#!/usr/bin/env node
/**
 * 核心概念数据与入口自检（思想源流 · 3.2.1）
 * 运行：node scripts/verify-concepts.mjs
 *
 * 检查：结构字段完整、id 唯一、分组有效、引文性质合法、
 * 相关典籍 / 问题线 / 相邻概念链接都能在站内找到落点。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

let errors = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) { errors++; console.error('  ✗ ' + msg); }
};

const file = 'data/index/thought-concepts.json';
ok(fs.existsSync(path.join(ROOT, file)), `${file} 存在`);
if (!fs.existsSync(path.join(ROOT, file))) process.exit(1);

const data = read(file);
const concepts = Array.isArray(data.concepts) ? data.concepts : [];
const groups = (data.meta && data.meta.groups) || [];
const groupIds = new Set(groups.map((g) => g.id));

console.log(`\n核心概念：${concepts.length} 个 · ${groups.length} 个分组`);

ok(concepts.length >= 20, `至少 20 个核心概念（当前 ${concepts.length}）`);
ok(data.meta && data.meta.title, 'meta.title 存在');
ok(data.meta && data.meta.note, 'meta.note 存在');
ok(groups.length >= 5, '至少 5 个内容分组');

const ids = new Set();
for (const c of concepts) {
  ok(c && typeof c.id === 'string' && c.id, `概念 id 有效：${c && c.name}`);
  if (!c) continue;
  ok(!ids.has(c.id), `id 唯一：${c.id}`);
  ids.add(c.id);
  ok(typeof c.name === 'string' && c.name.trim(), `${c.id}: name 非空`);
  ok(typeof c.glyph === 'string' && c.glyph.trim(), `${c.id}: glyph 非空`);
  ok(groupIds.has(c.group), `${c.id}: group=${c.group} 已在 meta.groups 中`);
  ok(typeof c.meta === 'string' && c.meta.trim(), `${c.id}: meta 非空`);
  ok(typeof c.oneLine === 'string' && c.oneLine.length >= 12, `${c.id}: 一句话定义完整`);
  const q = c.quote || {};
  ok(typeof q.text === 'string' && q.text.trim().length >= 4, `${c.id}: 原典引文非空`);
  ok(typeof q.plain === 'string' && q.plain.trim().length >= 4, `${c.id}: 白话非空`);
  ok(typeof q.source === 'string' && q.source.trim(), `${c.id}: 引文出处非空`);
  ok(['exact', 'excerpt', 'paraphrase'].includes(q.status), `${c.id}: 引文性质合法（${q.status}）`);
  ok(typeof c.origin === 'string' && c.origin.length >= 20, `${c.id}: 出处与语境完整`);
  ok(Array.isArray(c.evolution) && c.evolution.length >= 3, `${c.id}: 后世演变至少 3 段`);
  for (const e of c.evolution || []) {
    ok(e && typeof e.period === 'string' && e.period.trim() && typeof e.text === 'string' && e.text.length >= 15,
      `${c.id}: 演变段落完整（${e && e.period}）`);
  }
  ok(typeof c.misread === 'string' && c.misread.length >= 20, `${c.id}: 常见误解完整`);
  ok(Array.isArray(c.people) && c.people.length >= 1, `${c.id}: 相关人物非空`);
  ok(Array.isArray(c.books) && c.books.length >= 1, `${c.id}: 相关典籍非空`);
  ok(Array.isArray(c.threads), `${c.id}: threads 为数组`);
  ok(Array.isArray(c.related) && c.related.length >= 1, `${c.id}: 相邻概念非空`);
}

// 站内链接落点：books / threads / related
const threadFile = read('data/index/thought-threads.json');
const threadIds = new Set((threadFile.threads || []).map((t) => t.id));
const sectIndexCache = {};
const bookIdsBySect = (sect) => {
  if (sectIndexCache[sect]) return sectIndexCache[sect];
  const p = path.join(ROOT, 'data', sect, 'index.json');
  const set = new Set();
  if (fs.existsSync(p)) {
    const idx = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const b of idx.books || []) set.add(b.id);
  }
  sectIndexCache[sect] = set;
  return set;
};

let bookLinks = 0;
let threadLinks = 0;
let relatedLinks = 0;
for (const c of concepts) {
  for (const b of c.books || []) {
    bookLinks++;
    ok(b && b.sect && b.id && b.name, `${c.id}: 典籍链接字段完整`);
    ok(!!b && bookIdsBySect(b.sect).has(b.id), `${c.id}: 典籍落点存在 ${b && b.sect}/${b && b.id}`);
  }
  for (const t of c.threads || []) {
    threadLinks++;
    ok(t && threadIds.has(t.id), `${c.id}: 问题线落点存在 ${t && t.id}`);
    ok(t && t.label && t.title, `${c.id}: 问题线名称完整 ${t && t.id}`);
  }
  for (const rid of c.related || []) {
    relatedLinks++;
    ok(ids.has(rid), `${c.id}: 相邻概念存在 ${rid}`);
    ok(rid !== c.id, `${c.id}: 相邻概念不指向自己`);
  }
}

// 前端接入：第三种读法、概念视图、旧深链兼容、脚本版本
const html = fs.readFileSync(path.join(ROOT, 'web/guoxue/index.html'), 'utf8');
const appjs = fs.readFileSync(path.join(ROOT, 'web/guoxue/app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'web/guoxue/style.css'), 'utf8');
ok(html.includes('data-view="concept"') && html.includes('>按概念<'), 'index.html 含「按概念」第三种读法按钮');
ok(!html.includes('data-page="concepts"'), '核心概念不再单设为右侧页签');
ok(html.includes('id="concept-switch"'), 'index.html 含概念分类条');
ok(html.includes('id="concept-view"'), 'index.html 含 concept-view 容器');
ok(html.includes('id="concept-detail"'), 'index.html 含 concept-detail 容器');
ok(appjs.includes('thought-concepts.json'), 'app.js 加载核心概念数据');
ok(appjs.includes('view === "concept"') && appjs.includes('legacyConcepts'), 'app.js 支持按概念读法与旧 tab=concepts 深链兼容');
ok(css.includes('.concept-card'), 'style.css 含概念卡样式');
ok(!css.includes('body.concepts-mode'), 'style.css 不再在概念页隐藏整行读法切换');

// MCP 搜索索引接入
const mcp = fs.readFileSync(path.join(ROOT, 'web/tools/history-mcp-server.mjs'), 'utf8');
ok(mcp.includes('thought-concepts.json'), 'MCP 读取核心概念数据');
ok(mcp.includes("add('thought', '核心概念'"), 'MCP 搜索索引登记核心概念');
ok(mcp.includes('view=concept&concept='), 'MCP 概念深链指向按概念读法');

console.log(`检查项 ${checks} · 典籍链接 ${bookLinks} · 问题线链接 ${threadLinks} · 相邻概念链接 ${relatedLinks}`);
if (errors) {
  console.error(`\n失败：${errors} 个问题`);
  process.exit(1);
}
console.log(`\n通过：${concepts.length} 个核心概念、${groups.length} 个分组，站内链接全部可落点。`);
