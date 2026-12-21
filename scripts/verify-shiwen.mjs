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
 * 5. 出处门禁：每本须有 `quotePolicy`（声明精选读本口径）；每章须有
 *    `sourceRef.book/chapter/edition` 与 `quoteStatus`（exact / excerpt / paraphrase）。
 *    `exact` 不得含省略号，标题不得出现节选/摘句/末章；`excerpt` 的 note 须写明
 *    节选、节引或非全篇；每本书须在 index.json 中有对应条目。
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
let exactCount = 0;
let excerptCount = 0;
let paraphraseCount = 0;
const QUOTE_STATUS = new Set(['exact', 'excerpt', 'paraphrase']);
const bookFiles = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();
const indexFile = path.join(ROOT, 'data', 'shiwen', 'index.json');
const indexIds = new Set();
if (fs.existsSync(indexFile)) {
  const idx = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  for (const entry of idx.books || []) {
    if (entry && entry.id) indexIds.add(entry.id);
  }
  for (const id of indexIds) {
    if (!bookFiles.includes(`${id}.json`)) errors.push(`index.json: 书目「${id}」缺少对应 JSON 文件`);
  }
} else {
  errors.push('缺少 data/shiwen/index.json');
}

for (const file of bookFiles) {
  books += 1;
  const book = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
  const bookId = file.replace(/\.json$/, '');
  if (book.golden !== undefined) errors.push(`${file}: 仍保留旧字段 golden，应拆成 highlights / extras`);
  if (!String(book.quotePolicy || '').trim()) errors.push(`${file}: 缺少 quotePolicy（引文口径）`);
  else if (!/精选读本/.test(book.quotePolicy)) errors.push(`${file}: quotePolicy 未声明「精选读本」定位`);
  if (!indexIds.has(bookId)) errors.push(`${file}: 未在 data/shiwen/index.json 的 books 中登记`);

  const chapterTexts = (book.chapters || []).map((c) => ({
    title: c.title || '',
    text: norm(c.original),
  }));

  for (const c of book.chapters || []) {
    chapters += 1;
    const title = c.title || '';
    const status = c.quoteStatus;
    if (!QUOTE_STATUS.has(status)) {
      errors.push(`${file} / ${title}: quoteStatus 非法（应为 exact / excerpt / paraphrase）`);
    } else {
      if (status === 'exact') exactCount += 1;
      else if (status === 'excerpt') excerptCount += 1;
      else paraphraseCount += 1;
    }
    const src = c.sourceRef;
    if (!src || typeof src !== 'object') {
      errors.push(`${file} / ${title}: 缺少 sourceRef 出处`);
    } else {
      for (const key of ['book', 'chapter', 'edition']) {
        if (!String(src[key] || '').trim()) errors.push(`${file} / ${title}: sourceRef.${key} 为空`);
      }
    }
    if (status === 'exact') {
      if (/……|\.\.\./.test(c.original || '')) errors.push(`${file} / ${title}: 标为 exact 但原文含省略号`);
      if (/节选|摘句|末章/.test(title)) errors.push(`${file} / ${title}: 标题表明是节选/摘句，却标为 exact`);
    }
    if (status === 'excerpt' && !/节选|节引|非全篇|摘/.test(String(src?.note || ''))) {
      errors.push(`${file} / ${title}: 标为 excerpt 但 sourceRef.note 未说明节选/节引/非全篇`);
    }
    if (/全篇/.test(title)) {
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

console.log(`诗词数据校验通过：${books} 本、${chapters} 个名篇章节（原文 ${exactCount} / 节引 ${excerptCount} / 译述 ${paraphraseCount}）、${highlights} 条章内名句、${extras} 条篇外名句、${fullChapters} 个全篇章节。`);
console.log('规则：章内名句只存高亮偏移和旁批；篇外名句只收名篇未收的句子；每章须有出处与引文性质，精选读本口径写入 quotePolicy。');
