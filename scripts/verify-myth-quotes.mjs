#!/usr/bin/env node
/**
 * 神话异志 40 章原文可信度闸门。
 *
 * 规则：
 * - 带 quotePolicy 的神话书，每章必须有 quoteStatus 与 sourceRef；
 * - original 里不得出现英文占位词（如 later）；
 * - quoteStatus 为 paraphrase 时，必须说明译述依据。
 *
 * 用法：npm run verify:myth
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "data", "myth", "books");
const VALID = new Set(["exact", "excerpt", "paraphrase"]);
const errors = [];
let books = 0;
let chapters = 0;
const byStatus = { exact: 0, excerpt: 0, paraphrase: 0 };

for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).sort()) {
  const book = JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8"));
  if (!book.quotePolicy) continue;
  books += 1;
  for (const c of book.chapters || []) {
    chapters += 1;
    const status = c.quoteStatus;
    if (!VALID.has(status)) errors.push(`${file} / ${c.title}: quoteStatus 无效或缺失`);
    else byStatus[status] += 1;
    const ref = c.sourceRef;
    if (!ref || !String(ref.book || "").trim() || !String(ref.chapter || "").trim() || !String(ref.edition || "").trim()) {
      errors.push(`${file} / ${c.title}: sourceRef 缺 book/chapter/edition`);
    }
    if (status === "paraphrase" && !String(ref?.note || "").trim()) {
      errors.push(`${file} / ${c.title}: paraphrase 缺译述依据`);
    }
    if (/\blater\b/i.test(String(c.original || ""))) {
      errors.push(`${file} / ${c.title}: original 仍有英文占位词 later`);
    }
  }
}

if (errors.length) {
  console.error(`神话原文校验失败：${errors.length} 项`);
  for (const e of errors.slice(0, 40)) console.error(" - " + e);
  process.exit(1);
}

console.log(`神话原文校验通过：${books} 本、${chapters} 章；原文 ${byStatus.exact} / 节引 ${byStatus.excerpt} / 译述 ${byStatus.paraphrase}`);
