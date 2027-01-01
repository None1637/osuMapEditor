// v734: Timing Lab — 恒速模式 + 书签区间切片分析 + 任务缓存(关闭后继续/重开恢复) + 候选红线预览节拍器
// 运行: npm run build 后 node verifier/v734/check.mjs
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { normalizeTimingOptions, normalizeTimingRange } from '../../server/timingCore.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

console.log('== A) 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild === 734, `package: 0.1.4 + osuMapEditorBuild 734 (实际 ${pkg.osuMapEditorBuild})`);
  const client = read('src/osu/timingClient.ts');
  assert(/mode: 'refine' \| 'auto' \| 'constant'/.test(client) && /range\?: \{ startMs: number; endMs: number \} \| null/.test(client),
    'timingClient: 恒速模式 + 分析区间请求字段');
  const core = read('server/timingCore.mjs');
  assert(/export function normalizeTimingRange/.test(core) && /input\.mode === 'constant' \? 'constant'/.test(core),
    'timingCore: 区间归一化 + 接受 constant 模式');
  assert(/const rangeKey = range \?/.test(core) && /audioKey = createHash\('sha1'\)\.update\(`\$\{path\.resolve\(audioPath\)\}\|\$\{stat\.size\}\|\$\{stat\.mtimeMs\}\$\{rangeKey\}`\)/.test(core),
    'timingCore: 音频/特征/激活缓存目录按书签区间区分');
  assert(/range,\s*\n\s*options:/.test(core) && /scale|range/.test(core), 'timingCore: job 携带 range 给 Python worker');
  const audio = read('python_timing/osu_timing/audio.py');
  assert(/def slice_audio_to_wav\(/.test(audio) && /decode_mono\(audio_path, sample_rate, ffmpeg\)/.test(audio) && /wave\.open/.test(audio),
    'Python audio: 解码一次后按 [start,end) 写出单声道 WAV 切片');
  const worker = read('python_timing/osu_timing/worker.py');
  assert(/from \.audio import slice_audio_to_wav/.test(worker) && /range_obj = job\.get\("range"\)/.test(worker)
    && /slice_audio_to_wav\(audio, start_ms, end_ms, slice_path/.test(worker),
    'Python worker: range → 切片音频后再送 Beat This!/特征/拟合');
  assert(/elif mode == "constant"|if mode == "constant"/.test(worker) && /estimate_constant_tempo\(obs, min_bpm=min_bpm, max_bpm=max_bpm\)/.test(worker)
    && /line\.offset_ms = int\(round\(line\.offset_ms \+ start_ms\)\)/.test(worker),
    'Python worker: 恒速模式只调恒速估计, 区间结果偏移恢复为全曲绝对时间');
  assert(/inside = \[r for r in seed_abs if start_ms <= r\.offset_ms < end_ms\]/.test(worker) && /seed = \[RedLine\(int\(round\(r\.offset_ms - start_ms\)\), r\.bpm, "osu-seed"\)/.test(worker),
    'Python worker: 细化种子按区间过滤并转换到切片时间轴');
  const seg = read('python_timing/osu_timing/segment.py');
  assert(/def estimate_constant_tempo\(/.test(seg) && /if strict is not None:[\s\S]{0,40}return strict/.test(seg)
    && /constant-tempo fit only/.test(seg) && /score = m\["rms_ms"\] \+ 0\.25/.test(seg),
    'Python segment: estimate_constant_tempo 先严格恒速判定, 失败时仍返回最佳单 BPM 并标注需复核');
  const dlg = read('src/components/BpmDetectDialog.tsx');
  assert(/data-testid="timing-mode-constant"/.test(dlg) && /onClick=\{\(\) => setOptions\(o => \(\{ \.\.\.o, mode: 'constant' \}\)\)\}/.test(dlg),
    'Timing Lab UI: 恒速模式按钮');
  assert(/disabled=\{options\.mode === 'constant'\}/.test(dlg), '恒速模式禁用补线倾向 (无变速补线)');
  assert(dlg.includes('data-testid="timing-mode-constant"') && dlg.includes('data-testid="timing-run"')
    && dlg.includes('disabled={!boundsValid}') && !dlg.includes("disabled={phase === 'running'"),
    '运行中仍可切换恒速/自动/细化并点击 Analyze 重新开始, 不必等长时间分析结束');
  assert(!dlg.includes('setMetronomePreview') && !dlg.includes('lab_metronome') && !dlg.includes('timing-metronome'),
    'Timing Lab: 不在顶部放节拍器按钮/候选预览; 节拍器移到 Timing 页面');
  assert(/range: range \?\? null/.test(dlg) && /const scopeStart = range \? Math\.max\(0, range\.startMs\) : 0/.test(dlg)
    && /return \{ start: scopeStart, end: scopeEnd \}/.test(dlg),
    'Timing Lab UI: 请求携带书签区间, 图表默认视野限定在区间');
  assert(/const labJobs = new Map<string, LabJob>\(\)/.test(dlg) && /runTimingAnalysis\(request/.test(dlg)
    && /const existing = runNonce > 1 \? undefined : labJobs\.get\(key\)/.test(dlg) && /current\.listeners\.add\(listener\)/.test(dlg)
    && /if \(job && onProgress\) job\.listeners\.delete\(onProgress\)/.test(dlg),
    'Timing Lab UI: 任务模块级缓存, 关闭只移除监听不取消任务, 重开同一请求恢复进度/结果');
  assert(/useState<Phase>\('idle'\)/.test(dlg) && /if \(runNonce === 0\) return/.test(dlg) && /data-testid="bpm-detect-idle"/.test(dlg),
    'Timing Lab UI: 打开窗口不自动扫描 — 先选模式, 手动点击 Analyze 才创建任务');
  assert(!/new AbortController\(\)/.test(dlg), 'Timing Lab UI: 关闭对话框不再 abort 正在运行的 Python 分析');
  const panel = read('src/components/TimingPanel.tsx');
  assert(/import \{ MetronomeDisplay \} from '\.\/MetronomeDisplay'/.test(panel) && /<MetronomeDisplay \/>/.test(panel),
    'TimingPanel: lazer 风格节拍器放在 Timing 页面右侧, 不在 Timing Lab 顶部');
  const met = read('src/components/MetronomeDisplay.tsx');
  assert(/const SWING_ANGLE = 27\.5/.test(met) && /cubic-bezier\(0\.455, 0\.03, 0\.515, 0\.955\)/.test(met)
    && /cubic-bezier\(0\.23, 1, 0\.32, 1\)/.test(met) && /delay: 350/.test(met) && /duration: 1000/.test(met),
    'MetronomeDisplay: lazer 的 ±27.5° 摆动 / InOutQuad / 暂停延迟 350ms + 1000ms OutQuint 回中');
  assert(/\(bpm - 30\) \/ 480/.test(met) && /0\.1 \+ \(0\.83 - 0\.1\) \* bpmRatio/.test(met),
    'MetronomeDisplay: 重物位置按 lazer (BPM-30)/480 映射到 0.1..0.83');
  assert(/effectivePointAt\(bm\.timingPoints, store\.currentTime, true\)/.test(met) && /beatIndex % 2 === 0 \? SWING_ANGLE : -SWING_ANGLE/.test(met)
    && /store\.toggleMetronome\(\)/.test(met) && /data-testid="timing-metronome-pendulum"/.test(met) && /data-testid="timing-metronome-bpm"/.test(met),
    'MetronomeDisplay: 当前红线拍长驱动交替摆动, 摆锤/BPM 显示与节拍声开关');
  const storeSrc = read('src/osu/store.ts');
  assert(/private rebuildMetronomeBeats\(\)/.test(storeSrc) && /this\.metroBeats = metronomeBeats\(bm\.timingPoints, this\.songLength\(\)\)/.test(storeSrc)
    && !/setMetronomePreview/.test(storeSrc) && !/metroPreview/.test(storeSrc),
    'store: 节拍器拍点表只来自当前谱面红线 (移除候选预览覆盖)');
  const te = read('src/osu/timingEdit.ts');
  assert(/export function metronomeBeats\(/.test(te), 'timingEdit: metronomeBeats 保留');
  const zh = read('src/i18n/dicts/zh-CN/timing.ts');
  for (const key of ['lab_constant', 'lab_constant_title', 'lab_stage_constant', 'lab_run_constant', 'lab_warn_constant', 'lab_idle_title', 'lab_idle_detail', 'metronome_title', 'metronome_toggle_title', 'metronome_on', 'metronome_off', 'metronome_hint']) {
    assert(zh.includes(`'timing.${key}':`), `zh-CN: timing.${key}`);
  }
}

console.log('== B) Node 纯函数: 模式与区间归一化');
{
  assert(normalizeTimingOptions({ mode: 'constant' }).mode === 'constant', 'normalizeTimingOptions 接受 constant');
  assert(normalizeTimingOptions({ mode: 'auto' }).mode === 'auto' && normalizeTimingOptions({ mode: 'drop-table' }).mode === 'refine',
    'auto 保留; 未知模式仍回退 refine');
  assert(JSON.stringify(normalizeTimingRange({ startMs: 1000.4, endMs: 5000.6 })) === JSON.stringify({ startMs: 1000, endMs: 5001 }),
    'normalizeTimingRange 取整有效区间');
  assert(normalizeTimingRange({ startMs: 5000, endMs: 1000 }) === null && normalizeTimingRange({ startMs: 1000, endMs: 1200 }) === null
    && normalizeTimingRange(null) === null && normalizeTimingRange(undefined) === null,
    '无效/过短/缺失区间返回 null');
}

console.log('== C) Python: 恒速拟合 + 音频区间切片');
{
  const candidates = [['py', ['-3']], ['python', []], ['python3', []]];
  let py = null;
  for (const [cmd, args] of candidates) {
    const r = spawnSync(cmd, [...args, '-c', 'import numpy, scipy'], { encoding: 'utf8', windowsHide: true });
    if (r.status === 0) { py = [cmd, args]; break; }
  }
  if (!py) { failures++; console.error('  FAIL: 找不到带 numpy/scipy 的 Python 3'); }
  else {
    const r = spawnSync(py[0], [...py[1], path.join(root, 'verifier/v734/tests.py')], { cwd: root, encoding: 'utf8', windowsHide: true });
    const out = `${r.stdout || ''}${r.stderr || ''}`;
    for (const line of out.split(/\r?\n/).filter(l => l.includes('ok:') || l.includes('FAIL') || l.includes('V734_PY_TESTS'))) console.log(line.trim());
    assert(r.status === 0 && out.includes('V734_PY_TESTS_PASSED'), 'Python 纯函数测试通过');
  }
}

console.log(failures ? `\nVERIFIER_V734_FAILED: ${failures} 处失败` : '\nVERIFIER_V734_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
