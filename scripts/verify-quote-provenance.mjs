#!/usr/bin/env node
/**
 * 格物「原文可信度分级」全量闸门。
 *
 * 22 部格物书目，每一章都必须有
 * quoteStatus（exact / excerpt / paraphrase）与 sourceRef.book/chapter/edition；
 * 标为 exact 的正文不得出现省略号，避免把节引冒充逐字原文。
 *
 * 用法：npm run verify:provenance
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "data", "gewu", "books");
const VALID = new Set(["exact", "excerpt", "paraphrase"]);
const errors = [];
let books = 0;
let chapters = 0;
const byStatus = { exact: 0, excerpt: 0, paraphrase: 0 };

const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).sort();
for (const file of files) {
  const book = JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8"));
  const id = book.id || file.replace(/\.json$/, "");
  if (!book.quotePolicy) errors.push(`${id}: 缺少 quotePolicy`);
  books += 1;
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
    }
    if (status === "paraphrase" && !String(ref?.note || "").trim()) {
      errors.push(`${id} / ${c.title}: paraphrase 必须说明译述依据`);
    }
  }
}

if (errors.length) {
  console.error(`原文可信度校验失败：${errors.length} 项`);
  for (const e of errors.slice(0, 40)) console.error(" - " + e);
  process.exit(1);
}

console.log(`原文可信度校验通过：${books} 本、${chapters} 章；原文 ${byStatus.exact} / 节引 ${byStatus.excerpt} / 译述 ${byStatus.paraphrase}`);
