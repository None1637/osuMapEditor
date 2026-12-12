// v647: BeatmapDocument 纯数据行为 — 深拷贝、rawSections、历史上限和 redo 清理保持原口径。
import { BeatmapDocument, HISTORY_LIMIT, deepCopy } from '../../src/osu/beatmapDocument';
import type { Beatmap } from '../../src/osu/parser';

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const makeMap = (n: number): Beatmap => ({
  hitObjects: [{ id: n, type: 'slider', x: n, y: 100, time: 1000, curveType: 'L', curvePoints: [{ x: n + 50, y: 100 }], length: 50 }],
  timingPoints: [{ time: 0, beatLength: n || 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 }],
  difficulty: { hp: 5, cs: 4, od: 8, ar: 9, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: { distanceSpacing: 1, beatDivisor: 4, gridSize: 4, timelineZoom: 1, bookmarks: [n] },
  general: { audioFilename: 'a.mp3' }, metadata: { title: `map-${n}` },
} as unknown as Beatmap);

ok(deepCopy(undefined) === undefined, 'deepCopy(undefined) 保持 v344/v517 防御');
const nonFinite = deepCopy({ nan: NaN, inf: Infinity });
ok(Number.isNaN(nonFinite.nan) && nonFinite.inf === Infinity, 'structuredClone 保留 NaN/Infinity');

const doc = new BeatmapDocument();
const bm = makeMap(1);
const snap = doc.snapshot(bm);
ok(snap.rawSections && Object.keys(snap.rawSections).length === 0, 'rawSections 缺省时快照为空对象');
(snap.hitObjects[0].curvePoints ?? [])[0].x = 999;
ok(bm.hitObjects[0].curvePoints?.[0].x === 51, '快照控制点与原谱面完全隔离');

snap.rawSections = { Events: ['2,1000,2000'] };
const originalRef = bm;
doc.restore(bm, snap);
ok(bm === originalRef, 'restore 保持 Beatmap 对象引用');
ok(bm.hitObjects !== snap.hitObjects && bm.hitObjects[0].curvePoints !== snap.hitObjects[0].curvePoints, 'restore 再次深拷贝，不与快照共享可变对象');
ok(bm.rawSections?.Events[0] === '2,1000,2000' && bm.editor.bookmarks[0] === 1, '六段数据和 rawSections 完整恢复');

const history = new BeatmapDocument();
for (let i = 0; i < HISTORY_LIMIT + 5; i++) history.pushSnapshot(makeMap(i + 1));
ok(history.undoStack.length === HISTORY_LIMIT, `历史上限保持 ${HISTORY_LIMIT}`);
ok(history.undoStack[0].metadata.title === 'map-6', '超上限丢弃最旧快照，顺序不变');
history.redoStack = [history.snapshot(makeMap(999))];
history.pushSnapshot(makeMap(1000));
ok(history.redoStack.length === 0, '新编辑清空 redo 历史');

if (failures) throw new Error(`TESTS_V647_FAILED: ${failures}`);
console.log('TESTS_V647_ALL_PASSED');
