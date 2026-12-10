#!/usr/bin/env node
/**
 * 格物「原文可信度分级」全量闸门（字段闸门 + 版本闸门）。
 *
 * 全量要求：30 部格物书目，每一章都必须有
 * quoteStatus（exact / excerpt / paraphrase）与 sourceRef.book/chapter/edition；
 * 标为 exact 的正文不得出现省略号，避免把节引冒充逐字原文。
 *
 * 版本闸门：已进入 data/gewu/editions.json 的试点书，
 * sourceRef.edition 必须与登记的整理本完全一致，且每章必须声明
 * sourceRef.status（text-checked / metadata-only）：
 * - text-checked：必须标 exact 或 excerpt，note 不得再写“译述/非逐字”，
 *   excerpt 还必须在 note 中说明“节引/摘引”；
 * - metadata-only：只能标 paraphrase，note 必须同时出现“译述”和“待校”，
 *   防止把未逐字核对的章节升成节引或原文。
 *
 * 用法：npm run verify:provenance
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "data", "gewu", "books");
const EDITIONS_PATH = path.join(ROOT, "data", "gewu", "editions.json");
const VALID = new Set(["exact", "excerpt", "paraphrase"]);
const VALID_STATUS = new Set(["text-checked", "metadata-only"]);
const errors = [];
let books = 0;
let chapters = 0;
const byStatus = { exact: 0, excerpt: 0, paraphrase: 0 };
const editionStats = { books: 0, textChecked: 0, metadataOnly: 0 };

const editions = fs.existsSync(EDITIONS_PATH)
  ? JSON.parse(fs.readFileSync(EDITIONS_PATH, "utf8"))
  : {};
editionStats.books = Object.keys(editions).length;

const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).sort();
for (const file of files) {
  const book = JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8"));
  const id = book.id || file.replace(/\.json$/, "");
  if (!book.quotePolicy) errors.push(`${id}: 缺少 quotePolicy`);
  books += 1;
  const editionRule = editions[id];
  for (const c of book.chapters || []) {
    chapters += 1;
    const status = c.quoteStatus;
    if (!VALID.has(status)) {
      errors.push(`${id} / ${c.title}: quoteStatus 无效或缺失`);
    } else {
      byStatus[status] += 1;
      if (status === "exact" && /……|…/.test(String(c.original || ""))) {
        errors.push(`${id} / ${c.title}: 标为 exact，但正文含省略号`);
      }
    }
    const ref = c.sourceRef;
    if (!ref || !String(ref.book || "").trim() || !String(ref.chapter || "").trim() || !String(ref.edition || "").trim()) {
      errors.push(`${id} / ${c.title}: sourceRef 缺 book/chapter/edition`);
      continue;
    }
    if (status === "paraphrase" && !String(ref?.note || "").trim()) {
      errors.push(`${id} / ${c.title}: paraphrase 必须说明译述依据`);
    }

    if (!editionRule) continue;
    if (ref.edition !== editionRule.edition) {
      errors.push(`${id} / ${c.title}: edition 与 editions.json 登记不一致（${ref.edition || "空"}）`);
    }
    if (!VALID_STATUS.has(ref.status)) {
      errors.push(`${id} / ${c.title}: 试点书必须声明 sourceRef.status（text-checked / metadata-only）`);
      continue;
    }
    const note = String(ref.note || "");
    if (ref.status === "text-checked") {
      editionStats.textChecked += 1;
      if (!["exact", "excerpt"].includes(status)) {
        errors.push(`${id} / ${c.title}: 标为 text-checked 却仍是 ${status}`);
      }
      if (/译述|非逐字/.test(note)) {
        errors.push(`${id} / ${c.title}: text-checked 的 note 仍写“译述/非逐字”`);
      }
      if (status === "excerpt" && !/节引|摘引/.test(note)) {
        errors.push(`${id} / ${c.title}: excerpt 的 note 未说明“节引/摘引”`);
      }
    } else {
      editionStats.metadataOnly += 1;
      if (status !== "paraphrase") {
        errors.push(`${id} / ${c.title}: metadata-only 只能标 paraphrase，不得升为 ${status}`);
      }
      if (!/译述/.test(note) || !/待校/.test(note)) {
        errors.push(`${id} / ${c.title}: metadata-only 的 note 必须写明“译述”与“待校”`);
      }
    }
  }
}

if (errors.length) {
  console.error(`原文可信度校验失败：${errors.length} 项`);
  for (const e of errors.slice(0, 40)) console.error(" - " + e);
  process.exit(1);
}

console.log(`原文可信度校验通过：${books} 本、${chapters} 章；原文 ${byStatus.exact} / 节引 ${byStatus.excerpt} / 译述 ${byStatus.paraphrase}`);
console.log(`版本闸门：${editionStats.books} 部试点书；原文已校 ${editionStats.textChecked} 章 / 版本已定·原文待校 ${editionStats.metadataOnly} 章。`);
