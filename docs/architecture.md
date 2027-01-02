# 架构说明

本文件描述中华历史图谱的三层结构、模块化机制、数据基座与 AI 接入层的当前实现。文档反映代码现状，不含历史规划。

## 三层职责

**知识层**：`data/` 下的结构化数据，纯 JSON、无逻辑。五个板块各自独立目录，共 533 个 JSON 文件，前端按需 fetch。

**前端层**：`web/`，纯原生 HTML / CSS / JS，零构建、零框架、零运行时依赖。五个板块一个主站壳 + 四个 iframe 子站。

**AI 接入层**：`web/tools/history-mcp-server.mjs`，零依赖只读 MCP Server，把同一份 `data/` 包装成可被豆包 / Hermes / Cursor / Claude Desktop 接入的讲解员。

三层共享同一份数据，没有第二份副本。AI 层只读，不写入任何文件。

## 五个板块

| 板块 | 入口 | 形态 | 数据目录 |
|---|---|---|---|
| 帝王谱系 | `web/index.html` | inline（正文写在主站 HTML 内） | 各朝一目录 + 明在顶层（17 个原始目录，页面归并为 15 个朝代节点） |
| 思想源流 | `web/guoxue/index.html` | iframe | `rujia/ daojia/ foxue/ zhuzi/ lixue/` |
| 诗文鉴赏 | `web/guoxue/shici.html` | iframe | `shiwen/` |
| 格物致知 | `web/guoxue/gewu.html` | iframe | `gewu/` |
| 神话异志 | `web/guoxue/myth.html` | iframe | `myth/` |

帝王谱系的数据分布与其余四板块不同：夏商周秦汉晋、南北朝、隋唐五代宋元清及三国等各占一个顶层目录，汉拆为 `xihan/`、`xin/`、`donghan/` 三个原始目录；明朝因是最初的数据原型，散落在 `data/emperors/`、`data/cases/`、`data/events/`、`data/people/`、`data/quiz/`、`data/routes/` 等顶层目录。这是历史遗留，不是设计选择。

帝王谱系「全部」总览首页另挂「读帝王之前必知」13 个读史术语卡（`data/index/emperor-primer.json`，分称谓与纪年 / 皇位继承 / 宫廷权力 / 地方与军权四组），由 `web/app.js` 的 `loadEmperorPrimer` / `renderEmperorPrimer` 渲染：四组按钮 + 组内术语按钮逐张切换（同一时间只显示一张卡），`setEmperorPrimerSelection` 控制显隐与 `aria-selected`，`bindEmperorPrimerControls` 绑定点击与方向键；各朝首页「读之前先知道」旁的「术语速查」调用 `openEmperorPrimer` 跳回总览位置，深链支持 `?dynasty=all&primer=<id>`（自动切到所属分组和高亮术语卡），MCP 检索类型为「读史术语」，校验 `npm run verify:emperor-primer`。

四个 iframe 板块共用 `web/guoxue/app.js` 一份代码，通过 `<body data-sect="myth">` 与 `SECT_META` 里的 `data` 字段切换数据源。诗词、格物、神话三个页面本质上是同一套渲染逻辑锁定到不同数据集，页面上少了流派切换条。

## 模块化机制

`web/modules.json` 是模块清单的唯一事实来源。侧栏按钮、面板显隐、iframe 懒加载全部由它驱动。

```json
{
  "id": "myth",
  "name": "神话异志",
  "sub": "山海搜神",
  "kind": "iframe",
  "entry": "guoxue/myth.html",
  "enabled": true,
  "icon": "cloud"
}
```

`kind: "inline"` 的模块正文直接写在 `index.html` 的 `#mega-<id>` 面板里；`kind: "iframe"` 的模块首次进入时才设置 `src`，之后复用同一实例。`enabled: false` 的模块侧栏不显示、面板不创建、资源一字节不下载。

用户侧还能在「模块管理」里停用模块，选择记进 `localStorage`（键 `dsh-disabled-modules`），优先级高于清单的 `enabled`。

清单读取失败的兜底：`app.js` 内置一份五模块清单，站点仍可用。新增模块的完整步骤见 `web/MODULES.md`。

## 数据基座：清单 + 分片

数据不是单体大 JSON，也不是数据库，而是「清单 + 按需分片」：

- `data/<板块>/index.json` 只放书籍/人物卡片字段与各分区指针
- `data/<板块>/books/<id>.json` 单条详情，点开卡片时才加载
- `data/<板块>/artifacts.json` / `discourses.json` / `cases.json` 分区分片，切到对应 tab 时才加载

分区指针形如 `{ src, count, byGroup }`，`count` 与 `byGroup` 是预聚合计数，让前端在分片未加载时就能显示角标数字。

