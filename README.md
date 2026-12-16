![中华历史图谱](docs/cover/cover.jpg)

# 🏮 中华历史图谱 · Chinese History Atlas

**帝王、思想、诗人、工匠与神话，放回同一张历史地图。**

![纯静态](https://img.shields.io/badge/纯静态-零构建-brightgreen)
![零依赖](https://img.shields.io/badge/运行时-零依赖-2ea44f)
![离线可用](https://img.shields.io/badge/离线可用-资源全本地化-1685c9)
![数据](https://img.shields.io/badge/数据-JSON可读可改-f59e0b)
![Code](https://img.shields.io/badge/代码-MIT-c0392b)
![Assets](https://img.shields.io/badge/图像与数据-CC%20BY--NC--SA%204.0-1f6feb)

🌐 **在线体验**：[https://zinging.github.io/chinese-history-atlas/web/](https://zinging.github.io/chinese-history-atlas/web/)

> 一个可交互的国学知识库：十一朝疆域与路线、圣贤行迹、诗路、科技器物、神话古舆图，以及一千余张统一工笔淡彩插图。无需账号，纯静态，可离线运行。

## 项目内容

项目按五个板块组织：帝王谱系、思想源流、诗词鉴赏、格物致知、神话异志。每个板块都从人物、事件、原文、地图或图像中的几个方向展开。

| 板块 | 规模 | 代表内容 |
| --- | --- | --- |
| 🏮 帝王谱系 | 133 帝 · 930 条生平 · 52 案 · 77 道史论题 | 帝王时间线、并立政权甘特图、57 条行军航海路线、213 个舆图事件 |
| 📚 思想源流 | 5 大流派 · 27 部经典 · 63 篇精读 · 24 条行迹 | 原文与白话、圣贤行迹、15 件公案、38 件百家纪事 |
| 🎋 诗词鉴赏 | 51 位文人 + 6 部作品集 · 197 篇 · 155 条章内名句 + 89 条篇外名句 | 13 条诗路、72 件生平事件、13 场诗坛公案 |
| 🧭 格物致知 | 30 部科技典籍 · 94 件器物 · 25 件公案 | 格物图鉴、技术史追问、27 道问典 |
| 🐉 神话异志 | 10 部经典 · 116 条神话图鉴 · 6 张古舆图 77 个热点 | 依原著方位绘制、原文与白话、11 道探问 |
| **全站** | **89 件案件 · 63 道问典 · 一千余张原创图** | 统一工笔、全站搜索、MCP 讲解 |

## 项目优势与特点

1. **五个板块共享同一套时间与空间。** 帝王、思想、诗人、工匠与神话放在同一张地图、同一条时间轴上，一地可查跨朝记录，不是五个孤立的百科栏目。
2. **史实与神话用两套地图。** 历史地图呈现疆域、古今地名与行军航海路线；神话不用现代底图，6 张古舆图依原著方位重绘，77 个热点皆可点开原文、白话与地貌描述。
3. **案件按八段展开。** 统一按「名称由来 → 背景 → 人物 → 经过 → 结果 → 影响 → 开放讨论 → 史料出处」组织，另配侦探问典与史论选择题。
4. **原文与白话同页，出处可核对。** 经典、诗词、舆图热点保留原文并附白话；图鉴逐条标注原文 / 节引 / 译述与篇卷依据，未及核对处标「待校」；演义与正史明确区分。
5. **一千余张插图同一套工笔淡彩。** 人物、器物、神兽、古舆图与事件场景统一风格。
6. **搜索直达正文句子，全站可离线。** 原生 HTML / CSS / JS，无框架、无构建；搜索词条与正文，结果直接跳到句子、卡片或地图弹窗。
7. **内置 MCP 讲解员。** 15 个只读工具，AI 回答带页面深链与工笔配图。

![舆图疆域：路线按时间轴回放](docs/demo/map.gif)

## 使用方式

**1. 在线体验**

直接打开：[https://zinging.github.io/chinese-history-atlas/web/](https://zinging.github.io/chinese-history-atlas/web/)

图鉴与诗路页面可展开每条内容的出处、篇卷与图像依据。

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

代码以 [MIT License](LICENSE) 发布，© chen_ye_code。

图像与人工整理的数据不在 MIT 范围内：[`data/`](data/) 与 [`docs/`](docs/) 下的画像、器物图、神兽图、古舆图、事件配图，以及 `data/` 中带考据标注的 JSON 内容，按 [CC BY-NC-SA 4.0](LICENSE-ASSETS) 授权——署名、非商业、相同方式共享。转载或二创请保留「中华历史图谱 · chinese-history-atlas」与仓库链接；课程、出版、企业内训等商业使用需另行取得许可。范围与例外见 [NOTICE](NOTICE)。

LICENSE 中的 MIT 授权对已发布的旧版本继续有效、不可撤回，上述资产条款自 2026-12-15 起适用。站内核心图像带淡水印，用于溯源；批量处理脚本见 [`tools/watermark-images.ps1`](tools/watermark-images.ps1)。

正史内容以《隋书》《旧唐书》《新唐书》《宋史》《元史》《明史》《清史稿》等为主要依据；神话内容以《山海经》《搜神记》《西游记》《封神演义》《镜花缘》《聊斋志异》《子不语》《阅微草堂笔记》《太平广记》原著文本为准。疆域轮廓为手绘简化示意，非精确边界；画像、器物、神兽与古舆图为工笔淡彩风格示意，非历史真实画像。地图底图 © 各瓦片服务商，Leaflet © Leaflet Contributors。
