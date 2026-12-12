// v646: 统一编辑命令层行为 — 门控、参数和副作用不随快捷键/菜单/侧栏入口改变。
import { executeEditorCommand, isEditorCommandId, type EditorCommandStore } from '../../src/osu/editorCommands';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const tp = (time: number): TimingPoint => ({ time, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 });
const obj = (id: number, type: HitObject['type'] = 'circle', extra: Partial<HitObject> = {}): HitObject => ({
  id, type, x: id * 50, y: 100, time: id * 1000, hitSound: 0, ...extra,
});
const bm = (objects: HitObject[]): Beatmap => ({
  hitObjects: objects, timingPoints: [tp(0)],
  editor: { beatDivisor: 4, distanceSpacing: 1, gridSize: 4, timelineZoom: 1, bookmarks: [] },
} as unknown as Beatmap);

function mock(objects: HitObject[] = [obj(1), obj(2)]) {
  const calls: [string, ...unknown[]][] = [];
  const record = (name: string) => (...args: unknown[]) => { calls.push([name, ...args]); };
  const s = {
    beatmap: bm(objects), selected: new Set<number>(), currentTime: 2345, beatSnap: 4,
    undo: record('undo'), redo: record('redo'), cut: record('cut'), copy: record('copy'), paste: record('paste'),
    selectAllObjects: record('selectAllObjects'), openConversion: record('openConversion'), reverseSelected: record('reverseSelected'),
    openTransformDialog: record('openTransformDialog'), clearHitSounds: record('clearHitSounds'),
    resetComboFlags: record('resetComboFlags'), resetBreaks: record('resetBreaks'), nudgeSelectedBySnap: record('nudgeSelectedBySnap'),
    addBookmark: record('addBookmark'), removeBookmarkNear: record('removeBookmarkNear'),
    timingAddPoint: record('timingAddPoint'), timingDeleteCurrent: record('timingDeleteCurrent'),
    applyConversion: record('applyConversion'), convertAllBSplineSliders: record('convertAllBSplineSliders'),
    convertAllBezierSlidersToB4: record('convertAllBezierSlidersToB4'),
  } as unknown as EditorCommandStore;
  return { s, calls };
}
const names = (calls: [string, ...unknown[]][]) => calls.map(c => c[0]);

ok(isEditorCommandId('duplicate') && isEditorCommandId('compose-unknown') === false && isEditorCommandId('flip-h') === false,
  '命令注册仅包含已统一的共享命令；单锚点变换仍留在原入口');

{
  const { s, calls } = mock();
  executeEditorCommand('duplicate', s);
  ok(calls.length === 0, '批量复制：空选区不开窗');
  s.selected.add(1);
  executeEditorCommand('duplicate', s);
  executeEditorCommand('polygon', s);
  ok(JSON.stringify(calls) === JSON.stringify([['openConversion', 'duplicate'], ['openConversion', 'polygon']]), '批量复制/多边形开窗参数不变');
}
{
  const { s, calls } = mock([obj(1), obj(2, 'slider', { curveType: 'L', curvePoints: [{ x: 200, y: 100 }], length: 100 })]);
  s.selected.add(1);
  executeEditorCommand('stream', s);
  ok(calls.length === 0, '转连打：选中集无滑条不开窗');
  s.selected.add(2);
  executeEditorCommand('stream', s);
  s.selected.clear(); s.selected.add(2);
  for (const id of ['sym-slider', 'split', 'anchor-stamp'] as const) executeEditorCommand(id, s);
  ok(JSON.stringify(calls) === JSON.stringify([
    ['openConversion', 'stream'], ['openConversion', 'symSlider'], ['openConversion', 'split'], ['openConversion', 'anchorStamp'],
  ]), '单选滑条的四个转换入口共用同一门槛和窗口类型');
}
{
  const { s, calls } = mock();
  s.selected.add(1);
  executeEditorCommand('merge', s);
  ok(calls.length === 0, '合并：少于两个选中物件不动作');
  s.selected.add(2);
  executeEditorCommand('merge', s);
  ok(calls.length === 1 && calls[0][0] === 'applyConversion' && JSON.stringify(calls[0][1]) === '[1,2]'
    && Array.isArray(calls[0][2]) && (calls[0][2] as HitObject[])[0]?.type === 'slider', '合并仍调用 computeMerge 并替换同一组源物件');
}
{
  const { s, calls } = mock();
  executeEditorCommand('copy', s);
  executeEditorCommand('paste', s);
  executeEditorCommand('bookmark-add', s);
  executeEditorCommand('bookmark-remove', s);
  executeEditorCommand('nudge-time-prev', s);
  executeEditorCommand('nudge-time-next', s);
  executeEditorCommand('timing-add-red', s);
  executeEditorCommand('timing-add-green', s);
  ok(JSON.stringify(calls) === JSON.stringify([
    ['copy'], ['paste', 2345], ['addBookmark', 2345], ['removeBookmarkNear', 2345],
    ['nudgeSelectedBySnap', -1], ['nudgeSelectedBySnap', 1], ['timingAddPoint', true], ['timingAddPoint', false],
  ]), '当前时间、书签和节拍移动参数保持原值');
}
{
  const { s, calls } = mock();
  for (const id of ['undo', 'redo', 'cut', 'select-all', 'reverse'] as const) executeEditorCommand(id, s);
  for (const id of ['clear-hs-selected', 'clear-hs-all'] as const) executeEditorCommand(id, s);
  for (const id of ['reset-combo', 'reset-breaks', 'timing-delete-current', 'convert-all-b4', 'convert-all-bezier-b4'] as const) executeEditorCommand(id, s);
  ok(names(calls).join(',') === 'undo,redo,cut,selectAllObjects,reverseSelected,clearHitSounds,clearHitSounds,resetComboFlags,resetBreaks,timingDeleteCurrent,convertAllBSplineSliders,convertAllBezierSlidersToB4',
    '共享编辑动作按原顺序委派且只调用一次');
  ok(JSON.stringify(calls[5]) === JSON.stringify(['clearHitSounds', 'selected']) && JSON.stringify(calls[6]) === JSON.stringify(['clearHitSounds', 'all']), '音效清除范围参数不变');
}
{
  const { s, calls } = mock();
  executeEditorCommand('open-rotate', s);
  executeEditorCommand('open-scale', s);
  executeEditorCommand('open-symmetry', s);
  ok(JSON.stringify(calls) === JSON.stringify([['openTransformDialog', 'rotate'], ['openTransformDialog', 'scale'], ['openTransformDialog', 'symmetry']]), '三个变换窗口类型参数不变');
}

if (failures) throw new Error(`TESTS_V646_FAILED: ${failures}`);
console.log('TESTS_V646_ALL_PASSED');
