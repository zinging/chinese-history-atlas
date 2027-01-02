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

> An interactive knowledge base of Chinese classics: fifteen dynasty nodes of territory and routes, sage journeys, poetry routes, craft and artifacts, mythic ancient maps, and more than a thousand gongbi (fine-brush) illustrations. No account, pure static, works offline.

## What's inside

The site is organized into five sections: Emperor Lineage, Thought Origins, Poetry Appreciation, Natural Sciences, and Myth & Legend. Each section unfolds through people, events, original texts, maps or images.

| Section | Scale | Highlights |
| --- | --- | --- |
| 🏮 Emperor Lineage | 194 emperors · 1,264 biographies · 64 cases · 97 history questions | Emperor timeline, coexisting-regime Gantt chart, 63 campaign and voyage routes, 258 map events, 13 reading-primer terms (button tabs) |
| 📚 Thought Origins | 5 schools · 39 classics (all with reading guides) · 30 core concepts · 99 close readings · 24 routes | Original text and plain translation, sage routes, 15 cases, 38 Hundred Schools chronicles, 6 debate maps and a 7-school comparison of the Hundred Schools |
| 🎋 Poetry Appreciation | 63 writers + 6 collections · 233 readings · 199 inline lines + 109 extra lines | Curated reader, per-piece source and quote type (original/excerpt), era timeline marking collected / not-yet-collected genres, 13 poetry routes, 72 life events, 13 poetry cases |
| 🧭 Natural Sciences | 30 classics · 94 artifacts (36 with principles & craft profiles) · 25 cases · 6 lineage tracks | Artifact gallery, six specialist lineages (craft & building, medicine & materia medica, agriculture, calendar/mathematics, geography & natural history, consumption & leisure arts), inquiries, 27 questions |
| 🐉 Myth & Legend | 10 classics · 6 genre stages · 116 myth entries · 14 motifs · 20 evolution entries · 6 ancient maps with 77 hotspots | Drawn to the original bearings, original text and plain translation, 11 questions |
| **Site total** | **117 cases · 189 inquiry questions · 1,000+ original illustrations** | Gongbi illustrations, site-wide search, MCP guide |

## Strengths and features

1. **From Xia, Shang and Zhou down to Yuan, Ming and Qing, emperors line up dynasty by dynasty as portrait cards.** 194 emperors, 1,264 biography entries; open any one for the portrait, era names, a life timeline, and a relationship map linking consorts, ministers and rivals; coexisting regimes such as the Three Kingdoms, the Sixteen Kingdoms and the Five Dynasties and Ten States sit side by side, so you see at a glance who ruled at the same time.
2. **Territory maps: borders, city markers and campaign routes laid over shaded relief.** Pastel territory blocks over rolling terrain, with capitals, garrison towns and battlefields as points, and each ancient place name shows where it is today; 63 campaign and voyage routes replay in time order (the Jingnan campaign and Zheng He's voyages among them), and the year-by-year event chips below each open on click.
3. **Myth maps: six gongbi landscape maps marking 77 places where the texts put them.** One top-down painted map each for the *Shanhaijing*, *Journey to the West*, *Investiture of the Gods*, *Liaozhai*, *Taiping Guangji* and *Flowers in the Mirror*; click a red dot for the original text, plain translation and terrain description — Kunlun, Qingqiu and the Fire Mountains sit where the texts put them.
4. **The artifact gallery is a wall of old illustrated plates.** 94 artifacts and 116 myth entries grouped by book, one painting per card: gongbi image, gloss and category tag inside a book-page ruled border. Thirty-six core artifacts also open a six-part “Principles & Craft” profile: structure, materials and process, use, evolution, surviving examples, and the corresponding classic chapter.
5. **Cases told in eight sections, original text and plain translation face to face.** Every case runs from name and background through people, course, outcome and impact to open debate and sources; classics, poems and map hotspots keep the original words next to a plain translation; entries cite their sources, and fiction is kept apart from official history.
6. **1,000+ gongbi illustrations carry the whole look.** People, artifacts, mythical beasts, ancient maps and event scenes in the same technique — portraits following the physical descriptions in the histories, artifacts drawn against craft texts, ancient maps drawn to the original bearings; rice-paper beige, cinnabar red and fine ruled space, with a background pattern of its own for each of the five sections.
7. **Search lands on a sentence in the body text, and the whole site works offline.** Type a term and the result jumps straight to that sentence, card or map popup.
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

For general MCP clients (Doubao, Cursor, Claude Desktop, etc.): clone the repo as in "Run locally" above, then run inside the repo:

```bash
npm run mcp:install          # Windows
bash web/tools/install-mcp.sh # macOS / Linux
```

For DSH: search "中华历史图谱" in the plugin marketplace, or run `npm i @chenye123/chinese-history-atlas` for the plugin form.

The AI tools only read local site data and never crawl the web; answers carry deep links and gongbi illustrations. Full configuration and compatibility notes are in [`docs/AI集成-本地MCP配置.md`](docs/AI集成-本地MCP配置.md).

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

This repository uses layered licensing; the full path-by-path table is in [NOTICE](NOTICE):

- **Source code**: [MIT License](LICENSE), © chen_ye_code.
- **Project-original images and curated data** (original images under `data/`, `docs/` and `web/assets/`; original expression, annotations and selection in the JSON content under `data/`; project documentation and skill text): [CC BY-NC-SA 4.0](LICENSE-CC-BY-NC-SA-4.0.txt). Scope and attribution guidance: [LICENSE-ASSETS](LICENSE-ASSETS). Whether a use is non-commercial is determined by the official NonCommercial definition in the license text; commercial use requires a separate [written commercial license](COMMERCIAL-LICENSE.md).
- **Third-party components**: Leaflet 1.9.4 under `web/vendor/` and `web/guoxue/vendor/` is licensed under BSD-2-Clause; online map tiles and Natural Earth sources are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

The MIT grant for previously published versions remains in effect and is irrevocable; the CC BY-NC-SA 4.0 terms above apply from 2026-12-15. Core site images carry a faint watermark for provenance; the batch tool is [`tools/watermark-images.ps1`](tools/watermark-images.ps1).

Content draws mainly from the official histories (*Book of Sui*, *Old/New Book of Tang*, *History of Song*, *History of Yuan*, *History of Ming*, *Draft History of Qing*, etc.); myth content follows the original texts of the *Shanhaijing*, *Soushenji*, *Journey to the West*, *Investiture of the Gods*, *Flowers in the Mirror*, *Liaozhai*, *Zi Buyu*, *Yuewei Caotang Biji* and *Taiping Guangji*. Territory outlines are hand-drawn simplified sketches, not precise boundaries. Portraits, artifacts, beasts and ancient maps are stylized gongbi images, not historical likenesses. Map tiles © their respective providers; Leaflet © Leaflet Contributors.