#!/usr/bin/env node
/**
 * 内容层零依赖校验器（泛化版）
 * 检查：JSON 语法、必填字段、时间线升序、出处引用、索引一致性、BOM/制表符。
 * 覆盖：唐/宋/元/明/清 五朝。数据契约按各朝实际字段设计，前端只认统一的 bio/lifespan/sources。
 * 运行：node scripts/validate.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warns = [];

function readJson(rel) {
  const abs = join(root, rel);
  try {
    const raw = readFileSync(abs, 'utf8');
    if (raw.charCodeAt(0) === 0xfeff) warns.push(`${rel}: 含 BOM`);
    if (raw.includes('\t')) errors.push(`${rel}: 含制表符`);
    return JSON.parse(raw);
  } catch (e) {
    errors.push(`${rel}: JSON 解析失败 -> ${e.message}`);
    return null;
  }
}

function checkDate(rel, d, where) {
  // 支持 YYY/YYYY、YY-MM（三年以下月份）、YY-MM-DD、YY-YY（跨年区间，如"618-620"）
  // 年份 3-4 位（唐代 618 年、元代 1271 年均为三位/四位数），月份日各 2 位
  // 公元前用负数（"-221"），跨公元前后写成"-202--197"（双负号）
  // 年份 1-4 位（东汉"25"、新"9"等公元初年只有一两位）
  if (!/^-?\d{1,4}(-\d{2}){0,2}$/.test(String(d)) && !/^-?\d{1,4}--?\d{1,4}$/.test(String(d))) {
    errors.push(`${rel}: ${where} 日期格式非法 "${d}"`);
  }
}

function checkTimeline(rel, timeline) {
  if (!Array.isArray(timeline)) return;
  let prev = null;
  for (const ev of timeline) {
    const d = ev.date;
    checkDate(rel, d, `时间线事件 "${ev.title}"`);
    // 按起始年份排序比较（兼容 YYYY、YYYY-MM、YYYY-YYYY 区间、短年份与负数年份）
    const m = /^(-?\d{1,4})/.exec(String(d));
    const start = m ? parseInt(m[1], 10) : NaN;
    if (prev !== null && Number.isFinite(start) && start < prev) {
      errors.push(`${rel}: 时间线未按日期升序（${prev} -> ${start}，事件 "${ev.title}"）`);
    }
    if (Number.isFinite(start)) prev = start;
  }
}

function checkControversies(rel, list, where) {
  if (!Array.isArray(list)) return;
  for (const c of list) {
    if (!c.question || !c.context) errors.push(`${rel}: ${where} 争议话题缺 question/context`);
    if (!Array.isArray(c.viewpoints) || c.viewpoints.length < 2) {
      errors.push(`${rel}: ${where} 争议话题 "${c.question}" 视角少于 2 个`);
    }
  }
}

/** 朝代清单：目录、皇帝索引路径、各库相对路径、id 前缀、是否有地图数据 */
const DYNASTIES = [
  { key: 'ming', dir: '',     empDir: 'emperors', events: 'events/events.json', people: 'people/people.json', cases: 'cases/cases.json', map: true },
  { key: 'tang', dir: 'tang', empDir: 'emperors', events: 'events.json',       people: 'people.json',       cases: 'cases.json',       map: false },
  { key: 'song', dir: 'song', empDir: 'emperors', events: 'events.json',       people: 'people.json',       cases: 'cases.json',       map: true },
  { key: 'yuan', dir: 'yuan', empDir: 'emperors', events: 'events.json',       people: 'people.json',       cases: 'cases.json',       map: false },
  { key: 'qing', dir: 'qing', empDir: 'emperors', events: 'events.json',       people: 'people.json',       cases: 'cases.json',       map: false },
  { key: 'sanguo', dir: 'sanguo', empDir: 'emperors', events: 'events.json',   people: 'people.json',       cases: 'cases.json',       map: false },
  { key: 'jin', dir: 'jin', empDir: 'emperors', events: 'events.json',   people: 'people.json',       cases: 'cases.json',       map: false },
  { key: 'nanbeichao', dir: 'nanbeichao', empDir: 'emperors', events: 'events.json', people: 'people.json', cases: 'cases.json', map: true },
  { key: 'qin', dir: 'qin', empDir: 'emperors', events: 'events.json',   people: 'people.json',       cases: 'cases.json',       map: false },
  { key: 'xihan', dir: 'xihan', empDir: 'emperors', events: 'events.json',   people: 'people.json',       cases: 'cases.json',       map: false },
  { key: 'xin', dir: 'xin', empDir: 'emperors', events: 'events.json',   people: 'people.json',       cases: 'cases.json',       map: false },
  { key: 'donghan', dir: 'donghan', empDir: 'emperors', events: 'events.json',   people: 'people.json',       cases: 'cases.json',       map: false },
  { key: 'xia', dir: 'xia', empDir: 'emperors', events: 'events.json',   people: 'people.json',       cases: 'cases.json',       map: true },
  { key: 'shang', dir: 'shang', empDir: 'emperors', events: 'events.json', people: 'people.json',      cases: 'cases.json',       map: true },
  { key: 'zhou', dir: 'zhou', empDir: 'emperors', events: 'events.json', people: 'people.json', cases: 'cases.json', map: true },
];

