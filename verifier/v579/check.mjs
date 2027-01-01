// v579: 缓存先显示但后台继续扫描, 修复 v578 缓存命中后不再更新
// v731: 完整扫描写入完整性标记后, 启动时直接复用缓存并结束; 旧缓存/未完成缓存仍显示后后台校验
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sl = fs.readFileSync(path.join(root, 'src/components/SongLibrary.tsx'), 'utf8');
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }

const serverStart = sl.indexOf('if (h.serverRel !== undefined)');
const server = sl.slice(serverStart);
const fast = server.slice(0, server.indexOf('const manifest = []'));
assert(fast.includes('flushNow(cached)') && fast.includes('flushNow(cachedNow)'), '缓存先填列表');
assert(fast.includes('scanDoneRef.current = true;') && fast.includes('startStarQueue([...cached], h.name, true);'), 'v731: 完整缓存直接复用并接管星数队列');
assert(server.indexOf('scanServerFileManifest(') > server.indexOf('flushNow(cached)'), '旧缓存显示后继续获取分页清单');
assert(server.includes('if (!cached?.length)') && server.includes('dirsRef.current = serverDirectories(manifest)'), '有缓存时不逐页重排, 无缓存仍逐页显示');
assert(server.includes('const byKey = new Map(cached.map') && server.includes('byKey.get(entryKey(all[i]))'), '清单完成后同 key 保留缓存元数据');
assert(server.indexOf('byKey.get(entryKey(all[i]))') < server.indexOf('scanServerLibraryIndex('), '先合并缓存再 reconcile');
assert(server.indexOf('scanServerLibraryIndex(') < server.indexOf('scanDoneRef.current = true; // v128: 扫描完成'), '后台索引完成后才标记扫描完成');
assert(server.includes('startScan(dir, null, false, false, server.songsDir)'), 'v731: 服务器启动传入 Songs 绝对路径用于缓存归属校验');

console.log(failures ? `\nVERIFIER_V579_FAILED: ${failures} 处失败` : '\nVERIFIER_V579_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
