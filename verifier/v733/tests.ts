// v733 纯函数: 监听变动目录的增量合并 — 未变更条目复用旧对象/星级, 变更/新增条目替换, 删除条目剔除
import { mergeServerDirEntries } from '../../src/osu/serverLibrarySync';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const e = (dirName: string, fileName: string, size: number, lastModified: number, star: number | null = null, title = fileName) =>
  ({ dirName, fileName, title, size, lastModified, star, partial: false } as never);

console.log('== mergeServerDirEntries (v733)');
{
  const a1 = e('A', 'a1.osu', 10, 100, 5);
  const a2 = e('A', 'a2.osu', 20, 200, 7);
  const b1 = e('B', 'b1.osu', 30, 300, 9);
  const prev = [a1, a2, b1];
  const freshA = [
    e('A', 'a1.osu', 10, 100, null, 'different title in fresh parse'),
    e('A', 'a2.osu', 21, 400, null, 'A2 changed'),
    e('A', 'a3.osu', 5, 500, null, 'A3 new'),
  ];
  const res = mergeServerDirEntries(prev, ['A'], new Map([['A', freshA]]));
  assert(res.entries.length === 4, `合并后条目数 = A 3 条 + B 1 条 (实际 ${res.entries.length})`);
  const a1Out = res.entries.find(x => x.dirName === 'A' && x.fileName === 'a1.osu');
  assert(a1Out === a1 && a1Out?.star === 5, 'A/a1 未变更 (size+mtime 同): 复用旧条目对象并保留星级');
  const a2Out = res.entries.find(x => x.dirName === 'A' && x.fileName === 'a2.osu');
  assert(a2Out?.title === 'A2 changed' && a2Out?.lastModified === 400 && a2Out?.star == null, 'A/a2 已修改: 用新条目替换, 星级重置');
  const a3Out = res.entries.find(x => x.dirName === 'A' && x.fileName === 'a3.osu');
  assert(!!a3Out && a3Out.title === 'A3 new', 'A/a3 新增: 加入条目表');
  assert(res.entries.find(x => x.dirName === 'B' && x.fileName === 'b1.osu') === b1, '未刷新目录 B 的条目原样保留');
  assert(res.changedKeys.length === 2 && res.changedKeys.includes('A/a2.osu') && res.changedKeys.includes('A/a3.osu'),
    `changedKeys 只含变更/新增 (${res.changedKeys.join(',')})`);

  const removed = mergeServerDirEntries(prev, ['A'], new Map([['A', []]]));
  assert(removed.entries.length === 1 && removed.entries[0] === b1, '已删除目录 (刷新结果为空): 该目录旧条目全部移除');
  assert(removed.changedKeys.length === 0, '目录整体删除不产生变更 key (无新条目)');

  const fileDeleted = mergeServerDirEntries(prev, ['A'], new Map([['A', [e('A', 'a1.osu', 10, 100)]]]));
  assert(fileDeleted.entries.length === 2 && !fileDeleted.entries.some(x => x.dirName === 'A' && x.fileName === 'a2.osu'),
    '目录内个别文件删除: 其余条目保留, 删除文件条目移除');

  const sorted = mergeServerDirEntries([], ['B', 'A'], new Map([['A', [e('A', 'x.osu', 1, 1)]], ['B', [e('B', 'y.osu', 1, 1)]]]));
  assert(sorted.entries.map(x => x.dirName + '/' + x.fileName).join(',') === 'A/x.osu,B/y.osu', '合并结果按 key 排序 (与清单顺序一致)');

  const nonOsuChange = mergeServerDirEntries(prev, ['A'], new Map([['A', [a1, a2]]]));
  assert(nonOsuChange.entries.length === 3 && nonOsuChange.entries.every(x => x.dirName === 'B' || x === a1 || x === a2),
    '目录内文件集合不变且 size/mtime 相同时复用旧条目 (非 .osu 文件变动不改索引)');
}

if (failures) { console.error(`\nTESTS_V733_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nTESTS_V733_ALL_PASSED');