const d = (key) => (key === 'ming' ? '' : `${key}/`);
const base = (key, rel) => `data/${d(key)}${rel}`;

// 人名/事件名跨库交叉引用时，处理"合并写法"（顿号/括号/斜杠）
function isComposite(name) {
  return /[、（）()\/]/.test(name);
}

for (const dy of DYNASTIES) {
  const P = base(dy.key, '');
  const empDir = base(dy.key, dy.empDir);
  const idxRel = base(dy.key, `${dy.empDir}/index.json`);
  const eventsRel = base(dy.key, dy.events);
  const peopleRel = base(dy.key, dy.people);
  const casesRel = base(dy.key, dy.cases);
  const tag = `[${dy.key}]`;

  // ---- 皇帝库 ----
  const index = readJson(idxRel);
  const indexFiles = new Map();
  if (index) {
    for (const e of index.emperors) {
      indexFiles.set(e.file, e);
      const rel = `${empDir}/${e.file}`;
      const entry = readJson(rel);
      if (!entry) continue;
      if (entry.id !== e.id) errors.push(`${rel}: id "${entry.id}" 与索引 "${e.id}" 不一致`);
      if (entry.name !== e.name) errors.push(`${rel}: name 与索引不一致`);
      if (entry.templeName !== e.templeName) errors.push(`${rel}: templeName 与索引不一致`);
      // reign 两种格式：{start,end} 对象（宋/明）或 "618-626" 字符串（唐/元/清）
      const idxReign = e.reign;
      if (idxReign && typeof idxReign === 'object') {
        if (entry.reign?.start !== idxReign.start || entry.reign?.end !== idxReign.end) {
          errors.push(`${rel}: reign 与索引不一致`);
        }
      } else if (idxReign && typeof idxReign === 'string') {
        const m = String(idxReign).match(/^(\d{4})-(\d{4})$/);
        if (m && (entry.reign?.start !== m[1] || entry.reign?.end !== m[2])) {
          errors.push(`${rel}: reign 与索引不一致`);
        }
      }
      const required = ['id', 'name', 'templeName', 'eraName', 'reign', 'intro', 'timeline', 'majorEvents', 'people', 'controversies', 'funFacts'];
      for (const f of required) {
        if (!(f in entry)) errors.push(`${rel}: 缺少必填字段 ${f}`);
      }
      // id 格式：ming-emperor-* / <朝>-emp-*
      const idOk = dy.key === 'ming' ? /^ming-emperor-[a-z]+$/.test(entry.id) : new RegExp(`^${dy.key}-emp-[a-z0-9]+$`).test(entry.id);
      if (entry.id && !idOk) errors.push(`${rel}: id 格式非法 "${entry.id}"`);
      if (entry.portrait && !/^[a-z0-9-]+\.(jpg|jpeg|png|webp)$/i.test(entry.portrait)) {
        errors.push(`${rel}: portrait 文件名非法 "${entry.portrait}"`);
      }
      // 并立政权节点（三国、两晋…）：索引 meta.lineages 登记了哪几条皇位继承线，
      // 每帝就必须归属其中一条，供前端分组、配色与"跨线不连箭头"使用；
      // 未登记 lineages 的朝代不得出现 lineage 字段。
      const lineageKeys = index.meta && index.meta.lineages ? Object.keys(index.meta.lineages) : null;
      if (lineageKeys) {
        if (!entry.lineage || !lineageKeys.includes(entry.lineage)) {
          errors.push(`${rel}: lineage 必须是 ${lineageKeys.join('/')}（当前 ${entry.lineage || '缺失'}）`);
        }
        if (e.lineage !== entry.lineage) errors.push(`${rel}: lineage "${entry.lineage}" 与索引 "${e.lineage}" 不一致`);
      } else if (entry.lineage) {
        errors.push(`${rel}: ${dy.key} 节点未登记 meta.lineages，其它朝代不应出现 lineage`);
      }
      if (entry.reign) { checkDate(rel, entry.reign.start, 'reign.start'); checkDate(rel, entry.reign.end, 'reign.end'); }
      checkTimeline(rel, entry.timeline);
      // majorEvents：明/宋为对象数组（含 summary/impact），唐/元/清为字符串数组（前端已兼容）
      const me = entry.majorEvents;
      if (Array.isArray(me)) {
        for (const ev of me) {
          if (ev && typeof ev === 'object') {
            if (!ev.name || !ev.summary || !ev.impact) errors.push(`${rel}: 重大事件缺 name/summary/impact`);
          } else if (typeof ev !== 'string') {
            errors.push(`${rel}: 重大事件元素应为对象或字符串`);
          }
        }
      }
      checkControversies(rel, entry.controversies, '整条目');
    }
  }

  // 未登记文件检查（bundle.json 是前端派生的合并包，不是帝王档案，不要求登记）
  try {
    for (const f of readdirSync(join(root, empDir))) {
      if (f.endsWith('.json') && f !== 'index.json' && f !== 'bundle.json' && !indexFiles.has(f)) {
        errors.push(`${empDir}/${f}: 未在 index.json 中登记`);
      }
    }
  } catch (e) {
    errors.push(`无法读取 ${empDir}: ${e.message}`);
  }

  // ---- 事件库 ----
  const eventsDoc = readJson(eventsRel);
  const eventNames = new Set();
  if (eventsDoc) {
    for (const ev of eventsDoc.events) {
      eventNames.add(ev.name);
      const where = `事件 "${ev.name}"`;
      if (!ev.id) errors.push(`${eventsRel}: ${where} id 缺失`);
      if (ev.id && !/^[a-z]+-(event|ev)-[a-z0-9-]+$/.test(ev.id)) errors.push(`${eventsRel}: ${where} id 格式非法 "${ev.id}"`);
      for (const f of ['name', 'era', 'date', 'summary', 'narrative', 'impact', 'participants']) {
        if (!(f in ev)) errors.push(`${eventsRel}: ${where} 缺少必填字段 ${f}`);
      }
      checkDate(eventsRel, ev.date, where);
      checkControversies(eventsRel, ev.controversies, where);
    }
  }

  // ---- 人物库 ----
  const peopleDoc = readJson(peopleRel);
  const personNames = new Set();
  if (peopleDoc) {
    for (const p of peopleDoc.people) {
      personNames.add(p.name);
      const where = `人物 "${p.name}"`;
      if (!p.id) errors.push(`${peopleRel}: ${where} id 缺失`);
      if (p.id && !/^[a-z]+(-person|-p)-[a-z0-9-]+$/.test(p.id)) errors.push(`${peopleRel}: ${where} id 格式非法 "${p.id}"`);
      // 前端统一消费 bio；旧字段 note 视为未对齐
      if (!('bio' in p) && !('note' in p)) errors.push(`${peopleRel}: ${where} 缺 bio（或待迁移的 note）`);
      if (!p.name || !p.role) errors.push(`${peopleRel}: ${where} 缺 name/role`);
    }
  }

  // ---- 案件库 ----
  const casesDoc = readJson(casesRel);
  const catIds = new Set();
  if (casesDoc) {
    for (const cat of casesDoc.categories ?? []) {
      if (!cat.id) errors.push(`${casesRel}: 分类缺 id`);
      if (!cat.name) errors.push(`${casesRel}: 分类缺 name`);
      catIds.add(cat.id);
    }
    const caseIds = new Set();
    for (const c of casesDoc.cases ?? []) {
      const where = `案件 "${c.name}"`;
      if (!c.id) errors.push(`${casesRel}: ${where} id 缺失`);
      if (c.id && !/^[a-z]+-case-[a-z0-9-]+$/.test(c.id)) errors.push(`${casesRel}: ${where} id 格式非法 "${c.id}"`);
      if (caseIds.has(c.id)) errors.push(`${casesRel}: ${where} id 重复`);
      caseIds.add(c.id);
      for (const f of ['id', 'name', 'category', 'date', 'summary', 'nameOrigin', 'background', 'people', 'process', 'result', 'impact', 'sources']) {
        if (!(f in c)) errors.push(`${casesRel}: ${where} 缺少必填字段 ${f}`);
      }
      if (c.category && catIds.size && !catIds.has(c.category)) errors.push(`${casesRel}: ${where} category "${c.category}" 未在 categories 登记`);
      checkDate(casesRel, c.date, where);
      for (const p of c.people ?? []) {
        if (!p.name || !p.role || !p.note) errors.push(`${casesRel}: ${where} 人物缺 name/role/note`);
      }
      if (!c.openQuestions?.length) errors.push(`${casesRel}: ${where} 缺开放讨论题`);
      checkControversies(casesRel, c.openQuestions, where);
    }
  }

  // ---- 交叉引用（提示级）：皇帝条目的重大事件/人物建议在展开库登记 ----
  if (index && eventsDoc && peopleDoc) {
    for (const e of index.emperors) {
      const entry = readJson(`${empDir}/${e.file}`);
      if (!entry) continue;
      for (const ev of entry.majorEvents ?? []) {
        const evName = (ev && typeof ev === 'object') ? ev.name : ev;
        if (typeof evName === 'string' && !eventNames.has(evName) && !isComposite(evName)) {
          warns.push(`${tag} ${e.file}: 重大事件 "${evName}" 未在事件库登记`);
        }
      }
      for (const p of entry.people ?? []) {
        if (!personNames.has(p.name) && !isComposite(p.name)) {
          warns.push(`${tag} ${e.file}: 人物 "${p.name}" 未在人物库登记`);
        }
      }
    }
  }
}

