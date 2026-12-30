// v721: 一键发布命令 — 继续 portable exe + GitHub Release, 不上传 manifest。
// 流程: 预检 (干净工作区/远端分支/凭据) → 计算并写入 build → 前端构建 + electron-builder 便携打包
//       (输出到 ASCII 临时 stage 目录, 规避当前工程路径含 !/中文时 electron-builder 的 EPERM)
//       → 回读 stage 内 app.asar 校验内嵌 build → 复制到 release/ → 提交 build 改动 → push 分支
//       → GitHub API 创建同提交的 tag/Release (先 draft) → 上传便携 exe → 校验大小/摘要 → 发布。
// 认证: GH_TOKEN/GITHUB_TOKEN 优先; 否则尝试 gh auth token; 否则从 git credential (GCM) 读取 (不打印)。
// 用法: npm run release -- [--notes "文本" | --notes-file 路径] [--with-bass] [--yes] [--dry-run]
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { createRequire } from 'node:module';
import {
  defaultReleaseNotes, formatAssetName, formatReleaseTag, formatReleaseTitle,
  nextBuildNumber, parseRemoteTagNames, splitGitHubRepo,
} from './releaseCore.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireLocal = createRequire(import.meta.url);
const UA = 'osu-map-editor-release-script';
const API_VERSION = '2022-11-28';
const sleep = ms => new Promise(r => setTimeout(r, ms));
// v721: 只忽略 submodule 工作区的未提交内容 (测试用 upstream 克隆本来就是脏的); submodule 指针变化仍会被报告。
const STATUS_ARGS = ['status', '--porcelain', '--ignore-submodules=dirty'];

function parseArgs(argv) {
  const out = { dryRun: false, yes: false, withBass: false, help: false, notes: null, notesFile: null };
  const need = (i, flag) => {
    if (i + 1 >= argv.length) throw new Error(`${flag} 缺少值`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--yes' || a === '-y') out.yes = true;
    else if (a === '--with-bass') out.withBass = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--notes') { out.notes = need(i, a); i++; }
    else if (a === '--notes-file') { out.notesFile = need(i, a); i++; }
    else throw new Error(`未知参数: ${a}`);
  }
  if (out.notes !== null && out.notesFile !== null) throw new Error('--notes 与 --notes-file 只能用一个');
  return out;
}

function helpText() {
  return [
    '用法: npm run release -- [选项]',
    '',
    '选项:',
    '  --notes "文本"        发布说明 (默认从上次 release tag 之后的 commit 标题生成)',
    '  --notes-file 路径     从文件读取发布说明 (Markdown)',
    '  --with-bass           打包前先运行 npm run build:bass (默认复用已有 sidecar publish 产物)',
    '  --yes, -y             跳过确认提示 (非交互环境必须加)',
    '  --dry-run             只预检并打印计划, 不写文件、不构建、不推送、不发布',
    '  --help, -h            显示本说明',
    '',
    '发布前要求: 工作区干净 (先 commit/stash), 当前分支等于仓库默认分支, 本地不要落后远端。',
    'build 自动规则: package.json build 大于已发布 release 与已有 tag 的最大值时沿用, 否则自动 +1。',
  ].join('\n');
}

function git(args, { allowFailure = false, input = undefined } = {}) {
  const r = spawnSync('git', args, {
    cwd: ROOT, encoding: 'utf8', input, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: process.env.GIT_TERMINAL_PROMPT ?? '0' },
  });
  if (r.status !== 0 && !allowFailure) {
    throw new Error(`git ${args.join(' ')} 失败: ${String(r.stderr || r.stdout || '').trim().slice(0, 600)}`);
  }
  return r;
}

function worktreeStatus(allowFailure = false) {
  return git(STATUS_ARGS, { allowFailure }).stdout;
}

function runCommand(cmd, args, { cwd = ROOT, env = {}, shell = false } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, {
      cwd, stdio: 'inherit', shell, windowsHide: true,
      env: { ...process.env, ...env },
    });
    p.on('error', reject);
    p.on('exit', code => resolve(code ?? 1));
  });
}