前端用 `ensureSection(name)` 与 `ensureBookDetail(book)` 实现惰性加载，两者同时兼容两种形态：`Array.isArray(v)` 视为已就绪内联数据，`{src}` 视为待加载指针。这样六流派的内联单体与格物、神话的分片可以走同一套渲染代码。

为什么不用数据库：站点部署在 GitHub Pages，纯静态托管没有后端。引入 SQLite 需要 wasm 运行时或服务端，会把「零依赖、fork 即部署、离线可用」三个核心特性全部赔进去。JSON 分片拿到了同样的按需加载收益，还保持了可读可改、可 diff、可被 AI 直接读取。

格物 30 部书的章节均带 `quoteStatus`（`exact` / `excerpt` / `paraphrase`）与 `sourceRef`（书、篇目、版本、备注），前端按状态显示「原文 / 节引 / 译述」徽标和出处。2026-12-10 起试点版本闸门：`data/gewu/editions.json` 登记整理本，试点章再带 `sourceRef.status`（`text-checked` / `metadata-only`），试点书中未按整理本核对的章节不得升为节引或原文；字段定义与当前覆盖见 `docs/格物原文分级说明.md`，闸门为 `npm run verify:provenance`。

格物图鉴 94 件器物中，首批 36 件核心器物（六大门类各 6 件）带可选 `profile` 档案：`{ principle, making, usage, evolution, relics, source }`，对应结构与原理、材料与工序、使用场景、前后代变化、今日可见、对应典籍章节；其余条目保持原卡面。`web/guoxue/app.js` 的 `ARTIFACT_PROFILE_FIELDS` / `artifactProfileModalHtml()` / `openArtifactProfile()` 在格物图鉴卡片上渲染「原理与工艺」入口并打开详情层，校验脚本为 `npm run verify:gewu-profiles`；MCP 的 `list_artifacts` / `get_artifact` 也原样透传 `profile`。

迁移脚本：`tools/split-gewu.mjs`、`tools/split-sect.mjs`（一次性，已执行）。校验脚本：`tools/validate-data.mjs`。

## 数据规模（2026-12 实测）

| 板块 | 规模 |
|---|---|
| 帝王谱系 | 15 个朝代节点 · 194 位帝王 · 1264 条生平时间线 · 565 条重大事件 · 258 个舆图事件 · 258 位人物 · 64 件悬案 · 97 道史论题 · 63 条路线 |
| 思想源流 | 5 流派 39 部经典（全部含「典籍导读」） · 30 个核心概念 · 15 件公案 · 13 道问典 · 24 条行迹路线（82 个途经点）· 51 处古今地名 · 38 件百家纪事 |
| 诗文鉴赏 | 63 位文人 + 6 部作品集（精选读本）· 233 篇名篇精读 · 13 场公案 · 41 道问典 · 13 条诗路 · 72 件生平事件 |
| 格物致知 | 30 部典籍 · 94 件器物（36 件含「原理与工艺」完整档案） · 25 件公案 · 27 道问典 · 6 条门类源流（八时段：先秦/秦汉/魏晋南北朝/隋唐/两宋/元/明/清） |
| 神话异志 | 10 部经典 · 6 段文类 · 116 条神话图鉴 · 14 个母题 · 20 条重点条目流变 · 6 条古舆图路线（77 个热点）· 11 道探问 |
| 共用 | 29 处古今地名 · 20 条史料出处 |

图片资源集中在 `data/portraits/`，共 1870 个图像文件：器物与神兽 207 张 + 器物缩略图 207 张 + 舆图事件 141 张 + 古舆图 78 张 + 古舆图缩略图 69 张 + 关系图人物 416 张 + 百家纪事 38 张 + 诗人生平事件 72 张 + 根目录画像 338 张 + 独立缩略图 304 张。

| 目录 | 张数 | 内容 |
|---|---|---|
| `data/portraits/artifacts/` | 207 | 格物 94 件器物 + 神话 116 条图鉴，共用同一目录（新书暂复用已有图并标示意图） |
| `data/portraits/artifacts-thumb/` | 207 | 上者的缩略图 |
| `data/portraits/event-gongbi-thumb/` | 141 | 舆图事件详情卡配图（文件名即 map-events 的 eventId，680px 单份，无原图） |
| `data/portraits/myth-map/` | 78 | 古舆图底图（6 张）+ 热点配图（77 张） |
| `data/portraits/myth-map-thumb/` | 69 | 上者的缩略图 |
| `data/portraits/people/` | 416 | 关系图人物 |
| `data/portraits/`（根） | 338 | 帝王、诗人、思想家与典籍相关画像 |
| `data/portraits/sect-events/` | 38 | 思想源流「百家纪事」事件卡配图（800×600 单份） |
| `data/portraits/poet-events/` | 72 | 诗文鉴赏「生平事件」配图 |
| `data/portraits/thumb/` | 304 | 独立缩略图 |

