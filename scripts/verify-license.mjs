#!/usr/bin/env node
/**
 * 许可与授权口径自检。
 *
 * 目标：根仓库与 npm 插件包必须表达同一套分层授权，且许可文件本身保持可执行、
 * 不把 CC BY-NC-SA 4.0 的官方条款改写成更严格的附加限制。
 * 用法：npm run verify:license
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PKG = path.join(ROOT, 'plugin-atlas');

let passed = 0;
const failures = [];

function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`PASS  ${name}`);
  } else {
    failures.push(name);
    console.error(`FAIL  ${name}${detail ? '  — ' + detail : ''}`);
  }
}

function read(rel, base = ROOT) {
  try { return fs.readFileSync(path.join(base, rel), 'utf8'); } catch { return ''; }
}
function exists(rel, base = ROOT) {
  return fs.existsSync(path.join(base, rel));
}

const REQUIRED_ROOT = [
  'LICENSE',
  'LICENSE-ASSETS',
  'LICENSE-CC-BY-NC-SA-4.0.txt',
  'NOTICE',
  'THIRD-PARTY-NOTICES.md',
  'COMMERCIAL-LICENSE.md',
];
const REQUIRED_PLUGIN = [
  'LICENSE',
  'LICENSE-ASSETS',
  'LICENSE-CC-BY-NC-SA-4.0.txt',
  'NOTICE',
  'COMMERCIAL-LICENSE.md',
];
const LICENSE_EXPR = 'MIT AND CC-BY-NC-SA-4.0';

// 1. 文件存在
for (const name of REQUIRED_ROOT) check(`根目录存在 ${name}`, exists(name));
check('插件包存在 NOTICE', exists('NOTICE', PKG));

// 2. LICENSE 保持 MIT 标准原文（范围说明移到 NOTICE）
const mit = read('LICENSE');
check('LICENSE 以「MIT License」开头', /^MIT License\r?\n/.test(mit));
check('LICENSE 含 MIT 授权与声明条款', mit.includes('Permission is hereby granted, free of charge') && mit.includes('THE SOFTWARE IS PROVIDED "AS IS"'));
check('LICENSE 不再混入范围说明或 CC 条款', !mit.includes('Scope / 适用范围') && !mit.includes('CC BY-NC-SA'));

// 3. CC BY-NC-SA 4.0 官方全文完整
const cc = read('LICENSE-CC-BY-NC-SA-4.0.txt');
check('CC 官方全文包含许可名称', cc.includes('Attribution-NonCommercial-ShareAlike 4.0 International'));
check('CC 官方全文含第 6 节与结尾', cc.includes('Section 6 -- Term and Termination.') && cc.includes('Creative Commons may be contacted at creativecommons.org.'));
check('CC 官方全文长度正常（> 18000 字符）', cc.length > 18000, `当前 ${cc.length}`);

// 4. LICENSE-ASSETS 只是范围说明，不加超官方条款的限制
const assets = read('LICENSE-ASSETS');
check('LICENSE-ASSETS 指向官方全文与中文参考', assets.includes('LICENSE-CC-BY-NC-SA-4.0.txt') && assets.includes('legalcode.zh-hans'));
check('LICENSE-ASSETS 声明自身不是许可正文', assets.includes('不是许可正文'));
check('LICENSE-ASSETS 明确官方文本优先且不增删权利义务', assets.includes('以官方文本为准') && assets.includes('不增加、也不减少'));
check('LICENSE-ASSETS 移除旧版一刀切禁止条款', !assets.includes('不得用于付费课程') && !assets.includes('带广告或订阅变现的站点与应用') && !assets.includes('企业内训与商业咨询交付。'));
check('LICENSE-ASSETS 说明 AI 辅助生成图像', assets.includes('AI 辅助生成'));
check('LICENSE-ASSETS 说明旧版本 MIT 不可撤回', assets.includes('不可撤回'));

// 5. NOTICE 覆盖完整路径表与第三方指向
const notice = read('NOTICE');
for (const [label, needle] of [
  ['许可文件表', '## 一、许可文件'],
  ['路径范围表', '## 二、按路径划分的授权范围'],
  ['代码目录', 'web/tools/**'],
  ['文档缺口补全', 'README.md'],
  ['技能说明归属', 'skills/**'],
  ['插件包分层', 'plugin-atlas/**'],
  ['Leaflet 位置', 'web/vendor/leaflet.js'],
  ['第三方文件', 'THIRD-PARTY-NOTICES.md'],
  ['商业授权文件', 'COMMERCIAL-LICENSE.md'],
  ['旧版本条款', '## 五、旧版本'],
]) {
  check(`NOTICE 含 ${label}`, notice.includes(needle));
}

// 6. 第三方声明：Leaflet BSD-2-Clause 全文与数据来源
const third = read('THIRD-PARTY-NOTICES.md');
check('第三方声明列出 Leaflet 1.9.4', third.includes('Leaflet 1.9.4'));
for (const p of ['web/vendor/leaflet.js', 'web/vendor/leaflet.css', 'web/guoxue/vendor/leaflet.js', 'web/guoxue/vendor/leaflet.css']) {
  check(`第三方声明列出 ${p}`, third.includes(p));
}
check('第三方声明含 BSD-2-Clause 完整条款', third.includes('BSD 2-Clause License') && third.includes('Redistributions of source code must retain') && third.includes('MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE') && third.includes('EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE'));
check('第三方声明列出高德瓦片与 Natural Earth', third.includes('高德地图') && third.includes('Natural Earth'));
check('仓库内 Leaflet 版本为 1.9.4', read('web/vendor/leaflet.js').includes('Leaflet 1.9.4'));

// 7. 商业授权说明
const commercial = read('COMMERCIAL-LICENSE.md');
check('商业授权说明不是自动许可或要约', commercial.includes('不是商业许可') && commercial.includes('不构成要约'));
check('商业授权说明要求书面许可', commercial.includes('书面协议') && commercial.includes('不构成授权'));
check('商业授权说明与代码 MIT 区分', commercial.includes('MIT') && commercial.includes('无需另行付费'));
check('商业授权说明含申请流程', commercial.includes('[商业授权申请]'));

// 8. 部署不忽略许可文件
const ignoreLines = read('.assetsignore').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
for (const name of ['LICENSE', 'LICENSE-ASSETS', 'NOTICE', 'LICENSE-CC-BY-NC-SA-4.0.txt', 'THIRD-PARTY-NOTICES.md', 'COMMERCIAL-LICENSE.md']) {
  check(`.assetsignore 不忽略 ${name}`, !ignoreLines.some(l => l.replace(/^\/+/, '') === name));
}

// 9. 根 package.json 口径
let rootPkg = null;
try { rootPkg = JSON.parse(read('package.json')); } catch { /* 下面失败 */ }
check('根 package.json license 为分层表达式', rootPkg && rootPkg.license === LICENSE_EXPR);
check('根 package.json 含 verify:license 脚本', rootPkg && rootPkg.scripts && rootPkg.scripts['verify:license'] === 'node scripts/verify-license.mjs');

