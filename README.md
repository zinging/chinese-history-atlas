![中华历史图谱](docs/cover/cover.jpg)

# 🏮 中华历史图谱 · Chinese History Atlas

**帝王、思想、诗人、工匠与神话，放回同一张历史地图。**

![纯静态](https://img.shields.io/badge/纯静态-零构建-brightgreen)
![零依赖](https://img.shields.io/badge/运行时-零依赖-2ea44f)
![离线可用](https://img.shields.io/badge/离线可用-资源全本地化-1685c9)
![数据](https://img.shields.io/badge/数据-JSON可读可改-f59e0b)
![License](https://img.shields.io/badge/license-MIT-c0392b)

🌐 **在线体验**：[https://zinging.github.io/chinese-history-atlas/web/](https://zinging.github.io/chinese-history-atlas/web/)

> 一个可交互的国学知识库：十一朝疆域与路线、圣贤行迹、诗路、科技器物、神话古舆图，以及 1059 张统一工笔淡彩插图。无需账号，纯静态，可离线运行。

## 项目内容

项目按五个板块组织：帝王谱系、思想源流、诗词鉴赏、格物致知、神话异志。每个板块都从人物、事件、原文、地图或图像中的几个方向展开。

| 板块 | 规模 | 代表内容 |
| --- | --- | --- |
| 🏮 帝王谱系 | 133 帝 · 930 条生平 · 52 案 · 77 道史论题 | 帝王时间线、并立政权甘特图、57 条行军航海路线、213 个舆图事件 |
| 📚 思想源流 | 5 大流派 · 27 部经典 · 63 篇精读 · 24 条行迹 | 原文与白话、圣贤行迹、15 件公案、38 件百家纪事 |
| 🎋 诗词鉴赏 | 51 位文人 + 6 部作品集 · 197 篇 · 155 条章内名句 + 89 条篇外名句 | 13 条诗路、72 件生平事件、13 场诗坛公案 |
| 🧭 格物致知 | 30 部科技典籍 · 94 件器物 · 25 件公案 | 格物图鉴、技术史追问、27 道问典 |
| 🐉 神话异志 | 10 部经典 · 116 条神话图鉴 · 6 张古舆图 77 个热点 | 依原著方位绘制、原文与白话、11 道探问 |
| **全站** | **89 件案件 · 63 道问典 · 1059 张原创图** | 统一工笔、全站搜索、MCP 讲解 |

## 项目优点

1. **五个板块共享同一套时间与空间坐标。** 帝王决策、思想回应、诗人行迹、工匠技艺与神话想象放在一起对照，不是五个孤立的百科栏目。
2. **两套地图分别处理史实与神话。** 历史地图用 Leaflet 展示疆域、古今地名和 57 条行军航海路线；神话地图不用现代底图，6 张俯视工笔古舆图按原著方位逐点校对，77 个热点附原文、译文与地貌描述。
3. **案件档案按八段展开。** 89 件案件统一按「名称由来 → 背景 → 人物 → 经过 → 结果 → 影响 → 开放讨论 → 史料出处」组织，另有 63 道侦探问典和 77 道史论选择题。
4. **原文、白话和出处同页呈现，并区分可信度。** 经典、诗词、舆图热点保留原文并附白话译文；时间线和线索标注出处；演义传说明确标「小说演绎，正史不载」。格物 30 书 97 章与神话异志 43 章均标注「原文 / 节引 / 译述」与 `sourceRef`，避免把节引或译述冒充逐字原文；首批十三书已把 `sourceRef.edition` 锁到具体刊本或整理本，其中 29 章按底本节引、17 章保留译述并标“版本已定、原文待校”。格物 94 件图鉴已全部接入证据链：`sourceRef` 按 `chapter` / `section` / `book` 三级锁篇卷与版本，`imageBasis` 区分“据原文复原 / 据译述复原 / 器形示意 / 非原书插图”，其中 12 件可逐字复核、82 件保留“待校”标记；证据口径已从 `chapter 36 / section 42 / book 16` 精化到 `chapter 81 / section 10 / book 3`，新增 `chapterIndex` 只登记真实篇目、不冒充正文，由 `npm run verify:artifacts` 全量校验。
5. **1059 张插图使用同一套工笔淡彩风格。** 人物、器物、神兽、古舆图和事件场景统一绘制，连缩略图共 1300 个图像文件。
6. **搜索定位到正文句子。** 词条和正文一起检索，结果可直接跳到对应句子、卡片或地图弹窗。
7. **前端零依赖，可离线运行。** 纯原生 HTML / CSS / JS，无框架、无构建、无数据库；地图库和字体本地化，断网也能打开。
8. **内置 MCP Server。** 提供 15 个只读工具，AI 给出的回答带页面深链和工笔配图，支持豆包、Cursor、Claude Desktop 等客户端。

![舆图疆域：路线按时间轴回放](docs/demo/map.gif)

## 使用方式

**1. 在线体验**

直接打开：[https://zinging.github.io/chinese-history-atlas/web/](https://zinging.github.io/chinese-history-atlas/web/)

**2. 本地运行**

```bash
# 需要 Node.js 18+；git 用于 clone
git clone --depth 1 https://gitee.com/chen_ye_code/chinese-history-atlas.git
cd chinese-history-atlas
node web/serve.mjs
# 浏览器打开 http://127.0.0.1:5173/web/
```

GitHub 镜像：`https://github.com/zinging/chinese-history-atlas.git`。端口被占用时用 `node web/serve.mjs 8080`。请通过本地服务器打开，不要直接双击 HTML——前端用 `fetch` 读取 `data/*.json`，`file://` 会被 CORS 拦下。

**3. AI 讲解员**

```bash
npm run mcp:install          # Windows
bash web/tools/install-mcp.sh # macOS / Linux
```

支持豆包、Cursor、Claude Desktop 等 MCP 客户端。AI 工具只读站内数据、不对外爬取，回答会带页面深链和工笔配图。DSH 用户也可 `npm i @chenye123/chinese-history-atlas` 使用插件形态；完整配置与兼容性说明见 [`docs/AI集成-本地MCP配置.md`](docs/AI集成-本地MCP配置.md)。

## 项目结构

```
data/       # JSON 知识层：各板块、疆域、人物与图片
web/        # 纯原生前端 + MCP Server + 本地 vendor
scripts/    # 数据校验、搜索索引与帝王合并包
docs/       # 封面、演示图、内容规范
```

## 内容原则

- **史实优先**：只讲有史料依据的内容；存疑处明说「没有确切记载」。
- **原著优先**：经典、诗词、神话保留原文，紧跟白话译文；神话舆图严格忠于原著文本。
- **演义与正史分开**：传说标注「小说演绎，正史不载」，不把演义当正史读。
- **争议多视角**：开放问题不设标准答案，先呈现多方观点，再由学习者判断。

## 许可与说明

[MIT License](LICENSE) © chen_ye_code

正史内容以《隋书》《旧唐书》《新唐书》《宋史》《元史》《明史》《清史稿》等为主要依据；神话内容以《山海经》《搜神记》《西游记》《封神演义》《镜花缘》《聊斋志异》《子不语》《阅微草堂笔记》《太平广记》原著文本为准。疆域轮廓为手绘简化示意，非精确边界；画像、器物、神兽与古舆图为工笔淡彩风格示意，非历史真实画像。地图底图 © 各瓦片服务商，Leaflet © Leaflet Contributors。