缩略图由 `web/tools/make-artifact-thumbs.mjs`、`make-mythmap-thumbs.mjs`、`make-event-thumbs.mjs`、`make-sect-thumbs.mjs` 生成，格物图鉴与神话舆图卡片用缩略图、点开取原图；事件配图例外，只有一份、不做点击放大。680 这个数的依据是实测：事件卡最宽 380px、图渲染宽 275–327px，680 宽在 2x 高分屏下占 0.81–0.96 的可用量，再大就是用不上的像素（量法见 `.sessions/gh-measure-fig.mjs`）。事件配图按约定路径 `event-gongbi-thumb/<eventId>.jpg` 直接取，不依赖数据字段；缺图时前端整块移除，不留破图。

百家纪事的配图同理：约定路径 `data/portraits/sect-events/<事件 id>.jpg`（800×600），文件不在就整块图区自动移除，所以可以先上内容后补图。出图模型产出的原始大图（约 2364×1773、单张约 800KB）放在 `data/portraits/.sect-raw/`——该目录已 gitignore，是临时暂存区；跑 `web/tools/make-sect-thumbs.mjs` 缩到 800px 后写进 `sect-events/`，只有缩图进版本库。38 张现已齐全。

## 地图

帝王谱系用 Leaflet 1.9.4（`web/vendor/`，本地化）+ 高德矢量底图，叠加疆域 GeoJSON、古今地名点、路线动画、事件标记。边界文件 `data/boundaries/<朝代号>.geojson` 存在即用真实边界，不存在回退 `FALLBACK_SHAPES` 手绘示意色块。当前明、清、唐、元各有一份手绘简化 GeoJSON（16/10/12/12 个要素），宋无。

神话异志**不用真实地图**，改为按原著文本方位逐点校对的俯视工笔古舆图，热点坐标写死在 `data/myth/index.json` 的 `routes` 里，背景图与热点配图在 `data/portraits/myth-map/`。

神话异志「志怪典籍」的「全部」默认态是「中华神话异志总览」首页（不新增页签，仍为志怪典籍 / 神话图鉴 / 神话舆图 / 探问异闻）：顶部为六段文类头像卡，其下是总览卡、六段文类演进、14 个母题索引（默认展开「狐鬼」）与 20 条重点条目五层流变；三段内容集中在 `data/myth/home.json`，10 部典籍、116 条图鉴与 11 条探问的 `category` / `cat` 同步为六段文类（上古神话 / 志怪 / 唐小说 / 神魔长篇 / 狐鬼笔记 / 文人小说）。

思想源流「典籍长廊 → 按学派 → 全部」的默认态是「中华思想源流总览」首页（不新增页签，三种读法不变）：六张书架头像卡（头像与收录数取自各书架数据）→ 总览卡（39 部典籍 / 5 大学派 / 30 个核心概念 / 6 条问题线）→ 学派源流六张导读卡 → 「诸子内部派别」（`data/index/thought-zhuzi-schools.json`，兵、墨、法、名、阴阳、纵横、杂七家，固定写局势/主张/交锋/后世并附四条争点对照，支持 `?tab=books&zhuzi=<id>` 深链）→ 「师承与论争」六组关系图 + 短文（`data/index/thought-debates.json`，21 个回应节点关联 21 部典籍，支持 `?tab=books&debate=<id>` 深链）；导读数据在 `data/index/thought-home.json`，由 `web/guoxue/app.js` 的 `isThoughtHome` / `syncThoughtHomeView` / `renderThoughtHome` / `renderThoughtZhuzi` / `renderThoughtDebates` 驱动，详情标题行提供「← 返回思想首页」。

思想源流「核心概念」（二版 3.2.1）：`data/index/thought-concepts.json`（`v2`，30 个概念 / 6 个分组）为「按概念」第三种读法的数据源，每张卡含一句话定义、原典引文与白话、出处语境、四段后世演变、常见误解、相关人物典籍、问题线与相邻概念；`web/guoxue/app.js` 的 `ensureConceptData` / `renderConceptCats` / `renderConceptGrid` / `renderConceptDetail` / `openConcept` 驱动概念卡横轨与单概念详情，深链 `?module=guoxue&tab=books&view=concept&concept=<id>`（旧 `tab=concepts` 兼容），MCP 检索同步收录，校验 `npm run verify:concepts`。

