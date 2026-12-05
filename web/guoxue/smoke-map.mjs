#!/usr/bin/env node
/* 智慧舆图冒烟测试（对齐 web/smoke-geo.mjs 的做法）
 * 真实浏览器 + CDP：逐个流派切到「智慧舆图」页，校验
 *   1) 地名图层数量 = 数据里的 places 数
 *   2) 路线图层与起终点标记数量正确
 *   3) 路线按钮文案含站数，点击后详情列出全部途经点，再点收起
 *   4) 切换流派后旧图层被清干净，不叠加
 * 用法：node web/guoxue/smoke-map.mjs [port]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const PORT = Number(process.argv[2] || 5199);
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SECTS = ['rujia', 'daojia', 'foxue', 'zhuzi', 'lixue', 'shiwen'];

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('✅ ' + msg); } else { fail++; console.log('❌ ' + msg); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 起一个只服务 data/ 的静态服务器（复用主 serve.mjs 的 API 面最小集）
const server = spawn(process.execPath, [join(ROOT, 'web', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
process.on('exit', () => server.kill());

// 等服务器就绪
for (let i = 0; i < 40; i++) {
  try { await fetch(`http://127.0.0.1:${PORT}/web/guoxue/index.html`); break; } catch { await sleep(150); }
}
await sleep(300);

const profile = mkdtempSync(join(tmpdir(), 'cdp-map-'));
const cport = 9600 + Math.floor(Math.random() * 200);
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${cport}`, `--user-data-dir=${profile}`,
  '--window-size=1400,900', '--hide-scrollbars', '--no-first-run', '--disable-gpu',
  '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });

let page;
for (let i = 0; i < 60 && !page; i++) {
  try { page = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find((t) => t.type === 'page' && t.webSocketDebuggerUrl); } catch {}
  if (!page) await sleep(250);
}
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const x = JSON.parse(m.data); if (x.id && pending.has(x.id)) { pending.get(x.id)(x); pending.delete(x.id); } };
const send = (method, params = {}) => new Promise((res) => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const evalJs = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + (r.result.exceptionDetails.exception?.description || ''));
  const v = r.result?.result?.value;
  // 页面里返回的是 JSON 字符串，这里解析成对象；非 JSON 则原样返回
  if (typeof v === 'string') {
    try { return JSON.parse(v); } catch { return v; }
  }
  return v;
};

await send('Page.enable');
await send('Runtime.enable');
// 捕获一切未处理异常与 console.error：地图空白这类问题必须由测试自己发现。
// 必须在导航前注册（addScriptToEvaluateOnNewDocument），否则页面加载会清掉钩子。
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__mapErrors = [];
    window.addEventListener('error', (e) => window.__mapErrors.push(String(e.message)));
    window.addEventListener('unhandledrejection', (e) => window.__mapErrors.push('rejection: ' + String(e.reason)));
    const _ce = console.error; console.error = (...a) => { window.__mapErrors.push(a.map(String).join(' ')); _ce.apply(console, a); };`,
});
await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/web/guoxue/index.html` });
await sleep(2600);

// 进入地图页
await evalJs(`document.querySelector('[data-page=map]').click()`);
await sleep(900);

console.log('=== 智慧舆图 · 各流派图层 ===');
const expected = {};
for (const s of SECTS) {
  const j = JSON.parse(readFileSync(join(ROOT, 'data', s, 'index.json'), 'utf8'));
  expected[s] = { places: (j.places || []).length, routes: (j.routes || []).length };
}

const perSect = {};
for (const s of SECTS) {
  const r = await evalJs(`(async () => {
    const btn = document.querySelector('.sect-btn[data-s=${s}]');
    // 诗文已独立成「诗词鉴赏」板块，故本页流派条里可能没有该按钮——
    // 此时该流派的地图不在本模块的验证范围内，跳过而不是让测试崩掉。
    if (!btn) return JSON.stringify({ skipped: true });
    btn.click();
    await new Promise(r => setTimeout(r, 700));
    const T = window.__guoxueMapTest;
    const map = T.map;
    let places = 0, routes = 0, startEnd = 0;
    T.mapLayers.places.forEach(l => { if (l instanceof L.CircleMarker) places++; });
    T.mapLayers.routes.forEach(l => {
      if (l instanceof L.Polyline) routes++;
      else if (l instanceof L.CircleMarker) startEnd++;
    });
    return {
      placeLayers: T.mapLayers.places.length,
      // 同城/同山胜迹已按 0.12° 合并，点位会少于原始条数；组内条数之和应仍等于原始条数
      groupTotal: T.mapLayers.places.reduce((n, m) => n + (m._groupSize || 1), 0),
      routePolylines: routes,
      routeEndMarkers: startEnd,
      // 只统计真正的路线胶囊：「百家纪事」开关与「展示更多」不是路线
      btnTexts: [...document.querySelectorAll('#map-route-dir .route-btn')]
        .filter(b => !b.classList.contains('evt-toggle-btn') && !b.classList.contains('route-mode-btn') && !b.classList.contains('route-more-btn'))
        .map(b => b.textContent),
      routePanelHidden: document.getElementById('map-route-dir').classList.contains('hidden'),
      detailHidden: document.getElementById('route-detail').classList.contains('hidden'),
      // 图层是否真在图上（total 覆盖面积大于 0 说明已渲染）
      svgPresent: !!document.querySelector('.leaflet-overlay-pane svg, .leaflet-overlay-pane canvas'),
      dataPlaces: (T.bookData.places||[]).length,
      dataRoutes: (T.bookData.routes||[]).length,
      dataPoints: (T.bookData.routes||[]).reduce((n,x)=>n+(x.points||[]).length,0),
    };
  })()`);
  perSect[s] = r;
  const exp = expected[s];
  // 该流派已不在本页（诗文独立成板块）→ 跳过断言，并记录，供后面的用例挑选
  if (r.skipped) {
    console.log(`— ${s}: 本页无此流派（已独立成其他板块），跳过`);
    continue;
  }
  ok(r.placeLayers <= exp.places && r.groupTotal === exp.places,
    `${s}: 地名点位 ${r.placeLayers}（原始 ${exp.places} 条同城已并，组内合计 ${r.groupTotal}）`);
  ok(r.routePolylines === exp.routes, `${s}: 路线折线 ${r.routePolylines} = routes ${exp.routes}`);
  ok(r.routeEndMarkers === exp.routes * 2, `${s}: 起终点标记 ${r.routeEndMarkers} = ${exp.routes}×2`);
  ok(r.routePanelHidden === true, `${s}: 路线清单默认收起（routes=${exp.routes}）`);
  ok(r.btnTexts.length === exp.routes, `${s}: 路线按钮 ${r.btnTexts.length} 个`);
  if (exp.routes) ok(r.btnTexts[0].includes('站'), `${s}: 路线按钮含站数「${r.btnTexts[0]}」`);
}

console.log('\n=== 路线展开/收起 ===');
// 挑一个「本页存在且有路线」的流派验证交互
const testedSects = SECTS.filter((s) => !perSect[s].skipped);
const withRoute = testedSects.find((s) => expected[s].routes > 0);
const routeInfo = await evalJs(`(async () => {
  document.querySelector('.sect-btn[data-s=${withRoute}]').click();
  await new Promise(r => setTimeout(r, 700));
  const T = window.__guoxueMapTest;
  const r0 = T.bookData.routes[0];
  const btn = document.querySelector('#map-route-dir .route-btn[data-ri]');
  btn.click();
  await new Promise(r => setTimeout(r, 250));
  const stops = [...document.querySelectorAll('#route-detail .route-detail-stops li')].map(li => li.textContent.trim());
  // 编号是 <ol> 的 list-style 生成的，不在 textContent 里；改为核对 DOM 顺序 == 数据顺序
  const stopNames = [...document.querySelectorAll('#route-detail .route-detail-stops li')].map(li => {
    const b = li.querySelector('.stop-head b') || li.querySelector('b');
    return b ? b.textContent.trim() : '';
  });
  const dataNames = (r0.points || []).map(p => String(p.name || '').trim());
  const orderedNames = stopNames.length === dataNames.length && stopNames.every((n, i) => n === dataNames[i]);
  // 内容层：路线导语 + 途经点原句/译文/意义都要真的渲染。这些字段由
  // enrich-sect-routes.mjs 注入，缺了不会报错、只会让页面退回成行程表，
  // 所以显式核数，避免「看着正常、其实内容没了」。
  const lede = ((document.querySelector('#route-detail .route-detail-lede') || {}).textContent || '').trim();
  const quotePairs = [...document.querySelectorAll('#route-detail .stop-quote')].map(q => {
    const o = ((q.querySelector('.stop-quote-original') || {}).textContent || '').trim();
    const t = ((q.querySelector('.stop-quote-translation') || {}).textContent || '').trim();
    return { hasOriginal: o.length > 0, hasTranslation: t.length > 0 };
  });
  const meanings = [...document.querySelectorAll('#route-detail .stop-meaning')]
    .map(m => (m.textContent || '').trim().length);
  const dataQuotes = (r0.points || []).filter(p => p.quote && p.quote.original).length;
  const dataMeanings = (r0.points || []).filter(p => p.meaning).length;
  const activeOn = btn.classList.contains('on');
  const styled = T.mapLayers.routes.filter(l => l instanceof L.Polyline && l.options.weight === 5).length;
  // 再点一次收起
  btn.click();
  await new Promise(r => setTimeout(r, 250));
  return {
    name: r0.name, points: (r0.points||[]).length,
    stopCount: stops.length, stops, activeOn, highlightedLines: styled,
    orderedNames, stopNames, dataNames,
    ledeLen: lede.length, quotePairs, meanings, dataQuotes, dataMeanings,
    afterToggleHidden: document.getElementById('route-detail').classList.contains('hidden'),\n    afterToggleSummary: !!document.querySelector('#route-detail .sect-evt-grid'),
    afterToggleOn: btn.classList.contains('on'),
    weightBack: T.mapLayers.routes.filter(l => l instanceof L.Polyline).every(l => l.options.weight === 3),
  };
})()`);
ok(routeInfo.stopCount === routeInfo.points, `路线「${routeInfo.name}」详情列出 ${routeInfo.points} 个途经点`);
// 编号由 <ol> 的 list-style 自动生成，textContent 里没有「1.」字面量。
// 因此校验 DOM 顺序与数据站点名逐一对应——序号由浏览器按 DOM 顺序渲染，顺序对即编号对。
ok(routeInfo.orderedNames === true,
  `途经点按数据顺序编号（${routeInfo.stops.length} 项逐一对应 routes[0].points）`);
ok(routeInfo.ledeLen > 40, `路线导语已渲染（${routeInfo.ledeLen} 字）`);
ok(routeInfo.quotePairs.length === routeInfo.dataQuotes
  && routeInfo.quotePairs.every(q => q.hasOriginal && q.hasTranslation),
  `原句 ${routeInfo.quotePairs.length} 处（= 数据 ${routeInfo.dataQuotes}），原文与译文均非空`);
ok(routeInfo.meanings.length === routeInfo.dataMeanings
  && routeInfo.meanings.every(n => n > 20),
  `历史意义 ${routeInfo.meanings.length} 条（= 数据 ${routeInfo.dataMeanings}），均非空`);
ok(routeInfo.activeOn === true, '展开时按钮呈选中态');
ok(routeInfo.highlightedLines === 1, '当前路线折线高亮（weight=5）');
ok(routeInfo.afterToggleHidden === false && routeInfo.afterToggleSummary === true, '再点一次收起详情，内容区回到事件汇总');
ok(routeInfo.afterToggleOn === false, '收起后按钮取消选中');
ok(routeInfo.weightBack === true, '收起后所有折线恢复默认样式');

console.log('\n=== 切换流派不叠加图层 ===');
const noLeak = await evalJs(`(async () => {
  const T = window.__guoxueMapTest;
  document.querySelector('.sect-btn[data-s=rujia]').click();
  await new Promise(r => setTimeout(r, 600));
  const a = T.mapLayers.places.length;
  document.querySelector('.sect-btn[data-s=lixue]').click();
  await new Promise(r => setTimeout(r, 600));
  const b = T.mapLayers.places.length;
  const sum = T.mapLayers.places.reduce((n, m) => n + (m._groupSize || 1), 0);
  return { a, b, sum, lixueExpect: T.bookData.places.length };
})()`);
ok(noLeak.b === perSect.lixue.placeLayers && noLeak.b !== noLeak.a && noLeak.sum === noLeak.lixueExpect,
  `切到 lixue 后地名点位 ${noLeak.b} = lixue 自身点位（组内合计 ${noLeak.lixueExpect}），未叠加 rujia 的 ${noLeak.a}`);

console.log('\n=== 无脚本异常 + 图层真的渲染出来了 ===');
// 关键回归：曾经 mapLayers.routes 里混入 tooltip，对 tooltip 调 setStyle 会抛异常，
// 导致 initMap 中断、整张地图空白——而只数图层对象的断言察觉不到。这里改为查真实 DOM 与错误。
const errors = [];
const renderReport = await evalJs(`(() => {
  const errs = window.__mapErrors || [];
  return JSON.stringify({
    errs,
    overlayPaths: document.querySelectorAll('.leaflet-overlay-pane path').length,
    markers: document.querySelectorAll('.leaflet-marker-pane *').length,
    tooltips: document.querySelectorAll('.leaflet-tooltip').length,
    tileImgs: document.querySelectorAll('.leaflet-tile-pane img').length,
  });
})()`);
const p = renderReport;   // evalJs 已把 JSON 字符串解析成对象
ok(p.errs.length === 0, `地图渲染过程无异常（${p.errs.length ? p.errs.join(' | ') : '0 条'}）`);
ok(p.overlayPaths > 0, `SVG 图层已渲染（${p.overlayPaths} 个 path，含折线与圆点）`);
ok(p.tooltips > 0, `常显标签已渲染（${p.tooltips} 个 tooltip）`);
// 瓦片来自在线 OSM，离线时允许为 0，但不应报错
if (p.tileImgs === 0) console.log('ℹ 未加载到 OSM 瓦片（离线或网络受限），图层功能不受影响');

console.log('\n=== 图例与容器 ===');
const dom = await evalJs(`(() => {
  const lg = document.querySelector('.map-legend');
  const wrap = document.querySelector('.map-wrap');
  const ml = document.getElementById('map-leaf');
  const row = document.querySelector('.route-toggle');
  const chips = document.getElementById('map-route-btns');
  const r = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; };
  const rail = document.querySelector('.tabs-v');
  const rb = rail.getBoundingClientRect();
  const visLegend = lg ? [...lg.querySelectorAll('.legend-item')].filter((x) => x.offsetParent !== null).map((x) => x.textContent.trim()) : [];
  return {
    legendItems: visLegend,
    legendDefined: lg ? [...lg.querySelectorAll('.legend-item')].map(x => x.textContent.trim()) : [],
    mapH: r(ml).h, wrapW: r(wrap).w,
    // 图例现在在地图下那条按钮行里：属于 .route-toggle、排在胶囊容器之后、且不再是绝对定位浮层
    legendInRow: !!(lg && lg.closest('.route-toggle') === row && lg.previousElementSibling === chips),
    legendFloating: lg ? getComputedStyle(lg).position === 'absolute' : null,
    contentRight: Math.round(document.querySelector('#app').getBoundingClientRect().right - parseFloat(getComputedStyle(document.querySelector('#app')).paddingRight)),
    railLeft: Math.round(rb.left),
  };
})()`);
ok(dom.legendDefined.length === 4, `图例定义 4 项：${dom.legendDefined.join(' / ')}`);
ok(dom.legendItems.length === 2 && dom.legendItems.join('') === '圣贤故里书院寺观',
  `未展开路线时只列图上真有的 2 项：${dom.legendItems.join(' / ')}`);
ok(dom.mapH >= 500, `地图高度 ${dom.mapH}px（≥500）`);
ok(dom.legendInRow === true && dom.legendFloating === false, '图例在地图下按钮行右端（不再浮在地图上）');
ok(dom.railLeft >= dom.contentRight - 1, `右侧胶囊不占正文（正文右缘 ${dom.contentRight}，胶囊左缘 ${dom.railLeft}）`);

// 「百家纪事」事件层：开关默认选中、点事件在地图落标记并把其余地名隐去、
// 点回开关恢复、选路线时开关让出选中态。此前这一段完全没有自动化覆盖。
console.log('\n=== 百家纪事事件层 ===');
const evtLayer = await evalJs(`(async () => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const visPlaces = () => [...document.querySelectorAll('.map-place-tip')]
    .filter(t => parseFloat(getComputedStyle(t).opacity) > 0.5).length;
  document.querySelector('.sect-btn[data-s=rujia]').click();
  await wait(1000);
  const box = document.getElementById('map-route-btns');
  const toggle = box.querySelector('.evt-toggle-btn');
  const chips = [...document.querySelectorAll('.sect-evt-chip')];
  const before = {
    hasToggle: !!toggle,
    toggleOn: toggle ? toggle.classList.contains('on') : null,
    chips: chips.length,
    places: visPlaces(),
  };
  if (chips[0]) chips[0].click();
  await wait(1000);
  const afterPick = {
    marker: document.querySelectorAll('.map-event-inner').length,
    markerName: ((document.querySelector('.map-event-inner .map-event-name') || {}).textContent || '').trim(),
    places: visPlaces(),
    popupOpen: !document.getElementById('map-popup').classList.contains('hidden'),
    quotes: document.querySelectorAll('#map-popup .evt-quote').length,
    significance: document.querySelectorAll('#map-popup .evt-significance li').length,
  };
  if (toggle) toggle.click();
  await wait(900);
  const afterReset = { marker: document.querySelectorAll('.map-event-inner').length, places: visPlaces() };
  const dir = document.getElementById('map-route-dir');
  const rb = dir ? [...dir.querySelectorAll('.route-btn')].find(b => b.dataset.ri !== undefined) : null;
  if (rb) rb.click();
  await wait(1000);
  const mode = box.querySelector('.route-mode-btn');
  const afterRoute = {
    toggleOn: toggle ? toggle.classList.contains('on') : null,
    modeOn: mode ? mode.classList.contains('on') : null,
    label: mode ? mode.textContent : '',
  };
  // 再开清单：选中态应落在「路线演绎」上，已选那枚胶囊仍是红底
  if (mode) mode.click();
  await wait(500);
  const afterOpen = {
    panelOpen: !!dir && !dir.classList.contains('hidden') && !dir.querySelector('.route-sub').classList.contains('hidden'),
    modeOn: mode ? mode.classList.contains('on') : null,
    evtOn: toggle ? toggle.classList.contains('on') : null,
    label: mode ? mode.textContent : '',
    pickedOn: !!(rb && rb.classList.contains('on')),
    pickedBg: rb ? getComputedStyle(rb).backgroundColor : '',
  };
  return { before, afterPick, afterReset, afterRoute, afterOpen };
})()`);
ok(evtLayer.before.hasToggle && evtLayer.before.toggleOn === true,
  `「百家纪事」开关存在且默认选中（${evtLayer.before.chips} 个事件胶囊）`);
ok(evtLayer.before.chips > 0, `事件胶囊已渲染（${evtLayer.before.chips} 个）`);
ok(evtLayer.afterPick.marker === 1 && !!evtLayer.afterPick.markerName,
  `点事件胶囊后地图标出地点「${evtLayer.afterPick.markerName}」`);
ok(evtLayer.afterPick.places === 0 && evtLayer.before.places > 0,
  `其余地名标签已隐去（${evtLayer.before.places} → ${evtLayer.afterPick.places}）`);
ok(evtLayer.afterPick.popupOpen === true
  && evtLayer.afterPick.quotes >= 1 && evtLayer.afterPick.significance === 4,
  `事件卡片弹出，含原文 ${evtLayer.afterPick.quotes} 段、意义 ${evtLayer.afterPick.significance} 条`);
ok(evtLayer.afterReset.marker === 0 && evtLayer.afterReset.places > 0,
  `点回开关后标记撤除、地名恢复（${evtLayer.afterReset.places} 个）`);
ok(evtLayer.afterRoute.toggleOn === false, '选中路线时「百家纪事」让出选中态');
ok(evtLayer.afterRoute.modeOn === true, '选中路线后「路线演绎」拿到红底选中态');
ok(/^点击该处返回所有路线/.test(evtLayer.afterRoute.label), `选线后触发器写固定返回文案（${evtLayer.afterRoute.label}）`);
ok(evtLayer.afterOpen.panelOpen && evtLayer.afterOpen.modeOn && !evtLayer.afterOpen.evtOn
  && evtLayer.afterOpen.pickedOn && /192, 57, 43/.test(evtLayer.afterOpen.pickedBg),
  '重开面板：路线按钮红底、百家纪事让位、已选胶囊仍标红');
ok(/^路线演绎 \d+ 条/.test(evtLayer.afterOpen.label), `回目录触发器恢复通用文案（${evtLayer.afterOpen.label}）`);

// 地名层：与主站「地名 N 处」同语义。关掉整层撤下、图例两项同步下线；
// 再开恢复；点地名圆点出纸卡，有同地记载时补在卡末。
console.log('\n=== 地名层与同地记载 ===');
await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/web/guoxue/index.html?sect=rujia&tab=map` });
await sleep(4500);
const placeLayer = await evalJs(`(async () => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const btn = document.querySelector('.place-toggle-btn');
  const tips = () => [...document.querySelectorAll('.map-place-tip')]
    .filter(t => parseFloat(getComputedStyle(t).opacity) > 0.5).length;
  const legend = () => [...document.querySelectorAll('.map-legend .legend-item')]
    .filter(e => e.offsetParent !== null).map(e => e.textContent.trim());
  const before = { text: btn ? btn.textContent.trim() : '', on: !!(btn && btn.classList.contains('on')), tips: tips(), legend: legend() };
  if (btn) btn.click();
  await wait(500);
  const off = { on: !!(btn && btn.classList.contains('on')), tips: tips(), legend: legend(),
    bg: btn ? getComputedStyle(btn).backgroundColor : '' };
  if (btn) btn.click();
  await wait(500);
  const back = { on: !!(btn && btn.classList.contains('on')), tips: tips(), legend: legend() };
  const dot = [...document.querySelectorAll('#map-leaf path.leaflet-interactive')]
    .find(p => p.getAttribute('fill') === '#c0392b' && /a7,7/.test(p.getAttribute('d') || ''));
  if (dot) {
    const r = dot.getBoundingClientRect();
    dot.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  }
  await wait(800);
  const pop = document.getElementById('map-popup');
  const his = pop ? pop.querySelector('.popup-place-his') : null;
  const card = { open: !!(pop && !pop.classList.contains('hidden')), text: pop ? pop.innerText.replace(/\\s+/g, ' ').slice(0, 180) : '',
    hasHistory: !!(his && !his.classList.contains('hidden') && his.innerText.trim().length > 0) };
  return { before, off, back, card };
})()`);
ok(placeLayer.before.text.includes('地名') && placeLayer.before.on === true && placeLayer.before.tips > 0,
  `「${placeLayer.before.text}」存在且默认开启（可见标签 ${placeLayer.before.tips} 枚）`);
ok(placeLayer.off.on === false && placeLayer.off.tips === 0 && placeLayer.off.legend.length === 0
  && !/192, 57, 43/.test(placeLayer.off.bg),
  `关闭后整层撤下、图例同步下线、按钮退出红底（${placeLayer.off.legend.length} 项）`);
ok(placeLayer.back.on === true && placeLayer.back.tips === placeLayer.before.tips
  && placeLayer.back.legend.includes('圣贤故里'),
  `再开恢复 ${placeLayer.back.tips} 枚标签与图例`);
ok(placeLayer.card.open && placeLayer.card.text.length > 0 && placeLayer.card.hasHistory,
  `点地名出纸卡并补同地记载（${placeLayer.card.text.slice(0, 56)}）`);

// ============ 诗词舆图：诗路站点层 ============
// 诗词页只有五六处故里，整幅晕渲偏空，于是把 13 条诗路的落脚点去重后铺成一层「驿站」。
// 这里核三件事：默认铺满、开关能真的收起/恢复、展开路线时自动让位。
console.log('\n=== 诗词舆图 · 诗路站点层 ===');
await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/web/guoxue/shici.html` });
await sleep(4500);
await evalJs(`document.querySelector('[data-page="map"]').click()`);
await sleep(2600);
const st = await evalJs(`(async () => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const T = window.__guoxueMapTest;
  const pane = () => document.querySelector('.leaflet-poemStations-pane');
  const dots = () => (pane() ? pane().querySelectorAll('.station-label-icon').length : 0);
  const btn = () => document.querySelector('.station-toggle-btn');
  const legendItems = () => [...document.querySelectorAll('.map-legend .legend-item')]
    .filter(x => x.offsetParent !== null).map(x => x.textContent.trim());
  // 与页面同一套去重规则：取「·」后的站名
  const uniq = new Set();
  (T.bookData.routes || []).forEach(r => (r.points || []).forEach(p => {
    if (p && p.name) uniq.add(String(p.name).replace(/^[^·]{1,6}·\\s*/, ''));
  }));
  const before = { dots: dots(), btn: btn() ? btn().textContent : null, on: btn() ? btn().classList.contains('on') : null, legend: legendItems() };
  if (btn()) btn().click();
  await wait(300);
  const off = { dots: dots(), on: btn() ? btn().classList.contains('on') : null, legend: legendItems() };
  if (btn()) btn().click();
  await wait(300);
  const back = { dots: dots(), legend: legendItems() };
  const rb = document.querySelector('#map-route-dir .route-btn[data-ri]');
  if (rb) rb.click();
  await wait(900);
  const during = { dots: dots(), routeOn: document.querySelector('.map-legend').classList.contains('route-on'), legend: legendItems() };
  if (rb) rb.click();
  await wait(900);
  const after = { dots: dots(), legend: legendItems() };
  return { expected: uniq.size, before, off, back, during, after };
})()`);
ok(st.expected >= 40, `诗路站点应有 40 处以上（去重后 ${st.expected} 处）`);
ok(st.before.dots === st.expected, `默认铺满全部站点（图上 ${st.before.dots} 个 = 去重 ${st.expected}）`);
ok(st.before.btn && st.before.btn.includes(String(st.expected)) && st.before.on === true,
  `「${st.before.btn || '缺按钮'}」存在且默认开启`);
ok(st.before.legend.includes('诗路站点'), `图例列出「诗路站点」（${st.before.legend.join(' / ')}）`);
ok(st.off.dots === 0 && st.off.on === false && !st.off.legend.includes('诗路站点'),
  '关掉开关后底点全部撤除、图例同步收起');
ok(st.back.dots === st.expected && st.back.legend.includes('诗路站点'),
  `再点回来恢复 ${st.back.dots} 个底点与图例项`);
ok(st.during.dots === 0 && st.during.routeOn === true && !st.during.legend.includes('诗路站点'),
  '展开某条路线时底色站点让位（换成路线起点/终点）');
ok(st.after.dots === st.expected && st.after.legend.includes('诗路站点'),
  `收起路线后站点层恢复 ${st.after.dots} 个`);


ws.close(); chrome.kill(); server.kill();
console.log(`\n${fail === 0 ? '全部通过' : '存在失败'}：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
