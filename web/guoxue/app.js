// 国学图谱 · app.js

/** 页面被主壳（web/index.html）以 iframe 形式嵌入时打标记。
 *  主壳的移动端布局把汉堡按钮、搜索和点赞收成独立的顶部一行，
 *  故 iframe 里的正文需要从 64px 下沿开始（见 style.css 的 html.in-frame #app）；
 *  直接独立打开本页（无主壳控件）时不加这层上边距，靠这条类名区分。 */
if (typeof window !== 'undefined' && typeof document !== 'undefined' &&
    typeof window.top !== 'undefined' && window.self !== window.top &&
    document.documentElement) {
  document.documentElement.classList.add('in-frame');
}

/* 图鉴说明显隐：壳层「说明」开关默认关闭。
   - 嵌入 iframe 时读同一个 localStorage 键，首屏就带 explanations-off，避免闪一下底部依据；
   - 直接打开格物页（无壳层按钮）时保持说明可见，避免裸页无处可开；
   - 壳层切换后通过 postMessage 即时同步；手机端再由 CSS 整块隐藏底部说明，只留标题旁待校签。 */
(function setupExplanationVisibility() {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.documentElement) return;
  const KEY = 'dsh-show-explanations';
  const embedded = (() => {
    try { return window.self !== window.top; } catch (e) { return true; }
  })();
  const apply = (on) => {
    document.documentElement.classList.toggle('explanations-on', !!on);
    document.documentElement.classList.toggle('explanations-off', !on);
  };
  if (!embedded) { apply(true); return; }
  let on = false;
  try { on = localStorage.getItem(KEY) === '1'; } catch (e) { /* 隐私模式 */ }
  apply(on);
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data.type !== 'atlas:explanations') return;
    apply(!!data.on);
  });
  try { window.parent.postMessage({ type: 'atlas:explanations:request' }, location.origin); } catch (e) { /* 忽略 */ }
})();

/** 顶部主分类条（流派 / 体裁 / 类别）两端加三角滚动区。
 *  与帝王谱系 .dynasty-switch 同构：左箭头 + 横滑条 + 右箭头。
 *  - 不按屏幕宽度硬塞：任何宽度下都先量实际内容，真的溢出才出三角并横滑；
 *    刚好放得下（误差 8px 内）就收成自然宽度居中，不出现多余的滚动控件。
 *  - 每次 renderEraSwitch() 重写按钮后由 MutationObserver 重新量宽度。
 *  注意：二级「人物 / 作品集」条 .shelf-switch 不包，避免两条都出现箭头。 */
(function setupSectArrows() {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  const bars = Array.from(document.querySelectorAll('.sect-switch:not(.shelf-switch)'));
  bars.forEach((bar) => {
    if (!bar || !bar.parentNode || bar.closest('.sect-shell')) return;
    const shell = document.createElement('div');
    shell.className = 'sect-shell';
    bar.parentNode.insertBefore(shell, bar);
    shell.appendChild(bar);

    const arrow = (dir) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sect-arrow ' + (dir < 0 ? 'sect-arrow-l' : 'sect-arrow-r');
      b.setAttribute('aria-label', dir < 0 ? '向左查看更多' : '向右查看更多');
      if (bar.id) b.setAttribute('aria-controls', bar.id);
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="'
        + (dir < 0 ? 'M16 3 L5 12 L16 21 Z' : 'M8 3 L19 12 L8 21 Z')
        + '"/></svg>';
      b.addEventListener('click', () => {
        // 与帝王谱系 .dyn-arrow 同一步长：一屏的 62%，避免一下跳过头。
        const step = Math.max(120, Math.round(bar.clientWidth * 0.62));
        bar.scrollBy({ left: dir * step, behavior: 'smooth' });
      });
      return b;
    };
    const left = arrow(-1);
    const right = arrow(1);
    shell.insertBefore(left, bar);
    shell.appendChild(right);

    const sync = () => {
      if (bar.classList.contains('hidden')) {
        shell.hidden = true;
        return;
      }
      shell.hidden = false;
      const max = bar.scrollWidth - bar.clientWidth;
      // 只差几像素时不值得为它加一整套三角+横滑 UI，让它自然铺满即可。
      const scrollable = max > 8;
      shell.classList.toggle('is-scrollable', scrollable);
      left.disabled = !scrollable || bar.scrollLeft <= 2;
      right.disabled = !scrollable || bar.scrollLeft >= max - 2;
    };
    bar.addEventListener('scroll', sync, { passive: true });
    // 触控板横滑走原生滚动；鼠标纵向滚轮落在分类条上时也转成横滑。
    bar.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = bar.scrollWidth - bar.clientWidth;
      if (max <= 8) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? bar.clientWidth : 1;
      const next = bar.scrollLeft + e.deltaY * unit;
      if ((next <= 0 && e.deltaY < 0) || (next >= max && e.deltaY > 0)) return;
      e.preventDefault();
      bar.scrollLeft = next;
    }, { passive: false });
    window.addEventListener('resize', sync);
    window.addEventListener('load', sync);
    if (typeof ResizeObserver === 'function') new ResizeObserver(sync).observe(bar);
    if (typeof MutationObserver === 'function') {
      new MutationObserver(sync).observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(sync).catch(() => {});
    }
    requestAnimationFrame(sync);
    setTimeout(sync, 300);
  });
})();

/** 内容切换（换书/换神话热点）时停止逐句朗读与自动推进。
 *  不停止的话，旧内容的播放会延续到新内容，表现为"换了内容还在念/还在动"。
 *  导览脚本未加载或未激活时 __guide 为空实现，调用无副作用。 */
function stopGuideIfAny() {
  try {
    if (window.__guide && typeof window.__guide.stopGuide === 'function') window.__guide.stopGuide();
  } catch (e) { /* 导览不可用不影响主流程 */ }
}

// ===== 全局加载动画 =====
let _glTimer = null;
function showLoader() {
  const el = document.getElementById('global-loader');
  if (!el) return;
  clearTimeout(_glTimer);
  _glTimer = setTimeout(() => el.classList.add('show'), 300);
}
function hideLoader() {
  const el = document.getElementById('global-loader');
  if (!el) return;
  clearTimeout(_glTimer);
  el.classList.remove('show');
}

const SECT_META = {
  rujia:   { name: "儒家", intro: "中国人的底层操作系统。从孔子开始，讲的是人和人怎么相处、怎么做人、怎么治国。", data: "rujia" },
  daojia:  { name: "道家", intro: "中国人的退路。老子讲「无为」，庄子讲「逍遥」——当儒家让你扛不动的时候，道家告诉你可以放下。", data: "daojia" },
  foxue:   { name: "佛学", intro: "从印度来，但在中国长成了自己的样子。禅宗更是中国特产——不立文字，直指人心。", data: "foxue" },
  zhuzi:   { name: "诸子", intro: "百家争鸣时期的各种「解决方案」：墨子兼爱非攻、韩非子法治、孙子兵法、纵横家合纵连横。", data: "zhuzi" },
  lixue:   { name: "理学心学", intro: "宋明知识分子把儒释道捏成一套。朱熹讲「存天理」，王阳明讲「致良知」。", data: "lixue" },
  // 专题：12 本专题典籍组成的独立书架；「全部」也合并这 12 本。
  // 卡片上的 tag 仍写具体主张；这些 name 只用于跨传统统计和详情归属。
  thread:  { name: "专题", intro: "按专题收录的 12 部典籍，覆盖先秦至近代的思想脉络。", data: "thread" },
  jingxue: { name: "经学", intro: "围绕《诗》《书》《礼》《易》《春秋》五经形成的学问，两汉时成为官学。", data: "thread" },
  suitang: { name: "隋唐佛学", intro: "隋唐时期中国人自己建立的天台、华严、唯识等佛教宗派。", data: "thread" },
  xuanxue: { name: "玄学", intro: "魏晋时期用老庄解释儒经的思想运动。", data: "thread" },
  daojiao: { name: "道教", intro: "把养生、炼丹、斋醮和宫观组织成一套制度。", data: "thread" },
  shixue:  { name: "实学", intro: "明末清初把学问转向制度、历史和民生的取向。", data: "thread" },
  xixue:   { name: "西学", intro: "晚明传入的几何、历法、地图与天主教知识。", data: "thread" },
  qimeng:  { name: "启蒙", intro: "清末以进化论、自由和国民教育推动变革的思想。", data: "thread" },
  puxue:   { name: "朴学", intro: "清代以训诂、考据整理经典和字义的学问。", data: "thread" },
  weixin:  { name: "维新", intro: "清末以今文经学为根据推动制度改革的运动。", data: "thread" },
  daotong: { name: "道统", intro: "中唐以儒家传承谱系回应佛老的思想路线。", data: "thread" },
  xinxue:  { name: "心学", intro: "南宋以后强调本心即理、向内用功的儒学传统。", data: "thread" },
  banruo:  { name: "般若", intro: "东晋以中观解释缘起性空的佛教传统。", data: "thread" },
  shiwen:  { name: "诗文", intro: "从先秦到明清的精选读本：63 位文人与 6 部作品集，每本选 3–7 篇代表作。诗词不是用来背的，是一个人在某个处境下写的一句话。", data: "shiwen" },
  gewu:    { name: "格物", intro: "中国人怎么理解和改造物质世界：从《考工记》到《天工开物》，工艺、医药、农算、地理、博物。", data: "gewu" },
  myth:    { name: "神话", intro: "古人怎么想象天地山川和幽冥世界：从《山海经》的九尾狐、精卫、刑天，看中国想象力的源头。", data: "myth" },
};

/** 当前流派由页面声明：<body data-sect="..."> 优先（诗词鉴赏锁定为诗文），
 *  否则取顶部流派条上标记 .active 的那一项（典籍长河的六派切换）。
 *  这样同一份 app.js 既能服务六派典籍长河，也能服务单派诗词鉴赏。 */
const initialSectBtn = document.querySelector('.sect-btn[data-s].active');
const initialSect = document.body.dataset.sect || (initialSectBtn && initialSectBtn.dataset.s) || "rujia";
let currentSect = initialSect;
// 默认页签由页面声明：格物致知以「门类源流」为首页，其余国学子页仍以格致/典籍长廊为首页。
const initialTab = document.querySelector(".tab.active");
let currentPage = (initialTab && initialTab.dataset.page) || "books";

/** 把当前页签告诉壳层：只有图鉴 tab 需要右上角“说明”开关，其他 tab 不占位。 */
function notifyHostPage() {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: "atlas:page", page: currentPage }, location.origin);
    }
  } catch (e) { /* 跨域或壳层未就绪，忽略 */ }
}
/* 壳层切回已装载的模块时会主动问一次（web/app.js 的 requestFramePage）。
   不答的话 pageTab 一直是空的，「说明」钮就消失，得再点一下内部页签才回来。 */
try {
  window.addEventListener("message", (event) => {
    if (event.origin !== location.origin) return;
    const data = event.data;
    if (!data || typeof data !== "object" || data.type !== "atlas:page:request") return;
    notifyHostPage();
  });
} catch (e) { /* 忽略 */ }
let currentEra = "all";
// 格物致知：门类仍是一级轴，这里只是页内「朝代」辅助筛选（八时段）。
let currentPeriod = "all";
// 体裁是主分类轴（诗/词/曲/赋/文/小说）。只在诗词鉴赏启用（卡片带 genres 字段），
// 典籍长河六派没有这一排。
let currentGenre = "all";
// 二级分类：人物 / 作品集。默认看人物——主线是诗人本身，总集与选集另置一条。
let currentShelf = "person";
let bookData = {};
// 各流派数据缓存：切回已看过的流派不再重发请求
const SECT_CACHE = {};
/**
 * 数据版本号：数据文件改动时统一递增，避免浏览器缓存旧分片。
 * 清单 index.json 与 books/*.json、artifacts/discourses/cases 分片共用同一个版本号。
 */
const DATA_VER = "v199";

/* 跨板块「延伸阅读」（二版 4.2）：内容详情底部读取人工校对的深链表。
   全站只加载一份；若首屏详情打开时尚未返回，挂载槽会等它到达后补画。 */
const RELATED_MOD_LABEL = {
  history: "帝王谱系",
  thought: "思想源流",
  shiwen: "诗文鉴赏",
  gewu: "格物致知",
  myth: "神话异志",
};
let RELATED_READING = null;
const RELATED_READING_READY = fetch("../../data/index/related-reading.json?v=r1")
  .then((r) => (r.ok ? r.json() : null))
  .then((j) => {
    RELATED_READING = (j && j.entries) || null;
    return RELATED_READING;
  })
  .catch(() => null);

function relatedReadingKeyFor(b) {
  const sect = (b && b._sect) || currentSect;
  if (!b || !b.id || !sect || sect === "all") return "";
  return `${sect}:${b.id}`;
}

function relatedReadingHref(href) {
  return typeof href === "string" && href.startsWith("?") ? "../index.html" + href : href;
}

function renderRelatedReadingBlock(key) {
  const items = RELATED_READING && RELATED_READING[key];
  if (!Array.isArray(items) || !items.length) return "";
  const target = (window.top && window.top !== window.self) ? ' target="_top"' : "";
  return `<section class="related-reading" id="related-reading" aria-label="延伸阅读">
    <div class="rr-head"><h4>延伸阅读</h4><span>同一人物、事件与典籍，换个板块接着读</span></div>
    <div class="rr-grid">${items.map((it) => `
      <a class="rr-card" data-mod="${esc(it.mod || "")}" href="${esc(relatedReadingHref(it.href))}"${target}>
        <span class="rr-mod">${esc(RELATED_MOD_LABEL[it.mod] || "")}</span>
        <b class="rr-title">${esc(it.title || "")}</b>
        <span class="rr-note">${esc(it.note || "")}</span>
        <span class="rr-arrow" aria-hidden="true">→</span>
      </a>`).join("")}</div>
  </section>`;
}

function mountRelatedReading(el, key) {
  const slot = el.querySelector("#related-reading-slot");
  if (!slot || !key) return;
  const paint = () => {
    const html = renderRelatedReadingBlock(key);
    if (html && el.contains(slot)) slot.outerHTML = html;
  };
  if (RELATED_READING) { paint(); return; }
  RELATED_READING_READY.then(paint);
}

/* 思想源流「典籍导读」（二版 3.2.4）：只挂在思想典籍详情页，不新增页签。
   数据放 data/index/thought-reading-guides.json，键为 <学派>:<典籍 id>（专题统一为 thread:<id>）；覆盖全部 39 部人物/专题档。 */
const THOUGHT_GUIDE_VER = "v3";
const THOUGHT_GUIDE_FIELDS = [
  ["composition", "成书与作者"],
  ["structure", "篇章结构"],
  ["editions", "版本与注本"],
  ["entry", "入门读法"],
  ["dialogue", "后世对话"],
];
let THOUGHT_GUIDES = null;
const THOUGHT_GUIDES_READY = fetch(`../../data/index/thought-reading-guides.json?v=${THOUGHT_GUIDE_VER}`)
  .then((r) => (r.ok ? r.json() : null))
  .then((j) => {
    THOUGHT_GUIDES = (j && j.entries) || null;
    return THOUGHT_GUIDES;
  })
  .catch(() => null);

function thoughtGuideKeyFor(b) {
  const sect = (b && b._sect) || currentSect;
  if (!b || !b.id || !sect || sect === "all") return "";
  const meta = SECT_META[sect];
  const keySect = sect === "thread" || (meta && meta.data === "thread") ? "thread" : sect;
  return `${keySect}:${b.id}`;
}

function renderThoughtGuideBlock(key) {
  const g = THOUGHT_GUIDES && THOUGHT_GUIDES[key];
  if (!g) return "";
  const items = THOUGHT_GUIDE_FIELDS
    .map(([field, label]) => g[field]
      ? `<div class="rg-item"><dt class="rg-label">${esc(label)}</dt><dd class="rg-text">${esc(g[field])}</dd></div>`
      : "")
    .join("");
  if (!items) return "";
  return `<section class="reading-guide" id="reading-guide" aria-label="典籍导读">
    <div class="rg-head"><h4>典籍导读</h4></div>
    <dl class="rg-grid">${items}</dl>
  </section>`;
}

function mountThoughtGuide(el, key) {
  const slot = el.querySelector("#thought-guide-slot");
  if (!slot || !key) return;
  const paint = () => {
    const html = renderThoughtGuideBlock(key);
    if (html && el.contains(slot)) slot.outerHTML = html;
  };
  if (THOUGHT_GUIDES) { paint(); return; }
  THOUGHT_GUIDES_READY.then(paint);
}

/* 思想源流「典籍长廊」的读法：按学派 / 按问题 / 按概念。
   三种读法共用同一批内容：按学派看宗派源流，按问题看跨学派的长期追问，
   按概念看一概念一原典及其后世演变。 */
const THREAD_VER = "v9";
let currentView = "school";        // school | thread | concept
let currentThread = "";            // 问题线 id
let threadData = null;             // data/index/thought-threads.json
const THREAD_SECT_CACHE = {};      // 问题线节点按需取书：sect -> index.json
let bookOpenSeq = 0;               // 打开详情的序号：切读法时作废尚未返回的首次加载
let threadOpenSeq = 0;             // 问题线默认首卡：切线程/切读法时作废尚未返回的自动打开

/* 思想源流「按概念」读法：30 个核心概念，一概念一原典、后世演变与站内互链。
   数据为 data/index/thought-concepts.json；与按学派、按问题并列，不单独占页签。 */
const CONCEPT_VER = "v2";
let conceptData = null;            // { meta, concepts }
let conceptLoadP = null;           // 并发去重
let conceptLoadFailed = false;
let currentConceptGroup = "all";
let currentConceptId = "";

/* 格物致知的内容层：「门类源流」。
   六条门类源流与六大门类一一对应（工艺营造 / 医药本草 / 农书 / 算历 / 地理博物 / 生活艺术），节点全部复用已有典籍详情。 */
const LINEAGE_VER = "v2";
let lineageData = null;
let lineageLoadP = null;
let lineageLoadFailed = false;

/* 神话异志的内容层：六段文类演进、母题索引与重点条目流变。
   只挂在「志怪典籍」首页，不新增页签；典籍正文与图鉴数据保持原结构。 */
const MYTH_HOME_VER = "v2";
let mythHomeData = null;
let mythHomeLoadP = null;
let mythHomeLoadFailed = false;
let mythMotifSelected = "hugui";
const MYTH_STAGE_COLORS = {
  shanggu: "#7d4a2f",
  zhiguai: "#4f6b63",
  tangxiaoshuo: "#8a6a2f",
  shenmo: "#a0442f",
  guihu: "#6a4c7c",
  wenren: "#3f6b7d",
};

/* 思想源流 / 诗文鉴赏「全部」总览首页：与格物、神话同一套首页形态（顶部分类条下的头像汇总卡 + 总览卡 + 各自源流），
   只并入原有默认态，不新增页签。导读数据分放 data/index/thought-home.json 与 data/shiwen/home.json。 */
const THOUGHT_HOME_VER = "v2";
let thoughtHomeData = null;
let thoughtHomeLoadP = null;
let thoughtHomeLoadFailed = false;
/* 思想源流二版 3.2.2「师承与论争」：六组关系图 + 短文，并入思想首页「学派源流」之后，不新增页签。 */
const THOUGHT_DEBATE_VER = "v1";
let thoughtDebateData = null;
let thoughtDebateLoadP = null;
let thoughtDebateLoadFailed = false;
let thoughtDebateSel = "";
/* 思想源流二版 3.2.5「诸子内部派别」：七家同处一场乱世的处境、主张与交锋，并入思想首页「学派源流」之后，不新增页签。 */
const THOUGHT_ZHUZI_VER = "v1";
let thoughtZhuziData = null;
let thoughtZhuziLoadP = null;
let thoughtZhuziLoadFailed = false;
let thoughtZhuziSel = "";
const SHIWEN_HOME_VER = "v3";
let shiwenHomeData = null;
let shiwenHomeLoadP = null;
let shiwenHomeLoadFailed = false;
/* 诗文鉴赏 3.3.5「诗体线 + 主题线」：独立数据文件，避免动到 home.json 的六卷头像/导读口径。 */
const SHIWEN_PATHS_VER = "v2";
let shiwenPathsData = null;
let shiwenPathsLoadP = null;
let shiwenPathsLoadFailed = false;
let shiwenPathMode = "form";
let shiwenFormSel = "";
let shiwenThemeSel = "";

// Leaflet 按需加载：默认页是典籍长廊，不需要 144KB 地图库；
// 只有用户第一次切到「智慧舆图/诗路舆图」标签时才注入 leaflet.css + leaflet.js。
let _leafletLoading = null;
function ensureLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (_leafletLoading) return _leafletLoading;
  _leafletLoading = new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'vendor/leaflet.css';
    document.head.appendChild(css);
    const pre = document.createElement('link');
    pre.rel = 'preconnect';
    pre.href = 'https://tile.openstreetmap.org';
    document.head.appendChild(pre);
    const s = document.createElement('script');
    s.src = 'vendor/leaflet.js';
    s.onload = () => resolve(window.L);
    s.onerror = () => { _leafletLoading = null; reject(new Error('地图组件加载失败')); };
    document.body.appendChild(s);
  });
  return _leafletLoading;
}

let map = null;
// 图层句柄：按类型分组，切换流派时只清这些，不动底图
// events 存放「百家纪事」点选后落在地图上的那一枚古地名标记（同时只保留一枚）
const mapLayers = { places: [], routes: [], routeLabels: [], events: [] };
// 路线分组：每条路线一个 { line, marks[] }，默认隐藏，点按钮才显示
let routeLayerGroups = [];
// 路线动画定时器（切换流派/收起路线时统一清理）
let routeTimers = [];
// 当前展开的路线序号（null = 不展开）
let activeRoute = null;
// 神话舆图首访提示：先自动预览首站完整卡片 2.5 秒，再让卡片缩进对应红点，
// 最后给全部热点一次单轮脉冲。只在本次会话第一次进入神话舆图时提示；
// 用户点任何热点后不再自动收起。
const MYTH_HINT_KEY = "dsh-myth-map-hint-v2";
const MYTH_HINT_MS = 2500;
let schAutoCloseTimer = null;
let mythPulseTimer = null;
let mythTapHintTimer = null;
let mythPulseSeq = 0;
// 「路线演绎」浮层：触发器与面板的引用（面板浮在内容上，点一条即切换并收起）
let routePanelEl = null;
let routeDirEl = null;
let routeModeEl = null;
// 诗路站点层（仅诗词鉴赏）：13 条诗路的落脚点去重后铺成一层「驿站」，
// 底网是极淡的诗路虚线；诗词图只有五六处故里，整幅晕渲显得空，
// 这一层补的是诗路本身的落脚点，不是补白。
let poemStationGroup = null;
let poemStationCount = 0;
let poemStationsOn = true;
// 站点「点 + 站名」：站名在 914×540 的国家尺度上不可能 46 个全排开，
// 按重要度做一次屏幕坐标避让；放不下的只留点，悬停仍出全名与经过的诗路。
let poemStationMarks = [];
let poemStationReflow = null;
let poemStationTimer = null;

// 地名点位开关（与主站「地名 N 处」同一语义）：关掉整层撤回，图例两项随之下线。
// 默认开，切流派/重绘都保留用户的选择。
let gxPlacesOn = true;
// 合并后的地名数量（12km 内同城/同山只算一处），按钮上显示这个数，不拿原始记录数充数
let gxPlaceGroupCount = 0;
// 地名索引按需加载：只在真的点开一张地名卡时请求，首屏不多拉 100KB
let GX_PLACE_IDX = null;
const GX_MODULE_CN = {
  emperors: "帝王", shiwen: "诗文", rujia: "儒家", daojia: "道家",
  foxue: "佛学", lixue: "理学", zhuzi: "诸子", story: "地名",
};

/** 地名分类：书院寺观 vs 圣贤故里（决定圆点颜色，对应图例两项） */
function placeKind(name) {
  return /寺|观|庵|祠|院|书院|精舍|草堂|禅|庙|宫/.test(name) ? "site" : "place";
}

/** 诗路站名避让：按「经此诗路条数 → 名地权重 → 路线顺序」排优先级，
 *  在屏幕坐标里逐个尝试摆放；与已放标签相交或越出图廓的，只留点，
 *  悬停时 CSS 再把名字浮出来。缩放/平移后由 scheduleStationLabels 重排。 */
function refreshStationLabels() {
  if (!map || typeof map.getContainer !== "function") return;
  if (!poemStationGroup || !map.hasLayer(poemStationGroup)) return;
  const container = map.getContainer();
  const frame = container.getBoundingClientRect();
  const size = map.getSize();
  const zoom = map.getZoom();
  // 国家尺度只留最要紧的十几个名字，放大到 6 级（这张晕渲图的上限）再放到 24 个，
  // 避免 46 个标签糊成一片；再多的靠悬停补
  const cap = zoom >= 6 ? 24 : 14;
  const placed = [];
  let shown = 0;
  // 故里/寺观的大字也是障碍物：站名不压「江油·李白故里」这类主线标签
  container.querySelectorAll(".map-place-inner").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 2 && r.height > 2) {
      placed.push({ left: r.left - 3, right: r.right + 3, top: r.top - 2, bottom: r.bottom + 2 });
    }
  });
  // 右上题签也是障碍物，站名不钻到它后面；说明开关把它隐藏时不再占位。
  const noteEl = document.getElementById("poem-map-note");
  if (noteEl && !noteEl.classList.contains("hidden") && getComputedStyle(noteEl).display !== "none") {
    const r = noteEl.getBoundingClientRect();
    placed.push({ left: r.left - 3, right: r.right + 3, top: r.top - 2, bottom: r.bottom + 2 });
  }
  poemStationMarks
    .slice()
    .sort((a, b) => b.priority - a.priority)
    .forEach((it) => {
      const el = it.marker.getElement && it.marker.getElement();
      if (!el) return;
      const mark = el.querySelector(".station-mark");
      const label = el.querySelector("b");
      if (!mark || !label) return;
      const pt = map.latLngToContainerPoint(it.marker.getLatLng());
      mark.classList.toggle("flip", pt.x > size.x - 118);
      label.classList.remove("is-muted");
      const r = label.getBoundingClientRect();
      const inside = r.left >= frame.left + 4 && r.right <= frame.right - 4
        && r.top >= frame.top + 4 && r.bottom <= frame.bottom - 4;
      const hit = placed.some((p) => !(r.right + 3 < p.left || r.left - 3 > p.right
        || r.bottom + 2 < p.top || r.top - 2 > p.bottom));
      if (!inside || hit || shown >= cap) { label.classList.add("is-muted"); return; }
      placed.push(r);
      shown += 1;
    });
  return shown;
}

function scheduleStationLabels() {
  if (poemStationTimer) clearTimeout(poemStationTimer);
  poemStationTimer = setTimeout(() => {
    refreshStationLabels();
    poemStationTimer = null;
  }, 90);
}

/** 诗路图右上角的题签：说明点与站名的关系，站点层关掉就一起收起 */
function syncPoemMapNote() {
  const note = document.getElementById("poem-map-note");
  if (!note) return;
  const show = currentSect === "shiwen" && poemStationsOn && poemStationCount > 0
    && activeRoute === null && !!poemStationGroup && map.hasLayer(poemStationGroup);
  note.classList.toggle("hidden", !show);
}

/** 转义：地名与 note 来自数据文件，插进 popup 前统一处理 */
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** 卷次显示压缩：只改「卷」后的中文数字，不动原文与检索字段。
 *  「大木作·卷四-五」→「大木作·卷4-5」，「农器·卷二十二-二十八」→「农器·卷22-28」。
 */
const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNITS = { 十: 10, 百: 100, 千: 1000 };
function cnVolumeNumber(text) {
  let total = 0;
  let digit = 0;
  for (const ch of String(text || "")) {
    if (ch in CN_DIGITS) {
      digit = CN_DIGITS[ch];
      continue;
    }
    const unit = CN_UNITS[ch];
    if (!unit) return null;
    total += (digit || 1) * unit;
    digit = 0;
  }
  return total + digit;
}
function compactVolumeLabel(text) {
  return String(text == null ? "" : text).replace(
    /卷([零〇一二三四五六七八九十百千]+)(?:\s*([-—–~至])\s*([零〇一二三四五六七八九十百千]+))?/g,
    (whole, start, sep, end) => {
      const first = cnVolumeNumber(start);
      if (first == null) return whole;
      if (!sep) return `卷${first}`;
      const last = cnVolumeNumber(end);
      if (last == null) return whole;
      return `卷${first}-${last}`;
    },
  );
}

/** 地名归一：只取「·」前的主名，去「今」字、括注与府/郡/州/县/路/卫/所后缀。
 *  国学地点常写成「曲阜 · 阙里」「洛阳 · 周王城」，索引里登记的是「曲阜」「洛阳」；
 *  先按全名查，查不到再退回主名，避免把一座城的胜迹错配到另一座城。 */
function gxNormPlaceName(s) {
  let t = String(s == null ? "" : s).trim().replace(/^今/, "").replace(/（[^）]*）|\([^)]*\)/g, "");
  for (let i = 0; i < 2; i++) t = t.replace(/(府|郡|州|县|路|道|卫|所)$/, "");
  return t;
}
function gxPlaceQueryNames(s) {
  const full = gxNormPlaceName(s);
  const main = gxNormPlaceName(String(s == null ? "" : s).split(/[·・]/)[0]);
  return [...new Set([full, main].filter(Boolean))];
}
/** 年份：索引里的 y 可能是 -522，也可能因旧构建脚本留下「前522」「前6世纪」。
 *  只认完整的年数字，世纪、约数一律不猜，宁可这条不上时间串。 */
function gxRecordYear(x) {
  const raw = x && x.y;
  if (Number.isFinite(Number(raw)) && String(raw).trim() !== "") return Number(raw);
  const t = String(raw == null ? "" : raw).trim();
  let m = t.match(/^前(\d{1,4})年?$/);
  if (m) return -Number(m[1]);
  m = String((x && x.o) || "").match(/^前(\d{1,4})\s*年/);
  if (m) return -Number(m[1]);
  m = String((x && x.o) || "").match(/^(\d{3,4})\s*年/);
  if (m) return Number(m[1]);
  return null;
}
function loadGxPlaceIndex() {
  if (GX_PLACE_IDX) return Promise.resolve(GX_PLACE_IDX);
  return fetch(`../../data/places/index.json?v=${DATA_VER}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((o) => (GX_PLACE_IDX = o))
    .catch(() => null);
}
function gxFindPlacesIn(name) {
  const idx = GX_PLACE_IDX;
  if (!idx) return [];
  const wants = gxPlaceQueryNames(name);
  if (!wants.length) return [];
  const out = [];
  for (const p of idx.places || []) {
    const keys = [p.n, p.mo].concat(p.nm || []).filter(Boolean).map(gxNormPlaceName);
    if (wants.some((w) => keys.includes(w))) out.push(p);
  }
  return out.sort((a, b) => b.c - a.c);
}
/** 地名卡末尾「同地记载」：优先按系年排时间串；没有系年的，退回按板块列同地条目，
 *  不硬写「千年」也不留一块空白。少于两条就不占版面。 */
function fillGxPlaceHistory(el, name) {
  if (!el) return;
  const fill = () => {
    if (!el.isConnected) return;
    const hits = gxFindPlacesIn(name);
    if (!hits.length) return;
    const h = hits[0];
    const recs = (h.r || []).map((x) => ({ ...x, _y: gxRecordYear(x) }));
    // 记录里的 o 是 40 字摘要，常以「前497 年，」开头；年份已经在左侧单独排，
    // 正文再带一遍会读成「前497 · 前497 年」。这里去掉行首纪年，并给摘要收口。
    const label = (x) => {
      if (x.n) return String(x.n).length > 24 ? `${String(x.n).slice(0, 24)}…` : String(x.n);
      let s = String(x.o || "").replace(/^前?\d{1,4}\s*年[，,、]?\s*/, "").trim();
      return s.length > 30 ? `${s.slice(0, 30)}…` : s;
    };
    const timed = recs.filter((x) => Number.isFinite(x._y))
      .sort((a, b) => a._y - b._y).slice(0, 8);
    if (timed.length >= 2) {
      const untimed = recs.filter((x) => !Number.isFinite(x._y));
      const room = Math.max(0, 8 - timed.length);
      const extras = untimed.filter((x) => x.n).slice(0, room);
      const rows = timed.map((x) => {
        const tag = GX_MODULE_CN[x.m] || (x.d ? String(x.d) : "");
        return `<span class="yp-year">${x._y < 0 ? `前${-x._y}` : x._y}</span> ${tag ? `${esc(tag)}·` : ""}${esc(label(x))}`;
      }).concat(extras.map((x) => {
        const tag = GX_MODULE_CN[x.m] || (x.d ? String(x.d) : "");
        // 无系年条目里有一类是「鲁 · 曲阜」这种地名别名，不是事件名；
        // 这种时候用原文里的故事，别把地名再抄一遍。
        let text = label(x);
        if (!x.n || /·/.test(x.n)) {
          const s = String(x.o || x.n || "").replace(/^前?\d{1,4}\s*年[，,、]?\s*/, "").trim();
          text = s.length > 30 ? `${s.slice(0, 30)}…` : s;
        }
        return `<span class="yp-year">—</span> ${tag ? `${esc(tag)}·` : ""}${esc(text)}`;
      })).join("<br>");
      const hidden = recs.length - timed.length - extras.length;
      const more = hidden > 0
        ? `<br><span class="yp-more">另有 ${hidden} 条${untimed.length > extras.length ? `（含 ${untimed.length - extras.length} 条无系年）` : ""}</span>` : "";
      el.innerHTML = `<p class="popup-place-alias"><b>同地记载</b>　${h.c} 条，其中 ${recs.filter((x) => Number.isFinite(x._y)).length} 条有系年</p>`
        + `<div class="popup-place-rows">${rows}${more}</div>`;
    } else {
      const list = recs.filter((x) => x.n || x.o).slice(0, 6);
      if (list.length < 2) return;
      const rows = list.map((x) => {
        const tag = GX_MODULE_CN[x.m] || (x.d ? String(x.d) : "");
        return `${tag ? `<b>${esc(tag)}</b>　` : ""}${esc(label(x))}`;
      }).join("<br>");
      el.innerHTML = `<p class="popup-place-alias"><b>同地记载</b>　${h.c} 条</p>`
        + `<div class="popup-place-rows">${rows}${h.c > list.length ? `<br><span class="yp-more">另有 ${h.c - list.length} 条</span>` : ""}</div>`;
    }
    el.classList.remove("hidden");
  };
  if (GX_PLACE_IDX) { fill(); return; }
  loadGxPlaceIndex().then(fill);
}
/** 地名卡：与主站「一地千年」同形，点圆点出纸卡，正文是此地来历，
 *  末尾按需补同地记载。合并点把同城几处胜迹并列，避免一张卡只认第一处。 */
function showGxPlacePopup(group) {
  const pop = $("#map-popup");
  if (!pop || !group || !group.items || !group.items.length) return;
  const main = group.items[0];
  pop.classList.remove("hidden");
  const body = group.items.length > 1
    ? `<p class="note">此处有 ${group.items.length} 处胜迹：</p><ul class="place-group-list">${
      group.items.map((it) => `<li><b>${esc(it.name)}</b>${it.note ? `<span>${esc(it.note)}</span>` : ""}</li>`).join("")
    }</ul>`
    : (main.note ? `<p class="note">${esc(main.note)}</p>` : "");
  pop.innerHTML = `<button class="close" aria-label="关闭">✕</button>
    <h4>${esc(main.name)}</h4>${body}<div class="popup-place-his hidden"></div>`;
  pop.querySelector(".close").addEventListener("click", () => pop.classList.add("hidden"));
  fillGxPlaceHistory(pop.querySelector(".popup-place-his"), main.name);
}

/**
 * 神话舆图的正文排版：把「原文」与「译文」分层。
 *
 * 数据里译文有两种写法，都塞在同一段行文里：
 *   - 路线站点：   「《庄子·逍遥游》：『…』（译文：在遥远的姑射山上…）神凝则物不疵疠…」
 *   - 热点详情：   「《海外北经》：『…』<span class='tr'>译文：一目国在它的东边…</span>」
 * 同字号、同颜色、同一行连着排，读者分不清哪句是庄子、哪句是白话（用户 2026-11-21 截图指出）。
 *
 * 这里不改编数据 —— 只把译文在渲染层拆成独立块：
 *   原文各归其段（.myth-orig），译文统一成米色底 + 朱红「译」印的块（.myth-tr）。
 * 译文中若再出现括号（如「（今河南）」），按括号深度配对，不会被提前截断。
 * 数据不动的好处：MCP 与讲解员取到的仍是完整原串，搜索分片也不用重建。
 */
function fmtMythBody(raw) {
  if (!raw) return "";
  const src = String(raw);
  // 没有译文标记的段落原样输出（思想源流的圣贤路线、部分异国条目都没有译文，
  // 不能因为换了个排版把它们的字号行高也一起改掉）
  if (!/译文/.test(src)) return `<span class="myth-plain">${esc(src)}</span>`;
  // 先把 <span class='tr'>译文：…</span> 归一成「（译文：…）」，后面只走一套解析
  const text = src.replace(
    /<span\s+class=['"]tr['"]>([\s\S]*?)<\/span>/gi,
    (m, body) => "（译文：" + String(body).replace(/^\s*译文[：:]\s*/, "") + "）"
  );
  const OPEN = "（译文：";
  const parts = [];
  const pushOrig = (s) => { if (s && s.trim()) parts.push(`<p class="myth-orig">${esc(s)}</p>`); };
  let i = 0;
  while (i < text.length) {
    const at = text.indexOf(OPEN, i);
    if (at < 0) { pushOrig(text.slice(i)); break; }
    pushOrig(text.slice(i, at));
    // 从「（译文：」起按括号深度找配对的「）」——译文内部允许再嵌括号
    let depth = 0;
    let end = -1;
    for (let k = at; k < text.length; k++) {
      const ch = text[k];
      if (ch === "（") depth += 1;
      else if (ch === "）") { depth -= 1; if (depth === 0) { end = k; break; } }
    }
    if (end < 0) { pushOrig(text.slice(at)); break; }   // 括号没配平：原样吐回去，不吞内容
    const body = text.slice(at + OPEN.length, end).trim();
    if (body) parts.push(`<div class="myth-tr"><i class="tr-mark">译</i><span class="tr-body">${esc(body)}</span></div>`);
    i = end + 1;
  }
  return parts.join("");
}

/** 清空本模块添加的图层（保留底图瓦片） */
function clearMapLayers() {
  routeTimers.forEach((t) => clearTimeout(t));
  routeTimers = [];
  for (const k of Object.keys(mapLayers)) {
    mapLayers[k].forEach((l) => map.removeLayer(l));
    mapLayers[k] = [];
  }
  routeLayerGroups.forEach((g) => {
    map.removeLayer(g.line);
    g.marks.forEach((m) => map.removeLayer(m));
  });
  routeLayerGroups = [];
  if (poemStationGroup) { map.removeLayer(poemStationGroup); poemStationGroup = null; poemStationCount = 0; }
}

const $ = (sel) => document.querySelector(sel);

async function loadSect(sect) {
  showLoader();
  try {
  currentSect = sect;
  currentEra = "all";
  currentGenre = "all";
  currentShelf = "person";
  document.querySelectorAll(".sect-btn").forEach(b => b.classList.toggle("active", b.dataset.s === sect));

  // "全部"视图：加载六个书架（五派 + 专题）的数据并合并。
  // 公案与探案也必须一并合并——此前只合并了 books，把 cases/quiz/discourses 留空，
  // 而「全部」是默认视图，于是首屏进公案/探案页永远显示「整理中」，
  // 用户必须手动切到某个具体流派才看得到内容。
  if (sect === 'all') {
    if (SECT_CACHE['all']) {
      bookData = SECT_CACHE['all'];
      renderSect();
      return;
    }
    const sects = ['rujia','daojia','foxue','zhuzi','lixue','thread'];
    const allBooks = [];
    const allCases = [];
    const allQuiz = [];
    const allDiscourses = [];
    const allCats = [];
    const allPlaces = [];
    const allRoutes = [];
    const allEvents = [];
    const seenCat = new Set();
    const seenPlace = new Map();
    // 地名的去重键：取「·」后的最后一段当站点名（去掉「邹城 ·」「登封·」这类行政前缀），
    // 再配上两位小数的坐标（约 1km）。同站点名 + 同坐标才算重复：
    // 只按全名比会漏掉「邹城 · 孟庙 / 邹城·孟庙」这种空格写法差异，
    // 只按坐标比又会把「洛阳·周王城 / 洛阳·二程故里」这类同城不同古迹误并。
    const placeKey = (p) => {
      const site = String(p.name || '').split(/[·・]/).pop().replace(/\s+/g, '');
      const lat = Number(p.lat), lng = Number(p.lng);
      return `${site}@${Number.isFinite(lat) ? lat.toFixed(2) : '?'},${Number.isFinite(lng) ? lng.toFixed(2) : '?'}`;
    };
    for (const s of sects) {
      try {
        const meta = SECT_META[s];
        const r = await fetch(`../../data/${meta.data}/index.json?v=${DATA_VER}`);
        if (r.ok) {
          const d = await r.json();
          const books = d.books || [];
          books.forEach(b => { b._sect = s; b._sectName = meta.name; });
          allBooks.push(...books);
          // 打上流派标记，卡片上能看出这条公案/探案属于哪一派
          (Array.isArray(d.cases) ? d.cases : []).forEach(c => { c._sect = s; c._sectName = meta.name; });
          (Array.isArray(d.quiz) ? d.quiz : []).forEach(q => { q._sect = s; q._sectName = meta.name; });
          (Array.isArray(d.discourses) ? d.discourses : []).forEach(x => { x._sect = s; x._sectName = meta.name; });
          allCases.push(...(Array.isArray(d.cases) ? d.cases : []));
          allQuiz.push(...(Array.isArray(d.quiz) ? d.quiz : []));
          allDiscourses.push(...(Array.isArray(d.discourses) ? d.discourses : []));
          // categories 决定公案分组标签，各流派的分类按并集合并
          for (const c of (Array.isArray(d.categories) ? d.categories : [])) {
            if (!seenCat.has(c.id)) { seenCat.add(c.id); allCats.push(c); }
          }
          // 古今地名与路线：此前「全部」下一律留空，导致智慧舆图在默认视图里既没点也没线。
          // 地名按 placeKey 去重（同站点名 + 同坐标），重复时保留注释更全的那一份，
          // 免得「洛阳 · 周王城」这种被两派同时写到的地点丢掉另一派的说法。
          (Array.isArray(d.places) ? d.places : []).forEach((p) => {
            if (!p || !p.name) return;
            const key = placeKey(p);
            const hit = seenPlace.get(key);
            if (hit) {
              if (String(p.note || '').length > String(hit.note || '').length) hit.note = p.note;
              return;
            }
            const rec = { ...p, _sect: s, _sectName: meta.name };
            seenPlace.set(key, rec);
            allPlaces.push(rec);
          });
          (Array.isArray(d.routes) ? d.routes : []).forEach((r) => {
            if (!r || !r.name) return;
            allRoutes.push({ ...r, _sect: s, _sectName: meta.name });
          });
          (Array.isArray(d.events) ? d.events : []).forEach((e) => {
            if (!e || !e.id) return;
            allEvents.push({ ...e, _sect: s, _sectName: meta.name });
          });
        }
      } catch(e) { /* 跳过该流派，不影响其余 */ }
    }
    bookData = { books: allBooks, cases: allCases, quiz: allQuiz, discourses: allDiscourses, categories: allCats, places: allPlaces, routes: allRoutes, events: allEvents };
    SECT_CACHE['all'] = bookData;
    renderSect();
    return;
  }

  const meta = SECT_META[sect];
  // 已加载过的流派直接复用：切回不再重发请求（数据只读，切流派不修改）
  if (SECT_CACHE[sect]) {
    bookData = SECT_CACHE[sect];
    renderSect();
    return;
  }
  try {
    // 数据路径必须用相对路径：本页面在 web/guoxue/ 下，../../data/ 指向仓库 data/。
    // 若写成绝对路径 /data/，本地 serve.mjs 能命中，但部署到 GitHub Pages 子目录
    // （如 /chinese-history-atlas/web/guoxue/）时会解析到域名根，必然 404。
    const r = await fetch(`../../data/${meta.data}/index.json?v=${DATA_VER}`);
    bookData = await r.json();
    SECT_CACHE[sect] = bookData;
  } catch (e) {
    bookData = { books: [], cases: [], places: [], routes: [], quiz: [] };
  }
  renderSect();
  } finally {
    hideLoader();
  }
}

/**
 * 按需加载（数据基座）。
 * 数据已由"单体 index.json"演进为"清单 + 分片"：
 *   - index.json 只放书籍卡片字段与各分区指针（{src, count, byGroup}）
 *   - books/<id>.json 单本书详情，点开卡片时才加载
 *   - artifacts.json / discourses.json / cases.json 分区分片，切到对应 tab 时才加载
 * 其余六流派仍是内联单体，下面的判断用"数组=已就绪、{src}=待加载"两种形态兼容。
 */
function sectDataUrl(rel, book) {
  let dataDir;
  // 问题线是跨学派的：节点可能来自道家/佛学，而当前流派条仍停在儒家。
  // 只要书对象带着 _sect，就按它自己的流派取分片，不能跟着顶部选中项走。
  if (book && book._sect) {
    dataDir = SECT_META[book._sect].data;
  } else {
    dataDir = SECT_META[currentSect].data;
  }
  const sep = rel.includes("?") ? "&" : "?";
  return `../../data/${dataDir}/${rel}${sep}v=${DATA_VER}`;
}

/** 加载某个分区分片（artifacts/discourses/cases）。已加载或本就内联则直接返回。 */
async function ensureSection(name) {
  const v = bookData[name];
  if (Array.isArray(v)) return v;
  if (v && v.src) {
    if (!v.__p) {
      v.__p = fetch(sectDataUrl(v.src))
        .then((r) => {
          if (!r.ok) throw new Error(`加载 ${v.src} 失败 (${r.status})`);
          return r.json();
        })
        .then((arr) => { bookData[name] = arr; return arr; })
        .catch((err) => { v.__p = null; throw err; });
    }
    return v.__p;
  }
  return [];
}

/** 加载某本书的详情分片（intro/core/chapters/extras/funFacts/outline 等）。 */
async function ensureBookDetail(book) {
  if (!book || !book.src || book.__loaded) return book;
  if (!book.__p) {
    book.__p = fetch(sectDataUrl(book.src, book))
      .then((r) => {
        if (!r.ok) throw new Error(`加载 ${book.src} 失败 (${r.status})`);
        return r.json();
      })
      .then((detail) => {
        Object.assign(book, detail);
        book.__loaded = true;
        return book;
      })
      .catch((err) => { book.__p = null; throw err; });
  }
  return book.__p;
}

/* ---------- 读法切换：按学派 / 按问题 ----------
   问题线是索引层，不是新的人物档：已有节点只存 bookId + sect，
   点击时按需取对应流派的书卡，再走原来的 openBook()。 */

/** 三种读法共用一个典籍长廊：只切换条与内容区，不复制详情逻辑。 */
function syncBookView() {
  const viewBar = $("#view-switch");
  if (!viewBar) return;                 // 其它三个页面没有读法切换
  const onBooks = currentPage === "books";
  const thread = onBooks && currentView === "thread";
  const concept = onBooks && currentView === "concept";
  // 读法只属于「典籍长廊」；公案/舆图/探问页不显示这条，顶部只留学派条。
  viewBar.classList.toggle("hidden", !onBooks);
  const sectBar = $("#sect-switch");
  const threadBar = $("#thread-switch");
  const conceptBar = $("#concept-switch");
  const booksRail = $("#books-scroll");
  const threadRail = $("#thread-scroll");
  const conceptView = $("#concept-view");
  if (sectBar) sectBar.classList.toggle("hidden", thread || concept);
  if (threadBar) threadBar.classList.toggle("hidden", !thread);
  if (conceptBar) conceptBar.classList.toggle("hidden", !concept);
  if (booksRail) booksRail.classList.toggle("hidden", thread || concept);
  if (threadRail) threadRail.classList.toggle("hidden", !thread);
  if (conceptView) conceptView.classList.toggle("hidden", !concept);
  viewBar.dataset.view = currentView;
  viewBar.querySelectorAll(".view-btn").forEach((b) => {
    const on = b.dataset.view === currentView;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  // 思想首页只在「按学派 + 全部」出现；切到按问题 / 按概念时同步收起首页，
  // 不能等下一次 renderSect，否则首页会与问题线 / 概念视图上下同时显示。
  syncThoughtHomeView();
}

async function setBookView(view) {
  if (view !== "school" && view !== "thread" && view !== "concept") return;
  // 读法切换只属于「典籍长廊」：在其它页签点它，先回到长廊。
  if (currentPage !== "books") {
    const tab = document.querySelector('.tab[data-page="books"]');
    if (tab) tab.click();
  }
  if (view === currentView) return;
  bookOpenSeq++;                    // 作废还在路上的首屏详情加载，避免它稍后把详情重新弹出来
  threadOpenSeq++;                  // 作废还没返回的问题线首卡自动打开
  const detail = $("#book-detail");
  if (detail) detail.classList.add("hidden");
  if (view === "thread") {
    currentView = "thread";
    syncBookView();
    // 等一帧让 .sect-shell 从 hidden 恢复，否则首次按问题读法时条宽还是 0，
    // 选中项会停在最左；手机端条子若溢出，选中项还会被挡在屏幕外。
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await ensureThreadData();
    renderThreadSwitch();
    renderThreadView();
    return;
  }
  if (view === "concept") {
    currentView = "concept";
    syncBookView();
    // 同理，等概念分类条的容器从 hidden 恢复后再渲染与量宽。
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await renderConcepts();
    return;
  }
  currentView = "school";
  syncBookView();
  renderSect();
}

async function ensureThreadData() {
  if (threadData) return threadData;
  try {
    const r = await fetch(`../../data/index/thought-threads.json?v=${THREAD_VER}`);
    if (!r.ok) throw new Error(`问题线加载失败 (${r.status})`);
    threadData = await r.json();
  } catch (e) {
    threadData = null;
  }
  return threadData;
}

/** 第二行：六条问题线。沿用 .sect-btn 的观感；副标题只给本数，待补数量放在头部与卡片里。 */
function renderThreadSwitch() {
  const bar = $("#thread-switch");
  if (!bar) return;
  if (!threadData || !Array.isArray(threadData.threads) || !threadData.threads.length) {
    bar.innerHTML = `<span class="thread-loading">问题线加载中…</span>`;
    return;
  }
  const threads = threadData.threads;
  if (!currentThread || !threads.some((t) => t.id === currentThread)) currentThread = threads[0].id;
  bar.innerHTML = threads.map((t) => {
    const nodes = Array.isArray(t.nodes) ? t.nodes : [];
    const have = nodes.filter((n) => !n.gap).length;
    const active = currentThread === t.id;
    return `<button class="sect-btn${active ? " active" : ""}" data-thread="${esc(t.id)}" role="tab" aria-selected="${active}">`
      + `<span class="sect-main">${esc(t.label || t.id)}</span>`
      + `<span class="sect-sub">${have} 本</span></button>`;
  }).join("") + `<span class="thread-pad" aria-hidden="true"></span>`;
  bar.querySelectorAll(".sect-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.thread;
      if (currentThread === id) return;
      currentThread = id;
      renderThreadSwitch();
      renderThreadView();
      scrollThreadToTop();
    });
  });
  // 选中项居中：手机端六条问题线放不下时，点了「晚清」不能让它停在屏幕外。
  requestAnimationFrame(() => {
    let tries = 0;
    const settle = () => {
      if (currentView !== "thread") return;
      if (!bar.clientWidth) {
        if (tries++ < 6) setTimeout(settle, 60);
        return;
      }
      fitThreadPad(bar);
      centerThreadBtn(bar.querySelector(".sect-btn.active"));
    };
    settle();
  });
  // 首屏从 hidden 恢复时，条宽与按钮布局可能晚一帧才稳定；再兜一次，
  // 若字号/数据变化导致溢出，选中项不会停在条子最右端。
  setTimeout(() => {
    if (currentView !== "thread") return;
    fitThreadPad(bar);
    centerThreadBtn(bar.querySelector(".sect-btn.active"));
  }, 420);
}

/** 末尾垫片：只有真的溢出时才撑开半条宽，最后一条也能滚到正中。 */
function fitThreadPad(bar) {
  const pad = bar.querySelector(".thread-pad");
  if (!pad || !bar.clientWidth) return;
  const btns = Array.from(bar.querySelectorAll(".sect-btn"));
  const content = btns.reduce((sum, b) => sum + b.getBoundingClientRect().width, 0);
  const need = content > bar.clientWidth + 4;
  pad.style.flexBasis = need ? Math.round(bar.clientWidth / 2) + "px" : "0px";
}

/** 把问题线切换条的选中按钮滚到条子正中（夹到可滚动范围内）。 */
function centerThreadBtn(btn) {
  const bar = $("#thread-switch");
  if (!bar || !btn) return;
  const br = bar.getBoundingClientRect();
  const r = btn.getBoundingClientRect();
  const target = bar.scrollLeft + (r.left - br.left) - (bar.clientWidth - r.width) / 2;
  const max = bar.scrollWidth - bar.clientWidth;
  if (max <= 0) return;
  bar.scrollTo({ left: Math.max(0, Math.min(target, max)), behavior: "smooth" });
}

function scrollThreadToTop() {
  const rail = $("#thread-scroll");
  if (rail) rail.scrollTo({ left: 0, behavior: "smooth" });
}

/** 让选中的问题线卡片停在轨道正中；首尾只能贴边，不强求越界居中。 */
function centerThreadCard(card, behavior = "smooth") {
  if (!card) return;
  const rail = card.closest(".thread-rail");
  if (!rail) return;
  const max = rail.scrollWidth - rail.clientWidth;
  if (max <= 1) return;
  const railLeft = rail.getBoundingClientRect().left;
  const cardLeft = card.getBoundingClientRect().left;
  const target = rail.scrollLeft + (cardLeft - railLeft) - (rail.clientWidth - card.offsetWidth) / 2;
  rail.scrollTo({ left: Math.max(0, Math.min(max, target)), behavior });
}

/** 竖向滚轮落在横向卡片轨上时，把滚轮转成横滑；到两端后交还页面滚动。 */
function wireThreadRailWheel(rail) {
  if (!rail || rail.dataset.wheelBound === "1") return;
  rail.dataset.wheelBound = "1";
  rail.addEventListener("wheel", (e) => {
    if (e.ctrlKey) return;
    const max = rail.scrollWidth - rail.clientWidth;
    if (max <= 1) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rail.clientHeight : 1;
    const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
    if (!delta) return;
    const atStart = rail.scrollLeft <= 0 && delta < 0;
    const atEnd = rail.scrollLeft >= max - 1 && delta > 0;
    if (atStart || atEnd) return;   // 让页面继续滚，不在轨道两端把用户困住
    e.preventDefault();
    rail.scrollLeft = Math.max(0, Math.min(max, rail.scrollLeft + delta));
  }, { passive: false });
}

/** 问题线主视图：一条问题 → 一串跨学派节点 → 缺口显式标「待补」。 */
function renderThreadView() {
  const rail = $("#thread-scroll");
  if (!rail) return;
  const openSeq = ++threadOpenSeq;   // 本帧的默认首卡；后续切线程/切读法即作废
  if (!threadData || !Array.isArray(threadData.threads) || !threadData.threads.length) {
    rail.innerHTML = `<div class="thread-state">问题线正在整理中…</div>`;
    return;
  }
  const threads = threadData.threads;
  let idx = threads.findIndex((t) => t.id === currentThread);
  if (idx < 0) idx = 0;
  currentThread = threads[idx].id;
  const t = threads[idx];
  const nodes = Array.isArray(t.nodes) ? t.nodes : [];
  const have = nodes.filter((n) => !n.gap).length;
  const gaps = nodes.filter((n) => n.gap).length;
  const sects = new Set(nodes.filter((n) => !n.gap && n.sect).map((n) => n.sect));

  let html = `<section class="thread-head">
    <div class="thread-head-top">
      <div class="thread-kicker">问题线 ${String(idx + 1).padStart(2, "0")} · ${esc(t.label || "")}</div>
      <div class="thread-stat">
        <span>已收录 <b>${have}</b> 本</span>${gaps ? `<span>待补 <b>${gaps}</b> 处</span>` : ""}<span>跨 <b>${sects.size}</b> 个学派</span>
      </div>
    </div>
    <h2 class="thread-title">${esc(t.title || t.label || "")}</h2>
    <p class="thread-question">${esc(t.question || "")}</p>
    <p class="thread-intro">${esc(t.intro || "")}</p>
  </section>
  <div class="thread-rail" role="list">`;

  nodes.forEach((n, i) => {
    if (n.gap) {
      html += `<article class="thread-card is-gap" role="listitem">
        <div class="thread-card-top"><span class="thread-year">${esc(n.year || "待定")}</span><span class="thread-tag">${esc(n.tag ? `${n.tag} · 待补` : "待补")}</span></div>
        <div class="thread-order">${String(i + 1).padStart(2, "0")}</div>
        <h3>${esc(n.label || "")}</h3>
        <p class="thread-gap-note">${esc(n.gapNote || "")}</p>
        <div class="thread-open is-gap">暂未收录人物档</div>
      </article>`;
      return;
    }
    html += `<article class="thread-card" role="listitem" tabindex="0" data-book="${esc(n.bookId || "")}" data-sect="${esc(n.sect || "")}">
      <div class="thread-card-top"><span class="thread-year">${esc(n.year || "")}</span><span class="thread-tag">${esc(n.tag || "")}</span></div>
      <div class="thread-order">${String(i + 1).padStart(2, "0")}</div>
      <h3>${esc(n.label || "")}</h3>
      <p class="thread-stance">${esc(n.stance || "")}</p>
      ${n.turn ? `<p class="thread-turn"><b>转折</b>${esc(n.turn)}</p>` : ""}
      <div class="thread-open">打开人物档 <span>→</span></div>
    </article>`;
  });
  html += `</div>`;
  rail.innerHTML = html;
  wireThreadRailWheel(rail.querySelector(".thread-rail"));

  rail.querySelectorAll(".thread-card[data-book]").forEach((card) => {
    const node = nodes.find((n) => n.bookId === card.dataset.book && n.sect === card.dataset.sect);
    if (!node) return;
    const open = () => openThreadNode(node, card);
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });

  // 与「按学派」一致：进入问题线就默认展开第一位人物，不用再点一次卡片。
  // 只展开详情、不滚动页面，先让用户看到这条问题线的全貌；手动点卡自然接管。
  const firstCard = rail.querySelector(".thread-card[data-book]");
  if (firstCard) {
    const firstNode = nodes.find((n) => n.bookId === firstCard.dataset.book && n.sect === firstCard.dataset.sect);
    if (firstNode) openThreadNode(firstNode, firstCard, { scroll: false, guard: openSeq });
  }
}

/** 问题线节点按需取书：先看当前已加载的 bookData，再按节点自己的 sect 取清单。 */
async function threadBookForNode(node) {
  if (!node || !node.bookId) return null;
  const dataSect = node.dataSect || node.sect;
  const dataMeta = SECT_META[dataSect];
  const labelMeta = SECT_META[node.sect] || dataMeta;
  if (!node.sect || !dataMeta) return null;
  const local = (bookData.books || []).find((b) => b.id === node.bookId);
  if (local) {
    local._sect = node.sect;
    local._sectName = labelMeta.name;
    return local;
  }
  let data = THREAD_SECT_CACHE[dataSect];
  if (!data) {
    const ver = dataMeta.data === "thread" ? THREAD_VER : DATA_VER;
    const r = await fetch(`../../data/${dataMeta.data}/index.json?v=${ver}`);
    if (!r.ok) throw new Error(`加载 ${labelMeta.name} 清单失败 (${r.status})`);
    data = await r.json();
    THREAD_SECT_CACHE[dataSect] = data;
  }
  const b = (data.books || []).find((x) => x.id === node.bookId);
  if (b) {
    b._sect = node.sect;
    b._sectName = labelMeta.name;
  }
  return b || null;
}

async function openThreadNode(node, card, opts = {}) {
  const el = $("#book-detail");
  if (!el) return;
  const scroll = opts.scroll !== false;
  const guard = opts.guard;
  if (guard == null) threadOpenSeq++;   // 手动点卡：作废尚未返回的默认首卡
  const rail = $("#thread-scroll");
  if (rail) {
    rail.querySelectorAll(".thread-card").forEach((c) => c.classList.remove("active"));
  }
  if (card) card.classList.add("active");
  if (card) requestAnimationFrame(() => centerThreadCard(card));
  try {
    const b = await threadBookForNode(node);
    if (guard != null && guard !== threadOpenSeq) return;
    if (!b) {
      el.classList.remove("hidden");
      el.innerHTML = `<div class="lazy-error">这本人物档暂时没有找到，稍后再试。</div>`;
      return;
    }
    await openBook(b);
    if (scroll) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  } catch (e) {
    if (guard != null && guard !== threadOpenSeq) return;
    el.classList.remove("hidden");
    el.innerHTML = `<div class="lazy-error">人物档加载失败，请稍后重试。</div>`;
  }
}

/* ---------- 思想源流 · 按概念读法（核心概念） ----------
   数据放 data/index/thought-concepts.json；与按学派、按问题并列的第三种读法，
   不依赖当前学派（按概念时顶部显示概念分类条），点击相关典籍/问题线时切回对应读法。 */
function conceptGroupMeta(id) {
  const groups = (conceptData && conceptData.meta && conceptData.meta.groups) || [];
  return groups.find((g) => g.id === id) || { id, name: id };
}
function conceptGroupName(id) {
  return conceptGroupMeta(id).name || id;
}
function conceptById(id) {
  return ((conceptData && conceptData.concepts) || []).find((c) => c.id === id) || null;
}
function visibleConcepts() {
  const all = (conceptData && conceptData.concepts) || [];
  return currentConceptGroup === "all" ? all : all.filter((c) => c.group === currentConceptGroup);
}
async function ensureConceptData() {
  if (conceptData) return conceptData;
  if (!conceptLoadP) {
    conceptLoadFailed = false;
    conceptLoadP = (async () => {
      try {
        const r = await fetch(`../../data/index/thought-concepts.json?v=${CONCEPT_VER}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        if (!d || !Array.isArray(d.concepts)) throw new Error("bad concepts data");
        conceptData = d;
      } catch (e) {
        conceptData = null;
        conceptLoadFailed = true;
      } finally {
        conceptLoadP = null;
      }
    })();
  }
  await conceptLoadP;
  return conceptData;
}
function renderConceptCats() {
  const bar = document.querySelector("#concept-switch");
  if (!bar || !conceptData) return;
  const all = conceptData.concepts || [];
  const groups = (conceptData.meta && conceptData.meta.groups) || [];
  const counts = {};
  all.forEach((c) => { counts[c.group] = (counts[c.group] || 0) + 1; });
  const items = [{ id: "all", name: "全部", count: all.length }]
    .concat(groups.filter((g) => counts[g.id]).map((g) => ({ id: g.id, name: g.name, count: counts[g.id] })));
  bar.innerHTML = items.map((it) => {
    const active = currentConceptGroup === it.id;
    return `<button class="sect-btn${active ? " active" : ""}" type="button" role="tab" aria-selected="${active}" data-group="${esc(it.id)}">`
      + `<span class="sect-main">${esc(it.name)}</span>`
      + `<span class="sect-sub">${it.count} 个</span></button>`;
  }).join("");
}
function renderConceptGrid() {
  const grid = document.querySelector("#concepts-grid");
  if (!grid || !conceptData) return;
  const list = visibleConcepts();
  grid.innerHTML = list.map((c) => {
    const active = c.id === currentConceptId;
    return `<button class="concept-card${active ? " active" : ""}" type="button" data-id="${esc(c.id)}" aria-pressed="${active}">`
      + `<span class="concept-seal" data-group="${esc(c.group || "")}">${esc(c.glyph || String(c.name || "").slice(0, 1))}</span>`
      + `<span class="concept-name">${esc(c.name || "")}</span>`
      + `<span class="concept-card-meta">${esc(c.meta || conceptGroupName(c.group))}</span>`
      + `</button>`;
  }).join("");
}
function renderConceptDetail() {
  const el = document.querySelector("#concept-detail");
  if (!el) return;
  const c = conceptById(currentConceptId);
  if (!c) {
    el.innerHTML = `<div class="concept-empty">未找到该概念。</div>`;
    return;
  }
  const q = c.quote || {};
  const status = ["exact", "excerpt", "paraphrase"].includes(q.status) ? q.status : "excerpt";
  const statusLabel = { exact: "原文", excerpt: "节引", paraphrase: "译述" }[status];
  const people = (c.people || []).map((p) => `<span class="concept-tag">${esc(p)}</span>`).join("");
  const books = (c.books || []).map((b) => `<button type="button" class="concept-link" data-book-sect="${esc(b.sect || "")}" data-book-id="${esc(b.id || "")}">${esc(b.name || b.id)}</button>`).join("");
  const threads = (c.threads || []).map((t) => `<button type="button" class="concept-link" data-thread-id="${esc(t.id || "")}">${esc(t.label || t.id)}<span class="concept-link-sub">${esc(t.title || "")}</span></button>`).join("");
  const related = (c.related || []).map((id) => {
    const r = conceptById(id);
    if (!r) return "";
    return `<button type="button" class="concept-link" data-concept-id="${esc(id)}">${esc(r.name)}</button>`;
  }).filter(Boolean).join("");
  const evo = (c.evolution || []).map((e) => `<div class="concept-evo-item">`
    + `<div class="concept-evo-period">${esc(e.period || "")}</div>`
    + `<div class="concept-evo-text">${esc(e.text || "")}</div></div>`).join("");
  const sourceParts = [q.source, q.note].filter(Boolean).map(esc).join(" · ");
  el.innerHTML = `
    <div class="concept-head">
      <div class="concept-seal" data-group="${esc(c.group || "")}">${esc(c.glyph || c.name || "")}</div>
      <div class="detail-info">
        <div class="concept-title-row">
          <h2>${esc(c.name || "")}</h2>
          <span class="concept-group-tag">${esc(conceptGroupName(c.group))}</span>
        </div>
        <p class="concept-oneline">${esc(c.oneLine || "")}</p>
        ${c.meta ? `<p class="concept-head-meta">${esc(c.meta)}</p>` : ""}
      </div>
    </div>
    <section class="concept-section">
      <h4>原典</h4>
      <div class="concept-quote">
        <div class="concept-quote-head">
          <span class="concept-quote-text">“${esc(q.text || "")}”</span>
          <span class="quote-badge quote-${status}">${statusLabel}</span>
        </div>
        ${q.plain ? `<p class="concept-quote-plain">${esc(q.plain)}</p>` : ""}
        <div class="concept-quote-source">${sourceParts}</div>
      </div>
      ${c.origin ? `<p class="concept-origin"><strong>出处与语境：</strong>${esc(c.origin)}</p>` : ""}
    </section>
    <section class="concept-section">
      <h4>后世演变</h4>
      <div class="concept-evo">${evo}</div>
    </section>
    <section class="concept-section">
      <h4>常见误解</h4>
      <div class="concept-misread">${esc(c.misread || "")}</div>
    </section>
    <section class="concept-section">
      <h4>相关人物与经典</h4>
      ${people ? `<div class="concept-tag-row">${people}</div>` : ""}
      ${books ? `<div class="concept-read-group"><span class="concept-link-label">相关典籍</span><div class="concept-link-row">${books}</div></div>` : ""}
    </section>
    <section class="concept-section">
      <h4>继续阅读</h4>
      ${threads ? `<div class="concept-read-group"><span class="concept-link-label">问题线</span><div class="concept-link-row">${threads}</div></div>` : ""}
      ${related ? `<div class="concept-read-group"><span class="concept-link-label">相邻概念</span><div class="concept-link-row">${related}</div></div>` : ""}
    </section>`;
}
function renderConcepts() {
  const conceptView = document.querySelector("#concept-view");
  if (!conceptView || currentPage !== "books" || currentView !== "concept") return Promise.resolve();
  const grid = document.querySelector("#concepts-grid");
  if (!grid) return Promise.resolve();
  return (async () => {
    if (!conceptData) {
      if (!conceptLoadFailed) grid.innerHTML = `<div class="concept-empty">概念数据加载中…</div>`;
      await ensureConceptData();
      if (currentPage !== "books" || currentView !== "concept") return;
      if (!conceptData) {
        grid.innerHTML = `<div class="concept-empty">概念数据暂时没有加载成功，请稍后刷新重试。</div>`;
        const detailEl = document.querySelector("#concept-detail");
        if (detailEl) detailEl.classList.add("hidden");
        const catsEl = document.querySelector("#concept-switch");
        if (catsEl) catsEl.innerHTML = "";
        return;
      }
    }
    const concepts = conceptData.concepts || [];
    if (!concepts.length) {
      grid.innerHTML = `<div class="concept-empty">暂无核心概念内容。</div>`;
      return;
    }
    const detailEl = document.querySelector("#concept-detail");
    if (detailEl) detailEl.classList.remove("hidden");
    let visible = visibleConcepts();
    if (!visible.length && currentConceptGroup !== "all") {
      currentConceptGroup = "all";
      visible = visibleConcepts();
    }
    if (!visible.some((c) => c.id === currentConceptId)) {
      currentConceptId = visible[0] ? visible[0].id : (concepts[0] ? concepts[0].id : "");
    }
    renderConceptCats();
    renderConceptGrid();
    renderConceptDetail();
  })();
}
function centerConceptCard(id) {
  const rail = document.querySelector("#concepts-grid");
  if (!rail) return;
  const card = [...rail.querySelectorAll(".concept-card")].find((c) => c.dataset.id === id);
  if (!card) return;
  const left = card.offsetLeft - Math.max(0, (rail.clientWidth - card.offsetWidth) / 2);
  rail.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
}
function setConceptGroup(group) {
  currentConceptGroup = group || "all";
  const visible = visibleConcepts();
  if (!visible.some((c) => c.id === currentConceptId)) {
    currentConceptId = visible[0] ? visible[0].id : "";
  }
  renderConceptCats();
  renderConceptGrid();
  renderConceptDetail();
}
function openConcept(id, opts = {}) {
  const c = conceptById(id);
  if (!c) return false;
  if (currentConceptGroup !== "all" && c.group !== currentConceptGroup) {
    currentConceptGroup = "all";
    renderConceptCats();
  }
  currentConceptId = id;
  renderConceptGrid();
  renderConceptDetail();
  centerConceptCard(id);
  if (opts.scroll !== false) {
    const el = document.querySelector("#concept-detail");
    if (el) {
      setTimeout(() => {
        const rect = el.getBoundingClientRect();
        if (rect.top < 0 || rect.top > window.innerHeight * 0.62) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 30);
    }
  }
  return true;
}
async function openConceptBook(sect, bookId) {
  if (!sect || !bookId || !SECT_META[sect]) return;
  const booksTab = document.querySelector('.tab[data-page="books"]');
  if (booksTab && currentPage !== "books") booksTab.click();
  if (currentView !== "school") await setBookView("school");
  if (currentSect !== sect) await loadSect(sect);
  const ok = await waitFor(() => document.querySelector(`#books-scroll .book-card[data-id="${bookId}"]`));
  if (!ok) return;
  const card = document.querySelector(`#books-scroll .book-card[data-id="${bookId}"]`);
  if (card) {
    card.click();
    const detail = document.querySelector("#book-detail");
    if (detail) setTimeout(() => detail.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }
}
async function openConceptThread(threadId) {
  if (!threadId) return;
  const booksTab = document.querySelector('.tab[data-page="books"]');
  if (booksTab && currentPage !== "books") booksTab.click();
  await ensureThreadData();
  if (!threadData || !(threadData.threads || []).some((t) => t.id === threadId)) return;
  currentThread = threadId;
  if (currentView !== "thread") {
    await setBookView("thread");
  } else {
    renderThreadSwitch();
    renderThreadView();
  }
  const rail = document.querySelector("#thread-scroll");
  if (rail) setTimeout(() => rail.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
}
// 概念视图事件委托：只绑定一次，渲染只改 innerHTML，不重复挂监听。
(function initConceptEvents() {
  const conceptBar = document.querySelector("#concept-switch");
  if (conceptBar) {
    conceptBar.addEventListener("click", (e) => {
      const cat = e.target.closest(".sect-btn[data-group]");
      if (cat) setConceptGroup(cat.dataset.group || "all");
    });
  }
  const view = document.querySelector("#concept-view");
  if (!view) return;
  view.addEventListener("click", (e) => {
    const card = e.target.closest(".concept-card");
    if (card) { openConcept(card.dataset.id || ""); return; }
    const link = e.target.closest(".concept-link");
    if (!link) return;
    if (link.dataset.bookId) { openConceptBook(link.dataset.bookSect, link.dataset.bookId); return; }
    if (link.dataset.threadId) { openConceptThread(link.dataset.threadId); return; }
    if (link.dataset.conceptId) { openConcept(link.dataset.conceptId); }
  });
})();

/** 数据就绪后的统一渲染入口（缓存命中与首次加载共用，避免两处重复维护渲染顺序） */
function renderSect() {
  activeCaseCat = null;
  syncBookView();      // 按学派 / 按问题 / 按概念三种读法的显隐；只有思想源流首页有这套切换
  syncGewuHomeView();  // 格物致知「格致典籍」：门类选「全部」显示门类源流首页，选具体门类显示典籍列表
  renderGewuHome();    // 格物典籍总览首页：规模统计与「按门类进入」入口卡（同帝王首页总览）
  syncMythHomeView();  // 神话异志「志怪典籍」：文类选「全部」显示六段文类、母题索引与条目流变首页
  renderMythHome();
  syncThoughtHomeView(); // 思想源流「按学派」且选「全部」：显示思想源流首页（头像汇总卡 + 总览 + 学派源流）
  renderThoughtHome();
  syncShiwenHomeView();  // 诗文鉴赏「作者长廊」且体裁选「全部」：显示诗文首页（六卷头像卡 + 总览 + 六卷脉络）
  renderShiwenHome();
  renderEraSwitch();   // 顶部主分类条：诗词鉴赏按体裁、格物按类别、典籍长廊按流派
  renderShelfSwitch(); // 二级条：人物 / 作品集（只在诗词鉴赏、且当前体裁下有总集时展开）
  renderLineages();    // 格物·门类源流（六条专史线，懒加载）
  renderPeriodRow();   // 格物页内「朝代」辅助筛选
  renderBookFilter();
  if (currentView === "thread") renderThreadView();
  else if (currentView !== "concept") renderBooks();
  renderCases();
  renderQuiz();
  renderConcepts();
  renderArtifacts();
  // 地图初始化/重绘：必须在各分区渲染之后仍执行，否则切流派或刷新时
  // 地图永远空白（initMap 曾在此处缺失，导致地图页取不到任何图层）。
  // 容器此刻若仍是 display:none，Leaflet 量到的尺寸为 0；
  // 故进入地图页时另有一次 invalidateSize + 重绘（见 tab 切换处）。
  initMap();
}

/** 朝代分档与副标题。
 *  ERA_META 给出每个朝代的起止年份与短名，用于顶部朝代条的副标题，
 *  与帝王谱系「朝代 · 年份 / 数量」同一套读法。 */
const ERA_META = {
  "先秦":     { years: "?-前221", sub: "n" },
  "汉魏":     { years: "前206-420", sub: "n" },
  "南北朝":   { years: "420-589", sub: "n" },
  "唐":       { years: "618-907", sub: "n" },
  "五代两宋": { years: "907-1279", sub: "n" },
  "元":       { years: "1271-1368", sub: "n" },
  "明清":     { years: "1368-1912", sub: "n" },
};
const ERAS = Object.keys(ERA_META);

/** 格物致知的八时段：（仅用于格物页的排序与「朝代」辅助筛选，不改诗词的六段 ERA_META） */
const GEWU_ERAS = ["先秦", "秦汉", "魏晋南北朝", "隋唐", "两宋", "元", "明", "清"];
const GEWU_ERA_YEARS = {
  "先秦": "前221以前",
  "秦汉": "前221—220",
  "魏晋南北朝": "220—589",
  "隋唐": "581—907",
  "两宋": "960—1279",
  "元": "1271—1368",
  "明": "1368—1644",
  "清": "1644—1912"
};
const GEWU_CAT_COLORS = {
  "工艺营造": "#8b5a2b",
  "医药本草": "#4a7c59",
  "农书": "#a8893c",
  "算历": "#3d5a80",
  "地理博物": "#6b8e6b",
  "生活艺术": "#9c5a5a"
};
function gewuEraRank(era) {
  const i = GEWU_ERAS.indexOf(era);
  return i < 0 ? 99 : i;
}
/** 格物典籍排序：门类为一级，门类内按八时段先后，再按 sortYear 微调。 */
function sortGewuBooks(list) {
  const cats = (bookData.categories || []).map((c) => c.name);
  const orig = new Map(list.map((b, i) => [b.id, i]));
  return list.slice().sort((a, b) => {
    const ca = cats.indexOf(a.category), cb = cats.indexOf(b.category);
    if (ca !== cb) return (ca < 0 ? 99 : ca) - (cb < 0 ? 99 : cb);
    const ea = gewuEraRank(a.era), eb = gewuEraRank(b.era);
    if (ea !== eb) return ea - eb;
    const ya = Number.isFinite(a.sortYear) ? a.sortYear : 9999;
    const yb = Number.isFinite(b.sortYear) ? b.sortYear : 9999;
    if (ya !== yb) return ya - yb;
    return orig.get(a.id) - orig.get(b.id);
  });
}
function sortGewuByPeriod(list) {
  const orig = new Map(list.map((x, i) => [x, i]));
  return list.slice().sort((a, b) => (gewuEraRank(a.era) - gewuEraRank(b.era)) || (orig.get(a) - orig.get(b)));
}

/** 体裁档：诗词鉴赏的主分类轴（与格物按类别、典籍长廊按流派同构）。
 *  顺序固定；只给「有内容」的体裁出按钮——曲/赋还没有卡片，等散曲、汉赋
 *  收进数据后自动出现，不用再改这份代码。 */
const GENRE_ORDER = ["诗", "词", "曲", "赋", "文", "小说"];

/** 体裁档的显示名：数据键仍是单字（诗/词/文/小说），按钮上给成该体裁的准确称谓。
 *  「词」不写成「词曲」——曲是另一类体裁，混称等于把两个品类并成一个；
 *  曲、赋将来入库时按「散曲」「辞赋」显示，键名与计数不受影响。 */
const GENRE_LABEL = {
  "诗": "诗歌",
  "词": "曲子词",
  "曲": "散曲",
  "赋": "辞赋",
  "文": "文章",
  "小说": "小说",
};

/** 取一张卡的体裁集合：数据用 genres[]，单一体裁兼容旧的 genre 字符串。 */
function bookGenres(b) {
  if (!b) return [];
  if (Array.isArray(b.genres)) return b.genres;
  if (b.genre) return [b.genre];
  return [];
}

/** 取一张卡的主类（唯一）：一级分档与所有计数都以它为准，绝不多算。
 *  兼收的体裁只放在 genres[] 里作说明，不参与筛选 —— 否则《红楼梦》会被算进诗档。 */
function bookMainGenre(b) {
  if (!b) return "";
  if (b.mainGenre) return b.mainGenre;
  return bookGenres(b)[0] || "";
}

/** 这张卡是「人物」还是「作品集」。
 *  诗人长廊的主线是人物：作者生平、诗风、名篇；总集、选集（诗经、乐府诗集、
 *  唐诗三百首、宋词三百首这类没有单一作者的）另立一条，不与人物混排。
 *  数据用 cardType: "collection" 显式标注，其余一律按人物。 */
function isCollection(b) {
  return !!b && b.cardType === "collection";
}

/** 这个流派的卡片是否按体裁分档（诗词鉴赏 true；格物按 category、六派按流派均 false）。 */
function usesGenreAxis(books) {
  return Array.isArray(books) && books.length > 0
    && !books.some((b) => b.category)
    && books.some((b) => bookMainGenre(b));
}

/** 取一张卡在某个体裁下的体式：诗卡只出古体/乐府/近体/骚体/四言，词卡只出小令/中调/长调。
 *  不传体裁时按主类取（卡片徽标用这个口径）。 */
function bookForms(b, genre) {
  if (!b) return [];
  if (b.formsByGenre) {
    const g = genre || bookMainGenre(b);
    return b.formsByGenre[g] || [];
  }
  if (Array.isArray(b.forms)) return b.forms;
  if (b.form) return [b.form];
  return [];
}

/** 卡片在诗人长廊里的次序：先按朝代（先秦→汉魏→唐→五代两宋→明清），
 *  同期再按编年位次 sortYear（作者生年；选集取编纂年，因此《唐诗三百首》
 *  落在唐档末尾）。一条横幅从左到右就是一条时间轴，不再分段。 */
function sortBooksByEra(list) {
  const orig = new Map(list.map((b, i) => [b.id, i]));
  return list.slice().sort((a, b) => {
    const ea = ERAS.indexOf(a.era), eb = ERAS.indexOf(b.era);
    if (ea !== eb) return (ea < 0 ? 99 : ea) - (eb < 0 ? 99 : eb);
    const ya = Number.isFinite(a.sortYear) ? a.sortYear : 0;
    const yb = Number.isFinite(b.sortYear) ? b.sortYear : 0;
    if (ya !== yb) return ya - yb;
    return orig.get(a.id) - orig.get(b.id);
  });
}

/** 渲染顶部朝代条：仅诗词鉴赏（页面声明了 data-sect="shiwen"）启用。
 *  样式复用 .sect-switch/.sect-btn——与帝王谱系朝代条同一套类，观感一致。 */
function renderEraSwitch() {
  const bar = document.querySelector("#era-switch");
  if (!bar) return;                      // 典籍长河六派页面没有这条
  if (currentPage === "lineages" || currentPage === "cases") { bar.classList.add("hidden"); return; }  const books = bookData.books || [];
  // 一个容器、三条分档轴，按模块与页面决定：
  //   格物致知 → category（工艺营造/医药本草/…）
  //   诗词鉴赏·诗人长廊 → genre（诗/词/曲/赋/文/小说）
  //   诗词鉴赏·其它 tab（品诗问典的论述按朝代分代）→ era
  const isCategory = books.some((b) => b.category);
  const isGenre = currentPage === "books" && usesGenreAxis(books);
  if (!isCategory && !isGenre && !books.some((b) => b.era)) { bar.classList.add("hidden"); return; }
  bar.classList.remove("hidden");
  bar.setAttribute("aria-label", isGenre ? "体裁切换" : isCategory ? "类别切换" : "朝代切换");

  const counts = {};
  const rawItems = currentPage === "quiz"
    ? (bookData.discourses || [])
    : currentPage === "artifacts"
      ? (bookData.artifacts || [])
      : books;
  let total;
  if (rawItems && !Array.isArray(rawItems) && rawItems.src) {
    // 分片尚未加载：用清单里预聚合的分类计数，角标仍能即时显示
    Object.assign(counts, rawItems.byGroup || {});
    total = rawItems.count || 0;
  } else {
    const items = Array.isArray(rawItems) ? rawItems : [];
    for (const b of items) {
      // 体裁按唯一主类计数，各档之和恒等于卡片总数（兼收体裁只作说明，不重复计）
      if (isGenre) { const g = bookMainGenre(b); if (g) counts[g] = (counts[g] || 0) + 1; continue; }
      const k = isCategory ? (b.category || b.cat) : b.era;
      if (k) counts[k] = (counts[k] || 0) + 1;
    }
    total = items.length;
  }
  const keys = isGenre
    ? GENRE_ORDER.filter((k) => counts[k])
    : isCategory
      ? (bookData.categories
          ? bookData.categories.map(c => c.name).filter(k => counts[k])
          : ["工艺营造","医药本草","农书","算历","地理博物","生活艺术"].filter(k => counts[k]))
      : ERAS.filter(k => counts[k]);

  const cell = (key, label, sub) => {
    const active = isGenre ? currentGenre === key : currentEra === key;
    return `<button class="sect-btn${active ? " active" : ""}" data-era="${key}" role="tab" aria-selected="${active}">`
      + `<span class="sect-main">${esc(label)}</span>`
      + `<span class="sect-sub">${esc(sub)}</span></button>`;
  };

  const unit = currentPage === "quiz" ? "题" : currentPage === "artifacts" ? "件" : "部";
  let html = cell("all", "全部", `${total} ${unit}`);
  for (const k of keys) {
    html += cell(k, isGenre ? (GENRE_LABEL[k] || k) : k, `${counts[k] || 0} ${unit}`);
  }
  bar.innerHTML = html;

  // 字体自适应：长标签自动缩小字号以填满边框不溢出
  const fitEraFont = () => {
    bar.querySelectorAll(".sect-btn").forEach((btn) => {
      const main = btn.querySelector(".sect-main");
      if (!main) return;
      main.style.fontSize = "";
      const base = 16;
      let size = base;
      main.style.fontSize = size + "px";
      while (main.scrollWidth > btn.clientWidth - 8 && size > 10) {
        size -= 0.5;
        main.style.fontSize = size + "px";
      }
    });
  };
  fitEraFont();
  window.addEventListener("resize", fitEraFont);

  bar.querySelectorAll(".sect-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.era;
      // 再点已选中项不做切换（避免误触清空）
      if (isGenre) {
        if (currentGenre === key) return;
        currentGenre = key;
        currentShelf = "person";     // 换体裁回到人物主线，避免停在作品集
      } else {
        if (currentEra === key) return;
        currentEra = key;
        // 格物致知：从具体门类回到「全部」即回门类源流首页，清掉残留的朝代筛选
        if (currentSect === "gewu" && currentPage === "books" && key === "all") currentPeriod = "all";
      }
      currentBook = "all";
      renderSect();
      if (currentPage === "books" && !isGewuHome() && !isMythHome() && !isThoughtHome() && !isShiwenHome()) scrollBooksToTop();
      // 神话舆图：顶部分类胶囊联动下方事件路线胶囊
      // 上古神话→山海经、志怪→搜神记、唐小说→太平广记、神魔长篇→西游记（封神可再点路线胶囊）、狐鬼笔记→聊斋、文人小说→镜花缘
      if (currentPage === "map" && initialSect === "myth") {
        const catToRoute = { "all": 0, "上古神话": 0, "志怪": 0, "唐小说": 4, "神魔长篇": 1, "狐鬼笔记": 3, "文人小说": 5 };
        const target = Object.prototype.hasOwnProperty.call(catToRoute, key) ? catToRoute[key] : 0;
        setTimeout(() => {
          if (activeRoute !== target) {
            toggleRoute(target);
          } else {
            // 同一路线（如「全部」与「上古神话」都是山海经）：点胶囊的外部点击
            // 会关掉卡片，这里重新弹出该路线的默认热点卡。
            const cfg = ROUTE_SCHEMATIC[target];
            const first = cfg && cfg.hots && cfg.hots[0];
            if (first) showSchematicDetail(first);
          }
        }, 60);
      }
    });
  });
}

/** 渲染二级「人物 / 作品集」条。
 *  诗人长廊的主线是人物；总集、选集（诗经、乐府诗集、唐诗三百首、宋词三百首、
 *  花间集、古诗十九首）没有单一作者，另置一条，默认不出现。
 *  当前体裁下没有作品集时（如「文」「小说」）整条隐藏，不占版面。 */
function renderShelfSwitch() {
  const bar = document.querySelector("#shelf-switch");
  if (!bar) return;
  const all = bookData.books || [];
  if (currentPage !== "books" || !usesGenreAxis(all)) { bar.classList.add("hidden"); bar.innerHTML = ""; return; }
  // 诗文鉴赏首页（体裁「全部」）只保留顶部的体裁条与下方六卷头像卡，人物/作品集二级条不进首页
  if (isShiwenHome()) { bar.classList.add("hidden"); bar.innerHTML = ""; return; }
  const inGenre = currentGenre === "all"
    ? all
    : all.filter((b) => bookMainGenre(b) === currentGenre);
  const collections = inGenre.filter(isCollection);
  // 这一档没有作品集：不出二级条（文、小说两档就属于这种情况）
  if (!collections.length) { bar.classList.add("hidden"); bar.innerHTML = ""; return; }
  bar.classList.remove("hidden");
  const persons = inGenre.length - collections.length;
  const cell = (key, label, sub) => {
    const active = currentShelf === key;
    return `<button class="sect-btn${active ? " active" : ""}" data-shelf="${key}" role="tab" aria-selected="${active}">`
      + `<span class="sect-main">${esc(label)}</span>`
      + `<span class="sect-sub">${esc(sub)}</span></button>`;
  };
  bar.innerHTML = cell("person", "人物", `${persons} 位`)
    + cell("collection", "作品集", `${collections.length} 部`);
  bar.querySelectorAll(".sect-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.shelf;
      if (currentShelf === key) return;
      currentShelf = key;
      renderSect();
      scrollBooksToTop();
    });
  });
}

/** 切换朝代后把卡片条滚回最左，避免停留在上一屏 */
function scrollBooksToTop() {
  const wrap = $("#books-scroll");
  if (wrap) wrap.scrollTo({ left: 0, behavior: "smooth" });
}

/* ---------- 首次打开「自动慢速左移」----------
   与帝王谱系 #timeline-scroll 复用同一套行为（四个模块共享同一份实现）：
   页面首次渲染卡片条时启动一次，轨道以 32px/s 向左匀移；任何人為操作
   （滚轮、按下、触摸、按键）立即并永久停止，本次页面生命周期内不再重启；
   滑到末端自然收手；切换流派/朝代导致的重新渲染不会重启（状态单向）。*/
let _booksDriftState = "idle";      // idle → running → stopped（单向，不回头）
const BOOK_DRIFT_SPEED = 32;        // px/s，与帝王谱系同一速度，观感统一

function stopBooksAutoDrift() {
  if (_booksDriftState === "running") _booksDriftState = "stopped";
}

function startBooksAutoDrift() {
  if (_booksDriftState !== "idle") return;
  const wrap = $("#books-scroll");
  const page = $("#page-books");
  // 首屏不是典籍长廊（深链到公案/舆图/问典）、或卡片条不可见，都不该动
  if (!wrap || !page || page.classList.contains("hidden") || !wrap.offsetParent) {
    _booksDriftState = "stopped";
    return;
  }
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    _booksDriftState = "stopped";
    return;
  }
  // 诗词鉴赏按体裁/体式分段后，段牌立在每段最左边。自动左移会把段牌推出视野，
  // 让人以为卡片没有分段，所以这一类轨道不做自动漂移。
  if (usesGenreAxis(bookData.books || [])) { _booksDriftState = "stopped"; return; }
  const maxLeft = () => wrap.scrollWidth - wrap.clientWidth;
  if (maxLeft() < 24) { _booksDriftState = "stopped"; return; }

  _booksDriftState = "running";
  // 轨道已去掉 scroll-snap / scroll-behavior，这里再显式关一次吸附，
  // 防止日后有人把 snap 加回来把逐帧小位移吸掉（停止后不归还，避免回吸突跳）。
  wrap.style.scrollSnapType = "none";
  let raf = 0;
  let last = 0;
  // 累加器用浮点：scrollLeft 读回来是整数，每帧零点几像素会被抹成 0
  let pos = wrap.scrollLeft;
  const tick = (ts) => {
    if (_booksDriftState !== "running") return;
    if (!last) last = ts;
    const dt = Math.min(64, ts - last);     // 切后台再回来时不要一口气跳很远
    last = ts;
    if (!document.hidden) {
      pos += BOOK_DRIFT_SPEED * dt / 1000;
      if (pos >= maxLeft() - 0.5) {         // 到末端：停住，且不再重启
        wrap.scrollTo({ left: maxLeft(), behavior: "instant" });
        _booksDriftState = "stopped";
        return;
      }
      wrap.scrollTo({ left: pos, behavior: "instant" });
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  // 任何「人在动」的信号都收手；不能监听 window 的 scroll（轨道自身横滚会冒泡，第一帧自杀）
  const KILL_EVENTS = ["wheel", "pointerdown", "mousedown", "touchstart", "keydown"];
  const onUser = () => {
    if (_booksDriftState !== "running") return;
    _booksDriftState = "stopped";
    cancelAnimationFrame(raf);
  };
  KILL_EVENTS.forEach((ev) => window.addEventListener(ev, onUser, { passive: true, once: true }));
}

function renderBooks() {
  const wrap = $("#books-scroll");
  let books = bookData.books || [];

  // 格物致知「格致典籍」的首页：顶部门类选「全部」时显示门类源流总览，不渲染典籍卡与详情
  if (currentSect === "gewu" && currentPage === "books" && currentEra === "all") {
    if (wrap) wrap.classList.add("hidden");
    const detail = $("#book-detail");
    if (detail) detail.classList.add("hidden");
    _booksDriftState = "stopped";
    return;
  }
  // 神话异志「志怪典籍」的首页：文类选「全部」时显示文类演进、母题索引与条目流变，不渲染典籍卡与详情
  if (currentSect === "myth" && currentPage === "books" && currentEra === "all") {
    if (wrap) wrap.classList.add("hidden");
    const detail = $("#book-detail");
    if (detail) detail.classList.add("hidden");
    _booksDriftState = "stopped";
    return;
  }
  // 思想源流首页：按学派且学派选「全部」时显示六类书架头像卡 + 总览 + 学派源流，不渲染典籍卡与默认展开首本详情
  if (isThoughtHome()) {
    if (wrap) wrap.classList.add("hidden");
    const detail = $("#book-detail");
    if (detail) detail.classList.add("hidden");
    _booksDriftState = "stopped";
    return;
  }
  // 诗文鉴赏首页：作者长廊的体裁选「全部」时显示六卷头像卡 + 总览 + 六卷脉络，不渲染人物卡与默认展开首位文人详情
  if (isShiwenHome()) {
    if (wrap) wrap.classList.add("hidden");
    const detail = $("#book-detail");
    if (detail) detail.classList.add("hidden");
    _booksDriftState = "stopped";
    return;
  }
  if (wrap) wrap.classList.remove("hidden");

  // 分档轴：诗词鉴赏按体裁（诗/词/文/小说），格物按类别，其余按朝代
  if (usesGenreAxis(books)) {
    // 一级只认主类：兼收体裁不进档（《红楼梦》只在小说的档里出现）
    if (currentGenre !== "all") {
      books = books.filter((b) => bookMainGenre(b) === currentGenre);
    }
    // 二级：人物 / 作品集。主线是人物，总集与选集单独一栏，不相混杂
    books = books.filter((b) => (currentShelf === "collection" ? isCollection(b) : !isCollection(b)));
    // 一条横幅按朝代从左到右排；一张卡只出现一次
    books = sortBooksByEra(books);
  } else if (currentSect === "gewu") {
    // 门类为一级；门类内部按八时段从早到晚（格致典籍页不再设朝代筛选）
    if (currentEra !== "all") books = books.filter((b) => b.category === currentEra);
    books = sortGewuBooks(books);
  } else if (currentEra !== "all") {
    books = books.filter((b) => b.category ? b.category === currentEra : b.era === currentEra);
  }

  if (!books.length) {
    // 体裁条只列出有内容的档，正常不会空；留一条兜底，避免数据补进后出现白屏
    if (currentGenre !== "all" && usesGenreAxis(bookData.books || [])) {
      wrap.innerHTML = `<div class="filter-empty">`
        + `<div class="fe-main">「${esc(currentGenre)}」暂无收录</div>`
        + `<div class="fe-sub">这一档还没有卡片，先看全部体裁。</div>`
        + `<div class="fe-actions"><button class="fe-btn" data-reset="genre">看全部体裁</button></div></div>`;
      wrap.querySelectorAll(".fe-btn").forEach((btn) => {
        btn.addEventListener("click", () => { currentGenre = "all"; renderSect(); });
      });
      $("#book-detail").classList.add("hidden");
      _booksDriftState = "stopped";
      return;
    }
    if (currentSect === "gewu") {
      const label = [currentEra !== "all" ? currentEra : "", currentPeriod !== "all" ? currentPeriod : ""].filter(Boolean).join(" · ");
      wrap.innerHTML = `<div class="filter-empty">`
        + `<div class="fe-main">${label ? `「${esc(label)}」` : "这个筛选"}暂无收录</div>`
        + `<div class="fe-sub">可以切回全部朝代，或换一个门类。</div>`
        + `<div class="fe-actions"><button class="fe-btn" data-gewu-reset="period">看全部朝代</button>`
        + (currentEra !== "all" ? `<button class="fe-btn" data-gewu-reset="era">看全部门类</button>` : "")
        + `</div></div>`;
      $("#book-detail").classList.add("hidden");
      _booksDriftState = "stopped";
      return;
    }
    wrap.innerHTML = `<div style="color:var(--muted);padding:30px;">该流派内容正在整理中…</div>`;
    $("#book-detail").classList.add("hidden");
    _booksDriftState = "stopped";   // 首次就空：本次打开不再有自动左移
    return;
  }
  wrap.innerHTML = books.map(cardHtml).join("");

  function cardHtml(b) {
    const i = books.indexOf(b);
    const baseMeta = b.cardMeta || (b.meta || "").split("·").pop().trim();
    const cardMeta = currentSect === "gewu" && b.dynasty ? `${b.dynasty} · ${baseMeta}` : baseMeta;
    const topLabel = b.collectionName ? `《${b.collectionName}》` : `《${b.name}》`;
    // 右上角徽标写这张卡主类的体式（词卡就是「小令」「中调·长调」这种），
    // 文、小说没有体式，徽标退回写体裁。一张卡只出现一次，徽标不再随分段变化。
    const badgeText = bookForms(b).join("·") || bookMainGenre(b);
    const formTag = badgeText ? `<span class="form-tag">${esc(badgeText)}</span>` : "";
    return `
    <div class="book-card" data-i="${i}" data-id="${b.id}"${isCollection(b) ? ` data-cardtype="collection"` : ""}>
      <div class="book-name">${topLabel}</div>
      ${b.portrait ? `<div class="portrait"><img src="../../data/portraits/${b.portrait}" alt="${b.person || b.name}" loading="lazy" decoding="async" width="84" height="84"></div>` : `<div class="icon">${b.icon || ""}</div>`}
      ${b.person ? `<div class="person-name">${b.person}</div>` : ""}
      <div class="meta">${cardMeta}</div>
      ${formTag}
    </div>`;
  }

  wrap.querySelectorAll(".book-card").forEach(card => {
    card.addEventListener("click", () => {
      wrap.querySelectorAll(".book-card").forEach(c => c.classList.remove("active"));
      card.classList.add("active");
      // 选中卡片自动居中
      card.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      openBook(books[+card.dataset.i]);
    });
  });
  // 鼠标滚轮横向滚动
  // 注意：不要把滚轮交给轨道自身的 smooth/snap 机制——两者叠加时每格推进会被动画+吸附
  // 抵消，表现为「滚不动 / 滚一下就卡住」。这里手工推进 scrollLeft，并按 deltaMode 归一。
  wrap.onwheel = (e) => {
    stopBooksAutoDrift();                                   // 用户开始滚：自动左移立即并永久收手
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;   // 触控板横滑交给原生滚动
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? wrap.clientWidth : 1;
    wrap.scrollLeft += e.deltaY * unit;
  };
  // 默认展开第一本
  if (books[0]) {
    wrap.querySelector(".book-card").classList.add("active");
    openBook(books[0]);
  }
  // 只在「首次渲染」启动自动左移；后续切换流派/朝代的重渲染不再触发
  startBooksAutoDrift();
}

/** 打开某本书：详情在分片里则先按需加载（卡片字段清单已具备，先给骨架，再渲染）。 */
async function openBook(b) {
  if (!b) return;
  const seq = ++bookOpenSeq;
  stopGuideIfAny();                 // 换书即停：朗读/推进不得跨书继续
  const el = $("#book-detail");
  if (b.src && !b.__loaded) {
    el.classList.remove("hidden");
    el.innerHTML = `<div class="lazy-loading">《${b.collectionName || b.name}》详情加载中…</div>`;
    try {
      await ensureBookDetail(b);
    } catch (e) {
      if (seq !== bookOpenSeq) return;
      el.innerHTML = `<div class="lazy-error">详情加载失败，请稍后重试。</div>`;
      return;
    }
    // 首屏默认展开的书可能在详情返回前就被「按问题」切换取代：
    // 序号一变就到此为止，不让它稍后把详情重新弹出来。
    if (seq !== bookOpenSeq) return;
  }
  renderBookDetail(b);
}

/** 章节内的名句锚点：只存字符偏移，不重复存诗句本身。 */
function chapterHighlights(c) {
  const text = String(c.original || "");
  const raw = (Array.isArray(c.highlights) ? c.highlights : [])
    .filter(h => h && Number.isFinite(h.start) && Number.isFinite(h.end))
    .map(h => ({
      start: Math.max(0, Math.round(h.start)),
      end: Math.min(text.length, Math.round(h.end)),
      note: String(h.note || "").trim(),
    }))
    .filter(h => h.end > h.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const out = [];
  for (const h of raw) {
    if (out.length && h.start < out[out.length - 1].end) continue;
    out.push({ ...h, no: out.length + 1 });
  }
  return out;
}

function renderChapterOriginal(c) {
  const text = String(c.original || "");
  const hs = chapterHighlights(c);
  if (!hs.length) return esc(text);
  let html = "";
  let pos = 0;
  for (const h of hs) {
    html += esc(text.slice(pos, h.start));
    html += `<mark class="chapter-hl" data-hl="${h.no}" data-no="${h.no}" tabindex="0" role="button" aria-label="第 ${h.no} 条名句旁批" title="${esc(h.note)}">${esc(text.slice(h.start, h.end))}</mark>`;
    pos = h.end;
  }
  return html + esc(text.slice(pos));
}

const CHAPTER_SCROLL_MIN = 360;

const QUOTE_STATUS_META = {
  exact: { label: "原文", className: "quote-exact", title: "逐字原文" },
  excerpt: { label: "节引", className: "quote-excerpt", title: "逐字摘引，删去上下文" },
  paraphrase: { label: "译述", className: "quote-paraphrase", title: "据通行本译述，非逐字原文" }
};

function quoteBadge(status) {
  const meta = QUOTE_STATUS_META[status];
  if (!meta) return "";
  return `<span class="quote-badge ${meta.className}" title="${esc(meta.title)}">${meta.label}</span>`;
}

const GENERIC_SOURCE_NOTES = new Set([
  "据通行本录入，标点从今。",
  "据通行本节引，仅录所选段落，非全篇；标点从今。"
]);
function chapterSourceHtml(c) {
  const ref = c.sourceRef;
  if (!ref || !ref.book) return "";
  const parts = [ref.book, compactVolumeLabel(ref.chapter), ref.edition].filter(Boolean).map(esc);
  const note = String(ref.note || "").trim();
  const tip = note ? ` title="${esc(note)}"` : "";
  const showNote = note && !GENERIC_SOURCE_NOTES.has(note);
  return `<div class="chapter-source"${tip}>出处：${parts.join(" · ")}${showNote ? `<span class="chapter-source-note">｜${esc(note)}</span>` : ""}</div>`;
}

// 长章（如《滕王阁序》）原文与译文各自限高、内部上下滚动；
// 短章保持原来的自然高度，不出现多余滚动条。
function renderChapterBox(kind, inner, raw, quoteStatus) {
  const label = kind === "original"
    ? (quoteStatus === "excerpt" ? "节引" : quoteStatus === "paraphrase" ? "译述" : "原文")
    : "白话译文";
  if (String(raw || "").length <= CHAPTER_SCROLL_MIN) {
    return `<div class="${kind}">${inner}</div>`;
  }
  return `<div class="scroll-frame">
    <div class="${kind} chapter-scroll" tabindex="0" role="region" aria-label="${label}，可上下滚动">${inner}</div>
    <span class="scroll-cue" aria-hidden="true">↕ ${label} · 上下滚动</span>
  </div>`;
}

const READING_AID_FIELDS = [
  { key: "words", label: "字词注音" },
  { key: "references", label: "典故·人物·地名" },
  { key: "form", label: "诗体·格律" },
  { key: "edition", label: "异文·版本" }
];

function renderReadingAidItems(items) {
  if (!Array.isArray(items)) return "";
  return items
    .filter(it => it && String(it.w || "").trim())
    .map(it => {
      const term = esc(String(it.w).trim());
      const pinyin = String(it.p || "").trim()
        ? `<span class="reading-aid-pinyin">（${esc(String(it.p).trim())}）</span>`
        : "";
      const note = String(it.note || "").trim();
      return `<div class="reading-aid-item"><span class="reading-aid-term">${term}${pinyin}</span>${note ? `<span class="reading-aid-note">：${esc(note)}</span>` : ""}</div>`;
    })
    .join("");
}

function renderReadingAidExtras(aids) {
  const comparisons = Array.isArray(aids.comparisons)
    ? aids.comparisons.filter(it => it && String(it.book || "").trim() && String(it.label || "").trim())
    : [];
  const reception = typeof aids.reception === "string" ? aids.reception.trim() : "";
  if (!comparisons.length && !reception) return "";
  const inFrame = !!(window.top && window.top !== window.self);
  const top = inFrame ? ' target="_top"' : "";
  const compareHtml = comparisons.length
    ? `<section class="reading-aid-card reading-aid-compare">
        <div class="reading-aid-label">同题对照</div>
        <div class="reading-aid-compare-list">${comparisons.map(it => {
          const book = String(it.book).trim();
          const chapter = Number(it.chapter) || 0;
          return `<a class="reading-aid-compare-item" href="${esc(shiwenPathHref(book, chapter))}"${top} data-book="${esc(book)}" data-chapter="${esc(String(chapter))}">
            <span class="reading-aid-compare-main"><b>${esc(String(it.label).trim())}</b><span class="reading-aid-compare-note">${esc(String(it.note || "").trim())}</span></span>
            <span class="reading-aid-compare-arrow">对照 →</span>
          </a>`;
        }).join("")}</div>
      </section>`
    : "";
  const receptionHtml = reception
    ? `<section class="reading-aid-card reading-aid-reception">
        <div class="reading-aid-label">后世回响</div>
        <p class="reading-aid-text">${esc(reception)}</p>
      </section>`
    : "";
  return `<div class="reading-aid-extras">${compareHtml}${receptionHtml}</div>`;
}

/** 诗文单篇阅读辅助（二版 3.3.4）：直接嵌入章节，不另设模块或页签。 */
function renderReadingAids(c) {
  const aids = c && c.readingAids;
  if (!aids || typeof aids !== "object") return "";
  const cards = READING_AID_FIELDS.map(field => {
    const value = aids[field.key];
    let body = "";
    if (Array.isArray(value)) body = renderReadingAidItems(value);
    else if (typeof value === "string" && value.trim()) body = `<p class="reading-aid-text">${esc(value.trim())}</p>`;
    if (!body) return "";
    return `<section class="reading-aid-card"><div class="reading-aid-label">${field.label}</div>${body}</section>`;
  }).filter(Boolean);
  if (!cards.length) return "";
  return `<div class="reading-aids">
    <div class="reading-aids-head">
      <span class="reading-aids-title">阅读辅助</span>
      <span class="reading-aids-hint">字词、典故、格律、版本与同题对照</span>
    </div>
    <div class="reading-aids-grid">${cards.join("")}</div>
    ${renderReadingAidExtras(aids)}
  </div>`;
}

function renderChapterNotes(c) {
  const hs = chapterHighlights(c).filter(h => h.note);
  if (!hs.length) return "";
  return `<div class="hl-notes">
    <div class="hl-notes-title">名句旁批</div>
    ${hs.map(h => `<div class="hl-note" data-hl="${h.no}">
      <span class="hl-no">${h.no}</span>
      <span class="hl-note-text">${esc(h.note)}</span>
    </div>`).join("")}
  </div>`;
}

/** 名篇未收的句子放在「名篇精读」底部，不再单独占一个页签。 */
function renderBookExtras(b) {
  const extras = (Array.isArray(b.extras) ? b.extras : [])
    .map(g => (typeof g === "string" ? { text: g, source: "", explain: "" } : g))
    .filter(g => g && String(g.text || "").trim());
  if (!extras.length) return "";
  return `<div class="extras-block">
    <div class="extras-head">
      <h4>篇外名句</h4>
      <span class="extras-count">${extras.length} 条</span>
    </div>
    <ul class="quote-list">${extras.map(g => {
      const status = String(g.sourceType || "");
      const author = String(g.author || "").trim();
      const source = String(g.source || "").trim();
      const typeLabel = status === "excerpt" ? "节引" : status === "proverb" ? "引谚" : status === "record" ? "记载" : "";
      let attr = source;
      if (author && source) attr = status === "record" ? `${author}语，见${source}` : `${author}${source}`;
      else if (author) attr = author;
      const tipParts = [author, source, g.edition, g.sourceNote].filter((x) => String(x || "").trim());
      const tip = tipParts.length ? ` title="${esc("出处校核：" + tipParts.join(" · "))}"` : "";
      const badge = typeLabel ? `<span class="g-extra-badge">${typeLabel}</span>` : "";
      const src = attr ? `<span class="g-source"${tip}>—— ${esc(attr)}${badge}</span>` : "";
      const note = g.sourceNote ? `<div class="g-extra-note">校核说明：${esc(g.sourceNote)}</div>` : "";
      return `<li><div class="g-text">${esc(g.text)} ${src}</div>${g.explain ? `<div class="g-explain">${esc(g.explain)}</div>` : ""}${note}</li>`;
    }).join("")}</ul>
  </div>`;
}

function renderChapterIndex(b) {
  const list = Array.isArray(b.chapterIndex) ? b.chapterIndex : [];
  if (!list.length) return "";
  return `<details class="chapter-index" id="chapter-index">
    <summary>
      <span class="chapter-index-arrow" aria-hidden="true">▸</span>
      <span class="chapter-index-label">待补篇目</span>
      <span class="chapter-index-count">${list.length} 条</span>
      <span class="chapter-index-hint">仅登记回目/篇名 · 原文待校</span>
    </summary>
    <div class="chapter-index-body">
      <div class="chapter-index-list">${list.map((c) => `
        <span class="chapter-index-chip" data-index-title="${esc(c.title)}" title="${esc(c.note || "仅登记篇目，原文待校")}">${esc(c.title)}</span>`).join("")}
      </div>
      <div class="chapter-index-note">这些回目/篇名来自原书目录，站内尚未收录正文；补入原文后才会升为“名篇精读”。</div>
    </div>
  </details>`;
}

function renderBookDetail(b) {
  const el = $("#book-detail");
  el.classList.remove("hidden");
  const tagTitle = b.collectionName || b.name;
  const bookTagHtml = b.person
    ? `<span class="book-tag">《${tagTitle}》</span>`
    : "";
  const people = Array.isArray(b.people) ? b.people.filter((p) => p && p.name) : [];
  const gewuHomeBtn = currentSect === "gewu"
    ? `<button type="button" class="dh-back-btn" data-gewu-home-back>← 返回格物首页</button>`
    : "";
  const mythHomeBtn = currentSect === "myth"
    ? `<button type="button" class="dh-back-btn" data-myth-home-back>← 返回神话首页</button>`
    : "";
  const shiwenHomeBtn = currentSect === "shiwen"
    ? `<button type="button" class="dh-back-btn" data-shiwen-home-back>← 返回诗文首页</button>`
    : "";
  // 思想源流：按学派各书架、专题、按问题节点打开的书都带「返回思想首页」，回到学派「全部」总览
  const thoughtHomeBtn = !["shiwen", "gewu", "myth"].includes(currentSect)
    ? `<button type="button" class="dh-back-btn" data-thought-home-back>← 返回思想首页</button>`
    : "";
  const homeBackBtn = gewuHomeBtn || mythHomeBtn || shiwenHomeBtn || thoughtHomeBtn;

  let html;
  if (people.length > 1) {
    html = `<div class="detail-multi">
      <div class="detail-bookline detail-title-row">${bookTagHtml}${b.cardMeta ? `<span>${esc(b.cardMeta)}</span>` : ""}${homeBackBtn}</div>
      <div class="detail-people">${people.map((p) => {
        const portrait = p.portrait
          ? `<img class="detail-portrait person-portrait" src="../../data/portraits/${esc(p.portrait)}" alt="${esc(p.name)}">`
          : `<div class="detail-portrait person-portrait person-initial">${esc(p.name.slice(0, 1))}</div>`;
        return `<article class="person-block">
          <div class="person-head">
            ${portrait}
            <div class="person-id">
              <h2>${esc(p.name)}</h2>
              ${p.years ? `<div class="meta-line">${esc(p.years)}</div>` : ""}
            </div>
          </div>
          ${p.intro ? `<p class="person-intro">${esc(p.intro)}</p>` : ""}
        </article>`;
      }).join("")}</div>
    </div>`;
  } else {
    const portraitHtml = b.portrait
      ? `<img class="detail-portrait${isCollection(b) ? " collection-cover" : ""}" src="../../data/portraits/${b.portrait}" alt="${b.person || b.name}">`
      : `<div class="detail-icon">${b.icon || ""}</div>`;
    // 诗词类：书名号里应是作品集（《李太白集》），不是诗人姓名（《李白》）
    const singleBookTag = b.person ? `${bookTagHtml} · ` : "";
    html = `<div class="detail-head">${portraitHtml}<div class="detail-info">
      <div class="detail-title-row">
        <h2>${b.person || b.name}</h2>
        ${homeBackBtn}
      </div>
      <div class="meta">${singleBookTag}${(b.meta || "").replace(/^[^·]+·\s*/, "")}</div>
    </div></div>`;
  }
  if (people.length > 1) {
    // 多人档已经逐人拆开介绍，不再重复展示合并导语。
  } else if (b.intro) {
    html += `<p style="margin-bottom:10px;">${b.intro}</p>`;
  }
  if (b.core) {
    html += `<h4>核心思想</h4><div class="core-box"><p>${b.core}</p>`;
    if (b.kernel) html += `<p class="core-kernel"><span class="core-kernel-tag">思想内核</span>${b.kernel}</p>`;
    html += `</div>`;
  }
  // 思想源流「典籍导读」：典籍详情固定块（二版 3.2.4），全部 39 部；无导读数据时不占位
  html += `<div id="thought-guide-slot"></div>`;
  // 书籍结构：格物致知、神话异志，以及诗词板块里的作品集，都按篇目先后列「章节介绍」
  if ((currentSect === "gewu" || currentSect === "myth" || currentSect === "shiwen") && b.outline && b.outline.length) {
    // 以章节顺序介绍全书结构（不按时间，按篇目/卷次先后）
    html += `<h4>章节介绍</h4><ul class="timeline">`;
    html += b.outline.map((c, i) => `
      <li class="tl-item">
        <div class="tl-year">${String(i + 1).padStart(2, "0")}</div>
        <div class="tl-body">
          <div class="tl-event">${esc(compactVolumeLabel(c.title || ""))}</div>
          ${c.note ? `<div class="tl-note">${esc(c.note)}</div>` : ""}
        </div>
      </li>`).join("");
    html += `</ul>`;
  }
  // 时间线：人物卡是「人生时间线」；作品集与经文类记成书、刊刻、注疏的流转，标题作「流传小史」
  if (currentSect !== "gewu" && currentSect !== "myth" && b.timeline && b.timeline.length) {
    const tlTitle = b.timelineLabel || (isCollection(b) ? "流传小史" : "人生时间线");
    html += `<h4>${tlTitle}</h4><ul class="timeline">`;
    html += b.timeline.map(t => {
      const isHighlight = /★|转折点|悟道|入幕|亡国|之变/.test(t.event || "");
      return `
      <li class="tl-item ${isHighlight ? "tl-highlight" : ""}">
        <div class="tl-year">${t.year}</div>
        <div class="tl-body">
          <div class="tl-event">${t.event}</div>
          ${t.note ? `<div class="tl-note">${t.note}</div>` : ""}
          ${t.works && (Array.isArray(t.works) ? t.works.some(x => x && String(x).trim()) : String(t.works).trim()) ? `<div class="tl-works">代表作：${(Array.isArray(t.works) ? t.works : [t.works]).filter(x => x && String(x).trim()).map(x => { x = String(x).trim(); return x.startsWith('《') ? x : `《${x}》`; }).join("、")}</div>` : ""}
        </div>
      </li>`;
    }).join("");
    html += `</ul>`;
  }

  // 胶囊 tab：名篇精读 / 冷知识；篇外名句并入名篇精读底部
  const hasChapters = b.chapters && b.chapters.length;
  const hasFunFacts = b.funFacts && b.funFacts.length;
  const chips = [];
  if (hasChapters) chips.push({ key: "chapters", label: "名篇精读", color: "chip-facts" });
  if (hasFunFacts) chips.push({ key: "funfacts", label: "冷知识",   color: "chip-make" });
  if (chips.length) {
    const defaultTab = chips[0].key;
    html += `<div class="entry-chip-row">`;
    chips.forEach((c, i) => {
      html += `<button class="entry-chip ${c.color} ${i === 0 ? "active" : ""}" data-tab="${c.key}">${c.label}</button>`;
    });
    html += `</div>`;
    if (hasChapters) {
      html += `<div class="entry-panel" data-panel="chapters" style="${defaultTab === "chapters" ? "" : "display:none;"}">`;
      if (b.quotePolicy) html += `<div class="quote-policy">${esc(b.quotePolicy)}</div>`;
      html += renderChapterIndex(b);
      html += b.chapters.map((c, i) => {
        // 标题格式：典籍类加书名号前缀（《道德经》—— 第一章 · 道可道）；
        // 诗文类 c.title 已自带书名号（《将进酒》 · 约752年），不再加书名号但加诗人名前缀
        let titleHtml;
        if (c.title.startsWith("《")) {
          // 出处说明已自带总集/别集信息，不再重复显示“收录《…》”
          const collectionTail = (b.collectionName && !c.sourceRef) ? ` · <span class="title-collection">收录《${b.collectionName}》</span>` : "";
          titleHtml = `<div class="title">${compactVolumeLabel(c.title)}${collectionTail}</div>`;
        } else {
          titleHtml = `<div class="title">《${b.name}》—— ${compactVolumeLabel(c.title)}</div>`;
        }
        return `
        <div class="chapter" data-ch-i="${i}">
          <div class="chapter-title-row">${titleHtml}${quoteBadge(c.quoteStatus)}${chapterSourceHtml(c)}</div>
          ${c.context ? `<div class="context">${c.context}</div>` : ""}
          ${renderChapterBox("original", renderChapterOriginal(c), c.original, c.quoteStatus)}
          ${renderChapterBox("gloss", esc(c.gloss || ""), c.gloss)}
          ${renderReadingAids(c)}
          ${renderChapterNotes(c)}
          ${c.afterword ? `<div class="afterword"><span class="afterword-tag">点评</span>${c.afterword}</div>` : ""}
        </div>`;
      }).join("");
      html += renderBookExtras(b);
      html += `</div>`;
    }
    if (hasFunFacts) {
      html += `<div class="entry-panel" data-panel="funfacts" style="${defaultTab === "funfacts" ? "" : "display:none;"}">`;
      html += b.funFacts.map(f => {
        const text = typeof f === "string" ? f : (f.fact || f.text || "");
        return `<div class="funfact">${text}</div>`;
      }).join("");
      html += `</div>`;
    }
  }
  // 跨板块「延伸阅读」：内容页底部（二版 4.2），没有校对条目的页不占位
  html += `<div id="related-reading-slot"></div>`;
  el.innerHTML = html;
  const contentKey = relatedReadingKeyFor(b);
  mountThoughtGuide(el, thoughtGuideKeyFor(b));
  mountRelatedReading(el, contentKey);
  // 格物典藏详情：标题行右侧「返回格物首页」按钮
  const gewuHomeBtnEl = el.querySelector("[data-gewu-home-back]");
  if (gewuHomeBtnEl) gewuHomeBtnEl.addEventListener("click", returnToGewuHome);
  // 神话典籍详情：标题行右侧「返回神话首页」按钮
  const mythHomeBtnEl = el.querySelector("[data-myth-home-back]");
  if (mythHomeBtnEl) mythHomeBtnEl.addEventListener("click", returnToMythHome);
  // 诗文鉴赏详情：标题行右侧「返回诗文首页」按钮
  const shiwenHomeBtnEl = el.querySelector("[data-shiwen-home-back]");
  if (shiwenHomeBtnEl) shiwenHomeBtnEl.addEventListener("click", returnToShiwenHome);
  // 思想源流详情：标题行右侧「返回思想首页」按钮
  const thoughtHomeBtnEl = el.querySelector("[data-thought-home-back]");
  if (thoughtHomeBtnEl) thoughtHomeBtnEl.addEventListener("click", returnToThoughtHome);
  // 绑定胶囊切换
  el.querySelectorAll(".entry-chip").forEach(btn => {
    btn.addEventListener("click", () => {
      el.querySelectorAll(".entry-chip").forEach(x => x.classList.remove("active"));
      btn.classList.add("active");
      const key = btn.dataset.tab;
      el.querySelectorAll(".entry-panel").forEach(p => {
        p.style.display = (p.dataset.panel === key) ? "" : "none";
      });
    });
  });
  // 点正文里的金色名句，跳到同一章节的旁批
  el.querySelectorAll(".chapter-hl").forEach(mark => {
    const jump = () => {
      const chapter = mark.closest(".chapter");
      if (!chapter) return;
      const note = chapter.querySelector(`.hl-note[data-hl="${mark.dataset.hl}"]`);
      if (!note) return;
      chapter.querySelectorAll(".hl-note").forEach(n => n.classList.remove("active"));
      note.classList.add("active");
      note.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    mark.addEventListener("click", jump);
    mark.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        jump();
      }
    });
  });
}

/** 公案/问典回链原典：同一模块走 gewu.html，跨模块（如山海经）走 myth.html。 */
function bookRefHtml(bookId, bookName, sect) {
  if (!bookId) return "";
  const href = sect === "myth"
    ? `myth.html?tab=books&book=${encodeURIComponent(bookId)}`
    : `gewu.html?tab=books&book=${encodeURIComponent(bookId)}`;
  const label = bookName ? `读原典 《${esc(bookName)}》` : "读原典";
  return `<a class="book-ref-link" href="${href}">${label} →</a>`;
}

/** 公案年代：既兼容「西汉」也兼容「1103年」，避免渲染成「西元年」「1103年年」。 */
function caseDateLabel(value) {
  const s = String(value || "").trim();
  if (!s) return "";
  const dynasty = /^(先秦|秦|西汉|东汉|汉|三国|西晋|东晋|南北朝|隋|唐|五代|北宋|南宋|宋|元|明|清)$/;
  return /年$/.test(s) || dynasty.test(s) ? s : `${s}年`;
}

let activeCaseCat = null;
async function renderCases() {
  const list = $("#cases-list");
  const tabsEl = $("#case-tabs");
  if (!list || !tabsEl) return;
  // 分片按需加载：仅当公案 tab 为当前页时才拉 cases.json
  const needsLoad = bookData.cases && !Array.isArray(bookData.cases) && !!bookData.cases.src;
  if (needsLoad && currentPage !== "cases") return;
  if (needsLoad) {
    list.innerHTML = `<div class="lazy-loading">工艺公案加载中…</div>`;
    tabsEl.innerHTML = "";
    try {
      await ensureSection("cases");
      renderPeriodRow();
    } catch (e) {
      list.innerHTML = `<div class="lazy-error">公案加载失败，请稍后重试。</div>`;
      return;
    }
  }
  const allCases = bookData.cases || [];
  const cats = bookData.categories || [];
  if (!allCases.length) {
    list.innerHTML = `<div style="color:var(--muted);padding:30px;">该流派公案整理中…</div>`;
    tabsEl.innerHTML = "";
    return;
  }
  const isGewu = currentSect === "gewu";
  const periodCases = isGewu && currentPeriod !== "all"
    ? allCases.filter((c) => c.era === currentPeriod)
    : allCases;
  if (!periodCases.length) {
    tabsEl.innerHTML = "";
    list.innerHTML = `<div class="filter-empty"><div class="fe-main">「${esc(currentPeriod)}」暂无公案</div>`
      + `<div class="fe-sub">可以切回全部朝代，或换一个门类。</div>`
      + `<div class="fe-actions"><button class="fe-btn" data-gewu-reset="period">看全部朝代</button></div></div>`;
    return;
  }
  // 只显示有案件的分类，去掉数量为0的按钮；朝代筛选下数量随筛选联动
  const catsWithCases = cats.map(cat => ({
    ...cat,
    count: periodCases.filter(c => c.category === cat.id).length
  })).filter(c => c.count > 0);
  if (!activeCaseCat || !catsWithCases.some(c => c.id === activeCaseCat)) {
    activeCaseCat = catsWithCases[0] ? catsWithCases[0].id : null;
  }
  tabsEl.innerHTML = catsWithCases.map(cat => {
    return `<button class="case-tab${cat.id === activeCaseCat ? ' active' : ''}" data-cat="${cat.id}">${cat.name}<span class="case-tab-n">${cat.count}</span></button>`;
  }).join("");
  tabsEl.querySelectorAll(".case-tab").forEach(btn => {
    btn.addEventListener("click", () => {
      activeCaseCat = btn.dataset.cat;
      renderCases();
    });
  });
  const orderedCases = isGewu ? sortGewuByPeriod(periodCases) : periodCases;
  const list2 = orderedCases.filter(c => c.category === activeCaseCat);
  list.innerHTML = list2.map(c => {
    const people = (c.people || []).map(p =>
      `<div class="case-person"><div class="case-person-head"><b>${p.name}</b><span class="case-person-role">${p.role}</span></div><div class="case-person-note">${p.note}</div></div>`
    ).join("");
    const questions = (c.openQuestions || []).map(q => `
      <div class="case-question">
        <div class="q">❓ ${q.question}</div>
        <div class="ctx">${q.context || ""}</div>
        <div class="viewpoints">${(q.viewpoints || []).map(v => `<p>• ${v}</p>`).join("")}</div>
      </div>`).join("");
    const source = bookRefHtml(c.bookId, c.bookName, c.sect);
    return `
    <article class="case-card" data-id="${c.id}">
      <div class="case-head">
        <div class="case-title">⚖️ ${c.name}</div>
        <div class="case-date">${caseDateLabel(c.date)}</div>
      </div>
      <div class="case-summary">${c.summary}</div>
      ${source ? `<div class="case-source">${source}</div>` : ""}
      <div class="case-section"><b>背景介绍</b><p>${c.background}</p>
        ${c.nameOrigin ? `<p style="color:#8a7a5c;margin-top:8px"><i>名字的由来：</i>${c.nameOrigin}</p>` : ""}
      </div>
      ${people ? `<div class="case-section"><b>关键人物</b><div class="case-people">${people}</div></div>` : ""}
      <div class="case-section"><b>经过</b><p>${c.process}</p></div>
      <div class="case-section"><b>结果</b><p>${c.result}</p></div>
      <div class="case-section"><b>影响</b><p>${c.impact}</p></div>
      <div class="case-section"><b>想一想</b>${questions || "<p>（暂无开放讨论题）</p>"}</div>
    </article>`;
  }).join("");
}

let discIndex = 0;
let discEra = "__init__";

/** 横向筛选条：鼠标滚轮在条内时转为左右滚动；到两端后把页面滚动还给浏览器。 */
function bindHorizontalWheel(el) {
  if (!el || el.dataset.wheelBound === "1") return;
  el.dataset.wheelBound = "1";
  el.addEventListener("wheel", (e) => {
    if (el.scrollWidth <= el.clientWidth + 1) return;
    const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (!delta) return;
    const unit = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? el.clientWidth : 1;
    const max = el.scrollWidth - el.clientWidth;
    const next = Math.max(0, Math.min(max, el.scrollLeft + delta * unit));
    if (next === el.scrollLeft) return;
    e.preventDefault();
    el.scrollLeft = next;
  }, { passive: false });
}

/** 给书籍筛选条套上左右三角，样式沿用顶部流派条的 .sect-arrow。 */
let bookFilterArrows = null;

function ensureBookFilterArrows() {
  const bar = $("#book-filter");
  if (!bar) return null;
  if (bookFilterArrows) return bookFilterArrows;

  const shell = document.createElement("div");
  shell.className = "book-filter-shell";
  bar.parentNode.insertBefore(shell, bar);
  shell.appendChild(bar);

  const arrow = (dir) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sect-arrow book-filter-arrow " + (dir < 0 ? "sect-arrow-l" : "sect-arrow-r");
    btn.setAttribute("aria-label", dir < 0 ? "向左查看更多书目" : "向右查看更多书目");
    btn.setAttribute("aria-controls", "book-filter");
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="'
      + (dir < 0 ? "M16 3 L5 12 L16 21 Z" : "M8 3 L19 12 L8 21 Z")
      + '"/></svg>';
    btn.addEventListener("click", () => {
      const step = Math.max(120, Math.round(bar.clientWidth * 0.62));
      bar.scrollBy({ left: dir * step, behavior: "smooth" });
    });
    return btn;
  };

  const left = arrow(-1);
  const right = arrow(1);
  shell.insertBefore(left, bar);
  shell.appendChild(right);

  const sync = () => {
    if (!bar.children.length || bar.style.display === "none") {
      shell.hidden = true;
      return;
    }
    shell.hidden = false;
    const max = bar.scrollWidth - bar.clientWidth;
    const scrollable = max > 8;
    shell.classList.toggle("is-scrollable", scrollable);
    left.disabled = !scrollable || bar.scrollLeft <= 2;
    right.disabled = !scrollable || bar.scrollLeft >= max - 2;
  };

  bar.addEventListener("scroll", sync, { passive: true });
  window.addEventListener("resize", sync);
  if (typeof ResizeObserver === "function") new ResizeObserver(sync).observe(bar);
  bookFilterArrows = { shell, bar, left, right, sync };
  return bookFilterArrows;
}

/** 书籍筛选条：仅在神话图鉴/格物图鉴页显示，按书筛选图鉴 */
function renderBookFilter() {
  const bar = $("#book-filter");
  if (!bar) return;
  if (currentPage !== "artifacts") {
    bar.style.display = "none";
    bar.innerHTML = "";
    if (bookFilterArrows) bookFilterArrows.sync();
    return;
  }
  let books = bookData.books || [];
  // 顶部分类胶囊选中时，书籍胶囊同步过滤到该分类下的书
  if (currentEra !== "all") {
    books = books.filter((b) => b.category ? b.category === currentEra : b.era === currentEra);
  }
  // 格物：朝代辅助筛选同样收窄书籍胶囊
  if (currentSect === "gewu" && currentPeriod !== "all") {
    books = books.filter((b) => b.era === currentPeriod);
  }
  if (!books.length) { bar.style.display = "none"; if (bookFilterArrows) bookFilterArrows.sync(); return; }
  const all = bookData.artifacts || [];
  const rawItems = Array.isArray(all) ? all : [];
  // 全部按钮计数也按顶部分类（及格物朝代筛选）过滤
  const items = rawItems.filter((x) => {
    const catOk = currentEra === "all" || x.cat === currentEra;
    const periodOk = currentSect !== "gewu" || currentPeriod === "all" || x.era === currentPeriod;
    return catOk && periodOk;
  });
  const counts = {};
  for (const a of items) { const k = a.book || a.cat || a.from; if (k) counts[k] = (counts[k] || 0) + 1; }
  let html = `<button class="book-filter-btn${currentBook === "all" ? " active" : ""}" data-book="all">全部<em>${items.length}</em></button>`;
  for (const b of books) {
    const cn = b.name;
    const cnt = counts[cn] || 0;
    html += `<button class="book-filter-btn${currentBook === cn ? " active" : ""}" data-book="${esc(cn)}">${esc(cn)}<em>${cnt}</em></button>`;
  }
  bar.innerHTML = html;
  bar.style.display = "flex";
  bindHorizontalWheel(bar);
  const arrows = ensureBookFilterArrows();
  if (arrows) arrows.sync();
  bar.querySelectorAll(".book-filter-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      currentBook = btn.dataset.book;
      renderBookFilter();
      renderArtifacts();
    });
  });
}

/* ---------- 格物致知 · 朝代辅助筛选与门类源流 ---------- */

const GEWU_PAGE_UNIT = { books: "部", artifacts: "件", cases: "条", quiz: "题" };

/** 格致典籍是否停在首页（门类选「全部」→ 门类源流总览）。 */
function isGewuHome() {
  return currentSect === "gewu" && currentPage === "books" && currentEra === "all";
}

/** 切换格致典籍的首页总览 / 门类典籍列表：总览时收起典籍卡与详情，防止在途详情回填。 */
function syncGewuHomeView() {
  const home = $("#gewu-home");
  if (!home) return;
  const on = isGewuHome();
  home.classList.toggle("hidden", !on);
  const wrap = $("#books-scroll");
  if (wrap) wrap.classList.toggle("hidden", on);
  if (on) {
    bookOpenSeq++;
    stopBooksAutoDrift();
    const detail = $("#book-detail");
    if (detail) { detail.classList.add("hidden"); detail.innerHTML = ""; }
  }
}

/** 从格物典籍详情返回「格物典籍首页」：清空门类/时段筛选，回到全部的门类头像卡 + 总览 + 门类源流。 */
function returnToGewuHome() {
  if (currentSect !== "gewu" || currentPage !== "books") return;
  currentEra = "all";
  currentPeriod = "all";
  currentBook = "all";
  renderSect();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/** 格致典籍首页：顶部门类条下方是横排门类头像卡（取该门类最早典籍的画像作圆头像，同帝王首页头像卡），点卡进入该门类；总览卡给标题、规模统计、定位语与导语。 */
function renderGewuHome() {
  const strip = $("#gewu-home-strip");
  if (!strip) return;
  const books = bookData.books || [];
  const names = (bookData.categories && bookData.categories.length
    ? bookData.categories.map((c) => c.name)
    : Object.keys(GEWU_CAT_COLORS))
    .filter((name) => books.some((b) => b.category === name));
  const setStat = (id, n) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(n);
  };
  setStat("gw-home-stat-books", books.length);
  setStat("gw-home-stat-cats", names.length);
  setStat("gw-home-stat-lineages", lineageData && Array.isArray(lineageData.lineages) ? lineageData.lineages.length : 6);
  const sorted = sortGewuBooks(books);
  strip.innerHTML = names.map((name) => {
    const catBooks = sorted.filter((b) => b.category === name);
    const count = catBooks.length;
    const rep = catBooks[0];
    const portrait = rep && rep.portrait
      ? `<span class="gw-home-cat-portrait"><img src="../../data/portraits/${esc(rep.portrait)}" alt="" loading="lazy" decoding="async" width="84" height="84"></span>`
      : `<span class="gw-home-cat-portrait gw-home-cat-icon">${esc((rep && rep.icon) || name.slice(0, 1))}</span>`;
    const repLabel = rep ? `始于《${esc(rep.name)}》` : "";
    return `<button type="button" class="gw-home-cat" data-gewu-home-cat="${esc(name)}" style="--lc:${GEWU_CAT_COLORS[name] || "#8a4b1f"}">`
      + `${portrait}`
      + `<span class="gw-home-cat-name">${esc(name)}</span>`
      + `<span class="gw-home-cat-rep">${repLabel}</span>`
      + `<span class="gw-home-cat-count">收录 ${count} 部</span></button>`;
  }).join("");
  bindHorizontalWheel(strip);
}

/** 页内「朝代」筛选：选项与计数随当前门类/页面更新；只做辅助，不取代一级门类轴。 */
function renderPeriodRow() {
  const row = $("#gewu-period-row");
  const sel = $("#gewu-period-select");
  if (!row || !sel) return;
  // 格致典籍不设朝代筛选：门类即一级轴，门内典籍按八时段从早到晚排；朝代筛选只保留在图鉴/公案/问典等页内
  if (currentSect === "gewu" && currentPage === "books") {
    currentPeriod = "all";
    row.classList.add("hidden");
    return;
  }
  if (currentSect !== "gewu" || currentPage === "lineages" || currentPage === "map" || isGewuHome()) {
    row.classList.add("hidden");
    return;
  }
  row.classList.remove("hidden");
  let raw = null;
  if (currentPage === "books") raw = bookData.books || [];
  else if (currentPage === "artifacts") raw = Array.isArray(bookData.artifacts) ? bookData.artifacts : null;
  else if (currentPage === "cases") raw = Array.isArray(bookData.cases) ? bookData.cases : null;
  else if (currentPage === "quiz") raw = Array.isArray(bookData.discourses) ? bookData.discourses : null;
  const hasCounts = Array.isArray(raw);
  let items = [];
  if (hasCounts) {
    if (currentPage === "books") {
      items = currentEra === "all" ? raw : raw.filter((b) => b.category === currentEra);
    } else if (currentPage === "artifacts") {
      items = currentEra === "all" ? raw : raw.filter((x) => x.cat === currentEra);
    } else if (currentPage === "quiz") {
      items = currentEra === "all" ? raw : raw.filter((x) => x.category ? x.category === currentEra : x.era === currentEra);
    } else {
      items = raw;
    }
  }
  const counts = {};
  for (const x of items) {
    if (GEWU_ERAS.includes(x.era)) counts[x.era] = (counts[x.era] || 0) + 1;
  }
  if (!GEWU_ERAS.includes(currentPeriod)) currentPeriod = "all";
  const unit = GEWU_PAGE_UNIT[currentPage] || "条";
  let html = `<option value="all">全部朝代${hasCounts ? `（${items.length} ${unit}）` : ""}</option>`;
  for (const p of GEWU_ERAS) {
    const span = GEWU_ERA_YEARS[p] ? ` · ${GEWU_ERA_YEARS[p]}` : "";
    html += `<option value="${p}" title="${esc(span.slice(3))}">${p}${hasCounts ? `（${counts[p] || 0} ${unit}）` : ""}</option>`;
  }
  sel.innerHTML = html;
  sel.value = currentPeriod;
}

function ensureLineageData() {
  if (lineageData) return Promise.resolve(lineageData);
  if (lineageLoadP) return lineageLoadP;
  lineageLoadP = fetch(`../../data/gewu/lineages.json?v=${LINEAGE_VER}`)
    .then((r) => {
      if (!r.ok) throw new Error(`加载门类源流失败 (${r.status})`);
      return r.json();
    })
    .then((d) => { lineageData = d; return d; })
    .catch((err) => { lineageLoadP = null; throw err; });
  return lineageLoadP;
}

function applyGewuPeriodRow() {
  const row = $("#gewu-period-row");
  const sel = $("#gewu-period-select");
  if (!row || !sel) return;
  sel.addEventListener("change", () => {
    currentPeriod = GEWU_ERAS.includes(sel.value) ? sel.value : "all";
    currentBook = "all";
    renderSect();
    if (currentPage === "books") scrollBooksToTop();
  });
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-gewu-reset]");
    if (!btn) return;
    const what = btn.dataset.gewuReset;
    if (what === "period" || what === "all") currentPeriod = "all";
    if (what === "era" || what === "all") currentEra = "all";
    if (what === "book" || what === "all") currentBook = "all";
    renderSect();
  });
}

async function renderLineages() {
  const list = $("#lineages-list");
  if (!list) return;
  if (currentSect !== "gewu" || currentPage !== "books" || currentEra !== "all") return;
  if (lineageLoadFailed) {
    if (!list.querySelector(".lazy-error")) list.innerHTML = `<div class="lazy-error">门类源流加载失败，请稍后重试。</div>`;
    return;
  }
  if (!lineageData) {
    if (!list.dataset.loading) {
      list.dataset.loading = "1";
      list.innerHTML = `<div class="lazy-loading">门类源流加载中…</div>`;
    }
    try {
      await ensureLineageData();
    } catch (e) {
      lineageLoadFailed = true;
      if (currentSect === "gewu" && currentPage === "books" && currentEra === "all") list.innerHTML = `<div class="lazy-error">门类源流加载失败，请稍后重试。</div>`;
      return;
    } finally {
      delete list.dataset.loading;
    }
    if (currentSect !== "gewu" || currentPage !== "books" || currentEra !== "all") return;
  }
  const booksById = new Map((bookData.books || []).map((b) => [b.id, b]));
  const lineages = lineageData.lineages || [];
  list.innerHTML = lineages.map((ln) => {
    const color = GEWU_CAT_COLORS[ln.category] || "#8a4b1f";
    const nodes = (ln.nodes || []).map((n, idx) => {
      const b = booksById.get(n.bookId);
      if (!b) return "";
      const subParts = (b.dynasty && n.year && b.dynasty.includes(n.year))
        ? b.dynasty
        : [b.dynasty, n.year].filter(Boolean).join(" · ");
      return `<li class="lineage-item"><button type="button" class="lineage-node" data-book="${esc(n.bookId)}" style="--lc:${color}">`
        + `<span class="lineage-step" aria-hidden="true">${idx + 1}</span>`
        + `<span class="lineage-era"><b>${esc(b.era || "")}</b><em>${esc(subParts)}</em></span>`
        + `<span class="lineage-body"><span class="lineage-book">《${esc(b.name)}》</span><span class="lineage-turn">${esc(n.turn || "")}</span></span>`
        + `<span class="lineage-go">读原典</span></button></li>`;
    }).join("");
    const seal = String(ln.name || "").slice(0, 1);
    return `<section class="lineage-card" data-lineage="${esc(ln.id)}" style="--lc:${color}">`
      + `<header class="lineage-head"><span class="lineage-seal" aria-hidden="true">${esc(seal)}</span>`
      + `<div class="lineage-title-wrap"><h2 class="lineage-title">${esc(ln.name || "")}</h2>`
      + `<p class="lineage-sub">${esc(ln.subtitle || "")}</p></div>`
      + `<span class="lineage-count">${(ln.nodes || []).length} 站</span></header>`
      + `<p class="lineage-intro">${esc(ln.intro || "")}</p>`
      + `<ol class="lineage-track">${nodes}</ol></section>`;
  }).join("");
  renderGewuHome();
}

async function openGewuBookFromLineage(bookId) {
  if (!bookId) return;
  const book = (bookData.books || []).find((x) => x.id === bookId);
  if (!book) return;
  if (currentPage !== "books") {
    const booksTab = document.querySelector('.tab[data-page="books"]');
    if (booksTab) booksTab.click();
  }
  if (currentPage !== "books") return;
  // 门类源流首页不直接摊开典籍列表：切到该书所属门类，再定位到原典详情。
  if (currentEra !== (book.category || "all") || currentPeriod !== "all") {
    currentEra = book.category || "all";
    currentPeriod = "all";
    currentBook = "all";
    renderSect();
  }
  const selector = `#books-scroll .book-card[data-id="${bookId}"]`;
  const ok = await waitFor(() => document.querySelector(selector));
  if (!ok) return;
  const card = document.querySelector(selector);
  if (card) card.click();
}

(function initGewuLineageAndPeriod() {
  applyGewuPeriodRow();
  const home = $("#gewu-home");
  if (home) {
    home.addEventListener("click", (e) => {
      const catBtn = e.target.closest("[data-gewu-home-cat]");
      if (!catBtn || currentSect !== "gewu" || currentPage !== "books") return;
      const cat = catBtn.dataset.gewuHomeCat || "";
      if (!cat || currentEra === cat) return;
      currentEra = cat;
      currentPeriod = "all";
      currentBook = "all";
      renderSect();
      scrollBooksToTop();
    });
  }
  const box = $("#lineages-list");
  if (box) {
    box.addEventListener("click", (e) => {
      const node = e.target.closest(".lineage-node");
      if (!node) return;
      openGewuBookFromLineage(node.dataset.book || "");
    });
  }
})();

/* ---------- 神话异志 · 志怪典籍首页（文类演进 / 母题索引 / 条目流变） ---------- */

function isMythHome() {
  return currentSect === "myth" && currentPage === "books" && currentEra === "all";
}

/** 切换神话典籍首页 / 文类典籍列表：首页时收起典籍卡与详情，防止在途详情回填。 */
function syncMythHomeView() {
  const home = $("#myth-home");
  if (!home) return;
  const on = isMythHome();
  home.classList.toggle("hidden", !on);
  const wrap = $("#books-scroll");
  if (wrap) wrap.classList.toggle("hidden", on);
  if (on) {
    bookOpenSeq++;
    stopBooksAutoDrift();
    const detail = $("#book-detail");
    if (detail) { detail.classList.add("hidden"); detail.innerHTML = ""; }
  }
}

/** 从神话典籍详情回到「神话首页」：清空筛选，回到六段文类与母题索引首页。 */
function returnToMythHome() {
  if (currentSect !== "myth" || currentPage !== "books") return;
  currentEra = "all";
  currentBook = "all";
  renderSect();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function ensureMythHomeData() {
  if (mythHomeData) return Promise.resolve(mythHomeData);
  if (mythHomeLoadP) return mythHomeLoadP;
  mythHomeLoadP = fetch(`../../data/myth/home.json?v=${MYTH_HOME_VER}`)
    .then((r) => {
      if (!r.ok) throw new Error(`加载神话首页失败 (${r.status})`);
      return r.json();
    })
    .then((d) => { mythHomeData = d; return d; })
    .catch((err) => { mythHomeLoadP = null; throw err; });
  return mythHomeLoadP;
}

const MYTH_EVO_LABELS = [
  ["origin", "最早出处"],
  ["early", "早期形象"],
  ["later", "后世演变"],
  ["modern", "现代流行"],
  ["note", "原典与后人添加"],
];

/** 神话首页：六段文类头像卡 + 总览卡 + 文类演进 + 母题索引 + 重点条目流变。 */
function renderMythHome() {
  const home = $("#myth-home");
  if (!home || !isMythHome()) return;
  const stagesBox = $("#myth-stages-list");
  if (mythHomeLoadFailed) {
    if (stagesBox && !stagesBox.querySelector(".lazy-error")) {
      stagesBox.innerHTML = `<div class="lazy-error">神话首页加载失败，请稍后重试。</div>`;
    }
    return;
  }
  if (!mythHomeData) {
    if (stagesBox && !stagesBox.dataset.loading && !stagesBox.querySelector(".lazy-loading")) {
      stagesBox.dataset.loading = "1";
      stagesBox.innerHTML = `<div class="lazy-loading">神话首页加载中…</div>`;
    }
    ensureMythHomeData()
      .then(() => {
        delete stagesBox.dataset.loading;
        if (isMythHome()) renderMythHome();
      })
      .catch(() => {
        delete stagesBox.dataset.loading;
        mythHomeLoadFailed = true;
        if (isMythHome() && stagesBox) stagesBox.innerHTML = `<div class="lazy-error">神话首页加载失败，请稍后重试。</div>`;
      });
    return;
  }
  const books = bookData.books || [];
  const booksById = new Map(books.map((b) => [b.id, b]));
  const stages = mythHomeData.stages || [];
  const motifs = mythHomeData.motifs || [];
  const evolutions = mythHomeData.evolutions || [];
  const artifactCount = bookData.artifacts && typeof bookData.artifacts === "object"
    ? (bookData.artifacts.count || (Array.isArray(bookData.artifacts) ? bookData.artifacts.length : 0))
    : 0;
  const setStat = (id, n) => { const el = document.getElementById(id); if (el) el.textContent = String(n); };
  setStat("myth-home-stat-books", books.length);
  setStat("myth-home-stat-stages", stages.length);
  setStat("myth-home-stat-artifacts", artifactCount || 116);
  setStat("myth-home-stat-motifs", motifs.length);

  const strip = $("#myth-home-strip");
  if (strip) {
    strip.innerHTML = stages.map((st) => {
      const lead = booksById.get((st.books && st.books[0] && st.books[0].id) || "");
      const portrait = lead && lead.portrait
        ? `<span class="gw-home-cat-portrait"><img src="../../data/portraits/${esc(lead.portrait)}" alt="" loading="lazy" decoding="async" width="84" height="84"></span>`
        : `<span class="gw-home-cat-portrait gw-home-cat-icon">${esc((lead && lead.icon) || st.name.slice(0, 1))}</span>`;
      const color = MYTH_STAGE_COLORS[st.id] || "#8a4b1f";
      return `<button type="button" class="gw-home-cat" data-myth-home-cat="${esc(st.name)}" style="--lc:${color}">`
        + `${portrait}`
        + `<span class="gw-home-cat-name">${esc(st.name)}</span>`
        + `<span class="gw-home-cat-rep">${lead ? `始于《${esc(lead.name)}》` : ""}</span>`
        + `<span class="gw-home-cat-count">收录 ${(st.books || []).length} 部</span></button>`;
    }).join("");
    bindHorizontalWheel(strip);
  }

  if (stagesBox) {
    stagesBox.innerHTML = stages.map((st, i) => {
      const color = MYTH_STAGE_COLORS[st.id] || "#8a4b1f";
      const bookBtns = (st.books || []).map((entry) => {
        const b = booksById.get(entry.id);
        if (!b) return "";
        const pic = b.portrait
          ? `<img src="../../data/portraits/${esc(b.portrait)}" alt="" loading="lazy" decoding="async" width="52" height="52">`
          : `<span>${esc(b.icon || b.name.slice(0, 1))}</span>`;
        return `<button type="button" class="myth-stage-book" data-myth-book="${esc(b.id)}">`
          + `<span class="myth-stage-book-pic">${pic}</span>`
          + `<span class="myth-stage-book-main"><span class="myth-stage-book-title">《${esc(b.name)}》${b.person ? `<em>${esc(b.person)}</em>` : ""}</span>`
          + `<span class="myth-stage-book-note">${esc(entry.note || "")}</span></span>`
          + `<span class="myth-stage-book-go">读原典 →</span></button>`;
      }).join("");
      return `<section class="myth-stage-card" data-stage="${esc(st.id)}" style="--lc:${color}">`
        + `<header class="myth-stage-head">`
        + `<span class="myth-stage-no" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>`
        + `<div class="myth-stage-title-wrap"><h4 class="myth-stage-title">${esc(st.name)}`
        + `<span class="myth-stage-period">${esc(st.period || "")}</span></h4>`
        + `<p class="myth-stage-tagline">${esc(st.tagline || "")}</p></div>`
        + `<span class="myth-stage-count">${(st.books || []).length} 部典籍</span></header>`
        + `<div class="myth-stage-facts">`
        + `<div class="myth-stage-fact"><b>鬼神观</b><span>${esc(st.view || "")}</span></div>`
        + `<div class="myth-stage-fact"><b>叙事</b><span>${esc(st.form || "")}</span></div>`
        + `<div class="myth-stage-fact"><b>母题</b><span>${esc(st.motifs || "")}</span></div>`
        + `</div>`
        + `<div class="myth-stage-books">${bookBtns}</div></section>`;
    }).join("");
  }
  renderMythHomeMotifs();

  const evoBox = $("#myth-evolution-list");
  if (evoBox) {
    evoBox.innerHTML = evolutions.map((ev, i) => {
      const img = ev.image
        ? `<span class="myth-evo-thumb"><img src="../../data/portraits/artifacts-thumb/${esc(ev.image)}" data-fallback="../../data/portraits/artifacts/${esc(ev.image)}" alt="${esc(ev.name)}" loading="lazy" decoding="async" width="64" height="64"></span>`
        : "";
      const rows = MYTH_EVO_LABELS.map(([key, label]) => {
        const text = ev.stages && ev.stages[key];
        if (!text) return "";
        return `<div class="myth-evo-row${key === "note" ? " is-note" : ""}"><dt>${label}</dt><dd>${esc(text)}</dd></div>`;
      }).join("");
      return `<details class="myth-evo-item" data-evo="${esc(ev.id)}"${i === 0 ? " open" : ""}>`
        + `<summary class="myth-evo-summary">${img}`
        + `<span class="myth-evo-head"><span class="myth-evo-name">${esc(ev.name)}<em>《${esc(ev.book || "")}》</em></span>`
        + `<span class="myth-evo-hook">${esc(ev.hook || "")}</span></span>`
        + `<span class="myth-evo-toggle" aria-hidden="true"></span></summary>`
        + `<div class="myth-evo-body"><dl class="myth-evo-stages">${rows}</dl></div></details>`;
    }).join("");
  }
}

function renderMythHomeMotifs() {
  const grid = $("#myth-motif-grid");
  const detail = $("#myth-motif-detail");
  if (!grid || !detail || !mythHomeData) return;
  const motifs = mythHomeData.motifs || [];
  grid.innerHTML = motifs.map((m) => {
    const active = mythMotifSelected === m.id;
    return `<button type="button" class="myth-motif-card${active ? " active" : ""}" data-motif-id="${esc(m.id)}" aria-expanded="${active ? "true" : "false"}">`
      + `<span class="myth-motif-glyph" aria-hidden="true">${esc(m.glyph || m.name.slice(0, 1))}</span>`
      + `<span class="myth-motif-main"><span class="myth-motif-name">${esc(m.name)}</span>`
      + `<span class="myth-motif-line">${esc(m.oneLine || "")}</span></span>`
      + `<span class="myth-motif-origin">最早 · 《${esc((m.origin && m.origin.book) || "")}》</span></button>`;
  }).join("");
  const m = motifs.find((x) => x.id === mythMotifSelected);
  if (!m) {
    detail.classList.add("hidden");
    detail.innerHTML = "";
    return;
  }
  const occurrences = (m.occurrences || []).map((o) => {
    const book = o.bookId
      ? `<button type="button" class="myth-motif-book" data-myth-book="${esc(o.bookId)}">《${esc(o.book || "")}》</button>`
      : `<span class="myth-motif-book">《${esc(o.book || "")}》</span>`;
    return `<li class="myth-motif-occ">${book}<p>${esc(o.note || "")}</p></li>`;
  }).join("");
  const origin = m.origin || {};
  detail.classList.remove("hidden");
  detail.innerHTML = `<div class="myth-motif-detail-head">`
    + `<div><span class="myth-motif-detail-kicker">母题 · ${esc(m.name)}</span>`
    + `<h4 class="myth-motif-detail-title">${esc(m.name)}<em>${esc(m.oneLine || "")}</em></h4></div>`
    + `<button type="button" class="myth-motif-close" data-motif-close aria-label="收起母题详情">收起</button></div>`
    + `<div class="myth-motif-source"><span class="myth-motif-label">${m.quoteKind === "summary" ? "最早出处 · 节述" : "最早出处 · 原文节引"}</span>`
    + `<blockquote>${esc(origin.quote || "")}</blockquote>`
    + `<span class="myth-motif-cite">《${esc(origin.book || "")}》${origin.locus ? ` · ${esc(origin.locus)}` : ""}</span></div>`
    + `<ol class="myth-motif-track">${occurrences}</ol>`
    + `<p class="myth-motif-evolution"><b>流变</b>${esc(m.evolution || "")}</p>`;
}

async function openMythBookFromHome(bookId) {
  if (!bookId) return;
  const book = (bookData.books || []).find((x) => x.id === bookId);
  if (!book) return;
  if (currentPage !== "books") {
    const booksTab = document.querySelector('.tab[data-page="books"]');
    if (booksTab) booksTab.click();
  }
  if (currentPage !== "books") return;
  if (currentEra !== (book.category || "all") || currentBook !== "all") {
    currentEra = book.category || "all";
    currentBook = "all";
    renderSect();
  }
  const selector = `#books-scroll .book-card[data-id="${bookId}"]`;
  const ok = await waitFor(() => document.querySelector(selector));
  if (!ok) return;
  const card = document.querySelector(selector);
  if (card) card.click();
}

(function initMythHome() {
  const home = $("#myth-home");
  if (!home) return;
  home.addEventListener("click", (e) => {
    const catBtn = e.target.closest("[data-myth-home-cat]");
    if (catBtn) {
      if (currentSect !== "myth" || currentPage !== "books" || currentEra !== "all") return;
      const cat = catBtn.dataset.mythHomeCat || "";
      if (!cat) return;
      currentEra = cat;
      currentBook = "all";
      renderSect();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const bookBtn = e.target.closest("[data-myth-book]");
    if (bookBtn) {
      openMythBookFromHome(bookBtn.dataset.mythBook || "");
      return;
    }
    const closeBtn = e.target.closest("[data-motif-close]");
    if (closeBtn) {
      mythMotifSelected = "";
      renderMythHomeMotifs();
      return;
    }
    const motifBtn = e.target.closest("[data-motif-id]");
    if (motifBtn) {
      mythMotifSelected = motifBtn.dataset.motifId || "";
      renderMythHomeMotifs();
    }
  });
})();

/* ---------- 思想源流 · 总览首页（按学派且选「全部」时并入典籍长廊默认态） ---------- */

function isThoughtHome() {
  return currentSect === "all" && currentPage === "books" && currentView === "school";
}

/** 切换思想源流首页 / 学派典籍列表：首页时收起典籍卡与详情，防止在途详情回填。 */
function syncThoughtHomeView() {
  const home = $("#thought-home");
  if (!home) return;
  const on = isThoughtHome();
  home.classList.toggle("hidden", !on);
  const wrap = $("#books-scroll");
  if (wrap) {
    if (on) wrap.classList.add("hidden");
    else if (currentView === "school") wrap.classList.remove("hidden");
  }
  if (on) {
    bookOpenSeq++;
    stopBooksAutoDrift();
    const detail = $("#book-detail");
    if (detail) { detail.classList.add("hidden"); detail.innerHTML = ""; }
  }
}

/** 从思想典籍详情返回「思想源流首页」：清空学派/读法，回到「全部」的头像汇总卡 + 总览 + 学派源流。 */
function returnToThoughtHome() {
  if (!$("#thought-home") || currentPage !== "books") return;
  currentView = "school";
  currentBook = "all";
  if (currentSect !== "all") {
    loadSect("all");
  } else {
    renderSect();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function ensureThoughtHomeData() {
  if (thoughtHomeData) return Promise.resolve(thoughtHomeData);
  if (thoughtHomeLoadP) return thoughtHomeLoadP;
  thoughtHomeLoadP = fetch(`../../data/index/thought-home.json?v=${THOUGHT_HOME_VER}`)
    .then((r) => {
      if (!r.ok) throw new Error(`加载思想首页失败 (${r.status})`);
      return r.json();
    })
    .then((d) => { thoughtHomeData = d; return d; })
    .catch((err) => { thoughtHomeLoadP = null; throw err; });
  return thoughtHomeLoadP;
}

function ensureThoughtDebateData() {
  if (thoughtDebateData) return Promise.resolve(thoughtDebateData);
  if (thoughtDebateLoadP) return thoughtDebateLoadP;
  thoughtDebateLoadP = fetch(`../../data/index/thought-debates.json?v=${THOUGHT_DEBATE_VER}`)
    .then((r) => {
      if (!r.ok) throw new Error(`加载师承与论争失败 (${r.status})`);
      return r.json();
    })
    .then((d) => { thoughtDebateData = d; return d; })
    .catch((err) => { thoughtDebateLoadP = null; throw err; });
  return thoughtDebateLoadP;
}

function ensureThoughtZhuziData() {
  if (thoughtZhuziData) return Promise.resolve(thoughtZhuziData);
  if (thoughtZhuziLoadP) return thoughtZhuziLoadP;
  thoughtZhuziLoadP = fetch(`../../data/index/thought-zhuzi-schools.json?v=${THOUGHT_ZHUZI_VER}`)
    .then((r) => {
      if (!r.ok) throw new Error(`加载诸子内部派别失败 (${r.status})`);
      return r.json();
    })
    .then((d) => { thoughtZhuziData = d; return d; })
    .catch((err) => { thoughtZhuziLoadP = null; throw err; });
  return thoughtZhuziLoadP;
}

/** 思想典籍深链地址：壳层内跳到顶层壳页带 module=guoxue，独立页直接落到本页 query。 */
function thoughtBookHref(bookId) {
  const qs = new URLSearchParams();
  const inFrame = !!(window.top && window.top !== window.self);
  if (inFrame) qs.set("module", "guoxue");
  qs.set("tab", "books");
  qs.set("book", bookId);
  return (inFrame ? "../index.html?" : "?") + qs.toString();
}

function renderThoughtDebateDetail(debate, idx, total, booksById) {
  const nodes = Array.isArray(debate.nodes) ? debate.nodes : [];
  const points = Array.isArray(debate.points) ? debate.points : [];
  const top = (window.top && window.top !== window.self) ? ' target="_top"' : "";
  const branchHtml = nodes.map((n, i) => {
    const book = booksById.get(n.book || "");
    const bookName = book && book.name ? `《${book.name}》` : "原典";
    const link = n.book
      ? `<a class="thought-debate-branch-link" href="${esc(thoughtBookHref(n.book))}"${top} data-book="${esc(n.book)}">读${esc(bookName)} →</a>`
      : "";
    return `<div class="thought-debate-branch">`
      + `<div class="thought-debate-branch-head"><span class="thought-debate-branch-no">${String(i + 1).padStart(2, "0")}</span>`
      + `<b>${esc(n.name || "")}</b><em>${esc(n.role || "")}</em></div>`
      + `<p>${esc(n.text || "")}</p>${link}</div>`;
  }).join("");
  const pointHtml = points.map((p) =>
    `<div class="thought-debate-point"><span class="thought-debate-point-label">${esc(p.label || "")}</span>`
    + `<p>${esc(p.text || "")}</p></div>`).join("");
  return `<article class="thought-debate-detail" style="--lc:${esc(debate.color || "#8a5b2b")}">`
    + `<header class="thought-debate-detail-head"><div class="thought-debate-detail-title">`
    + `<div class="thought-debate-detail-kicker">师承与论争 · 第 ${idx + 1} / ${total} 组 · ${esc(debate.period || "")}</div>`
    + `<h4>${esc(debate.title || "")}</h4></div></header>`
    + `<p class="thought-debate-summary">${esc(debate.summary || "")}</p>`
    + `<div class="thought-debate-graph">`
    + `<div class="thought-debate-hub"><span class="thought-debate-hub-label">共同问题</span>`
    + `<p class="thought-debate-hub-q">${esc(debate.question || "")}</p></div>`
    + `<div class="thought-debate-down" aria-hidden="true"><span>各家回应</span></div>`
    + `<div class="thought-debate-branches" style="--cols:${Math.max(1, nodes.length)}">${branchHtml}</div>`
    + `</div>`
    + (pointHtml ? `<div class="thought-debate-points">${pointHtml}</div>` : "")
    + `</article>`;
}

/** 渲染思想首页「师承与论争」：顶部 6 个话题胶囊 + 当前话题的问题—回应关系图与短文。 */
function renderThoughtDebates() {
  const chips = $("#thought-debate-chips");
  const panel = $("#thought-debate-panel");
  if (!chips || !panel) return;
  if (thoughtDebateLoadFailed) {
    chips.innerHTML = "";
    panel.innerHTML = `<div class="lazy-error">师承与论争内容加载失败，请稍后刷新重试。</div>`;
    return;
  }
  if (!thoughtDebateData) {
    if (!panel.querySelector(".lazy-loading")) panel.innerHTML = `<div class="lazy-loading">师承与论争加载中…</div>`;
    ensureThoughtDebateData()
      .then(() => { if (thoughtDebateData) renderThoughtDebates(); })
      .catch(() => { thoughtDebateLoadFailed = true; if ($("#thought-debate-panel")) renderThoughtDebates(); });
    return;
  }
  const debates = Array.isArray(thoughtDebateData.debates) ? thoughtDebateData.debates : [];
  if (!debates.length) { chips.innerHTML = ""; panel.innerHTML = ""; return; }
  if (!debates.some((d) => d.id === thoughtDebateSel)) thoughtDebateSel = debates[0].id;
  const idx = Math.max(0, debates.findIndex((d) => d.id === thoughtDebateSel));
  const active = debates[idx];
  chips.innerHTML = debates.map((d) => {
    const shortName = String(d.title || "").split("：")[0] || d.title || "";
    return `<button type="button" class="thought-debate-chip${d.id === active.id ? " active" : ""}" role="tab" aria-selected="${d.id === active.id ? "true" : "false"}" data-thought-debate="${esc(d.id)}" style="--lc:${esc(d.color || "#8a5b2b")}">`
      + `<b>${esc(shortName)}</b><span>${esc(String(d.period || "").split(" · ")[0])}</span></button>`;
  }).join("");
  const booksById = new Map((bookData.books || []).map((b) => [b.id, b]));
  panel.innerHTML = renderThoughtDebateDetail(active, idx, debates.length, booksById);
}

/** 渲染思想首页「诸子内部派别」：共同问题 + 七家切换 + 当前一家的局势/主张/交锋/后世 + 七家争点对照。 */
function renderThoughtZhuzi() {
  const body = $("#thought-zhuzi-body");
  if (!body) return;
  if (thoughtZhuziLoadFailed) {
    body.innerHTML = `<div class="lazy-error">诸子内部派别加载失败，请稍后刷新重试。</div>`;
    return;
  }
  if (!thoughtZhuziData) {
    if (!body.querySelector(".lazy-loading")) body.innerHTML = `<div class="lazy-loading">诸子内部派别加载中…</div>`;
    ensureThoughtZhuziData()
      .then(() => { if (thoughtZhuziData) renderThoughtZhuzi(); })
      .catch(() => { thoughtZhuziLoadFailed = true; renderThoughtZhuzi(); });
    return;
  }
  const schools = Array.isArray(thoughtZhuziData.schools) ? thoughtZhuziData.schools : [];
  if (!schools.length) { body.innerHTML = ""; return; }
  if (!schools.some((s) => s.id === thoughtZhuziSel)) thoughtZhuziSel = schools[0].id;
  const idx = Math.max(0, schools.findIndex((s) => s.id === thoughtZhuziSel));
  const active = schools[idx];
  const booksById = new Map((bookData.books || []).map((b) => [b.id, b]));
  const activeBook = booksById.get(active.book || "");
  const activeBookName = activeBook && activeBook.name ? `《${activeBook.name}》` : "原典";
  const top = (window.top && window.top !== window.self) ? ' target="_top"' : "";
  const overview = `<div class="thought-zhuzi-overview">`
    + `<div class="thought-zhuzi-hub"><span class="thought-zhuzi-hub-label">共同问题</span>`
    + `<p class="thought-zhuzi-hub-q">${esc(thoughtZhuziData.question || "")}</p></div>`
    + `<p class="thought-zhuzi-summary">${esc(thoughtZhuziData.summary || "")}</p></div>`;
  const chips = schools.map((s) =>
    `<button type="button" class="thought-zhuzi-chip${s.id === active.id ? " active" : ""}" role="tab" aria-selected="${s.id === active.id ? "true" : "false"}" data-thought-zhuzi="${esc(s.id)}" style="--lc:${esc(s.color || "#4b5f73")}">`
    + `<b>${esc(s.name || "")}</b><span>${esc(s.rep || "")} · ${esc(s.period || "")}</span></button>`).join("");
  const factRows = [
    ["时代局势", active.context || ""],
    ["核心主张", active.claim || ""],
    ["与谁交锋", active.debate || ""],
    ["后世去向", active.legacy || ""],
  ].map(([label, text]) =>
    `<div class="thought-zhuzi-fact"><span class="thought-zhuzi-fact-label">${esc(label)}</span><p>${esc(text)}</p></div>`).join("");
  const bookLink = active.book
    ? `<a class="thought-zhuzi-book-link" href="${esc(thoughtBookHref(active.book))}"${top} data-book="${esc(active.book)}">读${esc(activeBookName)} →</a>`
    : "";
  const detail = `<article class="thought-zhuzi-detail" style="--lc:${esc(active.color || "#4b5f73")}">`
    + `<header class="thought-zhuzi-detail-head">`
    + `<span class="thought-zhuzi-detail-seal" aria-hidden="true">${esc(active.seal || active.name.slice(0, 1))}</span>`
    + `<div class="thought-zhuzi-detail-title">`
    + `<div class="thought-zhuzi-detail-kicker">诸子内部派别 · 第 ${idx + 1} / ${schools.length} 家 · ${esc(active.period || "")}</div>`
    + `<h4>${esc(active.name || "")}<span>代表 ${esc(active.rep || "")}</span></h4></div>${bookLink}</header>`
    + `<div class="thought-zhuzi-facts">${factRows}</div></article>`;
  const points = Array.isArray(thoughtZhuziData.points) ? thoughtZhuziData.points : [];
  const pointsHtml = points.length
    ? `<div class="thought-zhuzi-points"><h4>同一乱世，七家争什么</h4><div class="thought-zhuzi-point-grid">`
      + points.map((p) => `<div class="thought-zhuzi-point"><span class="thought-zhuzi-point-label">${esc(p.label || "")}</span><p>${esc(p.text || "")}</p></div>`).join("")
      + `</div></div>`
    : "";
  body.innerHTML = overview + `<div class="thought-zhuzi-chips" role="tablist" aria-label="诸子内部派别">${chips}</div>` + detail + pointsHtml;
}

/** 思想源流首页：六类书架头像卡（取代表典籍画像）+ 总览卡统计 + 学派源流导读 + 诸子内部派别 + 师承与论争。 */
function renderThoughtHome() {
  const home = $("#thought-home");
  if (!home || !isThoughtHome()) return;
  const listBox = $("#thought-school-list");
  const strip = $("#thought-home-strip");
  if (thoughtHomeLoadFailed) {
    if (listBox && !listBox.querySelector(".lazy-error")) {
      listBox.innerHTML = `<div class="lazy-error">思想首页加载失败，请稍后重试。</div>`;
    }
    return;
  }
  if (!thoughtHomeData) {
    if (listBox && listBox.dataset.loading !== "1" && !listBox.querySelector(".lazy-loading")) {
      listBox.dataset.loading = "1";
      listBox.innerHTML = `<div class="lazy-loading">思想首页加载中…</div>`;
    }
    ensureThoughtHomeData()
      .then(() => {
        if (listBox) delete listBox.dataset.loading;
        if (isThoughtHome()) renderThoughtHome();
      })
      .catch(() => {
        if (listBox) delete listBox.dataset.loading;
        thoughtHomeLoadFailed = true;
        if (isThoughtHome() && listBox) listBox.innerHTML = `<div class="lazy-error">思想首页加载失败，请稍后重试。</div>`;
      });
    return;
  }
  const books = bookData.books || [];
  const booksById = new Map(books.map((b) => [b.id, b]));
  const schools = thoughtHomeData.schools || [];
  const setStat = (id, n) => { const el = document.getElementById(id); if (el) el.textContent = String(n); };
  setStat("thought-home-stat-books", books.length);
  setStat("thought-home-stat-schools", schools.filter((s) => s.id !== "thread").length || 5);
  setStat("thought-home-stat-concepts", conceptData && Array.isArray(conceptData.concepts) ? conceptData.concepts.length : 30);
  setStat("thought-home-stat-threads", threadData && Array.isArray(threadData.threads) ? threadData.threads.length : 6);
  const countFor = (id) => books.filter((b) => b._sect === id).length;
  if (strip) {
    strip.innerHTML = schools.map((s) => {
      const rep = booksById.get(s.repBookId || "");
      const portrait = rep && rep.portrait
        ? `<span class="gw-home-cat-portrait"><img src="../../data/portraits/${esc(rep.portrait)}" alt="" loading="lazy" decoding="async" width="84" height="84"></span>`
        : `<span class="gw-home-cat-portrait gw-home-cat-icon">${esc(s.seal || s.name.slice(0, 1))}</span>`;
      return `<button type="button" class="gw-home-cat" data-thought-home-cat="${esc(s.id)}" style="--lc:${esc(s.color || "#8a5b2b")}">`
        + `${portrait}`
        + `<span class="gw-home-cat-name">${esc(s.name)}</span>`
        + `<span class="gw-home-cat-rep">${esc(s.rep || "")}</span>`
        + `<span class="gw-home-cat-count">收录 ${countFor(s.id)} 部</span></button>`;
    }).join("");
    bindHorizontalWheel(strip);
  }
  if (listBox) {
    listBox.innerHTML = schools.map((s) => {
      const color = s.color || "#8a5b2b";
      const steps = (s.steps || []).map((step, j) =>
        `<li class="thought-school-step"><b>${String(j + 1).padStart(2, "0")}</b>${esc(step)}</li>`).join("");
      return `<section class="thought-school-card" style="--lc:${esc(color)}">`
        + `<header class="thought-school-head">`
        + `<span class="thought-school-seal" aria-hidden="true">${esc(s.seal || s.name.slice(0, 1))}</span>`
        + `<div class="thought-school-title-wrap"><h4 class="thought-school-title">${esc(s.name)}`
        + `<span class="thought-school-period">${esc(s.period || "")}</span></h4>`
        + `<p class="thought-school-tagline">${esc(s.tagline || "")}</p></div>`
        + `<span class="thought-school-count">${countFor(s.id)} 部典籍</span></header>`
        + `<p class="thought-school-desc">${esc(s.desc || "")}</p>`
        + `<ul class="thought-school-steps">${steps}</ul>`
        + `<button type="button" class="thought-school-go" data-thought-home-cat="${esc(s.id)}">读${esc(s.name)} →</button>`
        + `</section>`;
    }).join("");
  }
  renderThoughtZhuzi();
  renderThoughtDebates();
}

(function initThoughtHome() {
  const home = $("#thought-home");
  if (!home) return;
  home.addEventListener("click", (e) => {
    const zbtn = e.target.closest("[data-thought-zhuzi]");
    if (zbtn && isThoughtHome()) {
      thoughtZhuziSel = zbtn.dataset.thoughtZhuzi || "";
      renderThoughtZhuzi();
      return;
    }
    const dbtn = e.target.closest("[data-thought-debate]");
    if (dbtn && isThoughtHome()) {
      thoughtDebateSel = dbtn.dataset.thoughtDebate || "";
      renderThoughtDebates();
      return;
    }
    const btn = e.target.closest("[data-thought-home-cat]");
    if (!btn || !isThoughtHome()) return;
    const cat = btn.dataset.thoughtHomeCat || "";
    if (!cat || !SECT_META[cat]) return;
    currentView = "school";
    currentBook = "all";
    loadSect(cat);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
})();

/* ---------- 诗文鉴赏 · 总览首页（体裁选「全部」且停在人物主线时并入作者长廊默认态） ---------- */

function isShiwenHome() {
  return currentSect === "shiwen" && currentPage === "books" && currentGenre === "all" && currentShelf === "person";
}

/** 切换诗文首页 / 体裁作者列表：首页时收起典籍卡、详情与页头口径条，防止在途详情回填。 */
function syncShiwenHomeView() {
  const home = $("#shiwen-home");
  if (!home) return;
  const on = isShiwenHome();
  home.classList.toggle("hidden", !on);
  const wrap = $("#books-scroll");
  if (wrap) wrap.classList.toggle("hidden", on);
  const scope = $("#shiwen-scope");
  if (scope) scope.classList.toggle("hidden", on);
  if (on) {
    bookOpenSeq++;
    stopBooksAutoDrift();
    const detail = $("#book-detail");
    if (detail) { detail.classList.add("hidden"); detail.innerHTML = ""; }
  }
}

/** 从诗文详情返回「诗文鉴赏首页」：清空体裁/书架筛选，回到「全部」的六卷头像卡 + 总览 + 六卷脉络。 */
function returnToShiwenHome() {
  if (!$("#shiwen-home") || currentPage !== "books") return;
  currentGenre = "all";
  currentShelf = "person";
  currentEra = "all";
  currentBook = "all";
  renderSect();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function ensureShiwenHomeData() {
  if (shiwenHomeData) return Promise.resolve(shiwenHomeData);
  if (shiwenHomeLoadP) return shiwenHomeLoadP;
  shiwenHomeLoadP = fetch(`../../data/shiwen/home.json?v=${SHIWEN_HOME_VER}`)
    .then((r) => {
      if (!r.ok) throw new Error(`加载诗文首页失败 (${r.status})`);
      return r.json();
    })
    .then((d) => { shiwenHomeData = d; return d; })
    .catch((err) => { shiwenHomeLoadP = null; throw err; });
  return shiwenHomeLoadP;
}

/** 诗文首页：六卷头像卡（取代表文人画像）+ 总览卡统计 + 六卷脉络导读。 */
function renderShiwenHome() {
  const home = $("#shiwen-home");
  if (!home || !isShiwenHome()) return;
  const listBox = $("#shiwen-genre-list");
  const strip = $("#shiwen-home-strip");
  if (shiwenHomeLoadFailed) {
    if (listBox && !listBox.querySelector(".lazy-error")) {
      listBox.innerHTML = `<div class="lazy-error">诗文首页加载失败，请稍后重试。</div>`;
    }
    return;
  }
  if (!shiwenHomeData) {
    if (listBox && listBox.dataset.loading !== "1" && !listBox.querySelector(".lazy-loading")) {
      listBox.dataset.loading = "1";
      listBox.innerHTML = `<div class="lazy-loading">诗文首页加载中…</div>`;
    }
    ensureShiwenHomeData()
      .then(() => {
        if (listBox) delete listBox.dataset.loading;
        if (isShiwenHome()) renderShiwenHome();
      })
      .catch(() => {
        if (listBox) delete listBox.dataset.loading;
        shiwenHomeLoadFailed = true;
        if (isShiwenHome() && listBox) listBox.innerHTML = `<div class="lazy-error">诗文首页加载失败，请稍后重试。</div>`;
      });
    return;
  }
  const books = bookData.books || [];
  const booksById = new Map(books.map((b) => [b.id, b]));
  const genres = shiwenHomeData.genres || [];
  const setStat = (id, n) => { const el = document.getElementById(id); if (el) el.textContent = String(n); };
  const collections = books.filter(isCollection).length;
  setStat("shiwen-home-stat-books", books.length);
  setStat("shiwen-home-stat-genres", genres.length);
  setStat("shiwen-home-stat-persons", books.length - collections);
  setStat("shiwen-home-stat-collections", collections);
  const countFor = (id) => books.filter((b) => bookMainGenre(b) === id).length;
  if (strip) {
    strip.innerHTML = genres.map((g) => {
      const rep = booksById.get(g.repBookId || "");
      const portrait = rep && rep.portrait
        ? `<span class="gw-home-cat-portrait"><img src="../../data/portraits/${esc(rep.portrait)}" alt="" loading="lazy" decoding="async" width="84" height="84"></span>`
        : `<span class="gw-home-cat-portrait gw-home-cat-icon">${esc(g.seal || g.name.slice(0, 1))}</span>`;
      return `<button type="button" class="gw-home-cat" data-shiwen-home-genre="${esc(g.id)}" style="--lc:${esc(g.color || "#8a5b2b")}">`
        + `${portrait}`
        + `<span class="gw-home-cat-name">${esc(g.name)}</span>`
        + `<span class="gw-home-cat-rep">${esc(g.rep || "")}</span>`
        + `<span class="gw-home-cat-count">收录 ${countFor(g.id)} 部</span></button>`;
    }).join("");
    bindHorizontalWheel(strip);
  }
  if (listBox) {
    listBox.innerHTML = genres.map((g) => {
      const color = g.color || "#8a5b2b";
      const steps = (g.steps || []).map((step, j) =>
        `<li class="shiwen-genre-step"><b>${String(j + 1).padStart(2, "0")}</b>${esc(step)}</li>`).join("");
      return `<section class="shiwen-genre-card" style="--lc:${esc(color)}">`
        + `<header class="shiwen-genre-head">`
        + `<span class="shiwen-genre-seal" aria-hidden="true">${esc(g.seal || g.name.slice(0, 1))}</span>`
        + `<div class="shiwen-genre-title-wrap"><h4 class="shiwen-genre-title">${esc(g.name)}`
        + `<span class="shiwen-genre-period">${esc(g.period || "")}</span></h4>`
        + `<p class="shiwen-genre-tagline">${esc(g.tagline || "")}</p></div>`
        + `<span class="shiwen-genre-count">${countFor(g.id)} 部选本</span></header>`
        + `<p class="shiwen-genre-desc">${esc(g.desc || "")}</p>`
        + `<ul class="shiwen-genre-steps">${steps}</ul>`
        + `<button type="button" class="shiwen-genre-go" data-shiwen-home-genre="${esc(g.id)}">读${esc(g.name)} →</button>`
        + `</section>`;
    }).join("");
  }
  renderShiwenPaths();
}

/* ---------- 诗文鉴赏 3.3.5：诗体线 + 主题线（只做站内精选目录，不加页签/模块） ---------- */

function ensureShiwenPathsData() {
  if (shiwenPathsData) return Promise.resolve(shiwenPathsData);
  if (shiwenPathsLoadP) return shiwenPathsLoadP;
  shiwenPathsLoadP = fetch(`../../data/shiwen/paths.json?v=${SHIWEN_PATHS_VER}`)
    .then((r) => {
      if (!r.ok) throw new Error(`加载诗文阅读线索失败 (${r.status})`);
      return r.json();
    })
    .then((d) => { shiwenPathsData = d; return d; })
    .catch((err) => { shiwenPathsLoadP = null; throw err; });
  return shiwenPathsLoadP;
}

function shiwenPathHref(bookId, chapterIdx) {
  const qs = new URLSearchParams();
  const inFrame = !!(window.top && window.top !== window.self);
  if (inFrame) qs.set("module", "shici");
  qs.set("tab", "books");
  qs.set("book", bookId);
  qs.set("chapter", String(chapterIdx));
  return (inFrame ? "../index.html?" : "?") + qs.toString();
}

function shiwenPathBookLabel(book) {
  if (!book) return "";
  return book.cardType === "collection" ? `《${book.name}》` : (book.name || "");
}

function renderShiwenPathWorks(works, booksById) {
  const top = (window.top && window.top !== window.self) ? ' target="_top"' : "";
  return `<div class="shiwen-path-works">${(Array.isArray(works) ? works : []).map((w) => {
    const book = booksById.get(w.book);
    const srcLabel = shiwenPathBookLabel(book);
    return `<a class="shiwen-path-work" href="${esc(shiwenPathHref(w.book, w.chapter))}"${top} data-book="${esc(w.book)}" data-chapter="${esc(String(w.chapter))}">`
      + `<span class="shiwen-path-work-main"><b>${esc(w.label || "")}</b>`
      + `<span class="shiwen-path-work-note">${esc(w.note || "")}</span></span>`
      + `<span class="shiwen-path-work-src">${esc(srcLabel)} →</span></a>`;
  }).join("")}</div>`;
}

function renderShiwenPathDetail(entry, mode, idx, total, booksById) {
  const kicker = mode === "form" ? `诗体线 · 第 ${idx + 1} 段` : `主题线 · ${idx + 1} / ${total}`;
  const period = mode === "form" && entry.period ? `<span class="shiwen-path-detail-period">${esc(entry.period)}</span>` : "";
  const works = Array.isArray(entry.works) ? entry.works : [];
  return `<article class="shiwen-path-detail" style="--lc:${esc(entry.color || "#a0762c")}">`
    + `<header class="shiwen-path-detail-head">`
    + `<div class="shiwen-path-detail-title"><div class="shiwen-path-detail-kicker">${esc(kicker)}</div>`
    + `<h4>${esc(entry.name || "")}${period}</h4></div>`
    + `<span class="shiwen-path-detail-count">选 ${works.length} 篇</span></header>`
    + `<p class="shiwen-path-detail-summary">${esc(entry.summary || "")}</p>`
    + renderShiwenPathWorks(works, booksById)
    + `</article>`;
}

const SHIWEN_CHRONO_SHORT = { "诗": "诗", "词": "词", "曲": "曲", "赋": "赋", "文": "文", "小说": "小说" };

function shiwenChronoBooks(period, books) {
  return (Array.isArray(books) ? books : []).filter((b) => {
    if (!b || b.era !== period.matchEra) return false;
    if (period.matchCard && !String(b.cardMeta || "").includes(period.matchCard)) return false;
    return true;
  });
}

function renderShiwenChronologyHtml(paths, books) {
  const chrono = paths && paths.chronology;
  const periods = chrono && Array.isArray(chrono.periods) ? chrono.periods : [];
  if (!periods.length) return "";
  const cards = periods.map((p, i) => {
    const list = shiwenChronoBooks(p, books);
    const counts = {};
    for (const g of GENRE_ORDER) counts[g] = 0;
    for (const b of list) if (Object.prototype.hasOwnProperty.call(counts, b.mainGenre)) counts[b.mainGenre] += 1;
    const total = list.length;
    const on = GENRE_ORDER.filter((g) => counts[g] > 0);
    const missing = GENRE_ORDER.filter((g) => !counts[g]);
    const badge = total ? `已收 ${total} 部` : "未收";
    const chips = GENRE_ORDER.map((g) => {
      const n = counts[g] || 0;
      return `<span class="shiwen-chrono-genre ${n ? "is-on" : "is-off"}"><b>${esc(SHIWEN_CHRONO_SHORT[g] || g)}</b><i>${n ? `已收${n}` : "未收"}</i></span>`;
    }).join("");
    const aria = `${p.name || ""}（${p.span || ""}）：${badge}${on.length ? "；已收 " + on.map((g) => `${g}${counts[g]}部`).join("、") : ""}${missing.length ? "；未收 " + missing.join("、") : ""}`;
    return `<article class="shiwen-chrono-node${total ? "" : " is-off"}" role="listitem" style="--cc:${esc(p.color || "#a0762c")}" aria-label="${esc(aria)}">`
      + `<div class="shiwen-chrono-top"><span class="shiwen-chrono-no">${String(i + 1).padStart(2, "0")}</span><span class="shiwen-chrono-badge${total ? "" : " is-off"}">${esc(badge)}</span></div>`
      + `<div class="shiwen-chrono-name"><b>${esc(p.name || "")}</b><em>${esc(p.span || "")}</em></div>`
      + `<p class="shiwen-chrono-sum">${esc(p.summary || "")}</p>`
      + `<div class="shiwen-chrono-genres">${chips}</div></article>`;
  }).join("");
  return `<div class="shiwen-chrono-head"><div class="shiwen-chrono-title"><span class="shiwen-chrono-kicker">${esc(chrono.title || "诗史时间线")}</span><p class="shiwen-chrono-sub">${esc(chrono.subtitle || "")}</p></div><span class="shiwen-chrono-legend" aria-hidden="true"><i class="is-on"></i>已收<i class="is-off"></i>未收</span></div>`
    + `<div class="shiwen-chrono-track" role="list" aria-label="${esc(chrono.title || "诗史时间线")}：本站已收与未收">${cards}</div>`;
}

function renderShiwenChronology() {
  const box = $("#shiwen-chronology");
  if (!box) return;
  if (shiwenPathsLoadFailed) { box.innerHTML = ""; return; }
  if (!shiwenPathsData) {
    if (!box.innerHTML.trim()) box.innerHTML = `<div class="lazy-loading">诗史时间线加载中…</div>`;
    return;
  }
  const periods = (shiwenPathsData.chronology && Array.isArray(shiwenPathsData.chronology.periods)) ? shiwenPathsData.chronology.periods : [];
  const sig = `${(bookData.books || []).length}:${periods.length}`;
  if (box.dataset.chronoSig === sig && box.innerHTML.trim()) return;
  box.innerHTML = renderShiwenChronologyHtml(shiwenPathsData, bookData.books || []);
  box.dataset.chronoSig = sig;
}

function renderShiwenPaths() {
  const box = $("#shiwen-paths-panel");
  if (!box) return;
  if (shiwenPathsLoadFailed) {
    const chrono = $("#shiwen-chronology");
    if (chrono) chrono.innerHTML = "";
    box.innerHTML = `<div class="lazy-error">诗体线与主题线加载失败，请稍后刷新重试。</div>`;
    return;
  }
  if (!shiwenPathsData) {
    renderShiwenChronology();
    if (!box.querySelector(".lazy-loading")) box.innerHTML = `<div class="lazy-loading">两条阅读线索加载中…</div>`;
    ensureShiwenPathsData()
      .then(() => { if (shiwenPathsData) renderShiwenPaths(); })
      .catch(() => { shiwenPathsLoadFailed = true; if ($("#shiwen-paths-panel")) renderShiwenPaths(); });
    return;
  }
  const booksById = new Map((bookData.books || []).map((b) => [b.id, b]));
  const paths = shiwenPathsData;
  renderShiwenChronology();
  const formNodes = (paths.formLine && Array.isArray(paths.formLine.nodes)) ? paths.formLine.nodes : [];
  const themes = (paths.themes && Array.isArray(paths.themes.items)) ? paths.themes.items : [];
  if (!formNodes.length && !themes.length) { box.innerHTML = ""; return; }
  if (shiwenPathMode === "theme" && !themes.length) shiwenPathMode = "form";
  if (shiwenPathMode === "form" && !formNodes.length) shiwenPathMode = "theme";
  const tabsHtml = `<div class="shiwen-path-tabs" role="tablist" aria-label="诗文阅读线索">`
    + `<button type="button" class="shiwen-path-tab${shiwenPathMode === "form" ? " active" : ""}" role="tab" aria-selected="${shiwenPathMode === "form" ? "true" : "false"}" data-shiwen-path-mode="form">诗体线 <span>${formNodes.length} 段</span></button>`
    + `<button type="button" class="shiwen-path-tab${shiwenPathMode === "theme" ? " active" : ""}" role="tab" aria-selected="${shiwenPathMode === "theme" ? "true" : "false"}" data-shiwen-path-mode="theme">主题线 <span>${themes.length} 类</span></button>`
    + `</div>`;
  let bodyHtml = "";
  if (shiwenPathMode === "form") {
    if (!formNodes.some((n) => n.id === shiwenFormSel)) shiwenFormSel = formNodes[0].id;
    const idx = Math.max(0, formNodes.findIndex((n) => n.id === shiwenFormSel));
    const active = formNodes[idx];
    const trackHtml = `<div class="shiwen-form-track" role="group" aria-label="诗体演变顺序">`
      + formNodes.map((n, i) => `<button type="button" class="shiwen-form-node${n.id === active.id ? " active" : ""}" data-shiwen-form="${esc(n.id)}" aria-pressed="${n.id === active.id ? "true" : "false"}" style="--lc:${esc(n.color || "#a0762c")}">`
        + `<span class="shiwen-form-no">${String(i + 1).padStart(2, "0")}</span><b>${esc(n.name || "")}</b><em>${esc(String(n.period || "").split(" · ")[0])}</em></button>`).join("")
      + `</div>`;
    bodyHtml = trackHtml + renderShiwenPathDetail(active, "form", idx, formNodes.length, booksById);
  } else {
    if (!themes.some((t) => t.id === shiwenThemeSel)) shiwenThemeSel = themes[0].id;
    const idx = Math.max(0, themes.findIndex((t) => t.id === shiwenThemeSel));
    const active = themes[idx];
    const chipsHtml = `<div class="shiwen-theme-chips" role="group" aria-label="主题分类">`
      + themes.map((t) => {
        const count = Array.isArray(t.works) ? t.works.length : 0;
        const on = t.id === active.id;
        return `<button type="button" class="shiwen-theme-chip${on ? " active" : ""}" data-shiwen-theme="${esc(t.id)}" aria-pressed="${on ? "true" : "false"}"><b>${esc(t.name || "")}</b><span>${count} 篇</span></button>`;
      }).join("")
      + `</div>`;
    bodyHtml = chipsHtml + renderShiwenPathDetail(active, "theme", idx, themes.length, booksById);
  }
  const noteHtml = paths.coverageNote ? `<p class="shiwen-paths-note">${esc(paths.coverageNote)}</p>` : "";
  box.innerHTML = tabsHtml + `<div class="shiwen-path-body">` + bodyHtml + noteHtml + `</div>`;
}

(function initShiwenHome() {
  const home = $("#shiwen-home");
  if (!home) return;
  home.addEventListener("click", (e) => {
    const modeBtn = e.target.closest("[data-shiwen-path-mode]");
    if (modeBtn && isShiwenHome()) {
      const mode = modeBtn.dataset.shiwenPathMode || "form";
      if (mode === "form" || mode === "theme") {
        shiwenPathMode = mode;
        renderShiwenPaths();
      }
      return;
    }
    const formBtn = e.target.closest("[data-shiwen-form]");
    if (formBtn && isShiwenHome()) {
      shiwenFormSel = formBtn.dataset.shiwenForm || "";
      renderShiwenPaths();
      return;
    }
    const themeBtn = e.target.closest("[data-shiwen-theme]");
    if (themeBtn && isShiwenHome()) {
      shiwenThemeSel = themeBtn.dataset.shiwenTheme || "";
      renderShiwenPaths();
      return;
    }
    const btn = e.target.closest("[data-shiwen-home-genre]");
    if (!btn || !isShiwenHome()) return;
    const genre = btn.dataset.shiwenHomeGenre || "";
    if (!genre) return;
    currentGenre = genre;
    currentShelf = "person";
    currentEra = "all";
    currentBook = "all";
    renderSect();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
})();

/**
 * 格物图鉴（百工图鉴）：卡片图用缩略图、点击放大用原图。
 *
 * 原图是 1600–2364px、平均 531KB，而卡片只显示 220×160（2x 屏需 440×320）——
 * 一屏 27 张要传 7.2MB，其中 95% 是浪费。故卡片改用 480px 宽的缩略图
 * （data/portraits/artifacts-thumb/ 同名文件，由 web/tools/make-artifact-thumbs.mjs 生成）。
 *
 * 缩略图是构建产物、可能缺失（只 checkout 源码而没跑生成脚本时会 404），
 * 故把原图路径写进 data-fallback，由下方捕获阶段的 error 监听兜底换回原图。
 * 用监听而非内联 onerror：路径若含引号会把内联 JS 的字符串截断，静默失效。
 */
function thumbUrl(full) {
  return String(full).replace("/artifacts/", "/artifacts-thumb/");
}
function artifactImgHtml(a) {
  const full = esc(a.image);
  const thumb = esc(thumbUrl(a.image));
  return `<div class="artifact-img" data-full="${full}">`
    + `<img src="${thumb}" data-fallback="${full}" alt="${esc(a.name)}" `
    + `loading="lazy" decoding="async" width="300" height="160" fetchpriority="low"/></div>`;
}
/**
 * 图鉴证据行：只在条目已有 imageBasis 时出现。
 * sourceRef 负责“哪本书、哪一篇、哪个整理本”，imageBasis 负责“图像凭什么画”。
 * 旧条目尚未接入时保持原卡片，不显示空行。
 */
function artifactPendingLabel(a) {
  const ref = (a && a.sourceRef) || {};
  if (ref.status !== "metadata-only" || ref.scope === "book") return "";
  return ref.scope === "section"
    ? "篇卷待校"
    : ref.chapterKind === "index"
      ? "篇目待校"
      : "原文待校";
}
function artifactPendingTitle(label) {
  if (label === "篇卷待校") return "现有目录只到卷组，子目未单列，原文尚未逐条核对";
  if (label === "篇目待校") return "只登记篇目索引，原文尚未逐条核对";
  return "本篇原文尚未逐条核对";
}
function artifactBasisHtml(a) {
  const basis = a.imageBasis;
  if (!basis) return "";
  const ref = a.sourceRef || {};
  const title = compactVolumeLabel([basis.note, ref.edition].filter(Boolean).join(" ｜ "));
  const locus = ref.scope === "book" ? "书目级" : compactVolumeLabel(ref.chapter);
  const pending = artifactPendingLabel(a);
  return `<div class="artifact-basis" title="${esc(title)}">`
    + `<span class="artifact-basis-label">${esc(basis.label || "图像依据")}</span>`
    + (locus ? `<span class="artifact-basis-ref"> · ${esc(locus)}</span>` : "")
    + (pending ? `<span class="artifact-basis-pending"> · ${esc(pending)}</span>` : "")
    // 依据正文原来只放在 title 里：桌面还能悬停看，手机既无悬停也没有说明总开关。
    // 这里另起一份分行的证据块，桌面隐藏，手机点开小签后展开（见 style.css 的 basis-open）。
    + artifactBasisDetailHtml([
      ["图像依据", compactVolumeLabel(basis.note || "")],
      ["篇卷定位", locus],
      ["版本", compactVolumeLabel(ref.edition || "")],
      ["校核状态", pending || "原文已核"],
    ])
    + `</div>`;
}

function artifactBasisDetailHtml(rows) {
  const body = rows
    .filter((row) => row && row[0] && row[1])
    .map((row) => `<span class="artifact-basis-row">`
      + `<span class="artifact-basis-key">${esc(row[0])}</span>`
      + `<span class="artifact-basis-val">${esc(row[1])}</span>`
      + `</span>`)
    .join("");
  return body ? `<span class="artifact-basis-detail">${body}</span>` : "";
}

/** 神话图鉴的辅助说明：有证据链就按证据链显示，没有的先用 from + book 派生轻量出处行。
 *  不把 note 当说明隐藏，note 始终是卡片正文。 */
function mythPendingLabel(a) {
  const ref = (a && a.sourceRef) || {};
  if (ref.status !== "metadata-only") return "";
  if (ref.scope === "book") return "书目待校";
  return ref.chapterKind === "index" ? "篇目待校" : "原文待校";
}
function mythPendingTitle(label) {
  if (label === "书目待校") return "只锁到书目与该篇卷定位，站内尚未收录该篇原文";
  if (label === "篇目待校") return "只登记回目或篇名索引，站内尚未收录该篇原文";
  return "画面要素尚不能逐字对应原文，只锁到站内已收章节";
}
function mythBasisHtml(a, groupBook) {
  const basis = a.imageBasis;
  const ref = a.sourceRef;
  if (basis && ref) {
    const locus = compactVolumeLabel(ref.locus || "");
    const edition = String(ref.edition || "").trim();
    const pending = mythPendingLabel(a);
    const title = [
      basis.note,
      edition ? `版本：${edition}${ref.editionStatus === "unlocked" ? "（未锁整理本）" : ""}` : "",
    ].filter(Boolean).join(" ｜ ");
    return `<div class="artifact-basis myth-basis" title="${esc(title)}">`
      + `<span class="artifact-basis-label">${esc(basis.label || "图像依据")}</span>`
      + (locus ? `<span class="artifact-basis-ref"> · ${esc(locus)}</span>` : "")
      + (edition ? `<span class="artifact-basis-ref"> · ${esc(edition)}</span>` : "")
      + (pending ? `<span class="artifact-basis-pending"> · ${esc(pending)}</span>` : "")
      + artifactBasisDetailHtml([
        ["图像依据", compactVolumeLabel(basis.note || "")],
        ["篇卷定位", locus],
        ["版本", edition ? compactVolumeLabel(edition) + (ref.editionStatus === "unlocked" ? "（未锁整理本）" : "") : ""],
        ["校核状态", pending || "原文已核"],
      ])
      + `</div>`;
  }
  const from = String(a.from || "").trim();
  if (!from) return "";
  const book = String(a.book || groupBook || "").trim();
  const locus = artifactLocus(a, book) || from;
  const title = [book ? `《${book}》` : "", locus].filter(Boolean).join(" · ");
  return `<div class="artifact-basis myth-basis" title="出处：${esc(title)}；图像为后世想象复原">`
    + `<span class="artifact-basis-label">出处</span>`
    + `<span class="artifact-basis-ref"> · ${esc(locus)}</span>`
    + `<span class="artifact-basis-ref"> · 图像为后世想象复原</span>`
    + `</div>`;
}
/**
 * 图鉴卡片已按书分组，书名不再重复显示。
 * 但 from 里可能带篇卷/子目（如「天工开物·甘嗜」），去掉书名前缀后保留「甘嗜」。
 */
function artifactLocus(a, groupBook) {
  const from = String(a.from || "").trim();
  const book = String(a.book || groupBook || "").trim();
  if (!from) return "";
  if (!book || from === book) return "";
  if (from.startsWith(book + "·")) return compactVolumeLabel(from.slice(book.length + 1).trim());
  if (from.startsWith(book)) return compactVolumeLabel(from.slice(book.length).replace(/^[·\s]+/, "").trim());
  return compactVolumeLabel(from);
}

const ARTIFACT_KIND_LABEL = {
  beast: "神兽",
  character: "人物",
  place: "方国",
  object: "器物",
  immortal: "神仙",
  event: "异事",
  craft: "工艺",
  diagram: "图谱",
  landscape: "地景",
  formula: "方剂",
  book: "书影",
  method: "技法"
};

// 格物图鉴「原理与工艺」：只对已补齐 36 件核心器物的 profile 字段显示。
// 其余条目保持现有卡面，不显示空入口。
const ARTIFACT_PROFILE_FIELDS = [
  ["principle", "结构与原理"],
  ["making", "材料与工序"],
  ["usage", "使用场景"],
  ["evolution", "前后代变化"],
  ["relics", "今日可见"],
  ["source", "对应典籍章节"]
];

function artifactProfileFields(a) {
  const p = a && a.profile;
  if (!p) return [];
  return ARTIFACT_PROFILE_FIELDS
    .map(([key, label]) => [key, label, String(p[key] || "").trim()])
    .filter((row) => row[2]);
}

function artifactProfileModalHtml(a) {
  const fields = artifactProfileFields(a);
  if (!fields.length) return "";
  const meta = [a.era, a.cat, a.book ? `《${a.book}》` : ""].filter(Boolean)
    .map((x) => `<span>${esc(x)}</span>`).join('<span class="ap-dot" aria-hidden="true">·</span>');
  const thumb = a.image
    ? `<div class="ap-thumb"><img src="${esc(thumbUrl(a.image))}" data-fallback="${esc(a.image)}" alt="" width="120" height="80" loading="lazy" decoding="async"/></div>`
    : "";
  const sections = fields.map(([key, label, text]) => `
    <section class="ap-sec ap-sec-${esc(key)}">
      <h4>${esc(label)}</h4>
      <p>${esc(text)}</p>
    </section>`).join("");
  return `<div class="artifact-profile-modal" role="dialog" aria-modal="true" aria-labelledby="ap-title">
    <div class="ap-backdrop" data-artifact-profile-close></div>
    <article class="ap-panel">
      <button type="button" class="ap-close" data-artifact-profile-close aria-label="关闭">×</button>
      <header class="ap-head">
        ${thumb}
        <div class="ap-head-main">
          <div class="ap-kicker">原理与工艺</div>
          <h3 id="ap-title">${esc(a.name)}</h3>
          <div class="ap-meta">${meta}</div>
        </div>
      </header>
      <p class="ap-lead">${esc(compactVolumeLabel(a.note || ""))}</p>
      <div class="ap-grid">${sections}</div>
    </article>
  </div>`;
}

let artifactProfileTrigger = null;
function closeArtifactProfile() {
  const modal = document.querySelector(".artifact-profile-modal");
  if (!modal) return;
  modal.remove();
  document.body.classList.remove("ap-modal-open");
  if (artifactProfileTrigger && document.contains(artifactProfileTrigger)) artifactProfileTrigger.focus();
  artifactProfileTrigger = null;
}

function openArtifactProfile(name) {
  const all = Array.isArray(bookData.artifacts) ? bookData.artifacts : [];
  const a = all.find((x) => x.name === name);
  if (!a || !a.profile) return;
  const trigger = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("artifact-profile-open")
    ? document.activeElement
    : null;
  closeArtifactProfile();
  artifactProfileTrigger = trigger;
  const wrap = document.createElement("div");
  wrap.innerHTML = artifactProfileModalHtml(a);
  const modal = wrap.firstElementChild;
  document.body.appendChild(modal);
  document.body.classList.add("ap-modal-open");
  const closeBtn = modal.querySelector(".ap-close");
  if (closeBtn) closeBtn.focus();
}

document.addEventListener("click", (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const openBtn = t.closest(".artifact-profile-open");
  if (openBtn) {
    e.preventDefault();
    openArtifactProfile(openBtn.dataset.artifactProfile || "");
    return;
  }
  if (t.closest("[data-artifact-profile-close]")) {
    closeArtifactProfile();
  }
});
document.addEventListener("keydown", (e) => {
  if (e && e.key === "Escape") closeArtifactProfile();
});
// 缩略图加载失败时回退到原图。error 事件不冒泡，故用捕获阶段。
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!img || img.tagName !== "IMG") return;
  const fb = img.dataset && img.dataset.fallback;
  if (!fb) return;
  img.removeAttribute("data-fallback");   // 防止原图也失败时无限循环
  img.src = fb;
}, true);

async function renderArtifacts() {
  const grid = $("#artifacts-grid");
  if (!grid) return;
  // 分片按需加载：仅当图鉴 tab 为当前页时才拉 artifacts.json，避免首屏并发拉全部分片
  const needsLoad = bookData.artifacts && !Array.isArray(bookData.artifacts) && !!bookData.artifacts.src;
  if (needsLoad && currentPage !== "artifacts") return;
  if (needsLoad) {
    grid.innerHTML = `<div class="lazy-loading">百工图鉴加载中…</div>`;
    try {
      await ensureSection("artifacts");
      renderPeriodRow();
      renderBookFilter();
    } catch (e) {
      grid.innerHTML = `<div class="lazy-error">图鉴加载失败，请稍后重试。</div>`;
      return;
    }
  }
  const all = bookData.artifacts || [];
  const isGewu = currentSect === "gewu";
  const matchesFilter = (x) => {
    if (currentEra !== "all" && x.cat !== currentEra) return false;
    if (isGewu && currentPeriod !== "all" && x.era !== currentPeriod) return false;
    if (currentBook !== "all" && (x.book || x.cat) !== currentBook) return false;
    return true;
  };
  let list = all.filter(matchesFilter);
  if (!list.length) {
    if (isGewu) {
      const label = [currentEra !== "all" ? currentEra : "", currentPeriod !== "all" ? currentPeriod : "", currentBook !== "all" ? currentBook : ""].filter(Boolean).join(" · ");
      grid.innerHTML = `<div class="filter-empty">`
        + `<div class="fe-main">${label ? `「${esc(label)}」` : "这个筛选"}暂无图鉴</div>`
        + `<div class="fe-sub">可以切回全部朝代，或换一个门类。</div>`
        + `<div class="fe-actions"><button class="fe-btn" data-gewu-reset="period">看全部朝代</button>`
        + (currentEra !== "all" ? `<button class="fe-btn" data-gewu-reset="era">看全部门类</button>` : "")
        + `<button class="fe-btn" data-gewu-reset="book">看全部书目</button></div></div>`;
    } else {
      grid.innerHTML = `<div style="color:var(--muted);padding:30px;">该分类的器物图鉴整理中…</div>`;
    }
    return;
  }
  const catColor = {
    "工艺营造": "#8b5a2b", "医药本草": "#4a7c59", "农书": "#a8893c",
    "算历": "#3d5a80", "地理博物": "#6b8e6b", "生活艺术": "#9c5a5a",
  };
  // 按书分组，书顺序与 books 一致
  const bookOrder = (bookData.books || []).map((b) => b.name);
  const groups = {};
  for (const a of list) {
    const bk = a.book || a.cat;
    (groups[bk] = groups[bk] || []).push(a);
  }
  const sortedKeys = Object.keys(groups).sort((x, y) => {
    const ix = bookOrder.indexOf(x), iy = bookOrder.indexOf(y);
    return (ix === -1 ? 999 : ix) - (iy === -1 ? 999 : iy);
  });
  const bookMeta = {};
  for (const b of (bookData.books || [])) bookMeta[b.name] = b;

  grid.innerHTML = sortedKeys.map((bookName) => {
    const items = groups[bookName];
    const meta = bookMeta[bookName] || {};
    const cards = items.map((a) => {
      const isMyth = currentSect === "myth";
      // 神话图鉴的出处放到下方说明层；格物图鉴仍保留标题旁的篇卷定位。
      const locus = isMyth ? "" : artifactLocus(a, bookName);
      const pending = isMyth ? mythPendingLabel(a) : artifactPendingLabel(a);
      const pendingTitle = isMyth ? mythPendingTitle(pending) : artifactPendingTitle(pending);
      const basis = isMyth ? mythBasisHtml(a, bookName) : artifactBasisHtml(a);
      // 手机端没有右上角总开关，证据行整块隐藏后就永久看不到；
      // 给有证据行的卡补一枚可点小签：待校的写状态，已核的写「依据」。
      // 桌面端这枚签是 display:none，行为与原来一致。
      const chip = basis
        ? `<button type="button" class="artifact-pending artifact-basis-toggle${pending ? "" : " is-muted"}" aria-expanded="false" title="${esc(pendingTitle || "展开这一条的图像依据与篇卷定位")}">${esc(pending || "依据")}</button>`
        : "";
      const profileOpen = isGewu && a.profile
        ? `<button type="button" class="artifact-profile-open" data-artifact-profile="${esc(a.name)}" aria-label="查看${esc(a.name)}的原理与工艺">原理与工艺 <span aria-hidden="true">→</span></button>`
        : "";
      return `
      <div class="artifact-card${profileOpen ? " has-profile" : ""}">
        ${a.image ? artifactImgHtml(a) : ""}
        <div class="artifact-name">${esc(a.name)}${a.kind ? `<span class="artifact-kind kind-${esc(a.kind)}">${esc(ARTIFACT_KIND_LABEL[a.kind] || a.kind)}</span>` : ""}${isGewu && a.era ? `<span class="artifact-era" title="${esc(GEWU_ERA_YEARS[a.era] || a.era)}">${esc(a.era)}</span>` : ""}${locus ? `<span class="artifact-from"> · ${esc(locus)}</span>` : ""}${chip}</div>
        <div class="artifact-intro">${esc(compactVolumeLabel(a.note))}</div>
        ${profileOpen}
        ${basis}
      </div>`;
    }).join("");
    return `
      <div class="artifact-group">
        <div class="artifact-group-head">
          <span class="artifact-group-book">《${esc(bookName)}》</span>
          <span class="artifact-group-count">${items.length} 件</span>
        </div>
        <div class="artifact-group-body">${cards}</div>
      </div>`;
  }).join("");
}

/* 手机端「原文待校 / 依据」小签：点一下展开这张卡的证据行。
   桌面端这枚签是 display:none（证据行交给右上角「说明」总开关），所以同一段代码在桌面不会触发。
   一次只开一张：展开新卡会收起旧卡；点卡外或 Esc 收起。 */
(function setupArtifactBasisToggle() {
  if (typeof document === "undefined" || !document.addEventListener) return;
  const closeAll = (except) => {
    document.querySelectorAll(".artifact-card.basis-open").forEach((card) => {
      if (card === except) return;
      card.classList.remove("basis-open");
      const b = card.querySelector(".artifact-basis-toggle");
      if (b) b.setAttribute("aria-expanded", "false");
    });
  };
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    const btn = t.closest(".artifact-basis-toggle");
    if (btn) {
      const card = btn.closest(".artifact-card");
      if (!card) return;
      e.preventDefault();
      const open = !card.classList.contains("basis-open");
      closeAll(card);
      card.classList.toggle("basis-open", open);
      btn.setAttribute("aria-expanded", String(open));
      return;
    }
    // 点已展开的那条证据行本身不算「点外部」，不然想选中文字都会被收起
    if (t.closest(".artifact-card.basis-open")) return;
    closeAll(null);
  });
  document.addEventListener("keydown", (e) => {
    if (e && e.key === "Escape") closeAll(null);
  });
})();

async function renderQuiz() {
  const list = $("#quiz-list");
  if (!list) return;
  // 分片按需加载：仅当问典 tab 为当前页时才拉 discourses.json
  const needsLoad = bookData.discourses && !Array.isArray(bookData.discourses) && !!bookData.discourses.src;
  if (needsLoad && currentPage !== "quiz") return;
  if (needsLoad) {
    list.innerHTML = `<div class="lazy-loading">问典题目加载中…</div>`;
    try {
      await ensureSection("discourses");
      renderPeriodRow();
    } catch (e) {
      list.innerHTML = `<div class="lazy-error">题目加载失败，请稍后重试。</div>`;
      return;
    }
  }
  const all = bookData.discourses || [];
  // 顶部分类/朝代条驱动：「全部」展示全部，否则按 category 或 era 过滤
  const isGewu = currentSect === "gewu";
  let disc = currentEra === "all"
    ? all.slice()
    : all.filter((x) => x.category ? x.category === currentEra : x.era === currentEra);
  if (isGewu && currentPeriod !== "all") disc = disc.filter((x) => x.era === currentPeriod);
  if (!disc.length) {
    if (isGewu) {
      const label = [currentEra !== "all" ? currentEra : "", currentPeriod !== "all" ? currentPeriod : ""].filter(Boolean).join(" · ");
      list.innerHTML = `<div class="filter-empty"><div class="fe-main">${label ? `「${esc(label)}」` : "这个筛选"}暂无问典</div>`
        + `<div class="fe-sub">可以切回全部朝代，或换一个门类。</div>`
        + `<div class="fe-actions"><button class="fe-btn" data-gewu-reset="period">看全部朝代</button>`
        + (currentEra !== "all" ? `<button class="fe-btn" data-gewu-reset="era">看全部门类</button>` : "")
        + `</div></div>`;
    } else {
      list.innerHTML = `<div style="color:var(--muted);padding:30px;">该分类的题目整理中…</div>`;
    }
    return;
  }
  // 切了朝代/朝代筛选就回到该范围第一题，避免索引错位
  const discKey = currentEra + "|" + (isGewu ? currentPeriod : "all");
  if (discEra !== discKey) { discEra = discKey; discIndex = 0; }
  discIndex = discIndex % disc.length;
  const d = disc[discIndex];

  const cluesHtml = (d.clues || []).map((c, i) => `
    <div class="det-clue">
      <div class="det-clue-label">${esc(c.label)}</div>
      <div class="det-clue-text">${esc(c.text)}</div>
    </div>`).join("");

  const openHtml = d.open ? `
    <div class="det-debate">
      <span class="det-debate-label">思辨一下（没有标准答案）</span><span class="det-debate-quest">${esc(d.open.question)}</span>
      <div class="det-debate-views">${(d.open.viewpoints || []).map((v) => esc(v)).join("<span class='det-sep'>｜</span>")}</div>
    </div>` : "";

  const pageTitle = currentSect === "shiwen"
    ? "诗坛问典 · 像侦探一样读诗人"
    : "探问问典 · 像侦探一样读典籍";
  const source = bookRefHtml(d.bookId, d.bookName, d.sect);

  list.innerHTML = `
    <div class="det-wrap">
      <div class="det-card">
        <div class="det-quest">${esc(d.quest)}</div>
        ${source ? `<div class="det-source">${source}</div>` : ""}
        ${openHtml}
        <div class="det-nav">
          <button class="det-btn" id="disc-prev">◀ 上一题</button>
          <span class="det-count">第 ${discIndex + 1} / ${disc.length} 题</span>
          <button class="det-btn" id="disc-next">下一题 ▶</button>
        </div>
      </div>

      <div class="det-section">
        <h4 class="det-sec-title">收集到的线索 <small>（来自本项目已核对史料）</small></h4>
        ${cluesHtml}
      </div>

      <div class="det-section">
        <h4 class="det-sec-title">你的回答</h4>
        <div class="det-answer-box">
          <div class="det-answer-quest"><b>围绕本题作答：</b>${esc(d.quest)}</div>
          <div class="det-answer-hint">${esc(d.create)}</div>
          <textarea id="disc-input" placeholder="结合上面的线索，写下你的判断或答案…"></textarea>
        </div>
      </div>
    </div>`;

  $("#disc-prev").addEventListener("click", () => {
    discIndex = (discIndex - 1 + disc.length) % disc.length;
    renderQuiz();
    list.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#disc-next").addEventListener("click", () => {
    discIndex = (discIndex + 1) % disc.length;
    renderQuiz();
    list.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  const storeKey = "shiwen-disc-" + (d.title || discIndex);
  const input = $("#disc-input");
  const saved = localStorage.getItem(storeKey);
  if (saved) input.value = saved;
  input.addEventListener("input", () => localStorage.setItem(storeKey, input.value.trim()));
}

/** 离线晕渲底图的经纬框（与 web/app.js 的 RELIEF_BOUNDS 同值）：[[南, 西], [北, 东]] */
const RELIEF_BOUNDS = [[6, 66], [58, 148]];
const RELIEF_URL_HI = "../assets/geo/relief-eastasia.jpg";
const RELIEF_URL_LOW = "../assets/geo/relief-eastasia-1800.jpg";
const reliefUrlForZoom = (z) => (z >= 6 ? RELIEF_URL_HI : RELIEF_URL_LOW);

/** 图例只列图上真有的符号：某流派没有书院寺观、或地名整层被收起时，对应条目跟着撤。
 *  路线起终点仍由 .route-on 控制（没有路线展开时图上本来就没有绿/红点）。 */
function syncGxLegend() {
  const lg = document.querySelector(".map-legend");
  if (!lg || !mapLayers || !mapLayers.places) return;
  const vis = (kind) => mapLayers.places.some((m) => m && m._kind === kind
    && map.hasLayer(m) && m.options && Number(m.options.fillOpacity) > 0.05);
  lg.querySelectorAll('[data-leg="place"]').forEach((el) => el.classList.toggle("hidden", !vis("place")));
  lg.querySelectorAll('[data-leg="site"]').forEach((el) => el.classList.toggle("hidden", !vis("site")));
  // 诗路站点：这一层在图上才列（关掉开关、或展开某条路线时自动收起）
  const stationsShown = !!(poemStationGroup && poemStationsOn && map.hasLayer(poemStationGroup));
  lg.querySelectorAll('[data-leg="station"]').forEach((el) => el.classList.toggle("hidden", !stationsShown));
}

function initMap() {
  const container = $("#map-leaf");
  if (!container) return;
  // 神话异志·神话舆图：纯古式示意图（想象世界），不使用 Leaflet 真实地图
  if (initialSect === "myth") return;
  if (!window.L) return; // Leaflet 还没加载（懒加载），等用户切到地图标签再初始化
  if (!map) {
    // maxZoom 6：底图是整幅晕渲图，放大到 7 级以上只是把同一张图拉糊，多出来的倍率没有信息量
    map = L.map(container, { scrollWheelZoom: true, maxZoom: 6 });
    // 底图与帝王谱系「舆图疆域」同一张：离线 Natural Earth 1:10m 晕渲，不再挂 OSM 瓦片。
    // 瓦片上全是现代市县名，与纸本、古地名混在一起最跳；地形本身足够读方位。
    window.__reliefLayer = L.imageOverlay(reliefUrlForZoom(map.getZoom()), RELIEF_BOUNDS, {
      pane: "tilePane", interactive: false, opacity: 0.92,
      attribution: "陆地轮廓 © Natural Earth（公有领域）· 示意非精确",
    }).addTo(map);
    // 旧代码按「瓦片层」调用 setOpacity 切示意图模式，这里用一个同形对象顶上
    window.__tileLayer = { setOpacity: (v) => window.__reliefLayer.setOpacity(0.92 * v) };
    // 绢本：纸色、图廓、5° 经纬格 —— 与主站 drawPaperBase() 同一套做法
    container.classList.add("map-paper");
    const wrap = document.querySelector(".map-wrap");
    if (wrap) wrap.classList.add("paper-wrap");
    const grid = [];
    for (let lng = 70; lng <= 140; lng += 5) {
      grid.push(L.polyline([[15, lng], [55, lng]], { color: "#c2ab80", weight: 0.9, opacity: 0.22, dashArray: "2 8", interactive: false }).addTo(map));
    }
    for (let lat = 20; lat <= 50; lat += 5) {
      grid.push(L.polyline([[lat, 70], [lat, 140]], { color: "#c2ab80", weight: 0.9, opacity: 0.22, dashArray: "2 8", interactive: false }).addTo(map));
    }
    window.__paperGrid = grid;
    map.on("zoomend", () => {
      syncGuoxueLabels();
      declutterGuoxueLabels();
      // 底图双档：默认 1800px，放大到 6 级才换 2600px 原图
      if (window.__reliefLayer && window.__reliefLayer.setUrl) {
        const want = reliefUrlForZoom(map.getZoom());
        if (window.__reliefLayer._url !== want) window.__reliefLayer.setUrl(want);
      }
    });
    // fitBounds 有 0.25s 动画，renderMapData 末尾 120ms 那次避让还在动画中途，
    // 标签落位会差一截；等移动结束再排一次，重叠才真正消掉。
    map.on("moveend", () => { if (map) declutterGuoxueLabels(); });
  }
  try { renderMapData(); } catch(e) { console.warn("initMap render:", e.message); }
  // 容器若处在隐藏的页面里，Leaflet 首次量到的尺寸是 0，图层会画到看不见的地方。
  // 这里不强行 invalidateSize（隐藏元素量不出尺寸），交由进入地图页时统一修正：
  // 见 tab 切换里的 requestAnimationFrame + invalidateSize + renderMapData。
  if (!map._dshSized && container.clientWidth > 0) {
    map.invalidateSize();
    map._dshSized = true;
  }
}

/** 进入地图页后修正尺寸并重绘：容器从 display:none 变可见时，Leaflet 必须重新量尺寸，
 *  否则地图显示为空白（尺寸仍停在 0）。用 requestAnimationFrame 等布局完成后执行。 */
function refreshMapWhenVisible() {
  if (!map) return;
  requestAnimationFrame(() => {
    map.invalidateSize();
    map._dshSized = true;
    try { renderMapData(); } catch(e) { console.warn("renderMapData:", e.message); }
  });
}

/** 地名标签随缩放显隐：整幅视野（zoom<6）只留彩色圆点，放大后再铺地名。
 *  只切容器上的一个 class、由 CSS 隐藏文字，不重建图层（bindTooltip 的常显标签也不销毁）。 */
function syncGuoxueLabels() {
  if (!map) return;
  const box = map.getContainer && map.getContainer();
  if (!box) return;
  box.classList.toggle("gx-labels-off", map.getZoom() < 4);
}

/** 地名标签互相压住的处理：放大到 6 级后 43 枚常显标签仍会在中原—江淮一带撞在一起
 *  （曲阜/邹城、嵩山、商丘三团最密）。按「故里优先、合并点优先」的顺序逐条排布，
 *  与已放下的标签有重叠就先藏起来——点还在，点一下照样能看卡片；再放大一级自然散开。 */
function declutterGuoxueLabels() {
  if (!map) return;
  if (!gxPlacesOn) return;                    // 地名层整层收起时，别再重开标签
  if (activeSectEventId) return;              // 点选事件后只留那一枚地点名，别把总名重新摊开
  if (map.getZoom() < 4) return;              // 低缩放由 CSS 统一隐藏
  // 路线视图里要排的是当前这条线的站点名（起终点各一枚、途经点若干），
  // 只在这条线的 tooltip 之间互相避让，不能把别条路线的标签也点亮。
  if (activeRoute !== null) {
    const g = routeLayerGroups[activeRoute];
    const tips = (g ? g.marks : []).map((m) => m.getTooltip && m.getTooltip()).filter(Boolean);
    declutterTipList(tips, 3);
    return;
  }
  const entries = (mapLayers.places || []).map((m) => {
    if (!m || !map.hasLayer(m)) return null;
    const tip = m.getTooltip && m.getTooltip();
    // 上一轮被收起的标签这一轮先重新挂上，否则 getElement() 恒为 null，避让永远不再跑
    if (tip && !tip.getElement() && typeof m.openTooltip === "function") m.openTooltip();
    const el = tip && tip.getElement && tip.getElement();
    return { m, tip, el };
  }).filter((x) => x && x.el);
  entries.forEach(({ tip }) => tip.setOpacity(1));
  const rank = (x) => (x.m._kind === "place" ? 0 : 1);
  entries.sort((a, b) => (rank(a) - rank(b)) || ((b.m._groupSize || 1) - (a.m._groupSize || 1)));
  const kept = [];
  const PAD = 4;
  // 点位少的图（思想源流 8 处、诗词 4 处）不能再用「全向右」的排法：
  // 华北—江淮一簇会叠成两层字。给每条标签依次试右/左/上/下四个方向，
  // 取第一个不压字、且不越出图廓的位置；四个方向都放不下才收起文字。
  if (entries.length <= 12) {
    const box = map.getContainer().getBoundingClientRect();
    entries.forEach(({ m, tip }, i) => {
      const dirs = i % 2 ? ["left", "right", "top", "bottom"] : ["right", "left", "top", "bottom"];
      let placed = false;
      for (const dir of dirs) {
        tip.options.direction = dir;
        tip.options.offset = dir === "right" ? [8, 0] : dir === "left" ? [-8, 0] : dir === "top" ? [0, -8] : [0, 8];
        // Tooltip 没有公开的 updatePosition；改方向后重开一次，让 Leaflet 按新方向重排。
        if (typeof m.closeTooltip === "function") m.closeTooltip();
        if (typeof m.openTooltip === "function") m.openTooltip();
        const el = tip.getElement && tip.getElement();
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.left < box.left + 2 || r.right > box.right - 2 || r.top < box.top + 2 || r.bottom > box.bottom - 2) continue;
        const hit = kept.some((k) => !(r.right + PAD < k.left || r.left - PAD > k.right || r.bottom + PAD < k.top || r.top - PAD > k.bottom));
        if (hit) continue;
        kept.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
        placed = true;
        break;
      }
      if (!placed && typeof m.closeTooltip === "function") m.closeTooltip();
    });
    return;
  }
  entries.forEach(({ tip, el }) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const hit = kept.some((k) => !(r.right + PAD < k.left || r.left - PAD > k.right || r.bottom + PAD < k.top || r.top - PAD > k.bottom));
    if (hit) { tip.setOpacity(0); return; }
    kept.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  });
}

/** 一组 tooltip 之间做避让：首尾（起终点）优先，其余按数据顺序落位 */
function declutterTipList(tips, pad) {
  const kept = [];
  const PAD = pad == null ? 4 : pad;
  tips.forEach((tip) => {
    const el = tip.getElement && tip.getElement();
    if (!el) return;
    if (parseFloat(getComputedStyle(el).opacity) < 0.5) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const hit = kept.some((k) => !(r.right + PAD < k.left || r.left - PAD > k.right || r.bottom + PAD < k.top || r.top - PAD > k.bottom));
    if (hit) { tip.setOpacity(0); return; }
    kept.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  });
}

/** 按当前流派数据重绘地名与路线图层（切换流派/进入地图页时调用） */
function renderMapData() {
  // 神话异志：神话舆图全部为古式示意图，不渲染真实 Leaflet 图层
  if (initialSect === "myth") return;
  if (!map) return;
  clearMapLayers();

  const places = bookData.places || [];
  const routes = bookData.routes || [];

  // 地名：圆点 + 名称标签。
  // 东部几处（曲阜—邹城、嵩山、商丘）在整朝视野里只有几像素宽，常显标签会糊成一团；
  // 且同一座城/同一座山上常登记了好几处胜迹（嵩阳书院 3 条、商丘 3 条、洛阳 2 条），
  // 旧版一条一个标签，叠起来连地名都读不出。这里做两件事：
  //   1) 12km 内的同一处地名合成一个点，弹窗里并列列出，不再各挂一枚标签；
  //   2) 标签随缩放显隐：zoom<6 只留圆点，放大后再出名字（见 syncGuoxueLabels）。
  const PLACE_MERGE_DEG = 0.12;   // ≈13km，同城/同山；再远就不是一处了
  const placeGroups = [];
  places.forEach((p) => {
    if (typeof p.lat !== "number" || typeof p.lng !== "number") return;
    const g = placeGroups.find((x) => Math.abs(x.lat - p.lat) < PLACE_MERGE_DEG && Math.abs(x.lng - p.lng) < PLACE_MERGE_DEG);
    if (g) { g.items.push(p); return; }
    placeGroups.push({ lat: p.lat, lng: p.lng, items: [p] });
  });
  placeGroups.forEach((g, gi) => {
    const main = g.items[0];
    const kind = placeKind(main.name);
    const dot = L.circleMarker([g.lat, g.lng], {
      radius: 7, color: "#ffffff", weight: 2,
      fillColor: kind === "site" ? "#f0a500" : "#c0392b", fillOpacity: 0.95,
    });
    const more = g.items.length > 1 ? `<small class="map-place-more">等 ${g.items.length} 处</small>` : "";
    // 八个地名挤在华北—江淮时，全部向右排会叠成两层字。左右交替、上下错半行，
    // 让每一枚点都留得住名字；更密的图仍由 declutterGuoxueLabels 兜底。
    const dir = gi % 2 ? "left" : "right";
    const dy = ((gi % 3) - 1) * 10;
    dot.bindTooltip(
      `<span class="map-place-inner"><i class="dot dot-${kind}"></i>${esc(main.name)}${more}</span>`,
      { direction: dir, offset: [dir === "right" ? 8 : -8, dy], permanent: true, className: "map-place-tip" }
    );
    // 点圆点出的是站内纸卡，不是 Leaflet 自带白框：这样才能和主站「一地千年」一样，
    // 在同一张卡里补同地记载、同城胜迹，并把关闭按钮留在右上角。
    dot.on("click", (e) => {
      // 阻止冒泡到 document 的「点卡外关闭」监听：否则卡片刚打开就被同一次点击关掉
      if (e && e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
      showGxPlacePopup(g);
    });
    dot._kind = kind === "site" ? "site" : "place";
    dot._groupSize = g.items.length;
    if (gxPlacesOn) dot.addTo(map);
    mapLayers.places.push(dot);
  });
  gxPlaceGroupCount = placeGroups.length;
  syncGuoxueLabels();

  // 路线：线 + 起终点标签，默认全部隐藏，点按钮才显示对应那条
  routeLayerGroups = [];
  // mapLayers.routes 与主站 leafletLayers.routes 保持同一约定：登记本流派的路线图层
  // （折线 + 起终点圆点），供 setRouteStyles 与冒烟测试按顺序读取。此前只写 routeLayerGroups，
  // 导致 setRouteStyles 成为永远遍历空数组的死代码、且 mapLayers.routes 恒为空。
  mapLayers.routes = [];
  routes.forEach((r, ri) => {
    const pts = (r.points || []).filter(p => typeof p.lat === "number" && typeof p.lng === "number");
    if (pts.length < 2) return;
    const line = L.polyline(pts.map((p) => [p.lat, p.lng]), {
      // 路线本身没有点击语义（换线走卡片）。若保持可交互，默认透明的 13 条诗路线会压在
      // 地名圆点上面，把「点地名出卡」的点击全吃掉；这里让路线永久不吃鼠标事件。
      color: "#c0392b", weight: 3, opacity: 0, dashArray: null, interactive: false,
    });
    routeLayerGroups.push({ line, marks: [], arrows: [] });
    mapLayers.routes.push(line);

    pts.forEach((pt, i) => {
      const m = L.circleMarker([pt.lat, pt.lng], {
        radius: i === 0 ? 7 : 5, color: "#fff", weight: 2,
        fillColor: i === 0 ? "#2e7d32" : (i === pts.length - 1 ? "#a0251c" : "#c0392b"),
        fillOpacity: 0,
        // 白描边也要一起收起来：只把 fillOpacity 归零的话，中途站点的白圈仍留在图上，
        // 默认视图里会漂着一片来路不明的空心圆（用户截图里那些白圈）
        opacity: 0,
      });
      m.bindTooltip(
        `<span class="route-pt-tip"><b>${esc(pt.name || "")}</b>${pt.modern ? `<small>${esc(pt.modern)}</small>` : ""}</span>`,
        { direction: "top", offset: [0, 8], permanent: true, className: "map-route-tip", opacity: 0 }
      );
      routeLayerGroups[routeLayerGroups.length - 1].marks.push(m);
      // 只登记起终点（首尾两点）到 mapLayers.routes，与主站「路线图层只含线 + 起终点」的约定一致；
      // 途经点圆点归 routeLayerGroups[].marks，不混进路线图层列表。
      if (i === 0 || i === pts.length - 1) mapLayers.routes.push(m);
    });

    // 每段中点放一个指向行进方向的三角箭头
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const midLat = (a.lat + b.lat) / 2;
      const midLng = (a.lng + b.lng) / 2;
      // 北向为0、顺时针的方位角，墨卡托投影下东西向按纬度修正
      const φ0 = midLat * Math.PI / 180;
      const dy = (b.lat - a.lat);
      const dx = (b.lng - a.lng) * Math.cos(φ0);
      const ang = Math.atan2(dx, dy) * 180 / Math.PI;
      const icon = L.divIcon({
        className: "route-arrow-wrap",
        iconSize: [16, 16],
        iconAnchor: [8, 8],
        html: `<div class="route-arrow" style="transform:rotate(${ang}deg)"></div>`,
      });
      const am = L.marker([midLat, midLng], { icon, interactive: false, keyboard: false, opacity: 0 });
      routeLayerGroups[routeLayerGroups.length - 1].arrows.push(am);
    }
  });

  // 全部加到地图但默认透明
  routeLayerGroups.forEach((g) => {
    g.line.addTo(map);
    g.marks.forEach((m) => m.addTo(map));
    g.arrows.forEach((a) => a.addTo(map));
  });

  // 诗路站点（仅诗词鉴赏）：13 条诗路的途经点按站名去重，铺成一层「驿站」。
  // 只补「诗路落脚点」，不动故里/寺观两类点位，也不参与「百家纪事」事件逻辑。
  // 国家尺度上 46 个站名排不下，按重要度做屏幕避让：放不下的只留点，悬停补名字。
  poemStationGroup = null;
  poemStationCount = 0;
  poemStationMarks = [];
  if (currentSect === "shiwen") {
    const byName = new Map();
    const stationWeight = (name) => (
      /长安|洛阳|金陵|建康|临安|杭州|成都|扬州|苏州|黄州|江州|岳阳|夔州|秦州|凉州|敦煌|幽州|广州|荆州|襄阳|汴州|开封/.test(name) ? 3 : 0
    );
    routes.forEach((r, ri) => {
      (r.points || []).forEach((p) => {
        if (typeof p.lat !== "number" || typeof p.lng !== "number") return;
        const raw = String(p.name || "").trim();
        if (!raw) return;
        // 「卫国·濮阳」这类带国名的站点取「·」后的地名做去重键
        const key = raw.replace(/^[^·]{1,6}·\s*/, "");
        const hit = byName.get(key);
        if (hit) { hit.routes.add(r.name); return; }
        byName.set(key, { name: key, lat: p.lat, lng: p.lng, routes: new Set([r.name]), firstRi: ri });
      });
    });
    if (byName.size) {
      if (!map.getPane("poemRoutes")) {
        const pane = map.createPane("poemRoutes");
        pane.style.zIndex = 380;   // 诗路底网：在故里点位之下，只作背景
      }
      if (!map.getPane("poemStations")) {
        const pane = map.createPane("poemStations");
        pane.style.zIndex = 410;   // 驿站要能悬停：压在故里大点之上、路线动画标记之下
      }
      const group = L.layerGroup();
      // 十三条诗路的底网：极淡的实线把落脚点串起来，让「点」读得出是路，不是撒芝麻。
      // 不取代选中路线的高亮线，也不吃鼠标事件。
      routes.forEach((r) => {
        const coords = (r.points || [])
          .filter((p) => typeof p.lat === "number" && typeof p.lng === "number")
          .map((p) => [p.lat, p.lng]);
        if (coords.length < 2) return;
        L.polyline(coords, {
          pane: "poemRoutes", color: "#7c5a35", weight: 1, opacity: .16,
          lineCap: "round", interactive: false,
        }).addTo(group);
      });
      [...byName.values()].forEach((s) => {
        const icon = L.divIcon({
          className: "station-label-icon",
          html: `<span class="station-mark"><i></i><b>${esc(s.name)}</b></span>`,
          iconSize: [9, 9],
          iconAnchor: [4.5, 4.5],
        });
        const mk = L.marker([s.lat, s.lng], {
          icon, pane: "poemStations", keyboard: false, riseOnHover: true,
        });
        mk.bindTooltip(
          `<span class="station-pt-tip"><b>${esc(s.name)}</b><small>${s.routes.size} 条诗路经此</small></span>`,
          { direction: "top", offset: [0, -3], className: "map-station-tip" }
        );
        mk.bindPopup(`<b>${esc(s.name)}</b><p class="note">经此诗路：${esc([...s.routes].join("、"))}</p>`);
        mk.addTo(group);
        poemStationMarks.push({
          marker: mk,
          priority: s.routes.size * 1000 + stationWeight(s.name) * 100 + (100 - Math.min(99, s.firstRi)),
        });
      });
      poemStationGroup = group;
      poemStationCount = byName.size;
      if (poemStationsOn) group.addTo(map);
    }
  }
  // 站名避让：缩放/平移后重排，标签互不压字；放不下的留点，悬停时再浮出
  if (poemStationReflow) {
    map.off("zoomend", poemStationReflow);
    map.off("moveend", poemStationReflow);
  }
  poemStationReflow = scheduleStationLabels;
  map.on("zoomend", poemStationReflow);
  map.on("moveend", poemStationReflow);
  const mapLeaf = document.getElementById("map-leaf");
  if (mapLeaf) mapLeaf.classList.toggle("poem-paper", currentSect === "shiwen");
  syncPoemMapNote();
  requestAnimationFrame(scheduleStationLabels);

  renderRouteButtons(routes);
  // 默认没有任何路线展开：图例里的「路线起点/终点」先收起（它们对应的绿/红点此时不在图上）
  const mapLegend = document.querySelector(".map-legend");
  if (mapLegend) mapLegend.classList.remove("route-on");
  // 默认展示「百家纪事」汇总（与舆图疆域默认展开「该朝事件」一致）；
  // 没有事件的流派（诗词鉴赏）仍按原样收起面板。
  // 每次重渲染都回到「未选中任何事件」：切流派后旧的事件标记与隐藏的地名都要复位。
  activeSectEventId = null;
  clearSectEventMarker();
  if ((bookData.events || []).length) {
    sectEventShowAll = false;
    showSectEventsSummary();
  } else {
    hideRouteDetail();
  }

  // 视野：优先按路线外接框，否则按地名外接框；都没有则保持默认中国视野
  const bounds = (routes.length
    ? routes.flatMap((r) => (r.points || []).map((p) => [p.lat, p.lng]))
    : places.map((p) => [p.lat, p.lng]));
  if (bounds.length) {
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 6 });
    // 龟兹（82.96E）、奈良（135.8E）这类远点会把整幅画压到 zoom≈4，中国东部挤成一小块，
    // 二十多枚地名标签互相盖住。低于 5 级就改成「以中国为主」的固定视野：
    // 远点仍在图上（滚轮缩小即可看到），但默认先看得清中原与江南。
    if (map.getZoom() < 5) map.setView([33.5, 112.5], 5);
  } else {
    map.setView([34.5, 108.9], 5);
  }
  syncGuoxueLabels();
  syncGxLegend();
  // 首次渲染的标签位置要等视野定下来才算得准，这里再排一次
  setTimeout(declutterGuoxueLabels, 120);
}

/** 三角统一用实心、同字号：上下两态只换方向，不再一大一小 */
function routeCaretHtml(up) {
  return `<span class="route-caret" aria-hidden="true">${up ? "▲" : "▼"}</span>`;
}

/** 「路线演绎」触发器上的文案：目录打开时用通用文案；详情态用固定动作文案 */
function routeModeLabelText() {
  const routes = bookData.routes || [];
  const dir = routeDirEl || document.getElementById("map-route-dir");
  const open = !!(dir && !dir.classList.contains("hidden"));
  if (open) return `路线演绎 ${routes.length} 条${routeCaretHtml(false)}`;
  if (activeRoute !== null && activeRoute !== undefined && routes[activeRoute]) {
    return `点击该处返回所有路线${routeCaretHtml(true)}`;
  }
  return `路线演绎 ${routes.length} 条${routeCaretHtml(false)}`;
}

/** 切内容区：路线清单与「百家纪事 / 诗人生平」共用 #route-detail 那一块。
 *  开＝清单接管、汇总整块收起；关＝把原来那块放回来。不是浮层叠加。 */
function setRouteDirOpen(open) {
  const dir = routeDirEl || document.getElementById("map-route-dir");
  const detail = document.getElementById("route-detail");
  if (dir) dir.classList.toggle("hidden", !open);
  if (detail) detail.classList.toggle("hidden", open);
}

/** 收口「路线演绎」的选中态：清单打开或图上正演着某条线，都是选中态（红底白字）。
 *  与「百家纪事 / 诗人生平」互斥——有路线时它让出红底，回到汇总时再拿回来。 */
function syncRouteModeState() {
  if (!routeModeEl) return;
  const open = !!(routeDirEl && !routeDirEl.classList.contains("hidden"));
  const active = activeRoute !== null && activeRoute !== undefined;
  routeModeEl.classList.toggle("on", open || active);
  routeModeEl.classList.toggle("open", open);
  routeModeEl.setAttribute("aria-expanded", String(open));
  // 「路线演绎」只负责切到清单，不再变成「收起路线」；回汇总走「诗人生平」那枚开关
  routeModeEl.innerHTML = routeModeLabelText();
  routeModeEl.title = open
    ? "当前在路线选择，点一条线在地图上演绎"
    : active
      ? "点击该处返回所有路线"
      : "展开全部路线，点选一条在地图上演绎";
  const evt = document.querySelector(".evt-toggle-btn");
  if (evt) evt.classList.toggle("on", !open && !active);
}

/** 收起路线清单（只收清单，不撤图上正在演绎的线；内容区还给原汇总） */
function closeRoutePanel(opts = {}) {
  if (!routePanelEl) return;
  routePanelEl.classList.add("hidden");
  setRouteDirOpen(false);
  // 取消选中某条线后详情卡会被清空：这时把「百家纪事 / 诗人生平」放回来，
  // 内容区永远有东西，不留下空白卡。
  const active = activeRoute !== null && activeRoute !== undefined;
  if (!active && !opts.silent) showSectEventsSummary();
  syncRouteModeState();
}

/** 路线卡副行：站数 + 起止站。只取「·」后的短地名，避免「卫都·濮阳 → 陈国·淮阳」
 *  这类行政前缀把一行撑满；没有坐标点时退回站数。 */
function routeCardMetaText(r) {
  const n = (r.points || []).length;
  const pts = (r.points || []).filter((p) => p && p.name);
  const shortName = (p) => String(p.name || "").split(/[·・]/).pop().trim();
  const from = pts.length ? shortName(pts[0]) : "";
  const to = pts.length > 1 ? shortName(pts[pts.length - 1]) : "";
  const path = from ? (to && to !== from ? `${from} → ${to}` : from) : "";
  return `${n} ${r.unit || "站"}${path ? ` · ${path}` : ""}`;
}

/** 路线开关按钮：与帝王谱系舆图疆域同一套——按钮行只留「路线演绎 N 条」一枚，
 *  点开时用路线目录接管下方内容区（「百家纪事 / 诗人生平」整块收起）。
 *  清单按流派分组、每条一张带编号与起止站的卡片，点一条即换成路线详情并收起清单。
 *  展开/收起只切 .hidden、不重渲染。每次重渲染回到收起态。 */
function renderRouteButtons(routes) {
  const box = $("#map-route-btns");
  if (!box) return;
  box.innerHTML = "";
  routePanelEl = null;
  routeModeEl = null;
  // 神话舆图：一共只有 5 条路线，本来就该平铺。myth.html 里没有 #map-route-dir，
  // 旧的两态目录在这页没有落点——5 张路线卡被塞进按钮行里隐藏的 .route-sub，
  // 页面上只剩一枚「点击该处返回所有路线」的死按钮。这里直接改成一排常驻路线签。
  if (initialSect === "myth") { renderMythRouteBar(box, routes); return; }
  const dir = $("#map-route-dir");
  routeDirEl = dir;
  if (dir) {
    dir.classList.add("hidden");
    dir.innerHTML = `<div class="route-detail-head" style="border-left-color:#c0392b">
        <span class="route-detail-name">路线演绎 · 选一条在图上走</span>
        <span class="route-detail-year">共 ${routes.length} 条</span>
      </div>`;
  }
  // 路线清单先攒在 .route-sub 里，挂进内容区的清单卡；触发器单独留在按钮行。
  // 「全部」下按流派分节，单派内不再加节标题——24 条平铺成一块才是「密」的根源。
  const sub = document.createElement("div");
  sub.className = "route-sub hidden";
  routePanelEl = sub;
  const btns = [];
  const makeCard = (r, ri, seq) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "route-btn route-card";
    b.dataset.ri = String(ri);
    b.title = `${r._sectName ? `${r._sectName} · ` : ""}${r.name} · ${routeCardMetaText(r)}`;
    b.setAttribute("aria-label", `${r.name}，${routeCardMetaText(r)}`);
    b.innerHTML = `<span class="route-card-no">${String(seq).padStart(2, "0")}</span>`
      + `<span class="route-card-main">`
      + `<span class="route-card-name">${esc(r.name)}</span>`
      + `<span class="route-card-meta">${esc(routeCardMetaText(r))}</span>`
      + `</span><span class="route-card-go" aria-hidden="true">›</span>`;
    b.addEventListener("click", () => {
      toggleRoute(ri);
      closeRoutePanel();   // 选中即收起：清单不留在页面上挡内容
    });
    btns.push(b);
    return b;
  };
  const groups = [];
  const groupIndex = new Map();
  routes.forEach((r, ri) => {
    const key = r._sectName || "路线";
    let g = groupIndex.get(key);
    if (!g) {
      g = { key, items: [] };
      groupIndex.set(key, g);
      groups.push(g);
    }
    g.items.push({ r, ri });
  });
  let seq = 0;
  if (groups.length > 1) {
    groups.forEach((g) => {
      const section = document.createElement("section");
      section.className = "route-group";
      const head = document.createElement("div");
      head.className = "route-group-head";
      head.innerHTML = `<span>${esc(g.key)}</span><em>${g.items.length} 条</em>`;
      const grid = document.createElement("div");
      grid.className = "route-card-grid";
      g.items.forEach(({ r, ri }) => grid.appendChild(makeCard(r, ri, ++seq)));
      section.appendChild(head);
      section.appendChild(grid);
      sub.appendChild(section);
    });
  } else {
    const grid = document.createElement("div");
    grid.className = "route-card-grid";
    routes.forEach((r, ri) => grid.appendChild(makeCard(r, ri, ++seq)));
    sub.appendChild(grid);
  }
  if (routes.length) {
    const mode = document.createElement("button");
    mode.className = "route-btn route-mode-btn";
    routeModeEl = mode;
    mode.type = "button";
    mode.setAttribute("aria-expanded", "false");
    mode.textContent = routeModeLabelText();
    mode.addEventListener("click", () => {
      const open = !dir || dir.classList.contains("hidden");
      // 已经开着就不再收起：回「诗人生平 / 百家纪事」走它自己的开关
      if (!open) { syncRouteModeState(); return; }
      sub.classList.remove("hidden");
      setRouteDirOpen(true);
      syncRouteModeState();
    });
    box.appendChild(mode);
    if (dir) dir.appendChild(sub);
    else box.appendChild(sub);
  }
  // Esc 收起清单（清单是内容区的一部分，点页面别处不该把它关掉）
  if (box._routeEsc) document.removeEventListener("keydown", box._routeEsc);
  box._routeEsc = (e) => { if (e.key === "Escape") closeRoutePanel(); };
  document.addEventListener("keydown", box._routeEsc);
  // 「百家纪事 / 本派纪事」开关：与帝王谱系舆图疆域的「该朝事件」同款，放在最前面。
  // 没有事件的流派（如诗词鉴赏）不出现这个开关。
  let evtBtn = null;
  if ((bookData.events || []).length) {
    evtBtn = document.createElement("button");
    evtBtn.className = "route-btn evt-toggle-btn on";
    evtBtn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">'
      + '<circle cx="3.1" cy="4" r="1.35" fill="currentColor"/>'
      + '<circle cx="3.1" cy="8" r="1.35" fill="currentColor"/>'
      + '<circle cx="3.1" cy="12" r="1.35" fill="currentColor"/>'
      + '<rect x="6.1" y="3.25" width="8.3" height="1.6" rx=".8" fill="currentColor"/>'
      + '<rect x="6.1" y="7.2" width="8.3" height="1.6" rx=".8" fill="currentColor"/>'
      + '<rect x="6.1" y="11.15" width="8.3" height="1.6" rx=".8" fill="currentColor"/>'
      + `</svg><span>${sectEventLabel()}</span>`;
    evtBtn.addEventListener("click", () => {
      // 只清路线胶囊的选中态；「地名」「诗路站点」是图层开关，不能被事件开关顺手关掉
      box.querySelectorAll(".route-btn:not(.station-toggle-btn):not(.place-toggle-btn)").forEach((b) => b.classList.remove("on"));
      evtBtn.classList.add("on");
      // 回到汇总视图 = 不再选中任何事件：撤掉地图上的事件标记，地名全部恢复
      activeSectEventId = null;
      clearSectEventMarker();
      showSectEventsSummary();
      closeRoutePanel();   // 回到汇总时把路线浮层一并收起
    });
    box.insertBefore(evtBtn, box.firstChild);
  }
  // 「地名 N 处」：与主站同名开关。国学两图默认把地名点全铺开，点一下整层撤回，
  // 图例里的「圣贤故里 / 书院寺观」跟着下线；再点恢复。只动地名层，不动路线与事件。
  if (gxPlaceGroupCount > 0) {
    const plBtn = document.createElement("button");
    plBtn.className = "route-btn place-toggle-btn" + (gxPlacesOn ? " on" : "");
    plBtn.type = "button";
    plBtn.setAttribute("aria-pressed", String(gxPlacesOn));
    plBtn.textContent = `地名 ${gxPlaceGroupCount} 处`;
    plBtn.title = gxPlacesOn ? "收起地图上的地名点，只留路线与事件" : "铺开地图上的地名点";
    plBtn.addEventListener("click", () => {
      gxPlacesOn = !gxPlacesOn;
      (mapLayers.places || []).forEach((m) => {
        if (!m || !map) return;
        if (gxPlacesOn) { if (!map.hasLayer(m)) m.addTo(map); }
        else if (map.hasLayer(m)) map.removeLayer(m);
      });
      plBtn.classList.toggle("on", gxPlacesOn);
      plBtn.setAttribute("aria-pressed", String(gxPlacesOn));
      plBtn.title = gxPlacesOn ? "收起地图上的地名点，只留路线与事件" : "铺开地图上的地名点";
      syncGxLegend();
      syncGuoxueLabels();
      declutterGuoxueLabels();
    });
    box.appendChild(plBtn);
  }
  // 「诗路站点 N 处」：诗词鉴赏专属的图层开关，默认开。
  // 语义是「把 13 条诗路的全部途经点铺成淡色底点」，展开某条路线时自动收起，
  // 免得和那条线自己的站点标记叠在一起。
  if (currentSect === "shiwen" && poemStationGroup && poemStationCount) {
    const stBtn = document.createElement("button");
    stBtn.className = "route-btn station-toggle-btn" + (poemStationsOn ? " on" : "");
    stBtn.type = "button";
    stBtn.setAttribute("aria-pressed", String(poemStationsOn));
    stBtn.textContent = `诗路站点 ${poemStationCount} 处`;
    stBtn.title = "把 13 条诗路的落脚点铺在图上；站名随缩放避让，悬停看经此诗路";
    stBtn.addEventListener("click", () => {
      poemStationsOn = !poemStationsOn;
      if (poemStationsOn) {
        if (activeRoute === null) { poemStationGroup.addTo(map); scheduleStationLabels(); }
      } else {
        map.removeLayer(poemStationGroup);
      }
      stBtn.classList.toggle("on", poemStationsOn);
      stBtn.setAttribute("aria-pressed", String(poemStationsOn));
      syncGxLegend();
      syncPoemMapNote();
    });
    box.appendChild(stBtn);
  }
  box.classList.toggle("hidden", routes.length === 0 && !(bookData.events || []).length && gxPlaceGroupCount === 0);
  syncRouteModeState();
}

/** 神话舆图专用：5 条路线平铺成一排路线签，点哪条换哪条。
 *  这一页不设「目录 / 返回」两态：路线本来就少，目录反而是多一跳。
 *  （封神·战场原来只能从「神魔长篇」进去，现在五个入口都在明面上。）*/
function renderMythRouteBar(box, routes) {
  box.classList.add("route-flat");
  box.classList.remove("hidden");
  routeDirEl = null;               // 这一页没有目录容器，别让别处的 <div id="map-route-dir"> 抢走选中态
  const bar = document.createElement("div");
  bar.className = "route-flat-bar";
  bar.setAttribute("role", "tablist");
  bar.setAttribute("aria-label", "神话舆图路线");
  routes.forEach((r, ri) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "route-btn route-flat-btn";
    b.dataset.ri = String(ri);
    b.setAttribute("role", "tab");
    b.title = `${r.name} · ${routeCardMetaText(r)}`;
    b.innerHTML = `<span class="rf-no">${String(ri + 1).padStart(2, "0")}</span>`
      + `<span class="rf-main">`
      + `<span class="route-card-name">${esc(r.name)}</span>`
      + `<span class="route-card-meta">${(r.points || []).length} ${esc(r.unit || "站")}</span>`
      + `</span>`;
    b.addEventListener("click", () => {
      // 再点当前路线不收起：这页没有「未选路线」的状态，
      // 只把这条线的首站卡片叫回来，免得点一下整页空掉。
      if (activeRoute === ri) {
        const cfg = ROUTE_SCHEMATIC[ri];
        const first = cfg && cfg.hots && cfg.hots[0];
        if (first) showSchematicDetail(first);
        return;
      }
      toggleRoute(ri);
    });
    bar.appendChild(b);
  });
  box.appendChild(bar);
  syncRouteButtons();
}

// ---------- 百家纪事（对应舆图疆域的「该朝事件」） ----------
const SECT_ACCENT = "#a8352a";   // 与站点主色一致，用作汇总面板标题的左侧色条
let sectEventShowAll = false;
let activeSectEventId = null;

/** 开关文案：单派看本派纪事，全部看各派合起来的百家纪事。
 *  用 currentSect 而不是 initialSect——切换流派后 initialSect 仍是首屏那个。 */
function sectEventLabel() {
  if (currentSect === "shiwen") return "诗人生平";
  return currentSect === "all" ? "百家纪事" : "本派纪事";
}

/** 把事件的 date 字符串折成一个可比较的年份数（公元前为负）。
 *  支持三种写法：前522 / 522 / 前6世纪（取该世纪起点，公元前 6 世纪 = 前600）。
 *  认不出的返回 0，排序时落到中段，不至于把顺序弄乱。 */
function sectEventYear(e) {
  const d = String((e && e.date) || "").trim();
  let m = d.match(/^前?(\d+)世纪$/);
  if (m) {
    const n = Number(m[1]);
    return d.startsWith("前") ? -n * 100 : (n - 1) * 100;
  }
  m = d.match(/^约?前(\d+)$/);
  if (m) return -Number(m[1]);
  m = d.match(/^约?(\d+)$/);
  if (m) return Number(m[1]);
  return 0;
}

/** 事件汇总：把「百家纪事」的胶囊列进 #route-detail（与路线详情共用同一面板） */
function showSectEventsSummary() {
  // 清单与汇总是同一块内容区：别处要重绘汇总时先把清单收起，避免两张卡同时出现
  if (routeDirEl && !routeDirEl.classList.contains("hidden")) closeRoutePanel({ silent: true });
  // 按时间排序：合并各派后若按流派顺序拼接，公元前后的条目会交错得很乱
  // （前6世纪、前5世纪这种世纪写法排在 819 年之后）。slice() 避免改动 bookData 本身。
  const events = (bookData.events || []).slice().sort((a, b) => sectEventYear(a) - sectEventYear(b));
  const box = $("#route-detail");
  if (!box) return;
  if (!events.length) { hideRouteDetail(); return; }
  // 先复位路线图层与高亮，但保留面板（马上要往里写事件胶囊）
  hideRouteDetail({ keepPanel: true });
  // 注意：这里不能把 activeSectEventId 清空——「展示更多」会重渲染本面板，
  // 清掉会让已选中的事件与地图上的标记脱节。清空只发生在点开关或切流派时。

  const LIMIT = 12;
  const overflow = events.length > LIMIT;
  const shown = (overflow && !sectEventShowAll) ? events.slice(0, LIMIT) : events;
  const chips = shown.map((e) => {
    const where = (e.place && e.place.name) || "";
    // 诗词事件的标题多不含人名（「流放遇赦东归」单看不知是谁），补一位核心人物在后面；
    // 思想板块的事件名本身常带人名（「孔子杏坛讲学」），再拼一遍就重复了，所以不加。
    // 人物取 people[0]：约定首位即该卡主角（如「长安听李凭弹箜篌」people 为 李贺+李凭）。
    const who = (currentSect === "shiwen" && e.people && e.people[0]) ? String(e.people[0]) : "";
    // 人物提一级（比地名深一点），让人先落到「这是谁」再落到「在哪」
    const tail = `${who ? `<em>${esc(who)}</em>` : ""}${who && where ? "·" : ""}${where ? esc(where) : ""}`;
    return `<button class="sect-evt-chip${e.id === activeSectEventId ? " on" : ""}" data-eid="${esc(e.id)}">`
      + `<b>${esc(e.date)}</b> ${esc(e.name)}${tail ? `<i>${tail}</i>` : ""}</button>`;
  }).join("");

  box.classList.remove("hidden");
  box.innerHTML = `
    <div class="route-detail-head" style="border-color:${SECT_ACCENT}">
      <span class="route-detail-name">${sectEventLabel()}</span>
      <span class="route-detail-year">共 ${events.length} 件${overflow && !sectEventShowAll ? ` · 显示前 ${LIMIT}` : ""}</span>
    </div>
    <div class="sect-evt-grid">${chips}</div>
    ${overflow ? `<div class="evt-summary-more"><button class="evt-more-btn" id="sect-evt-more">${
      sectEventShowAll ? "收起 ▴" : `展示更多（还有 ${events.length - LIMIT} 个）▾`}</button></div>` : ""}`;

  box.querySelectorAll(".sect-evt-chip").forEach((c) => {
    c.addEventListener("click", () => {
      const ev = events.find((x) => x.id === c.dataset.eid);
      if (!ev) return;
      activeSectEventId = ev.id;
      box.querySelectorAll(".sect-evt-chip").forEach((x) => x.classList.toggle("on", x === c));
      showSectEventOnMap(ev);
    });
  });
  const more = $("#sect-evt-more");
  if (more) {
    more.addEventListener("click", () => {
      sectEventShowAll = !sectEventShowAll;
      showSectEventsSummary();
    });
  }
  // 面板与地图保持一致：选了事件就只留那一枚地点名，否则恢复全部地名
  if (activeSectEventId) hideAllPlaces(); else showAllPlaces();
}

/** 隐藏所有地名圆点与常显地名标签：点选某个事件后，地图上只留该事件的地点名 */
function hideAllPlaces() {
  mapLayers.places.forEach((p) => {
    p.setStyle({ opacity: 0, fillOpacity: 0 });
    const tip = p.getTooltip && p.getTooltip();
    if (tip) tip.setOpacity(0);
  });
  syncGxLegend();
}

/** 恢复所有地名圆点与常显地名标签 */
function showAllPlaces() {
  mapLayers.places.forEach((p) => {
    p.setStyle({ opacity: 1, fillOpacity: 0.95 });
    const tip = p.getTooltip && p.getTooltip();
    if (tip) tip.setOpacity(1);
  });
  syncGxLegend();
  // 恢复后仍要避让一次，否则放大状态下又会叠成一团
  declutterGuoxueLabels();
}

/** 撤掉「百家纪事」落在地图上的事件标记 */
function clearSectEventMarker() {
  (mapLayers.events || []).forEach((m) => { if (m && map) map.removeLayer(m); });
  mapLayers.events = [];
}

/** 点事件胶囊：在地图上标出该事件的古地名，镜头飞过去，并在左侧弹窗展示事件。
 *  标记与帝王谱系舆图疆域同款：⚑ 圆点 + 古地名 +（今地名）；
 *  同时只保留一枚，点下一个事件时先撤掉上一枚。 */
function showSectEventOnMap(ev) {
  if (!map) return;
  const place = ev.place || {};
  const lat = Number(ev.lat), lng = Number(ev.lng);
  // 先撤掉上一次的事件标记，并把其余地名点与地名标签全部隐去——
  // 点选一个事件后，地图上只应留下这一个地点的名字。
  clearSectEventMarker();
  hideAllPlaces();
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    const icon = L.divIcon({
      className: "map-event",
      html: `<div class="map-event-inner">`
        + `<span class="map-event-icon">⚑</span>`
        + `<span class="map-event-name">${esc(place.name || ev.name)}</span>`
        + `<span class="map-event-modern">${place.modern ? `（今${esc(place.modern)}）` : ""}</span>`
        + `</div>`,
      iconSize: null,
    });
    const marker = L.marker([lat, lng], { icon, zIndexOffset: 1000 }).addTo(map);
    mapLayers.events.push(marker);
    map.flyTo([lat, lng], Math.max(map.getZoom(), 7), { duration: 0.7 });
  }
  showSectEventPopup(ev);
}

/** 事件弹窗：标题 + 时间 + 地点 + 人物 + 正文；配图按约定路径取，缺图整块移除 */
function showSectEventPopup(ev) {
  const pop = document.getElementById("map-popup");
  if (!pop) return;
  const place = ev.place || {};
  const where = place.name ? `${esc(place.name)}${place.modern ? `（今${esc(place.modern)}）` : ""}` : "";
  const people = (ev.people || []).map(esc).join("、");
  // 配图目录：思想纪事走 sect-events，诗词生平事件走独立的 poet-events
  const imgDir = currentSect === "shiwen" ? "poet-events" : "sect-events";
  const img = `../../data/portraits/${imgDir}/${encodeURIComponent(ev.id)}.jpg`;
  const quotes = (ev.quotes || [])
    .map((q) => `<blockquote class="evt-quote">
        <p class="evt-quote-original">${esc(q.original)}</p>
        ${q.translation ? `<p class="evt-quote-translation">${esc(q.translation)}</p>` : ""}
      </blockquote>`)
    .join("");
  const significance = (ev.significance || [])
    .map((s) => `<li>${esc(s)}</li>`)
    .join("");
  pop.classList.remove("hidden");
  pop.innerHTML = `<button class="close" aria-label="关闭">✕</button>
    <h4>${esc(ev.name)} <small>· ${esc(ev.date)}</small></h4>
    <figure class="event-fig">
      <img src="${img}" alt="${esc(ev.name)}"
        onload="this.closest('.event-fig').classList.add('loaded')"
        onerror="this.closest('.event-fig').remove()"/>
    </figure>
    ${where ? `<p class="evt-place">${where}</p>` : ""}
    ${ev.summary ? `<p class="evt-summary">${esc(ev.summary)}</p>` : ""}
    ${people ? `<p class="evt-people"><b>核心人物：</b>${people}</p>` : ""}
    <p class="evt-body">${esc(ev.narrative)}</p>
    ${quotes ? `<div class="evt-quotes"><h5>原文与译文</h5>${quotes}</div>` : ""}
    ${significance ? `<div class="evt-significance"><h5>意义与影响</h5><ul>${significance}</ul></div>` : ""}`;
  const close = pop.querySelector(".close");
  if (close) close.addEventListener("click", () => pop.classList.add("hidden"));
}

// 点事件卡外面任意位置即关闭（与帝王谱系舆图疆域同一交互习惯）。
// 放行 .sect-evt-chip：点胶囊本身要开新卡，不能刚开就被这条监听关掉。
if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("click", (e) => {
    const pop = document.getElementById("map-popup");
    if (!pop || pop.classList.contains("hidden")) return;
    const t = e.target;
    if (!t || typeof t.closest !== "function") return;
    if (pop.contains(t)) return;
    // 地图内的点击不关地名卡：点另一个点要换卡，点空白处也不该把刚打开的卡收掉。
    // 关闭走卡片右上角的 ✕，与站内其他纸卡一致。
    if (t.closest("#map-leaf")) return;
    if (t.closest(".sect-evt-chip")) return;
    pop.classList.add("hidden");
  });
}

// 山海经示意图热点：严格按原著方位——昆仑居中，南山经在南（下），西山经在西（左），北山经在北（上），海外东经在东（右）
const SCHEMATIC_HOTS = [
  { x: 50, y: 45, name: "昆仑之丘", hook: "天帝在下界的都邑，陆吾守门，西王母居此。", img: "kunlun.jpg", desc: "《西山经》：『昆仑之丘，是实惟帝之下都，神陆吾司之。』<span class='tr'>译文：昆仑山是天帝在下界的都邑，由天神陆吾掌管。</span>陆吾虎身九尾、人面虎爪。《大荒西经》：『西海之南，流沙之滨，赤水之后，黑水之前，有大山，名曰昆仑之丘……其下有弱水之渊环之，其外有炎火之山，投物辄然。』<span class='tr'>译文：西海以南、流沙岸边、赤水与黑水之间，有座大山叫昆仑之丘；山下有弱水深渊环绕，山外是燃着大火的山，东西投进去立刻就烧起来。</span>西王母蓬发戴胜、虎齿豹尾，穴居于此，司天之厉及五残，三青鸟为之取食。<span class='tr'>译文：西王母蓬发上戴着玉胜，长着老虎的牙齿、豹子的尾巴，穴居于此；她掌管上天的灾厉与五刑残杀，有三只青鸟替她往返取食。</span>" },
  { x: 27, y: 80, name: "招摇山", hook: "南山经第一山，桂树金玉与祝余草自此开篇。", img: "zhaoyao.jpg", desc: "《南山经》开篇第一山：『南山经之首曰鹊山，其首曰招摇之山，临于西海之上，多桂，多金玉。』<span class='tr'>译文：南山经首列叫鹊山，鹊山第一座就是招摇山，紧邻西海，多产桂树、金属与玉石。</span>有祝余草，状如韭而青华，食之不饥；有迷榖木，状如榖而黑理，其华四照，佩之不迷；有狌狌，状如禺而白耳，伏行人走，食之善走。丽麂之水出焉，西流注于海，其中多育沛，佩之无瘕疾。<span class='tr'>译文：山中还有祝余草，形状像韭菜、开青花，吃了就不饿；迷榖树纹理发黑、花能照亮四方，佩带它就不会迷路；狌狌兽像长尾猿却长着白耳，伏行也能直立走，吃了肉善于奔跑。丽麂水从此山发源，向西流入大海，水中多产育沛，佩带它就不会生腹中结块的病。</span>" },
  { x: 50, y: 78, name: "青丘山", hook: "九尾狐出没，食其肉可不中妖蛊。", img: "qingqiu.jpg", desc: "《南山经》：『青丘之山，其阳多玉，其阴多青雘。有兽焉，其状如狐而九尾，其音如婴儿，能食人；食者不蛊。』<span class='tr'>译文：青丘山南坡多玉、北坡多青色颜料；山中有一种兽，形状像狐狸却长着九条尾巴，叫声像婴儿啼哭，会吃人；人吃了它的肉，便不受妖邪蛊惑。</span>有鸟曰灌灌，状如鸠，佩之不惑；英水南流注于即翼之泽，其中多赤鱬，鱼身人面，食之不疥。<span class='tr'>译文：还有灌灌鸟，形状像斑鸠，佩带它的羽毛就不受蛊惑；英水向南流入即翼泽，泽中多产赤鱬，长着鱼的身子、人的脸，吃了它的肉就不生疥疮。</span>" },
  { x: 22, y: 38, name: "长留山", hook: "白帝少昊所居，鸟兽皆带文采，多文玉石。", img: "changliu.jpg", desc: "《西山经》：『又西二百里，曰长留之山，其神白帝少昊居之。其兽皆文尾，其鸟皆文首，是多文玉石。』<span class='tr'>译文：再往西二百里是长留山，山神白帝少昊就住在这里；山中野兽都长着花纹尾巴，飞鸟都长着花纹脑袋，还多产有纹理的玉石。</span>山为员神磈氏之宫，其神主司反景——日入之时，霞光反照皆归其所司。山中文鸟、文兽、文玉五色相宣，是为西方白帝之庭。<span class='tr'>译文：这座山是员神磈氏的宫馆，这位神专管落日时霞光反照的景象；山中彩鸟、彩兽、彩玉五色相映，正是西方白帝少昊的庭园。</span>" },
  { x: 30, y: 40, name: "不周山", hook: "共工怒触不周，天柱折而地维绝。", img: "buzhou.jpg", desc: "《大荒西经》：『西北海之外，大荒之隅，有山而不合，名曰不周负子，有两黄兽守之。』<span class='tr'>译文：西北海之外、大荒的角落，有一座山体缺了一块合不拢的山，叫不周负子，有两只黄色神兽看守。</span>《淮南子·天文训》：共工与颛顼争为帝，怒触不周之山，天柱折，地维绝。天倾西北，故日月星辰移焉；地不满东南，故水潦尘埃归焉。<span class='tr'>译文：共工与颛顼争夺帝位，一怒撞断不周山，撑天的柱子折了、系地的绳子断了；天向西北倾斜，日月星辰都朝西北移动；地的东南塌陷，流水泥沙都向东南汇集。</span>" },
  { x: 38, y: 22, name: "发鸠山", hook: "精卫衔木石填海，怨鸟自此西飞。", img: "jingwei.jpg", desc: "《北山经》：『发鸠之山，其上多柘木。有鸟焉，其状如乌，文首、白喙、赤足，名曰精卫，其鸣自詨。』<span class='tr'>译文：发鸠山上长着很多柘树；山中有一种鸟，形状像乌鸦，花脑袋、白嘴壳、红脚爪，名叫精卫，叫声就像在呼唤自己的名字。</span>是炎帝之少女，名曰女娃，游于东海溺而不返，故为精卫，常衔西山之木石，以堙于东海。<span class='tr'>译文：它本是炎帝的小女儿，名叫女娃，在东海游泳溺死没有回来，化身为精卫鸟；它常常衔来西山的树枝和石块，用来填塞东海。</span>" },
  { x: 55, y: 18, name: "钟山", hook: "烛龙睁眼为昼、闭眼为夜，呼吸成四季。", img: "zhulong.jpg", desc: "《大荒北经》：『钟山之神，名曰烛阴，视为昼，瞑为夜，吹为冬，呼为夏，不饮，不食，不息，息为风，人面蛇身，赤色，身长千里，居钟山下。』<span class='tr'>译文：钟山山神叫烛阴，睁眼就是白天、闭眼就是黑夜；吹口气成冬天、哈口气成夏天；不喝不吃不呼吸，一呼吸就变作风；他人面蛇身、通体赤红，身长千里，住在钟山脚下。</span>开目为昼、闭目为夜，是为烛龙。其子曰鼓，人面龙身，曾与钦鴀杀葆江于昆仑之阳，帝戮之于钟山东崖。<span class='tr'>译文：它睁眼是昼、闭眼是夜，所以又叫烛龙。它的儿子叫鼓，人面龙身，曾和钦鴀一起在昆仑山之南杀死葆江，天帝便把他们诛戮在钟山东坡。</span>" },
  { x: 25, y: 55, name: "姑射山", hook: "藐姑射神人，肌肤冰雪，不食五谷。", img: "gushe.jpg", desc: "《山海经》列姑射、北姑射、南姑射诸山。《庄子·逍遥游》：『藐姑射之山，有神人居焉，肌肤若冰雪，绰约若处子，不食五谷，吸风饮露，乘云气，御飞龙，而游乎四海之外。』<span class='tr'>译文：在遥远的姑射山上住着一位神人，肌肤像冰雪般洁白，姿态像处女般柔美；不吃五谷，吸清风、饮露水，乘着云气、驾着飞龙，遨游于四海之外。</span>神凝则物不疵疠而年谷熟。<span class='tr'>译文：神人神志凝寂，能让万物不生灾害、五谷丰登。</span>" },
  { x: 35, y: 12, name: "一目国", hook: "脸正中一只眼，威姓传为少昊之后。", img: "yimu.jpg", desc: "《海外北经》：『一目国在其东，一目中其面而居。』<span class='tr'>译文：一目国在它的东边，那里的人只在脸的正中间长着一只眼睛。</span>《大荒北经》：『有人一目，当面中生，一曰是威姓，少昊之子，食黍。』<span class='tr'>译文：那里的人一只眼睛长在脸正中；一说他们姓威，是少昊的后代，以黄米为食。</span>" },
  { x: 22, y: 25, name: "无肠国", hook: "其人长而无肠，食物过腹直通，不见消化。", img: "wuchang.jpg", desc: "《海外北经》：『无肠国在深目东，其为人长而无肠。』<span class='tr'>译文：无肠国在深目国的东边，那里的人身材高大，肚子里却没有肠子。</span>郭璞注：其人长大，腹内无肠，食物过腹直通。《大荒北经》亦有无肠之国。<span class='tr'>译文：郭璞注释说：那里的人身形高大，腹中没有肠子，食物穿腹而过；《大荒北经》也记载有无肠之国。</span>" },
  { x: 12, y: 35, name: "奇肱国", hook: "一臂三目，善机巧，乘文马而行。", img: "jigong.jpg", desc: "《海外西经》：『奇肱之国在其北，其人一臂三目，有阴有阳，乘文马。』<span class='tr'>译文：奇肱国在它的北边，那里的人只有一条胳膊，却长着三只眼睛，眼分阴阳，骑着带花纹的马。</span>郭璞注：其人善为机巧，以杀百禽，能为飞车，从风远行。商汤时西风至，车随风至豫州，汤破其车，十年后东风起，乃复遣归。<span class='tr'>译文：郭璞注释说：那里的人擅长机械技巧，能猎取百禽，还会造飞车乘风远行；商汤时一次西风大作，飞车随风飞到豫州，汤王把车子留下，十年后东风起，才让他们乘飞车返回。</span>" },
  { x: 15, y: 18, name: "羽民国", hook: "长头身生羽，海外南经异人之国。", img: "yumin.jpg", desc: "《海外南经》：『羽民国在其东南，其为人长头，身生羽。』<span class='tr'>译文：羽民国在它的东南方，那里的人脑袋细长，身上长着羽毛。</span>《大荒南经》：『有羽民之国，其民皆生毛羽。』<span class='tr'>译文：有个羽民国，那里的人浑身都长着羽毛。</span>卵生能飞而不能远，其地近鸾鸟自歌、凤鸟自舞之野。<span class='tr'>译文：他们由卵孵化而生，能飞却飞不远；那地方邻近鸾鸟自歌、凤鸟自舞的原野。</span>" },
  { x: 18, y: 50, name: "大人国", hook: "其人高大，坐而削船，有大人之市。", img: "daren.jpg", desc: "《海外东经》：『大人国在其北，为人大，坐而削船。』<span class='tr'>译文：大人国在它的北边，那里的人身材高大，坐下来就伸手削修船只。</span>《大荒东经》：『有波谷山者，有大人之国，有大人之市，名曰大人之堂。』<span class='tr'>译文：有座波谷山，那里有大人国，还有大人做买卖的市集，叫大人之堂。</span>《博物志》载其孕三十六年而生，生儿白头。<span class='tr'>译文：《博物志》记载：那里的人怀孕三十六年才生产，生下来的婴儿就是白头发。</span>" },
  { x: 20, y: 85, name: "贯胸国", hook: "胸有贯通之窍，尊者出行以竹木舁抬。", img: "guanxiong.jpg", desc: "《海外南经》：『贯胸国在其东，其为人胸有窍。』<span class='tr'>译文：贯胸国在它的东边，那里的人胸口都有一个贯通的洞。</span>胸前贯通一孔，尊者出行，以竹木贯胸，使人舁抬而行。<span class='tr'>译文：他们胸前贯通一个孔洞，尊贵的人出行时，让人把竹木穿过胸口，抬着他走。</span>" },
  { x: 35, y: 90, name: "交胫国", hook: "两胫相交而行，郭璞谓其足曲戾。", img: "jiaojing.jpg", desc: "《海外南经》：『交胫国在其东，其为人交胫。』<span class='tr'>译文：交胫国在它的东边，那里的人两条小腿交叉着长。</span>郭璞注：脚胫曲戾相交，故谓之交胫。<span class='tr'>译文：郭璞注释说：他们的小腿弯曲交叉，所以叫交胫国。</span>" },
  { x: 50, y: 92, name: "不死民", hook: "黑肤不死，员丘山有不死树与赤泉。", img: "busi.jpg", desc: "《海外南经》：『不死民在其东，其为人黑色，寿，不死。』<span class='tr'>译文：不死民在它的东边，那里的人皮肤黝黑，长生不死。</span>郭璞注：有员丘山，上有不死树，食之乃寿；有赤泉，饮之不老。其地又有甘木，食之长生。<span class='tr'>译文：郭璞注释说：那里有员丘山，山上长着不死树，吃了就能长寿；还有赤泉，喝了就不会衰老；又有甘木，吃了便能长生。</span>" },
  { x: 65, y: 88, name: "三首国", hook: "一身三首，三面各朝一方，异形之国。", img: "sanshou.jpg", desc: "《海外南经》：『三首国在其东，其为人一身三首。』<span class='tr'>译文：三首国在它的东边，那里的人一个身子上长着三个脑袋。</span>一身而三首，三首各戴一面。<span class='tr'>译文：一个身子上长着三个头，三个脑袋各朝一个方向。</span>" },
  { x: 80, y: 85, name: "长臂国", hook: "臂长三丈，水中捕鱼两手各操一鱼。", img: "changbi.jpg", desc: "《海外南经》：『长臂国在其东，捕鱼水中，两手各操一鱼。』<span class='tr'>译文：长臂国在它的东边，那里的人在水中捕鱼，两只手各抓着一条鱼。</span>郭璞注：其人手下垂至地，长臂三丈，便于捕鱼海中，如常人之取物。<span class='tr'>译文：郭璞注释说：那里的人手臂下垂能到地面，臂长三丈，在海里捕鱼就像平常人取东西一样方便。</span>" },
  { x: 88, y: 30, name: "黑齿国", hook: "齿黑食稻啖蛇，身旁一赤一青二蛇。", img: "heichi.jpg", desc: "《海外东经》：『黑齿国在其北，为人黑齿，食稻啖蛇，一赤一青，在其旁。』<span class='tr'>译文：黑齿国在它的北边，那里的人牙齿乌黑，吃米饭也吃蛇，身旁常有一红一青两条蛇。</span>《大荒东经》：『有黑齿之国，姜姓，黍食，使四鸟。』<span class='tr'>译文：有个黑齿国，姓姜，以黄米为食，能役使四种鸟兽。</span>其人以漆染齿，啖稻饭而食蛇。<span class='tr'>译文：那里的人用漆把牙齿染黑，吃米饭，也吃蛇。</span>" },
  { x: 82, y: 65, name: "君子国", hook: "衣冠带剑而好让不争，虎在其旁。", img: "junzi.jpg", desc: "《海外东经》：『君子国在其北，衣冠带剑，食兽，使二大虎在旁，其人好让不争。有薰华草，朝生夕死。』<span class='tr'>译文：君子国在它的北边，那里的人衣冠整齐、腰佩宝剑，吃兽肉，身边跟着两只大老虎；国人谦让有礼，不争不斗；还有一种薰华草，早晨发芽、晚上就枯死。</span>国人谦谦有礼，市易相让，耕者让畔。<span class='tr'>译文：那里的人谦让有礼，集市买卖互相推让，种田的人互相让田埂。</span>" },
  { x: 92, y: 45, name: "蓬莱仙岛", hook: "渤海之东五山之一，与瀛洲、方壶并列。", img: "penglai.jpg", desc: "《海内北经》：『蓬莱山在海中。』<span class='tr'>译文：蓬莱山坐落在大海之中。</span>《列子·汤问》：『渤海之东不知几亿万里，有大壑焉……其中有五山焉：一曰岱舆，二曰员峤，三曰方壶，四曰瀛洲，五曰蓬莱。』<span class='tr'>译文：在渤海以东不知几亿万里处有一个巨大的沟壑，沟里有五座仙山：岱舆、员峤、方壶、瀛洲、蓬莱。</span>所居皆仙圣之种，金银为宫阙，鸟兽尽白，五山之根无所连著，常随潮上下，帝命巨鳌十五举首而戴之。<span class='tr'>译文：山上住的都是仙圣一类，宫阙用金银建造，鸟兽全是白色；五座山的根不连着大地，常随潮水上下漂动，天帝便命十五只巨鳌交替抬头把山驮住。</span>" },
  { x: 70, y: 78, name: "女儿国", hook: "女子国环水而居，一说两女同住一门。", img: "nverguo.jpg", desc: "《海外西经》：『女子国在巫咸北，两女子居，水周之。一曰居一门中。』<span class='tr'>译文：女子国在巫咸国的北边，两个女子住在那里，国土四周被水环绕；一说她们同住一门之中。</span>《大荒西经》：『有女子之国。』<span class='tr'>译文：有一个女子之国。</span>其国无男，四周环水，女子浴于黄池而孕。<span class='tr'>译文：这个国家没有男子，四周被水环绕，女子在黄池沐浴就会怀孕。</span>" },
];

// 每条路线的示意图配置：背景图 + 热点坐标
const ROUTE_SCHEMATIC = [
  {
    bg: "world-map.jpg",
    hots: SCHEMATIC_HOTS,
  },
  {
    bg: "xiyou-map.jpg",
    hots: [
      { x: 92.5, y: 46, name: "长安", hook: "玄奘受命西行，太宗亲送关外，赐紫金钵盂。", img: "xy-changan.jpg", desc: "贞观十三年，玄奘于长安化生寺讲经，观音菩萨显化，指点西天有大乘佛法。太宗赐号“三藏”，于长安关外率百官亲送，赐紫金钵盂、通关文牒；三藏执九环锡杖、披锦襕袈裟，跨白马西行。（《西游记》第十二回）<span class='tr'>译文：贞观十三年，玄奘在长安化生寺讲经，观音菩萨化身指点他西天有大乘佛法；唐太宗赐号三藏，亲自送到关外，赐紫金钵盂和通关文牒；玄奘持九环锡杖、披锦襕袈裟，骑白马一路向西。</span>" },
      { x: 85.5, y: 15, name: "两界山", hook: "五行山崩，悟空破石而出，金箍加额。", img: "xy-liangjie.jpg", desc: "《西游记》第十四回：王莽篡汉时天降五行山，下压神猴。三藏至两界山，揭下山顶“唵嘛呢叭咪吽”六字真言金帖，五行山崩裂，孙悟空破石而出，拜唐僧为师，戴上金箍，法号行者。<span class='tr'>译文：王莽篡汉时天上落下五行山压住神猴孙悟空；唐僧到两界山，揭下山顶六字真言金帖，五行山崩裂，孙悟空破石而出，拜唐僧为师，戴上金箍，取法号行者。</span>" },
      { x: 71.5, y: 39, name: "鹰愁涧", hook: "玉龙吞了白马，观音化龙为马驮经。", img: "xy-yingchou.jpg", desc: "《西游记》第十五回：蛇盘山鹰愁涧，西海龙王三太子玉龙吞了唐僧白马。观音菩萨以玉净瓶水化龙为马，白龙马从此驮负三藏西行，唐僧再得脚力。<span class='tr'>译文：蛇盘山鹰愁涧，西海龙王三太子玉龙一口吞了唐僧的白马；观音菩萨用玉净瓶的水把龙化成白马，从此白龙马驮着唐僧西行。</span>" },
      { x: 67, y: 25, name: "观音禅院", hook: "金池为袈裟放火，黑熊精趁乱盗宝。", img: "xy-chanyuan.jpg", desc: "《西游记》第十六回：黑风山观音禅院，金池长老贪图锦襕袈裟，欲放火烧死唐僧。悟空借辟火罩护住师父，黑风洞黑熊精趁乱盗走袈裟；后观音收黑熊精为落伽山守山大神。<span class='tr'>译文：黑风山观音禅院的金池长老贪图锦襕袈裟，想放火烧死唐僧；悟空借来辟火罩护住师父，黑熊精趁乱偷走袈裟；后来观音把黑熊精收为落伽山守山大神。</span>" },
      { x: 61, y: 62, name: "高老庄", hook: "天蓬错投猪胎，入赘高家，被悟空收伏。", img: "xy-gaolao.jpg", desc: "《西游记》第十八回：高老庄高太公之女被妖怪强占。悟空变作高小姐模样于房中戏耍，得知妖怪本是天蓬元帅，错投猪胎。观音点化等候取经人；次回悟空于云栈洞收伏，唐僧收之为二徒，摩顶受戒，赐号八戒。<span class='tr'>译文：高太公的女儿被妖怪强占；悟空变成高小姐的模样在房中戏耍，得知这妖怪本是天蓬元帅错投猪胎。观音点化他等候取经人；悟空在云栈洞收伏他，唐僧收为二徒，摩顶受戒，赐号八戒。</span>" },
      { x: 71, y: 65, name: "流沙河", hook: "弱水鹅毛不浮，卷帘大将颈挂九骷髅。", img: "xy-liusha.jpg", desc: "《西游记》第二十二回：八百里流沙河，弱水三千，鹅毛不浮。卷帘大将被贬于此，红发蓝脸，颈挂九颗取经人骷髅。惠岸奉法旨以葫芦与骷髅结成法船，渡唐僧过河，收为三徒沙悟净。<span class='tr'>译文：八百里流沙河，弱水三千，鹅毛都浮不起来；卷帘大将被贬到此，红发蓝脸，颈挂九颗取经人的骷髅。惠岸奉法旨用葫芦和骷髅结成法船，渡唐僧过河，收为三徒沙悟净。</span>" },
      { x: 61.5, y: 32, name: "白虎岭", hook: "白骨三变，悟空三打，师徒自此生隙。", img: "xy-baihu.jpg", desc: "《西游记》第二十七回：白虎岭白骨夫人三变村姑、老妇、老翁戏唐僧，悟空三打白骨精。唐僧不识妖魔，怒逐悟空回花果山，师徒因此离散，后宝象国遇难方和好。<span class='tr'>译文：白虎岭白骨精三次变成村姑、老妇、老翁来戏耍唐僧，悟空三次打死白骨精；唐僧不识妖怪，怒把悟空逐回花果山，师徒离散，后来在宝象国遇难才和好。</span>" },
      { x: 45, y: 27, name: "乌鸡国", hook: "青狮推王入井，全真道人占位三年。", img: "xy-wuji.jpg", desc: "《西游记》第三十九回：青毛狮子精化作全真道人，将乌鸡国王推入御花园琉璃井，霸占王位三年。井底龙王以定颜珠护尸。悟空向太上老君求来还魂丹救活国王，文殊菩萨收伏狮猁怪。<span class='tr'>译文：青毛狮子精变成全真道人，把乌鸡国国王推入御花园琉璃井，霸占王位三年；井底龙王用定颜珠保住尸体。悟空向太上老君求来还魂丹救活国王，文殊菩萨收伏狮猁怪。</span>" },
      { x: 41, y: 38, name: "火云洞", hook: "红孩儿三昧真火，观音以莲台收善财。", img: "xy-huoyun.jpg", desc: "《西游记》第四十回：号山枯松涧火云洞，红孩儿会三昧真火，假扮孩童掳走唐僧。悟空请四海龙王降雨反被烟熏，观音以净瓶海水、天罡刀化作莲花台，收红孩儿为善财童子。<span class='tr'>译文：号山枯松涧火云洞的红孩儿会三昧真火，假扮小孩掳走唐僧；悟空请四海龙王降雨反被烟熏，观音用净瓶海水和天罡刀化成莲花台，收红孩儿做善财童子。</span>" },
      { x: 37, y: 26, name: "车迟国", hook: "虎鹿羊三仙斗法，砍头剖腹下油锅皆现形。", img: "xy-chechi.jpg", desc: "《西游记》第四十四回：车迟国虎力、鹿力、羊力三大仙尊道灭僧，与悟空赌求雨、坐禅、隔板猜物，又赌砍头、剖腹、下油锅，三妖皆现原形而亡，国中五百众僧获救。<span class='tr'>译文：车迟国虎力、鹿力、羊力三大仙尊道灭僧，和悟空赌求雨、坐禅、隔板猜物，又赌砍头、剖腹、下油锅，三妖都现原形而死，国中五百个和尚得救。</span>" },
      { x: 33.5, y: 38, name: "通天河", hook: "灵感大王索童男女，老鼋驮渡，冰河陷落。", img: "xy-tongtian.jpg", desc: "《西游记》第四十七回：八百里通天河，灵感大王（观音莲池金鱼）要陈家庄年年献童男童女。悟空、八戒变作童男陈关保、童女一秤金降妖；唐僧夜阻通天，老鼋驮渡，又因冰河陷落。<span class='tr'>译文：八百里通天河，灵感大王本是观音莲池里的金鱼，要陈家庄年年进献童男童女；悟空、八戒变成童男陈关保、童女一秤金降妖；唐僧夜阻通天河，老鼋驮他渡河，又曾因冰河陷落。</span>" },
      { x: 26, y: 60, name: "女儿国", hook: "误饮子母河水，女王招赘，蝎子精摄人。", img: "xy-nverguo.jpg", desc: "《西游记》第五十三回：三藏误饮子母河水怀胎，解阳山取落胎泉；第五十四回入西梁女国，女王欲以王位招赘，三藏坚辞；后毒敌山琵琶洞蝎子精摄走唐僧，昴日星官降伏。<span class='tr'>译文：唐僧误饮子母河水怀了孕，去解阳山取落胎泉水；进入西梁女国，女王想用王位招赘唐僧，唐僧坚决推辞；后来毒敌山琵琶洞蝎子精摄走唐僧，昴日星官降伏了它。</span>" },
      { x: 47, y: 38, name: "火焰山", hook: "三借芭蕉扇，大战牛魔王方熄火。", img: "xy-huoyan.jpg", desc: "《西游记》第五十九回：八百里火焰山，唯铁扇公主芭蕉扇能灭。悟空一借被扇至小须弥山，二借变虫入腹、三借大战牛魔王，得灵吉定风丹与八戒相助，终于扇灭大火，师徒过山。<span class='tr'>译文：八百里火焰山，只有铁扇公主的芭蕉扇能灭；悟空第一次借扇被扇到小须弥山，第二次变虫子钻进她肚子，第三次大战牛魔王；靠灵吉菩萨的定风丹和八戒相助，终于扇灭大火，师徒过山。</span>" },
      { x: 25, y: 23, name: "小雷音", hook: "黄眉假雷音，金铙合悟空，人种袋擒神将。", img: "xy-leiyin.jpg", desc: "《西游记》第六十五回：黄眉老佛假设小雷音寺，以金铙合住悟空，又以人种袋（后天袋）擒尽诸天神将。弥勒佛东来，以西瓜为计，令黄眉现形为黄眉童儿，师徒脱困。<span class='tr'>译文：黄眉老佛假搭小雷音寺，用金铙把悟空合住，又用人种袋把诸天神将全部擒住；弥勒佛东来，用西瓜设计，让黄眉现回黄眉童儿原形，师徒才脱难。</span>" },
      { x: 18, y: 36, name: "狮驼岭", hook: "三魔据岭，骷髅如林，大鹏为如来娘舅。", img: "xy-shituo.jpg", desc: "《西游记》第七十四回：八百里狮驼岭，青毛狮子、白象、大鹏金翅雕三魔王，骷髅若岭、骸骨如林。大鹏乃如来娘舅，掳唐僧入狮驼城。悟空求如来、文殊、普贤同至，三魔皆被收伏。<span class='tr'>译文：八百里狮驼岭有青毛狮子、白象、大鹏金翅雕三个魔王，骷髅堆成岭、白骨多如林；大鹏是如来的娘舅，把唐僧掳进狮驼城。悟空请来如来、文殊、普贤，三魔都被收伏。</span>" },
      { x: 22, y: 26, name: "比丘国", hook: "白鹿精欲取千余小儿心肝作药引。", img: "xy-biqiu.jpg", desc: "《西游记》第七十八回：比丘国（小子城）国丈白鹿精（南极仙翁坐骑）欲以一千一百一十一个小儿心肝做药引，美后白面狐狸精惑主。悟空救出群婴，南极仙翁收回白鹿。<span class='tr'>译文：比丘国（小子城）国丈白鹿精本是南极仙翁的坐骑，要用一千一百一十一个小孩的心肝做药引，美后白面狐狸精蛊惑国王；悟空救出小孩，南极仙翁收回白鹿。</span>" },
      { x: 12.5, y: 23, name: "灵山", hook: "阿傩索人事，无字经换有字，八十一难圆满。", img: "xy-lingshan.jpg", desc: "《西游记》第九十八回：师徒至灵鹫峰灵山雷音寺，阿傩、伽叶索人事，初传无字经，后以紫金钵盂换得真经。归途老鼋因唐僧忘问年寿，将师徒淬入水中，经书残缺，终完八十一难。<span class='tr'>译文：师徒到灵鹫峰灵山雷音寺，阿傩、伽叶索取人事，第一次给的是无字经，后来用紫金钵盂才换得真经；回去路上老鼋因为唐僧忘了问它的寿命，把师徒淬进水里，经书残缺，至此凑满八十一难。</span>" },
    ],
  },
  {
    bg: "fengshen-map.jpg",
    hots: [
      { x: 13, y: 13, name: "昆仑山", hook: "元始授封神榜与打神鞭，子牙下山。", img: "fs-kunlun.jpg", desc: "《封神演义》第十五回：姜子牙登昆仑，元始天尊命其下山封神，赐封神榜、打神鞭、杏黄旗，并嘱“旁人叫你，切不可应”。玉虚宫为阐教祖庭，十二金仙皆出于此，子牙由此辅佐周室。<span class='tr'>译文：姜子牙登上昆仑山，元始天尊命他下山封神，赐给他封神榜、打神鞭、杏黄旗，并叮嘱旁人叫他千万不可答应；玉虚宫是阐教祖庭，十二金仙都出自这里，姜子牙由此下山辅佐周室。</span>" },
      { x: 9, y: 38, name: "西岐", hook: "凤鸣岐山，文王拜相，武王伐纣之基。", img: "fs-xiqi.jpg", desc: "《封神演义》：西伯侯姬昌于岐山得姜尚，拜为丞相；武王姬发继位，以姜子牙为帅，凤鸣于岐山，三分天下有其二。西岐为周室龙兴之地，会诸侯、东进五关，兴兵伐商。<span class='tr'>译文：西伯侯姬昌在岐山得到姜尚，拜为丞相；武王姬发继位后以姜子牙为帅，凤鸣岐山，那时天下三分之二已归周。西岐是周室龙兴之地，从此会盟诸侯、东进五关，兴兵伐商。</span>" },
      { x: 7, y: 62, name: "渭水", hook: "直钩离水三尺，文王拉车八百零八步。", img: "fs-weishui.jpg", desc: "《封神演义》第二十四回：姜尚隐居渭水磻溪，以直钩垂钓，离水三尺，愿者上钩。周文王出猎遇之，同载而归，亲自拉车八百零八步，子牙遂保周朝八百零八年。<span class='tr'>译文：姜尚隐居在渭水磻溪，用直钩离水三尺垂钓，愿者上钩；周文王出猎遇到他，和他同车回来，亲自拉车八百零八步，姜子牙便保周朝八百零八年。</span>" },
      { x: 28, y: 44, name: "金鸡岭", hook: "孔宣五色神光刷将，准提收为孔雀。", img: "fs-jinjiling.jpg", desc: "《封神演义》第六十九回：孔宣兵阻金鸡岭，背后青、黄、赤、白、黑五色神光，刷物擒将，燃灯、陆压皆不能敌。准提道人至，以七宝妙树破神光，收孔宣现孔雀原形，引归西方。<span class='tr'>译文：孔宣在金鸡岭挡住周兵，背后有青黄赤白黑五色神光，刷一下就能把人收走，燃灯、陆压都打不过他；准提道人赶来，用七宝妙树破了神光，收孔宣现出孔雀原形，引归西方。</span>" },
      { x: 39, y: 46, name: "汜水关", hook: "余化化血神刀连伤周将，杨戬求解药。", img: "fs-sishui.jpg", desc: "《封神演义》：汜水关为朝歌西部门户，守将韩荣父子把关，余化（七首将军）骑火眼金睛兽，以化血神刀连败周将，连伤哪吒、雷震子。后杨戬求得解药，余化授首，汜水关破。<span class='tr'>译文：汜水关是朝歌西部门户，守将韩荣父子把关，余化骑火眼金睛兽，用化血神刀连败周将，伤了哪吒、雷震子；后来杨戬求来解药，余化授首，汜水关被攻破。</span>" },
      { x: 46, y: 42, name: "界牌关", hook: "通天布诛仙阵，四圣会破，四剑归阐教。", img: "fs-jiepai.jpg", desc: "《封神演义》第七十七回：通天教主于界牌关下布设诛仙阵，诛、戮、陷、绝四口仙剑分镇四方阵门，杀气冲天。老子、元始、接引、准提四圣会齐，共破诛仙阵，四剑尽归阐教。<span class='tr'>译文：通天教主在界牌关下设诛仙阵，诛、戮、陷、绝四口仙剑分镇四方阵门，杀气冲天；老子、元始、接引、准提四圣会齐，共同破了诛仙阵，四口仙剑都归阐教。</span>" },
      { x: 54, y: 41, name: "穿云关", hook: "吕岳瘟癀阵困周营，杨任五火扇破阵。", img: "fs-chuanyun.jpg", desc: "《封神演义》第八十回：瘟神吕岳于穿云关摆瘟癀阵，二十一把瘟癀伞、阵台高筑，令周营六师染疫。清虚道德真君门人杨任以五火神焰扇，会同哪吒、杨戬破阵，吕岳受戮，封瘟癀昊天大帝。<span class='tr'>译文：瘟神吕岳在穿云关摆瘟癀阵，二十一把瘟癀伞高筑阵台，让周营三军染上瘟疫；清虚道德真君的门人杨任用五火神焰扇，会同哪吒、杨戬破阵，吕岳被杀，封为瘟癀昊天大帝。</span>" },
      { x: 62, y: 33, name: "潼关", hook: "余德布痘疹毒，神农升麻丹救全军。", img: "fs-tongguan.jpg", desc: "《封神演义》第八十一回：潼关守将余化龙有五子，幼子余德施法，以五方斗布下痘疹毒，周营六师皆染天花。杨戬往火云洞求神农赐升麻丹药，全军痊愈。潼关破后余氏父子封五方痘神。<span class='tr'>译文：潼关守将余化龙有五个儿子，小儿子余德施法，用五方斗布下痘疹毒，周营三军都染上天花；杨戬往火云洞求神农赐下升麻丹药，全军痊愈。潼关攻破后，余氏父子被封为五方痘神。</span>" },
      { x: 71, y: 33, name: "临潼关", hook: "邓昆芮吉献关，五关之路由此打通。", img: "fs-lintong.jpg", desc: "《封神演义》第八十五回：临潼关守将邓昆、芮吉本为商臣，见纣王无道、周室当兴，遂献关归周，周军兵不血刃过临潼关，五关之路遂通，兵锋直抵渑池。<span class='tr'>译文：临潼关守将邓昆、芮吉本是商臣，见纣王无道、周室当兴，便献关归周；周军兵不血刃过了临潼关，五关之路打通，兵锋直抵渑池。</span>" },
      { x: 43, y: 70, name: "渑池县", hook: "张奎地行日千五百里，连斩五岳。", img: "fs-mianchi.jpg", desc: "《封神演义》第八十六回：渑池县张奎精地行术，日行一千五百里，骑独角乌烟兽，连斩五岳（黄飞虎等）；夫人高兰英施日月神针、太阳神针，致周将目眩。后杨戬以指地成钢术、韦护降魔杵擒杀张奎。<span class='tr'>译文：渑池县张奎精于地行术，日行一千五百里，骑独角乌烟兽，连斩五岳黄飞虎等；夫人高兰英施日月神针、太阳神针，让周将目眩。后来杨戬用指地成钢术、韦护用降魔杵擒杀张奎。</span>" },
      { x: 76, y: 71, name: "孟津", hook: "八百诸侯不期而会，歃血推姬发为盟主。", img: "fs-mengjin.jpg", desc: "《封神演义》第八十八回：武王兵至孟津，天下八百诸侯不期而会，歃血为盟，共推姬发为盟主，陈兵黄河北岸，旌旗蔽日。诸侯之师于此誓师，牧野之战一触即发。<span class='tr'>译文：武王兵到孟津，天下八百诸侯不约而会，歃血为盟，共推姬发做盟主，陈兵黄河北岸，旌旗遮天；诸侯之师在这里誓师，牧野之战一触即发。</span>" },
      { x: 86, y: 54, name: "牧野", hook: "甲子昧爽，商军倒戈，血流漂杵。", img: "fs-muye.jpg", desc: "《封神演义》：甲子昧爽，武王以革车三百乘、虎贲三千，与商军七十万战于牧野。姜尚以白旄黄钺麾师冲锋，商军前徒倒戈，血流漂杵，商师大溃，纣王败走朝歌。<span class='tr'>译文：甲子日黎明，武王用革车三百辆、虎贲三千，和商军七十万在牧野决战；姜尚举白旄黄钺麾军冲锋，商军前线倒戈，血流得能漂起杵来，商军大溃，纣王败逃回朝歌。</span>" },
      { x: 90, y: 22, name: "朝歌", hook: "纣王登摘星楼举火，六百年殷商告终。", img: "fs-zhaoge.jpg", desc: "《封神演义》第九十七回：牧野兵败，纣王见大势已去，登摘星楼，于鹿台举火，殷商六百年社稷亡。妲己等轩辕坟三妖被女娲缚交杨戬，武王入殷，散鹿台之财、发巨桥之粟，商民大悦。<span class='tr'>译文：牧野兵败，纣王见大势已去，登上摘星楼，在鹿台举火自焚，殷商六百年社稷灭亡；妲己等轩辕坟三妖被女娲捆了交给杨戬，武王入殷，散发鹿台财货、巨桥粮食，商民大喜。</span>" },
      { x: 12, y: 82, name: "封神台", hook: "子牙读榜，三百六十五位正神归位。", img: "fs-fengshen.jpg", desc: "《封神演义》第九十九回：姜子牙于岐山封神台开读封神榜，敕封三百六十五位正神：黄飞虎封东岳泰山天齐仁圣大帝、闻仲封九天应元雷声普化天尊、黄天化封管领三山正神炳灵公；杨戬、哪吒、李靖等七人肉身成圣，不在榜中，余者各有职司。<span class='tr'>译文：姜子牙在岐山封神台开读封神榜，敕封三百六十五位正神：黄飞虎封东岳泰山天齐仁圣大帝、闻仲封九天应元雷声普化天尊、黄天化封管领三山正神炳灵公；杨戬、哪吒、李靖等七人肉身成圣不在榜中，其余各有职司。</span>" },
    ],
  },
  {
    // 聊斋志异·夜世界：场景分布图（非路线），热点按典型故事场景落位，不连线
    bg: "liaozhai-map.jpg",
    hots: [
      { x: 17, y: 28, name: "兰若寺", hook: "聂小倩葬寺侧，夜诱宁生，反被正气所感。", img: "lanruosi.jpg", desc: "聂小倩葬于此。宁采臣借宿，小倩夜来诱之，宁正色拒绝。小倩感其正直，求他迁骨，后得复生，结为夫妻。《聂小倩》：『小倩，姓聂氏，十八夭殂，葬寺侧。』<span class='tr'>译文：聂小倩姓聂，十八岁早逝，葬在寺院旁边。宁采臣借宿时小倩夜里来诱他，宁采臣正色拒绝；小倩被他的正直感动，请他迁葬遗骨，后来还魂复生，两人结为夫妻。</span>" },
      { x: 10, y: 60, name: "闽江水滨", hook: "连城以绣帕许乔生，殉情后魂返人间。", img: "liancheng.jpg", desc: "史连城，史孝廉之女，爱乔大年诗，以绣帕相赠。连城病逝，乔生往吊，一痛而绝。二人魂归地府，终得同返。《连城》：『连城，史孝廉女，知乔大年之才，终身相许。』<span class='tr'>译文：连城是史孝廉的女儿，深知乔大年的才华，愿终身相许。她病逝后乔生往吊，一痛而绝，二人魂归地府，终得同返人间。</span>" },
      { x: 22, y: 78, name: "枉死城", hook: "席方平魂入地府告状，火床焦烂仍不屈。", img: "xifangping.jpg", desc: "席方平为父伸冤，魂入地府，历经城隍、冥王皆贪赃枉法，被火床拷打，皮肉糜烂，仍不屈。后二郎神昭雪，父子复生。《席方平》：『冥王命以火床，肉焦黑，问曰：「敢再讼乎？」席曰：「大冤未伸，寸心不死。」』<span class='tr'>译文：冥王下令把他按上火床，皮肉烤得焦黑，问：还敢再告状吗？席方平说：大冤没伸，我这颗心不死。后来二郎神为他昭雪，父子复生。</span>" },
      { x: 48, y: 40, name: "莒州山岗", hook: "婴宁捻梅一笑，狐女所生，笑不可止。", img: "yingshan.jpg", desc: "王子服上山采药，遇一姑娘捻梅花一枝，容华绝代，笑容可掬。原来乃是姨表妹婴宁，狐女所生。婴宁爱笑，笑声不可抑制。《婴宁》：『捻梅花一枝，容华绝代，笑容可掬。』<span class='tr'>译文：手里捻着一枝梅花，容貌绝代，笑容满面。原来她就是姨表妹婴宁，狐女所生；婴宁爱笑，笑声不可抑制。</span>" },
      { x: 50, y: 72, name: "陵阳地府", hook: "陆判为朱尔旦换慧心，又换美人头。", img: "lupan.jpg", desc: "朱尔旦与陆判官交好，求其为自己换慧心。陆判夜入，自腹中取一窍塞之，朱遂文思大进。后又为其妻换美人头。《陆判》：『陆曰：「君欲贵，须先换慧心。」乃解衣出刀，剖腹出肠胃，一一整理，复纳之。』<span class='tr'>译文：陆判说：你要显贵，得先换一颗慧心。于是解衣动刀，剖开肚子拿出肠胃，一一整理好，再放回去；朱尔旦从此文思大进，后来又求陆判为其妻换了美人头。</span>" },
      { x: 74, y: 38, name: "太原王宅", hook: "恶鬼绘人皮为女，王生贪色几丧命。", img: "huapi.jpg", desc: "太原王生早行，遇一女郎，携归书斋。后遇道士曰『君身妖气』。王生潜窥，见一恶鬼，翠面锯齿，铺人皮于榻，执彩笔绘之，披身化为女子。《画皮》：『铺人皮于榻上，执彩笔而绘之；已而，举皮如振衣状，披于身，遂化为女子。』<span class='tr'>译文：恶鬼把人皮铺在床上，拿彩笔往上画；画好后像抖衣服一样举起人皮披在身上，就变成了女子。王生潜窥之下才知早晚相伴的女郎原是恶鬼披皮所化。</span>" },
      { x: 82, y: 70, name: "华阴小院", hook: "成名倾家觅促织，其子魂化小虫入宫。", img: "cuzhi.jpg", desc: "宣德间宫中尚促织之戏，华阴成名被差役逼迫，倾尽家产寻蟋蟀。其子魂化一只小虫，轻捷善斗，献入宫中，竟得富贵。《促织》：『宣德间，宫中尚促织之戏，岁征民间。此物故非西产；有华阴令欲媚上官，以一头进。』<span class='tr'>译文：宣德年间宫里盛行斗蟋蟀，每年向民间征取；这东西本不是陕西出产，有个华阴县令想讨好上官，就进献了一只。成名被差役逼迫倾尽家产寻蟋蟀，其子魂化小虫轻捷善斗，献入宫中竟得富贵。</span>" },
      { x: 87, y: 20, name: "崂山", hook: "王生学穿墙术，归家炫技撞出大包。", img: "laoshan.jpg", desc: "王生入崂山求道，不堪砍柴之苦。师父授以穿墙之咒，嘱其归后勿炫耀。王生回家向妻演示，头撞硬墙，额上起大包。《崂山道士》：『俯首骤入，勿逡巡。王果去墙数步，奔而入，及墙，虚若无物，回视，果在墙外矣。』<span class='tr'>译文：低头快进去，别犹豫。王生果然退到几步外冲进去，到墙边像没东西一样穿过去，回头一看，果然已在墙外；他回家向妻演示时却头撞硬墙，额上起了大包。</span>" },
    ],
  },
  {
    // 太平广记·唐前奇闻时空图：跨汉魏至唐600年的故事叠加，不连线；热点带朝代小签（汉/唐）与卷次出处
    bg: "taiping-map.jpg",
    hots: [
      { x: 90, y: 78, tag: "汉", name: "天台山", hook: "刘阮入山采药，遇二仙女，归乡已七世。", img: "tiantai.jpg", src: "《太平广记·卷六十一·女仙六·天台二女》（出《幽明录》）", desc: "东汉永平五年，刘晨、阮肇入天台山采药，迷不得返。经十三日饥，遥望山上桃树熟，跻险援葛，啖数枚，饥止体充。下山取水，见芜菁叶与胡麻饭随杯流出，遂遇二仙女，邀归留居半年。还乡时乡邑零落，已历七世。<span class='tr'>译文：东汉永平五年，刘晨、阮肇进天台山采药迷路走不出来；饿了十三天，望见山上桃树熟了，攀藤摘了几个桃子，吃了就不饿了。下山取水，看见芜菁叶和胡麻饭随杯子漂出来，于是遇到两位仙女，邀他们回去住了半年；回乡时乡邑零落，人间已经过了七世。</span>" },
      { x: 6, y: 52, tag: "唐", name: "马嵬驿", hook: "六军不发，贵妃缢于梨树，长恨自此始。", img: "changhen.jpg", src: "《太平广记·卷四百八十六·杂传记三·长恨传》（陈鸿撰）", desc: "天宝十五载安史之乱，玄宗幸蜀，次马嵬驿。六军不发，诛杨国忠，赐杨贵妃缢于佛堂梨树下。陈鸿《长恨传》：『及玄宗幸蜀，次马嵬，六军徘徊，持戟不进。』<span class='tr'>译文：等玄宗逃往蜀地，走到马嵬，六军徘徊不前，持着兵器不肯再走。六军遂诛杨国忠，赐杨贵妃缢于佛堂梨树下。</span>" },
      { x: 27, y: 42, tag: "唐", name: "长安平康坊", hook: "郑生遇李娃，金尽落魄，终成眷属。", img: "liwa.jpg", src: "《太平广记·卷四百八十四·杂传记一·李娃传》（白行简撰）", desc: "天宝中，荥阳公子郑生赴长安应试，游平康坊，遇名妓李娃，两情相悦，资财荡尽。后郑生落魄为挽歌郎，几冻馁而死。李娃赎身相救，励其苦读，终登甲第，夫妇偕老，李娃封汧国夫人。<span class='tr'>译文：天宝年间，荥阳公子郑生到长安应试，游平康坊遇到名妓李娃，两情相悦，资财花光；后来郑生落魄做了挽歌郎，几乎冻饿而死。李娃赎身救他，勉励他苦读，终于中了甲第，夫妻白头偕老，李娃封汧国夫人。</span>" },
      { x: 48, y: 13, tag: "唐", name: "邯郸客店", hook: "黄粱未熟，卢生已历一世荣枯，顿悟皆幻。", img: "zhenzhong.jpg", src: "《太平广记·卷八十二·异人·吕翁》（沈既济《枕中记》）", desc: "开元中，少年卢生途经邯郸客店，遇道士吕翁，自叹困顿。翁授青瓷枕，生枕之入梦：娶清河崔氏女、登进士第、出将入相，两度遭贬，寿逾八十。梦醒，店主人所炊黄粱饭尚未熟，顿悟荣枯皆幻。<span class='tr'>译文：开元年间，少年卢生路过邯郸客店，遇到道士吕翁，自叹困顿；吕翁给他一个青瓷枕，他枕着入梦：娶清河崔氏女、中进士、出将入相，两度遭贬，活到八十多岁。梦醒时店主煮的黄粱饭还没熟，他顿悟荣辱富贵都是一场梦。</span>" },
      { x: 38, y: 23, tag: "唐", name: "蒲州普救寺", hook: "张生护崔氏，红娘递简，终始乱弃之。", img: "yingying.jpg", src: "《太平广记·卷四百八十八·杂传记五·莺莺传》（元稹撰）", desc: "贞元中，张生游蒲州，寓普救寺。值军人乘乱扰掠，张生护崔氏母女得全。崔女莺莺才色冠世，侍女红娘传书递简，西厢密会。后张生赴京另娶，始乱终弃，自辩为「善补过」，遂成千古恨事。<span class='tr'>译文：贞元年间，张生游蒲州住在普救寺，赶上军人乘乱抢掠，张生保护崔氏母女平安；崔女莺莺才貌冠世，侍女红娘传书递简，两人在西厢密会。后来张生赴京另娶，始乱终弃，反自辩善于补过，成了千古恨事。</span>" },
      { x: 15, y: 46, tag: "唐", name: "长安西市", hook: "狐女任氏忠贞，助郑子成家，死于猎犬。", img: "renshi.jpg", src: "《太平广记·卷四百五十二·狐六·任氏》（沈既济撰）", desc: "天宝九年，郑子于长安西市遇狐女任氏，容色绝代，市人皆惊，遂倾心相许。任氏虽为狐精，却忠贞聪慧、不畏强暴，助郑子成家立业。后随郑子赴金城，途中为猎犬所害，哀恸而亡。<span class='tr'>译文：天宝九年，郑子在长安西市遇到狐女任氏，容色绝代，满城人都惊叹，于是倾心相许；任氏虽是狐精，却忠贞聪慧、不畏强暴，帮郑子成家立业。后来随郑子赴金城，途中被猎犬咬死，郑子哀痛不已。</span>" },
      { x: 85, y: 42, tag: "唐", name: "广陵东槐里", hook: "醉卧古槐，梦入蚁国守南柯二十年。", img: "nanke.jpg", src: "《太平广记·卷四百七十五·昆虫三·淳于棼》（李公佐《南柯太守传》）", desc: "淳于棼家住广陵郡东十里，宅南有大古槐一株，清阴数亩。醉卧东庑，梦入槐安国，招为驸马，出守南柯郡二十年，贵极一时。后兵败妻丧，被遣归。醒后掘槐下蚁穴，宛然城郭，方知一梦。<span class='tr'>译文：淳于棼家住在广陵郡城东十里，宅子南边有一棵大古槐，清荫几亩；他醉卧东厢房，梦入槐安国，被招为驸马，出守南柯郡二十年，贵极一时。后来兵败妻丧，被遣送回乡；醒来掘开槐树下的蚁穴，里面宛然是座城郭，才知是一场梦。</span>" },
      { x: 61, y: 80, tag: "唐", name: "洞庭湖君山", hook: "柳毅为龙女传书，钱塘君怒救侄女。", img: "liuyi.jpg", src: "《太平广记·卷四百一十九·龙二·柳毅》（李朝威撰）", desc: "仪凤中，儒生柳毅应举下第，将还湘滨，至泾阳，遇洞庭龙君之女牧羊于野，风鬟雨鬓，蛾脸不舒。龙女托他传书洞庭。柳毅入龙宫送书，钱塘君救回龙女。几经曲折，柳毅终与龙女结为夫妻，同登仙籍。<span class='tr'>译文：仪凤年间，儒生柳毅应举落第，要回湘滨，走到泾阳，遇到洞庭龙君的女儿在野外放羊，风鬟雨鬓、满面愁容；龙女托他给洞庭龙宫送信。柳毅进龙宫送书，钱塘君救回龙女，几经周折，柳毅终于和龙女结为夫妻，同登仙籍。</span>" },
    ],
  },
  {
    "bg": "world-map.jpg",
    "hots": [
      {
        "x": 78,
        "y": 35,
        "name": "君子国",
        "hook": "君子国惟善为宝，市易争让不争利。",
        "img": "jh-junzi.jpg",
        "desc": "《镜花缘》第十一回：唐敖、多九公、林之洋到君子国，见城门匾额题『惟善为宝』。国人衣冠带剑，耕者让畔，行者让路；市中买卖，卖者争说货劣价低，买者争说货好价高，双方互让，反以争利为耻。<span class='tr'>译文：君子国城门上写着『惟善为宝』；国人耕田互相让地界，走路互相让路；市场上卖家争着说自己的货不好、价钱该低，买家争着说货好、价钱该高，双方互相推让，反把争利当作羞耻。</span>"
      },
      {
        "x": 62,
        "y": 60,
        "name": "女儿国",
        "hook": "女儿国男子反穿衣裙，女子主外治事。",
        "img": "jh-nver.jpg",
        "desc": "《镜花缘》第三十二回：女儿国男女易位，男子反穿衣裙、涂脂裹足，主持内事；女子穿靴戴帽，主持外事。林之洋因容貌被国王看中，选入宫中，被迫缠足，痛不欲生；唐敖等借治水之机方救他出宫。<span class='tr'>译文：女儿国里男女角色对调，男子反而穿衣裙、抹脂粉、裹小脚，管家里的事；女子穿靴戴帽，管外面的事。林之洋因为容貌被国王看中，选进宫里，被迫缠足，痛不欲生；唐敖等人借治水的机会才把他救出来。</span>"
      },
      {
        "x": 70,
        "y": 48,
        "name": "两面国",
        "hook": "两面国正面笑脸迎人，背面横眉怒目。",
        "img": "jh-shuangmian.jpg",
        "desc": "《镜花缘》第二十五回：两面国之人头戴浩然巾，正面和颜悦色，背面却是一张横眉怒目的恶脸。见人富贵便笑脸相迎，见人落魄便冷眼相待；唐敖揭开一人浩然巾，方见其背面獠牙。<span class='tr'>译文：两面国的人头上戴着浩然巾，前面一张脸和颜悦色，后面却是一张横眉怒目的凶脸；见人富贵就笑脸相迎，见人落魄就冷眼相待。唐敖揭开一个人的浩然巾，才看见他后脑那张獠牙毕露的恶脸。</span>"
      },
      {
        "x": 55,
        "y": 70,
        "name": "无肠国",
        "hook": "食而不化，直穿而出，腹中空空。",
        "img": "jh-wuchang.jpg",
        "desc": "《镜花缘》第二十回：无肠国之人没有肠胃，食物入腹直穿而出。国中富人把排出的食物收存起来，给奴仆食用，层层转食，以为节俭；唐敖等见状，叹其刻薄寡恩。<span class='tr'>译文：无肠国的人没有肠胃，吃下去的东西直接穿肠而出。国里的富人把排出的食物收存起来，给奴仆吃，一层层转食，还自认为节俭；唐敖等人看了，感叹他们刻薄寡恩。</span>"
      },
      {
        "x": 85,
        "y": 58,
        "name": "黑齿国",
        "hook": "齿黑如漆，人人读书，反笑天朝。",
        "img": "heichi.jpg",
        "desc": "《镜花缘》第十八回：黑齿国之人通身如墨，牙齿漆黑，却人人读书，学问渊博。唐敖、多九公起初以貌取人，与才女红红、亭亭谈文，反被问倒，方知海外异国不可轻视。<span class='tr'>译文：黑齿国的人全身墨黑，牙齿也是黑的，却人人读书，学问渊博。唐敖、多九公起初以貌取人，和才女红红、亭亭谈论文章，反被问住，才知道海外异国不能轻视。</span>"
      },
      {
        "x": 42,
        "y": 20,
        "name": "翼民国",
        "hook": "身生双翼，能飞不远，卵生异类。",
        "img": "yumin.jpg",
        "desc": "《镜花缘》第二十七回：翼民国之人身生双翼，能飞而不能远，卵生。国人以翼长翼短分贵贱，翼长者自矜，翼短者受轻；唐敖等见其以形貌相高下，叹为异俗。<span class='tr'>译文：翼民国的人身上长着翅膀，能飞但飞不远，是卵生的。国里人按翅膀长短分贵贱，翅膀长的自傲，翅膀短的被轻视；唐敖等人见他们只凭形貌分高下，感叹这是怪风俗。</span>"
      },
      {
        "x": 35,
        "y": 62,
        "name": "穿胸国",
        "hook": "穿胸国胸有通窍，尊者以竹木穿抬。",
        "img": "guanxiong.jpg",
        "desc": "《镜花缘》第二十六回：穿胸国之人胸前有通窍，尊者出行，令人以竹木穿胸而过，抬之而行；其俗以胸有窍为贵。唐敖等见而骇然，问其故，国人以为常。<span class='tr'>译文：穿胸国的人胸口有一个通洞，尊贵的人出门，让人用竹竿木棍穿过胸口抬着走；当地风俗以胸口有洞为贵。唐敖等人看了很惊骇，问他们为什么这样，国人却觉得很平常。</span>"
      },
      {
        "x": 25,
        "y": 45,
        "name": "长臂国",
        "hook": "臂长过膝，水中捕鱼，两手各一。",
        "img": "changbi.jpg",
        "desc": "《镜花缘》第二十六回：长臂国之人手臂长过膝盖，垂地；以捕鱼为业，站在水中，两手各操一鱼。唐敖等问其故，国人笑而不答，只以鱼相赠。<span class='tr'>译文：长臂国的人手臂长过膝盖，垂到地上；他们以捕鱼为业，站在水里，两只手各抓一条鱼。唐敖等人问他们为什么手臂这样长，国人笑而不答，只把鱼送给他们。</span>"
      }
    ]
  }
];

function renderSchematicHotspots() {
  const wrap = document.getElementById("schematic-hotspots");
  if (!wrap) return;
  const cfg = ROUTE_SCHEMATIC[activeRoute] || ROUTE_SCHEMATIC[0];
  // 更新背景图
  const bg = document.getElementById("schematic-bg");
  if (bg && bg.src.indexOf(cfg.bg) < 0) {
    bg.src = "../../data/portraits/myth-map/" + cfg.bg;
  }
  wrap.innerHTML = "";
  cfg.hots.forEach((h, i) => {
    const dot = document.createElement("div");
    dot.className = "sch-hotspot";
    dot.dataset.i = String(i);
    dot.style.left = h.x + "%";
    dot.style.top = h.y + "%";
    dot.innerHTML = `<span class="hs-label">${h.tag ? `<i class="hs-tag hs-tag-${h.tag}">${h.tag}</i>` : ""}${h.name}</span>`;
    dot.addEventListener("click", () => showSchematicDetail(h));
    wrap.appendChild(dot);
  });
}

function clearSchAutoClose() {
  if (schAutoCloseTimer) {
    clearTimeout(schAutoCloseTimer);
    schAutoCloseTimer = null;
  }
}

function mythHintSeen() {
  try { return sessionStorage.getItem(MYTH_HINT_KEY) === "1"; } catch { return false; }
}
function markMythHintSeen() {
  try { sessionStorage.setItem(MYTH_HINT_KEY, "1"); } catch { /* 隐私模式忽略 */ }
}

function stopMythHintPulse() {
  mythPulseSeq++;                    // 作废尚未执行的 requestAnimationFrame
  if (mythPulseTimer) {
    clearTimeout(mythPulseTimer);
    mythPulseTimer = null;
  }
  if (mythTapHintTimer) {
    clearTimeout(mythTapHintTimer);
    mythTapHintTimer = null;
  }
  document.querySelectorAll("#schematic-hotspots .sch-hotspot.is-hinting, #schematic-hotspots .sch-hotspot.is-hint-lead, #schematic-hotspots .sch-hotspot.is-receiving")
    .forEach((d) => d.classList.remove("is-hinting", "is-hint-lead", "is-receiving"));
  const tapHint = document.querySelector(".sch-tap-hint");
  if (tapHint) tapHint.remove();
}

function showMythTapHint() {
  const wrap = document.querySelector(".map-wrap");
  if (!wrap) return;
  const old = wrap.querySelector(".sch-tap-hint");
  if (old) old.remove();
  const tip = document.createElement("div");
  tip.className = "sch-tap-hint";
  tip.textContent = "点红点 · 看彩绘详情";
  wrap.appendChild(tip);
  mythTapHintTimer = setTimeout(() => {
    mythTapHintTimer = null;
    tip.remove();
  }, 2600);
}

/** 首访提示收尾：22 个热点同步呼吸两下。
 *  不能只闪昆仑之丘——用户会以为只有那一枚可点；全体参与才说明它们是同一类控件。 */
function pulseMythHotspots(leadIdx) {
  const dots = Array.from(document.querySelectorAll("#schematic-hotspots .sch-hotspot"));
  if (!dots.length) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    showMythTapHint();
    return;
  }
  const seq = ++mythPulseSeq;
  dots.forEach((d) => d.classList.remove("is-hinting", "is-hint-lead"));
  requestAnimationFrame(() => {
    if (seq !== mythPulseSeq) return;
    dots.forEach((d) => {
      d.classList.add("is-hinting");
      if (Number(d.dataset.i) === leadIdx) d.classList.add("is-hint-lead");
    });
  });
  mythPulseTimer = setTimeout(() => {
    dots.forEach((d) => d.classList.remove("is-hinting", "is-hint-lead"));
    mythPulseTimer = null;
  }, 1700);
}

/** 把自动预览卡缩进它对应的红点：先让红点浮到卡上方并放大，卡片边缩小边向点中心收，
 *  结束时正好只剩一个点，视觉上像被吸进去；随后再触发全体热点脉冲。 */
function suckSchematicDetail(panel, idx, done) {
  const dot = document.querySelector(`#schematic-hotspots .sch-hotspot[data-i="${idx}"]`);
  if (!dot || typeof panel.animate !== "function" ||
      (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
    done();
    return;
  }
  const pr = panel.getBoundingClientRect();
  const dr = dot.getBoundingClientRect();
  if (!pr.width || !dr.width) { done(); return; }
  const dx = (dr.left + dr.width / 2) - (pr.left + pr.width / 2);
  const dy = (dr.top + dr.height / 2) - (pr.top + pr.height / 2);
  const scale = Math.max(0.035, Math.min(0.12, dr.width / pr.width));
  panel.style.pointerEvents = "none";
  dot.classList.add("is-receiving");
  const anim = panel.animate([
    { transform: "translate(0, 0) scale(1)", opacity: 1, offset: 0 },
    { transform: `translate(${dx * 0.12}px, ${dy * 0.12}px) scale(0.96)`, opacity: 0.98, offset: 0.28 },
    { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0, offset: 1 }
  ], {
    duration: 560,
    easing: "cubic-bezier(0.55, 0.055, 0.675, 0.19)",
    fill: "forwards"
  });
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    dot.classList.remove("is-receiving");
    if (panel.isConnected) done();   // 已被新卡替换/手动关闭时不要误清当前高亮
  };
  anim.onfinish = finish;
  anim.oncancel = finish;
  // 若元素在动画途中被手动点开的新卡移除，onfinish 不一定触发；下次 stop 会清 is-receiving。
}

function showSchematicDetail(h, opts = {}) {
  stopGuideIfAny();                 // 换神话热点即停：朗读/推进不得跨卡继续
  // 手动点热点/切路线时，先取消首访自动收起与尚未跑完的脉冲
  clearSchAutoClose();
  stopMythHintPulse();
  // 移除旧面板
  const old = document.querySelector(".sch-detail");
  if (old) old.remove();
  // 卡片只负责「认地方」：图、名字、所属路线与站序、出处。
  // 原文与译文一律留在下方 #route-detail，同一段话不再上下各说一遍。
  const route = (bookData.routes || [])[activeRoute] || null;
  const hots = (ROUTE_SCHEMATIC[activeRoute] || {}).hots || [];
  const idx = hots.indexOf(h);
  const total = hots.length;
  const hasPrev = idx > 0;
  const hasNext = idx >= 0 && idx < total - 1;
  const panel = document.createElement("div");
  panel.className = "sch-detail" + (opts.auto ? " is-auto" : "");
  panel.innerHTML = `
    <button class="sch-detail-close" aria-label="关闭">×</button>
    ${h.img ? `<img src="../../data/portraits/myth-map-thumb/${h.img}" data-fallback="../../data/portraits/myth-map/${h.img}" alt="${h.name}" decoding="async">` : ""}
    <div class="sch-detail-head">
      <h4>${esc(h.name)}</h4>
      ${idx >= 0 && total > 1 ? `<span class="sch-detail-seq">第 ${idx + 1} / ${total} 站</span>` : ""}
    </div>
    ${route ? `<p class="sch-detail-kicker">${esc(route.name)}</p>` : ""}
    ${h.src ? `<p class="sch-detail-src">${esc(h.src)}</p>` : ""}
    ${h.hook ? `<p class="sch-detail-hook">${esc(h.hook)}</p>` : ""}
    <div class="sch-detail-nav">
      <button type="button" class="sch-nav-btn" data-step="-1"${hasPrev ? "" : " disabled"}>‹ 上一站</button>
      <button type="button" class="sch-nav-btn sch-nav-read" title="滚到下方这一站的原文与译文">读原文</button>
      <button type="button" class="sch-nav-btn" data-step="1"${hasNext ? "" : " disabled"}>下一站 ›</button>
    </div>
  `;
  document.querySelector(".map-wrap").appendChild(panel);
  const clearActive = () => document.querySelectorAll("#schematic-hotspots .sch-hotspot.active").forEach((d) => d.classList.remove("active"));
  // 地图上的点同步高亮：卡片和点位不能各说各话
  document.querySelectorAll("#schematic-hotspots .sch-hotspot").forEach((d) => {
    d.classList.toggle("active", Number(d.dataset.i) === idx);
  });
  // 首访自动预览：完整卡停留 2.5 秒后缩进对应红点；用户在这期间点任意热点/路线会先取消计时。
  if (opts.auto) {
    schAutoCloseTimer = setTimeout(() => {
      schAutoCloseTimer = null;
      if (!panel.isConnected) return;
      suckSchematicDetail(panel, idx, () => {
        panel.remove();
        clearActive();
        pulseMythHotspots(idx);
      });
    }, MYTH_HINT_MS);
  }
  // 关闭按钮
  panel.querySelector(".sch-detail-close").addEventListener("click", (e) => {
    e.stopPropagation();
    clearSchAutoClose();
    panel.remove();
    clearActive();
  });
  // 上一站 / 下一站：在一条路线里顺着走，不用回地图上找点
  panel.querySelectorAll(".sch-nav-btn[data-step]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const next = hots[idx + Number(btn.dataset.step)];
      if (next) showSchematicDetail(next);
    });
  });
  // 读原文：滚到下方这一站，闪一道朱框，再把视线交回去
  const readBtn = panel.querySelector(".sch-nav-read");
  if (readBtn) readBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    clearSchAutoClose();            // 用户主动读原文，就别再自动收起
    const li = document.querySelector(`#route-detail li[data-station="${idx}"]`);
    if (!li) return;
    li.scrollIntoView({ behavior: "smooth", block: "center" });
    li.classList.remove("stop-flash");
    void li.offsetWidth;            // 强制重排，连点也能重新起动画
    li.classList.add("stop-flash");
    setTimeout(() => li.classList.remove("stop-flash"), 2400);
  });
  // 点击面板外部关闭（自动预览期间不挂外部监听，等它自己收起）
  if (!opts.auto) {
    setTimeout(() => {
      const outsideHandler = (e) => {
        if (!panel.contains(e.target)) {
          clearSchAutoClose();
          panel.remove();
          clearActive();
          document.removeEventListener("click", outsideHandler);
        }
      };
      document.addEventListener("click", outsideHandler);
    }, 0);
  }
}

/** 展开/收起一条路线：SVG从起点画到终点，途经点依次出现 */
function toggleRoute(ri, opts = {}) {
  const routes = bookData.routes || [];
  const r = routes[ri];
  if (!r) return;
  clearSchAutoClose();
  stopMythHintPulse();
  if (activeRoute === ri) { hideRouteDetail(); return; }
  activeRoute = ri;
  // 选中路线后绿/红起终点才真实存在，图例同步放出这两项
  const legendBox = document.querySelector(".map-legend");
  if (legendBox) legendBox.classList.add("route-on");
  // 切到路线视图：撤掉「百家纪事」留下的事件标记与选中记录。
  // 地名不用在这里恢复——路线视图本来就只显示当前路线的站点，
  // 后面「有路线展开时隐藏全局故里地名点」那一段会统一把它们设为透明。
  clearSectEventMarker();
  activeSectEventId = null;

  // 示意图路线（如山海经想象世界）：切换为古式世界示意图
  const schematic = !!r.schematic;
  // 清除旧的示意图详情面板
  const oldSch = document.querySelector(".sch-detail");
  if (oldSch) oldSch.remove();
  const mapLeaf = document.getElementById("map-leaf");
  const schematicEl = document.getElementById("map-schematic");
  if (schematicEl) schematicEl.classList.toggle("hidden", !schematic);
  if (mapLeaf) mapLeaf.style.display = schematic ? "none" : "";
  if (window.__tileLayer) window.__tileLayer.setOpacity(schematic ? 0 : 1);
  const mapWrap = document.querySelector(".map-wrap");
  if (mapWrap) mapWrap.classList.toggle("schematic", schematic);
  if (schematic) renderSchematicHotspots();

  // 图例随路线切换
  const legendPlace = document.getElementById("sch-legend-place");
  const legendStart = document.getElementById("sch-legend-start");
  const legendEnd = document.getElementById("sch-legend-end");
  if (legendPlace) {
    if (ri === 0) {
      legendPlace.style.display = ""; legendStart.style.display = "none"; legendEnd.style.display = "none";
      legendPlace.innerHTML = '<i class="dot dot-place"></i>神山异国';
    } else if (ri === 1) {
      legendPlace.style.display = "none"; legendStart.style.display = ""; legendEnd.style.display = "";
      legendStart.innerHTML = '<i class="dot dot-route-start"></i>取经起点';
      legendEnd.innerHTML = '<i class="dot dot-route-end"></i>灵山终点';
    } else if (ri === 2) {
      legendPlace.style.display = "none"; legendStart.style.display = ""; legendEnd.style.display = "";
      legendStart.innerHTML = '<i class="dot dot-route-start"></i>伐纣起点';
      legendEnd.innerHTML = '<i class="dot dot-route-end"></i>封神台';
    } else if (ri === 4) {
      // 太平广记·奇闻时空图：朝代小签图例（汉=青，唐=赭红）
      legendPlace.style.display = ""; legendStart.style.display = "none"; legendEnd.style.display = "none";
      legendPlace.innerHTML = '<i class="hs-tag hs-tag-汉">汉</i>汉代奇闻　<i class="hs-tag hs-tag-唐">唐</i>唐代传奇';
    } else {
      // 聊斋夜世界：场景分布图，无起终点
      legendPlace.style.display = ""; legendStart.style.display = "none"; legendEnd.style.display = "none";
      legendPlace.innerHTML = '<i class="dot dot-place"></i>聊斋夜话';
    }
  }

  // 清理旧动画定时器
  routeTimers.forEach((t) => clearTimeout(t));
  routeTimers = [];

  // 隐藏所有路线
  routeLayerGroups.forEach((g, gi) => {
    g.line.setStyle({ opacity: 0 });
    if (g.line._path) g.line._path.removeAttribute("marker-mid");
    g.marks.forEach((m) => {
      m.setStyle({ fillOpacity: 0, opacity: 0 });
      const tip = m.getTooltip && m.getTooltip();
      if (tip) tip.setOpacity(0);
    });
    g.arrows.forEach((a) => {
      if (a.getElement) { const el = a.getElement(); if (el) el.style.opacity = 0; }
    });
  });
  // 有路线展开时，隐藏全局"故里"地名点，只保留当前路线站点
  mapLayers.places.forEach((p) => {
    p.setStyle({ opacity: 0, fillOpacity: 0 });
    const tip = p.getTooltip && p.getTooltip();
    if (tip) tip.setOpacity(0);
  });
  // 诗路站点底点也一并收起：路线自己的站点标记马上要逐个浮现，底点留着会重影
  if (poemStationGroup && map.hasLayer(poemStationGroup)) map.removeLayer(poemStationGroup);
  syncGxLegend();
  syncPoemMapNote();

  // 对选中路线做SVG画线路动画
  const g = routeLayerGroups[ri];
  if (g) {
    const line = g.line;
    // 高亮用 5：比默认 3 更粗，视觉上明确区分当前路线
    line.setStyle({ opacity: 1, weight: 5 });
    const pathEl = line._path;
    const duration = 3500;
    if (pathEl && pathEl.getTotalLength) {
      const len = pathEl.getTotalLength();
      pathEl.style.transition = 'none';
      pathEl.style.strokeDasharray = len;
      pathEl.style.strokeDashoffset = len;
      void pathEl.getBoundingClientRect();
      pathEl.style.transition = `stroke-dashoffset ${duration}ms linear`;
      pathEl.style.strokeDashoffset = '0';
      routeTimers.push(setTimeout(() => {
        pathEl.style.transition = '';
        pathEl.style.strokeDasharray = '10 6';
        pathEl.style.strokeDashoffset = '0';
      }, duration + 60));
    }
    // 途经点依次出现
    g.marks.forEach((m, i) => {
      const t = ((i + 1) / (g.marks.length + 1)) * duration;
      routeTimers.push(setTimeout(() => {
        m.setStyle({ fillOpacity: 1, opacity: 1 });
        const tip = m.getTooltip && m.getTooltip();
        if (tip) tip.setOpacity(1);
      }, t));
    });
    // 方向箭头随画线路进度依次出现
    g.arrows.forEach((a, i) => {
      const t = ((i + 1.5) / (g.arrows.length + 1)) * duration;
      routeTimers.push(setTimeout(() => {
        if (a.getElement) { const el = a.getElement(); if (el) el.style.opacity = 1; }
      }, t));
    });
    // 站点名全部浮出后再排一次：起点/终点与中途站贴得太近时，压住的那枚先收起来
    routeTimers.push(setTimeout(declutterGuoxueLabels, duration + 320));
    // 视野切到当前路线范围
    if (g.line.getBounds && !g.line.getBounds().isValid()) {
      // 空路径保护
    } else if (g.line.getBounds) {
      map.fitBounds(g.line.getBounds(), { padding: [50, 50], maxZoom: 6 });
    }
  }

  const box = $("#route-detail");
  if (!box) return;
  box.classList.remove("hidden");
  box.innerHTML = `
    <div class="route-detail-head" style="border-left-color:#c0392b">
      <span class="route-detail-name">${esc(r.name)}</span>
      <span class="route-detail-year">${(r.points || []).length} ${r.unit || "站"}</span>
    </div>
    ${r.desc ? `<div class="route-detail-lede">${esc(r.desc)}</div>` : ""}
    <ol class="route-detail-stops">
      ${(r.points || []).map((p, i) => `<li data-station="${i}"${(p.lat != null && p.lng != null) ? ` data-lat="${p.lat}" data-lng="${p.lng}"` : ""}>
        <div class="stop-head"><b>${esc(p.name || "")}</b>${p.year ? `<span class="stop-year">${esc(p.year)}</span>` : ""}</div>
        ${p.event ? `<div class="stop-event myth-body">${fmtMythBody(p.event)}</div>` : ""}
        ${p.quote && p.quote.original ? `<div class="stop-quote">
          <div class="stop-quote-original">${esc(p.quote.original)}${p.quote.source ? `<small class="stop-quote-source">—— ${esc(p.quote.source)}</small>` : ""}</div>
          <div class="stop-quote-translation">${esc(p.quote.translation)}</div>
        </div>` : ""}
        ${p.meaning ? `<div class="stop-meaning">${esc(p.meaning)}</div>` : ""}
      </li>`).join("")}
    </ol>`;
  syncRouteButtons();
  // 古式示意图：首次进入舆图时先把整张图交给读者，不自动弹第一站卡片，
  // 否则卡片会盖住右侧热点，右侧几处（青丘山、不死民等）看起来「点不动」。
  // 用户点热点再开卡；路线胶囊仍会按原逻辑带出当前路线首站。
  if (schematic && opts.autoDetail !== false) {
    const cfg = ROUTE_SCHEMATIC[ri];
    const first = cfg && cfg.hots && cfg.hots[0];
    if (first) {
      routeTimers.push(setTimeout(() => showSchematicDetail(first, { auto: !!opts.hint }), 450));
    }
  }
}

/** 收起路线详情，隐藏所有路线线条。
 *  opts.keepPanel=true 时只复位地图上的路线图层与高亮，不清空 #route-detail
 *  ——「百家纪事」汇总要占用同一个面板，复位后紧接着写入事件胶囊。 */
function hideRouteDetail(opts = {}) {
  activeRoute = null;
  clearSchAutoClose();
  stopMythHintPulse();
  // 路线收起后图例里的起终点也一起收起
  const legendBox = document.querySelector(".map-legend");
  if (legendBox) legendBox.classList.remove("route-on");
  const mapLeaf = document.getElementById("map-leaf");
  const schematicEl = document.getElementById("map-schematic");
  const mapWrap = document.querySelector(".map-wrap");
  if (initialSect === "myth") {
    // 神话舆图：没有真实地图，古式示意图常驻（只收起底部路线详情与卡片）
    if (mapLeaf) mapLeaf.style.display = "none";
    if (schematicEl) schematicEl.classList.remove("hidden");
    if (mapWrap) mapWrap.classList.add("schematic");
  } else {
    // 恢复真实地图
    if (window.__tileLayer) window.__tileLayer.setOpacity(1);
    if (mapLeaf) mapLeaf.style.display = "";
    if (schematicEl) schematicEl.classList.add("hidden");
    if (mapWrap) mapWrap.classList.remove("schematic");
  }
  // 移除示意图详情面板
  const oldDetail = document.querySelector(".sch-detail");
  if (oldDetail) oldDetail.remove();
  const box = $("#route-detail");
  if (box && !opts.keepPanel) { box.classList.add("hidden"); box.innerHTML = ""; }
  routeLayerGroups.forEach((g) => {
    // 收起时同时复位 weight（高亮用 5），否则下次展开前折线仍是加粗态
    g.line.setStyle({ opacity: 0, weight: 3 });
    if (g.line._path) g.line._path.removeAttribute("marker-mid");
    g.marks.forEach((m) => {
      m.setStyle({ fillOpacity: 0, opacity: 0 });
      const tip = m.getTooltip && m.getTooltip();
      if (tip) tip.setOpacity(0);
    });
    g.arrows.forEach((a) => {
      if (a.getElement) { const el = a.getElement(); if (el) el.style.opacity = 0; }
    });
  });
  // 无路线展开时，恢复全局"故里"地名点
  mapLayers.places.forEach((p) => {
    p.setStyle({ opacity: 1, fillOpacity: 0.95 });
    const tip = p.getTooltip && p.getTooltip();
    if (tip) tip.setOpacity(1);
  });
  // 诗路站点层若还开着，恢复到图上
  if (poemStationGroup && poemStationsOn && !map.hasLayer(poemStationGroup)) {
    poemStationGroup.addTo(map);
    scheduleStationLabels();
  }
  syncGxLegend();
  syncPoemMapNote();
  syncRouteButtons();
}

/**
 * 只对「真正的线/面图层」设置样式。
 * 注意别对 tooltip 调 setStyle —— L.tooltip 没有该方法，一调就抛异常中断整个渲染。
 */
function setRouteStyles(hiIndex = -1, hiStyle = null) {
  let pi = 0;
  mapLayers.routes.forEach((l) => {
    const isLine = l instanceof L.Polyline && !(l instanceof L.Polygon);
    if (!isLine || typeof l.setStyle !== 'function') return;
    const isHi = pi === hiIndex;
    l.setStyle(hiStyle && isHi ? hiStyle : { opacity: 0.55, weight: 3, dashArray: "6 6" });
    pi++;
  });
}

/** 让当前展开的路线按钮呈选中态。
 *  按按钮上记的 data-ri 取路线，不能拿 DOM 顺序当索引——按钮组里还混着
 *  「展示更多」这个非路线按钮，按位置取会越界读到 undefined。 */
function syncRouteButtons() {
  const box = routeDirEl || $("#map-route-dir") || $("#map-route-btns");
  if (!box) return;
  const routes = bookData.routes || [];
  box.querySelectorAll(".route-btn[data-ri]").forEach((b) => {
    const ri = Number(b.dataset && b.dataset.ri);
    if (!Number.isInteger(ri) || !routes[ri]) return;
    b.classList.toggle("on", ri === activeRoute);
    if (b.getAttribute("role") === "tab") b.setAttribute("aria-selected", String(ri === activeRoute));
    // 卡片是编号 + 路线名 + 站数/起止站三栏，不能再用 textContent 整块覆盖：
    // 一旦覆盖，编号和箭头会被抹掉，选中后清单会退回成一行白字。
    const nameEl = b.querySelector(".route-card-name");
    const metaEl = b.querySelector(".route-card-meta");
    if (nameEl) nameEl.textContent = routes[ri].name;
    // 平铺签的副行只放站数（起止站太长会把 5 枚签挤成两行），不去覆盖它
    if (metaEl && !b.classList.contains("route-flat-btn")) metaEl.textContent = routeCardMetaText(routes[ri]);
  });
  // 单选：路线胶囊与「百家纪事」开关互斥。选中某条路线时，开关必须让出选中态；
  // 反过来由开关自己的 click 处理器把路线的 .on 清掉（见 evtBtn 绑定）。
  // 触发器与「百家纪事」的红底由同一处收口：有选中线→路线红；无选中线且面板收起→事件红
  syncRouteModeState();
}

// 切换 tab
document.querySelectorAll(".tab").forEach(t => {
  t.addEventListener("click", () => {
    stopGuideIfAny();               // 换页签即停：朗读/推进不得跨板块继续
    clearSchAutoClose();
    stopMythHintPulse();
    document.querySelectorAll(".sch-detail").forEach((el) => el.remove());
    document.querySelectorAll("#schematic-hotspots .sch-hotspot.active").forEach((d) => d.classList.remove("active"));
    document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
    t.classList.add("active");
    currentPage = t.dataset.page;
    document.querySelectorAll(".page").forEach(p => p.classList.add("hidden"));
    $("#page-" + currentPage).classList.remove("hidden");
    currentEra = "all";
    currentPeriod = "all";
    currentBook = "all";
    renderEraSwitch();
    renderBookFilter();
    renderSect();
    notifyHostPage();
    // 进入地图页：容器由 display:none 变可见，必须让 Leaflet 重新量尺寸，
    // 否则地图显示为空白（尺寸停在 0）。
    if (currentPage === "map") {
      if (initialSect === "myth") {
        // 神话舆图：全部为古式示意图，无真实 Leaflet 地图。
        // 先渲染 5 条路线胶囊（renderMapData 在神话页被守卫跳过，需在此显式渲染），
        // 再默认展开「山海经·想象世界」，由 toggleRoute 自动弹出昆仑之丘卡片。
        const mapLeaf = document.getElementById("map-leaf");
        if (mapLeaf) mapLeaf.style.display = "none";
        const schematicEl = document.getElementById("map-schematic");
        if (schematicEl) schematicEl.classList.remove("hidden");
        const mapWrap = document.querySelector(".map-wrap");
        if (mapWrap) mapWrap.classList.add("schematic");
        renderRouteButtons(bookData.routes || []);
        // 首次进入：自动预览首站 2.5 秒后收起，再给全部热点一次单轮呼吸提示；
        // 同一会话后续再进来就不重复，避免老用户每次都被动画打扰。
        const oldSchDetail = document.querySelector(".sch-detail");
        if (oldSchDetail) oldSchDetail.remove();
        if (activeRoute !== 0) {
          const firstHint = !mythHintSeen();
          if (firstHint) markMythHintSeen();
          setTimeout(() => {
            activeRoute = -1;
            toggleRoute(0, { autoDetail: firstHint, hint: firstHint });
          }, 300);
        }
      } else {
        ensureLeaflet().then(() => {
          initMap();
          refreshMapWhenVisible();
          // 真实 Leaflet 路线默认展开第一条（如诗词鉴赏的苏轼贬谪路线），不弹卡片。
          // 但思想源流五派有「百家纪事」，默认视图应是事件汇总——
          // 否则首条路线详情会把汇总面板覆盖掉，开关看着选中、内容却是路线。
          const firstRoute = (bookData.routes || [])[0];
          const hasSectEvents = (bookData.events || []).length > 0;
          if (firstRoute && !firstRoute.schematic && !hasSectEvents) {
            setTimeout(() => {
              if (activeRoute !== 0) toggleRoute(0);
            }, 400);
          }
        }).catch((e) => console.error(e));
      }
    }
  });
});

// 切换流派
document.querySelectorAll(".sect-btn").forEach(b => {
  b.addEventListener("click", () => loadSect(b.dataset.s));
});

// 切换读法：按学派 / 按问题 / 按概念（仅思想源流首页有这条）
document.querySelectorAll("#view-switch .view-btn").forEach((b) => {
  b.addEventListener("click", () => setBookView(b.dataset.view));
});

// 支持按钮：hover 展开（入口位于主站侧栏底部；单独打开本页时也有同一入口）
const supportBtn = $("#support-btn");
const supportPop = $("#support-pop");
if (supportBtn && supportPop) {
  let supportTimer = null;
  const showSupport = () => { clearTimeout(supportTimer); supportPop.classList.remove("hidden"); };
  const hideSupport = () => { supportPop.classList.add("hidden"); };
  supportBtn.addEventListener("mouseenter", showSupport);
  supportPop.addEventListener("mouseenter", showSupport);
  supportBtn.addEventListener("mouseleave", () => { supportTimer = setTimeout(hideSupport, 600); });
  supportPop.addEventListener("mouseleave", () => { supportTimer = setTimeout(hideSupport, 600); });
  const closeBtn = $("#support-close");
  if (closeBtn) closeBtn.addEventListener("click", hideSupport);
}

// 格物图鉴：点击图片放大（轻量 lightbox）
document.addEventListener("click", (e) => {
  const box = e.target.closest(".artifact-img[data-full]");
  if (!box) return;
  const src = box.dataset.full;
  const lb = document.createElement("div");
  lb.className = "artifact-lightbox";
  lb.innerHTML = `<img src="${src}" alt=""/><span class="lb-close">×</span>`;
  lb.addEventListener("click", () => lb.remove());
  document.body.appendChild(lb);
});

// ---------- URL query 深链路由（供 MCP / 外部 AI 直接定位到具体卡片） ----------
// 支持参数：
//   ?sect=rujia|daojia|...（仅思想页）
//   &tab=books|cases|artifacts|map|quiz|lineages
//   &view=school|thread|concept（思想源流「典籍长廊」读法）
//   &cat=<分类胶囊 id>   &book=<书 id>   &chapter=<0 起章节下标>   &name=<器物/神兽名>
//   &case=<案件 id>      &concept=<核心概念 id>   &lineage=<门类源流 id>   &debate=<师承与论争话题 id>   &zhuzi=<诸子内部派别 id>
//   &path=form|theme &node=<诗体线节点 id> &theme=<主题线 id>（诗文鉴赏 3.3.5 两条通读线索）
//   &route=<路线序号>    &hotspot=<神话热点名>
//   兼容旧概念深链：&tab=concepts[&concept=<id>] 等价于 tab=books&view=concept。
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, tries = 30, gap = 60) {
  for (let i = 0; i < tries; i++) {
    try { if (fn()) return true; } catch (e) { /* 继续等 */ }
    await sleep(gap);
  }
  try { return !!fn(); } catch (e) { return false; }
}
async function applyDeepLink() {
  const params = new URLSearchParams(location.search);
  // 1. 思想页先切宗派
  const sect = params.get("sect");
  if (sect && sect !== currentSect && SECT_META[sect]) {
    await loadSect(sect);
  }
  // 2. 切 tab（旧概念深链 ?tab=concepts 并入典籍长廊；旧 ?tab=lineages 并入格致典籍首页）
  const rawTab = params.get("tab");
  const legacyConcepts = rawTab === "concepts";
  const legacyLineages = rawTab === "lineages";
  const tab = (legacyConcepts || legacyLineages) ? "books" : rawTab;
  if (tab) {
    const tabBtn = document.querySelector(`.tab[data-page="${tab}"]`);
    if (tabBtn) tabBtn.click();
  }
  // 2.1 按概念读法：?tab=books&view=concept&concept=ren（兼容 ?tab=concepts&concept=ren）。
  const conceptId = params.get("concept");
  const view = params.get("view");
  const wantsConcept = legacyConcepts || view === "concept";
  if (wantsConcept && document.querySelector("#view-switch")) {
    await setBookView("concept");
    if (conceptId) {
      const ok = await waitFor(() => document.querySelector(`#concepts-grid .concept-card[data-id="${conceptId}"]`));
      if (ok) {
        const card = document.querySelector(`#concepts-grid .concept-card[data-id="${conceptId}"]`);
        if (card) card.click();
      }
    }
  }
  // 2.2 格物门类源流首页：?tab=books&lineage=nongshu（兼容旧 ?tab=lineages&lineage=）滚到对应专史线。
  const lineageId = params.get("lineage");
  if (lineageId && currentSect === "gewu" && isGewuHome()) {
    const sel = `#lineages-list .lineage-card[data-lineage="${lineageId}"]`;
    const ok = await waitFor(() => document.querySelector(sel));
    if (ok) {
      const el = document.querySelector(sel);
      if (el) el.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }
  // 2.3 诗文鉴赏「诗体线 / 主题线」：?tab=books&path=form&node=shijing 或 ?tab=books&path=theme&theme=songbie
  const pathMode = params.get("path");
  if (currentSect === "shiwen" && (pathMode === "form" || pathMode === "theme")) {
    try {
      const pd = await ensureShiwenPathsData();
      if (pathMode === "form") {
        const nodeId = params.get("node");
        if (nodeId && ((pd.formLine && pd.formLine.nodes) || []).some((n) => n.id === nodeId)) shiwenFormSel = nodeId;
        shiwenPathMode = "form";
      } else {
        const themeId = params.get("theme");
        if (themeId && ((pd.themes && pd.themes.items) || []).some((t) => t.id === themeId)) shiwenThemeSel = themeId;
        shiwenPathMode = "theme";
      }
      renderShiwenPaths();
      const ok = await waitFor(() => document.querySelector("#shiwen-paths-panel .shiwen-path-detail"));
      if (ok) document.querySelector("#shiwen-paths")?.scrollIntoView({ block: "start", behavior: "instant" });
    } catch (e) { /* 数据加载失败时首页的阅读线索区会自行显示重试提示 */ }
  }
  // 2.4 思想源流「师承与论争」：?tab=books&debate=kongmengxun
  const debateId = params.get("debate");
  if (debateId && currentPage === "books" && currentSect === "all") {
    try {
      const dd = await ensureThoughtDebateData();
      if (((dd && dd.debates) || []).some((d) => d.id === debateId)) thoughtDebateSel = debateId;
      renderThoughtDebates();
      const ok = await waitFor(() => document.querySelector("#thought-debate-panel .thought-debate-detail"));
      if (ok) document.querySelector("#thought-debates")?.scrollIntoView({ block: "start", behavior: "instant" });
    } catch (e) { /* 数据加载失败时首页的师承与论争区会自行显示重试提示 */ }
  }
  // 2.4b 思想源流「诸子内部派别」：?tab=books&zhuzi=fajia
  const zhuziId = params.get("zhuzi");
  if (zhuziId && currentPage === "books" && currentSect === "all") {
    try {
      const zd = await ensureThoughtZhuziData();
      if (((zd && zd.schools) || []).some((s) => s.id === zhuziId)) thoughtZhuziSel = zhuziId;
      renderThoughtZhuzi();
      const ok = await waitFor(() => document.querySelector("#thought-zhuzi-body .thought-zhuzi-detail"));
      if (ok) document.querySelector("#thought-zhuzi")?.scrollIntoView({ block: "start", behavior: "instant" });
    } catch (e) { /* 数据加载失败时首页的诸子内部派别区会自行显示重试提示 */ }
  }
  // 2.5 读法：?view=thread&thread=order 直接落到某条问题线
  const thread = params.get("thread");
  if (view === "thread" && document.querySelector("#view-switch")) {
    if (thread) currentThread = thread;
    await setBookView("thread");
  }
  // 3. 分类胶囊（books / artifacts / 神话 map 的路线联动）
  const cat = params.get("cat");
  if (cat) {
    await waitFor(() => document.querySelector(`.sect-btn[data-era="${cat}"]`));
    const btn = document.querySelector(`.sect-btn[data-era="${cat}"]`);
    if (btn) btn.click();
  }
  // 4. 典籍卡片：打开指定书
  const bookId = params.get("book");
  if (tab === "books" && bookId) {
    // 深链指向的是总集/选集时，先把二级条切到「作品集」，否则卡片不在当前轨道里
    const target = (bookData.books || []).find((b) => b.id === bookId);
    // 思想源流：典籍深链从「全部」首页切到目标书所属书架，否则典籍卡不在当前视图里
    if (currentSect === "all" && target && isThoughtHome()) {
      const targetSect = target._sect || "rujia";
      if (SECT_META[targetSect]) {
        currentView = "school";
        await loadSect(targetSect);
      }
    }
    // 诗文鉴赏：典籍深链从首页切到目标书所属体裁；作品集同时切到「作品集」二级条
    if (currentSect === "shiwen" && target && isShiwenHome()) {
      const targetGenre = bookMainGenre(target);
      if (targetGenre && currentGenre !== targetGenre) {
        currentGenre = targetGenre;
        currentShelf = isCollection(target) ? "collection" : "person";
        currentBook = "all";
        renderSect();
      }
    }
    // 深链指向的是总集/选集时，先把二级条切到「作品集」，否则卡片不在当前轨道里
    if (target && isCollection(target) && currentShelf !== "collection") {
      currentShelf = "collection";
      renderSect();
    }
    // 格物致知：典籍深链从门类源流首页切到目标书所属门类，否则典籍卡不在当前视图里
    if (currentSect === "gewu" && target && currentEra === "all") {
      currentEra = target.category || "all";
      currentPeriod = "all";
      currentBook = "all";
      if (currentEra !== "all") renderSect();
    }
    // 神话异志：典籍深链从神话首页切到目标书所属文类，否则典籍卡不在当前视图里
    if (currentSect === "myth" && target && currentEra === "all") {
      currentEra = target.category || "all";
      currentBook = "all";
      if (currentEra !== "all") renderSect();
    }
    const ok = await waitFor(() => document.querySelector(`#books-scroll .book-card[data-id="${bookId}"]`));
    if (ok) document.querySelector(`#books-scroll .book-card[data-id="${bookId}"]`).click();
    // 篇目索引深链：打开「待补篇目」并把目标回目/篇名滚到视野内。
    const idxTitle = params.get("idx");
    if (idxTitle && await waitFor(() => document.querySelector("#book-detail .chapter-index"))) {
      const box = document.querySelector("#book-detail .chapter-index");
      box.open = true;
      const chip = [...box.querySelectorAll(".chapter-index-chip")]
        .find((x) => x.dataset.indexTitle === idxTitle);
      if (chip) {
        chip.scrollIntoView({ block: "center", behavior: "instant" });
        chip.classList.add("is-target");
        setTimeout(() => chip.classList.remove("is-target"), 3000);
      }
    }
    // 章内深链：?tab=books&book=libai&chapter=0 打开详情后滚到指定名篇（0 为 chapters 下标）。
    const chapterRaw = params.get("chapter");
    if (/^\d+$/.test(chapterRaw || "")) {
      const chapterIdx = Number(chapterRaw);
      const hasChapter = await waitFor(() => document.querySelectorAll("#book-detail .chapter").length > chapterIdx, 80, 80);
      if (hasChapter) {
        const chaptersChip = document.querySelector('#book-detail .entry-chip[data-tab="chapters"]');
        if (chaptersChip && !chaptersChip.classList.contains("active")) chaptersChip.click();
        const targetChapter = document.querySelectorAll("#book-detail .chapter")[chapterIdx];
        if (targetChapter) {
          targetChapter.scrollIntoView({ block: "center", behavior: "instant" });
          targetChapter.classList.add("is-target-chapter");
          setTimeout(() => targetChapter.classList.remove("is-target-chapter"), 3200);
        }
      }
    }
  }
  // 5. 图鉴：打开指定器物/神兽（lightbox 放大）
  // 旧条目改过名时保留深链别名，避免已经发出去的 name= 链接断掉。
  const ARTIFACT_NAME_ALIASES = { "汉代针灸铜人": "北宋天圣针灸铜人" };
  const artNameRaw = params.get("name");
  const artName = ARTIFACT_NAME_ALIASES[artNameRaw] || artNameRaw;
  if (tab === "artifacts" && artName) {
    const ok = await waitFor(() => {
      const grid = document.getElementById("artifacts-grid");
      return grid && [...grid.querySelectorAll("img")].some((im) => im.alt === artName);
    });
    if (ok) {
      const im = [...document.querySelectorAll("#artifacts-grid img")].find((x) => x.alt === artName);
      const cell = im && im.closest(".artifact-img");
      if (cell) { cell.scrollIntoView({ block: "center", behavior: "instant" }); cell.click(); }
    }
  }
  // 6. 公案：切到对应分类并高亮定位
  const caseId = params.get("case");
  if (tab === "cases" && caseId) {
    // 公案是分片按需加载：深链到达时 bookData.cases 可能还是元数据对象，
    // 必须先等本片加载完，否则 found 为空、卡片也不会切到目标分类。
    if (!Array.isArray(bookData.cases)) {
      try { await ensureSection("cases"); } catch { /* 交给下面的 waitFor 兜底 */ }
    }
    const found = (bookData.cases || []).find((c) => c.id === caseId);
    if (found && found.category) {
      activeCaseCat = found.category;
      renderCases();
    }
    const ok = await waitFor(() => document.querySelector(`.case-card[data-id="${caseId}"]`));
    if (ok) {
      const el = document.querySelector(`.case-card[data-id="${caseId}"]`);
      el.scrollIntoView({ block: "start", behavior: "instant" });
      el.style.outline = "2px solid #b03a2e";
      setTimeout(() => { el.style.outline = ""; }, 3000);
    }
  }
  // 7. 舆图：神话示意图热点 / 其他板块真实地图路线
  const routeRaw = params.get("route");
  const hotspot = params.get("hotspot");
  if (tab === "map" && routeRaw !== null) {
    const ri = parseInt(routeRaw, 10);
    if (initialSect === "myth") {
      // 切 tab 时默认会在 300ms 后打开路线0；等它渲染完
      const btnsReady = await waitFor(() => document.querySelectorAll("#map-route-btns .route-btn").length);
      if (!btnsReady) return;
      const openHotspot = () => {
        if (!hotspot) return;
        const cfg = ROUTE_SCHEMATIC[ri] || ROUTE_SCHEMATIC[0];
        const h = (cfg.hots || []).find((x) => x.name === hotspot);
        if (h) showSchematicDetail(h);
      };
      if (ri === 0) {
        // 默认 toggleRoute(0) 在 300ms 后触发，其内部 450ms 后自动弹首点卡片；
        // 指定热点必须排在那之后再覆盖弹出
        await waitFor(() => activeRoute === 0);
        setTimeout(openHotspot, 900);
      } else {
        await sleep(360);
        toggleRoute(ri);
        setTimeout(openHotspot, 900);
      }
    } else {
      // Leaflet 真实地图：切 tab 后默认 400ms 打开路线0
      await waitFor(() => document.querySelectorAll("#map-route-btns .route-btn").length);
      if (!Number.isNaN(ri)) {
        await sleep(500);
        if (activeRoute !== ri) toggleRoute(ri);
      }
    }
  }
  // 8. 舆图：百家纪事（evt=<事件 id>）——切到地图后直接标出地点并弹出该事件卡片。
  // MCP 返回的百家纪事深链就带这个参数，链接必须真的落到那一条事件上。
  const evtId = params.get("evt");
  if (tab === "map" && evtId) {
    const ready = await waitFor(() => (bookData.events || []).length > 0
      && document.querySelectorAll("#map-route-btns .route-btn").length > 0);
    if (ready) {
      const evs = bookData.events || [];
      const ev = evs.find((x) => x.id === evtId) || evs.find((x) => String(x.name) === evtId);
      if (ev) {
        activeSectEventId = ev.id;
        document.querySelectorAll(".sect-evt-chip").forEach((c) => {
          c.classList.toggle("on", c.dataset.eid === ev.id);
        });
        showSectEventOnMap(ev);
      }
    }
  }
  // 9. 问典：disc=<题目标题或 id>。问典一次只渲染一道题，不指名就只能停在「第一题」，
  //    全站搜索里 57 条问典结果全靠这个参数才对得上。（gapp27 新增）
  const discName = params.get("disc");
  if (tab === "quiz" && discName) {
    const ready = await waitFor(() => Array.isArray(bookData.discourses));
    if (ready) {
      const all = bookData.discourses || [];
      const hit = all.find((x) => x.id === discName)
        || all.find((x) => String(x.title) === discName)
        || all.find((x) => String(x.title).includes(discName));
      if (hit) {
        // 分类条可能把它过滤掉了：先回到「全部」（点胶囊走既有逻辑，保持顶部胶囊状态一致）
        const chip = document.querySelector('#era-switch .sect-btn[data-era="all"]');
        if (currentEra !== "all" && chip) chip.click();
        const shown = currentEra === "all"
          ? all
          : all.filter((x) => (x.category ? x.category === currentEra : x.era === currentEra));
        const idx = shown.indexOf(hit);
        if (idx >= 0) { discEra = currentEra + "|" + (currentSect === "gewu" ? currentPeriod : "all"); discIndex = idx; renderQuiz(); }
      }
    }
  }
  // 10. 全站搜索落点：q / ak / qt。父壳把这三个参数随 src 转发进 iframe，
  //     子站渲染完自己定位（不用 postMessage，避免「子站还没 ready」的竞态）。（gapp27 新增）
  const jumpQ = params.get("q");
  if (jumpQ && window.__atlasJump) {
    window.__atlasJump.locate(jumpQ, params.get("ak") || "", params.get("qt") || "");
  }
}

// 启动
loadSect(currentSect)
  .then(async () => {
    await applyDeepLink();
    notifyHostPage();
  })
  .catch(() => {});

// 测试钩子（生产无害）：供自动化检查直接驱动地图渲染
window.__guoxueMapTest = {
  renderMapData, toggleRoute, hideRouteDetail, initMap, refreshMapWhenVisible,
  get map() { return map; },
  get mapLayers() { return mapLayers; },
  get bookData() { return bookData; },
  get activeRoute() { return activeRoute; },
  loadSect,
};

// 讲解员模式：高亮走到某一路线站点时，地图平滑平移到该站（不缩放，避免频繁跳动）。
// 与主站 web/app.js 的 __guideFlyTo 同签名、同语义，供 web/guide-highlight.js 调用。
window.__guideFlyTo = function (lat, lng) {
  if (!map) return;
  if (typeof lat !== 'number' || typeof lng !== 'number') return;
  map.panTo([lat, lng], { animate: true, duration: 1.0 });
};
