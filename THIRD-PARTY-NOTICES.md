# 第三方组件与数据来源声明 · THIRD-PARTY-NOTICES

本文件列出本项目使用但不属于项目原创的第三方组件、在线服务与数据来源。它们不适用本仓库的 MIT 或 CC BY-NC-SA 4.0 授权，而适用下列各自条款。

## 1. Leaflet 1.9.4

适用文件：

- `web/vendor/leaflet.js`
- `web/vendor/leaflet.css`
- `web/guoxue/vendor/leaflet.js`
- `web/guoxue/vendor/leaflet.css`

Leaflet 采用 BSD 2-Clause License，完整条款如下：

```text
BSD 2-Clause License

Copyright (c) 2010-2023, Volodymyr Agafonkin
Copyright (c) 2010-2011, CloudMade
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

项目主页：https://leafletjs.com/

## 2. 在线地图瓦片（未随仓库分发）

- **高德地图在线瓦片**：`web/app.js` 中仅在页面 URL 带 `?tiles=1` 时，由访问者浏览器直接请求 `webrd0{s}.is.autonavi.com` 的公开瓦片服务；对应图片不随本仓库分发，使用须遵守高德地图的服务条款与配额要求。地图控件保留「底图 © 高德地图」署名。
- **OpenStreetMap**：`web/guoxue/app.js` 中保留了到 `tile.openstreetmap.org` 的预连接（`preconnect`），默认不加载其瓦片；如未来启用，须遵守 OpenStreetMap Tile Usage Policy 并保留 OSM 署名。

## 3. Natural Earth 地形晕渲

`web/assets/geo/relief-eastasia.jpg` 与 `web/assets/geo/relief-eastasia-1800.jpg` 由 Natural Earth 1:10m 灰度地形晕渲数据处理生成（裁剪东亚窗口、重映射为宣纸与淡赭色）。Natural Earth 数据属于公有领域（public domain），不附加使用条件；项目主页：https://www.naturalearthdata.com/ 。

## 4. 历史地理参考与古籍原文

- `data/boundaries/*.geojson` 为本项目手绘的简化疆域示意多边形，具体来源、参考书目与许可说明见 `data/boundaries/README.md`；不直接复制任何第三方地理信息数据文件。
- 古籍原文、公版作品及相关历史事实属于公有领域；项目对其整理、译述与注释中具有独创性的部分主张权利，但不主张对原文或事实本身的独占权。
- `data/portraits/`、`data/gewu/`、`data/myth/` 等目录中的图像为项目制作、绘图或 AI 辅助生成后整理的工笔风格示意图，不是古画真迹或历史真实画像照片；如发现误用第三方素材，请通过仓库 issue 指认路径，核实后处理。