async function runChecked(label, cmd, args, opts = {}) {
  console.log(`\n[release] ${label}...`);
  const code = await runCommand(cmd, args, opts);
  if (code !== 0) throw new Error(`${label} 失败 (exit ${code})`);
}

async function sha256File(file) {
  const hash = createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(file);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return hash.digest('hex');
}

async function discoverToken() {
  const envToken = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  if (envToken) return { token: envToken, source: 'environment' };
  try {
    const gh = spawnSync('gh', ['auth', 'token'], { encoding: 'utf8', windowsHide: true });
    if (gh.status === 0 && gh.stdout.trim()) return { token: gh.stdout.trim(), source: 'gh auth token' };
  } catch { /* gh 未安装时忽略 */ }
  const r = git(['credential', 'fill'], { allowFailure: true, input: 'protocol=https\nhost=github.com\n\n' });
  if (r.status === 0) {
    const pwd = String(r.stdout).split(/\r?\n/).find(line => line.startsWith('password='));
    if (pwd && pwd.slice(9)) return { token: pwd.slice(9), source: 'git credential' };
  }
  throw new Error('找不到 GitHub 发布凭据。请先保存 GitHub git 凭据, 或设置 GH_TOKEN/GITHUB_TOKEN。');
}

function makeGitHub(token) {
  const headers = {
    Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': API_VERSION, 'User-Agent': UA,
  };
  return async function github(method, urlOrPath, body) {
    const url = urlOrPath.startsWith('http') ? urlOrPath : `https://api.github.com${urlOrPath}`;
    let res;
    try {
      res = await fetch(url, {
        method, headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      const s = String(e && (e.cause?.message || e.message || e));
      if (/certificate|self.signed|UNABLE_TO_VERIFY|unable to verify/i.test(s)) {
        throw new Error('访问 GitHub 失败 (本机 TLS 证书校验)。请用 `npm run release` 执行 (脚本带 --use-system-ca)。');
      }
      throw e;
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* 非 JSON 错误页 */ }
    if (!res.ok) {
      const detail = data?.message ? `${data.message}${data.errors ? ` ${JSON.stringify(data.errors).slice(0, 300)}` : ''}` : text.slice(0, 500);
      const err = new Error(`GitHub API ${method} ${url.replace('https://api.github.com', '')} → ${res.status} ${detail}`);
      err.status = res.status;
      throw err;
    }
    return data;
  };
}

async function uploadAsset(token, owner, repo, releaseId, file, assetName) {
  const stat = await fsp.stat(file);
  const blob = await openAsBlob(file, { type: 'application/octet-stream' });
  const url = `https://uploads.github.com/repos/${owner}/${repo}/releases/${releaseId}/assets?name=${encodeURIComponent(assetName)}`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': API_VERSION, 'User-Agent': UA,
        'Content-Type': 'application/octet-stream',
      },
      body: blob,
    });
  } catch (e) {
    const s = String(e && (e.cause?.message || e.message || e));
    if (/certificate|self.signed|UNABLE_TO_VERIFY|unable to verify/i.test(s)) {
      throw new Error('上传 GitHub 资产失败 (TLS 证书校验)。请用 `npm run release` 执行 (脚本带 --use-system-ca)。');
    }
    throw e;
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) {
    throw new Error(`上传资产 ${assetName} 失败: ${res.status} ${data?.message || text.slice(0, 400)}`);
  }
  if (Number(data.size) !== stat.size) throw new Error(`上传后资产大小不一致: 本地 ${stat.size}, 远端 ${data.size}`);
  return data;
}

