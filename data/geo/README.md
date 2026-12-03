# data/geo — 地形与水系底图数据

舆图这一层用的矢量底图。两份文件都由 Natural Earth 1:10m 数据离线抽取、简化而来，**公有领域**（Natural Earth 明确声明无版权限制），可以随 MIT 项目一起分发。

## base.json

陆地块轮廓，用来在纸底上打出"陆地—海面"的分界。

- 51 个环、1584 个点
- bbox `[66, 6, 148, 58]`（西经 66°—东经 148°，南纬 6°—北纬 58°，覆盖东亚与内亚）
- 结构：`{ v, source, bbox, land: [[[lng, lat], ...], ...] }`

## water.json

河与湖，画在疆域色块之上、山脉符号之下。

- `rivers`：80 段折线、约 4400 点
- `lakes`：29 个闭合环、约 2047 点
- bbox 同上
- 结构：

```json
{
  "v": 1,
  "source": "Natural Earth 1:10m rivers_lake_centerlines / lakes",
  "bbox": [66, 6, 148, 58],
  "rivers": [{ "name": "黄河", "w": 3, "pts": [[lng, lat], ...] }],
  "lakes": [{ "name": "洞庭湖", "area": 1.2, "pts": [[lng, lat], ...] }]
}
```

`rivers` 的 `w` 是权重，前端按它分三档线宽（1.9 / 1.3 / 0.95px）。`lakes` 的 `area` 是经纬度平方度，用来决定是否标注湖名（面积 ≥ 0.16 或四湖白名单才标）。

## 抽取口径

只保留与中国历史叙述相关的河湖，不收境外长河与东南亚、印缅诸河。完整白名单写在 `docs/地图展示优化方案.md` 第 15 层。

## 重新生成

原始数据不在仓库里（7.1MB + 4.9MB）。需要重抽时先下载：

```
https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_10m_rivers_lake_centerlines.geojson
https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_10m_lakes.geojson
```

再用 `.sessions/build-water.cjs`（河）与 `.sessions/build-lakes2.cjs`（湖）生成。湖脚本里有两处必须保留的处理：抽稀前去重末点、以最远点把环切成两半各自抽稀——否则 Douglas-Peucker 会把整环削成两个点后丢弃。
