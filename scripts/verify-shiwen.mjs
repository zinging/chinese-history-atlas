#!/usr/bin/env node
/**
 * 诗词数据闸门（2026-12 重构后口径）。
 *
 * 1. 不再保留独立的 `golden` 字段；章内名句改为 `chapter.highlights`
 *    （只存 start/end + note，正文不重复存诗），名篇未收的句子放 `book.extras`。
 * 2. `chapter.highlights` 的偏移必须落在原文内、顺序递增、互不重叠，且必须有旁批；
 *    不得再带 `text` 字段，避免底层重复。
 * 3. `book.extras` 必须非空、书内不重复，且不能是任一章原文的子串。
 * 4. 标题含「全篇」的章节必须有原文、逐段今译、点评，且原文不能过短。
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
let highlights = 0;
let extras = 0;
let fullChapters = 0;

for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
  books += 1;
  const book = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
  if (book.golden !== undefined) errors.push(`${file}: 仍保留旧字段 golden，应拆成 highlights / extras`);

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

    const text = String(c.original || '');
    let last = 0;
    for (const h of c.highlights || []) {
      highlights += 1;
      if (!h || !Number.isInteger(h.start) || !Number.isInteger(h.end)) {
        errors.push(`${file} / ${c.title}: 名句高亮缺少整数 start/end`);
        continue;
      }
      if (h.text !== undefined) errors.push(`${file} / ${c.title}: 高亮不得重复存 text，只存偏移`);
      if (h.start < 0 || h.end > text.length || h.end <= h.start) {
        errors.push(`${file} / ${c.title}: 名句高亮越界 ${h.start}-${h.end}`);
        continue;
      }
      if (h.start < last) errors.push(`${file} / ${c.title}: 名句高亮重叠 ${h.start}-${h.end}`);
      last = h.end;
      if (!String(h.note || '').trim()) errors.push(`${file} / ${c.title}: 名句高亮缺少旁批`);
    }
  }

  const seen = new Set();
  for (const g of book.extras || []) {
    extras += 1;
    const item = typeof g === 'string' ? { text: g } : g;
    if (!item || typeof item !== 'object' || !String(item.text || '').trim()) {
      errors.push(`${file}: 篇外名句缺少 text`);
      continue;
    }
    const n = norm(item.text);
    if (seen.has(n)) errors.push(`${file}: 篇外名句内部重复「${item.text}」`);
    seen.add(n);
    const hit = chapterTexts.find((c) => c.text.includes(n));
    if (hit) errors.push(`${file}: 篇外名句与「${hit.title}」原文重复「${item.text}」`);
  }
}

if (errors.length) {
  console.error(`诗词数据校验失败：${errors.length} 项`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

console.log(`诗词数据校验通过：${books} 本、${chapters} 个名篇章节、${highlights} 条章内名句、${extras} 条篇外名句、${fullChapters} 个全篇章节。`);
console.log('规则：章内名句只存高亮偏移和旁批；篇外名句只收名篇未收的句子。');
