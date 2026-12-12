// 验证器 v270: 游玩区预留还原 (v129 布局恢复)。
// 经过: v270 初版把「时间轴半透明」开启时的 viewTransform 预留改为 0 (游玩区铺满全画布),
//   用户反馈「不该调整为游玩区铺满全画布, 还原成给上下时间轴预留 111px/92px」→ 已还原。
//   半透明无效的真正根因与修复见 v271 (波形底/暗化层叠加过暗)。
// 运行: node verifier/v270/check.mjs
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }

const ec = fs.readFileSync(path.join(root, 'src/osu/playfieldView.ts'), 'utf8');
assert(/const GAP_TOP = 18, GAP_BOTTOM = 10/.test(ec), 'v270 固定间隔预留在共享视图模块');
assert(/r\.height - rt - rb/.test(ec) && /layout\?\.height \?\? 92/.test(ec) && /layout\?\.height \?\? 80/.test(ec), '可用高度扣除预留 (默认仍 111/92; v527 可配置)');
assert(/oy: rt \+ \(availH - PH \* scale\) \/ 2/.test(ec), '垂直位置从当前预留顶起算 (默认 111)');
assert(!/resTop|resBottom/.test(ec), 'v270 初版的变量化预留已移除');

if (failures) { console.error(`\nV270_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nV270_ALL_PASSED');
