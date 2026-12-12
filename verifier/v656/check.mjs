// v656: 阶段六低风险清理 — 研究代码归位、模板/死导出/未使用依赖删除。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}

console.log('== 研究代码与模板清理');
assert(fs.existsSync(path.join(root, 'verifier/research/bpmResearch.ts')), 'BPM 研究实现位于 verifier/research');
assert(fs.existsSync(path.join(root, 'verifier/research/bpmVariableVerifier.ts')), '变速验证实现位于 verifier/research');
for (const rel of ['src/osu/bpmResearch.ts', 'src/osu/bpmVariableVerifier.ts', 'src/pages/Home.tsx', 'src/hooks/use-mobile.ts', 'src/lib/utils.ts']) {
  assert(!fs.existsSync(path.join(root, rel)), `已移除 ${rel}`);
}
assert(!fs.existsSync(path.join(root, 'src/components/ui')), '无消费者 shadcn 模板目录已移除');

console.log('== 无引用生产导出清理');
const removedExports = [
  ['src/osu/store.ts', /export const PLAYBACK_RATES\b/, 'PLAYBACK_RATES'],
  ['src/osu/gridSnap.ts', /export const GRID_SPACING_(?:MIN|MAX)\b/, 'GRID_SPACING_MIN/MAX'],
  ['src/osu/hotkeys.ts', /export function getOverride\b/, 'getOverride'],
  ['src/osu/serverFs.ts', /export async function fetchServerFileTree\(/, 'fetchServerFileTree'],
  ['src/osu/library.ts', /export async function idbLibraryIndexDel\b/, 'idbLibraryIndexDel'],
  ['src/osu/library.ts', /export function countDifficulties\b/, 'countDifficulties'],
  ['src/osu/sliderPath.ts', /export function (?:insertSliderPoint|insertAnchorGroup)\b/, 'insertSliderPoint/insertAnchorGroup'],
  ['src/osu/skin.ts', /export function withAlpha\b/, 'withAlpha'],
];
for (const [rel, pattern, name] of removedExports) assert(!pattern.test(read(rel)), `${name} 不再留在生产代码`);
assert(read('verifier/v25/tests.ts').includes('function insertSliderPoint'), 'v25 旧插点行为样本由测试自持');
assert(read('verifier/v408/tests.ts').includes('function insertAnchorGroup'), 'v408 旧锚点插入行为样本由测试自持');

console.log('== 生产依赖收敛');
const pkg = JSON.parse(read('package.json'));
assert(Object.keys(pkg.dependencies).sort().join(',') === 'lucide-react,react,react-dom,react-router,signalsmith-stretch,zod', '仅保留六个有消费者的运行时包');
assert(!read('package-lock.json').includes('node_modules/@radix-ui/'), '锁文件不再包含 Radix 模板依赖');
assert(!read('package-lock.json').includes('node_modules/recharts'), '锁文件不再包含 recharts');

console.log(failures ? `\nVERIFIER_V656_FAILED (${failures})` : '\nVERIFIER_V656_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
