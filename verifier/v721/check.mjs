// v721: 一键发布命令 (portable exe + GitHub Release, 无 manifest)
// 运行: node verifier/v721/check.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  defaultReleaseNotes, formatAssetName, formatReleaseTag, formatReleaseTitle,
  maxReleaseBuild, maxTagBuild, nextBuildNumber, parseRemoteTagNames, splitGitHubRepo,
} from '../../scripts/releaseCore.mjs';
import { pickUpdateInfo } from '../../server/updateCheckCore.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

console.log('== A) 源码与配置');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 721, `package: version 0.1.4 + osuMapEditorBuild ≥ 721 (实际 ${pkg.osuMapEditorBuild})`);
  assert(pkg.scripts?.release === 'node --use-system-ca scripts/release.mjs', 'npm run release → node --use-system-ca scripts/release.mjs');
  assert(pkg.scripts?.['release:dry'] === 'node --use-system-ca scripts/release.mjs --dry-run', 'npm run release:dry → 预检 dry-run');
  const rc = read('scripts/releaseCore.mjs');
  for (const fn of ['splitGitHubRepo', 'parseRemoteTagNames', 'maxReleaseBuild', 'maxTagBuild', 'nextBuildNumber', 'formatReleaseTag', 'formatReleaseTitle', 'formatAssetName', 'defaultReleaseNotes']) {
    assert(new RegExp(`export function ${fn}\\(`).test(rc), `releaseCore: 导出 ${fn}`);
  }
  const r = read('scripts/release.mjs');
  assert(/const STATUS_ARGS = \['status', '--porcelain', '--ignore-submodules=dirty'\]/.test(r)
    && /function worktreeStatus\(/.test(r) && /工作区有未提交修改，发布已中止/.test(r),
    'release.mjs: 工作区不干净时拒绝发布 (只忽略 submodule 工作区脏内容)');
  assert(/nextBuildNumber\(\{ packageBuild: pkgBuild, releases, tags \}\)/.test(r), 'release.mjs: 使用 nextBuildNumber 计算发布 build');
  assert(/formatReleaseTag\(version, targetBuild\)/.test(r) && /formatAssetName\(version, targetBuild\)/.test(r), 'release.mjs: tag 与资产名来自同一个 build');
  assert(/defaultBranch/.test(r) && /merge-base/.test(r), 'release.mjs: 要求默认分支且本地不落后远端');
  assert(/git\(\[ 'credential', 'fill' \]|git\(\['credential', 'fill'\]/.test(r) || /'credential', 'fill'/.test(r), 'release.mjs: 无 gh 时从 git credential 读取凭据');
  assert(/draft: true/.test(r) && /draft: false/.test(r), 'release.mjs: 先建 draft, 上传校验后再发布');
  assert(/uploads\.github\.com\/repos\//.test(r), 'release.mjs: 使用 GitHub 上传资产 API');
  assert(/function curlUpload\(/.test(r) && /function resolveUploadIps\(/.test(r) && /OSU_UPLOAD_IP/.test(r),
    'release.mjs: curl 流式上传 + 外部 DNS 解析上传端点 IP 回退 (可用 OSU_UPLOAD_IP 覆盖)');
  assert(/--resume/.test(r) && /existingDraft/.test(r) && /续传已有 draft release/.test(r),
    'release.mjs: 支持 --resume 续传已有草稿 release 并更新 target_commitish');
  assert(/-c\.directories\.output=\$\{stage\}/.test(r), 'release.mjs: electron-builder 输出到 ASCII 临时 stage 目录');
  assert(/win-unpacked', 'resources', 'app\.asar'/.test(r) && /包内 build 校验失败/.test(r), 'release.mjs: 回读 stage 的 app.asar 校验内嵌 build');
  assert(/git\(\['push', 'origin'/.test(r), 'release.mjs: 发布前 push 当前分支');
  assert(!/release-manifest|latest\.yml|latest\.json/.test(r), 'release.mjs: 不生成/上传 manifest');
  assert(/--notes-file/.test(r) && /--notes/.test(r), 'release.mjs: 支持 --notes/--notes-file 发布说明');
  assert(/--dry-run/.test(r) && /--yes/.test(r), 'release.mjs: 支持 --dry-run 与 --yes');
  assert(fs.existsSync(path.join(root, 'docs/release.md')), 'docs/release.md 存在');
  const doc = read('docs/release.md');
  assert(/npm run release/.test(doc) && /npm run release:dry/.test(doc) && /--notes-file/.test(doc) && /--with-bass/.test(doc) && /--resume/.test(doc), '发布文档覆盖 release / dry-run / notes-file / with-bass / resume');
  assert(/manifest|latest\.yml/.test(doc) && /不上传|不生成/.test(doc), '发布文档说明不使用 manifest');
}

console.log('== B) 纯函数: 仓库解析 / 标签 / build 递增');
{
  assert(JSON.stringify(splitGitHubRepo('https://github.com/None1637/osuMapEditor.git')) === '{"owner":"None1637","repo":"osuMapEditor"}', 'https origin → owner/repo');
  assert(JSON.stringify(splitGitHubRepo('git@github.com:None1637/osuMapEditor.git')) === '{"owner":"None1637","repo":"osuMapEditor"}', 'ssh origin → owner/repo');
  assert(splitGitHubRepo('https://example.com/a/b.git') === null, '非 github.com → null');
  const names = parseRemoteTagNames('abc\trefs/tags/v0.1.4-v717\nabc\trefs/tags/v0.1.4-v717^{}\ndef\trefs/tags/v508\n');
  assert(names.join(',') === 'v0.1.4-v717,v508', `ls-remote 标签解析去重/去 ^{} (${names.join(',')})`);
  assert(maxTagBuild(['v0.1.4-v700', 'v0.1.4-v717', 'v508', 'v0.1.3']) === 717, 'tag 最大 build = 717');
  const releases = [
    { tag_name: 'v0.1.4-v717', name: 'v0.1.4', draft: false },
    { tag_name: 'v0.1.4-v718', name: 'v0.1.4 · v718', draft: true },
    { tag_name: 'v0.1.3', name: 'v0.1.3', draft: false },
  ];
  assert(maxReleaseBuild(releases) === 717, '已发布 release 最大 build = 717 (草稿不计)');
  const B = (packageBuild, rel, tags) => nextBuildNumber({ packageBuild, releases: rel, tags });
  assert(B(717, releases, ['v0.1.4-v717']) === 718, '忘记递增 (package 717, 已发布 717) → 自动 718');
  assert(B(720, releases, ['v0.1.4-v717']) === 720, '手工已递增 (package 720 > 已发布 717) → 沿用 720');
  assert(B(721, releases, ['v0.1.4-v717']) === 721, 'package 721 → 721');
  assert(B(717, releases, ['v0.1.4-v720']) === 721, '已有 tag 720 高于 release → 721 (不撞 tag)');
  assert(B(700, releases, ['v0.1.4-v717']) === 718, '旧 package 700 → 718');
  assert(formatReleaseTag('0.1.4', 721) === 'v0.1.4-v721', 'tag = v0.1.4-v721');
  assert(formatReleaseTitle('0.1.4', 721) === 'v0.1.4 · v721', 'release 标题 = v0.1.4 · v721');
  assert(formatAssetName('0.1.4', 721) === 'osu.Map.Editor.0.1.4-v721.exe', '资产名带 build');
  const notes = defaultReleaseNotes({ version: '0.1.4', build: 721, previousTag: 'v0.1.4-v717', commits: ['feat: 合并窗口实时预览', 'fix: 红锚点拖动'] });
  assert(/Changes since v0\.1\.4-v717/.test(notes) && /- feat: 合并窗口实时预览/.test(notes) && /Tag: v0\.1\.4-v721/.test(notes), '默认发布说明含上次 tag 之后提交与 tag');
  assert(/No commit messages/.test(defaultReleaseNotes({ version: '0.1.4', build: 721, previousTag: null, commits: [] })), '无提交时的默认说明');
}

console.log('== C) 与现有更新检测的兼容 (tag/name 解析)');
{
  const rel = { tag_name: formatReleaseTag('0.1.4', 721), name: formatReleaseTitle('0.1.4', 721), draft: false, body: '', html_url: 'https://example.invalid/r' };
  const info = pickUpdateInfo(rel, '0.1.4', 720);
  assert(info && info.version === '0.1.4' && info.build === 721, '发布命令生成的 tag/name 被现有 pickUpdateInfo 正确解析为 build 721');
  assert(pickUpdateInfo(rel, '0.1.4', 721) === null, '当前 build = 721 时不会误报更新');
  assert(pickUpdateInfo(rel, '0.1.4', 722) === null, '当前 build > 721 时不会误报更新');
  assert(pickUpdateInfo({ ...rel, draft: true }, '0.1.4', 720) === null, '草稿 release 不触发更新');
}

console.log(failures ? `\nVERIFIER_V721_FAILED: ${failures} 处失败` : '\nVERIFIER_V721_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