async function makePlan(opts) {
  const pkgPath = path.join(ROOT, 'package.json');
  const pkgText = await fsp.readFile(pkgPath, 'utf8');
  const pkg = JSON.parse(pkgText);
  const version = String(pkg.version);
  const pkgBuild = Number(pkg.osuMapEditorBuild) || 0;
  const remoteUrl = git(['remote', 'get-url', 'origin']).stdout.trim();
  const repo = splitGitHubRepo(remoteUrl);
  if (!repo) throw new Error(`origin 不是 GitHub 仓库: ${remoteUrl}`);
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim();
  const dirtyStatus = worktreeStatus();
  const dirty = dirtyStatus.trim().length > 0;
  if (dirty && !opts.dryRun) {
    const lines = dirtyStatus.split(/\r?\n/).filter(Boolean).slice(0, 10).join('\n');
    throw new Error(`工作区有未提交修改，发布已中止。请先 commit 或 stash:\n${lines}${dirtyStatus.split(/\r?\n/).length > 11 ? '\n...' : ''}`);
  }
  const { token, source: tokenSource } = await discoverToken();
  const gh = makeGitHub(token);
  const user = await gh('GET', '/user');
  const repoInfo = await gh('GET', `/repos/${repo.owner}/${repo.repo}`);
  if (!repoInfo.permissions?.push) throw new Error(`当前 GitHub 账号 ${user.login} 没有 ${repo.owner}/${repo.repo} 的推送权限`);
  if (branch !== repoInfo.default_branch) throw new Error(`当前分支 ${branch} 不是仓库默认分支 ${repoInfo.default_branch}; 发布命令要求在默认分支上执行`);
  git(['fetch', 'origin', repoInfo.default_branch]);
  const remoteBranch = `origin/${repoInfo.default_branch}`;
  const ancestor = git(['merge-base', '--is-ancestor', remoteBranch, 'HEAD'], { allowFailure: true });
  if (ancestor.status !== 0) throw new Error(`本地分支落后或与 ${remoteBranch} 分叉，请先 pull/rebase 后再发布`);
  const releases = await gh('GET', `/repos/${repo.owner}/${repo.repo}/releases?per_page=100`);
  const remoteTagNames = parseRemoteTagNames(git(['ls-remote', '--tags', 'origin']).stdout);
  const localTagNames = git(['tag', '--list']).stdout.split(/\r?\n/).filter(Boolean);
  const tags = [...new Set([...remoteTagNames, ...localTagNames])];
  const targetBuild = nextBuildNumber({ packageBuild: pkgBuild, releases, tags });
  const tag = formatReleaseTag(version, targetBuild);
  if (tags.includes(tag)) throw new Error(`tag ${tag} 已存在，拒绝覆盖`);
  const draftWithTag = releases.find(r => r.draft && r.tag_name === tag);
  if (draftWithTag) throw new Error(`已存在同 tag 的草稿 release: ${draftWithTag.html_url || tag}；请先处理该草稿`);
  const previousTag = releases.find(r => !r.draft)?.tag_name ?? null;
  let body;
  if (opts.notesFile !== null) {
    body = await fsp.readFile(path.resolve(process.cwd(), opts.notesFile), 'utf8');
  } else if (opts.notes !== null) {
    body = opts.notes;
  } else {
    let commits = [];
    if (previousTag) {
      if (git(['rev-parse', '--verify', `refs/tags/${previousTag}`], { allowFailure: true }).status !== 0) {
        git(['fetch', 'origin', 'tag', previousTag], { allowFailure: true });
      }
      const log = git(['log', `${previousTag}..HEAD`, '--pretty=format:%s', '-n', '60'], { allowFailure: true });
      if (log.status === 0) commits = String(log.stdout).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    }
    if (!commits.length) {
      const log = git(['log', '-n', '20', '--pretty=format:%s'], { allowFailure: true });
      if (log.status === 0) commits = String(log.stdout).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    }
    body = defaultReleaseNotes({ version, build: targetBuild, previousTag, commits });
  }
  body = body.replace(/^\uFEFF/, '');
  if (!body.trim()) throw new Error('发布说明为空');
  return {
    pkgPath, pkgText, pkg, version, pkgBuild, targetBuild, tag,
    title: formatReleaseTitle(version, targetBuild), assetName: formatAssetName(version, targetBuild),
    body, owner: repo.owner, repo: repo.repo, branch, defaultBranch: repoInfo.default_branch,
    token, tokenSource, gh, user, releases, previousTag, dirty, dirtyStatus,
    initialHead: git(['rev-parse', 'HEAD']).stdout.trim(),
  };
}

