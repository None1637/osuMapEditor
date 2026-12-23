// v493: GitHub Releases 更新检测核心 (纯函数, main.cjs 动态 import; 可单测)
// 数据源: https://api.github.com/repos/None1637/osuMapEditor/releases/latest
// v697: 在语义版本 (0.1.4) 之外加入小版本号/构建号 (v696) — 两者一起判断是否更新, 并在更新窗口展示。
//   - 主版本号仍优先: 0.1.5 > 0.1.4 即使对方小版本号更小也算更新; 0.1.3 即使小版本号更大也不算。
//   - 主版本号相同 (0.1.4 = 0.1.4) 时比较小版本号: 远端 v697 > 本地 v696 才提示; 远端缺少小版本号视为 0 (不提示)。
//   - v1.0.4 是仓库历史误写的 tag; release name v0.1.4 才可信 → 名称有合法语义版本时优先用名称, 冲突时不会被误提示。
//   - 小版本号可写在 tag 后缀 (v0.1.4-v697 / v0.1.4+v697), tag 本身 (v697, 主版本号取自 name),
//     release name (如 "v0.1.4 · v697"), 或正文明确标注「小版本号 v697 / build 697」。推荐使用 v0.1.4-v697。

/** 解析 release tag → [major, minor, patch]; 非语义版本 (如 "v492") 返回 null */
export function parseSemverTag(tag) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(tag ?? '').trim());
  return m ? [+m[1], +m[2], +m[3]] : null;
}

/**
 * v697: 解析小版本号 (vNNN)。支持独立 "v697" 或版本串末尾的后缀/括号形式:
 *   v0.1.4-v697 / v0.1.4+v697 / v0.1.4 (v697) / v0.1.4 · v697 / "小版本 v697"。
 * 纯语义版本 "v0.1.4" (以及 "v1.0.4") 没有小版本号 → null。
 */
export function parseBuildVersion(input) {
  const s = String(input ?? '').trim();
  if (!s) return null;
  const m = /(?:^|[-+_.\s(·])v(\d{1,6})\)?$/i.exec(s);
  if (m) return parseInt(m[1], 10);
  return /^v?\d{1,6}$/i.test(s) ? parseInt(s.replace(/^v/i, ''), 10) : null;
}

/** v697: 从 release name 提取语义版本 (允许 "Release v0.1.4" / "v0.1.4 · v697" 这类带前缀/后缀的写法) */
export function parseReleaseSemver(text) {
  const s = String(text ?? '').trim();
  const strict = parseSemverTag(s);
  if (strict) return strict;
  const m = /(?:^|[\s(])v?(\d+)\.(\d+)\.(\d+)(?=$|[\s)\-+·])/.exec(s);
  return m ? [+m[1], +m[2], +m[3]] : null;
}

/** 正文里明确标注的小版本号 (只在 tag/name 都没有时兜底; 不把普通 changelog 里随便的 vNNN 当版本) */
function parseBodyBuild(body) {
  const m = /(?:小版本号?|构建版本|構建版本|build(?:\s*(?:number|version))?)\s*[:：=#-]?\s*v?(\d{1,6})/i.exec(String(body ?? ''));
  return m ? parseInt(m[1], 10) : null;
}

/**
 * latest 是否比 current 新 (同长数组逐位比较; 任一非法 → false)。
 * v697: 主版本号相同时再比较小版本号 (缺省/null 按 0 处理); 传入的 latestBuild/currentBuild 可为 null。
 */
export function isNewer(latest, current, latestBuild = null, currentBuild = null) {
  if (!latest || !current) return false;
  for (let i = 0; i < 3; i++) {
    if (latest[i] > current[i]) return true;
    if (latest[i] < current[i]) return false;
  }
  const lb = Number.isFinite(Number(latestBuild)) ? Number(latestBuild) : 0;
  const cb = Number.isFinite(Number(currentBuild)) ? Number(currentBuild) : 0;
  return lb > cb;
}

/**
 * 从 GitHub release JSON 提取更新信息; 无更新/非法 tag 返回 null。
 * 返回 { version, name, body, url, publishedAt } — body = 更新说明 (markdown 原文, 渲染端纯文本展示)。
 */
export function pickUpdateInfo(release, currentVersion, currentBuild = 0) {
  if (!release || release.draft) return null;
  const tag = String(release.tag_name ?? '');
  const name = String(release.name ?? '');
  // v697: 历史 release 存在 tag=v1.0.4 但 name/资产都是 v0.1.4 的误写 — release name 有合法语义版本时优先用它; 否则回退 tag。
  const latest = parseReleaseSemver(name) ?? parseSemverTag(tag);
  const current = parseSemverTag(currentVersion);
  if (!latest || !current) return null;
  const build = parseBuildVersion(tag) ?? parseBuildVersion(name) ?? parseBodyBuild(release.body);
  if (!isNewer(latest, current, build, currentBuild)) return null;
  return {
    version: latest.join('.'),
    build: build ?? null,
    name: String(release.name || release.tag_name || ''),
    body: String(release.body || ''),
    url: String(release.html_url || 'https://github.com/None1637/osuMapEditor/releases'),
    publishedAt: String(release.published_at || ''),
  };
}