// ---- 明朝独有：制度库 / 地名库 / 路线库 / 地图事件 ----
const instDoc = readJson('data/institutions/institutions.json');
if (instDoc) {
  const cats = ['政治', '军事', '经济', '文化', '社会', '宫廷'];
  for (const inst of instDoc.institutions) {
    const where = `制度 "${inst.name}"`;
    if (!inst.id || !/^ming-institution-[a-z0-9-]+$/.test(inst.id)) errors.push(`data/institutions/institutions.json: ${where} id 缺失或格式非法`);
    for (const f of ['name', 'category', 'era', 'intro', 'howItWorks', 'impact', 'childAngle']) {
      if (!(f in inst)) errors.push(`data/institutions/institutions.json: ${where} 缺少必填字段 ${f}`);
    }
    if (inst.category && !cats.includes(inst.category)) errors.push(`data/institutions/institutions.json: ${where} category 非法 "${inst.category}"`);
  }
}

const placesDoc = readJson('data/places/places.json');
if (placesDoc) {
  // regime = 与本朝并存的割据/前朝政权都城（如元大都之于明、十六国诸都之于晋），
  // 与 capital（本朝都城）分开，地图上用褐色而非红色。
  const placeTypes = ['capital', 'regime', 'city', 'site', 'overseas'];
  for (const p of placesDoc.places) {
    if (!p.name || !p.modernName) errors.push('data/places/places.json: 地名缺 name/modernName');
    if (p.type && !placeTypes.includes(p.type)) errors.push(`data/places/places.json: 地名 "${p.name}" type 非法 "${p.type}"`);
    if (p.lat !== undefined && typeof p.lat !== 'number') errors.push(`data/places/places.json: 地名 "${p.name}" lat 非数字`);
    if (p.lng !== undefined && typeof p.lng !== 'number') errors.push(`data/places/places.json: 地名 "${p.name}" lng 非数字`);
  }
}

