#!/usr/bin/env node
/**
 * 跨板块「延伸阅读」数据自检（二版 4.2）
 * 运行：node scripts/verify-related-reading.mjs
 *
 * 覆盖：条目键存在、每条 2–4 张卡、深链参数落到真实条目（无死链）、
 * 不指向当前页自身、无重复链接、文档举的三个示例齐全。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

let errors = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) { errors++; console.error('  ✗ ' + msg); }
};

const data = read('data/index/related-reading.json');
const entries = data.entries || {};
ok(data.version === '1.0', '版本号为 1.0');
ok(Object.keys(entries).length >= 25, `人工校对条目数不少于 25（当前 ${Object.keys(entries).length}）`);

// ---------- 现有条目与深链目标 ----------
const dynastyHomes = read('data/index/dynasty-homes.json');
const dynastyOrder = new Set((dynastyHomes.dynastyOrder || []).map((x) => (typeof x === 'string' ? x : x.id)));

const emperorIds = new Set();
const emperorDynasty = new Map();
const eventIdsByDynasty = new Map();
const addEvent = (dyn, id) => {
  if (!eventIdsByDynasty.has(dyn)) eventIdsByDynasty.set(dyn, new Set());
  if (id) eventIdsByDynasty.get(dyn).add(id);
};
const listDirs = (p) => fs.readdirSync(path.join(ROOT, p), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
for (const dyn of listDirs('data')) {
  const empIdx = `data/${dyn}/emperors/index.json`;
  if (exists(empIdx)) {
    for (const e of read(empIdx).emperors || []) {
      emperorIds.add(e.id);
      emperorDynasty.set(e.id, dyn);
    }
  }
  const me = `data/${dyn}/map-events.json`;
  if (exists(me)) {
    const j = read(me);
    const arr = Array.isArray(j) ? j : (j.events || []);
    for (const ev of arr) addEvent(dyn, ev.eventId || ev.id);
  }
}
// 明朝及部分通史事件合在 data/events/map-events.json，事件 id 以朝代前缀区分。
const commonEvents = read('data/events/map-events.json');
for (const ev of Array.isArray(commonEvents) ? commonEvents : (commonEvents.events || [])) {
  const id = ev.eventId || ev.id || '';
  const dyn = id.split('-event-')[0];
  if (dyn) addEvent(dyn, id);
}
// 明朝皇帝索引在 data/emperors/index.json，归入 ming。
for (const e of read('data/emperors/index.json').emperors || []) {
  emperorIds.add(e.id);
  emperorDynasty.set(e.id, 'ming');
}

const shiwen = read('data/shiwen/index.json');
const shiwenBooks = new Set((shiwen.books || []).map((b) => b.id));
const shiwenCases = new Set((shiwen.cases || []).map((c) => c.id));
const shiwenRoutes = (shiwen.routes || []).length;

const thoughtSects = ['rujia', 'daojia', 'foxue', 'zhuzi', 'lixue', 'thread'];
const thoughtBySect = new Map();
const thoughtBooks = new Set();
for (const s of thoughtSects) {
  const ids = new Set((read(`data/${s}/index.json`).books || []).map((b) => b.id));
  thoughtBySect.set(s, ids);
  for (const id of ids) thoughtBooks.add(id);
}
const conceptIds = new Set((read('data/index/thought-concepts.json').concepts || []).map((c) => c.id));
const threadIds = new Set((read('data/index/thought-threads.json').threads || []).map((t) => t.id));

const gewu = read('data/gewu/index.json');
const gewuBooks = new Set((gewu.books || []).map((b) => b.id));
const gewuArtifacts = new Set((read('data/gewu/artifacts.json') || []).map((a) => a.name));
const gewuCases = new Map((read('data/gewu/cases.json') || []).map((c) => [c.id, c]));

const myth = read('data/myth/index.json');
const mythBooks = new Set((myth.books || []).map((b) => b.id));
const mythRoutes = (myth.routes || []).length;

const VALID_MODS = new Set(['history', 'thought', 'shiwen', 'gewu', 'myth']);
const MOD_LABEL = { history: '帝王谱系', thought: '思想源流', shiwen: '诗文鉴赏', gewu: '格物致知', myth: '神话异志' };

const entryExists = (key) => {
  const i = key.indexOf(':');
  if (i <= 0) return false;
  const sect = key.slice(0, i);
  const id = key.slice(i + 1);
  if (sect === 'history') return emperorIds.has(id);
  if (sect === 'shiwen') return shiwenBooks.has(id);
  if (sect === 'gewu') return gewuBooks.has(id);
  if (sect === 'myth') return mythBooks.has(id);
  return thoughtBySect.has(sect) && thoughtBySect.get(sect).has(id);
};

const targetKeyFor = (href, p) => {
  if (!p.get('module')) return p.get('emperor') ? `history:${p.get('emperor')}` : '';
  const mod = p.get('module');
  if (mod === 'shici' && p.get('tab') === 'books') return `shiwen:${p.get('book')}`;
  if (mod === 'gewu' && p.get('tab') === 'books') return `gewu:${p.get('book')}`;
  if (mod === 'myth' && p.get('tab') === 'books') return `myth:${p.get('book')}`;
  if (mod === 'guoxue' && p.get('tab') === 'books' && !p.get('view') && p.get('book')) {
    for (const [sect, ids] of thoughtBySect) if (ids.has(p.get('book'))) return `${sect}:${p.get('book')}`;
  }
  return '';
};

const checkHref = (href, key, idx) => {
  const tag = `${key}[${idx}]`;
  ok(typeof href === 'string' && href.startsWith('?'), `${tag}: href 为以 ? 开头的查询串`);
  if (typeof href !== 'string' || !href.startsWith('?')) return;
  ok(!/\s/.test(href), `${tag}: href 不含空白`);
  const p = new URLSearchParams(href.slice(1));
  const mod = p.get('module');
  const target = targetKeyFor(href, p);
  if (target) ok(target !== key, `${tag}: 不指向当前条目自身（${target}）`);

  if (!mod || mod === 'history') {
    const dyn = p.get('dynasty');
    ok(!!dyn && dynastyOrder.has(dyn), `${tag}: dynasty=${dyn} 存在`);
    const emp = p.get('emperor');
    if (emp) {
      ok(emperorIds.has(emp), `${tag}: emperor=${emp} 存在`);
      ok(emperorDynasty.get(emp) === dyn, `${tag}: ${emp} 属于 ${dyn}`);
    }
    const pg = p.get('page');
    if (pg) {
      ok(['timeline', 'cases', 'map', 'detective'].includes(pg), `${tag}: page=${pg} 合法`);
      const evt = p.get('event');
      if (evt) {
        ok(pg === 'map', `${tag}: event 只配 page=map`);
        ok((eventIdsByDynasty.get(dyn) || new Set()).has(evt), `${tag}: 事件 ${evt} 存在于 ${dyn} 舆图`);
      }
    } else {
      ok(!p.get('event'), `${tag}: 没有 page=map 时不应带 event`);
    }
    ok(!p.get('tab') || pg, `${tag}: 帝王链接参数不混用`);
    return;
  }

  if (mod === 'shici') {
    const tab = p.get('tab');
    ok(['books', 'cases', 'map', 'quiz'].includes(tab), `${tag}: shici tab=${tab} 合法`);
    if (tab === 'books') ok(shiwenBooks.has(p.get('book')), `${tag}: 诗文条目 ${p.get('book')} 存在`);
    else if (tab === 'cases') ok(shiwenCases.has(p.get('case')), `${tag}: 诗坛公案 ${p.get('case')} 存在`);
    else if (tab === 'map') {
      const r = Number(p.get('route'));
      ok(Number.isInteger(r) && r >= 0 && r < shiwenRoutes, `${tag}: 诗路 route=${p.get('route')} 在 0–${shiwenRoutes - 1}`);
    } else ok(false, `${tag}: 未使用的 shici tab=${tab}`);
    return;
  }

  if (mod === 'guoxue') {
    const tab = p.get('tab');
    ok(tab === 'books', `${tag}: guoxue tab=books`);
    const view = p.get('view');
    if (view === 'concept') {
      ok(conceptIds.has(p.get('concept')), `${tag}: 概念 ${p.get('concept')} 存在`);
      ok(!p.get('book') && !p.get('thread'), `${tag}: 概念链接不混 book/thread`);
    } else if (view === 'thread') {
      ok(threadIds.has(p.get('thread')), `${tag}: 问题线 ${p.get('thread')} 存在`);
      ok(!p.get('book') && !p.get('concept'), `${tag}: 问题线链接不混 book/concept`);
    } else {
      ok(!view, `${tag}: 未使用的 guoxue view=${view}`);
      ok(thoughtBooks.has(p.get('book')), `${tag}: 思想典籍 ${p.get('book')} 存在`);
    }
    return;
  }

  if (mod === 'gewu') {
    const tab = p.get('tab');
    ok(['books', 'artifacts', 'cases'].includes(tab), `${tag}: gewu tab=${tab} 合法`);
    if (tab === 'books') ok(gewuBooks.has(p.get('book')), `${tag}: 格物典籍 ${p.get('book')} 存在`);
    else if (tab === 'artifacts') ok(gewuArtifacts.has(p.get('name')), `${tag}: 格物图鉴「${p.get('name')}」存在`);
    else if (tab === 'cases') {
      const c = gewuCases.get(p.get('case'));
      ok(!!c, `${tag}: 工艺公案 ${p.get('case')} 存在`);
      ok(!!c && c.sect === 'gewu', `${tag}: 工艺公案 ${p.get('case')} 属于格物`);
    }
    return;
  }

  if (mod === 'myth') {
    const tab = p.get('tab');
    ok(['books', 'map', 'artifacts'].includes(tab), `${tag}: myth tab=${tab} 合法`);
    if (tab === 'books') {
      // 不带 book 即落到神话异志首页（六段文类与纵向流变）；带 book 则校验典籍存在。
      if (p.get('book')) ok(mythBooks.has(p.get('book')), `${tag}: 神话典籍 ${p.get('book')} 存在`);
    } else if (tab === 'map') {
      const r = Number(p.get('route'));
      ok(Number.isInteger(r) && r >= 0 && r < mythRoutes, `${tag}: 神话舆图 route=${p.get('route')} 在 0–${mythRoutes - 1}`);
    } else if (tab === 'artifacts') {
      const mythArtifacts = new Set((read('data/myth/artifacts.json') || []).map((a) => a.name));
      ok(mythArtifacts.has(p.get('name')), `${tag}: 神话图鉴「${p.get('name')}」存在`);
    }
    return;
  }

  ok(false, `${tag}: 未知 module=${mod}`);
};

const modCounts = {};
let linkCount = 0;
for (const [key, items] of Object.entries(entries)) {
  ok(entryExists(key), `${key}: 条目存在于现有数据`);
  ok(Array.isArray(items) && items.length >= 2 && items.length <= 4, `${key}: 延伸阅读 2–4 张卡（当前 ${Array.isArray(items) ? items.length : 0}）`);
  if (!Array.isArray(items)) continue;
  const seen = new Set();
  items.forEach((it, idx) => {
    const tag = `${key}[${idx}]`;
    ok(!!it && VALID_MODS.has(it.mod), `${tag}: mod 合法`);
    ok(typeof it.title === 'string' && it.title.trim().length > 0 && it.title.length <= 24, `${tag}: title 非空且不超过 24 字`);
    ok(typeof it.note === 'string' && it.note.trim().length >= 8 && it.note.length <= 80, `${tag}: note 为 8–80 字说明`);
    ok(typeof it.href === 'string', `${tag}: href 存在`);
    if (seen.has(it.href)) ok(false, `${tag}: 同一组内链接不重复`);
    seen.add(it.href);
    checkHref(it.href, key, idx);
    if (VALID_MODS.has(it.mod)) modCounts[it.mod] = (modCounts[it.mod] || 0) + 1;
    linkCount++;
  });
}

// 文档 4.2 明确举的三个示例必须可走通。
const hasHref = (key, needle) => (entries[key] || []).some((it) => it.href.includes(needle));
ok(hasHref('shiwen:dufu', 'tang-event-anshi-baofa'), '示例：杜甫 → 安史之乱舆图');
ok(hasHref('shiwen:dufu', 'tab=map&route=2'), '示例：杜甫 → 诗路舆图');
ok(hasHref('gewu:tiangongkaiwu', 'dynasty=ming'), '示例：《天工开物》 → 明代背景');
ok(hasHref('gewu:tiangongkaiwu', 'tab=artifacts&name='), '示例：《天工开物》 → 相关器物');
ok(hasHref('gewu:tiangongkaiwu', 'tab=cases&case='), '示例：《天工开物》 → 工艺公案');
ok(hasHref('myth:xiyouji', 'emperor=tang-emp-taizong'), '示例：《西游记》 → 唐代背景');
ok(hasHref('myth:xiyouji', 'tab=books') && hasHref('myth:xiyouji', 'tab=books'), '示例：《西游记》 → 神魔小说流变');
ok(hasHref('myth:xiyouji', 'tab=map&route=1'), '示例：《西游记》 → 古舆图');
// 三组互为镜像的跨板块链接（同一人物/同一部书在不同板块同时出现）。
ok(hasHref('shiwen:wangwei', 'book=weimojie') && hasHref('foxue:weimojie', 'book=wangwei'), '互链：王维 ↔ 《维摩诘经》');
ok(hasHref('daojia:huainanzi', 'module=myth&tab=books&book=huainanzi') && hasHref('myth:huainanzi', 'module=guoxue&tab=books&book=huainanzi'), '互链：思想《淮南子》 ↔ 神话《淮南子》');
ok(hasHref('gewu:nongzheng', 'book=xixue-dongjian') && hasHref('thread:xixue-dongjian', 'book=nongzheng'), '互链：徐光启《农政全书》 ↔ 西学东渐');

console.log(`延伸阅读：${Object.keys(entries).length} 个内容页 / ${linkCount} 条链接`);
console.log('按板块：' + Object.entries(modCounts).map(([k, n]) => `${MOD_LABEL[k]} ${n}`).join(' · '));
if (errors) {
  console.error(`\n失败：${errors} 项未通过（共 ${checks} 项检查）`);
  process.exit(1);
}
console.log(`\n通过：${checks} 项检查全部通过（延伸阅读深链全部落到真实条目，无自链、无死链）。`);
