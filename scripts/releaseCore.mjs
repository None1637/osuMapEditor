// v721: 发布脚本纯函数 (无 IO, 可单测)
// 口径: 继续使用 portable exe + GitHub Release; 版本判断仍由 updateCheckCore 的 tag/name 解析完成,
// 不生成/上传额外 manifest。发布脚本负责把 build 写进 package.json, 并用同一个 build 生成 tag/title/资产名。
import { parseBuildVersion } from '../server/updateCheckCore.mjs';

/** 把 origin URL (https / ssh) 解析为 GitHub owner/repo; 非 github.com 返回 null */
export function splitGitHubRepo(url) {
  const s = String(url ?? '').trim();
  let m = /^https?:\/\/(?:[^@/]+@)?github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(s);
  if (m) return { owner: m[1], repo: m[2] };
  m = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(s);
  if (m) return { owner: m[1], repo: m[2] };
  return null;
}

/** git ls-remote --tags 输出 -> 标签名数组 (去掉 refs/tags/ 与 ^{} 去引用行, 去重) */
export function parseRemoteTagNames(output) {
  const names = new Set();
  for (const line of String(output ?? '').split(/\r?\n/)) {
    const m = /\trefs\/tags\/(.+?)(\^\{\})?$/.exec(line.trim());
    if (m) names.add(m[1]);
  }
  return [...names];
}

/** 已发布 release 中最高的 vNNN build (只看 tag/name; draft 不计) */
export function maxReleaseBuild(releases) {
  let max = 0;
  for (const r of releases ?? []) {
    if (!r || r.draft) continue;
    const b = parseBuildVersion(r.tag_name) ?? parseBuildVersion(r.name);
    if (b !== null && b > max) max = b;
  }
  return max;
}

/** tag 列表 (本地 + 远端) 中最高的 vNNN build */
export function maxTagBuild(tags) {
  let max = 0;
  for (const tag of tags ?? []) {
    const b = parseBuildVersion(tag);
    if (b !== null && b > max) max = b;
  }
  return max;
}

/**
 * 发布用 build:
 *  - 手工已把 package.json 的 build 增到高于已发布/已有 tag 时沿用 (不重复 +1);
 *  - 否则自动取 max(已发布 release build, 已有 tag build) + 1, 覆盖「忘记递增」。
 * 标签由发布命令创建; 手动在 GitHub 上随便填的 tag 无法由代码纠正, 但命令发布流程不会走那条路。
 */
export function nextBuildNumber({ packageBuild, releases, tags }) {
  const pkg = Number.isFinite(Number(packageBuild)) ? Number(packageBuild) : 0;
  const base = Math.max(maxReleaseBuild(releases), maxTagBuild(tags));
  return pkg > base ? pkg : base + 1;
}

export function formatReleaseTag(version, build) {
  return `v${version}-v${build}`;
}
export function formatReleaseTitle(version, build) {
  return `v${version} · v${build}`;
}
export function formatAssetName(version, build) {
  return `osu.Map.Editor.${version}-v${build}.exe`;
}

/** 默认发布说明: 当前提交 (或给定提交列表) 的 subject 列表; --notes / --notes-file 可覆盖 */
export function defaultReleaseNotes({ version, build, previousTag, commits }) {
  const list = (commits ?? []).map(s => String(s).trim()).filter(Boolean);
  const out = [`osu! Map Editor v${version} · v${build}`, ''];
  if (list.length) {
    out.push(previousTag ? `Changes since ${previousTag}:` : 'Changes:');
    for (const c of list) out.push(`- ${c}`);
  } else {
    out.push('No commit messages were found. Pass --notes or --notes-file to add release notes.');
  }
  out.push('', `Tag: v${version}-v${build}`);
  return out.join('\n');
}