// 10. 插件包口径与同步
let pluginPkg = null;
try { pluginPkg = JSON.parse(read('package.json', PKG)); } catch { /* 下面失败 */ }
check('插件 package.json license 为分层表达式', pluginPkg && pluginPkg.license === LICENSE_EXPR);
check('插件 package.json files 包含许可文件', pluginPkg && Array.isArray(pluginPkg.files) && REQUIRED_PLUGIN.every(f => pluginPkg.files.includes(f)));
check('插件 package.json files 包含 README 与 data', pluginPkg && pluginPkg.files.includes('README.md') && pluginPkg.files.includes('data'));
for (const name of ['LICENSE', 'LICENSE-ASSETS', 'LICENSE-CC-BY-NC-SA-4.0.txt', 'COMMERCIAL-LICENSE.md']) {
  let same = false;
  try { same = fs.readFileSync(path.join(ROOT, name)).equals(fs.readFileSync(path.join(PKG, name))); } catch { /* 失败 */ }
  check(`插件包内 ${name} 与根目录逐字节一致`, same);
}
const pluginNotice = read('NOTICE', PKG);
check('插件包 NOTICE 声明分层授权与数据范围', pluginNotice.includes('MIT AND CC-BY-NC-SA-4.0') && pluginNotice.includes('data/**/*.json') && pluginNotice.includes('CC BY-NC-SA 4.0'));
const pluginReadme = read('README.md', PKG);
check('插件 README 已改为分层授权说明', pluginReadme.includes('本包采用分层授权') && pluginReadme.includes('MIT AND CC-BY-NC-SA-4.0') && !pluginReadme.includes('MIT。站点数据'));

// 11. 根 README 中英文同步
for (const [file, needles] of [
  ['README.md', ['LICENSE-CC-BY-NC-SA-4.0.txt', 'THIRD-PARTY-NOTICES.md', 'COMMERCIAL-LICENSE.md', 'LICENSE-ASSETS', '分层授权']],
  ['README_EN.md', ['LICENSE-CC-BY-NC-SA-4.0.txt', 'THIRD-PARTY-NOTICES.md', 'COMMERCIAL-LICENSE.md', 'LICENSE-ASSETS', 'layered licensing']],
]) {
  const txt = read(file);
  for (const n of needles) check(`${file} 含 ${n}`, txt.includes(n));
}

console.log('');
if (failures.length) {
  console.error(`未通过：${failures.length} 项失败，${passed} 项通过`);
  process.exit(1);
}
console.log(`通过：${passed} 项许可与授权口径检查全部通过。`);
