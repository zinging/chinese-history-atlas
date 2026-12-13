#!/usr/bin/env node
/**
 * 神话图鉴证据链闸门的负例测试。
 *
 * 做法：拿当前 artifacts.json 的副本，每次只改坏一处，再跑同一个闸门，
 * 要求它必须失败、且报出对应的那条话。避免“闸门写宽了，改坏了也不报”。
 *
 * 用法：npm run verify:myth-artifacts:negative
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const GATE = path.join(ROOT, "scripts", "verify-myth-artifact-provenance.mjs");
const SOURCE = path.join(ROOT, "data", "myth", "artifacts.json");
const TMP_DIR = path.join(os.tmpdir(), "dsh-myth-provenance-negative");

const base = JSON.parse(fs.readFileSync(SOURCE, "utf8"));
function clone() {
  return JSON.parse(JSON.stringify(base));
}
function pick(data, book, name) {
  return data.find((a) => a.book === book && a.name === name);
}

const cases = [
  {
    id: "quote-not-substring",
    message: "不是该章节 original 的连续子串",
    mutate(data) {
      pick(data, "山海经", "狌狌").sourceRef.quote = "有兽焉，其状如狐而九尾，其音如婴儿。";
    },
  },
  {
    id: "quote-with-ellipsis",
    message: "不得含省略号",
    mutate(data) {
      pick(data, "淮南子", "女娲补天").sourceRef.quote = "女娲炼五色石以补苍天…积芦灰以止淫水。";
    },
  },
  {
    id: "text-checked-without-quote",
    message: "必须提供可复核的 quote",
    mutate(data) {
      delete pick(data, "聊斋志异", "婴宁").sourceRef.quote;
    },
  },
  {
    id: "metadata-with-quote",
    message: "metadata-only 不得填写 quote",
    mutate(data) {
      pick(data, "西游记", "孙悟空").sourceRef.quote = "内育仙胞，一日迸裂，产一石卵。";
    },
  },
  {
    id: "wrong-chapter",
    message: "未包含章名首段",
    mutate(data) {
      pick(data, "山海经", "昆仑之丘").sourceRef.chapter = "北山经·精卫填海";
    },
  },
  {
    id: "note-with-basis-talk",
    message: "note 只写神兽/故事本身",
    mutate(data) {
      pick(data, "封神演义", "哪吒").note += "（非原书插图）";
    },
  },
  {
    id: "book-scope-without-gap-notice",
    message: "必须写明“站内未收/未定位”",
    mutate(data) {
      pick(data, "太平广记", "聂隐娘").imageBasis.note = "女侠跃檐、负剑而行，为后世武侠想象画法；非原书插图。";
    },
  },
  {
    id: "unlocked-edition-mismatch",
    message: "editionStatus=unlocked 时 edition 必须是“通行本”",
    mutate(data) {
      pick(data, "子不语", "骷髅报仇").sourceRef.edition = "中华书局，1982年";
    },
  },
  {
    id: "later-imagination-missing-word",
    message: "必须写明“后世”与“想象”",
    mutate(data) {
      pick(data, "阅微草堂笔记", "缢鬼").imageBasis.note = "青白面、吐舌徘徊，为志怪画法；站内未收《如是我闻》该则原文，非原书插图。";
    },
  },
  {
    id: "book-scope-text-checked",
    message: "book 级只能标 metadata-only",
    mutate(data) {
      pick(data, "聊斋志异", "狐女小翠").sourceRef.status = "text-checked";
    },
  },
  {
    id: "index-missing-flag",
    message: "必须标 chapterKind",
    mutate(data) {
      delete pick(data, "西游记", "猪八戒").sourceRef.chapterKind;
    },
  },
  {
    id: "index-text-checked",
    message: "篇目索引级只能标 metadata-only",
    mutate(data) {
      pick(data, "封神演义", "杨戬").sourceRef.status = "text-checked";
    },
  },
  {
    id: "full-chapter-as-index",
    message: "不得再标 chapterKind",
    mutate(data) {
      pick(data, "山海经", "应龙").sourceRef.chapterKind = "index";
    },
  },
];

fs.rmSync(TMP_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

let failed = 0;
for (const c of cases) {
  const data = clone();
  c.mutate(data);
  const file = path.join(TMP_DIR, `${c.id}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
  let output = "";
  let code = 0;
  try {
    output = execFileSync(process.execPath, [GATE], {
      env: { ...process.env, MYTH_ARTIFACTS_PATH: file },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    code = error.status || 1;
    output = `${error.stdout || ""}${error.stderr || ""}`;
  }
  if (code === 0) {
    failed += 1;
    console.error(`✗ ${c.id}: 闸门没有失败（应当报“${c.message}”）`);
  } else if (!output.includes(c.message)) {
    failed += 1;
    console.error(`✗ ${c.id}: 失败了，但没报出“${c.message}”`);
    console.error(output.split("\n").slice(0, 6).join("\n"));
  } else {
    console.log(`✓ ${c.id}`);
  }
}

fs.rmSync(TMP_DIR, { recursive: true, force: true });

if (failed) {
  console.error(`负例失败 ${failed}/${cases.length} 项`);
  process.exit(1);
}
console.log(`负例全部通过：${cases.length}/${cases.length} 项都能被闸门拦下`);
