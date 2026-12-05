// 验证：五朝地图数据层各自正确（buildMapData 不抛错、疆域形状合理、事件/路线/城市按数据存在）
// 七朝都有手绘边界 geojson → shape.type==='geojson'；无 geojson 的朝代（三国、两晋、秦、汉等）才 polygon 回退。
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const appSrc = readFileSync('web/app.js', 'utf8');
const searchSrc = readFileSync('web/search-core.js', 'utf8');

const timelineCards = [];
const clueCards = [];
const casesEl = { innerHTML: '' };
const caseTabsEl = { innerHTML: '', querySelectorAll: () => [] };
const routeDetailEl = { innerHTML: '', classList: { add: () => {}, remove: () => {} }, scrollIntoView: () => {} };
const mapLeaf = { innerHTML: '', setAttribute: () => {}, appendChild: () => {}, style: {} };
const detailEl = {
  innerHTML: '', classList: { remove: () => {}, add: () => {} },
  querySelector: (sel) => {
    if (sel === '.entry-grid') return { appendChild: () => {}, querySelectorAll: () => [] };
    if (sel === '.entry-panel') return null;
    if (sel === '.detail-panel') return { insertAdjacentElement: () => {} };
    return { style: {} };
  },
  querySelectorAll: () => [], appendChild: () => {}, scrollIntoView: () => {},
};
// 图层桩：renderMap 会往图层上挂 tooltip/popup/事件/样式，缺一个就让整张地图渲染中断。
// 一律返回自身，链式调用怎么串都不会断。
const layerStub = () => {
  const lyr = {
    addTo: () => lyr, removeFrom: () => lyr, remove: () => lyr,
    setStyle: () => lyr, setOpacity: () => lyr, bringToFront: () => lyr, bringToBack: () => lyr,
    bindTooltip: () => lyr, unbindTooltip: () => lyr, openTooltip: () => lyr, closeTooltip: () => lyr,
    bindPopup: () => lyr, openPopup: () => lyr, closePopup: () => lyr,
    on: () => lyr, off: () => lyr, once: () => lyr,
    getBounds: () => ({ getCenter: () => ({ lng: 110, lat: 35 }), getWest: () => 66, getEast: () => 148, getSouth: () => 6, getNorth: () => 58, isValid: () => true }),
    getElement: () => null, getLatLng: () => ({ lat: 35, lng: 110 }),
    setLatLng: () => lyr, setIcon: () => lyr,
    _path: { getTotalLength: () => 100, style: {}, getBoundingClientRect: () => ({}) },
  };
  return lyr;
};
const container = () => ({
  innerHTML: '', appendChild: (n) => { if (n.className === 'clue-card') clueCards.push(n); },
  addEventListener: () => {}, removeEventListener: () => {},
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  querySelector: () => null, querySelectorAll: () => [], classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
});
const LStub = {
  // 地形底图改成了 imageOverlay（Natural Earth 晕渲图），版权行也挂到 attributionControl 上，
  // 桩里得补齐这两样，否则各朝 renderMap 会在这里中断、只剩数据层断言能过。
  map: () => ({ setView: () => {}, removeLayer: () => {}, invalidateSize: () => {}, hasLayer: () => false, getCenter: () => ({ lat: 0, lng: 0 }), getZoom: () => 4, flyTo: () => {}, stop: () => {}, off: () => {}, on: () => {}, getContainer: () => null, attributionControl: { addAttribution: () => {}, setPrefix: () => {} }, createPane: () => ({ style: {} }), getPane: () => ({ style: {}, appendChild: () => {}, querySelectorAll: () => [], querySelector: () => null }), on: () => {}, once: () => {} }),
  imageOverlay: () => { const lyr = { addTo: () => lyr, setOpacity: () => lyr, bringToFront: () => lyr }; return lyr; },
  layerGroup: () => { const lyr = { addTo: () => lyr, addLayer: () => lyr, clearLayers: () => lyr }; return lyr; },
  canvas: () => ({ addTo: () => ({}) }),
  control: { attribution: () => ({ addTo: () => ({}) }), scale: () => ({ addTo: () => ({}) }) },
  latLngBounds: () => ({ getWest: () => 66, getEast: () => 148, getSouth: () => 6, getNorth: () => 58, isValid: () => true, pad: () => ({}) }),
  latLng: (a, b) => ({ lat: a, lng: b }),
  point: (a, b) => ({ x: a, y: b }),
  tileLayer: () => ({ addTo: () => ({}), on: () => {} }),
  geoJSON: (geo, opts) => {
    if (opts && opts.onEachFeature && geo && geo.features) {
      geo.features.forEach((f) => {
        const fl = layerStub();
        opts.onEachFeature(f, fl);
      });
    }
    return layerStub();
  },
  polygon: () => layerStub(),
  polyline: () => { const lyr = layerStub(); lyr._path = { getTotalLength: () => 100, style: {}, getBoundingClientRect: () => ({}) }; return lyr; },
  circleMarker: () => { const lyr = layerStub(); return lyr; },
  marker: () => { const lyr = layerStub(); return lyr; },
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
    if (sel === '#detective-week') return container();
    // 侧栏折叠与 SVG 轨道会读容器尺寸：通用桩里给一个零尺寸矩形，避免 addEventListener/量尺寸就崩
    if (sel === '#detective-clues') return container();
    if (sel === '#detective-create') return { innerHTML: '', classList: { add: () => {}, remove: () => {} }, addEventListener: () => {} };
    if (sel === '#ask-input') return { value: '', addEventListener: () => {}, classList: { add: () => {}, remove: () => {} } };
    if (sel === '#ask-btn') return { addEventListener: () => {} };
    if (sel === '#ask-result') return { innerHTML: '' };
    if (sel === '#create-input') return { value: '', classList: { add: () => {}, remove: () => {} }, addEventListener: () => {}, focus: () => {} };
    if (sel === '#create-save') return { addEventListener: () => {} };
    if (sel === '#detective-next') return { addEventListener: () => {} };
    if (sel === '#create-msg') return { textContent: '', classList: { add: () => {}, remove: () => {} } };
    if (sel === '#map-popup') return { innerHTML: '', classList: { add: () => {}, remove: () => {} }, querySelector: () => ({ addEventListener: () => {} }), querySelectorAll: () => [] };
    if (sel === '#page-map') return { classList: { contains: () => true } };
    if (sel === '#page-cases') return { classList: { contains: () => true } };
    if (sel === '#shiguo-gantt') return { classList: { add: () => {}, remove: () => {} }, innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
    if (sel === '#brand') return { textContent: '' };
    if (sel === '#legend-note') return { textContent: '' };
    if (sel === '#footer') return { textContent: '' };
    // 通用兜底：其余元素返回可链式对象（测试只校验各朝地图数据层）
    return {
      innerHTML: '', textContent: '', value: '', disabled: false, checked: false,
      classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
      style: {}, dataset: {},
      addEventListener: () => {}, removeEventListener: () => {},
      appendChild: () => {}, removeChild: () => {}, insertBefore: () => {},
      scrollIntoView: () => {}, focus: () => {}, click: () => {},
      setAttribute: () => {}, getAttribute: () => null,
      querySelector: () => null, querySelectorAll: () => [],
      parentNode: { insertBefore: () => {}, appendChild: () => {} },
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    };
  },
  querySelectorAll(sel) { return []; },
  addEventListener: () => {}, removeEventListener: () => {},
  createElement: (tag) => ({
    className: '', dataset: {}, style: {}, textContent: '', innerHTML: '',
    classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
    addEventListener: () => {}, appendChild: () => {}, setAttribute: () => {}, removeEventListener: () => {},
    querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  }),
  getElementById: (id) => ({
    id, innerHTML: '', textContent: '', style: {}, dataset: {}, disabled: false, checked: false,
    classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
    addEventListener: () => {}, removeEventListener: () => {},
    setAttribute: () => {}, getAttribute: () => null,
    appendChild: () => {}, removeChild: () => {},
    querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  }),
  body: {
    innerHTML: '',
    classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
    appendChild: () => {}, setAttribute: () => {},
  },
};
const context = {
  document: dom,
  window: { addEventListener: () => {}, removeEventListener: () => {}, localStorage: { getItem: () => null, setItem: () => {} }, location: { search: '', hash: '', href: 'http://localhost/web/' } },
  localStorage: { getItem: () => null, setItem: () => {} },
  location: { search: '', hash: '', href: 'http://localhost/web/', reload: () => {} },
  history: { replaceState: () => {}, pushState: () => {} },
  URLSearchParams,
  navigator: { userAgent: 'node-smoke' },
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
  console, URL, setTimeout, clearTimeout, Promise, requestAnimationFrame: (cb) => setTimeout(cb, 0), module: { exports: {} }, exports: {},
};
vm.createContext(context);
vm.runInContext(searchSrc, context);
vm.runInContext(appSrc, context);

