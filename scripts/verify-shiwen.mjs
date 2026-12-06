#!/usr/bin/env node
/**
 * 诗词数据闸门。
 *
 * 1. 「金句」不得与同一本书「名篇精读」的原文重复（忽略空白与标点）。
 *    这是 2026-12 用户明确提出的展示规则：金句页只收名篇之外的句子。
 * 2. 标题含「全篇」的章节必须有原文、逐段今译、点评，且原文不能过短。
 * 3. 所有 golden 条目必须是字符串或 {text,source?,explain?} 对象。
 *
 * 用法：npm run verify:shiwen
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'data', 'shiwen', 'books');

const norm = (s) => String(s || '')
  .replace(/[\s，。；：、！？“”‘’《》（）()「」『』·—―…,.!?;:"'[\]{}<>/\\|]/g, '');

const errors = [];
let books = 0;
let chapters = 0;
let golden = 0;
let fullChapters = 0;

for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
  books += 1;
  const book = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
  const chapterTexts = (book.chapters || []).map((c) => ({
    title: c.title || '',
    text: norm(c.original),
  }));

  for (const c of book.chapters || []) {
    chapters += 1;
    if (/全篇/.test(c.title || '')) {
      fullChapters += 1;
      if (!c.original || c.original.length < 120) errors.push(`${file} / ${c.title}: 全篇原文过短`);
      if (!c.gloss || c.gloss.length < 80) errors.push(`${file} / ${c.title}: 缺少逐段今译`);
      if (!c.afterword || c.afterword.length < 80) errors.push(`${file} / ${c.title}: 缺少点评`);
      if (/……/.test(c.original || '')) errors.push(`${file} / ${c.title}: 全篇仍含省略号`);
    }
  }

  const seen = new Set();
  for (const g of book.golden || []) {
    golden += 1;
    if (typeof g === 'string') {
      if (!g.trim()) errors.push(`${file}: 空金句`);
      continue;
    }
    if (!g || typeof g !== 'object' || !String(g.text || '').trim()) {
      errors.push(`${file}: 金句缺少 text`);
      continue;
    }
    const n = norm(g.text);
    if (seen.has(n)) errors.push(`${file}: 金句内部重复「${g.text}」`);
    seen.add(n);
    const hit = chapterTexts.find((c) => c.text.includes(n));
    if (hit) errors.push(`${file}: 金句与「${hit.title}」原文重复「${g.text}」`);
  }
}

if (errors.length) {
  console.error(`诗词数据校验失败：${errors.length} 项`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

console.log(`诗词数据校验通过：${books} 本、${chapters} 个名篇章节、${golden} 条金句、${fullChapters} 个全篇章节。`);
console.log('规则：金句只收名篇精读之外的句子；全篇章节必须有原文/今译/点评。');
