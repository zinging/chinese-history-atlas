#!/usr/bin/env node
/**
 * 神话异志「文本闸门」。
 *
 * 不是只查 quoteStatus/sourceRef 字段，而是同时检查：
 * - 九书 schema 是否齐全（name/person/meta/quotePolicy）；
 * - 章节原文是否为可读文言文本（中文占比、无英文占位、无现代叙述词）；
 * - exact / excerpt / paraphrase 的文本形态是否与声明一致；
 * - sourceRef 的书名、篇目是否和章节、书目对得上；
 * - 116 条图鉴是否都有合法 kind，且没有同书重名。
 *
 * 用法：npm run verify:myth
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BOOK_DIR = path.join(ROOT, "data", "myth", "books");
const INDEX_PATH = path.join(ROOT, "data", "myth", "index.json");
const ARTIFACTS_PATH = path.join(ROOT, "data", "myth", "artifacts.json");
const SCHEMATIC_PATH = path.join(ROOT, "data", "myth", "schematic.json");

const STATUS_VALUES = ["exact", "excerpt", "paraphrase"];
const STATUS_LABELS = {
  exact: "原文",
  excerpt: "节引",
  paraphrase: "译述"
};
const KIND_LABELS = {
  beast: "神兽",
  character: "人物",
  place: "方国",
  object: "器物",
  immortal: "神仙",
  event: "异事"
};
const REQUIRED_BOOK_KEYS = [
  "id", "name", "person", "meta", "intro", "core", "outline",
  "chapters", "funFacts", "timeline", "extras", "quotePolicy"
];
const MODERN_MARKERS = [
  "后来", "当时", "最终", "结果", "为了", "因为", "没有", "这个",
  "他们", "人们", "开始", "结束", "故事", "情节", "父亲", "母亲",
  "认为", "表示", "进行", "成为", "被称为", "据说", "传说",
  "介绍", "主要", "内容", "意思", "翻译", "后来人"
];

const errors = [];
const stats = {
  books: 0,
  chapters: 0,
  artifacts: 0,
  status: { exact: 0, excerpt: 0, paraphrase: 0 },
  kinds: Object.fromEntries(Object.keys(KIND_LABELS).map((k) => [k, 0]))
};

function err(message) {
  errors.push(message);
}

function textOf(value) {
  return String(value || "").trim();
}

function cjkRatio(text) {
  const cjk = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const punct = (text.match(/[，。！？；：“”‘’（）《》、…—·]/g) || []).length;
  const ascii = (text.match(/[\x00-\x7F]/g) || []).length;
  return cjk / Math.max(1, cjk + punct + ascii);
}

function checkClassicalText(label, text) {
  if (text.length < 20) err(`${label}: 原文过短（${text.length} 字），不足以构成可核节引`);
  if (/[A-Za-z]/.test(text)) err(`${label}: 原文含拉丁字母，可能残留占位词或现代转述`);
  if (/[0-9]/.test(text)) err(`${label}: 原文含阿拉伯数字，应先核对是否原文写法`);
  if (/(later|TODO|待补|原文待补|待核|占位|placeholder)/i.test(text)) {
    err(`${label}: 原文含占位/待补标记`);
  }
  const hit = MODERN_MARKERS.find((m) => text.includes(m));
  if (hit) err(`${label}: 原文含现代叙述词「${hit}」，不能按节引/原文展示`);
  if (cjkRatio(text) < 0.65) {
    err(`${label}: 中文占比过低（${(cjkRatio(text) * 100).toFixed(1)}%），不像文言节引`);
  }
}

const index = JSON.parse(fs.readFileSync(INDEX_PATH, "utf8"));
const bookMeta = new Map((index.books || []).map((b) => [b.id, b]));
const expectedArtifactCount = index.artifacts?.count;
const seenArtifacts = new Set();

if (!Array.isArray(index.books) || !index.books.length) err("index.json: books 为空");
if (!expectedArtifactCount) err("index.json: artifacts.count 缺失");

for (const file of fs.readdirSync(BOOK_DIR).filter((f) => f.endsWith(".json")).sort()) {
  const bookId = path.basename(file, ".json");
  const book = JSON.parse(fs.readFileSync(path.join(BOOK_DIR, file), "utf8"));
  const meta = bookMeta.get(bookId);

  if (!meta) err(`${file}: index.json 没有对应书籍 ${bookId}`);
  if (book.id !== bookId) err(`${file}: id 与文件名不一致`);

  for (const key of REQUIRED_BOOK_KEYS) {
    const value = book[key];
    const empty = Array.isArray(value) ? value.length === 0 : value === undefined || value === null || String(value).trim() === "";
    if (empty) err(`${file}: 缺 schema 字段 ${key}`);
  }
  if (meta) {
    if (book.name !== meta.name) err(`${file}: name 与 index.json 不一致`);
    if (book.person !== meta.person) err(`${file}: person 与 index.json 不一致`);
    if (book.meta !== meta.meta) err(`${file}: meta 与 index.json 不一致`);
  }
  if (!String(book.quotePolicy || "").includes("节引")) {
    err(`${file}: quotePolicy 未说明「节引」口径`);
  }
  if (!Array.isArray(book.chapters) || !book.chapters.length) {
    err(`${file}: chapters 为空`);
    continue;
  }

  stats.books += 1;
  for (const c of book.chapters) {
    stats.chapters += 1;
    const label = `${file} / ${c.title || "(无标题)"}`;
    const status = c.quoteStatus;
    const original = textOf(c.original);
    const gloss = textOf(c.gloss);
    const ref = c.sourceRef;

    if (!c.title) err(`${label}: 缺章节标题`);
    if (!STATUS_VALUES.includes(status)) {
      err(`${label}: quoteStatus 无效或缺失`);
    } else {
      stats.status[status] += 1;
    }
    if (!ref || !textOf(ref.book) || !textOf(ref.chapter) || !textOf(ref.edition)) {
      err(`${label}: sourceRef 缺 book/chapter/edition`);
    } else {
      if (!ref.book.includes(book.name || "")) err(`${label}: sourceRef.book 与本书书名不匹配`);
      if (!String(c.title || "").includes(ref.chapter)) {
        err(`${label}: sourceRef.chapter「${ref.chapter}」未出现在章节标题中`);
      }
      if (ref.edition.includes("网络") || ref.edition.includes("维基")) {
        err(`${label}: edition 不能只写网络来源，需给通行本/刊本`);
      }
      if (textOf(ref.note).length < 4) err(`${label}: sourceRef.note 过短，无法说明依据`);
    }

    if (status === "exact") {
      if (/……|\.\.\./.test(original)) err(`${label}: exact 不应带省略号，除非另有全文异文说明`);
      if (!/全文|完整/.test(textOf(ref?.note))) err(`${label}: exact 需在 sourceRef.note 说明「全文/完整」依据`);
    }
    if (status === "excerpt" && !/节引|摘引|节选|据通行本/.test(textOf(ref?.note))) {
      err(`${label}: excerpt 需在 sourceRef.note 说明「节引/摘引/节选」`);
    }
    if (status === "paraphrase" && !/译述|白话|现代/.test(textOf(ref?.note))) {
      err(`${label}: paraphrase 需在 sourceRef.note 说明「译述/白话/现代」`);
    }

    if (!original) {
      err(`${label}: original 为空`);
    } else if (status !== "paraphrase") {
      checkClassicalText(label, original);
    }

    if (!gloss) {
      err(`${label}: gloss 为空`);
    } else {
      if (gloss.length < Math.max(20, original.length * 0.6)) {
        err(`${label}: gloss 过短，未覆盖原文信息`);
      }
      if (cjkRatio(gloss) < 0.55) err(`${label}: gloss 中文占比过低`);
    }
  }
}

if (stats.chapters !== 43) err(`章节总数为 ${stats.chapters}，预期 43 章`);

const artifacts = JSON.parse(fs.readFileSync(ARTIFACTS_PATH, "utf8"));
const declaredByKind = index.artifacts?.byKind || {};
if (!declaredByKind || !Object.keys(KIND_LABELS).every((k) => Number.isInteger(declaredByKind[k]))) {
  err("index.json: artifacts.byKind 缺类别计数");
}
if (!Array.isArray(artifacts)) {
  err("artifacts.json: 顶层必须是数组");
} else {
  stats.artifacts = artifacts.length;
  if (expectedArtifactCount && artifacts.length !== expectedArtifactCount) {
    err(`图鉴总数为 ${artifacts.length}，index.json 记录为 ${expectedArtifactCount}`);
  }
  for (const [i, a] of artifacts.entries()) {
    const label = `artifacts[${i}] / ${a.name || "(无名)"}`;
    if (!textOf(a.name)) err(`${label}: 缺 name`);
    if (!textOf(a.book)) err(`${label}: 缺 book`);
    if (!textOf(a.from)) err(`${label}: 缺 from`);
    if (!textOf(a.note)) err(`${label}: 缺 note`);
    if (!KIND_LABELS[a.kind]) err(`${label}: kind 无效或缺失（${a.kind || "空"}）`);
    else stats.kinds[a.kind] += 1;
    if (!bookMeta.size) continue;
    const knownBook = [...bookMeta.values()].some((b) => b.name === a.book);
    if (!knownBook) err(`${label}: book「${a.book}」不在九书索引中`);
    const key = `${a.book}::${a.name}`;
    if (seenArtifacts.has(key)) err(`${label}: 同书图鉴重名`);
    seenArtifacts.add(key);
  }
  for (const k of Object.keys(KIND_LABELS)) {
    if (Number.isInteger(declaredByKind[k]) && declaredByKind[k] !== stats.kinds[k]) {
      err(`index.json: byKind.${k}=${declaredByKind[k]}，实际为 ${stats.kinds[k]}`);
    }
  }
}

// 舆图热点：题眼（hook）与站点逐一对齐。
// 舆图卡片只承担「认地方」，原文与译文在下方路线详情；题眼是这一站的编辑评点，
// 既不能缺，也不能与路线站名错位——两套数据靠数组下标隐式对齐，最容易在扩写时走散。
const schematic = JSON.parse(fs.readFileSync(SCHEMATIC_PATH, "utf8"));
const schRoutes = schematic.routes || [];
let hookCount = 0;
if (schRoutes.length !== 6) err(`schematic.routes 为 ${schRoutes.length} 条，预期 6 条`);
schRoutes.forEach((r, ri) => {
  const label = `schematic.routes[${ri}]`;
  const hots = r.hots || [];
  const seenHook = new Set();
  hots.forEach((h, hi) => {
    const tag = `${label}.hots[${hi}] / ${h.name || "(无名)"}`;
    const hook = textOf(h.hook);
    if (!hook) {
      err(`${tag}: 缺 hook（题眼）`);
    } else {
      hookCount += 1;
      if (hook.length < 15 || hook.length > 25) {
        err(`${tag}: hook 长 ${hook.length} 字，应在 15–25 字`);
      }
      if (seenHook.has(hook)) err(`${tag}: 同路线题眼重复`);
      seenHook.add(hook);
    }
  });
  const pts = index.routes?.[ri]?.points || [];
  if (pts.length !== hots.length) {
    err(`${label}: 热点 ${hots.length} 个，index.json 站点 ${pts.length} 个`);
  } else {
    hots.forEach((h, hi) => {
      if (h.name !== pts[hi].name) {
        err(`${label}.hots[${hi}]: 热点「${h.name}」与站点「${pts[hi].name}」不对齐`);
      }
      const pointHook = textOf(pts[hi].hook);
      if (!pointHook) {
        err(`${label}.points[${hi}] / ${pts[hi].name || "(无名)"}: index.json 站点缺 hook（题眼）`);
      } else if (pointHook !== textOf(h.hook)) {
        err(`${label}.points[${hi}] / ${pts[hi].name}: index.json 题眼与 schematic 不一致`);
      }
    });
  }
});
stats.hooks = hookCount;

if (errors.length) {
  console.error(`神话文本闸门失败：${errors.length} 项`);
  for (const e of errors.slice(0, 60)) console.error(" - " + e);
  process.exit(1);
}

const statusText = STATUS_VALUES.map((k) => `${STATUS_LABELS[k]} ${stats.status[k]}`).join(" / ");
const kindText = Object.keys(KIND_LABELS).map((k) => `${KIND_LABELS[k]} ${stats.kinds[k]}`).join(" / ");
console.log(`神话文本闸门通过：${stats.books} 本 / ${stats.chapters} 章 / ${stats.artifacts} 条图鉴`);
console.log(`章节：${statusText}`);
console.log(`图鉴：${kindText}`);
console.log(`舆图题眼：${stats.hooks} 条（15–25 字，index.json 与站点逐一对齐）`);
