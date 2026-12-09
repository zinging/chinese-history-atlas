#!/usr/bin/env node
/**
 * 格物新增五书的「原文可信度分级」闸门。
 *
 * 只校验带 quotePolicy 的格物书目：每一章都必须有
 * quoteStatus（exact / excerpt / paraphrase）与 sourceRef.book/chapter/edition。
 * 这样以后再加书，不会把「译述」悄悄当「原文」发布。
 *
 * 用法：npm run verify:provenance
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "data", "gewu", "books");
const VALID = new Set(["exact", "excerpt", "paraphrase"]);
const TARGET_IDS = ["shushu-jiuzhang", "wangzhen-nongshu", "wenbing-tiaobian", "haiguo-tuzhi", "changwu-zhi"];
const errors = [];
let books = 0;
let chapters = 0;
const byStatus = { exact: 0, excerpt: 0, paraphrase: 0 };

for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).sort()) {
  const book = JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8"));
  const id = book.id || file.replace(/\.json$/, "");
  const targeted = TARGET_IDS.includes(id);
  if (!book.quotePolicy) {
    if (targeted) errors.push(`${id}: 缺少 quotePolicy`);
    continue;
  }
  books += 1;
  for (const c of book.chapters || []) {
    chapters += 1;
    const status = c.quoteStatus;
    if (!VALID.has(status)) errors.push(`${id} / ${c.title}: quoteStatus 无效或缺失`);
    else byStatus[status] += 1;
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
