// v661: 最近难度失效记录清理纯函数测试。
import { pruneMissingRecents } from '../../server/recentsCore.mjs';

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}

const oldDifficulty = { folderRel: 'song', file: 'Artist - Title (Mapper) [Old].osu', label: 'Old' };
const newDifficulty = { folderRel: 'song', file: 'Artist - Title (Mapper) [New].osu', label: 'New' };
const external = { folderRel: null, folderAbs: 'D:/maps/song', root: 'external', file: 'external.osu', label: 'External' };
const input = [oldDifficulty, newDifficulty, external];
const valid = pruneMissingRecents(input, (r: { file: string }) => r.file !== oldDifficulty.file);
assert(valid.length === 2 && valid[0] === newDifficulty && valid[1] === external, '改名后的旧文件记录被移除，新文件与外部目录记录保持原顺序');
assert(input.length === 3 && input[0] === oldDifficulty, '过滤不改写原数组');
assert(pruneMissingRecents(input, () => { throw new Error('drive unavailable'); }).length === 0, '定位检查异常时移除不可达记录');
assert(pruneMissingRecents([null, {}, { file: '' }, newDifficulty], (r: { file: string }) => r === newDifficulty).length === 1, '损坏条目与空文件名不会留在菜单');
assert(pruneMissingRecents(null, () => true).length === 0, '损坏 recents 字段按空列表处理');

if (failures) { console.error(`V661_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('V661_TESTS_ALL_PASSED');
