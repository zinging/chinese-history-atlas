// 神话异志首页（data/myth/home.json）与六段文类分类一致性闸门。
// 用法：node scripts/verify-myth-home.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (...xs) => path.join(ROOT, ...xs);
const readJson = (rel) => JSON.parse(fs.readFileSync(P(rel), 'utf8'));
const errors = [];
const err = (msg) => errors.push(msg);

const home = readJson('data/myth/home.json');
const index = readJson('data/myth/index.json');
const artifacts = readJson('data/myth/artifacts.json');
const discourses = readJson('data/myth/discourses.json');

const STAGE_IDS = ['shanggu', 'zhiguai', 'tangxiaoshuo', 'shenmo', 'guihu', 'wenren'];
const books = index.books || [];
const booksById = new Map(books.map((b) => [b.id, b]));
const cats = (index.categories || []).map((c) => c.name);

if ((index.categories || []).length !== 6) err(`index.json categories 应为 6 段，实为 ${(index.categories || []).length}`);
if ((index.categories || []).map((c) => c.id).join(',') !== STAGE_IDS.join(',')) err('index.json categories id 顺序应为六段演进顺序');

// 六段文类：字段、顺序、十部典籍全覆盖且只归一段
const stages = home.stages || [];
if (stages.length !== 6) err(`home.json stages 应为 6 段，实为 ${stages.length}`);
if (stages.map((s) => s.id).join(',') !== STAGE_IDS.join(',')) err('home.json stages id 顺序应为六段演进顺序');
const seenBooks = new Map();
stages.forEach((st, i) => {
  for (const k of ['name', 'period', 'tagline', 'view', 'form', 'motifs']) {
    if (!String(st[k] || '').trim()) err(`stage[${i}] ${st.id || '?'} 缺少 ${k}`);
  }
  if (!Array.isArray(st.books) || !st.books.length) { err(`stage[${st.id}] 未挂典籍`); return; }
  if (st.name !== cats[i]) err(`stage[${st.id}] name「${st.name}」与 index categories[${i}]「${cats[i]}」不一致`);
  for (const entry of st.books) {
    const b = booksById.get(entry.id);
    if (!b) { err(`stage[${st.id}] 典籍 ${entry.id} 不在 index.json`); continue; }
    if (seenBooks.has(entry.id)) err(`典籍 ${entry.id} 重复出现在 ${seenBooks.get(entry.id)} 与 ${st.id}`);
    seenBooks.set(entry.id, st.id);
    if (b.category !== st.name) err(`典籍《${b.name}》category「${b.category}」与所属 stage「${st.name}」不一致`);
    if (!String(entry.note || '').trim()) err(`stage[${st.id}] 典籍 ${entry.id} 缺少 note`);
  }
});
if (seenBooks.size !== books.length) err(`文类演进覆盖 ${seenBooks.size}/${books.length} 部典籍，应为全部覆盖`);
for (const b of books) {
  if (!seenBooks.has(b.id)) err(`典籍《${b.name}》（${b.id}）未进入文类演进`);
  if (!cats.includes(b.category)) err(`典籍《${b.name}》category「${b.category}」不在六段文类中`);
}

// 文类计数与图鉴 / 探问分类
const expectedByGroup = {};
for (const b of books) expectedByGroup[b.category] = (expectedByGroup[b.category] || 0) + 1;
const byGroup = index.artifacts?.byGroup || {};
const artCounts = {};
for (const a of artifacts) {
  if (!cats.includes(a.cat)) err(`图鉴「${a.name}」cat「${a.cat}」不在六段文类中`);
  artCounts[a.cat] = (artCounts[a.cat] || 0) + 1;
}
for (const c of cats) {
  if ((byGroup[c] || 0) !== (artCounts[c] || 0)) err(`byGroup[${c}]=${byGroup[c] || 0} 与图鉴实际 ${artCounts[c] || 0} 不一致`);
  if (!expectedByGroup[c]) err(`文类「${c}」没有典籍`);
}
if (Object.keys(byGroup).length !== cats.length) err('index.artifacts.byGroup 的键应恰好是六段文类');
for (const d of discourses) {
  if (!cats.includes(d.category)) err(`探问「${d.title || d.id}」category「${d.category}」不在六段文类中`);
}

