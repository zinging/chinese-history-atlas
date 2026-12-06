#!/usr/bin/env node
/**
 * 全站典籍/诗人名句结构闸门。
 *
 * 与 verify-shiwen 的诗词专项闸门互补：这里覆盖儒家、道家、佛学、诸子、
 * 理学、格物、神话、诗文所有带 chapters/extras 的书，确保全站只有一套
 * 「章内高亮 + 篇外名句」schema，不再残留 golden。
 *
 * 用法：npm run verify:quotes
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const norm = (s) => String(s || '')
  .replace(/[\s，。；：、！？“”‘’《》（）()「」『』·—―…,.!?;:"'[\]{}<>/\\|]/g, '');

const errors = [];
let books = 0;
let chapters = 0;
let highlights = 0;
let extras = 0;

for (const sect of fs.readdirSync(DATA)) {
  const dir = path.join(DATA, sect, 'books');
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const rel = `${sect}/${file}`;
    const book = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (!book.chapters && !book.extras && book.golden === undefined) continue;
    books += 1;
    if (book.golden !== undefined) errors.push(`${rel}: 仍保留旧字段 golden`);

    const chapterTexts = [];
    for (const c of book.chapters || []) {
      chapters += 1;
      const text = String(c.original || '');
      chapterTexts.push(norm(text));
      let last = 0;
      for (const h of c.highlights || []) {
        highlights += 1;
        if (!h || !Number.isInteger(h.start) || !Number.isInteger(h.end)) {
          errors.push(`${rel} / ${c.title}: 高亮缺少整数 start/end`);
          continue;
        }
        if (h.text !== undefined) errors.push(`${rel} / ${c.title}: 高亮仍重复存 text`);
        if (h.start < 0 || h.end > text.length || h.end <= h.start) {
          errors.push(`${rel} / ${c.title}: 高亮越界 ${h.start}-${h.end}`);
          continue;
        }
        if (h.start < last) errors.push(`${rel} / ${c.title}: 高亮重叠 ${h.start}-${h.end}`);
        last = h.end;
        if (!String(h.note || '').trim()) errors.push(`${rel} / ${c.title}: 高亮缺少旁批`);
      }
    }

    const seen = new Set();
    for (const g of book.extras || []) {
      extras += 1;
      const item = typeof g === 'string' ? { text: g } : g;
      if (!item || typeof item !== 'object' || !String(item.text || '').trim()) {
        errors.push(`${rel}: 篇外名句缺少 text`);
        continue;
      }
      const n = norm(item.text);
      if (seen.has(n)) errors.push(`${rel}: 篇外名句重复「${item.text}」`);
      seen.add(n);
      if (chapterTexts.some((c) => c.includes(n))) errors.push(`${rel}: 篇外名句仍在正文中「${item.text}」`);
    }
  }
}

if (errors.length) {
  console.error(`全站名句结构校验失败：${errors.length} 项`);
  for (const e of errors.slice(0, 40)) console.error(' - ' + e);
  process.exit(1);
}

console.log(`全站名句结构校验通过：${books} 本、${chapters} 章、${highlights} 条章内名句、${extras} 条篇外名句。`);
console.log('规则：章内名句只存偏移和旁批；篇外名句不得再出现在正文中。');