async function packagePortable(plan, opts) {
  if (opts.withBass) {
    await runChecked('构建 BASS 音频 sidecar', 'npm', ['run', 'build:bass'], { shell: process.platform === 'win32' });
  }
  await runChecked('构建前端 (tsc + vite)', 'npm', ['run', 'build'], { shell: process.platform === 'win32' });
  const stage = process.env.OSU_RELEASE_STAGE || path.join(os.tmpdir(), 'osu-editor-eb');
  if (/[^\x00-\x7F]/.test(stage) || stage.includes('!')) {
    throw new Error(`stage 目录必须是短 ASCII 路径且不含 ! (当前 ${stage}); 用 OSU_RELEASE_STAGE 指定`);
  }
  const env = {
    ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
    ELECTRON_BUILDER_BINARIES_MIRROR: process.env.ELECTRON_BUILDER_BINARIES_MIRROR || 'https://npmmirror.com/mirrors/electron-builder-binaries/',
  };
  const ebCli = path.join(ROOT, 'node_modules', 'electron-builder', 'cli.js');
  if (!fs.existsSync(ebCli)) throw new Error('找不到 electron-builder，请先 npm install');
  const args = [ebCli, '--win', 'portable', `-c.directories.output=${stage}`];
  if (fs.existsSync(path.join(ROOT, 'node_modules', 'electron', 'dist'))) args.push('-c.electronDist=node_modules/electron/dist');
  const startedAt = Date.now();
  let ok = false, lastCode = 1;
  for (let attempt = 1; attempt <= 3; attempt++) {
    console.log(`\n[release] electron-builder 便携打包 (stage=${stage}, 尝试 ${attempt}/3)...`);
    lastCode = await runCommand(process.execPath, args, { env });
    if (lastCode === 0) { ok = true; break; }
    if (attempt < 3) { console.warn(`[release] electron-builder 失败 (exit ${lastCode})，5 秒后重试...`); await sleep(5000); }
  }
  if (!ok) throw new Error(`electron-builder 失败 (exit ${lastCode})`);
  const entries = await fsp.readdir(stage, { withFileTypes: true });
  const exes = [];
  for (const e of entries) {
    if (!e.isFile() || !/\.exe$/i.test(e.name)) continue;
    const st = await fsp.stat(path.join(stage, e.name));
    exes.push({ name: e.name, path: path.join(stage, e.name), stat: st });
  }
  const fresh = exes.filter(x => x.stat.mtimeMs >= startedAt - 5000).sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
  if (!fresh.length) throw new Error(`stage 中没有本次构建的 exe (${stage})`);
  const exe = fresh[0];
  const asarPath = path.join(stage, 'win-unpacked', 'resources', 'app.asar');
  let embedded = null;
  if (fs.existsSync(asarPath)) {
    try {
      const asar = requireLocal('@electron/asar');
      const embeddedPkg = JSON.parse(asar.extractFile(asarPath, 'package.json').toString('utf8'));
      embedded = { version: String(embeddedPkg.version), build: Number(embeddedPkg.osuMapEditorBuild) };
    } catch (e) {
      throw new Error(`回读包内 package.json 失败: ${e.message}`);
    }
    if (embedded.version !== plan.version || embedded.build !== plan.targetBuild) {
      throw new Error(`包内 build 校验失败: 期望 ${plan.version}/${plan.targetBuild}, 实际 ${embedded.version}/${embedded.build}`);
    }
    console.log(`[release] 包内 build 校验通过: ${embedded.version} · v${embedded.build}`);
  } else {
    console.warn('[release] 警告: 未找到 stage/win-unpacked/resources/app.asar，跳过包内 build 回读');
  }
  const releaseDir = path.join(ROOT, 'release');
  await fsp.mkdir(releaseDir, { recursive: true });
  const releaseExe = path.join(releaseDir, exe.name);
  try {
    await fsp.copyFile(exe.path, releaseExe);
  } catch (e) {
    throw new Error(`无法写入 ${releaseExe} (应用正在运行占用文件? 请先关闭后重试): ${e.message}`);
  }
  const stat = await fsp.stat(releaseExe);
  const sha256 = await sha256File(releaseExe);
  return { stage, exePath: releaseExe, originalExeName: exe.name, size: stat.size, sha256, embedded };
}

