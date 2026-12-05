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
      const expectGeo = { ming: true, tang: true, song: true, yuan: true, qing: true, sui: true, wudai: true, qin: true, han: true, sanguo: true, jin: false };
      // 各朝轮廓应各不相同（隋/五代要有自己的形状，不能回退成明朝）
      const shapeSig = {};
      for (const d of ['ming', 'tang', 'song', 'sui', 'wudai']) {
        try {
          await t.switchDynasty(d);
          const gSig = geoFor(d);
          vm.runInContext('MAP_GEO = ' + JSON.stringify(d === 'tang' ? { tang: gSig, 'tang-669': gSig } : { [d]: gSig }), context);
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
      for (const d of ['ming', 'tang', 'song', 'yuan', 'qing', 'sui', 'wudai', 'qin', 'han', 'sanguo', 'jin']) {
        try {
          await t.switchDynasty(d);
          const g = geoFor(d);
          vm.runInContext('MAP_GEO = ' + JSON.stringify(d === 'tang' ? { tang: g, 'tang-669': g } : { [d]: g }), context);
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
      // ---- P2 阶段疆域：唐 640/669、明万历/永乐 1407 ----
      console.log('\n阶段疆域');
      const stageFail = (msg) => { console.log(`❌ ${msg}`); fail++; };
      const stageOk = (msg) => console.log(`✅ ${msg}`);
      const tangStages = t.stageListFor('tang') || [];
      stageOk(`唐阶段 ${tangStages.length} 档：${tangStages.map((s) => s.key).join(' / ')}`) ;
      if (tangStages.length !== 2 || !tangStages.some((s) => s.key === 'tang-640') || !tangStages.some((s) => s.key === 'tang-669')) stageFail('唐阶段不是 640/669 两档');
      const mingStages = t.stageListFor('ming') || [];
      if (mingStages.length !== 2 || !mingStages.some((s) => s.key === 'ming-1407')) stageFail('明阶段不是万历/1407 两档'); else stageOk('明阶段 2 档：万历 / 1407');
      if (t.stageListFor('song')) stageFail('宋不应有阶段选择器'); else stageOk('宋无阶段（选择器应隐藏）');

      await t.switchDynasty('tang');
      t.setStage('tang-640');
      vm.runInContext('MAP_GEO = ' + JSON.stringify({ 'tang-640': geoFor('tang-640') }), context);
      const md640 = t.buildMapData();
      const n640 = (md640.shape.geo && md640.shape.geo.features || []).map((f) => f.properties?.name || f.properties?.NAME || '');
      if (md640.geoKey !== 'tang-640') stageFail(`640 geoKey=${md640.geoKey}`); else stageOk('640 geoKey 生效');
      if (n640.length !== 11) stageFail(`640 要素 ${n640.length}，期望 11`); else stageOk('640 要素 11');
      if (!n640.some((x) => /西州|伊州/.test(x))) stageFail('640 缺西州·伊州'); else stageOk('640 含西州·伊州');
      if (n640.some((x) => /^(安西|北庭|安北|安东)/.test(x))) stageFail('640 不应含安西/北庭/安北/安东'); else stageOk('640 不含四镇/北庭/安北/安东');
      if (md640.frontier) stageFail('640 不应有羁縻外圈'); else stageOk('640 无羁縻外圈');

      t.setStage('tang-669');
      vm.runInContext('MAP_GEO = ' + JSON.stringify({ 'tang-669': geoFor('tang-669') }), context);
      const md669 = t.buildMapData();
      const n669 = (md669.shape.geo && md669.shape.geo.features || []).map((f) => f.properties?.name || '');
      if (md669.geoKey !== 'tang-669') stageFail(`669 geoKey=${md669.geoKey}`); else stageOk('669 geoKey 生效');
      if (n669.length !== 17) stageFail(`669 要素 ${n669.length}，期望 17`); else stageOk('669 要素 17');
      for (const need of ['安西', '北庭', '安北', '安东']) {
        if (!n669.some((x) => x.includes(need))) stageFail(`669 缺 ${need}`);
      }
      if (!n669.some((x) => x.includes('安西'))) stageFail('669 缺安西'); else stageOk('669 含安西/北庭/安北/安东');
      if (!md669.frontier) stageFail('669 应有羁縻外圈'); else stageOk('669 有羁縻外圈');
      const diff669 = geoFor('tang-669-diff');
      if (!diff669 || !diff669.features || !diff669.features.length) stageFail('669 差值文件为空'); else stageOk(`669 差值要素 ${diff669.features.length}`);

      await t.switchDynasty('ming');
      t.setStage('ming-1407');
      vm.runInContext('MAP_GEO = ' + JSON.stringify({ 'ming-1407': geoFor('ming-1407') }), context);
      const md1407 = t.buildMapData();
      const n1407 = (md1407.shape.geo && md1407.shape.geo.features || []).map((f) => f.properties?.name || '');
      if (md1407.geoKey !== 'ming-1407') stageFail(`1407 geoKey=${md1407.geoKey}`); else stageOk('1407 geoKey 生效');
      if (n1407.length !== 17) stageFail(`1407 要素 ${n1407.length}，期望 17`); else stageOk('1407 要素 17');
      if (!n1407.some((x) => x.includes('交趾'))) stageFail('1407 缺交趾块'); else stageOk('1407 含交趾块');
      if (!md1407.provinces.some((p) => p.name === '交趾')) stageFail('1407 缺交趾标签'); else stageOk('1407 含交趾标签');
      const diff1407 = geoFor('ming-1407-diff');
      if (!diff1407 || !diff1407.features || diff1407.features.length !== 1) stageFail('1407 差值不是 1 个要素'); else stageOk('1407 差值 1 个要素');

      await t.switchDynasty('tang');
      if (t.GEO_STAGE !== null) stageFail(`切朝后 GEO_STAGE 仍为 ${t.GEO_STAGE}`); else stageOk('切朝重置阶段');

      console.log(fail === 0 ? '\n各朝地图数据层全部通过' : `\n${fail} 项失败`);
      process.exit(fail ? 1 : 0);
    })();
  }
}, 50);