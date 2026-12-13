#!/usr/bin/env node
/**
 * 神话图鉴「证据链」闸门。
 *
 * 与格物的 verify:artifacts 同一思路，但按神话文本的特点收窄了两处：
 * 1. 神话典籍大多没有可拆的卷组子目，scope 只允许 chapter / book 两级；
 *    站内已收的具体章节用 chapter，只能锁到书中某一篇/卷/回的用 book，
 *    再由 locus 记下真实定位，避免把“书目级”说成“篇卷级”。
 * 2. 版本层普遍只到「通行本」，尚未锁到具体整理本，因此强制 editionStatus=unlocked；
 *    这并不是放弃核对——text-checked 仍然要求 quote 与站内章节原文逐字连续一致。
 *
 * 同时守住显示分层：note 只写神兽/故事本身，不能混入图像依据或待校话术。
 *
 * 用法：
 *   npm run verify:myth-artifacts         # 全量（116 条全部接入后才有意义）
 *   npm run verify:myth-artifacts:sample  # 样板（至少 10 条、十书齐全）
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARTIFACTS_PATH = process.env.MYTH_ARTIFACTS_PATH
  ? path.resolve(process.env.MYTH_ARTIFACTS_PATH)
  : path.join(ROOT, "data", "myth", "artifacts.json");
const INDEX_PATH = path.join(ROOT, "data", "myth", "index.json");
const BOOKS_DIR = path.join(ROOT, "data", "myth", "books");
const STRICT = process.argv.includes("--strict");
const MIN_SAMPLE = 10;
const SAMPLE_BOOKS = new Set([
  "shanhaijing",
  "xiyouji",
  "fengshen",
  "liaozhai",
  "soushen",
  "jinghua",
  "ziyu",
  "yuewei",
  "taiping",
  "huainanzi",
]);

const VALID_STATUS = new Set(["text-checked", "metadata-only"]);
const VALID_SCOPES = new Set(["chapter", "book"]);
const VALID_EDITION_STATUS = new Set(["locked", "unlocked"]);
const BASIS_TYPES = new Map([
  ["text-reconstruction", "据原文复原"],
  ["paraphrase-reconstruction", "据译述复原"],
  ["later-imagination", "后世想象复原"],
]);
// note 里不该出现的“依据话术”——这些属于 imageBasis / sourceRef。
const BASIS_TALK = /非原书|本图|此图|仅作|仅以|图像依据|原书插图|后世想象复原|据原文复原|据译述复原|原文待校|书目待校|未定位到具体篇卷|示意图|书影/;

const errors = [];
const artifacts = JSON.parse(fs.readFileSync(ARTIFACTS_PATH, "utf8"));
const index = JSON.parse(fs.readFileSync(INDEX_PATH, "utf8"));
const bookNames = new Map((index.books || []).map((b) => [b.id, b.name]));

const books = new Map();
for (const file of fs.readdirSync(BOOKS_DIR).filter((f) => f.endsWith(".json"))) {
  const book = JSON.parse(fs.readFileSync(path.join(BOOKS_DIR, file), "utf8"));
  books.set(book.id || file.replace(/\.json$/, ""), book);
}

function normalize(text) {
  return String(text || "").replace(/[\s，。；：、！？“”‘’《》〈〉『』…—（）()·,.;:!?"'<>]/g, "");
}

let referenced = 0;
let textChecked = 0;
let metadataOnly = 0;
const basisCount = {};
const scopeCount = { chapter: 0, book: 0 };
let indexOnly = 0;
const coveredBooks = new Set();

for (const artifact of artifacts) {
  const hasRef = !!artifact.sourceRef;
  const hasBasis = !!artifact.imageBasis;
  if (!hasRef && !hasBasis) continue;

  referenced += 1;
  const label = `${artifact.book || "?"}/${artifact.name || "(未命名图鉴)"}`;

  if (!String(artifact.note || "").trim()) {
    errors.push(`${label}: note 是神兽/故事介绍，不能为空`);
  } else if (BASIS_TALK.test(String(artifact.note))) {
    errors.push(`${label}: note 只写神兽/故事本身，来源、图像依据与待校话术应放进 imageBasis 或 sourceRef`);
  }

  if (!hasRef || !hasBasis) {
    errors.push(`${label}: sourceRef 与 imageBasis 必须同时存在`);
    continue;
  }

  const ref = artifact.sourceRef;
  const basis = artifact.imageBasis;
  const basisNote = String(basis.note || "");

  if (!String(ref.bookId || "").trim()) errors.push(`${label}: sourceRef 缺 bookId`);
  if (!String(ref.locus || "").trim()) errors.push(`${label}: sourceRef 缺 locus（图鉴在原书中的真实篇/卷/回定位）`);
  if (!String(ref.chapter || "").trim()) errors.push(`${label}: sourceRef 缺 chapter`);
  if (!String(ref.edition || "").trim()) errors.push(`${label}: sourceRef 缺 edition`);
  if (!VALID_STATUS.has(ref.status)) {
    errors.push(`${label}: sourceRef.status 必须是 text-checked / metadata-only`);
  }
  if (!VALID_EDITION_STATUS.has(ref.editionStatus)) {
    errors.push(`${label}: sourceRef.editionStatus 必须是 locked / unlocked`);
  } else if (ref.editionStatus === "unlocked" && ref.edition !== "通行本") {
    errors.push(`${label}: editionStatus=unlocked 时 edition 必须是“通行本”；锁到具体整理本后请改 locked`);
  }
  const scope = ref.scope || "chapter";
  if (!VALID_SCOPES.has(scope)) {
    errors.push(`${label}: sourceRef.scope 只能是 chapter / book（神话没有可拆的卷组子目，不设 section）`);
  } else {
    scopeCount[scope] += 1;
  }

  const bookId = String(ref.bookId || "").trim();
  const book = books.get(bookId);
  const expectedName = bookNames.get(bookId);
  if (!book) {
    errors.push(`${label}: bookId "${bookId}" 不在 data/myth/books 中`);
    continue;
  }
  coveredBooks.add(bookId);
  if (!expectedName) {
    errors.push(`${label}: bookId "${bookId}" 不在 data/myth/index.json 中`);
  } else if (artifact.book !== expectedName) {
    errors.push(`${label}: artifact.book "${artifact.book || ""}" 与 bookId "${bookId}" 的书名 "${expectedName}" 不一致`);
  }
  if (!books.has(bookId)) continue;

  // locus 至少要比 from 更精确：去掉书名前缀后，from 应完整出现在 locus 中。
  const from = String(artifact.from || "").trim();
  const fromRest = expectedName && from.startsWith(expectedName + "·")
    ? from.slice(expectedName.length + 1)
    : from;
  const fromNorm = normalize(fromRest);
  const locusNorm = normalize(ref.locus);
  if (fromNorm && !locusNorm.includes(fromNorm)) {
    errors.push(`${label}: locus "${ref.locus}" 未包含 from "${from}"，图鉴定位写得比出处还粗`);
  }

  const chapterEntry = (book.chapters || []).find((c) => c.title === ref.chapter);
  const indexEntry = (book.chapterIndex || []).find((c) => c.title === ref.chapter);
  if (scope === "book") {
    if (ref.chapter !== "全书") errors.push(`${label}: book 级 sourceRef.chapter 必须是“全书”`);
    if (ref.status !== "metadata-only") errors.push(`${label}: book 级只能标 metadata-only，不得声称已逐字核对`);
    if (!/站内未收|未定位/.test(basisNote)) {
      errors.push(`${label}: book 级 imageBasis.note 必须写明“站内未收/未定位”，不能把书目级说成篇卷级`);
    }
  } else if (!chapterEntry && !indexEntry) {
    errors.push(`${label}: chapter "${ref.chapter}" 不在《${expectedName || bookId}》已收章节或章目索引中`);
  } else {
    // 章名首段（篇名/回目）必须出现在 locus 里，防止把“青丘之山”错挂到“招摇山”那一章。
    const head = String(ref.chapter).split(/\s*·\s*/)[0].trim();
    if (head && !locusNorm.includes(normalize(head))) {
      errors.push(`${label}: locus "${ref.locus}" 未包含章名首段 "${head}"`);
    }
    if (!chapterEntry && indexEntry) {
      indexOnly += 1;
      if (ref.chapterKind !== "index") {
        errors.push(`${label}: 只登记篇目、没有原文的章节必须标 chapterKind="index"`);
      }
      if (ref.status !== "metadata-only") {
        errors.push(`${label}: 篇目索引级只能标 metadata-only，不得声称已逐字核对`);
      }
      if (basis.type !== "later-imagination") {
        errors.push(`${label}: 篇目索引级只能用作“后世想象复原”，没有原文可据`);
      }
      if (!/站内未收|未定位/.test(basisNote)) {
        errors.push(`${label}: 篇目索引级 imageBasis.note 必须写明“站内未收/未定位”`);
      }
    } else if (ref.chapterKind === "index") {
      errors.push(`${label}: 该章已有整章原文，不得再标 chapterKind="index"`);
    }
  }

  if (ref.status === "text-checked") {
    textChecked += 1;
    if (scope !== "chapter") errors.push(`${label}: text-checked 只能用于 chapter 级`);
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
      errors.push(`${label}: metadata-only 不得填写 quote，避免把补景/想象冒充逐字原文`);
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
  if (!basisNote.trim()) errors.push(`${label}: imageBasis.note 不能为空`);
  if (!/非原书/.test(basisNote)) {
    errors.push(`${label}: imageBasis.note 必须说明“非原书”，这些典籍没有可对照的原书插图`);
  }

  if (basis.type === "text-reconstruction") {
    if (ref.status !== "text-checked") {
      errors.push(`${label}: text-reconstruction 只能用于 text-checked 条目`);
    }
    if (!/原文|节引/.test(basisNote)) {
      errors.push(`${label}: text-reconstruction 的 note 必须说明“原文/节引”`);
    }
    if (!/后世|重绘|佚/.test(basisNote)) {
      errors.push(`${label}: text-reconstruction 的 note 必须交代图像为后世重绘或原图已佚`);
    }
  }
  if (basis.type === "paraphrase-reconstruction") {
    if (ref.status !== "metadata-only") {
      errors.push(`${label}: paraphrase-reconstruction 只能用于 metadata-only 条目`);
    }
    if (scope !== "chapter") {
      errors.push(`${label}: paraphrase-reconstruction 只能用于 chapter 级；book 级没有可对应的章节译述`);
    }
    if (!/译述/.test(basisNote) || !/待校/.test(basisNote)) {
      errors.push(`${label}: paraphrase-reconstruction 的 note 必须写明“译述”与“待校”`);
    }
  }
  if (basis.type === "later-imagination") {
    if (!/后世/.test(basisNote) || !/想象/.test(basisNote)) {
      errors.push(`${label}: later-imagination 的 note 必须写明“后世”与“想象”`);
    }
  }
}