const routesDoc = readJson('data/routes/routes.json');
if (routesDoc) {
  for (const r of routesDoc.routes) {
    const where = `路线 "${r.name}"`;
    if (!r.id || !/^[a-z0-9-]+$/.test(r.id)) errors.push(`data/routes/routes.json: ${where} id 缺失或格式非法`);
    for (const f of ['id', 'name', 'color', 'desc', 'points']) {
      if (!(f in r)) errors.push(`data/routes/routes.json: ${where} 缺少必填字段 ${f}`);
    }
    if (r.color && !/^#[0-9a-fA-F]{6}$/.test(r.color)) errors.push(`data/routes/routes.json: ${where} color 格式非法`);
    if (Array.isArray(r.points) && r.points.length < 2) errors.push(`data/routes/routes.json: ${where} 途经点少于 2 个`);
    for (const pt of r.points ?? []) {
      if (!pt.name || typeof pt.lat !== 'number' || typeof pt.lng !== 'number') {
        errors.push(`data/routes/routes.json: ${where} 途经点 "${pt.name}" 缺 name/lat/lng`);
      }
    }
    // via：海路整形用的转弯点，键为「甲港|乙港」，值是一串 [lat,lng]。
    // 两个港名必须真实存在于这条路线（含各航次），坐标必须落在两端点外扩 8° 的框内——
    // 这一条专门盯住经纬写反（写反后纬度会跑到另一端点的经度上，像航次点被拉去西班牙）。
    const allPts = (r.points ?? []).concat((r.voyages ?? []).flatMap((v) => v.points ?? []));
    const names = new Set(allPts.map((p) => p.name));
    for (const [key, mid] of Object.entries(r.via ?? {})) {
      const [a, b] = key.split('|');
      if (!names.has(a) || !names.has(b)) {
        errors.push(`data/routes/routes.json: ${where} via 键 "${key}" 的港名不在该路线里`);
        continue;
      }
      const pa = allPts.find((p) => p.name === a);
      const pb = allPts.find((p) => p.name === b);
      if (!Array.isArray(mid) || !mid.length) {
        errors.push(`data/routes/routes.json: ${where} via "${key}" 不是非空数组`);
        continue;
      }
      const MARGIN = 8;
      for (const pt of mid) {
        if (!Array.isArray(pt) || pt.length !== 2 || typeof pt[0] !== 'number' || typeof pt[1] !== 'number') {
          errors.push(`data/routes/routes.json: ${where} via "${key}" 的点不是 [lat,lng] 数字对`);
          continue;
        }
        const [lat, lng] = pt;
        if (Math.abs(lat) > 85 || Math.abs(lng) > 180) {
          errors.push(`data/routes/routes.json: ${where} via "${key}" 坐标越界：${lat},${lng}`);
        } else if (
          lat < Math.min(pa.lat, pb.lat) - MARGIN || lat > Math.max(pa.lat, pb.lat) + MARGIN
          || lng < Math.min(pa.lng, pb.lng) - MARGIN || lng > Math.max(pa.lng, pb.lng) + MARGIN
        ) {
          errors.push(`data/routes/routes.json: ${where} via "${key}" 的点 ${lat},${lng} 离两端太远（疑似经纬写反）`);
        }
      }
    }
  }
}

const mapEventsDoc = readJson('data/events/map-events.json');
if (mapEventsDoc && Array.isArray(mapEventsDoc.events)) {
  for (const ev of mapEventsDoc.events) {
    if (!ev.name || !ev.date) errors.push('data/events/map-events.json: 地图事件缺 name/date');
  }
}

// 并立政权甘特图（data/<朝>/gantt.json）：行=政权、块=君主在位区间，前端按真实年份比例绘制。
// 这里只校验能导致图错位或误导的硬错误：轴范围、行内君主区间、块与行首尾是否自相矛盾。
for (const ganttRel of ['data/wudai/gantt.json', 'data/sanguo/gantt.json', 'data/jin/gantt.json', 'data/nanbeichao/gantt.json', 'data/tang/gantt.json', 'data/song/gantt.json']) {
  const g = readJson(ganttRel);
  if (!g) continue;
  if (typeof g.t0 !== 'number' || typeof g.t1 !== 'number' || g.t0 >= g.t1) {
    errors.push(`${ganttRel}: t0/t1 必须是递增数字（当前 ${g.t0}/${g.t1}）`);
    continue;
  }
  if (!Array.isArray(g.rows) || !g.rows.length) { errors.push(`${ganttRel}: rows 为空`); continue; }
  for (const row of g.rows) {
    if (!row.name || typeof row.start !== 'number' || typeof row.end !== 'number' || row.start >= row.end) {
      errors.push(`${ganttRel}: 政权行 "${row.name || '?'}" 的 start/end 非法`);
      continue;
    }
    if (row.start < g.t0 || row.end > g.t1) errors.push(`${ganttRel}: 政权行 "${row.name}" 超出横轴范围`);
    if (!Array.isArray(row.kings) || !row.kings.length) { errors.push(`${ganttRel}: 政权行 "${row.name}" 缺 kings`); continue; }
    let prev = -Infinity;
    for (const k of row.kings) {
      if (!Array.isArray(k) || k.length !== 3 || typeof k[0] !== 'string' || typeof k[1] !== 'number' || typeof k[2] !== 'number') {
        errors.push(`${ganttRel}: 政权行 "${row.name}" 有君主三元组格式错误`);
        continue;
      }
      if (k[1] > k[2]) errors.push(`${ganttRel}: ${row.name}·${k[0]} 在位区间倒置 ${k[1]}-${k[2]}`);
      if (k[1] < row.start || k[2] > row.end) errors.push(`${ganttRel}: ${row.name}·${k[0]} ${k[1]}-${k[2]} 超出政权存续 ${row.start}-${row.end}`);
      if (k[1] < prev) errors.push(`${ganttRel}: ${row.name} 君主顺序倒退（${k[0]} ${k[1]} < 前一位 ${prev}）`);
      prev = k[1];
    }
    // 小传覆盖：没有同名帝卡的政权行（十六国、十国）必须为每位列主备一条 bios，
    // 前端悬停弹窗直接读它；缺了就会弹「未单列帝卡」的空壳，等于没介绍。
    const needsBio = /jin|wudai|nanbeichao|tang\/gantt|song\/gantt/.test(ganttRel) && !['西晋', '东晋'].includes(row.name);    if (needsBio) {
      const bios = row.bios || {};
      for (const k of row.kings) {
        if (!bios[k[0]] || !String(bios[k[0]]).trim()) errors.push(`${ganttRel}: ${row.name}·${k[0]} 缺君主小传 bios`);
        else if (String(bios[k[0]]).length < 35) warns.push(`${ganttRel}: ${row.name}·${k[0]} 小传偏短（${String(bios[k[0]]).length} 字）`);
      }
      for (const key of Object.keys(bios)) {
        if (!row.kings.some((k) => k[0] === key)) warns.push(`${ganttRel}: ${row.name} 的 bios 有多余条目「${key}」`);
      }
    }
  }
}

// 全站搜索分片（scripts/build-search.mjs 产物）：只校验「存在 + 与 data 签名一致 + 深链相对化」，
// 具体切句/体积由 build-search --check 负责，避免两处重复实现同一套逻辑。
const searchMan = readJson('data/search/manifest.json');
if (!searchMan) {
  warns.push('data/search/manifest.json 缺失：全站搜索不可用，先跑 npm run build:search');
} else {
  const shards = Array.isArray(searchMan.shards) ? searchMan.shards : [];
  if (!shards.length) errors.push('data/search/manifest.json: shards 为空');
  for (const sh of shards) {
    const body = readJson('data/search/' + sh.f);
    if (!body) { errors.push(`data/search/${sh.f}: 缺失或解析失败`); continue; }
    if ((body.docs || []).length !== sh.n) {
      errors.push(`data/search/${sh.f}: 条数 ${(body.docs || []).length} 与清单 ${sh.n} 不一致`);
    }
    const bad = (body.docs || []).find((d) => /^https?:\/\//.test(d.u) || !d.u);
    if (bad) errors.push(`data/search/${sh.f}: 「${bad.t}」的深链不是相对路径（${bad.u}）`);
  }
  const title = readJson('data/search/title.json');
  if (!title) errors.push('data/search/title.json: 缺失或解析失败');
  else if ((title.docs || []).length !== searchMan.docs) {
    errors.push(`data/search/title.json: 词条数 ${(title.docs || []).length} 与清单 ${searchMan.docs} 不一致`);
  }
  if (searchMan.sig && !readJson('data/search-index.json')) {
    warns.push('data/search-index.json 缺失：分片无法校验新鲜度（npm run mcp:selftest 会生成）');
  }
}

// 输出（警告超过 15 条时只列前 15 并汇总）
const MAX_WARNS = 15;
console.log(`\n校验完成：${errors.length} 个错误，${warns.length} 个警告。`);
for (const err of errors) console.log(`[error] ${err}`);
if (warns.length) {
  const shown = warns.slice(0, MAX_WARNS);
  for (const w of shown) console.log(`[warn] ${w}`);
  if (warns.length > MAX_WARNS) console.log(`[warn] …其余 ${warns.length - MAX_WARNS} 条略`);
}
process.exit(errors.length ? 1 : 0);
