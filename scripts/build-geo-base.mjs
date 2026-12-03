// 生成东亚底图轮廓：Natural Earth 1:50m land（公有领域；只取陆地/海岸，不含任何现代国界）
// 做法：每个陆地环与窗口矩形做 Sutherland–Hodgman 裁剪 → 闭合多边形，再按容差抽稀、量化坐标。
// 输出 data/geo/base.json（land: [[[lng,lat],…], …]）
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const BBOX = { w: 66, e: 148, s: 6, n: 58 };
const TOL = 0.01;                 // 约 1.1km

const land = JSON.parse(readFileSync('.sessions/ne50_land.geojson', 'utf8'));

// 矩形裁剪（四条边依次切）
function clipRing(ring) {
  const edges = [
    { inside: (p) => p[0] >= BBOX.w, cross: (a, b) => [BBOX.w, a[1] + (b[1] - a[1]) * (BBOX.w - a[0]) / (b[0] - a[0])] },
    { inside: (p) => p[0] <= BBOX.e, cross: (a, b) => [BBOX.e, a[1] + (b[1] - a[1]) * (BBOX.e - a[0]) / (b[0] - a[0])] },
    { inside: (p) => p[1] >= BBOX.s, cross: (a, b) => [a[0] + (b[0] - a[0]) * (BBOX.s - a[1]) / (b[1] - a[1]), BBOX.s] },
    { inside: (p) => p[1] <= BBOX.n, cross: (a, b) => [a[0] + (b[0] - a[0]) * (BBOX.n - a[1]) / (b[1] - a[1]), BBOX.n] },
  ];
  let out = ring;
  for (const ed of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i], prv = input[(i - 1 + input.length) % input.length];
      const cin = ed.inside(cur), pin = ed.inside(prv);
      if (cin) {
        if (!pin) out.push(ed.cross(prv, cur));
        out.push(cur);
      } else if (pin) {
        out.push(ed.cross(prv, cur));
      }
    }
    if (!out.length) return [];
  }
  return out;
}

function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let far = i + 1, best = -1;
    const a = pts[i];
    for (let j = i + 2; j < pts.length; j++) {
      const b = pts[j], vx = b[0] - a[0], vy = b[1] - a[1];
      const len = Math.hypot(vx, vy) || 1;
      let d = 0;
      for (let k = i + 1; k < j; k++) {
        const p = pts[k];
        const dd = Math.abs(vy * (p[0] - a[0]) - vx * (p[1] - a[1])) / len;
        if (dd > d) d = dd;
      }
      if (d > best) { best = d; far = j; }
      if (best > tol * 3) break;
    }
    if (best > tol) { out.push(pts[far]); i = far; } else { i = pts.length - 1; }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const round = (p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
const area = (r) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(a / 2); };

let srcPts = 0;
const out = [];
for (const f of land.features) {
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  for (const poly of polys) {
    const ext = poly[0];
    srcPts += ext.length;
    const xs = ext.map((p) => p[0]), ys = ext.map((p) => p[1]);
    if (Math.max(...xs) < BBOX.w || Math.min(...xs) > BBOX.e || Math.max(...ys) < BBOX.s || Math.min(...ys) > BBOX.n) continue;
    const cropped = clipRing(ext);
    if (!cropped.length) continue;
    const simple = simplify(cropped.map(round), TOL);
    if (simple.length < 3) continue;
    if (area(simple) < 0.02) continue;   // 丢碎岛：缩小后只是脏点
    if (Math.abs(simple[0][0] - simple[simple.length - 1][0]) > 0.01 || Math.abs(simple[0][1] - simple[simple.length - 1][1]) > 0.01) {
      simple.push(simple[0]);              // 闭合
    }
    out.push(simple);
  }
}

mkdirSync('data/geo', { recursive: true });
writeFileSync('data/geo/base.json', JSON.stringify({
  v: 'geo1',
  source: 'Natural Earth 1:50m land（公有领域），仅陆地与海岸轮廓，不含任何现代国界',
  bbox: [BBOX.w, BBOX.s, BBOX.e, BBOX.n],
  land: out,
}), 'utf8');

console.log(`陆地环 ${out.length} / 点 ${srcPts} → ${out.reduce((a, r) => a + r.length, 0)} / ${Math.round(readFileSync('data/geo/base.json').length / 1024)} KB`);