// 各朝真实 geojson 注入 MAP_GEO（读盘文件）
const geoFor = (d) => {
  const f = `data/boundaries/${d}.geojson`;
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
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
    (async () => {
      let fail = 0;
      const expectGeo = { ming: true, tang: true, song: true, yuan: true, qing: true, sui: true, wudai: true };
      // 各朝轮廓应各不相同（隋/五代要有自己的形状，不能回退成明朝）
      const shapeSig = {};
      for (const d of ['ming', 'tang', 'song', 'sui', 'wudai']) {
        try {
          await t.switchDynasty(d);
          vm.runInContext(`MAP_GEO = { '${d}': ${JSON.stringify(geoFor(d))} }`, context);
          const md = t.buildMapData();
          shapeSig[d] = md.shape.type === 'polygon'
            ? 'p' + md.shape.points.length + ':' + md.shape.points.join(',')
            : 'g' + ((md.shape.geo && md.shape.geo.features) || []).length;
        } catch (e) {
          console.log(`❌ [${d}] 取轮廓签名失败: ${e.message}`);
          process.exit(1);
        }
      }
      const distinctShapes = new Set(Object.values(shapeSig)).size;
      const okShapes1 = distinctShapes >= 3;
      console.log(`${okShapes1 ? '✅' : '❌'} 明朝/宋/隋/五代轮廓各不相同（实际 ${distinctShapes} 种）`);
      if (!okShapes1) fail++;
      for (const d of ['ming', 'tang', 'song', 'yuan', 'qing', 'sui', 'wudai']) {
        try {
          await t.switchDynasty(d);
          const g = geoFor(d);
          vm.runInContext('MAP_GEO = ' + JSON.stringify({ [d]: g }), context);
          const md = t.buildMapData();
          const type = md.shape.type;
          const okShape = expectGeo[d] ? type === 'geojson' : type === 'polygon';
          console.log(`${okShape ? '✅' : '❌'} [${d}] 疆域类型 ${type}（期望 ${expectGeo[d] ? 'geojson' : 'polygon 回退'}）`);
          if (!okShape) fail++;
          const okEv = Array.isArray(md.events);
          console.log(`${okEv ? '✅' : '❌'} [${d}] events 数组（${md.events.length}）`);
          if (!okEv) fail++;
          const okRt = Array.isArray(md.routes);
          console.log(`${okRt ? '✅' : '❌'} [${d}] routes 数组（${md.routes.length}）`);
          if (!okRt) fail++;
          const okPl = Array.isArray(md.places);
          console.log(`${okPl ? '✅' : '❌'} [${d}] places 数组（${md.places.length}）`);
          if (!okPl) fail++;
          try { t.renderMap(); } catch (e) { console.log(`❌ [${d}] renderMap 抛错: ${e.message}`); fail++; }
        } catch (e) {
          console.log(`❌ [${d}] 切换失败: ${e.message}`);
          fail++;
        }
      }
      console.log(fail === 0 ? '\n七朝地图数据层全部通过' : `\n${fail} 项失败`);
      process.exit(fail ? 1 : 0);
    })();
  }
}, 50);