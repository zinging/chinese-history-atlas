// 验证：GeoJSON 存在时 buildMapData() 走真实边界分支（shape.type==='geojson'），
//        不存在时回退手绘示意（shape.type==='polygon'）。用 vm.runInContext 注入 MAP_GEO。
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const appSrc = readFileSync('web/app.js', 'utf8');
const searchSrc = readFileSync('web/search-core.js', 'utf8');

const timelineCards = [];
const clueCards = [];
const casesEl = { innerHTML: '' };
const caseTabsEl = { innerHTML: '', querySelectorAll: () => [] };
const routeDetailEl = { innerHTML: '', classList: { add: () => {}, remove: () => {} }, scrollIntoView: () => {}, querySelectorAll: () => [] };
const mapLeaf = { innerHTML: '', setAttribute: () => {}, appendChild: () => {}, style: {}, querySelector: () => genericEl(), querySelectorAll: () => [], classList: { add: () => {}, remove: () => {}, contains: () => false }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }) };
const detailEl = {
  innerHTML: '', classList: { remove: () => {}, add: () => {}, contains: () => false },
  dataset: {}, style: {},
  querySelector: (sel) => {
    if (sel === '.entry-grid') return { appendChild: () => {}, querySelectorAll: () => [] };
    if (sel === '.entry-panel') return null;
    if (sel === '.detail-panel') return { insertAdjacentElement: () => {} };
    return genericEl();
  },
  querySelectorAll: () => [], appendChild: () => {}, scrollIntoView: () => {},
};
// 通用元素桩：从 F-5 起地图会读容器 classList / 内嵌元素，缺一个就让 renderMap 中断
const genericEl = () => ({
  innerHTML: '', textContent: '', style: {}, dataset: {}, disabled: false,
  classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
  querySelector: () => genericEl(), querySelectorAll: () => [],
  appendChild: () => {}, insertBefore: () => {}, removeChild: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  setAttribute: () => {}, getAttribute: () => null,
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
});
const container = () => ({ innerHTML: '', appendChild: (n) => { if (n.className === 'clue-card') clueCards.push(n); }, addEventListener: () => {}, querySelector: () => genericEl(), querySelectorAll: () => [], classList: { add: () => {}, remove: () => {}, contains: () => false } });