// 母题：14 个，出处与流变引用有效
const motifs = home.motifs || [];
if (motifs.length !== 14) err(`home.json motifs 应为 14 个，实为 ${motifs.length}`);
const motifIds = new Set();
for (const m of motifs) {
  if (motifIds.has(m.id)) err(`母题 id 重复：${m.id}`);
  motifIds.add(m.id);
  for (const k of ['name', 'glyph', 'oneLine', 'evolution']) {
    if (!String(m[k] || '').trim()) err(`母题 ${m.id || '?'} 缺少 ${k}`);
  }
  if (!['excerpt', 'summary'].includes(m.quoteKind)) err(`母题 ${m.id} quoteKind「${m.quoteKind}」须为 excerpt 或 summary`);
  const o = m.origin || {};
  const ob = booksById.get(o.bookId);
  if (!ob) err(`母题 ${m.id} origin.bookId「${o.bookId}」无效`);
  else if (o.book !== ob.name) err(`母题 ${m.id} origin.book「${o.book}」与典籍名「${ob.name}」不一致`);
  if (!String(o.locus || '').trim()) err(`母题 ${m.id} 缺少最早出处篇卷 locus`);
  if (!String(o.quote || '').trim()) err(`母题 ${m.id} 缺少最早出处引文 quote`);
  if (!Array.isArray(m.occurrences) || m.occurrences.length < 2) err(`母题 ${m.id} 流变典籍条目不足 2 条`);
  for (const occ of m.occurrences || []) {
    if (occ.bookId) {
      if (!booksById.has(occ.bookId)) err(`母题 ${m.id} 流变指向无效 bookId「${occ.bookId}」`);
      else if (occ.book !== booksById.get(occ.bookId).name) err(`母题 ${m.id} 流变 book「${occ.book}」与典籍名不一致`);
    } else if (!String(occ.book || '').trim()) {
      err(`母题 ${m.id} 流变条目既无 bookId 也无书名`);
    }
    if (!String(occ.note || '').trim()) err(`母题 ${m.id} 流变条目缺少 note`);
  }
}

// 重点条目：20 条，固定五层，缩略图与图鉴存在
const evolutions = home.evolutions || [];
if (evolutions.length !== 20) err(`home.json evolutions 应为 20 条，实为 ${evolutions.length}`);
const evoIds = new Set();
const artNames = new Set(artifacts.map((a) => a.name));
for (const ev of evolutions) {
  if (evoIds.has(ev.id)) err(`重点条目 id 重复：${ev.id}`);
  evoIds.add(ev.id);
  const b = booksById.get(ev.bookId);
  if (!b) err(`重点条目 ${ev.id} bookId「${ev.bookId}」无效`);
  else if (ev.book !== b.name) err(`重点条目 ${ev.id} book「${ev.book}」与典籍名「${b.name}」不一致`);
  if (ev.artifact && !artNames.has(ev.artifact)) err(`重点条目 ${ev.id} artifact「${ev.artifact}」不在图鉴 artifacts.json`);
  for (const k of ['origin', 'early', 'later', 'modern', 'note']) {
    if (!String(ev.stages?.[k] || '').trim()) err(`重点条目 ${ev.id} 缺少流变层 ${k}`);
  }
  if (!ev.image) err(`重点条目 ${ev.id} 缺少 image`);
  else {
    for (const dir of ['data/portraits/artifacts-thumb', 'data/portraits/artifacts']) {
      if (!fs.existsSync(P(dir, ev.image))) err(`重点条目 ${ev.id} 图片缺失：${dir}/${ev.image}`);
    }
  }
}

if (errors.length) {
  console.error(`神话首页一致性校验失败（${errors.length} 项）：`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log(`神话首页一致性通过：${stages.length} 段文类 / ${books.length} 部典籍 / ${artifacts.length} 条图鉴（${cats.map((c) => `${c} ${artCounts[c]}`).join(' · ')}）/ ${discourses.length} 条探问 / ${motifs.length} 个母题 / ${evolutions.length} 条重点条目`);
