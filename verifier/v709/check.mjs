// v709: 测试游玩判定与 lazer 对齐 — Relax 12ms 触发、slider tick/tail 权重与准确率、标准分、跟随区滞回
// 运行: npm run build 后 node verifier/v709/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== A: 本地 lazer 关键常量');
{
  const relax = read('../../osu/osu.Game.Rulesets.Osu/Mods/OsuModRelax.cs');
  const tick = read('../../osu/osu.Game.Rulesets.Osu/Judgements/SliderTickJudgement.cs');
  const judgement = read('../../osu/osu.Game/Rulesets/Judgements/Judgement.cs');
  assert(/RELAX_LENIENCY = 12/.test(relax), 'lazer OsuModRelax.RELAX_LENIENCY = 12');
  assert(/SliderTickJudgement[\s\S]*?MaxResult => HitResult\.LargeTickHit/.test(tick), 'lazer SliderTickJudgement.MaxResult = LargeTickHit');
  assert(/case HitResult\.SliderTailHit:\s*\n\s*return HitResult\.IgnoreMiss;/.test(judgement), 'lazer SliderTail 漏判 MinResult = IgnoreMiss');
}

console.log('== B: 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 709, `package: osuMapEditorBuild ≥ 709 (实际 ${pkg.osuMapEditorBuild})`);
  const judge = read('src/osu/gameplay/judgement.ts');
  assert(/export const RELAX_LENIENCY = 12/.test(judge), 'judgement: RELAX_LENIENCY = 12');
  assert(/largeTickHit: 30, largeTickMiss: 0/.test(judge) && /sliderTailHit: 150, sliderTailMiss: 0/.test(judge),
    'judgement: LargeTickHit 30 / SliderTailHit 150');
  assert(/sliderTailHit: 0\.05, sliderTailMiss: 0/.test(judge), 'judgement: tail miss 血量 0 (IgnoreMiss)');
  assert(/largeTickHit: true, largeTickMiss: true/.test(judge), 'judgement: LargeTick 影响 combo');
  assert(/500_000 \* acc \* comboProgress/.test(judge) && /Math\.pow\(acc, 5\) \* accuracyProgress/.test(judge) && /this\.bonusPortion/.test(judge),
    'judgement: lazer ComputeTotalScore 公式 (半分 combo + 半分 acc^5 + bonus)');
  assert(/applySpinTick[\s\S]{0,160}this\.bonusPortion \+=/.test(judge) && !/applySpinTick[\s\S]{0,160}this\.baseScore/.test(judge),
    'judgement: 转盘圈 tick 只进 bonusPortion (不进准确率)');
  assert(/setMaximums\(m: ScoreMaximums\)/.test(judge) && /maximumComboPortion/.test(judge) && /maximumAccuracyJudgements/.test(judge),
    'judgement: 会话满分统计 (maximumComboPortion / maximumAccuracyJudgements)');

  const sess = read('src/osu/gameplay/testPlaySession.ts');
  assert(/if \(relax\) this\.relaxHit\(time, cursor\)/.test(sess) && /if \(delta < -RELAX_LENIENCY\) continue;/.test(sess),
    'session: Relax 只在 StartTime - 12ms 之后自动击打');
  assert(/t\.n\.kind === 'tick'\) this\.score\.apply\(hit \? 'largeTickHit' : 'largeTickMiss'\)/.test(sess),
    'session: slider tick 使用 LargeTickHit/LargeTickMiss');
  assert(/const limit = \(rt\.tracking \|\| rt\.rearm\) \? this\.radius \* 2\.4 : this\.radius;/.test(sess),
    'session: 跟随区滞回 (跟踪 2.4r / 重新开始 1r)');
  assert(/private buildScoreMaximums\(\)/.test(sess) && /this\.score\.setMaximums\(this\.buildScoreMaximums\(\)\)/.test(sess),
    'session: 构造时预统计整图满分');
  assert(/private relaxHit\(time: number, p: Vec2\)/.test(sess) && /this\.hit\(time, p\); \/\/ 触发一次自动按键/.test(sess),
    'session: Relax 触发一次真实按键判定');
  const ov = read('src/components/TestPlayOverlay.tsx');
  assert(/__tpw\.__tpScore = session\.score/.test(ov) && /__tpw\.__tpScore = undefined/.test(ov),
    'overlay: __tpScore 探针设置与清理');
  assert(/skin\.scorebarBg && skin\.scorebarColour && skin\.scorebarBg\.width > 1/.test(ov),
    'overlay: 1×1 占位血条贴图回退程序化色条');
  assert(/__tpScore\?:/.test(read('src/osu/diagnostics.ts')), 'diagnostics: __tpScore 字段声明');
}