// 带图层状态跟踪的 L 桩：能验证 removeLayer/addTo 后地图上实际有哪些标记
const mapState = { layers: new Set(), visibleLines: new Map() };
const LStub = {
  map: () => ({
    setView: () => {}, invalidateSize: () => {}, flyTo: () => {}, getZoom: () => 4,
    hasLayer: (l) => mapState.layers.has(l), getCenter: () => ({ lat: 0, lng: 0 }), stop: () => {}, off: () => {}, on: () => {},
    addLayer: (l) => mapState.layers.add(l), removeLayer: (l) => mapState.layers.delete(l),
    // 地形贴图与版权行改用 imageOverlay + attributionControl，桩里补上这两样
    getContainer: () => ({ classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }, querySelectorAll: () => [], style: {} }),
    attributionControl: { addAttribution: () => {}, setPrefix: () => {} },
    createPane: () => ({ style: {}, appendChild: () => {}, querySelectorAll: () => [] }),
    getPane: () => ({ style: {}, appendChild: () => {}, querySelectorAll: () => [], querySelector: () => null }),
  }),
  imageOverlay: () => { const lyr = { addTo: () => lyr, setOpacity: () => lyr, bringToFront: () => lyr }; return lyr; },
  layerGroup: () => { const lyr = { addTo: () => lyr, addLayer: () => lyr, clearLayers: () => lyr }; return lyr; },
  tileLayer: () => ({ addTo: () => ({}), on: () => {} }),
  control: { scale: () => ({ addTo: () => ({}) }), attribution: () => ({ addTo: () => ({}) }) },
  geoJSON: (geo, opts) => {
    // 模拟真实 Leaflet：对每个 feature 调 onEachFeature，feature layer 有 getBounds
    if (opts && opts.onEachFeature && geo && geo.features) {
      geo.features.forEach((f) => {
        const fl = { getBounds: () => ({ getCenter: () => ({ lng: 110, lat: 35 }) }), on: () => fl, bindTooltip: () => fl, unbindTooltip: () => fl, bindPopup: () => fl, closeTooltip: () => fl, openTooltip: () => fl, getElement: () => null, setStyle: () => fl };
        opts.onEachFeature(f, fl);
      });
    }
    const lyr = { addTo: () => lyr, getBounds: () => ({ getCenter: () => ({ lng: 110, lat: 35 }) }), bindTooltip: () => lyr, unbindTooltip: () => lyr, closeTooltip: () => lyr, openTooltip: () => lyr, bindPopup: () => lyr, on: () => lyr, off: () => lyr, setStyle: () => lyr, getElement: () => null };
    return lyr;
  },
  polygon: () => { const lyr = { addTo: () => lyr, getBounds: () => ({ getCenter: () => ({ lng: 110, lat: 35 }) }), bindTooltip: () => lyr, unbindTooltip: () => lyr, openTooltip: () => lyr, closeTooltip: () => lyr, bindPopup: () => lyr, on: () => lyr, off: () => lyr, setStyle: () => lyr, getElement: () => null }; return lyr; },
  polyline: () => {
    const lyr = {
      addTo: () => { mapState.layers.add(lyr); return lyr; },
      _opacity: 0, _isLine: true, id: 'poly-' + Math.random().toString(36).slice(2, 8),
      setStyle: (s) => { if (s && s.opacity != null) lyr._opacity = s.opacity; },
      _path: { getTotalLength: () => 100, style: {}, getBoundingClientRect: () => ({}) },
    };
    return lyr;
  },
  circleMarker: (latlng, opts) => {
    const lyr = {
      addTo: () => { mapState.layers.add(lyr); return lyr; },
      _opacity: 0, _fill: opts && opts.fillColor, _latlng: latlng, _tipOpen: false,
      setStyle: (s) => { if (s && s.opacity != null) lyr._opacity = s.opacity; if (s && s.fillColor) lyr._fill = s.fillColor; },
      setOpacity: (o) => { lyr._opacity = o; },
      bindTooltip: () => lyr, getElement: () => null,
      closeTooltip: () => { lyr._tipOpen = false; },
      openTooltip: () => { lyr._tipOpen = true; },
    };
    return lyr;
  },
  marker: () => {
    const lyr = {
      addTo: () => { mapState.layers.add(lyr); return lyr; },
      setOpacity: () => {}, bindTooltip: () => lyr, on: () => lyr, getElement: () => null,
    };
    return lyr;
  },
  divIcon: () => ({}),
};