async function publish(plan, artifact) {
  const gh = plan.gh;
  let headSha;
  const bumped = plan.targetBuild !== plan.pkgBuild;
  let committed = false;
  if (bumped) {
    const status = worktreeStatus().split(/\r?\n/).filter(Boolean);
    if (status.length !== 1 || status[0].trim() !== 'M package.json') {
      throw new Error(`构建后工作区出现意外改动，拒绝提交:\n${status.join('\n')}`);
    }
    git(['add', 'package.json']);
    const c = git(['commit', '-m', `chore(release): ${plan.title}`], { allowFailure: true });
    if (c.status !== 0) {
      git(['reset', '-q', '--', 'package.json'], { allowFailure: true });
      throw new Error(`提交 build 改动失败: ${String(c.stderr || c.stdout || '').trim().slice(0, 400)}`);
    }
    committed = true;
  } else if (worktreeStatus().trim()) {
    throw new Error('构建后工作区不干净，拒绝发布');
  }
  headSha = git(['rev-parse', 'HEAD']).stdout.trim();
  console.log(`\n[release] 推送分支 ${plan.defaultBranch} (${headSha.slice(0, 12)})...`);
  const push = git(['push', 'origin', `HEAD:refs/heads/${plan.defaultBranch}`], { allowFailure: true });
  if (push.status !== 0) throw new Error(`git push 失败: ${String(push.stderr || push.stdout || '').trim().slice(0, 600)}`);
  let draft;
  try {
    draft = await gh('POST', `/repos/${plan.owner}/${plan.repo}/releases`, {
      tag_name: plan.tag, target_commitish: headSha, name: plan.title, body: plan.body,
      draft: true, prerelease: false, make_latest: 'true',
    });
  } catch (e) {
    throw new Error(`创建 draft release 失败: ${e.message}`);
  }
  console.log(`[release] draft release ${draft.id}: ${plan.tag}`);
  try {
    console.log(`[release] 上传便携 exe ${plan.assetName} (${(artifact.size / 1024 / 1024).toFixed(1)} MB)...`);
    const asset = await uploadAsset(plan.token, plan.owner, plan.repo, draft.id, artifact.exePath, plan.assetName);
    if (asset.digest && asset.digest !== `sha256:${artifact.sha256}`) {
      throw new Error(`上传后资产摘要不一致: 本地 sha256=${artifact.sha256}, 远端 ${asset.digest}`);
    }
    console.log(`[release] 资产上传完成: ${asset.name} ${asset.size} bytes${asset.digest ? ` (${asset.digest})` : ''}`);
    const published = await gh('PATCH', `/repos/${plan.owner}/${plan.repo}/releases/${draft.id}`, { draft: false, make_latest: 'true' });
    const finalTag = published?.tag_name || plan.tag;
    let ref = null;
    for (let i = 0; i < 8; i++) {
      try {
        ref = await gh('GET', `/repos/${plan.owner}/${plan.repo}/git/ref/tags/${encodeURIComponent(finalTag)}`);
        if (ref.object?.sha === headSha) break;
      } catch (e) {
        if (e.status !== 404) throw e;
      }
      await sleep(800);
    }
    if (!ref || ref.object?.sha !== headSha) {
      throw new Error(`发布后无法确认 tag ${finalTag} 指向提交 ${headSha} (实际 ${ref?.object?.sha || '不存在'})`);
    }
    const verify = await gh('GET', `/repos/${plan.owner}/${plan.repo}/releases/${draft.id}`);
    if (verify.draft || verify.tag_name !== plan.tag) throw new Error('发布后 release 状态异常');
    const assetCheck = verify.assets?.find(a => a.name === plan.assetName);
    if (!assetCheck || Number(assetCheck.size) !== artifact.size) throw new Error('发布后资产列表与上传结果不一致');
    const localTag = git(['tag', plan.tag, headSha], { allowFailure: true });
    if (localTag.status !== 0) console.warn(`[release] 本地 tag ${plan.tag} 创建失败: ${String(localTag.stderr || '').trim().slice(0, 200)}`);
    console.log(`\n[release] 发布成功: ${verify.html_url}`);
    console.log(`[release] tag=${plan.tag} commit=${headSha} asset=${plan.assetName} sha256=${artifact.sha256}`);
    return { verify, headSha, committed, bumped };
  } catch (e) {
    try {
      const d = await gh('GET', `/repos/${plan.owner}/${plan.repo}/releases/${draft.id}`);
      console.error(`[release] 发布中断，保留草稿 release: ${d.html_url || plan.tag}`);
    } catch { /* 保留原始错误 */ }
    throw e;
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { console.log(helpText()); return; }
  const plan = await makePlan(opts);
  console.log(`\n发布计划`);
  console.log(`  仓库: ${plan.owner}/${plan.repo} (${plan.defaultBranch})`);
  console.log(`  本地提交: ${plan.initialHead.slice(0, 12)}${plan.dirty ? '  (工作区有未提交修改)' : ''}`);
  console.log(`  版本: ${plan.version}  当前 build: ${plan.pkgBuild}  →  发布 build: ${plan.targetBuild}`);
  console.log(`  tag: ${plan.tag}`);
  console.log(`  release 标题: ${plan.title}`);
  console.log(`  上传资产名: ${plan.assetName}`);
  console.log(`  GitHub 账号: ${plan.user.login} (凭据来源: ${plan.tokenSource})`);
  if (plan.previousTag) console.log(`  上一个 release: ${plan.previousTag}`);
  console.log(`  发布说明前几行:\n${plan.body.split(/\r?\n/).slice(0, 6).map(s => `    ${s}`).join('\n')}`);
  if (plan.dirty) console.log('  注意: 工作区不干净；--dry-run 允许只查看计划，真正发布会中止。');
  if (opts.dryRun) {
    console.log('\n[release] DRY RUN：未修改工作区文件、未构建、未推送、未发布。');
    return;
  }
  if (!opts.yes) {
    if (!process.stdin.isTTY) throw new Error('非交互终端发布需要 --yes');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question('\n确认构建并发布到 GitHub? [y/N] ')).trim().toLowerCase();
    rl.close();
    if (answer !== 'y' && answer !== 'yes') { console.log('已取消'); return; }
  }
  let artifact;
  const bumped = plan.targetBuild !== plan.pkgBuild;
  let pkgRestored = false;
  try {
    if (bumped) {
      const updated = plan.pkgText.replace(/("osuMapEditorBuild"\s*:\s*)\d+/, `$1${plan.targetBuild}`);
      if (updated === plan.pkgText) throw new Error('package.json 中找不到可更新的 osuMapEditorBuild');
      await fsp.writeFile(plan.pkgPath, updated, 'utf8');
      console.log(`\n[release] package.json build → ${plan.targetBuild}`);
    }
    artifact = await packagePortable(plan, opts);
    console.log(`[release] 本地产物: ${artifact.exePath} (${(artifact.size / 1024 / 1024).toFixed(1)} MB, sha256 ${artifact.sha256})`);
    await publish(plan, artifact);
  } catch (e) {
    if (bumped && !pkgRestored) {
      // 仅在尚未提交时恢复 package.json；已提交/推送后不再改动历史
      const status = worktreeStatus(true) || '';
      if (status.split(/\r?\n/).some(l => l.trim() === 'M package.json')) {
        const log = git(['log', '-1', '--pretty=%s'], { allowFailure: true }).stdout || '';
        if (!/^chore\(release\):/.test(log.trim())) {
          await fsp.writeFile(plan.pkgPath, plan.pkgText, 'utf8');
          pkgRestored = true;
          console.error('[release] 已恢复 package.json 的 build 改动');
        }
      }
    }
    console.error(`\n[release] 失败: ${e.message}`);
    if (artifact) console.error(`[release] 已生成但未发布的本地 exe: ${artifact.exePath}`);
    process.exitCode = 1;
  }
}

main().catch(e => {
  console.error(`\n[release] 失败: ${e.message}`);
  process.exitCode = 1;
});