if (STRICT && referenced !== artifacts.length) {
  errors.push(`全量模式要求 ${artifacts.length} 条图鉴全部接入，当前只有 ${referenced} 条`);
}
if (!STRICT) {
  if (referenced < MIN_SAMPLE) {
    errors.push(`样板模式要求至少 ${MIN_SAMPLE} 条图鉴接入，当前只有 ${referenced} 条`);
  }
  for (const bookId of SAMPLE_BOOKS) {
    if (!coveredBooks.has(bookId)) errors.push(`样板模式缺书：${bookId} 还没有图鉴接入证据链`);
  }
  if (!textChecked || !metadataOnly) {
    errors.push("样板模式必须同时覆盖 text-checked 与 metadata-only");
  }
  for (const t of BASIS_TYPES.keys()) {
    if (!basisCount[t]) errors.push(`样板模式缺图像依据类型：${t}`);
  }
  if (!scopeCount.chapter || !scopeCount.book) {
    errors.push("样板模式必须同时覆盖 chapter 与 book 两级定位");
  }
}

if (errors.length) {
  console.error(`神话图鉴证据链校验失败：${errors.length} 项`);
  for (const error of errors.slice(0, 60)) console.error(` - ${error}`);
  process.exit(1);
}

const mode = STRICT ? "全量模式" : "样板模式";
const gap = artifacts.length - referenced;
console.log(`神话图鉴证据链校验通过（${mode}）：${referenced}/${artifacts.length} 条已接入；text-checked ${textChecked} / metadata-only ${metadataOnly}。`);
console.log(`定位口径：chapter ${scopeCount.chapter}（其中篇目索引 ${indexOnly}）/ book ${scopeCount.book}；覆盖 ${coveredBooks.size} 部典籍。`);
console.log(`图像依据：${Object.entries(basisCount).map(([k, v]) => `${BASIS_TYPES.get(k) || k} ${v}`).join(" / ")}。`);
if (!STRICT && gap > 0) console.log(`尚有 ${gap} 条未接入；全量铺完后用 npm run verify:myth-artifacts。`);
