# 发布流程（portable exe + GitHub Release）

发布命令：`npm run release`。不生成也不上传 manifest，更新判断继续由应用里的 `updateCheckCore` 解析 release 的 tag/name 完成。

## 发布前

1. 把要发布的改动提交到 git（工作区必须干净；脚本会列出脏文件并中止）。
2. 当前分支必须是仓库默认分支（本仓库为 `main`），且本地不要落后远端。
3. GitHub 凭据（按顺序尝试）：
   - 环境变量 `GITHUB_TOKEN` 或 `GH_TOKEN`
   - `gh auth token`（安装了 GitHub CLI 时）
   - `git credential fill` 读取已保存的 GitHub 凭据（Git Credential Manager；不打印 token）
4. 需要 GitHub 账号对仓库有 push 权限。脚本不需要安装 `gh`。
5. 本机 Node 版本需支持 `--use-system-ca`（当前使用 Node 24）；npm 脚本已经带上该参数。

## 命令

```bat
:: 只预检并打印计划，不写 package.json、不构建、不推送、不发布
npm run release:dry

:: 正式发布（自动生成发布说明：上次 release tag 之后的 commit 标题）
npm run release

:: 指定发布说明
npm run release -- --notes "本次更新内容"
npm run release -- --notes-file docs\release-notes-721.md

:: 先重建 BASS 音频 sidecar（默认复用已有 native/BassAudioSidecar/publish）
npm run release -- --with-bass

:: 非交互环境（CI）跳过确认
npm run release -- --yes

:: 上次发布在某一阶段失败后，续传同 tag 的草稿 Release（会重新构建并更新草稿目标提交）
npm run release -- --resume
```

## 脚本做了什么

1. **预检**：读取 `origin`（必须是 github.com）、当前分支、`git status --porcelain --ignore-submodules=dirty`、本地/远端 tag、GitHub 已发布 release；工作区不干净、分支不对、落后远端、无凭据、目标 tag 已存在都会中止。这里只忽略 submodule 工作区的未提交内容（测试用 upstream 克隆本身可能是脏的）；submodule 指针变化仍会阻止发布。
2. **决定 build**：
   - 基准 = `max(已发布 release 的最大 build, 已有 tag 的最大 build)`
   - 若 `package.json` 的 `osuMapEditorBuild` 大于基准，沿用（手工递增不会被重复加一）
   - 否则自动改成 `基准 + 1`（忘记递增由脚本补上）
3. **构建**：`npm run build`（tsc + vite）；`--with-bass` 时先 `npm run build:bass`。
4. **便携打包**：调用本地 `electron-builder` 的 portable 目标，输出到 ASCII 临时 stage 目录（默认 `%TEMP%\osu-editor-eb`，可用 `OSU_RELEASE_STAGE` 覆盖），避免当前工程路径含 `!`/中文时的 EPERM。最多重试 3 次。镜像默认使用 npmmirror（可用环境变量覆盖）。
5. **回读校验**：从 `stage/win-unpacked/resources/app.asar` 读出内嵌 `package.json`，断言 version 与 build 等于本次发布值；不一致直接失败。
6. **本地产物**：把 stage 的便携 exe 复制到 `release/` 原文件名。若文件被正在运行的应用占用，命令失败并提示先关闭，不自动结束进程。
7. **提交 build 改动**：仅当 build 被自动调整时，`git add package.json` 并创建 `chore(release): v0.1.4 · v721` 提交；其它文件不会被提交。
8. **推送并创建 Release**：
   - `git push origin HEAD:refs/heads/main`
   - GitHub API 创建 **draft** Release：`tag_name = v0.1.4-v721`，`target_commitish = 已推送的提交`
   - 上传资产 `osu.Map.Editor.0.1.4-v721.exe`（文件名带 build；本地 release 仍保留 electron-builder 默认名）。上传优先用 `curl`（流式文件上传；`--use-system-ca` 只影响 Node API 调用）；如果 `uploads.github.com` 解析或连接失败，脚本会通过外部 DNS（8.8.8.8 / 1.1.1.1）解析真实 IP 后让 curl 直连重试，也可用环境变量 `OSU_UPLOAD_IP` 指定 IP
   - 校验上传大小与 GitHub 返回的 sha256 digest（若返回）
   - PATCH 发布该 Release；回查 tag 对象 commit 必须等于已推送提交，release 必须非 draft 且资产存在
   - 成功后创建本地 tag（远程 tag 由 Release 创建）
9. 失败时：若 build 改动尚未提交，恢复 `package.json`；若 draft 已创建，保留草稿并打印地址，不自动删除。修复后加 `--resume` 重跑：脚本会重新构建、推送当前提交、把该草稿的 `target_commitish` 更新为当前提交，并复用已有同名且大小一致的资产或重新上传。

## 发布后的版本语义

- 发布 tag：`v0.1.4-v721`
- Release 标题：`v0.1.4 · v721`
- 上传资产：`osu.Map.Editor.0.1.4-v721.exe`
- 更新检测：应用内 `osuMapEditorBuild` 与 release tag 中的 build 比较；tag 和标题都携带同一个 build。

**不能保证的事情**：发布后在 GitHub 页面手动改 tag 或手动创建一个标签写错的 Release，脚本无法阻止，更新检测仍按那个 tag 解析。要避免这种不一致，使用 `npm run release` 创建 Release，不要在网页上手动改 tag/新建发版。

## 与 CI 的关系

当前命令在开发机执行；凭据来自本机 git credential。要让 CI 发布，在 CI 里设置 `GH_TOKEN` 并执行 `npm run release -- --yes` 即可（流水线需检出完整 git 历史与 Node 24；本地 tag/构建按上面流程）。

## 已知限制

- 默认不重建 BASS sidecar，沿用仓库已有的 `native/BassAudioSidecar/publish`；sidecar 有改动时加 `--with-bass`。
- `npm run dist:exe` 仍是原有的本地打包命令，没有 stage 处理，也没有发布/tag 逻辑；发布请用 `npm run release`。
- 发布说明默认取上次 Release tag 之后的 commit 标题（最多 60 条）；要写详细更新日志用 `--notes-file`。
- 预检忽略 `git status --ignore-submodules=dirty` 中的 submodule 工作区脏内容；如果 submodule 的提交指针变了，仍会被当作工作区改动而拒绝发布。
- 上传走 `curl`；如果当前网络的 hosts/代理只映射了 `api.github.com`、没有映射 `uploads.github.com`，脚本的外部 DNS + 直连回退可处理。也可以用 `OSU_UPLOAD_IP` 指定上传端点 IP。