思想源流典籍页「典籍导读」（二版 3.2.4）：`data/index/thought-reading-guides.json` 的 `entries` 按 `<学派>:<典籍 id>` 存 `{ composition, structure, editions, entry, dialogue }` 五栏，覆盖全部 39 部人物/专题档（儒家 5 / 道家 4 / 佛学 5 / 诸子 7 / 理学心学 6 / 专题 12，专题统一用 `thread:<id>`）。`web/guoxue/app.js` 的 `THOUGHT_GUIDE_FIELDS` / `renderThoughtGuideBlock` / `mountThoughtGuide` 在典籍详情「核心思想」之后、时间线之前渲染固定内容块（柔和黄色系），不新增页签，隐藏专题学派的详情页会先归一为 `thread:<id>` 取数；MCP `get_book` 透传 `readingGuide`，检索索引把五栏并入典籍正文；校验 `npm run verify:thought-guides`。

诗文鉴赏「作者长廊 → 体裁全部 → 人物主线」的默认态是「中华诗文总览」首页（不新增页签）：六张六卷头像卡（头像与收录数取自 `data/shiwen/index.json`）→ 总览卡（69 部选本 / 6 卷 / 63 位文人 / 6 部作品集）→ 六卷脉络六张导读卡；导读数据在 `data/shiwen/home.json`，由 `isShiwenHome` / `syncShiwenHomeView` / `renderShiwenHome` 驱动，详情标题行提供「← 返回诗文首页」。「诗文脉络导读」内嵌诗史时间线（8 个时段、按六卷标出已收/未收），数据在 `data/shiwen/paths.json` 的 `chronology`。单篇「阅读辅助」（二版 3.3.4）写在章节的 `readingAids` 字段，含 `words` / `references` / `form` / `edition` / `comparisons`（2 条站内同题对照）/ `reception`（后世回响）六类；`web/guoxue/app.js` 的 `renderReadingAids` / `renderReadingAidExtras` 在译文之后、名句旁批之前渲染，不新增页签，校验 `npm run verify:shiwen-reading-aids`。

跨板块「延伸阅读」（二版 4.2）：内容详情底部读取 `data/index/related-reading.json` 的 `entries`（键为 `<栏目>:<条目 id>`，`href` 为落到主壳的查询串，`mod` 为 `history` / `thought` / `shiwen` / `gewu` / `myth`）。`web/guoxue/app.js` 的 `renderRelatedReadingBlock` / `mountRelatedReading` 覆盖思想、诗文、格物、神话详情，`web/app.js` 同名函数覆盖帝王详情；iframe 内链接带 `target="_top"` 跳回主壳。首批 56 个内容页、165 条人工校对深链，校验 `npm run verify:related`（含无死链、无自链、示例覆盖）。

两套地图的分工是刻意的：真实历史用真实空间，想象世界用想象空间，不拿现代地图冒充《山海经》。

## AI 接入

`web/tools/history-mcp-server.mjs`，零依赖只读 MCP Server，提供 `session_start`、`list_modules`、`search`、`list_emperors`/`get_emperor`、`list_cases`/`get_case`、`list_books`/`get_book`、`list_creatures`、`list_artifacts`/`get_artifact`、`get_route`、`get_discourses`、`get_quiz` 等工具。

检索用内置单字/双字倒排索引，结果同时带本地与线上深链。自检 `npm run mcp:selftest`。

网页内另有 OpenAI 兼容接口的问答能力（`/api/llm/*`，由 `web/serve.mjs` 代理），配置存于本机 `web/llm-config.json`（已 gitignore），与 MCP 互补。

## 本地服务

`web/serve.mjs`，默认 5173 端口。除了静态文件服务，还提供三个 API：`GET/POST /api/llm-config`（配置读写）、`GET /api/llm/models`（模型列表代理，绕开浏览器 CORS）、`POST /api/llm/chat`（对话代理，附带儿童历史教育的系统提示词）。

带 `?v=` 版本号的资源走 `immutable` 长缓存，但本地开发时回 `no-store` 强制重新取（`DSH_DEV=0` 可关闭）。ETag 按 mtime+size 判定，避免每个请求全量读取图片算哈希。

## 内容约定

- 所有 JSON 为 UTF-8 无 BOM。
- 时间统一用 `YYYY` 或 `YYYY-MM`，无精确日期用 `approx` 说明。详见 [content-spec.md](content-spec.md)。
- 史实字段必须带 `sources`，引用 `data/sources/sources.json` 的 id。没有出处的字段不进入发布内容。
- 演义传说单独标注「小说演绎，正史不载」。
- 图片一律标注为工笔淡彩示意，不作为史料图像引用。

## 相关文档

- `web/MODULES.md`：新增/停用模块的完整步骤
- `docs/content-spec.md`：字段契约、时间格式、出处规范
- `docs/pedagogy.md`：三条教学法原则
- `data/portraits/README.md`：图片素材的目录、命名、尺寸要求
- `data/boundaries/README.md`：疆域数据来源与许可
- `docs/AI集成-本地MCP配置.md`：MCP 接入步骤与深链格式
