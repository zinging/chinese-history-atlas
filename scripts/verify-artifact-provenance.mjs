#!/usr/bin/env node
/**
 * 格物图鉴「证据链」闸门。
 *
 * 目标：图鉴不只要“有图有说明”，还要能回答三个问题：
 * 1. 这条图鉴出自哪部书的哪一篇？
 * 2. 用的是哪个整理本 / 刊本？
 * 3. 图像是据原文复原、据译述复原，还是只是器形 / 书影示意？
 *
 * 同时守住显示分层：`note` 只写器物介绍，不能混入来源、图像依据或待校话术。
 *
 * 当前 94 条已全量接入。npm run verify:artifacts 默认走 --strict；
 * npm run verify:artifacts:sample 保留样板模式（至少 10 条）。
 *
 * 用法：
 *   npm run verify:artifacts        # 全量
 *   npm run verify:artifacts:sample # 样板
 *   npm run verify:artifacts:strict # 全量（显式）
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARTIFACTS_PATH = process.env.ARTIFACTS_PATH
  ? path.resolve(process.env.ARTIFACTS_PATH)
  : path.join(ROOT, "data", "gewu", "artifacts.json");
const INDEX_PATH = path.join(ROOT, "data", "gewu", "index.json");
const BOOKS_DIR = path.join(ROOT, "data", "gewu", "books");
const EDITIONS_PATH = path.join(ROOT, "data", "gewu", "editions.json");
const STRICT = process.argv.includes("--strict");
const MIN_SAMPLE = 10;
const SAMPLE_BOOKS = new Set([
  "chenfu-nongshu",
  "shanjia-qinggong",
  "ziren-yizhi",
  "yinshan-zhengyao",
  "daoyi-zhilue",
  "ruizhutang-jingyanfang",
  "taiping-shenghuifang",
  "zhufanzhi",
]);
const HIGH_FREQ_BOOKS = new Set(["kaogongji", "tiangongkaiwu", "bencaogangmu", "qimin", "mengxi"]);

const VALID_STATUS = new Set(["text-checked", "metadata-only"]);
const VALID_SCOPES = new Set(["chapter", "section", "book"]);
const BASIS_TYPES = new Map([
  ["text-reconstruction", "据原书节引复原"],
  ["paraphrase-reconstruction", "据章节译述复原"],
  ["object-schematic", "器形示意"],
  ["book-facsimile", "书影示意"],
  ["non-original", "非原书插图"],
]);

const errors = [];
const artifacts = JSON.parse(fs.readFileSync(ARTIFACTS_PATH, "utf8"));
const index = JSON.parse(fs.readFileSync(INDEX_PATH, "utf8"));
const editions = fs.existsSync(EDITIONS_PATH)
  ? JSON.parse(fs.readFileSync(EDITIONS_PATH, "utf8"))
  : {};
const bookNames = new Map((index.books || []).map((b) => [b.id, b.name]));

const books = new Map();
for (const file of fs.readdirSync(BOOKS_DIR).filter((f) => f.endsWith(".json"))) {
  const book = JSON.parse(fs.readFileSync(path.join(BOOKS_DIR, file), "utf8"));
  books.set(book.id || file.replace(/\.json$/, ""), book);
}

function normalize(text) {
  return String(text || "").replace(/[\s，。；：、！？“”‘’《》〈〉…—（）()·,.;:!?"'<>]/g, "");
}

let referenced = 0;
let textChecked = 0;
let metadataOnly = 0;
const basisCount = {};
const scopeCount = { chapter: 0, section: 0, book: 0 };
const coveredBooks = new Set();

for (const artifact of artifacts) {
  const hasRef = !!artifact.sourceRef;
  const hasBasis = !!artifact.imageBasis;
  if (!hasRef && !hasBasis) continue;

  referenced += 1;
  const label = artifact.name || "(未命名图鉴)";

  if (!hasRef || !hasBasis) {
    errors.push(`${label}: sourceRef 与 imageBasis 必须同时存在`);
    continue;
  }

  const ref = artifact.sourceRef;
  const basis = artifact.imageBasis;
  const intro = String(artifact.note || "");

  if (!intro.trim()) errors.push(`${label}: note 是器物介绍，不能为空`);
  if (/非原书|本图|此图|仅作|仅以|待校|未定位|未单列|示意图|书影|图像依据|原书插图/.test(intro)) {
    errors.push(`${label}: note 只写器物介绍，来源/图像依据/待校话术应放进 imageBasis 或 sourceRef`);
  }
  if (!String(ref.bookId || "").trim()) errors.push(`${label}: sourceRef 缺 bookId`);
  if (!String(ref.chapter || "").trim()) errors.push(`${label}: sourceRef 缺 chapter`);
  if (!String(ref.edition || "").trim()) errors.push(`${label}: sourceRef 缺 edition`);
  if (!VALID_STATUS.has(ref.status)) {
    errors.push(`${label}: sourceRef.status 必须是 text-checked / metadata-only`);
  }
  const scope = ref.scope || "chapter";
  if (!VALID_SCOPES.has(scope)) {
    errors.push(`${label}: sourceRef.scope 必须是 chapter / section / book`);
  } else {
    scopeCount[scope] += 1;
  }

  const bookId = String(ref.bookId || "").trim();
  const book = books.get(bookId);
  const expectedName = bookNames.get(bookId);
  if (!book) {
    errors.push(`${label}: bookId "${bookId}" 不在 data/gewu/books 中`);
    continue;
  }
  coveredBooks.add(bookId);
  if (!expectedName) {
    errors.push(`${label}: bookId "${bookId}" 不在 data/gewu/index.json 中`);
  } else if (artifact.book !== expectedName) {
    errors.push(`${label}: artifact.book "${artifact.book || ""}" 与 bookId "${bookId}" 的书名 "${expectedName}" 不一致`);
  }

  const chapter = (book.chapters || []).find((c) => c.title === ref.chapter);
  // chapterIndex 只登记真实篇目，不冒充已收原文；用于图鉴把 section 精化到 chapter。
  const indexedChapter = (book.chapterIndex || []).find((c) => c.title === ref.chapter);
  const chapterEntry = chapter || indexedChapter;
  if (ref.chapterKind && ref.chapterKind !== "index") {
    errors.push(`${label}: sourceRef.chapterKind 只允许 "index"`);
  }
  if (ref.chapterKind === "index" && !indexedChapter) {
    errors.push(`${label}: sourceRef.chapterKind=index，但 "${ref.chapter}" 不在《${expectedName || bookId}》的 chapterIndex 中`);
  }
  if (indexedChapter && !chapter && ref.chapterKind !== "index") {
    errors.push(`${label}: "${ref.chapter}" 只在 chapterIndex 中，sourceRef.chapterKind 必须标 index`);
  }
  if (scope === "book") {
    if (ref.chapter !== "全书") {
      errors.push(`${label}: book 级 sourceRef.chapter 必须是“全书”`);
    }
    if (ref.status !== "metadata-only") {
      errors.push(`${label}: book 级只能标 metadata-only，不得声称已逐字校对`);
    }
  } else if (scope === "section") {
    const sectionTitles = (book.outline || []).flatMap((o) => [
      o.title,
      ...String(o.title || "").split(/\s+\/\s+/).filter(Boolean),
    ]);
    const section = sectionTitles.includes(ref.chapter);
    if (!section) {
      errors.push(`${label}: section "${ref.chapter}" 在《${expectedName || bookId}》的 outline 中找不到`);
    }
    if (ref.status !== "metadata-only") {
      errors.push(`${label}: section 级只能标 metadata-only，不得声称已逐字校对`);
    }
  } else if (!chapterEntry) {
    errors.push(`${label}: chapter "${ref.chapter}" 在《${expectedName || bookId}》的 chapters / chapterIndex 中找不到`);
  } else {
    const chapterStatus = chapterEntry.sourceRef?.status || chapterEntry.status;
    if (ref.status === "text-checked") {
      if (chapterStatus !== "text-checked") {
        errors.push(`${label}: 对应章节未登记 text-checked，图鉴不得自行升为 text-checked`);
      }
    } else if (ref.status === "metadata-only" && chapterStatus === undefined) {
      // 章节没有登记状态时，图鉴只能保守地标 metadata-only；这是允许的。
    }
    // 章节已 text-checked 时，图鉴仍可只做 metadata-only：
    // 图鉴可能只是器形/场景示意，不应被章节的文本状态反向强制升格。
  }

  const editionRule = editions[bookId];
  if (editionRule) {
    if (ref.edition !== editionRule.edition) {
      errors.push(`${label}: edition "${ref.edition}" 与 editions.json 登记的 "${editionRule.edition}" 不一致`);
    }
  } else if (!String(ref.edition || "").trim()) {
    errors.push(`${label}: 未登记版本的书也必须写明 edition`);
  } else if (!/未入版本闸门|未锁定|待定/.test(ref.edition)) {
    errors.push(`${label}: 未登记版本的书，edition 必须明确标为“整理本待定/未锁定”，不得冒充已锁定整理本`);
  } else if (ref.status !== "metadata-only") {
    errors.push(`${label}: 版本未锁定的书只能标 metadata-only`);
  }

  if (ref.status === "text-checked") {
    textChecked += 1;
    if (scope !== "chapter") {
      errors.push(`${label}: text-checked 只能用于 chapter 级，section/book 级不得声称逐字校对`);
    }
    if (!String(ref.quote || "").trim()) {
      errors.push(`${label}: text-checked 必须提供可复核的 quote`);
    } else if (/……|…/.test(String(ref.quote))) {
      errors.push(`${label}: text-checked 的 quote 不得含省略号，必须是连续原文`);
    } else if (chapterEntry) {
      const q = normalize(ref.quote);
      const original = normalize(chapterEntry.original);
      if (q.length < 6) {
        errors.push(`${label}: quote 太短，无法作为复核依据`);
      } else if (!original.includes(q)) {
        errors.push(`${label}: quote 不是该章节 original 的连续子串`);
      }
    }
  } else if (ref.status === "metadata-only") {
    metadataOnly += 1;
    if (String(ref.quote || "").trim()) {
      errors.push(`${label}: metadata-only 不得填写 quote，避免把译述冒充逐字原文`);
    }
  }

  if (!BASIS_TYPES.has(basis.type)) {
    errors.push(`${label}: imageBasis.type "${basis.type}" 不在允许范围内`);
  } else {
    basisCount[basis.type] = (basisCount[basis.type] || 0) + 1;
    const expectedLabel = BASIS_TYPES.get(basis.type);
    if (basis.label !== expectedLabel) {
      errors.push(`${label}: imageBasis.label 应为 "${expectedLabel}"`);
    }
  }
  if (!String(basis.note || "").trim()) {
    errors.push(`${label}: imageBasis.note 不能为空`);
  }

  const basisNote = String(basis.note || "");
  if (basis.type === "text-reconstruction") {
    if (ref.status !== "text-checked") {
      errors.push(`${label}: text-reconstruction 只能用于 text-checked 条目`);
    }
    if (scope !== "chapter") {
      errors.push(`${label}: text-reconstruction 只能用于 chapter 级`);
    }
    if (!/节引|原文/.test(basisNote)) {
      errors.push(`${label}: text-reconstruction 的 note 必须说明“节引/原文”`);
    }
    if (!/非原书/.test(basisNote)) {
      errors.push(`${label}: text-reconstruction 的 note 必须说明“非原书”`);
    }
  }
  if (basis.type === "paraphrase-reconstruction") {
    if (ref.status !== "metadata-only") {
      errors.push(`${label}: paraphrase-reconstruction 只能用于 metadata-only 条目`);
    }
    if (scope !== "chapter") {
      errors.push(`${label}: paraphrase-reconstruction 只能用于 chapter 级；section/book 级没有可对应的章节译述`);
    }
    if (!/译述/.test(basisNote) || !/待校/.test(basisNote)) {
      errors.push(`${label}: paraphrase-reconstruction 的 note 必须写明“译述”与“待校”`);
    }
    if (!/非原书/.test(basisNote)) {
      errors.push(`${label}: paraphrase-reconstruction 的 note 必须说明“非原书”`);
    }
  }
  if (basis.type === "book-facsimile") {
    if (ref.status !== "text-checked") {
      errors.push(`${label}: book-facsimile 只能用于 text-checked 条目`);
    }
    if (!/书影/.test(basisNote)) {
      errors.push(`${label}: book-facsimile 的 note 必须说明“书影”`);
    }
  }
  if (["object-schematic", "non-original"].includes(basis.type)) {
    if (!/示意|非原书/.test(basisNote)) {
      errors.push(`${label}: ${basis.type} 的 note 必须说明“示意/非原书”`);
    }
    if (scope === "book" && !/未定位到具体篇卷/.test(basisNote)) {
      errors.push(`${label}: book 级 imageBasis.note 必须写明“未定位到具体篇卷”`);
    }
  }
}

if (STRICT && referenced !== artifacts.length) {
  errors.push(`全量模式要求 ${artifacts.length} 条图鉴全部接入，当前只有 ${referenced} 条`);
}
if (!STRICT && referenced < MIN_SAMPLE) {
  errors.push(`样板模式要求至少 ${MIN_SAMPLE} 条图鉴接入，当前只有 ${referenced} 条`);
}
if (!STRICT) {
  for (const bookId of SAMPLE_BOOKS) {
    if (!coveredBooks.has(bookId)) errors.push(`样板模式缺书：${bookId} 还没有图鉴接入证据链`);
  }
  const highFreqCovered = [...HIGH_FREQ_BOOKS].filter((bookId) => coveredBooks.has(bookId));
  if (highFreqCovered.length < 2) {
    errors.push(`样板模式要求高频五书至少 2 部接入，当前只有 ${highFreqCovered.length} 部`);
  }
  if (!textChecked || !metadataOnly) {
    errors.push("样板模式必须同时覆盖 text-checked 与 metadata-only，不能只跑通一条路径");
  }
}

if (errors.length) {
  console.error(`图鉴证据链校验失败：${errors.length} 项`);
  for (const error of errors.slice(0, 60)) console.error(` - ${error}`);
  process.exit(1);
}

const mode = STRICT ? "全量模式" : "样板模式";
const gap = artifacts.length - referenced;
console.log(`图鉴证据链校验通过（${mode}）：${referenced}/${artifacts.length} 件已接入；text-checked ${textChecked} / metadata-only ${metadataOnly}。`);
console.log(`证据口径：chapter ${scopeCount.chapter} / section ${scopeCount.section} / book ${scopeCount.book}。`);
console.log(`图像依据：${Object.entries(basisCount).map(([k, v]) => `${k} ${v}`).join(" / ")}。`);
if (!STRICT && gap > 0) console.log(`尚有 ${gap} 件旧图鉴未接入；全量铺完后用 npm run verify:artifacts:strict。`);
