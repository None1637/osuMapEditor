// v578/v579: exe 持久索引缓存先恢复, 后台继续扫描
// v731: 完整扫描写入完整性标记后, 启动时直接复用缓存并结束; 仅旧缓存/未完成缓存继续后台完整校验
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sl = fs.readFileSync(path.join(root, 'src/components/SongLibrary.tsx'), 'utf8');
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }

const server = sl.slice(sl.indexOf('if (h.serverRel !== undefined)'), sl.indexOf('const all: LibraryIndexEntry[] = [];', sl.indexOf('if (h.serverRel !== undefined)')));
const fast = server.slice(0, server.indexOf('const manifest = []'));
assert(fast.includes('if (!thorough && !preserveView)'), '仅自动打开走缓存快路径, 手动重扫与未完成续扫除外');
assert(fast.includes('Promise.race([cachedPromise') && fast.includes('resolve(null), 5000'), '缓存读取有 5 秒上限, 超时回退完整校验');
assert(fast.includes('canTrustServerIndexCache(meta, cachedNow.length, rootPath)'), 'v731: 完整标记 + 条目数 + 目录归属一致才直接复用缓存');
assert(fast.includes('if (cachedNow?.length)') && fast.includes('flushNow(cached)') && fast.includes('flushNow(cachedNow)'), '完整缓存直接填充列表; 旧缓存先显示再校验');
assert(fast.includes('scanDoneRef.current = true;') && fast.includes('startStarQueue([...cached], h.name, true)'), 'v731: 完整缓存恢复后标记完成并接管星数队列');
assert(fast.includes("serverDir('songs', name, name)"), '缓存恢复目录句柄, 选中谱面可直接打开');
assert(fast.includes('library.restored_from_index_cache_fast') && fast.includes('library.restored_from_index_cache'), '日志区分直接恢复与后台校验更新');
assert(!fast.includes('scanServerFileManifest('), '缓存读取完成后再进入分页扫描');

console.log(failures ? `\nVERIFIER_V578_FAILED: ${failures} 处失败` : '\nVERIFIER_V578_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
