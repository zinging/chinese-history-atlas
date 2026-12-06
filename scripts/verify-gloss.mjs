#!/usr/bin/env node
/**
 * 名篇精读译文闸门（2026-12）。
 *
 * 目标不是判断“文言原文”，而是防止译文退回到半文半白：
 * 1. 每个名篇章节必须有译文，且不能直接复制原文；
 * 2. 译文长度不得明显少于原文（节选译文至少保留原文六成信息量）；
 * 3. 译文里不得再出现未解释的高风险文言短语（例如「三尺微命」「一介书生」）。
 *
 * 用法：npm run verify:gloss
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');

// 这些词不是“不能出现”的普通词，而是用户明确指出的“译文里原样保留文言”的高风险残留。
// 专名、地名、篇名不在此列；出现时必须已经被解释成白话。
const CLASSICAL_RESIDUE = [
  '三尺微命', '一介书生', '请缨', '弱冠', '投笔', '簪笏', '奉晨昏',
  '谢家宝树', '孟氏芳邻', '鲤对', '捧袂', '喜托龙门', '杨意不逢',
  '抚凌云', '钟期既遇', '奏流水', '潘江', '陆海', '鄙怀', '短引',
  '四韵', '云尔', '时运不齐', '命途多舛', '白首之心', '青云之志',
  '涸辙', '扶摇', '东隅', '桑榆', '孟尝君', '阮籍猖狂', '穷途之哭',
  '盛筵难再', '丘墟', '伟饯', '群公', '恭疏', '妃嫔媵嫱', '辇车',
  '绿云扰扰', '椒兰', '独夫', '戍卒', '族灭', '钩心斗角',
  '谋臣渊深', '僭称一时', '伪定一时', '庶竭驽钝', '攘除奸凶', '临表涕零',
  '天人共诛', '天下相灭', '颁下明诏', '昭示节俭', '盘曲郁结',
  '高峻险峭', '峰峦参差', '山势交错', '直插青云', '礼数淡薄',
  '道义凋敝', '心为形役', '远道的人想不得', '所谓伊人',
  '素月分来清辉', '稳泛沧浪', '天道幽微', '形体枯槁', '自宽解',
  '上下天光', '郁郁青青', '静影沉璧',
  // 2026-12 第二轮：把「只改标点、不译词义」的残留也纳入闸门
  '为上', '为次', '次之', '四者', '九者', '方九里', '每边三门',
  '测景所', '围圆', '宁干勿湿', '善哉善哉', '皇天后土',
  '不亦', '何以', '是以', '若夫', '至若', '嗟乎', '呜呼',
  '同是天涯沦落人', '相逢何必曾相识', '大珠小珠落玉盘', '嘈嘈切切错杂弹',
  '大江东去', '乱石穿空', '惊涛拍岸', '卷起千堆雪', '樯橹灰飞烟灭',
  '人生如梦', '一尊还酹江月', '无可奈何花落去', '似曾相识燕归来',
  '月满西楼', '花自飘零水自流', '小桥流水人家', '古道西风瘦马',
  '断肠人在天涯', '金戈铁马', '气吞万里如虎', '廉颇老矣',
  '六朝旧事随流水', '春风十里', '三秋桂子', '十里荷花',
  '乌衣巷口夕阳斜', '滚滚长江东逝水', '浪花淘尽英雄', '是非成败转头空',
  '古今多少事都付笑谈中', '杜鹃声里斜阳暮', '秋声宫里吴王沉醉',
  '人有悲欢离合', '月有阴晴圆缺', '但愿人长久', '千里共婵娟',
  '天苍苍', '野茫茫', '风吹草低见牛羊', '血染浔阳江口', '心在山东身在吴',
];

const CLASSICAL_PATTERNS = [
  { re: /[矣焉哉兮]/, label: '文言句末助词（矣/焉/哉/兮）' },
  { re: /(^|[，。；：！？、\s])(若夫|至若|嗟乎|呜呼|是以|何以|不亦)(?=[，。；：！？、\s]|$)/, label: '文言发语词或固定句式' },
];

const SCROLL_MIN = 360;
const errors = [];
let books = 0;
let chapters = 0;
let glossChars = 0;
let longChapters = 0;
let fullChapters = 0;

const norm = (s) => String(s || '').replace(/\s+/g, '');

for (const sect of fs.readdirSync(DATA).sort()) {
  const dir = path.join(DATA, sect, 'books');
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    books += 1;
    const book = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    for (const c of book.chapters || []) {
      chapters += 1;
      const title = c.title || '';
      const original = String(c.original || '');
      const gloss = String(c.gloss || '');
      glossChars += gloss.length;
      if (!gloss.trim()) {
        errors.push(`${sect}/${file} / ${title}: 缺少译文`);
        continue;
      }
      if (norm(gloss) === norm(original)) {
        errors.push(`${sect}/${file} / ${title}: 译文与原文完全相同`);
      }
      if (original.length > 60 && gloss.length < original.length * 0.6) {
        errors.push(`${sect}/${file} / ${title}: 译文过短（${gloss.length}/${original.length}）`);
      }
      if (original.length > SCROLL_MIN || gloss.length > SCROLL_MIN) longChapters += 1;
      if (/全篇/.test(title)) fullChapters += 1;
      for (const term of CLASSICAL_RESIDUE) {
        if (gloss.includes(term)) {
          errors.push(`${sect}/${file} / ${title}: 译文仍保留文言短语「${term}」`);
        }
      }
      for (const { re, label } of CLASSICAL_PATTERNS) {
        const hit = gloss.match(re);
        if (hit) {
          errors.push(`${sect}/${file} / ${title}: 译文仍保留${label}「${hit[0]}」`);
        }
      }
    }
  }
}

if (errors.length) {
  console.error(`名篇译文校验失败：${errors.length} 项`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

console.log(`名篇译文校验通过：${books} 本、${chapters} 章、${glossChars} 字译文、${longChapters} 个长章、${fullChapters} 个全篇章节。`);
console.log(`规则：每章有译文；译文不少于原文六成；${CLASSICAL_RESIDUE.length} 个高风险文言短语零残留。`);
