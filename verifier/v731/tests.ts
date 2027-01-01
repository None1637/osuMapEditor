// v731 纯函数: 曲库持久索引完整性标记 — 只有完整扫描写入的缓存才允许启动时直接复用
import { canTrustServerIndexCache, makeCompleteIndexMeta, makeIncompleteIndexMeta } from '../../src/osu/libraryCache';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

console.log('== canTrustServerIndexCache (v731)');
{
  const root = 'F:\\osu!\\Songs';
  const meta = makeCompleteIndexMeta(3, root);
  assert(meta.v === 1 && meta.complete === true && meta.entries === 3 && meta.rootPath === root, '完整元数据包含版本/完成/条目数/目录归属');
  assert(canTrustServerIndexCache(meta, 3, root), '完整标记 + 条目数一致 + 目录一致 → 可直接复用缓存');
  assert(!canTrustServerIndexCache(null, 3, root), '无标记 (旧版缓存) → 不信任');
  assert(!canTrustServerIndexCache(undefined, 3, root), '标记缺失 → 不信任');
  assert(!canTrustServerIndexCache(makeCompleteIndexMeta(3), 3, root), '缺少目录归属的标记 → 不信任');
  assert(!canTrustServerIndexCache({ ...meta, rootPath: undefined }, 3, root), '目录归属为空 → 不信任');
  assert(!canTrustServerIndexCache({ ...meta, complete: false }, 3, root), '未完成标记 → 不信任');
  assert(!canTrustServerIndexCache({ ...meta, v: 2 as 1 }, 3, root), '未知标记版本 → 不信任');
  assert(!canTrustServerIndexCache(meta, 2, root), '条目数与缓存数组长度不一致 → 不信任');
  assert(!canTrustServerIndexCache(meta, 0, root), '空缓存 → 不信任');
  assert(!canTrustServerIndexCache(meta, 3, 'F:\\other\\Songs'), '换了 Songs 目录 → 不信任旧索引');
  assert(!canTrustServerIndexCache(meta, 3, undefined), '未传当前目录 → 不信任');
  const native = makeCompleteIndexMeta(0);
  assert(native.rootPath === undefined, '非服务器模式元数据不带目录归属');
  const t1 = makeCompleteIndexMeta(5, root);
  assert(t1.savedAt > 0, '保存时间已写入');
  const incomplete = makeIncompleteIndexMeta(root);
  assert(incomplete.v === 1 && incomplete.complete === false && incomplete.entries === 0, '开始完整校验的未完成标记 (complete=false / entries=0)');
  assert(!canTrustServerIndexCache(incomplete, 5, root), '未完成标记即使残留条目数组也不被信任 (扫描中途关闭后下次继续校验)');
  assert(makeIncompleteIndexMeta().rootPath === undefined, '未完成标记可不带目录归属');
}

if (failures) { console.error(`\nTESTS_V731_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nTESTS_V731_ALL_PASSED');