console.log('== C: 数值测试');
{
  const result = buildSync({
    entryPoints: [path.join(root, 'verifier/v709/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  const code = result.outputFiles[0].text;
  await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
}

console.log('== D: 真实 Electron — AT (RX+AP) 自动游玩，准确率应 100%');
{
  const tmpRoot = path.resolve(root, '..', '..', 'tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const songs = fs.mkdtempSync(path.join(tmpRoot, 'v709-songs-'));
  // 6 秒 44.1kHz 单声道 16bit 静音 WAV — 提供音频时钟
  {
    const rate = 44100, seconds = 6, dataSize = rate * seconds * 2;
    const wav = Buffer.alloc(44 + dataSize);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + dataSize, 4); wav.write('WAVE', 8);
    wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write('data', 36); wav.writeUInt32LE(dataSize, 40);
    fs.writeFileSync(path.join(songs, 'audio.wav'), wav);
  }
  const mapText = ({ title, set, objects }) => [
    'osu file format v14', '', '[General]', 'AudioFilename: audio.wav', 'AudioLeadIn: 0', 'PreviewTime: -1',
    'Countdown: 0', 'SampleSet: Normal', 'StackLeniency: 0.7', 'Mode: 0', 'LetterboxInBreaks: 0', 'WidescreenStoryboard: 1', '',
    '[Metadata]', `Title:${title}`, `TitleUnicode:${title}`, 'Artist:Relax', 'ArtistUnicode:Relax', 'Creator:Tester',
    `Version:Easy`, `BeatmapID:${set}`, `BeatmapSetID:${set}`, '', '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4',
    'OverallDifficulty:0', 'ApproachRate:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
    '[TimingPoints]', '0,500,4,1,0,100,1,0', '', '[Events]', '', '[HitObjects]', ...objects,
  ].join('\n') + '\n';
  const circleDir = '10 Relax Circle Test', circleFile = 'Relax - Circle Test (Tester) [Easy].osu';
  const sliderDir = '20 Relax Slider Test', sliderFile = 'Relax - Slider Test (Tester) [Easy].osu';
  fs.mkdirSync(path.join(songs, circleDir)); fs.mkdirSync(path.join(songs, sliderDir));
  // 每个歌曲目录都要有 AudioFilename 指向的文件, 否则加载会弹原生“缺少音频”提示阻塞 CDP
  fs.copyFileSync(path.join(songs, 'audio.wav'), path.join(songs, circleDir, 'audio.wav'));
  fs.copyFileSync(path.join(songs, 'audio.wav'), path.join(songs, sliderDir, 'audio.wav'));
  // OD0: great 窗口 79.5ms, RELAX 在 -12ms 触发 → 渲染帧抖动远小于 67ms 仍稳定 great; 旧实现会在 -199.5ms 判 meh(50)
  const circles = [1000, 1400, 1800, 2200, 2600].map((t, i) => `${i % 2 ? 320 : 180},${i % 2 ? 260 : 120},${t},1,0,0:0:0:0:`);
  fs.writeFileSync(path.join(songs, circleDir, circleFile), mapText({ title: 'Relax Circle Test', set: 7091, objects: circles }));
  const sliderObjects = [
    '100,100,1000,2,0,L|300:100,1,200', // 滑条格式: x,y,time,type,hitSound,曲线,slides,length (无 circle 的 hitSample 段)
    '320,260,2500,1,0,0:0:0:0:',
    '180,120,2900,1,0,0:0:0:0:',
  ];
  fs.writeFileSync(path.join(songs, sliderDir, sliderFile), mapText({ title: 'Relax Slider Test', set: 7092, objects: sliderObjects }));

  const PORT = 9709;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT, {
    settingsPatch: { songsDir: songs, recents: [] },
  });
  let ws;
  const errors = [];
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) {
      try {
        const ts = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
        target = ts.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url));
      } catch { /* not ready */ }
      if (!target) await sleep(500);
    }
    if (!target) throw new Error('找不到 Electron 页面目标');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0;
    const pending = new Map();
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 800));
    };
    const send = (method, params = {}) => new Promise(resolve => {
      const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    const waitFor = async (expression, timeoutMs = 30000) => {
      const end = Date.now() + timeoutMs;
      let last;
      while (Date.now() < end) {
        try { last = await evalJs(expression); if (last) return last; } catch { /* reload context */ }
        await sleep(120);
      }
      throw new Error('等待超时: ' + expression + ' last=' + JSON.stringify(last));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.bringToFront');
    await normalizeEnv(evalJs);
    await waitFor(`!document.querySelector('[data-dialog="song-library"]')`);

    const readScore = () => evalJs(`(() => {
      const s = window.__tpScore;
      if (!s) return null;
      return { aj: s.accuracyJudgements, mj: s.maximumAccuracyJudgements, base: s.baseScore, max: s.maxBaseScore,
        acc: s.accuracy, score: s.score, combo: s.combo, bonus: s.bonusPortion, counts: { ...s.counts } };
    })()`);

    async function playCase({ folder, file, title, expectJudgements, expectGreat, expectMaxBase }) {
      await evalJs(`window.__osuMenuCmd({ type: 'open', folderRel: ${JSON.stringify(folder)}, file: ${JSON.stringify(file)} }).then(() => true)`);
      await waitFor(`window.__osuStore?.beatmap?.metadata?.title === ${JSON.stringify(title)}`, 20000);
      await waitFor(`!!(window.__osuStore.audioBuffer || window.__osuStore.audio)`, 15000);
      await sleep(600);
      await evalJs(`(() => { localStorage.setItem('osu-editor:testplay-mods', '["AT"]'); const s = window.__osuStore; s.pause(); s.seek(0); return true; })()`);
      await evalJs(`document.querySelector('[data-testplay-btn]').click()`);
      await waitFor(`!!document.querySelector('[data-testid="testplay-overlay"]') && !!window.__tpScore`, 10000);
      let st = null;
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        st = await readScore();
        if (st && st.aj >= expectJudgements) break;
        await sleep(60);
      }
      assert(!!st, `${title}: 读到计分器状态`);
      if (!st) throw new Error(`${title}: __tpScore 为空`);
      assert(st.aj === expectJudgements && st.mj === expectJudgements,
        `${title}: 判定总数 ${expectJudgements} (实际 ${st.aj}/${st.mj})`);
      assert(st.acc === 1 && st.base === expectMaxBase && st.max === expectMaxBase,
        `${title}: AT 自动游玩准确率 100% (base ${st.base}/${st.max})`);
      assert(st.counts.great === expectGreat && st.counts.ok === 0 && st.counts.meh === 0 && st.counts.miss === 0,
        `${title}: 全部 great, 无 100/50/Miss (${JSON.stringify(st.counts)})`);
      assert(st.score === 1_000_000 && st.bonus === 0,
        `${title}: 全 great + 满 combo → lazer 标准分 1,000,000 (实际 ${st.score}, bonus ${st.bonus})`);
      await evalJs(`(() => { const b = document.querySelector('[data-testid="testplay-exit"]'); if (b) b.click(); return true; })()`);
      await waitFor(`!document.querySelector('[data-testid="testplay-overlay"]')`, 8000);
      await waitFor(`!window.__tpScore`, 5000);
    }

    console.log('-- 无滑条: 5 个 circle (旧实现 Relax 会在 meh 边缘判 50 → acc 16.67%)');
    await playCase({ folder: circleDir, file: circleFile, title: 'Relax Circle Test', expectJudgements: 5, expectGreat: 5, expectMaxBase: 1500 });

    console.log('-- 滑条: 头 + 1 tick + 尾 + 2 circle (tick 30 / tail 150 计入准确率)');
    await playCase({ folder: sliderDir, file: sliderFile, title: 'Relax Slider Test', expectJudgements: 5, expectGreat: 3, expectMaxBase: 1080 });

    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V709_FAILED: ${failures} 处失败` : '\nVERIFIER_V709_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