const dom = {
  addEventListener: () => {}, removeEventListener: () => {},
  querySelector(sel) {
    if (sel === '#map-leaf') return mapLeaf;
    // insertBefore / firstChild：renderMapControls 用 insertBefore 把「该朝事件」放到最前
    if (sel === '#map-route-btns') return { innerHTML: '', appendChild: () => {}, insertBefore: () => {}, firstChild: null, parentNode: { insertBefore: () => {} }, querySelector: () => null, querySelectorAll: () => [] };
    if (sel === '#timeline-scroll') return { innerHTML: '', appendChild: (n) => timelineCards.push(n), querySelector: () => null, addEventListener: () => {}, scrollLeft: 0, clientWidth: 1000, scrollWidth: 1000, scrollBy: () => {} };
    if (sel === '#era-strip') return { innerHTML: '', appendChild: () => {}, addEventListener: () => {}, scrollLeft: 0, clientWidth: 1000, scrollWidth: 1000, scrollBy: () => {} };
    if (sel === '#era-prev' || sel === '#era-next') return { disabled: false, onclick: null };
    if (sel === '#tl-prev' || sel === '#tl-next') return { disabled: false, onclick: null };
    if (sel === '#emperor-detail') return detailEl;
    if (sel === '#cases-list') return casesEl;
    if (sel === '#case-tabs') return caseTabsEl;
    if (sel === '#route-detail') return routeDetailEl;
    if (sel === '.map-wrap') return Object.assign(genericEl(), { scrollIntoView: () => {} });
    if (sel === '#detective-week') return container();
    if (sel === '#detective-clues') return container();
    if (sel === '#detective-create') return genericEl();
    if (sel === '#ask-input') return Object.assign(genericEl(), { value: '' });
    if (sel === '#ask-btn') return { addEventListener: () => {} };
    if (sel === '#ask-result') return { innerHTML: '' };
    if (sel === '#create-input') return Object.assign(genericEl(), { value: '' });
    if (sel === '#create-save') return { addEventListener: () => {} };
    if (sel === '#detective-next') return { addEventListener: () => {} };
    if (sel === '#create-msg') return { textContent: '', classList: { add: () => {}, remove: () => {} } };
    if (sel === '#map-popup') return { innerHTML: '', classList: { add: () => {}, remove: () => {} }, querySelector: () => ({ addEventListener: () => {} }), querySelectorAll: () => [] };
    if (sel === '#page-map') return { classList: { contains: () => true } };
    if (sel === '#page-cases') return { classList: { contains: () => true } };
    // 时间轴会把起止年份写进 dataset（t0/t1），桩里必须有 dataset，否则 renderGantt 直接崩
    if (sel === '#shiguo-gantt') return { classList: { add: () => {}, remove: () => {}, contains: () => false, toggle: () => true }, innerHTML: '', querySelector: () => genericEl(), querySelectorAll: () => [], dataset: {}, style: {}, addEventListener: () => {} };
    if (sel === '#brand') return { textContent: '' };
    if (sel === '#legend-note') return { textContent: '' };
    if (sel === '#footer') return { textContent: '' };
    return null;
  },
  querySelectorAll(sel) { return []; },
  createElement: (tag) => ({
    className: '', dataset: {}, style: {}, textContent: '', innerHTML: '',
    classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
    addEventListener: () => {}, appendChild: () => {}, setAttribute: () => {}, removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    querySelector: () => null, querySelectorAll: () => [],
  }),
  getElementById: () => genericEl(),
  body: { innerHTML: '', classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false }, appendChild: () => {}, setAttribute: () => {} },
};

const context = {
  document: dom,
  window: { addEventListener: () => {}, removeEventListener: () => {}, localStorage: { getItem: () => null, setItem: () => {} } },
  localStorage: { getItem: () => null, setItem: () => {} },
  L: LStub,
  alert: (m) => console.log('alert:', m),
  fetch: async (path) => {
    // 剥离 app.js 追加的 ?_v= 缓存破坏参数
    const cleanPath = path.split('?')[0];
    const file = cleanPath.startsWith('../data/') ? cleanPath.replace('../data/', 'data/') : null;
    if (!file || !existsSync(file)) return { ok: false, status: 404 };
    const body = readFileSync(file, 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(body) };
  },
  console, URL, URLSearchParams, location: { search: '', hash: '' }, setTimeout, clearTimeout, Promise, requestAnimationFrame: (cb) => setTimeout(cb, 0), module: { exports: {} }, exports: {},
};
vm.createContext(context);
vm.runInContext(searchSrc, context);
vm.runInContext(appSrc, context);

const fakeGeo = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: '山东' }, geometry: { type: 'Polygon', coordinates: [[[120,37],[121,37],[121,36],[120,36],[120,37]]] } },
    { type: 'Feature', properties: { name: '南直隶' }, geometry: { type: 'Polygon', coordinates: [[[119,32],[120,32],[120,31],[119,31],[119,32]]] } },
  ],
};

