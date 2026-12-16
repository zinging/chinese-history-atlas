![Chinese History Atlas](docs/cover/cover.jpg)

# 🏮 Chinese History Atlas · 中华历史图谱

**Emperors, thinkers, poets, craftsmen and myths — placed back on the same historical map.**

![Pure static](https://img.shields.io/badge/pure%20static-zero%20build-brightgreen)
![Zero dependencies](https://img.shields.io/badge/runtime-zero%20dependencies-2ea44f)
![Works offline](https://img.shields.io/badge/offline-all%20assets%20local-1685c9)
![Data](https://img.shields.io/badge/data-readable%20JSON-f59e0b)
![Code: MIT](https://img.shields.io/badge/code-MIT-c0392b)
![Assets: CC BY-NC-SA 4.0](https://img.shields.io/badge/assets-CC%20BY--NC--SA%204.0-1f6feb)

🌐 **Live demo**: [https://zinging.github.io/chinese-history-atlas/web/](https://zinging.github.io/chinese-history-atlas/web/)

> An interactive knowledge base of Chinese classics: eleven dynasties of territory and routes, sage journeys, poetry routes, craft and artifacts, mythic ancient maps, and more than a thousand gongbi (fine-brush) illustrations in one consistent style. No account, pure static, works offline.

## What's inside

The site is organized into five sections: Emperor Lineage, Thought Origins, Poetry Appreciation, Natural Sciences, and Myth & Legend. Each section unfolds through people, events, original texts, maps or images.

| Section | Scale | Highlights |
| --- | --- | --- |
| 🏮 Emperor Lineage | 133 emperors · 930 biographies · 52 cases · 77 history questions | Emperor timeline, coexisting-regime Gantt chart, 57 campaign and voyage routes, 213 map events |
| 📚 Thought Origins | 5 schools · 27 classics · 63 close readings · 24 routes | Original text and plain translation, sage routes, 15 cases, 38 Hundred Schools chronicles |
| 🎋 Poetry Appreciation | 51 writers + 6 collections · 197 readings · 155 inline lines + 89 extra lines | 13 poetry routes, 72 life events, 13 poetry cases |
| 🧭 Natural Sciences | 30 classics · 94 artifacts · 25 cases | Artifact gallery, inquiries, 27 questions |
| 🐉 Myth & Legend | 10 classics · 116 myth entries · 6 ancient maps with 77 hotspots | Drawn to the original bearings, original text and plain translation, 11 questions |
| **Site total** | **89 cases · 63 inquiry questions · 1,000+ original illustrations** | One gongbi style, site-wide search, MCP guide |

## Strengths and features

1. **From Xia, Shang and Zhou down to Yuan, Ming and Qing — 2,000+ years of emperors on one timeline.** 133 emperors and 930 biography entries, dynasty by dynasty; coexisting regimes such as the Three Kingdoms, the Sixteen Kingdoms and the Five Dynasties and Ten States sit side by side, so you see at a glance who ruled at the same time; open any emperor for a life timeline, ministers and consorts, anecdotes and controversies.
2. **A dynasty is more than an emperor's chronicle.** Who was writing poems, who was writing books and who was making things in the same period all sit on the same timeline and the same map; click a place name like Luoyang and the records of every dynasty are listed in one place, without stitching together five websites.
3. **What the maps show: shifting borders, campaigns and voyages — and the mythic world as the texts describe it.** Historical maps switch territory by dynasty, ancient place names open to their modern equivalents, and 57 campaign and voyage routes replay in time order (the Jingnan campaign, Zheng He's voyages among them). The myth maps are six top-down gongbi ancient maps redrawn to the bearings given in the *Shanhaijing*, *Journey to the West* and *Investiture of the Gods* — Kunlun, Qingqiu and the Fire Mountains sit where the texts put them, and each of the 77 hotspots opens to original text, plain translation and terrain description.
4. **Every case told from start to finish.** Name, background, people, course, outcome, impact, open debate, sources — eight sections, so you can judge for yourself; shorter forms include detective inquiries and history-choice questions.
5. **Original text beside plain translation, with sources you can check.** Classics, poems and map hotspots keep the original words with a plain translation; each artifact entry states whether its image is reconstructed from the original text, from a paraphrase or is a schematic, how far the chapter locus has been traced, and whether the text has been collated — anything not yet collated is marked "pending collation"; fiction and official history are kept apart.
6. **1,000+ illustrations, all in gongbi fine-brush colour.** People, artifacts, mythical beasts, ancient maps and event scenes in one consistent hand: portraits follow the physical descriptions in the histories, artifacts are drawn against craft texts, and ancient maps follow the original bearings — not stock images.
7. **Search lands on a sentence in the body text.** Type a term and the result jumps straight to that sentence, card or map popup; the whole site runs offline.
8. **An AI guide, if you want one.** Connect through an MCP client such as Doubao or Cursor: the AI reads only site data and answers with deep links and gongbi illustrations.

![Territory map: routes replayed along the timeline](docs/demo/map.gif)

## How to use

**1. Online**

Open directly: [https://zinging.github.io/chinese-history-atlas/web/](https://zinging.github.io/chinese-history-atlas/web/)

Entries in the artifact gallery and poetry routes expand to show their source, chapter locus and image basis.

**2. Run locally**

```bash
# Requires Node.js 18+; git is used for cloning
git clone --depth 1 https://gitee.com/chen_ye_code/chinese-history-atlas.git
cd chinese-history-atlas
node web/serve.mjs
# Open http://127.0.0.1:5173/web/ in your browser
```

GitHub mirror: `https://github.com/zinging/chinese-history-atlas.git`. If the port is taken, run `node web/serve.mjs 8080`. Open it through the local server — do not double-click the HTML file: the front end loads `data/*.json` via `fetch`, which `file://` blocks with CORS.

**3. AI guide**

```bash
npm run mcp:install          # Windows
bash web/tools/install-mcp.sh # macOS / Linux
```

Works with Doubao, Cursor, Claude Desktop and other MCP clients. The AI tools only read local site data and never crawl the web; answers carry deep links and gongbi illustrations. DSH users can also run `npm i @chenye123/chinese-history-atlas` for the plugin form; full configuration and compatibility notes are in [`docs/AI集成-本地MCP配置.md`](docs/AI集成-本地MCP配置.md).

## Project structure

```
data/       # JSON knowledge layer: all sections, territories, people and images
web/        # vanilla front end + MCP server + local vendor
scripts/    # data validation, search index and emperor bundles
docs/       # cover, demo images, content guidelines
```

## Content principles

- **Sources first**: include only what the record supports; say "no reliable record" where uncertainty remains.
- **Original texts first**: classics, poems and myth keep the original words, followed immediately by a plain translation; mythic maps stay strictly faithful to the source text.
- **Fiction kept apart from history**: legends are labelled "a novel's invention, not in the official histories"; fiction is never presented as history.
- **Multiple views on controversy**: open questions have no standard answer — present the differing views first and let the learner judge.

## License and notes

Code is released under the [MIT License](LICENSE), © chen_ye_code.

Images and hand-curated data are **not** covered by MIT: the portraits, artifacts, beasts, ancient maps and event illustrations under [`data/`](data/) and [`docs/`](docs/), plus the annotated JSON content in `data/`, are licensed [CC BY-NC-SA 4.0](LICENSE-ASSETS) — attribution, non-commercial, share-alike. Reposts and derivative works must keep the name "中华历史图谱 · chinese-history-atlas" and a link back to this repository; commercial use (courses, publishing, corporate training) requires a separate written license. Scope and exceptions: [NOTICE](NOTICE).

The MIT grant for previously published versions remains in effect and is irrevocable; the asset terms above apply from 2026-12-15. Core site images carry a faint watermark for provenance; the batch tool is [`tools/watermark-images.ps1`](tools/watermark-images.ps1).

Content draws mainly from the official histories (*Book of Sui*, *Old/New Book of Tang*, *History of Song*, *History of Yuan*, *History of Ming*, *Draft History of Qing*, etc.); myth content follows the original texts of the *Shanhaijing*, *Soushenji*, *Journey to the West*, *Investiture of the Gods*, *Flowers in the Mirror*, *Liaozhai*, *Zi Buyu*, *Yuewei Caotang Biji* and *Taiping Guangji*. Territory outlines are hand-drawn simplified sketches, not precise boundaries. Portraits, artifacts, beasts and ancient maps are stylized gongbi images, not historical likenesses. Map tiles © their respective providers; Leaflet © Leaflet Contributors.