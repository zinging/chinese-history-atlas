#!/usr/bin/env node
/**
 * 思想源流人物档白话闸门（2026-12）。
 *
 * 目标：人物档里的导语、核心思想、思想内核、人生时间线，必须是能给普通读者读懂的白话，
 * 不允许把文言句子原样搬进叙述。书名、引文可以保留原文，但必须放在「」或书名号里，
 * 并在前后给出白话解释。
 *
 * 检查项：
 * 1. 39 本人物档都有 intro / core / kernel / timeline，且长度、条数达标；
 * 2. 时间线每条都有 year / event / note；
 * 3. 叙述里不得出现「矣/焉/哉/兮」等文言句末助词；
 * 4. 叙述里不得出现已知的文言句式与旧式公文用语；
 * 5. 问题线节点全部落到真实人物档，不再允许 gap / 待补；
 * 6. 39 本人物档都必须至少被一条问题线引用；
 * 7. 每本书的每一章都必须有 sourceRef.book / sourceRef.chapter 与合法 quoteStatus
 *    （exact=原文、excerpt=节引、paraphrase=译述），缺出处或缺引文性质直接失败；
 * 8. 章节的白话译文、背景与点评同样过白话检查。
 *
 * 用法：npm run verify:thought
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECTS = ['rujia', 'daojia', 'foxue', 'zhuzi', 'lixue'];
const THREAD_SECTS = ['xuanxue', 'daojiao', 'shixue', 'xixue', 'qimeng', 'puxue', 'weixin', 'daotong', 'xinxue', 'banruo', 'jingxue', 'suitang'];
const LIMIT = { intro: 120, core: 80, kernel: 100, timeline: 5 };
const QUOTE_STATUSES = ['exact', 'excerpt', 'paraphrase'];

const CLASSICAL = [
  '卒于', '病卒', '薨', '殁', '享年', '奔吴', '奔楚', '适周', '适楚', '去鲁', '去齐',
  '入郢', '五战', '再拜', '下帷讲诵', '以次相授', '推说灾异', '正谊明道', '摄相事',
  '心丧', '庐墓', '私淑', '三为祭酒', '废居', '国除', '饮鸩', '就国', '赐书', '悬千金',
  '拜为将', '斩宠姬', '师事', '受业', '从祀', '追封', '赐谥', '下诏', '上疏', '廷杖',
  '编管', '削籍', '落职', '丁忧', '致仕', '乞骸骨', '视事', '行在', '袭封', '面有饥色',
  '著书数万言', '做秦国的相', '遭人谗毁', '王相', '中大夫',
];

const stripQuotes = (s) => String(s || '')
  .replace(/「[^」]*」/g, '')
  .replace(/“[^”]*”/g, '')
  .replace(/"[^"]*"/g, '')
  .replace(/《[^》]*》/g, '');

const errors = [];
const stats = {
  main: 0,
  supplement: 0,
  events: 0,
  chars: 0,
  minTl: Infinity,
  maxTl: 0,
  chapters: 0,
  sourcedChapters: 0,
  quoteExact: 0,
  quoteExcerpt: 0,
  quoteParaphrase: 0,
};
const bookKeys = new Set();

function checkBook(book, tag, kind) {
  if (!book.kernel) return;
  stats[kind] += 1;
  bookKeys.add(tag);

  for (const field of ['intro', 'core', 'kernel']) {
    const text = String(book[field] || '').trim();
    if (!text) errors.push(`${tag}: 缺少 ${field}`);
    else if (text.length < LIMIT[field]) errors.push(`${tag}: ${field} 过短（${text.length} < ${LIMIT[field]}）`);
    stats.chars += text.length;
  }

  const tl = Array.isArray(book.timeline) ? book.timeline : [];
  if (tl.length < LIMIT.timeline) errors.push(`${tag}: 时间线只有 ${tl.length} 条（至少 ${LIMIT.timeline} 条）`);
  stats.minTl = Math.min(stats.minTl, tl.length);
  stats.maxTl = Math.max(stats.maxTl, tl.length);
  stats.events += tl.length;

  tl.forEach((item, i) => {
    if (!item || typeof item !== 'object') { errors.push(`${tag}: 时间线第 ${i + 1} 条不是对象`); return; }
    for (const key of ['year', 'event', 'note']) {
      if (!String(item[key] || '').trim()) errors.push(`${tag}: 时间线第 ${i + 1} 条缺 ${key}`);
    }
  });

  const checkText = (label, text) => {
    if (!text) return;
    const plain = stripQuotes(text);
    if (/[矣焉哉兮]/.test(plain)) errors.push(`${tag} / ${label}: 还有文言句末助词（矣/焉/哉/兮）`);
    for (const term of CLASSICAL) {
      if (plain.includes(term)) errors.push(`${tag} / ${label}: 文言残留「${term}」`);
    }
  };

  checkText('intro', book.intro);
  checkText('core', book.core);
  checkText('kernel', book.kernel);
  for (const [i, p] of (book.people || []).entries()) checkText(`人物 ${p.name || i + 1}`, p.intro);
  tl.forEach((item, i) => {
    checkText(`时间线 ${i + 1} 事件`, item.event);
    checkText(`时间线 ${i + 1} 说明`, item.note);
  });
  for (const [i, x] of (book.funFacts || []).entries()) checkText(`趣闻 ${i + 1}`, x.fact);
  for (const [i, x] of (book.extras || []).entries()) checkText(`名句 ${i + 1} 解释`, x.explain);

  // 章节出处与引文性质：思想源流走「原文—译文—点评」，但不允许把转引、节引、译述混作逐字原文。
  const chapters = Array.isArray(book.chapters) ? book.chapters : [];
  if (!chapters.length) errors.push(`${tag}: 缺少 chapters（书稿至少要有名篇精读）`);
  chapters.forEach((c, i) => {
    stats.chapters += 1;
    const label = `${tag} 第 ${i + 1} 章`;
    if (!c || typeof c !== 'object') { errors.push(`${label}: 不是对象`); return; }
    if (!String(c.original || '').trim()) errors.push(`${label}: 缺 original`);
    if (!String(c.gloss || '').trim()) errors.push(`${label}: 缺 gloss`);
    if (!String(c.context || '').trim()) errors.push(`${label}: 缺 context`);
    checkText(`${label} 译文`, c.gloss);
    checkText(`${label} 背景`, c.context);
    checkText(`${label} 点评`, c.afterword);
    checkText(`${label} 出处说明`, c.sourceRef && c.sourceRef.note);
    const ref = c.sourceRef;
    if (!ref || typeof ref !== 'object') {
      errors.push(`${label}: 缺 sourceRef`);
    } else {
      if (!String(ref.book || '').trim()) errors.push(`${label}: sourceRef 缺 book`);
      if (!String(ref.chapter || '').trim()) errors.push(`${label}: sourceRef 缺 chapter`);
      if (String(ref.book || '').trim() && String(ref.chapter || '').trim()) stats.sourcedChapters += 1;
    }
    if (!QUOTE_STATUSES.includes(c.quoteStatus)) {
      errors.push(`${label}: quoteStatus 应为 exact / excerpt / paraphrase，实际为 ${JSON.stringify(c.quoteStatus)}`);
    } else {
      if (c.quoteStatus === 'exact') stats.quoteExact += 1;
      if (c.quoteStatus === 'excerpt') stats.quoteExcerpt += 1;
      if (c.quoteStatus === 'paraphrase') stats.quoteParaphrase += 1;
    }
  });
}

for (const sect of SECTS) {
  const dir = path.join(ROOT, 'data', sect, 'books');
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const book = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    checkBook(book, `${sect}/${file.replace(/\.json$/, '')}`, 'main');
  }
}

const threadDir = path.join(ROOT, 'data', 'thread', 'books');
if (!fs.existsSync(threadDir)) {
  errors.push('缺少 data/thread/books（专题人物档目录）');
} else {
  for (const file of fs.readdirSync(threadDir).filter((f) => f.endsWith('.json')).sort()) {
    const book = JSON.parse(fs.readFileSync(path.join(threadDir, file), 'utf8'));
    checkBook(book, `thread/${file.replace(/\.json$/, '')}`, 'supplement');
  }
}

if (stats.main !== 27) errors.push(`主档应为 27 本，实际 ${stats.main} 本`);
if (stats.supplement !== 12) errors.push(`专题人物档应为 12 本，实际 ${stats.supplement} 本`);

/* 问题线：所有节点必须落到真实人物档，不允许再出现 gap / 待补。 */
const threadStats = { threads: 0, nodes: 0, gaps: 0, existing: 0 };
const coveredBooks = new Set();
const threadsPath = path.join(ROOT, 'data', 'index', 'thought-threads.json');
if (!fs.existsSync(threadsPath)) {
  errors.push('缺少 data/index/thought-threads.json（问题线索引）');
} else {
  const doc = JSON.parse(fs.readFileSync(threadsPath, 'utf8'));
  const threads = Array.isArray(doc.threads) ? doc.threads : [];
  threadStats.threads = threads.length;
  if (threads.length !== 6) errors.push(`问题线应为 6 条，实际 ${threads.length} 条`);
  const ids = new Set();
  for (const t of threads) {
    if (!t || !t.id) { errors.push('问题线缺 id'); continue; }
    if (ids.has(t.id)) errors.push(`问题线 id 重复：${t.id}`);
    ids.add(t.id);
    for (const key of ['label', 'title', 'question', 'intro']) {
      if (!String(t[key] || '').trim()) errors.push(`${t.id}: 问题线缺 ${key}`);
    }
    const nodes = Array.isArray(t.nodes) ? t.nodes : [];
    if (nodes.length < 3) errors.push(`${t.id}: 节点只有 ${nodes.length} 个（至少 3 个）`);
    threadStats.nodes += nodes.length;
    for (const [i, n] of nodes.entries()) {
      if (!n || !String(n.label || '').trim()) { errors.push(`${t.id} 第 ${i + 1} 个节点缺 label`); continue; }
      if (!String(n.year || '').trim()) errors.push(`${t.id} / ${n.label}: 缺 year`);
      if (n.gap) {
        threadStats.gaps += 1;
        errors.push(`${t.id} / ${n.label}: 仍有待补节点（本轮应全部补完）`);
        continue;
      }
      threadStats.existing += 1;
      if (!String(n.bookId || '').trim() || !String(n.sect || '').trim()) {
        errors.push(`${t.id} / ${n.label}: 已有节点缺 bookId 或 sect`);
        continue;
      }
      if (!SECTS.includes(n.sect) && !THREAD_SECTS.includes(n.sect)) {
        errors.push(`${t.id} / ${n.label}: 未知学派 ${n.sect}`);
      }
      const key = n.dataSect === 'thread' ? `thread/${n.bookId}` : `${n.sect}/${n.bookId}`;
      if (!bookKeys.has(key)) {
        errors.push(`${t.id} / ${n.label}: 指向不存在的人物档 ${key}`);
      } else {
        coveredBooks.add(key);
      }
      if (!String(n.stance || '').trim()) errors.push(`${t.id} / ${n.label}: 已有节点缺 stance`);
    }
  }
  for (const key of bookKeys) {
    if (!coveredBooks.has(key)) errors.push(`问题线未覆盖人物档：${key}`);
  }
}

if (errors.length) {
  console.error(`白话检查失败：${errors.length} 处`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

console.log('白话检查通过：39 本人物档');
console.log(`导语/核心/内核共 ${stats.chars} 字；时间线 ${stats.events} 条（最少 ${stats.minTl} 条，最多 ${stats.maxTl} 条）`);
console.log(`章节出处 ${stats.sourcedChapters}/${stats.chapters} 章（原文 ${stats.quoteExact} · 节引 ${stats.quoteExcerpt} · 译述 ${stats.quoteParaphrase}）`);
console.log(`问题线 ${threadStats.threads} 条：${threadStats.nodes} 个节点（${threadStats.existing} 个已有节点、${threadStats.gaps} 处待补；覆盖 ${coveredBooks.size} 本人物档）`);
console.log('规则：叙述用白话；引文放「」或书名号；文言句式与旧式公文用语零残留；每章必须标出处与引文性质；章节译文与点评同样过白话检查。');