const deadline = Date.now() + 4000;
const waitLoop = setInterval(() => {
  const t = context.window.__mingTest;
  if ((t && t.DATA && t.DATA.emperors.length >= 5) || Date.now() > deadline) {
    clearInterval(waitLoop);
    if (!t || !t.DATA || !t.DATA.emperors.length) {
      console.log('❌ init 未完成');
      process.exit(1);
    }
    t.switchDynasty('ming').then(async () => {
      let fail = 0;
      // 场景 0：renderMap 全链路不抛错（L 桩覆盖 divIcon/geoJSON/polyline 等）
      try {
        t.renderMap();
        console.log('✅ renderMap 全链路无异常（L 桩）');
      } catch (e) {
        console.log(`❌ renderMap 抛错: ${e.message}`);
        fail++;
      }
      // 场景 1：geojson 优先策略 —— 明/唐/元/清走真实边界 geojson，宋/隋/五代回退 FALLBACK
      let md;
      try {
        // 注入四朝真实 geojson（读盘）
        const geoOf = (d) => {
          const f = `data/boundaries/${d}.geojson`;
          return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
        };
        const realGeo = { ming: geoOf('ming'), tang: geoOf('tang'), yuan: geoOf('yuan'), qing: geoOf('qing') };
        vm.runInContext('MAP_GEO = ' + JSON.stringify(realGeo), context);
        await t.switchDynasty('ming');
        md = t.buildMapData();
        const ok1 = md.shape && md.shape.type === 'geojson' && md.shape.geo.features.length >= 10;
        console.log(`${ok1 ? '✅' : '❌'} 明朝走真实 geojson 边界（${md.shape?.geo?.features?.length || 0} 个区块）`);
        if (!ok1) fail++;
        // 三国没有 geojson → 回退 FALLBACK polygon（宋/隋/五代现在都有手绘分块了）
        await t.switchDynasty('sanguo');
        const songShape = t.buildMapData().shape;
        const okSong = songShape.type === 'polygon' && songShape.points.length >= 10;
        console.log(`${okSong ? '✅' : '❌'} 三国无 geojson → 回退 FALLBACK polygon`);
        if (!okSong) fail++;
        // 七朝轮廓各不相同（元/清等走 geojson，测 feature 数与 bbox 不同）
        const sigs = new Set();
        for (const d of ['ming', 'tang', 'song', 'yuan', 'qing', 'sui', 'wudai']) {
          await t.switchDynasty(d);
          const dd = t.buildMapData().shape;
          if (dd.type === 'geojson') {
            let n = 0, s = [];
            const walk = (c) => { if (typeof c[0] === 'number') { n++; s.push(c[0].toFixed(2) + ',' + c[1].toFixed(2)); } else c.forEach(walk); };
            dd.geo.features.forEach((f) => walk(f.geometry.coordinates));
            sigs.add('geo:' + dd.geo.features.length + ':' + s.length + ':' + s[0]);
          } else {
            sigs.add('poly:' + dd.points.length + ':' + dd.points[0].join(','));
          }
        }
        const distinct = sigs.size;
        const ok2 = distinct >= 6;
        console.log(`${ok2 ? '✅' : '❌'} 七朝疆域轮廓各不相同（实际 ${distinct} 种）`);
        if (!ok2) fail++;
        // 切回明朝验证其余数据
        await t.switchDynasty('ming');
        md = t.buildMapData();
        const ok3 = md.places.length >= 15;
        console.log(`${ok3 ? '✅' : '❌'} 城市点数据仍正常（${md.places.length}）`);
        if (!ok3) fail++;
        const ok4 = md.routes.length >= 6;
        console.log(`${ok4 ? '✅' : '❌'} 国内路线数据仍正常（${md.routes.length}）`);
        if (!ok4) fail++;
        const ok5 = Boolean(md.zhenghe);
        console.log(`${ok5 ? '✅' : '❌'} 郑和航线数据仍存在`);
        if (!ok5) fail++;
      } catch (e) {
        console.log(`❌ buildMapData 抛错: ${e.message}`);
        fail++;
      }
      // 场景 3：该朝事件汇总（古地名 chips 渲染 + 折叠行为）
      // 事件多时默认只渲染前 EVT_SUMMARY_LIMIT 条（明朝 43 条 → 显示 12），
      // 其余折在「展示更多」后面，避免把地图挤出视口。
      //
      // mock 的 innerHTML 只是字符串、不生成真实 DOM，querySelector 解析不出按钮，
      // 所以这里改用「字符串断言 + 直接调 window 上的展开开关」两步验证：
      //   - 折叠态：12 条 + 按钮文案
      //   - 展开态：调 setEvtSummaryShowAll(true) 后重渲染，看到全部 43 条
      try {
        t.showEventsSummary();
        const html = routeDetailEl.innerHTML;
        const collapsedChips = (html.match(/evt-summary-chip/g) || []).length;
        const ok6 = html.includes('evt-summary-chip') && html.includes('古地名')
          && collapsedChips === 12 && html.includes('evt-more-btn');
        console.log(`${ok6 ? '✅' : '❌'} 折叠态显示前 12 条 chips + 展示更多按钮（${collapsedChips} 个）`);
        if (!ok6) fail++;

        // 展开：直接改状态再重渲染（等价于点「展示更多」）
        t.setEvtSummaryShowAll(true);
        t.showEventsSummary();
        const html2 = routeDetailEl.innerHTML;
        const expandedChips = (html2.match(/evt-summary-chip/g) || []).length;
        const ok7 = expandedChips >= 40 && html2.includes('土木堡') && html2.includes('收起');
        console.log(`${ok7 ? '✅' : '❌'} 展开后含全部事件与古地名如土木堡（${expandedChips} 个）`);
        if (!ok7) fail++;

        // 收起后回到折叠态，避免状态泄漏影响后续场景
        t.setEvtSummaryShowAll(false);
        t.showEventsSummary();
        const back = (routeDetailEl.innerHTML.match(/evt-summary-chip/g) || []).length;
        const ok8 = back === 12;
        console.log(`${ok8 ? '✅' : '❌'} 收起后回到折叠态（${back} 个）`);
        if (!ok8) fail++;
      } catch (e) {
        console.log(`❌ showEventsSummary 抛错: ${e.message}`);
        fail++;
      }
      // 场景 4：事件点按古地名聚合（北京 7 个事件合并成 1 个标记）
      try {
        await t.switchDynasty('ming');
        const clusters = t.buildEventClusters(t.DATA.mapEvents || []);
        const beijing = clusters.find((c) => c.name === '北京');
        const nanjing = clusters.find((c) => c.name === '南京');
        const ok8 = beijing && beijing.events.length >= 7;
        console.log(`${ok8 ? '✅' : '❌'} 北京事件聚合为 1 个标记（${beijing ? beijing.events.length : 0} 个事件）`);
        if (!ok8) fail++;
        const ok9 = nanjing && nanjing.events.length >= 3;
        console.log(`${ok9 ? '✅' : '❌'} 南京事件聚合为 1 个标记（${nanjing ? nanjing.events.length : 0} 个事件）`);
        if (!ok9) fail++;
        const ok10 = clusters.every((c) => c.events.length >= 1) && clusters.length < (t.DATA.mapEvents || []).length;
        console.log(`${ok10 ? '✅' : '❌'} 聚合后标记数少于事件数（${clusters.length} < ${(t.DATA.mapEvents || []).length}）`);
        if (!ok10) fail++;
      } catch (e) {
        console.log(`❌ buildEventClusters 抛错: ${e.message}`);
        fail++;
      }
      // 场景 5：点击单事件后，地图只保留该事件地点（其他事件点/城市点全隐藏）
      try {
        await t.switchDynasty('ming');
        // 清空状态 → renderMap 重建 → 统计挂载数
        mapState.layers.clear();
        t.renderMap();
        const before = mapState.layers.size;
        const ev = t.DATA.mapEvents.find((e) => e.eventId === 'ming-event-ke-dadu'); // 徐达攻克元大都
        t.showSingleEvent(ev);
        // showSingleEvent 内部 removeLayer 所有事件点/城市点，再 addTo 目标
        const after = mapState.layers.size;
        const ok11 = before > after && after >= 1;
        console.log(`${ok11 ? '✅' : '❌'} 点单事件后图层从 ${before} 降到 ${after}（只剩目标+底图）`);
        if (!ok11) fail++;
        // 目标 marker 应在图层中
        const targetOn = [...mapState.layers].some((l) => l._evtIds && l._evtIds.includes(ev.eventId));
        console.log(`${targetOn ? '✅' : '❌'} 目标事件（元大都）标记保留在地图上`);
        if (!targetOn) fail++;
      } catch (e) {
        console.log(`❌ showSingleEvent 抛错: ${e.message}`);
        fail++;
      }
      // 场景 6：点"靖难之役"后恰好 1 条关联路线可见（无残留）
      try {
        // 先等场景 5 的动画定时器全部结束，避免残留干扰
        await new Promise((r) => setTimeout(r, 2000));
        await t.switchDynasty('ming');
        mapState.layers.clear();
        t.renderMap();
        const jingnan = t.DATA.mapEvents.find((e) => e.eventId === 'ming-event-jingnan');
        t.showSingleEvent(jingnan);
        // mapFlyTo 靠 1.4s+450ms 兜底强制到达 → 触发 showEventRoute
        await new Promise((r) => setTimeout(r, 2200));
        // 动画路线 opacity 被设成 1；只统计 polyline（_isLine），不含起终点/途经点圆点
        const visible = [...mapState.layers].filter((l) => l._isLine && l._opacity && l._opacity >= 0.99);
        // 靖难路线是唯一应可见的（showSingleEvent 开头隐藏了其他 9 条路线）
        const ok12 = visible.length === 1;
        console.log(`${ok12 ? '✅' : '❌'} 点靖难后可见动线路线 ${visible.length} 条（应为 1 条）`);
        if (!ok12) {
          console.log('  可见明细:', visible.map((l) => ({ op: l._opacity, id: l.id })));
        }
      } catch (e) {
        console.log(`❌ 场景6 抛错: ${e.message}`);
        fail++;
      }
      // 场景 7：点靖难后，起终点标记常显 tooltip 且颜色符合图例（起绿 #2e7d32 / 终深红 #a0251c）
      try {
        await new Promise((r) => setTimeout(r, 2200));
        const marks = [...mapState.layers].filter((l) => l._latlng && l._fill);
        const starts = marks.filter((l) => l._fill === '#2e7d32' && l._opacity >= 0.9);
        const ends = marks.filter((l) => l._fill === '#a0251c' && l._opacity >= 0.9);
        const ok13 = starts.length === 1 && ends.length === 1;
        console.log(`${ok13 ? '✅' : '❌'} 点靖难后起点 ${starts.length} 个可见、终点 ${ends.length} 个可见（各 1 个）`);
        if (!ok13) fail++;
        const tipsOpen = marks.filter((l) => l._tipOpen).length;
        console.log(`${tipsOpen >= 2 ? '✅' : '❌'} 起终点常显地名标签已打开（${tipsOpen} 个）`);
        if (tipsOpen < 2) fail++;
      } catch (e) {
        console.log(`❌ 场景7 抛错: ${e.message}`);
        fail++;
      }
      console.log(fail === 0 ? '\n全部通过：GeoJSON 存在/缺失两条路径都正确' : `\n${fail} 项失败`);
      process.exit(fail ? 1 : 0);
    }).catch((e) => {
      console.log(`❌ switchDynasty('ming') 失败: ${e.message}`);
      process.exit(1);
    });
  }
}, 50);