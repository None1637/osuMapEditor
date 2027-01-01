# Verifier 索引

> 开发流程、lazer 参考数值、CDP 用法与踩坑记录见 ../DEVELOPMENT.md（开发经验手册）。

## v1 (2026-07-25)
- 位置: verifier/v1/
- 运行: `cd /mnt/agents/output/app && node verifier/v1/check.mjs`
- 内容: osu解析器(物件/timing/colours)、CS/AR官方公式换算、timing查询(红/绿线/SV速度)、滑条路径(直线/三点圆弧/贝塞尔/红点分段)几何断言、serialize往返一致性。
- 首个版本。

## v2 (2026-07-25)
- 位置: verifier/v2/
- 运行: `cd /mnt/agents/output/app && node verifier/v2/check.mjs`
- 内容: 在 v1 基础上新增 — arToFadeIn 官方公式断言、绿线 kiai effects 位查询、转盘(spinner)序列化往返、kiai 标记往返保留、相同控制点重建路径一致性(节点编辑场景)。
- 与 v1 差异: 修正 AR 期望值为官方公式(AR9=600ms/AR10=450ms), 补充第二轮 UI 改动(滑条节点编辑/缩圈修复)对应的逻辑测试。

## v3 (2026-07-25)
- 位置: verifier/v3/
- 运行: `cd /mnt/agents/output/app && node verifier/v3/check.mjs`
- 内容: 保留核心回归(解析/公式/路径/往返), 新增 [Events] 背景文件名解析测试(带引号含空格、不带引号两种写法), 对应"打开.osu后加载音频与背景"改动。

## v4 (2026-07-25)
- 位置: verifier/v4/
- 运行: `cd /mnt/agents/output/app && node verifier/v4/check.mjs`
- 内容: 核心回归 + 以用户提供的真实谱面片段(Odorobo)为样例, 验证 [Editor](DistanceSpacing/BeatDivisor/GridSize/TimelineZoom)、完整 [General](Countdown/SampleSet/StackLeniency/Letterbox/WidescreenStoryboard)、[Metadata](Source/Tags/BeatmapSetID) 的解析与序列化往返保留。
- 与 v3 差异: 对应"基础数据页签"改动, 删除重复的 fadeIn/kiai 测试, 聚焦新增字段。

## v5 (2026-07-25)
- 位置: verifier/v5/
- 运行: `cd /mnt/agents/output/app && node verifier/v5/check.mjs`
- 内容: 核心回归 + 按用户提供的官方 AR 参考文档做全区间断言(AR0~11 preempt 公式、AR0=1800ms/AR10=450ms、AR5 上下 120/150ms 步进), 以及 fadeIn 严格等于 2/3×preempt。
- 与 v4 差异: 对应"缩圈速度修正 + WebAudio 采样级播放时钟 + 撤销后滑条路径缓存失效(残留修复)"改动; 播放时钟精度为运行时行为, 由浏览器冒烟测试覆盖。

## v6 (2026-07-25)
- 位置: verifier/v6/
- 运行: `cd app && node verifier/v6/check.mjs`
- 内容: M0 + M1 里程碑测试 —
  1) M0 无损往返: 以 本机Songs曲库目录 真实谱面(60 个 .osu)断言 parse→serialize→parse 两遍深度相等, [Events]/[Colours] 等未建模 section byte 级原文保留, hitSample/滑条边缘音效原始字段保留; 回归 AR/CS 官方公式、timing 查询、滑条路径。
  2) M1 AudioClock: Mock AudioContext 量子化时钟(2.9ms 量子) + 硬件漂移(0/50/500ppm) 仿真, 断言确定性锚定(start at W)+相位跟踪(EMA) 60 秒全程误差 < 1ms 且无启动瞬态(实测 max 0.55~0.67ms); heardNow 输出延迟补偿、暂停/恢复连续性、变速 0.5/0.75、ctxTimeForMapTime 排程换算。
  3) HitSoundScheduler: 事件恰好排程一次且时间正确、seek 静音、resync 不补播。
- 与 v5 差异: parser 重写为无损版(修复导出丢失 [Events] 背景行/[Colours]/可选尾字段的问题); store 集成 AudioClock + HitSoundScheduler(占位合成 hitsound), 修复"播放中 seek 丢失目标时间"bug, 新增变速播放与相位跟踪预热(tickClock)。

## v7 (2026-07-25)
- 位置: verifier/v7/
- 运行: `cd app && node verifier/v7/check.mjs`
- 内容:
  1) lifecycle 物件生命周期(修复"播放模式下滑条延迟数秒才消失"bug): slider/circle/spinner 的时长与结束时间(滑条时长 = pixelLength/速度×重复数, 含绿线 SV 变速减半)、淡入(preempt~fadeIn 线性)/滞留/结束后 240ms 线性淡出曲线全区间断言、isVisibleAt 渲染窗口边界(旧逻辑为 end+800ms 且全程 alpha=1)。
  2) library.parseQuickMetadata: TitleUnicode/ArtistUnicode 优先与回退、Mode 解析、缺省 Mode=0; 并对 本机Songs曲库目录 20 个真实谱面抽查(20/20 解析出标题; 真实谱面 Version 可能为空, 如 "+ - O.T.N")。
  3) 源码回归: renderer.ts 已接入 lifecycle 且旧 end+800ms 窗口移除。
- 与 v6 差异: 新增 src/osu/lifecycle.ts(纯函数) 并接入 renderer; 修复了测试发现的淡入区间被 guard 错误归零的真 bug (dt < -preempt+fadeIn 直接 return 0); 新增 src/osu/library.ts(File System Access 曲库) 与 SongLibrary 选歌界面。

## v8 (2026-07-25)
- 位置: verifier/v8/
- 运行: `cd app && node verifier/v8/cdp-smoke.mjs` (需 7100 dev server 已启动; 用本机无头 Edge + CDP 驱动真实 app)
- 内容: 浏览器级冒烟测试 — 注入 mock FileSystemDirectoryHandle(50 个歌曲目录), 验证曲库面板打开→选择目录→扫描渲染→点目录出难度列表全链路, 断言无 UI 错误/无未捕获异常/无页面异常; 收集 console 与 unhandledrejection。
- 背景: 用户报告内嵌预览中"选择目录后无反应无报错"; 该测试证明代码路径在真实 Chromium(Edge) 中工作正常, 问题定位为 Kimi 内嵌预览环境特有(showDirectoryPicker 选择后误报 AbortError, 已加无参数重试; 拖拽通道确认可用)。对应改动: SongLibrary 增加面板底部诊断日志(逐步可见)、Songs 文件夹拖拽导入备选通道(webkitGetAsEntry, 不依赖 showDirectoryPicker)、IDB 操作全部非阻塞+超时。
- 第二轮(2026-07-25): 新增断言 — 滚动容器高度被约束(修复 flex 子元素缺 min-h-0 导致容器撑到内容高、无法滚动且全量渲染的真 bug)、难度数徽标懒加载。对应改动: 左侧目录行难度数徽标(可视行懒加载+会话缓存)、右侧背景缩略图预览(getDirBackgroundUrl)、library 新增 countDifficulties/findFileInDir, ResizeObserver 跟踪列表高度。

## v9 (2026-07-25)
- 位置: verifier/v9/
- 运行: `cd app && node verifier/v9/check.mjs`
- 内容: hitsound 采样解析纯函数(parseHitSample "normalSet:additionSet:customIndex:volume" 段、setName/setNumFromGeneral、stemCandidates 序号候选与回退、soundsForHitSound 位标志、SAMPLE_FILE_RE 文件名正则) + fs 适配 FsDirLike 对真实曲库(本机Songs曲库目录)跑 collectSampleFiles(实测 15 个目录中 5 个含自定义采样共 64 个文件) + 合成占位音彻底移除的源码回归(store 不再引用 createHitSoundBuffers)。
- 对应改动: 应用户"默认音效太吵"要求, 删除全部合成 hitsound; 改为播放谱面目录/osz/同批拖入的真实采样(soft/normal/drum × hitnormal/whistle/finish/clap, 支持自定义序号 2+ 与回退), sample set 按 物件 hitSample → timing point → [General] SampleSet 逐级继承。后续补充: 从 ppy.osu.Game.Resources(nupkg, 解析 PE/CLI 元数据 + ManifestResource 表精确提取)拿到 osu! 经典默认 hitsound 12 个 wav 分发于 public/samples/, 回退链 = 谱面自定义(序号回退) → 默认同 set → 默认 normal 同音效; v9 回归断言 12 个文件均为有效 RIFF WAV。已知限制: 滑条边缘音效/slidertick/sliderslide/采样音量未实现。

## v10 (2026-07-25)
- 位置: verifier/v10/
- 运行: `cd app && node verifier/v10/check.mjs`
- 内容: planSliderSounds 纯函数全区间测试 — 边缘 repeat 音(无 edgeSounds 时继承物件 hitSound 位标志; edgeSoundsRaw "0|2|4"/edgeSetsRaw "0:0|2:2|3:3" 逐端点覆盖 set; hitnormal 始终伴随附加音)、hitSample 自定义序号主候选+回退(空 edge 字段占位 ",,,")、slidertick 节拍点(tickRate=2 且 span=beatLength 时每 span 内 250ms 间隔 1 个 tick)、绿线 SV 2x 下 span 减半边缘时刻同步提前、slide 循环区间; 默认滑条采样 6 个 wav(取自用户本机 osu! hitsound 目录)有效性; store 循环音接线回归(tickSlideLoops/stopSlideLoops/resyncLoops + pause 停止循环)。
- 对应改动: store 接入滑条音效全家桶 — 边缘/tick 事件进 HitSoundScheduler 采样级排程; sliderslide 以 loop AudioBufferSourceNode 按 250ms lookahead 排程并在 endMs 精确 stop, pause/seek/换谱立即停止全部活动循环; 默认采样加载清单扩展为 18 个(12 hitsound + 6 滑条)。

## v11 (2026-07-25)
- 位置: verifier/v11/
- 运行: `cd app && node verifier/v11/check.mjs`
- 内容: hitsound 与 osu! 行为对齐 (参照 lazer 源码逐项核对) —
  1) 音量: hitSample.volume > 0 覆盖 timing point volume, 否则用 timing point (绿线优先) volume; 下限 5% (lazer DrawableHitObject.MINIMUM_SAMPLE_VOLUME); 播放时经 GainNode 应用 (v11 前全程 100% 音量是"特别吵"主因)。
  2) 滑条 hitSample 只取 bank (lazer ConvertHitObjectParser banksOnly=true): 头/边缘节点音量 = 节点时刻 timing point volume, hitSample.volume 对滑条不生效 (stable 一致)。
  3) slidertick 距离制排布 (lazer SliderEventGenerator, v11 前错误地按 beatLength/tickRate 时间间隔): tickDistance = velocity×beatLength/tickRate (SM1.4/500ms/rate1 → 140px), 距端点 velocity×10ms 等效距离内不排, 反向 span 时刻镜像; SV 2x 下 tickDistance 同步翻倍。
  4) 头节点继承 edgeSounds[0]/edgeSets[0] (v11 前头部恒用物件 hitSound)。
- 对应改动: hitSounds.ts (objectVolume/clampVolume/sampleVolumeAt + planSliderSounds 增加 head/volume + sliderTickPoints 共享几何), HitSoundScheduler/store (HitSoundEvent.volume + GainNode 接线, 循环音同应用音量)。

## v12 (2026-07-25)
- 位置: verifier/v12/
- 运行: `cd app && node verifier/v12/check.mjs`
- 内容: 皮肤系统 — public/skin/ 24 个 PNG 有效性 (来源 osu!droid 客户端 assets/gfx, osu! 经典皮肤同款); skin.ts 文件加载+程序化回退+tintedSprite 乘算着色+withAlpha+getSkin 单例; renderer.ts osu! 着色规则 (hitcircle 白底乘算 combo 色 / overlay 原色, 不能反过来)、sliderstart/endcircle 专用贴图、距离制 tick 渲染 (sliderscorepoint)、reversearrow 朝右直接按切线角旋转、转盘三件套; Timelines.tsx 时间轴物件皮肤化 (combo 色贴图 + 折返箭头)。
- 对应改动: 重写 skin.ts/renderer.ts; EditorCanvas 改用 getSkin 单例; 时间轴圆点从纯色改皮肤贴图。

## v13 (2026-07-25)
- 位置: verifier/v13/
- 运行: `cd app && node verifier/v13/cdp-skin.mjs` (需 7100 dev server 已启动)
- 内容: 浏览器级皮肤渲染验证 — 无头 Edge 打开 app (自动加载演示谱面), 断言 7 个关键皮肤图全部可加载; 游玩区 canvas 像素分析含 combo 色着色像素 (24725) 与白色 overlay/数字像素 (4597); 顶部时间轴含 combo 色物件贴图; 播放 1.6s 后仍有着色物件 (滑条球/tick 期间); 全程无页面异常; 截图存档 verifier/runs/v13-paused.png / v13-playing.png 供人工复核 (人工确认: combo 色圆圈+皮肤数字、白描边滑条身+着色轨道、蓝色滑条球+金色跟随圈、折返箭头、tick 白点均正常渲染)。

## v14 (2026-07-25)
- 位置: verifier/v14/
- 运行: `cd app && node verifier/v14/cdp-audio-dump.mjs` (需 7100 dev server 已启动)
- 内容: 浏览器级 hitsound 事件表插桩 — store 新增 debugState()/debugLog 调试设施(保留), 无头 Edge 播放演示谱面 3s, 断言排程事件数与谱面内容逐一吻合(14 条/3s: hitnormal/tick/loop 比例正确)、0 MISS、全走 def:normal-* 回退、volume=80 (timing point), sliderslide loop 每条只启动一次。
- 对应改动: 修复"音效特别吵"真凶 — EditorCanvas 渲染循环每帧 store.emit() bump version, 而 rebuildEventsIfDirty 以 version 为失效键 → 每帧重建事件表 + resync → 250ms lookahead 内事件每帧重复排程(修复前 196 事件/3s, 十几层叠加 + slide 循环每帧重启 = 噪音墙)。修复: store 拆分 dataVersion (仅 emit() 递增) 与 version, 新增 emitPlayback() (播放中高频 UI 刷新不使事件表失效), rebuildEventsIfDirty 改用 dataVersion, EditorCanvas 播放帧改调 emitPlayback()。

## v15 (2026-07-25)
- 位置: verifier/v15/
- 运行: `cd app && node verifier/v15/check.mjs`
- 内容: 滑条编辑对齐 lazer + 皮肤文件夹选择与记忆 —
  1) computePendingPath 纯函数单测 (tests.ts, esbuild 打包执行): inferSegmentType 段内 1~2 点 L / 3 点 P / 4+ B (lazer updatePathType); 长度=路径几何全长 (不再强制一拍长); 红点分段控制点加倍且 raw 在红点处恰好衔接一次; 末尾红点不加倍; cursor 幻影点参与预览但不进导出 controlPoints, 贴近末点 2px 内忽略。
  2) 源码接线断言: renderer.renderPlayfield 第三参 cursor + drawPendingSlider 真实滑条身预览; EditorCanvas 点末点(<8px)切换红锚点、finishSlider 用几何全长(锁定间距时吸附最近整拍)、旧直线幽灵预览已删。
  3) 皮肤目录: library.ts 泛化 pickDir/restoreDir + KEY_SKIN_DIR/pickSkinDir/restoreSkinDir/forgetSkinDir (IndexedDB 持久化 FileSystemDirectoryHandle); skin.ts applySkinFromDir (SKIN_FILES+default-0..9 逐字段加载, @2x 优先, 缺失保留程序化回退, objectURL 统一释放) + resetSkinToDefault; store.ts applySkinSamples (皮肤 hitsound 覆盖同名默认 stem, 迟到的内置默认采样不回写) + resetSkinSamples; SkinPicker 面板 (选择/拖拽/授权/恢复默认) + App.tsx 工具栏入口与启动时静默恢复已授权皮肤。
- 对应改动: sliderPath.ts/renderer.ts/EditorCanvas.tsx (滑条放置), library.ts/skin.ts/store.ts/SkinPicker.tsx/App.tsx (皮肤系统)。

## v16 (2026-07-25)
- 位置: verifier/v16/
- 运行: `cd app && node verifier/v16/check.mjs`; `node verifier/v16/cdp-memory.mjs` (需 7100 dev server 已启动)
- 内容: 曲库目录记忆修复 — 用户报告"选完曲库目录后不关闭浏览器, 重开曲库面板仍要重选"。根因: 持久化完全依赖 IndexedDB, idbPut 失败被静默吞掉, idbGet 挂起 2s 超时按无记录处理, 会话内无任何兜底。修复: library.ts 模块级会话记忆 (memSongsDir/memSkinDir, 选择/拖拽立即写入, restore 优先命中, 同会话 handle 保持授权), IDB 写入改为有界等待(2s)且结果经 getLastPersistError 可见, 恢复失败原因经 getLastRestoreReason 可见, 新增 idbSelfTest 自检(面板无记录时自动跑并显示)。CDP 端到端: mock 50 歌曲目录 → 选择 → 关面板 → 重开 → 自动恢复并重扫 50 行不再要求选择; 持久化结果日志可见(mock handle 不可 clone 时正确显示 DataCloneError 诊断); headless Edge IDB 自检 ok。
- 对应改动: library.ts (rememberSongsDir/rememberSkinDir/getRemembered*/idbSelfTest/getLastPersistError/getLastRestoreReason, pickDir 有界持久化, restore* 记忆优先, forgetSkinDir 清记忆), SongLibrary.tsx (会话记忆兜底 + 诊断日志 + 拖拽写记忆), SkinPicker.tsx (同)。v15 断言同步修正 (pickSongsDir/pickSkinDir 改 async)。

## v17 (2026-07-25)
- 位置: verifier/v17/
- 运行: `cd app && node verifier/v17/check.mjs`; `node verifier/v17/cdp-latency.mjs` / `node verifier/v17/cdp-transform.mjs` (需 7100 dev server 已启动)
- 内容:
  1) hitsound 排程延迟修复 — 用户报告"播放中物件音效明显延迟"。根因: AudioClock.ctxTimeForMapTime 误把目标时刻再减 phaseSec; phaseSec 是 perf 时钟与 ctx 时钟的原点差 (真实浏览器 ≈ -(页面加载到 ctx 启动的秒数), 首次按播放才 resume 时可达数秒~数十秒), 导致全部 hitsound (含 sliderslide 循环) 统一推迟该时长。v6 mock 两时钟同原点 (phaseSec≈0) 从未暴露。修复: 锚点 phaseStartSec 本就是 ctx 时刻, 排程时刻直接线性外推, 与相位估计无关。CDP 复现 (修复前): 事件表全部 12 个事件统一晚 452.7ms = |phaseSec| 分毫不差; 修复后 12/12 精确匹配, max 误差 0.0ms。单测回归: 非零原点 (ctx 晚 30s 启动) + 500ppm 漂移下排程时刻严格等于 W+(t-t0)/rate。
  2) P0-1 框选 + 多选变换 — 新增 src/osu/transform.ts 纯函数 (selectionCenter/rotateObjects/flipObjects/scaleObjects/objectsInRect): 围绕选区包围盒中心旋转/镜像/缩放, 滑条全部控制点整体变换 (curvePoints 绝对坐标, 旧拖拽只动头部会拉变形, 一并修复), 缩放同步 pixelLength, 转盘位置固定不参与。EditorCanvas 空白处拖拽框选 (Shift 追加, 实时更新, 点击空白仍清空); store.rotateSelected/flipSelected/scaleSelected (一次操作一次 undo); Ctrl+G 旋转 90° (Shift 逆时针) / Ctrl+H 水平 / Ctrl+J 垂直镜像; Inspector 变换按钮 (±90°/镜像/±10%)。选择集刷新改走 emitSelection 不再 bump dataVersion (框选期间不再每 mousemove 重建 hitsound 事件表)。
  3) CDP 端到端: 真实鼠标事件框选 23 物件与 objectsInRect 逐一吻合, Shift 追加 23->24, 旋转 22/24 变化 (2 转盘不参与), 滑条控制点整体旋转, undo 完整还原, 点击空白清空。
- 对应改动: AudioClock.ts (ctxTimeForMapTime 修复), transform.ts (新), store.ts (变换方法 + emitSelection), EditorCanvas.tsx (框选 + 滑条整体拖拽), App.tsx (快捷键), Inspector.tsx (变换面板)。

## v18 (2026-07-25)
- 位置: verifier/v18/
- 运行: `cd app && node verifier/v18/check.mjs`; `node verifier/v18/cdp-visual.mjs` (需 7100 dev server 已启动)
- 内容: 三项渲染对齐 lazer (ppy/osu master 源码逐项核对) —
  1) 编辑区物件尺寸: 依据 OsuHitObject(OBJECT_RADIUS=64, Radius=64*Scale) 与 LegacyMainCirclePiece(贴图盒子=OBJECT_DIMENSIONS), hitcircle/overlay/滑条头尾/折返箭头贴图盒子统一为精确 2r (r=54.4-4.48*CS), 删除历史遗留的 1.12 补偿放大 (圆圈曾整体大 12%); 数字高 = 52px/128 盒子, 字距 = 字宽+HitCircleOverlap(-2) 即 33/35; 跟随圈 = FOLLOW_AREA(2.4)x; 命中放大 1.4x (legacy_fade_duration 240ms); EditorCanvas 幽灵预览同步。
  2) 上方时间轴: 按 TimelineHitObjectBlueprint 重写 — circle_size=32px 圆头圆角条 (ExtendableCircle, 端帽超出时间范围 16px), 时长物件水平渐变 Lighten(0.4), 圆头内 combo 序号 (字号 circle_size*0.5, ForegroundTextColourFor 对比色), 折返节点 = circle_size/4 (8px) 小圆, 选中 = 黄色边框 (OsuColour.Yellow); 弃用皮肤贴图渲染 (v12 断言同步修正)。
  3) 选中滑条控制点连接线: 按 PathControlPointConnection (SmoothPath, PathRadius=1) 用 2px 白线依次连接全部控制点, 直观呈现贝塞尔/圆弧控制多边形, 画在白色手柄点之下。
- CDP: 弦中点白色线像素命中 (53/60), 时间轴物件条高实测 36px (含边框, 旧版 16px), 截图 verifier/runs/v18-editor.png 人工复核通过; v13 皮肤渲染回归通过。

## v19 (2026-07-25)
- 位置: verifier/v19/
- 运行: `cd app && node verifier/v19/check.mjs`; `node verifier/v19/cdp-visual.mjs` (需 7100 dev server 已启动)
- 内容: 滑条身宽度/分层对齐 lazer LegacySliderBody (经典皮肤) — 用户报告"滑条明显比单点粗"。根因: 旧实现白描边宽 2.1r (大于单点直径 2r) 且轨道下有 rgba(18,18,26,0.9) 暗底层。依据本地 osu/ 克隆逐项核对: PlaySliderBody.PathRadius = OBJECT_RADIUS*Scale → 滑条身总宽 = 2r 与单点同宽; LegacySliderBody.ColourAt (position 0=最外缘→1=圆心): shadow_portion=5/64≈0.078 外缘阴影, border_portion=0.1875 白边 → 白边外径 1.844r, 轨道外径 1.625r; 轨道 = (SliderTrackOverride ?? combo色).Opacity(0.7) 径向 Darken(0.1)→Lighten(0.5) (Colour4.Lighten: amount×0.5 后 c*(1+0.5a)+a)。实现: renderer.ts 抽出 strokeSliderBody 五层 (外缘阴影 2r / 白边 1.844r / 轨道 1.625r Darken(0.1) / 1.1r 过渡 / 0.6r Lighten(0.5)), drawSlider 与 drawPendingSlider 共用, 删除暗底层。
- CDP: 页面内隔离 P 滑条 (删除其他物件避免缩圈干扰) 后垂直扫描线实测横截面 — 总宽 1.824r (期望 1.844r, 旧版 2.1r), 轨道 1.623r (期望 1.625r), 白边环 0.20r (期望 0.22r), 轨道中心 max 通道 179 (内部暗, 带 combo 色调); 截图 verifier/runs/v19-slider.png 人工复核: 滑条身与头尾圆圈同宽, 白边亮环 + 内部暗色渐变轨道与 lazer 一致。回归: v12/v15/v17/v18 check 全绿。
- 修订 (同日, 用户报告"内部太亮, lazer 内部是暗的仅边缘亮"): 初版把白边整条描边垫在 0.7 alpha 轨道下, 白色衬底把内部洗白 (中心 max 253)。改为离屏合成 (paintSliderBody + sliderBodySprite): 白边整条描边后 destination-out 镂空内部成环 → 轨道用 destination-over 窄->宽不透明渐变垫进镂空 → destination-out 0.3 把轨道区域统一降到 0.7 alpha, 内部透出深色游玩区背景; 已放置滑条按物件 id 缓存离屏结果 (invalidatePath 同步失效), 放置预览用共享 scratch canvas 不缓存。
- 修订 2 (同日, 用户报告"滑条边缘锯齿严重"): 离屏位图原按 osu 原生分辨率 (1 osu px = 1 位图像素) 绘制, 主画布变换为 dpr*scale (通常 2~4x), drawImage 放大后边缘锯齿。修复: sliderBodySprite 按 g.getTransform().a 超采样 (钳制 [1,4]) 高分绘制再 drawImage 缩回 osu 坐标矩形, 缓存 key 含超采样倍数; 放大截图复核边缘平滑无阶梯。
- 修订 3 (2026-08-09, 用户要求对齐 stable 观感试看): 轨道基色改纯黑, lazer 三级离散渐变描边与 lazerLighten 公式**整段注释备查** (renderer.ts paintSliderBody; 恢复 lazer 观感 = 取消注释 + 删 '#000' 填充行)。check/CDP 断言同步: 扫描线黑轨道 = 比背景暗的像素 (0.7 alpha 纯黑叠背景), 中心须为中性黑灰 (通道差 ≤12); v38/v39 滑条身探针改双向判据 (亮于背景=白边 或 暗于背景=黑轨道); v93 缩略图墨迹探针从粉色轨道改白边环白色墨迹。
- 对应改动: renderer.ts (paintSliderBody/sliderBodySprite/bodyCache/lazerLighten, drawSlider/drawPendingSlider 滑条身重写)。

## v20 (2026-07-25)
- 位置: verifier/v20/
- 运行: `cd app && node verifier/v20/check.mjs`; `node verifier/v20/cdp-persist.mjs` (需 7100 dev server 已启动)
- 内容: 曲库/皮肤目录跨会话记忆修复 — 用户报告"每次刷新浏览器都忘记之前选的目录, 日志提示无已保存的目录记录"。排查: verifier/v19/cdp-idb-probe.mjs 实验证明标准 Chromium 下 FileSystemDirectoryHandle 经 IndexedDB 跨整页刷新往返正常 (含 queryPermission), 排除机制本身; 推断根因为**早期版本遗留的同名 v1 库不含 settings store** — openDB 硬编码 v1 时 open 成功 (版本相同不触发 upgrade), 但 transaction('settings') 抛 NotFoundError, 写入静默失败, 每次刷新自然"无记录"。修复 (library.ts):
  1) openDB 升 DB_VERSION=2, onupgradeneeded 改 objectStoreNames.contains 守卫补建 settings — 陈旧库自动补 store, 存量正常库不会因重复 createObjectStore 抛 ConstraintError (此守卫必需, 否则反而破坏正常用户);
  2) idbPutVerified 写入后立即读回校验, pickDir 改用它 (3s 有界等待 + 迟到拒绝吞掉), 落库失败当场经 getLastPersistError 可见, 不再"以为存上了实际没存上"。
- CDP 端到端: 场景 A 预建只含 legacy store 的 v1 陈旧库 → 应用加载后 idbSelfTest=ok, 库升 v2 且 settings/legacy 并存, sentinel 数据未丢; 场景 B 写入 OPFS 目录句柄 → 整页刷新 → restoreSongsDir() 恢复出 kind=directory granted=true。v16 cdp-memory 回归通过。
- 对应改动: library.ts (DB_VERSION/openDB 守卫/idbPutVerified/pickDir)。

## v21 (2026-07-25)
- 位置: verifier/v21/
- 运行: `cd app && node verifier/v21/check.mjs`; `node verifier/v21/cdp-drop.mjs` (需 7100 dev server 已启动)
- 内容: 拖拽导入的目录也可跨会话记忆 — v20 修复后用户仍报告"刷新后无已保存的目录记录 (IndexedDB 中无记录)"。根因 (与 v20 的 schema 问题是两个独立缺陷): 用户实际走**拖拽通道**导入 (picker 异常时 UI 也主动引导拖拽), 而旧实现 dirHandleFromDrop 用 webkitGetAsEntry, 返回的 FileSystemDirectoryEntry 无法结构化克隆进 IndexedDB, 代码注释明写"拖拽句柄无法持久化", 每次刷新必然无记录。修复:
  1) library.ts 新增 dirHandleFromDropEx — 优先 DataTransferItem.getAsFileSystemHandle() (Chrome/Edge 86+), 返回的原生 FileSystemDirectoryHandle 可入 IndexedDB; 旧 API 回退 native=null 仅会话内;
  2) 抽出 persistDirHandle 共用 (选择器/拖拽同一 写入+读回校验 链), 导出 persistSongsDirHandle/persistSkinDirHandle;
  3) SongLibrary/SkinPicker 拖拽处理器改 async: 拿到原生句柄即落库 + 会话记忆带 native, 日志显示"目录已记住 (下次自动恢复)"或具体失败原因; v16 两处旧断言同步修正 (remember*Dir(d, null) -> (d.dir, null))。
- CDP 端到端: 环境能力探测 (getAsFileSystemHandle=function) → mock DataTransferItem 走 dirHandleFromDropEx 拿到 native=directory → persistSongsDirHandle=ok → 整页刷新 → restoreSongsDir 恢复 kind=directory granted=true。回归: v12/v15/v16/v17/v18/v19/v20 check 全绿, v16 cdp-memory 通过。
- 对应改动: library.ts (dirHandleFromDropEx/persistDirHandle/persist*DirHandle), SongLibrary.tsx, SkinPicker.tsx。

## v22 (2026-07-25)
- 位置: verifier/v22/
- 运行: `cd app && node verifier/v22/check.mjs`; `node verifier/v22/cdp-perm.mjs` (需 7100 dev server 已启动)
- 内容: 曲库恢复"待授权"时授权按钮不显示 — 用户报告刷新后日志"已恢复目录「Songs」, 权限=待授权"但面板无授权按钮。根因: SongLibrary JSX 三态为 `{!root ? 选择页 : permNeeded ? 授权页 : 列表页}`, 而恢复流程 granted=false 分支只 setPermNeeded(true) 从不 setRoot — root=null 永远命中选择页分支, 授权页不可达。修复: 恢复成功即无条件 setRoot (授权分支依赖 root 非空), granted 才 startScan。SkinPicker 对照检查无此问题 (授权按钮只看 permNeeded)。
- CDP 端到端: IDB 预置 OPFS 句柄 + monkeypatch FileSystemDirectoryHandle.prototype.queryPermission 强制 'prompt' → 开曲库面板 → 授权按钮可见且不再错显选择页 → 点击授权 → 进入列表视图。回归: v16/v20/v21 check + v16 cdp-memory 全绿。
- 对应改动: SongLibrary.tsx (恢复分支 setRoot)。

## v23 (2026-07-26)
- 位置: verifier/v23/
- 运行: `cd app && node verifier/v23/check.mjs`; `node verifier/v23/cdp-stack.mjs` (需 7100 dev server 已启动)
- 内容: P0 物件堆叠 (stacking) 渲染 — 时间窗内位置接近 (<3 osu px) 的物件显示时逐层向左上偏移。算法逐行移植 lazer `osu.Game.Rulesets.Osu/Beatmaps/OsuBeatmapProcessor.cs` applyStacking (BeatmapVersion>=6 新算法, 本项目谱面均 v14): STACK_DISTANCE=3; stackThreshold = floor(preempt)*stackLeniency (preempt 用 arToPreempt); 反向主循环中 HitCircle 分支向上找同位置前物件 StackHeight+1 (时间比较 `(int)objectI.StartTime - (int)endTime > threshold` 整数截断对齐 stable), 遇滑条且其几何 EndPosition 距当前物件 <3 触发负堆叠特例 (链上物件 StackHeight -= offset, 显示在滑条尾下/右); Slider 分支从该滑条起 ALWAYS 正向堆叠 (前物件 EndPosition 距滑条头 <3 则 +1); Spinner 跳过。方向确认: 反向循环 `objectN.StackHeight = objectI.StackHeight + 1`, objectN 时间更早 → 越早的物件 StackHeight 越大、往左上 (-x-y) 让, 最晚的在原地 (SH=0)。偏移 = StackHeight * r * -0.1 同施于 x/y (lazer StackOffset = StackHeight*scale*-6.4, scale=r/64), r=csToRadius(cs)。GetEndTime: circle=time, slider=time+length/velocity*slides (sliderVelocityAt), spinner=endTime; slider EndPosition = getSliderPath positionAt(length) 几何末端 (不考虑折返)。
- 实现: 新增 src/osu/stacking.ts (computeStackHeights/computeStackOffsets 纯函数); getSliderPath 带缓存从 renderer.ts 挪到 sliderPath.ts (renderer re-export 兼容旧调用, invalidatePath 仍清 bodyCache, 避免 stacking→renderer 循环 import); RenderCtx 新增 stackOffsets, drawCircle 位置加偏移, drawSlider 整体 g.translate (滑条身/头尾/折返箭头/tick/滑条球), 选中高亮虚线与控制点手柄随偏移, pending 预览不偏移; EditorCanvas 按 store.getDataVersion() (新增只读访问) 缓存重算偏移, 点击命中/控制点手柄命中/框选 (objectsInRect 新增可选 offsets 参数) 均用堆叠后位置, 拖拽/放置仍存原始坐标; Timelines 不变。
- 实测: 单测 9 组 (两/三连堆方向 2/1/0、阈值边界 Δ=600 堆/601 不堆 (leniency=1)、距离边界 2.9 堆/3.0 不堆、滑条末端负堆叠 SH=-1、折返滑条仍按几何末端堆叠、spinner 不参与、滑条头正向堆叠); CDP 注入 3 个同位置 circle (5000/5100/5200) + 远处参照圆, 对角线饱和度探针实测: 堆叠组比参照圆向左上多伸出 7.34 osu px (理论 2 层 × 0.1r = 7.296), 右下端齐平 (差 0.00), 无页面异常; 截图 verifier/runs/v23-stack.png 人工复核: 三层 circle 依次向左上错开、最早的 "1" 在最上层, 与 stable 观感一致。回归: v12/v15/v17/v18/v19/v20/v21/v22 check 全绿, `npx tsc -b` 通过。
- 对应改动: stacking.ts (新), sliderPath.ts (getSliderPath/invalidateSliderPath), renderer.ts (RenderCtx.stackOffsets + 三处绘制偏移 + re-export), store.ts (getDataVersion), transform.ts (objectsInRect offsets), EditorCanvas.tsx (偏移缓存/渲染/命中)。

## v24 (2026-07-26)
- 位置: verifier/v24/
- 运行: `cd app && node verifier/v24/check.mjs`; `node verifier/v24/cdp-hitsound.mjs` (需 7100 dev server 已启动)
- 内容: P0 hitsound 快捷键 + Inspector hitsound 编辑。快捷键对齐 lazer/stable (lazer 本地克隆 `osu.Game/Screens/Edit/Compose/Components/...` 同套键位): Q=toggle newCombo (只切 newCombo 位, ComboSkip 不动), W/E/R=toggle hitSound 的 whistle(2)/finish(4)/clap(8) 位, 作用于全部选中物件, 无选中无操作, 输入框聚焦时不触发 (复用现有 INPUT/SELECT/TEXTAREA guard), 一次按键=一次 undo 快照。Inspector 新增 Hitsound 区块 (单选/多选均显示): whistle/finish/clap 三 checkbox (normal 位是缺省不做), normalSet/additionSet 下拉 (0=Auto 继承/1=Normal/2=Soft/3=Drum), customIndex (≥0, 0=无) 与 volume (0=继承 timing point, 否则钳制 5~100) 数字输入; 多选批量应用, 值不同显示"混合"占位, 修改统一应用到全部选中物件; hitSample 编辑保留原 filename 段, 全默认 (0:0:0:0) 且无 filename 时 hitSampleRaw 置 undefined -> 序列化省略该字段 (.osu 格式允许省略, parser 原样保留既有"0:0:0:0:"行不改)。所有编辑只改数据不改几何: emit() bump dataVersion -> hitsound 事件表自动重建, 不碰滑条路径缓存; 滑条 edgeSounds/edgeSets 逐端点覆盖不在本期, 未动。
- 实现: store.ts 新增 applyToSelected (pushUndo+emit 共用骨架, 仿 applyTransform) + toggleSelectedHitSound/toggleSelectedNewCombo/setSelectedHitSoundBit/applyHitSampleToSelected; hitSounds.ts 新增纯函数 hitSampleFilename/buildHitSampleRaw; App.tsx 注册 Q/W/E/R (无修饰键分支, guard 在前) + 帮助面板条目; Inspector.tsx 新增 HitSoundPanel (data-hs 标记供 CDP 定位), 多选视图也挂载。
- 实测: check.mjs 纯函数 5 组 (位 toggle/ newCombo flags=5 与 comboSkip=2 保留/ buildHitSampleRaw 省略与 filename 保留/ serializeOsu 往返 hitSound 位与 hitSample 字段/ 多选批量语义) + 接线断言 (store 方法/快捷键注册/Inspector 区块/guard 顺序/不失效几何缓存) 全绿; CDP 端到端 19 断言: W 置 whistle 位且一次 undo 还原、E/R 叠加、Q 翻 newCombo 且 comboSkip 不动、多选按 W 三物件批量置位一次 undo 全还原、输入框聚焦按 W 不触发、Inspector 改 volume/customIndex/normalSet 得 hitSampleRaw="3:0:2:80:" 且三次 undo 逐步撤销 (末次全默认字段省略)、checkbox 置位/清位、全程无页面异常; 截图 verifier/runs/v24-inspector.png 人工复核: Hitsound 区块三 checkbox + 双下拉 + 双数字输入布局正常。回归: v12/v15/v17/v18/v19/v20/v21/v22/v23 check 全绿, `npx tsc -b` 通过。
- 坑: ① CDP 页面代码多个 Runtime.evaluate 共享全局作用域, 顶层 const 重复声明抛 SyntaxError — 页面代码一律包 IIFE 且尾表达式显式 return; ② Inspector 内联组件每次 emit 重渲染会整棵替换 DOM 子树, CDP 连续操作同一节点需每次重新 querySelector (既有 Num 输入同款, 逐键失焦为已知既有模式); ③ 测试脚本自身 bug: R 键步骤已置 clap 位, checkbox 断言需按"清位再置位"写。
- 对应改动: store.ts, clock/hitSounds.ts, App.tsx, Inspector.tsx。

## v25 (2026-07-26)
- 位置: verifier/v25/
- 运行: `cd app && node verifier/v25/check.mjs`; `node verifier/v25/cdp-nodes.mjs` (需 7100 dev server 已启动)
- 内容: P0-4 已建滑条的节点编辑 (选中单个滑条 + 选择工具时生效) —
  1) 插入节点: 点击控制点连接线 (白色多边形线段, 距线段 <6 osu px) → 按投影参数 t 在线段最近点插入白色控制点 (坐标取整, 红锚点零长线段跳过, 手柄 10px 命中优先于线段);
  2) 删除节点: 右键点击手柄 → 删除; 头部不可删 (v400 起改为可删: 下一点变新头), 删到少于 2 个点不可删; 红锚点 (连续相同坐标对) 成对删除 (命中对中任意一个都删整对);
  3) 白/红切换: 左键点击手柄且位移 ≤4px (未拖拽) → 切换; 头部不可切换; 白→红在该点后复制相同坐标点形成重复对, 红→白把重复对合并成一个点;
  4) curveType 解析 `resolveSliderCurveType`: 有红点 → 'B' (v15 放置规则同款); 原类型仍合法则保持 ('P' 恰好 3 点合法, 'L'/'B'/'C' ≥2 点合法), 'P' 点数不符按 inferSegmentType 降级 (2→L, 4+→B);
  5) 三个操作均一次 pushUndo + invalidatePath + emit (bump dataVersion, tick 事件重建), 改完滑条保持选中; 点击切换复用 mousedown beginDrag 的快照作为本次 undo, 不可切换时 store.undo() 弹出空快照; 节点拖拽改形 (>4px) 行为不变。
- 实现: sliderPath.ts 新增纯函数 nearestOnSegment/insertSliderPoint/deleteSliderPoint/toggleSliderPointRed/resolveSliderCurveType/isRedPairPoint/hasRedPair (点列含头部 pts[0], 红锚点 = 连续相同坐标对); EditorCanvas.tsx 接线 (nodeDragRef 加 startX/startY/moved, onMouseDown 线段命中插入, onMouseUp 未拖拽切换, onContextMenu 右键删除, applySliderPoints 写回 x/y/curvePoints/curveType)。
- 实测: 纯函数 10 组断言 (投影/插入下标/删普通点/删红点对/两点下限/头部保护/白红互切/P 降级与保持); CDP 真实鼠标事件: 线段中点点击 curvePoints 3->4 且新点在 (200,100) 正确下标, 点击切红 4->5 形成 (200,100) 重复对且 curveType=B, 右键红点对 5->3 成对删除, 右键头部不可删, 右键普通点 3->2, undo 链 2->3->5->4->3 逐步还原到原始三点, 全程无页面异常; 截图 verifier/runs/v25-nodes.png 人工复核: 红色锚点手柄显示在 (200,100), 白色连接线贯穿全部 6 个控制点, 路径在红锚点处分段成尖角, Inspector 显示"B 贝塞尔 / 控制点: 6"。回归: v12/v15/v17/v18/v19/v20/v21/v22/v23/v24 check 全绿, `npx tsc -b` 通过。
- 对应改动: sliderPath.ts (节点编辑纯函数), EditorCanvas.tsx (三种操作接线 + contextmenu 处理器)。

## v26 (2026-07-26)
- 位置: verifier/v26/
- 运行: `cd app && node verifier/v26/check.mjs`; `node verifier/v26/cdp-snap.mjs` (需 7100 dev server 已启动)
- 内容: 拖拽/插入/删除滑条节点后长度自动重算并吸附节拍 (用户反馈"不像 lazer 一样自动变化")。
  lazer 依据 (本地克隆逐行核对):
  - `PathControlPointVisualiser.DragInProgress` (osu.Game.Rulesets.Osu/Edit/Blueprints/Sliders/Components/PathControlPointVisualiser.cs:496): 拖拽每次 mousemove 都调 `hitObject.SnapTo(distanceSnapProvider)` — 吸附是**实时**的, 不是 mouseup 才吸; 插入/删除控制点后同样调 SnapTo (SliderSelectionBlueprint.cs:459,483); 切换节点类型 (AddTypeToSelection, 同文件 405-408) 是**条件分支**: `Path.Distance < originalDistance` 才 SnapTo, 否则保留原长度。
  - `SliderPathExtensions.SnapTo` (osu.Game/Rulesets/Objects/SliderPathExtensions.cs:16): `ExpectedDistance = FindSnappedDistance(Path.CalculatedDistance, ...)` — 取几何全长换算。
  - `ComposerDistanceSnapProvider.FindSnappedDistance` (osu.Game/Rulesets/Edit/ComposerDistanceSnapProvider.cs:288): 几何长 -> 时长 -> `SnapTime` 就近取整到 1/beatDivisor tick, 但 `snappedTime > actualDuration + 1ms` 则退一个 tick — **绝不超过几何全长** (1ms 容差); tick 长 = `GetBeatSnapDistance` = 100*sv*SliderMultiplier/beatDivisor px。注意 `IBeatSnapProvider.GetBeatLengthAtTime` 返回的是 **beatLength/divisor** (EditorBeatmap.cs:597), 不是整拍。
- 实现: sliderPath.ts 新增 `sliderGeometryLength` (computeRawPath 不截断全长, 与渲染同算法) / `snapSliderLength` (就近取整 + 超出退 tick + 下限 1 tick, lazer 用 HasValidLengthForPlacement 回滚整次拖拽, 本项目取钳制从简) / `resnapSliderLength` (写回 o.length); EditorCanvas.tsx 四处接线: 节点拖拽 mousemove 实时 resnap (预览即最终值), 插入/右键删除后无条件 resnap, 点击切白红按 lazer 条件分支 (新几何 < 原长度才重吸附)。
- 实测: 纯函数 17 断言 (就近取整/1ms 容差边界 174.9->175 而 158->140/下限 1 tick/beatSnap 1,2,4 联动/绿线 SV 2x tickPx 翻倍/空 timing 兜底/multiplier=0 兜底/B 红点对分段几何全长/resnap 写回) + 接线断言全绿; CDP 真实鼠标: 拖尾节点 (300,100)->(280,100) length 200->175 (几何 180 吸 5 tick, tickPx=35), undo 还原 200, 插入节点几何不变 200->175, 删除后 175, 切红几何不变保留 175 且 curveType=B, 全程无页面异常; 截图 verifier/runs/v26-snap.png 人工复核: 滑条身按 175px 截断, Inspector 长度 175。回归: v12/v15/v17-v25 check 全绿 (v22 一处断言字面匹配过时已语义化修正, 行为本身未回归), `npx tsc -b` 通过。
- 对应改动: sliderPath.ts (三个纯函数), EditorCanvas.tsx (四处接线), verifier/v22/check.mjs (过时断言语义化)。

## v27 (2026-07-26)
- 位置: verifier/v27/
- 运行: `cd app && node verifier/v27/check.mjs`; `node verifier/v27/cdp-v27.mjs` (需 7100 dev server 已启动)
- 内容: 三个用户反馈修复 —
  1) **可见即可选**: hitTest 窗口从硬编码 `preempt=1200 / endTime+600` 改为 `isVisibleAt` (与渲染同一窗口, 含 AR 联动 preempt 与 HIT_FADE 淡出期)。旧窗口两个 bug: 滑条 `o.endTime` undefined 退化为 `o.time+600`, 开始 600ms 后仍在屏却点不中; AR>5 时 preempt<1200, 不可见物件可被误选。
  2) **选中滑条描边**: 原虚线路径中线改为贴滑条身外形的高亮环 — 复用当前变换 (含 dpr*scale 与堆叠平移) 在离屏 canvas 粗描边 (2r+5) 再 `destination-out` 镂空 (2r-1.5), 贴回主画布; 控制多边形白线 + 白/红手柄保留; circle/spinner 虚线环不变。
  3) **折返箭头按 span 渐显** (用户: slides=3 时第二个箭头与滑条头全程重叠): lazer 依据 `SliderEndCircle.ApplyDefaultsToSelf` (RepeatIndex=0: TimePreempt+=跨度, 随滑条淡入; RepeatIndex>0: TimeFadeIn=0, TimePreempt=2*SpanDuration → 球经过前一个同侧端点时恰好出现) + `DrawableOsuHitObject.ApplyRepeatFadeIn` (Arrow 150ms 渐显, RepeatIndex>0 钳到 SpanDuration) + `DrawableSliderRepeat.SuppressHitAnimations` (编辑器: Time>=Repeat 时刻 Arrow.Alpha=0 立即隐藏)。新增纯函数 `lifecycle.sliderRepeatAlpha(time, sliderStart, span, preempt, s)`, renderer 箭头循环逐个求 alpha。
- 实测: 纯函数 17 断言 (s=1/2/3 出现-渐显-隐藏窗口, 短 span ramp 钳制, isVisibleAt 全程+淡出可见/淡入前不可见); CDP 19 断言: span2 中/淡出中滑条可点选, 消失后/淡入前不可选; 箭头白色尖端探针 (±0.4r, 避开圆盘边缘暗色) t=4900 尾有头无 → t=5400 都有 → t=6300 头有尾无 → t=7500 都无; 选中滑条青色像素 7522 (描边环); 截图 v27-arrows-4900/5400.png 与 v27-selected-outline.png 人工复核: 头部干净、描边环贴身。回归: v12/v13(CDP)/v15/v17-v26 全绿, `npx tsc -b` 通过。
- 坑: ① 像素探针要打在目标**独有**特征上 — 半透明 endcircle 透出的滑条身暗色外缘阴影让"暗色计数"在有无箭头时几乎一样 (2201 vs 2531), 改探箭头纯白尖端立即可靠; ② CDP 点击选中态滑条的身体会触发 v25 插入节点并 resnap 长度, 命中测试断言前必须 `select([])`。
- 对应改动: lifecycle.ts (sliderRepeatAlpha), renderer.ts (箭头循环走 alpha + drawSliderBodyOutline), EditorCanvas.tsx (hitTest 窗口)。

## v28 (2026-07-26)
- 位置: verifier/v28/
- 运行: `cd app && node verifier/v28/check.mjs`; `node verifier/v28/cdp-layout.mjs` (需 7100 dev server 已启动)
- 内容: stable 风格布局改造 (用户给 osu!stable 编辑器截图) —
  1) **页签栏 stable 化**: edit/timing/setup -> compose / timing / song setup 大页签 (active 蓝底白字)。
  2) **上方时间轴重做**: 双行 canvas 92px — 物件行 (60px) stable 大圆 RAD=24 (深灰底 #3a3a44 + 白环, newCombo 粗亮环, 选中 #ffcc22 黄环, 白色 combo 数字), 滑条/转盘连体条 (rgba 白 0.28) + 尾端 0.62R 小圆 + 折返白点; tick 行 (32px) 按 beatSnap 细分: 小节长白线 (2px 到底) / 整拍白 / 1/2 红 #ff5555 / 1/3 紫 #bb66ff / 1/4 蓝 #5588ff / 其他黄 #ffcc33; 红/绿 timing 线 = 半透明竖线贯穿 + tick 行顶三角旗 (绿旗下沉 10px 避免与同时刻红旗互遮); tick 行点击只 seek 不选物件 (hitTestMarker y>OBJ_H 返回 null)。
  3) **playfield 上下留白**: PAD_Y=40 osu px, viewTransform = min(w/512, h/(384+2*PAD_Y)) 单源化, 渲染循环与 toOsu 共用; 新增 window.__osuToClient / __osuToCanvas 供全部 CDP 脚本统一坐标换算。
- 新增纯函数 `src/osu/beatTicks.ts`: `tickLevel(offsetBeats, meter)` (优先级 measure>beat>half>third>quarter>other, 1e-4 容差, 负偏移安全) + `beatTicks(points, t0, t1, divisor)` (每段红线各自 beatLength/meter 独立生成, 跨 BPM 正确, 空 timing 默认 500ms 红线兜底)。
- 实测: 纯函数 30+ 断言 (各级别/负偏移/meter 联动/单红线 16 tick/窗口中段起始/跨 BPM 8+7/divisor 12 全级别/空 timing 兜底); CDP 19 断言: 页签文案, 时间轴像素分类计数 (物件行白 2457, 五色 tick 均 >0, 红绿旗标各 >0), 上下留白 >10px, y=0 圆顶 (y=-37) 在画布内且圆身上半可见 (亮度 559 vs 空位 56); 截图 v28-layout.png / v28-padding.png 人工复核: 与 stable 截图观感一致 (大圆+数字+五色 tick+页签)。
- 回归适配 (坐标变换改动同步全部 CDP): v17/v18/v19/v23/v25/v26/v27 cdp 坐标公式改走 __osuToClient/__osuToCanvas 单源, 重跑全绿; v12/v18 check 与 v18 cdp 中被 v28 取代的旧时间轴断言 (lazer 32px 圆角条/combo 色/h-16 选择器) 已更新为 stable 设计; v18 cdp 连接线探针阈值 220->150 (连接线为 0.8α 白 ≈206, 属测试校准非行为回归)。
- 坑: ① demo 谱面 editor.timelineZoom=2 (持久化), 窗口只有 3000ms — 测试要先归一化 zoom=1, 否则 timing 线根本不在视野内 (旗标 0 像素的根因); ② 红绿 timing point 同刻时旗标同位互遮, 后画的绿旗完全盖住红旗 — 绿旗下沉一行解决; ③ bash heredoc 写含 Windows 路径的脚本会吃反斜杠 (spawn ENOENT), 调试用脚本一律用 Write 工具落盘。
- 对应改动: beatTicks.ts (新增), Timelines.tsx (TopTimeline 重写), App.tsx (页签), EditorCanvas.tsx (PAD_Y + viewTransform + __osuToClient/__osuToCanvas), verifier/v17-v27 八个 cdp 脚本坐标适配, verifier/v12/v18 check.mjs + v18 cdp 旧断言更新。

## v29 (2026-07-26)
- 位置: verifier/v29/
- 运行: `cd app && node verifier/v29/check.mjs`; `node verifier/v29/cdp-redpair.mjs` (需 7100 dev server 已启动)
- 内容: 滑条节点编辑体验三项 (用户反馈) —
  1) **控制点可超出游玩区**: 节点拖拽去掉 `Math.max(0, Math.min(PW/PH, …))` 钳制, 坐标直接取整写回 (lazer 同样允许控制点出界); 物件整体拖拽的头部钳制不变。
  2) **红点拖拽成对移动不拆对**: mousedown 时用新纯函数 `redPairPartner(pts, i)` 记录重复对配对下标存入 nodeDragRef.pairWith, mousemove 对两个下标同步 setPt — 旧行为只动对中一个点, 等于把红点拆成两个白点。
  3) **右键红点 = 转白 (不再成对删除)**: contextmenu 命中红对成员走 `toggleSliderPointRed` 合并分支 (几何不变, 长度按 lazer 条件分支保留), 白点才走 `deleteSliderPoint`; 左键点击 (≤4px 未拖拽) 改为**仅白->红**, 红点点击无操作 (避免误触拆对)。
- 实测: 纯函数 8 断言 (配对下标双向/与头部成对/全白无配对); CDP 14 断言: 拖红点 (300,100)->(340,160) 两点同步且 curveType=B, 拖白点到 (-60,420) 不钳制, 左键点红点对不拆, 右键红点 3->2 合并转白, undo 链逐步还原 (转白/拖出界/成对拖), 全程无异常; 截图 v29-outside.png 人工复核: 控制点与滑条身可画出游玩区下缘。
- 回归适配: v25 cdp 右键红点断言从"成对删除 5->3"改为"合并转白 5->4", undo 链 [4,5,4,3]; v26 cdp (右键删白点/点击白切红) 行为不变直接通过; v12-v29 check 全绿, `npx tsc -b` 通过。
- 对应改动: sliderPath.ts (redPairPartner), EditorCanvas.tsx (pairWith 记录 + setPt 成对移动 + 去钳制 + 左键仅白切红 + 右键红转白分支), verifier/v25/cdp-nodes.mjs (旧断言更新)。

## v30 (2026-07-26)
- 位置: verifier/v30/
- 运行: `cd app && node verifier/v30/check.mjs`; `node verifier/v30/cdp-rightclick.mjs` (需 7100 dev server 已启动)
- 内容: 两项用户反馈 —
  1) **拖控制点经过时间轴不 seek**: store 新增非响应式标志 `canvasDragging`, 三处拖拽入口 (节点/物件移动/框选) mousedown 置 true; 上/下时间轴的 mousedown/mousemove 处理检查该标志直接忽略。关键: 标志**只能由 window mouseup 清除** — onMouseLeave 会调 onMouseUp (拖出画布即结束拖拽), 若在那里清标志, 拖到时间轴上按钮未松开时时间轴照样 seek。
  2) **四模式右键删物件**: onContextMenu 重构 — select 模式先走控制点分支 (白点删点/红点转白, v29), 未命中手柄则落到通用删除; slider 模式有待放置点优先 finishSlider; 其余情况 `hitTest` 命中物件即 pushUndo + filter 删除 + selected 清除 + invalidatePath + emit。选中滑条右键滑条身 (非控制点) = 删整个滑条。
- 实测: CDP 12 断言: 拖控制点到下方时间轴 mousemove 不 seek (t 保持 4800), window mouseup 后标志清除, 随后点击时间轴正常 seek (4800->1190); select/circle/slider/spinner 四模式各删一个圆; 选中滑条右键身体删整条, undo 还原; 全程无异常。
- 测试坑: ① 多次 `Runtime.evaluate` 共享全局词法环境, 顶层 `const tl` 重复声明直接 SyntaxError — 页面内脚本一律 IIFE 包裹; ② hitTest 窗口 = 渲染可见窗口 (v27), 右键删除测试的物件必须 seek 到可见时间窗内; ③ 堆叠同位物件 hitTest 只中一个, 每个被测物件要隔开摆。
- 对应改动: store.ts (canvasDragging), EditorCanvas.tsx (三处置标志 + window mouseup 兜底 + contextmenu 通用删除), Timelines.tsx (上/下时间轴守卫)。

## v31 (2026-07-26)
- 位置: verifier/v31/
- 运行: `cd app && node verifier/v31/check.mjs`; `node verifier/v31/cdp-timeline.mjs` (需 7100 dev server 已启动)
- 内容: 上方时间轴三项增强 (用户反馈) —
  1) **物件 combo 染色**: 头圆/尾圆填充 = `mixDark(combo色, 0.55)` (与深底 #2e2e38 混合, 白环白数字保持对比), 连体条 = `alphaOf(combo色, 0.35)`; 取代 v28 的固定灰 #3a3a44。
  2) **右键删除物件**: TopTimeline 加 onContextMenu — hitTestMarker 命中即 pushUndo + filter + selected 清除 + invalidatePath + emit (与游玩区四模式右键删除同一语义), 受 canvasDragging 守卫。
  3) **滑条尾端圆回归**: v28 改粗条时去掉的尾端圆加回 — 与头圆同径 (RAD) 同款 (combo 染色填充 + 环), 无数字; 连体条仍为 2*RAD 胶囊条。
- 实测: CDP 7 断言: 两 combo 两色像素分类 (红 1667 / 绿 9993, 固定灰实现为 0), 尾圆探针打在连体条胶囊末端之外 (ex+12: 254 vs 背景 41 — 胶囊到 ex 为止, 该处只可能来自尾圆), 右键删 94003 + undo 还原; 截图 v31-timeline.png 人工复核: 红圈/绿滑条 (绿条+绿尾圆)/绿圈与游玩区 combo 色一致。
- 测试坑: 滑条尾时间 = time + length/vel, vel = 100*SliderMultiplier/beatLength (px/ms) — 探针位置必须先按谱面 timing 算准, 拍脑袋写死 (5500) 就戳到背景上。
- 真 bug (v18 cdp 抓出): 解析器把 Combo 色存成 `rgb(r,g,b)` 串 (parser.ts:142), 默认色才是 hex — hexRgb 只认 hex 会把 rgb() 解析成 0x55 暗蓝, 染色形同没染; 现已两种格式兼容。
- 回归适配: v18 check "深灰底"断言改为 "comboColor 染色填充"; v18/v28/v30 cdp 重跑全绿。
- 后续修复 (2026-07-26, 用户反馈"右键变选中"): 真实右键序列是 mousedown(button 2) -> contextmenu, TopTimeline mousedown 未区分按键, 先走了选中+拖拽预备并置 canvasDragging, contextmenu 删除被自己的守卫挡掉 — mousedown 改为仅响应左键; v31 cdp 补真实右键序列回归断言 (此前只发 contextmenu 单事件, 覆盖不到)。教训: 模拟鼠标按键操作要发完整事件序列 (mousedown/mouseup/contextmenu), 单发目标事件测不到事件间状态污染。
- 对应改动: Timelines.tsx (hexRgb/mixDark/alphaOf + 染色绘制 + 尾端圆 + onContextMenu), verifier/v18/check.mjs (旧断言更新)。
- 后续修复 (2026-07-26, 用户反馈"滑条体缺几块"): 连体条从胶囊 roundRect 改为 fillRect 矩形 — 胶囊右端半圆止于 ex, 与 RAD 尾圆 (伸到 ex+RAD) 接缝处缺角; 矩形两端被头/尾圆完整覆盖。v12/v18 check 的 roundRect 断言已同步改 fillRect。

## v32 (2026-07-26)
- 位置: verifier/v32/
- 运行: `cd app && node verifier/v32/check.mjs`; `node verifier/v32/cdp-tl-drag.mjs` (需 7100 dev server 已启动)
- 内容: 时间轴物件时间编辑 (P1-7 提前落地, 用户需求) —
  1) **时间轴拖拽物件改时间**: TopTimeline mousedown 命中物件 = 选中 + 进入拖拽预备 (beginDrag 快照 + canvasDragging), mousemove 超 4px 后 anchor 物件按当前 beatSnap 吸附到 tick, 其余选中物件同 delta 跟随 (endTime 同步, 实时 emit); mouseup 未移动 = 点击 (弹空快照 + seek 到物件时间); window mouseup 兜底收尾。
  2) **J/K 快捷键**: store 新增 `nudgeSelected(ms)` (一次 undo, 选中物件 time/endTime 平移 + 重排序); App.tsx J = 前移 / K = 后移一个当前节拍吸附 (beatLength/beatSnap); 快捷键面板同步更新。
- 实测: CDP 11 断言: 拖拽 2000->2625 (125ms×5 吸附) + undo; 点击仍选中+seek 且不改时间; 多选拖拽 anchor 2125 跟随件 3125; K 2125 / J 2000 / undo 各一次; 全程无异常。
- 坑: dev server (7100) 并非永生 — 挂了之后 CDP 报的是 `__osuStore undefined` 误导人, 先 `curl localhost:7100` 确认活着再排查页面; 就绪等待用轮询 `__osuStore && beatmap` 比固定 sleep 可靠 (已用于本批)。
- 对应改动: Timelines.tsx (markerDragRef/snapMs/finishMarkerDrag + 三个事件接线), store.ts (nudgeSelected), App.tsx (J/K + 面板文案)。

## v33 (2026-07-26)
- 位置: verifier/v33/
- 运行: `cd app && node verifier/v33/check.mjs`; `node verifier/v33/cdp-transform-origin.mjs` (需 7100 dev server 已启动)
- 内容: 选区变换任意角度/倍率 + 三种原点 (用户需求, 参考 lazer `SelectionRotationHandler.Rotate(rotation, origin)` 的 origin 语义) —
  1) **store 原点三模式**: `export type TransformOrigin = 'selection' | 'playfield' | Pt`; `resolveOrigin` 解析 (playfield = {256,192}, selection = selectionCenter, 否则自定义点); `applyTransform` 带 origin 参数; `rotateSelected/flipSelected/scaleSelected` 第二参数默认 'selection' — Ctrl+G/H/J 快捷键行为不变。
  2) **Inspector 变换面板重写**: useState(angle/factor/originMode/customX/customY), 原点三 radio (`data-tf={\`origin-${m}\`}`), 自定义时出 x/y 输入 (`data-tf={testid}`); 旋转↺↻ = `rotateSelected(±|angle|, origin)`, 缩放应用 = `scaleSelected(factor, origin)`, 镜像水平/垂直带 origin。纯函数 rotateObjects/flipObjects/scaleObjects (transform.ts) 本就支持任意角度/倍率+任意中心, 未动。
- 实测: 绕 playfield 转 45° (圆 (256,100)->(321,127), 滑条头 (200,300)->(140,229), 控制点 (300,300)->(211,299)); 自定义点 (100,100) 缩放 1.5 ((334,100), length 200->300, 头 (250,400)); playfield 水平镜像 (头 x 200->312, 控制点 300->212); UI radio/输入/按钮点击实测生效; undo 全还原; 全程无异常。
- 坑: ① 手算旋转结果自己错了一次 ((268,217) vs 正确 (211,299)) — 期望值用独立代码算再人工复核, 别心算; ② check.mjs 断言别写 JSX 字面属性 `data-tf="x"` — 源码是模板 ``data-tf={`origin-${m}`}`` 或参数 `data-tf={testid}`, 按语义正则断言; v17 check 两处过时断言 (rotateSelected 字面签名/scaleSelected(1.1)) 已同步语义化。
- 回归: `npx tsc -b` 通过; v12/v15-v33 check 全绿; v17/v27/v30/v31/v32/v33 cdp 重跑全绿。
- 对应改动: store.ts (TransformOrigin/resolveOrigin/applyTransform origin + 三个 transform API 加参), Inspector.tsx (TransformPanel), verifier/v33/*, verifier/v17/check.mjs (旧断言更新)。

## v34 (2026-07-26)
- 位置: verifier/v34/
- 运行: `cd app && node verifier/v34/check.mjs`; `node verifier/v34/cdp-origin-marker.mjs` (需 7100 dev server 已启动)
- 内容: 自定义变换原点 — 画布标记渲染 + 可拖拽 (用户反馈) —
  1) **原点状态提升到 store**: `originMode`/`customOrigin` 从 Inspector 本地 useState 提升为 store UI 状态, `setOriginMode`/`setCustomOrigin` 走 `emitSelection()` (UI 状态, 不进 undo, 不 bump dataVersion); `currentOrigin()` 供变换按钮取当前生效原点。Inspector 输入与画布拖拽因此天然双向同步。
  2) **画布标记**: 自定义模式且有选区时, 在 customOrigin 处渲染 #ffaa00 十字+圆+中心点 (osu 坐标系, 可画出游玩区外)。
  3) **标记拖拽**: mousedown 命中检测 (<=12 osu px) **优先于控制点手柄与物件**, 只改原点不动物件不进 undo; 置 canvasDragging (时间轴守卫); mousemove 不钳制; 清除走 window mouseup 兜底 (与 canvasDragging 同纪律 — onMouseLeave 也调 onMouseUp, 不能在那里清)。
- 实测: CDP 16 断言: 勾选/取消自定义标记出现消失 (像素探针 [255,170,0]), 拖拽 (256,192)->(350,250) store/Inspector 输入同步且物件不动, undo 不动原点, 绕拖拽后原点顺时针 90° (256,100)->(500,156), 原点与物件重叠时拖动移原点不动物件 (优先级), Inspector 输入 128 反向同步标记位置; 全程无异常。
- 坑: 页面有多个 canvas (时间轴/游玩区), 像素探针 `document.querySelector('canvas')` 会抓到时间轴画布读出 [0,0,0] — 游玩区画布用 `canvas.cursor-crosshair` 选择器 (v29 同款)。
- 回归适配: v30 check "三处拖拽入口置标志 ===3" 计数断言因新增原点拖拽入口变 4 — 改 >=3 语义断言; v12-v34 check 全绿, v17/v29/v30/v33 cdp 重跑全绿, `npx tsc -b` 通过。
- 对应改动: store.ts (originMode/customOrigin/setOriginMode/setCustomOrigin/currentOrigin), Inspector.tsx (面板改读 store), EditorCanvas.tsx (originDragRef/originMarkerVisible + 标记渲染 + 三事件接线), verifier/v30/check.mjs (旧断言更新)。

## v35 (2026-07-26)
- 位置: verifier/v35/
- 运行: `cd app && node verifier/v35/check.mjs`; `node verifier/v35/cdp-v35.mjs` (需 7100 dev server 已启动)
- 内容: 两项用户需求 —
  1) **控制点命中优先级 + 渲染次序**: EditorCanvas 新 helper `nearestCtrlPoint` — 多个手柄在鼠标下 (<=10 osu px) 取最近者, 距离相同取序号在前 (严格 <, 升序遍历保持先入者); mousedown 拖拽与右键 (红点转白/白点删除) 共用同一命中。renderer 手柄改**倒序绘制** — 序号在前的控制点在更上层, 与命中优先级一致; 红锚点重复对跳过前成员 (被红色后成员完全遮住), 头部 (idx 0) 始终绘制。
  2) **时间轴拖滑条尾改折返次数**: TopTimeline 新 `hitTestTail` (仅滑条, 尾端 css px 阈值 8, 必须先于 hitTestMarker 判定 — 尾时间在物件时长范围内否则被物件拖拽抢走); mousedown 拖尾 -> beginDrag + canvasDragging, mousemove 按 `slides = clamp(round((ms - time)/dur), 1, 100)` 整 repeat 伸缩 (dur = length/vel 单次折返时长不变), emit 重建折返音/尾时间; 未拖动 = 单击尾端 (弹空快照 + seek 到尾时间); 悬停尾端光标 ew-resize。
- 实测: CDP 13 断言: (309,200) 处 idx2(308) 距 1 / idx1(300) 距 9 -> 拖 idx2 而 idx1 不动; 红对正上方按下抓 idx1 且成对移动不拆散; 红对 idx2 与 idx3 白点重叠处探针得 [255,85,85] (序号在前者在更上层); 时间轴拖尾 slides 1->3->1, undo 链 1->3->1 逐步还原, 物件时间不变, 单击尾端 slides 不变且 seek 到尾时间 (3714); 全程无异常。
- 坑: ① 探针/物件别放在 osu x>512 — 视口横向无留白 (PAD_Y 只管上下), 画布外探针读 [0,0,0]; ② 探针物件 time 必须落在 seek 后的渲染窗口 (preempt 随 AR 变, demo 图 dt=900 已不可见, 手柄不绘制 -> 背景色 [17,17,22]), 探针前核对 dt <= preempt; ③ 测试里算 dur 要与组件同公式 (含绿线 SV: sv=-100/green.beatLength), 拍脑袋写死会拖错 repeat 数。
- 回归适配: v29 check "pairWith: redPairPartner(ctrl, i)" 因 v35 命中下标改名 hitIdx 假失败 — 断言放宽为 (i|hitIdx); v12-v35 check 全绿, v25/v29/v30/v32 cdp 重跑全绿, `npx tsc -b` 通过。
- 对应改动: renderer.ts (倒序绘制+重复对跳前成员), EditorCanvas.tsx (nearestCtrlPoint + mousedown/contextmenu 接入), Timelines.tsx (tailResizeRef/hitTestTail + mousedown/mousemove/finish/光标), verifier/v29/check.mjs (旧断言更新)。

## v36 (2026-07-26)
- 位置: verifier/v36/
- 运行: `cd app && node verifier/v36/check.mjs`; `node verifier/v36/cdp-stream.mjs` (需 7100 dev server 已启动)
- 内容: F1 滑条转连打 + 转换基础设施 (用户需求, 参考 lazer SliderSelectionBlueprint.convertToStream SliderSelectionBlueprint.cs:566) —
  1) **基础设施 (F1-F4 共用)**: `DraggableDialog.tsx` 可拖参数窗口 (标题栏 pointer capture 拖拽) + `loadParams/saveParams` (localStorage `osu-editor:conv:<key>` 参数持久化); store 新增 `conversionDialog/conversionPreview/openConversion/closeConversion/setConversionPreview/applyConversion` (预览走 emitSelection 不重建事件表; 应用一次 undo + 重排序 + 选中结果); EditorCanvas 预览渲染 — 源物件隐藏, 结果物件二次 renderPlayfield WYSIWYG 显示。
  2) **F1 转连打** (`src/osu/convert/stream.ts`): 数量/间距两种模式; 等距 + 变距四预设 (线性/加速/减速/先加后减, 权重 w(p) 从 1 渐变到 endPercent/100, count 模式归一化分配, spacing 模式步行累积); 采样完全按 lazer — 奇数 span 路径反向, 全部复制头部 hitSound/hitSampleRaw, 首圆保留 newCombo。StreamDialog 实时预览 + 应用/取消。
- 实测: 纯函数 14 断言 (等距 count/spacing 时间列, 线性变距间距比 1.667=理论值, bell 对称中段密, 位置/时间/hitsound, slides=2 折返 x=100,200,300,200,100); CDP 21 断言: 开窗预览 6 点改参实时变 5 点, 应用后 5 单点替换滑条且未选中物件保留/选中结果/窗口关闭/undo 还原, 线性 100->50% 间距 223>194>163>134, localStorage 持久化重开恢复, 取消谱面不变; 全程无异常。
- 坑: 转换应用后选中集是新物件 id, undo 还原后选中集指向失效 id — Inspector 按钮按 sel (选中且存在于 hitObjects) 渲染, CDP 测试 undo 后必须重选再点按钮。
- 回归: v12/v17/v25/v29/v30/v32-v35 check 全绿, `npx tsc -b` 通过。
- 对应改动: store.ts (转换 API), EditorCanvas.tsx (预览渲染), DraggableDialog.tsx (新), convert/stream.ts (新), convert/StreamDialog.tsx (新), Inspector.tsx (转换按钮区), App.tsx (挂载对话框)。

## v37 (2026-07-26)
- 位置: verifier/v37/
- 运行: `cd app && node verifier/v37/check.mjs`; `node verifier/v37/cdp-split.mjs` (需 7100 dev server 已启动)
- 内容: F2 滑条等时间拆分 (用户需求, 参考 lazer BezierConverter.cs ConvertCatmullToBezierAnchors(:259)/ConvertCircleToBezierAnchors(:195)/ConvertLinearToBezierAnchors(:287); hitsound 落段思路参考 SliderSelectionBlueprint.splitControlPoints(:500)) —
  1) **共享贝塞尔工具** (`src/osu/convert/bezierPath.ts`, F3/F4 复用): 任意滑条统一转贝塞尔段序列 — C 用 lazer 精确公式 ((−v1+6v2+v3)/6, (−v4+6v3+v2)/6, 端部 v1=v2/v4 外推), L 直接转, P 三点圆弧用标准 k=4/3·tan(θ/4) ≤90° 分块三次贝塞尔近似 (lazer preset 收敛的同款目标), B 按红锚点 (重复点对) 分段保留原阶; de Casteljau 求值/剖分 (任意阶), 控制多边形自适应密度 (16~512 步) 弧长测量, extractRange 按全局弧长区间截取, segmentsToPoints 转回控制点 (跨原分段接缝写重复点 = 红锚点保持分段语义)。
  2) **F2 拆分** (`src/osu/convert/split.ts` computeSplit 纯函数): 折返视为无折返 (单程 length/vel); ℓ=(L−(n−1)·distGap)/n 校验 >0 (非法给提示不生成); 每段时长 = ℓ/sliderVelocityAt(段起点时刻), 第 i 段起点 = 上段终点+timeGap (默认全 0 严格等时间首尾相接); 输出 curveType 'B' slides=1 length=round(ℓ); hitsound — 头部采样 (hitSound/hitSampleRaw/newCombo) 只给第一段, edgeSounds/edgeSets 按端点时间 (s.time+i·单程时长) 落段 (与段起点重合给该段头部优先, 否则落 (起点,终点] 的段尾, 范围外丢弃)。SplitDialog 实时预览 + key 'split' 持久化; Inspector 单选滑条出「拆分滑条」按钮。
- 实测: 纯函数 27 断言 (catmull→bezier 端点/切线斜率 1.000, L 三等分头 100/200/300 时间 2000/2500/3000, distGap=30 头 100/210/320, timeGap=100 时间 2000/2850, 非法参数报错, slides=2 端点音 1|2|4 落段 1|0/0|2 且 5000ms 端点丢弃, 红锚点接缝 curvePoints=200:100|200:100|215:115, 拆分后几何总长 241.42≈原长); CDP 27 断言: 开窗预览 2 段改参实时变 3 段, 应用后 3 段 B 滑条替换源 (位置/时间/hitsound/edgeSound 0|2 落尾段), undo 还原, localStorage 持久化重开恢复 count=3, dist-gap=400 报错+无预览+应用禁用, 取消谱面不变, 全程无异常; 截图 v37-split.png (直线 3 段预览) / v37-split-curve.png (P 圆弧 2 段, 接缝形状连续) 已肉眼复核。
- 坑: 预览物件按时间窗渲染, 等时间拆分的各段在不同时间 — 截图复核形状需 seek 到多段同屏 (dt<=preempt), 别指望一张图看全; check.mjs testid 断言要匹配源码实际写法 (Num 组件是 testid="count" 属性, 不是 data-conv="count" 字面串)。
- 回归: v36 check+cdp / v35 check / v12 check 全绿, `npx tsc -b` 通过。
- 对应改动: convert/bezierPath.ts (新), convert/split.ts (新), convert/SplitDialog.tsx (新), Inspector.tsx (单选滑条转换区), App.tsx (挂载 SplitDialog)。

## v38 (2026-07-26)
- 位置: verifier/v38/
- 运行: `cd app && node verifier/v38/check.mjs`; `node verifier/v38/cdp-merge.mjs` (需 7100 dev server 已启动)
- 内容: F3 多个物件合并为滑条 (用户需求规格; 贝塞尔拼入复用 v37 bezierPath.ts) —
  1) **computeMerge** (`src/osu/convert/merge.ts` 纯函数): 选中物件按 time 升序连接成一条新滑条; 单点/转盘贡献位置点 (与前一段直线连接), 滑条经 sliderToBezierSegments 转贝塞尔段序列**保留完整路径形状**拼入 (圆弧/卡特姆同样转贝塞尔, 形状不变); 物件间接缝 = 红锚点 (segmentsToPoints 重复点), 相邻位置完全相同 (或滑条尾与下一物件头重合) 去重避免零长接缝; 无视堆叠偏移直接用逻辑坐标。新滑条 head/time = 第一个物件, curveType 'B' slides=1; 长度 = 几何全长经 resnapSliderLength 吸附 (与节点编辑一致, 不拉伸/压缩对齐尾部物件时间); hitsound/hitSampleRaw/newCombo 仅保留第一个物件, 其余采样 (含源滑条边缘音) 丢弃; 有效物件 <2 或路径总长 ≈0 返回 null 不动作。
  2) **Inspector**: 多选「转换」区改为 sel.length>1 即显示 (原仅含滑条时), 新增「合并为滑条」按钮 (data-conv-apply="merge") — **无参数不弹窗, 点击直接 computeMerge + applyConversion (一次 undo)**; 转连打按钮保留 (仅含滑条时显示)。
- 实测: 纯函数 21 断言 (圆+圆直线滑条/长度几何全长 200 不拉到尾部时间/圆+B滑条形状原样拼入+接缝红锚点/catmull 转贝塞尔过原点 (117,100) 控制柄/乱序传入按 time 升序/同位圆与滑条尾重合去重/<2 或全重合返回 null); CDP 22 断言: 多选点按钮无窗口直接应用 (conversionDialog 保持 null), 3 源物件删除/未选中保留/控制点 = (200,200)x2 红锚点 + 原 B 控制点 + (320,200)x2 + 末圆, 长度 350 (几何约 366 吸附, tickPx=25), 像素探针接缝1=239/贝塞尔=176/接缝2=247 vs 背景 31, undo 一步还原 4 物件, 纯圆多选按钮同样出现, 全程无异常; 截图 verifier/runs/v38-merge.png 人工复核: 滑条身依次经过三物件位置, 红锚点/白控制多边形可见, 滑条球+跟随圈正常。
- 回归: v37 check+cdp / v36 check / v12 check 全绿, `npx tsc -b` 通过。
- 对应改动: convert/merge.ts (新), Inspector.tsx (多选转换区), verifier/v38/*。

## v39 (2026-07-26)
- 位置: verifier/v39/
- 运行: `cd app && node verifier/v39/check.mjs`; `node verifier/v39/cdp-curve.mjs` (需 7100 dev server 已启动)
- 内容: F4 卡特姆(C)<->贝塞尔(B) 滑条互转 (用户需求规格; C->B 依据 lazer BezierConverter.cs ConvertCatmullToBezierAnchors(:259)) —
  1) **catmull 红锚点核查结论 (推翻任务预设)**: lazer 传统格式 (formatVersion < FIRST_LAZER_VERSION) 解码时 catmull **不**按重复点分段 — ConvertHitObjectParser.cs:403-407 注释明确 "Legacy CATMULL sliders don't support multiple segments, so adjacent CATMULL segments should be treated as a single one", 整条作为一个样条链 (重复点 = 双重结点, 渲染成 bulb)。我们 catmullPath 原实现行为一致, **不做分段修改**; 分段反而会偏离 lazer。
  2) **sliderPath.ts 两处对齐修复**: ① catmullPath 末端端点处理 — lazer (BezierConverter:266-269 与 PathApproximator 同款约定) 首端 clamp (v1=v2) 但末端**外推** (v4=2*v3-v2), 我们原实现两端都 clamp, 末段最大偏差 ~0.074*末段长 (100px 段 ~7px), 会导致 C->B 后在我们自己的渲染器里尾部变形; 已改为末端外推 (纯 C 滑条尾部形状因此向 lazer 正确值微调, 这是"形状不变"规格的必要条件)。② buildEvenSpacing 丢长修复 — 原实现按相邻细分点 d>0.5 才累加长度, 密集采样路径 (高密度 B->C 的 catmull ~0.6px/步) 大量步长被整条跳丢 (276px 路径只剩 238px, totalLength 短缺导致滑条球/截断位置错误 + 曲线上留长弦); 改为 acc 累积全部长度、点距按"距上次保留点"(since) 判定。稀疏路径 (L/P/B/普通 C) 步长本来就 >0.5px, 行为不变。
  3) **curveConvert.ts**: catmullToBezierSlider — 整条控制点链 (含双重结点) 一次过 catmullToBezier (与解码/渲染同一曲线), 每跨度一条三次贝塞尔, 相邻贝塞尔间写重复点 (红锚点), 精确变换; bezierToCatmullSlider — 每条贝塞尔段 (红锚点分隔) 按 t 均匀采样 density 点 (含两端点, t=i/(d-1), 接缝去重, 段内重合去重, 退化末段修剪尾部重复对), 采样点即 catmull 锚点, 原红锚点边界写重复点保留。两函数 { ...o, id: genId() } 展开复制 — hitSound/edgeSoundsRaw/edgeSetsRaw/hitSampleRaw/newCombo/comboSkip/time/slides/length 全部原样; **控制点保留浮点不取整** (精确性优先, 与 split/merge 的取整惯例不同是有意为之, parser fmtNum 原样序列化)。
  4) **UI**: Inspector 多选转换区 — 「卡特姆→贝塞尔」(选区含 C 时显示, data-conv-apply="c2b", 无参数直接 applyConversion, removeIds 只含 C 滑条) / 「贝塞尔→卡特姆」(选区含 B 时显示, data-conv-open="curve" 开窗); CurveDialog (DraggableDialog 模式): 采样密度 2~64 默认 8 (data-conv="density"), 实时预览/应用 (data-conv="apply")/取消, 持久化 key 'curve'; App.tsx 挂载。
- 实测: 纯函数 24 断言 (C->B 转换前后路径采样偏差 0.222px<0.5/带红锚点 0.074px<0.5/12 控制点含双重结点红锚点/字段保留/纯函数不改原物件; B->C 锚点全在原贝塞尔上 max 0.40px/density=8->8 锚点, 4->4, 钳制 64/形状偏差 density=8 1.66px vs density=32 0.059px 单调下降/两段边界红锚点保留/length slides hitsound 保留; catmull 末端外推与公式逐点误差 0/带红点 C 路径过锚点不炸); CDP 37 断言: c2b 无窗口直接应用 (conversionDialog 保持 null)/11 控制点/字段保留/选中结果/像素探针转换前后滑条身同过锚点 (99/179 vs 背景 27)/undo 还原; B->C 开窗预览 8 锚点改密度实时变 16/应用后 C 滑条 15 控制点字段保留/持久化 density=16 重开恢复/取消谱面不变预览清除; 带红锚点 C 渲染探针 254/211 正常, 全程无异常; 截图 v39-c2b-before/after (形状一致), v39-b2c-after (形状近似), v39-cat-red (红锚点 bulb = lazer 语义) 已肉眼复核。
- 坑: ① C->B 初版按 v37 sliderToBezierSegments 在红锚点分组转换, 与渲染端 (整条链) 偏差 23px — C->B 必须整条链一次转换才与 lazer 解码/渲染语义一致。② density=32 偏差反而 38px 的"高密度更差"假象, 根因是 buildEvenSpacing 丢长 (见上), 不是插值问题。③ 端点行为测试别用采样路径比对理论中点 (n=15 采样间隙本身 ~3px 噪声), 用公式在采样参数 t=j/15 处逐点比对。
- 回归: v38 check+cdp / v37 check / v36 check / v12 check / v25 check / v29 check 全绿 (sliderPath.ts 有改动), `npx tsc -b` 通过。
- 对应改动: convert/curveConvert.ts (新), convert/CurveDialog.tsx (新), sliderPath.ts (catmull 末端外推 + buildEvenSpacing 丢长修复), Inspector.tsx (多选转换区两按钮), App.tsx (挂载 CurveDialog), verifier/v39/*。

## v39 补充 (2026-07-26, 单选滑条转换按钮)
- 用户需求: 选中单个滑条时也要显示 滑条转连打 / 曲线互转 按钮 (原来只在多选区)。
- 改动: Inspector 抽出共用组件 `SliderConvertButtons({ sliders })` (转连打 + 卡特姆→贝塞尔 + 贝塞尔→卡特姆, 按 sliders 类型条件显示), 多选区传 selSliders, 单选滑条区传 [o] (与拆分按钮同区); 合并为滑条仍仅多选。
- 验证: v39 cdp 追加 D 段 8 断言 (单选 B: 拆分/转连打/B→C 按钮出现且 C→B 不出现, 转连打开窗预览 8 点取消, 单选 C: c2b 直接应用 curveType=B + undo); v36-v39 check + cdp 全绿, `npx tsc -b` 通过。
- 坑: v39 cdp 的 `__prev` 返回结构与 v36 不同 (无 n 字段) — 跨批次复用页面 helper 前先核对其返回结构。

## v40 (2026-07-26)
- 位置: verifier/v40/
- 运行: `cd app && node verifier/v40/check.mjs`; `node verifier/v40/cdp-v40.mjs` (需 7100 dev server 已启动)
- 内容: 用户 7 项需求批次 —
  1) **转连打间距单位 = 拍**: `StreamParams.spacingMs` -> `spacingBeats` (默认 0.5), `streamTimes(duration, p, spacingMs)` 改三参, computeStream 按 `p.spacingBeats * timingAt(滑条起点).red.beatLength` 解析; StreamDialog 标签「间距 (拍)」step 0.25。
  2) **数量=1 -> 仅滑条头一个 note** (streamTimes count 模式 `n===1 -> [0]`) + **对话框数字输入修复**: `DraftNum` (DraggableDialog.tsx 新组件) — 草稿态数字输入: onFocus 存草稿, onChange 实时 set 但文本不被 clamp 打断 (全选重打「16」能打出「1」), onBlur 回显; `data-conv={testid}` 透传; Stream/Split/Curve 三个对话框全部 Num 换 DraftNum, 转连打 count min 1。
  3) **间距曲线简化**: StreamCurve 删 accel/decel 选项 (遗留值在 weight 与 loadStreamParams 里映射 linear), 保留 等距/线性变化/先加后减(bell), 新增 先减后加 `'bellInv'` (`1 - d*sin(πp)`, 与 bell 镜像, 中段最疏)。
  4) **选中边框全时段**: renderer.ts 选中装饰抽成 `drawSelectionDecor(rc, o, radius)`, renderPlayfield 主循环后对 selected 且不在 visSet 的物件也调用 — 物件未出现时选中虚线环仍渲染 (否则转连打预览看不到整个连打范围)。
  5) **预览选中效果 + 时间轴预览**: EditorCanvas 预览 renderPlayfield 传 `selected: new Set(convPrev.objects.map(o=>o.id))`; Timelines TopTimeline 绘制列表 = 过滤 hideIds 的 hitObjects + convPrev.objects, sel 加 prevIds (预览物件黄环)。
  6) **Ctrl+点击 逐个添加/移除选中**: EditorCanvas 物件命中 `e.ctrlKey || e.metaKey || e.shiftKey -> toggleSelect` (对齐 lazer/stable, Shift 兼容保留); Timelines mousedown 切换选中同样加 ctrlKey/metaKey; App.tsx 快捷键面板加条目。
- 实测: 纯函数 13 断言 (0.5 拍->5 点 250ms 间隔/2 拍->2 点/count=1->仅头部 2000 保留 newCombo/bellInv 对称中段疏 (225,275,275,225) vs bell 中段密 (300,200,200,300)/遗留 accel=linear); CDP 16 断言: 1 拍->2 点隔 500ms/0.5 拍->3 点隔 250ms/打「1」输入框保持且预览仅头部/续打「6」->16 点/变化到% 全选重打 50/曲线选项恰 4 项/选中圆 seek 20000 后虚线环 22/36 采样点, 取消选中=0/时间轴预览黄环>0/预览单点不可见时选中环 21/36/Ctrl 点击三连 (选中->加选->取消保留其他), 全程无页面异常。
- 坑: ① **「镜像对均值 = 平均间距」断言数学上不成立** — 间距是权重倒数, `(1/(1-a)+1/(1+a))/2 = 1/(1-a²) > 1`, bell/bellInv 配对均值系统性偏高 ~5%, 断言改为方向性比较 (中段 bell 密/边缘 bell 疏)。② check.mjs 源码接线断言要避开注释与函数形参: `spacingMs: number` 会命中 streamTimes 形参 (改 `/^\s*spacingMs: number;/m`), 「加速」会命中注释 (改查 CURVES 数组项/option)。③ **v40 F 段假失败的根因是测试布景, 不是代码**: AR=9 preempt=600, seek(1500) 时 time=2200 的物件 1600 才出现, 「可见即可选」正确地让它不可命中 — 之前连点三处全空一度怀疑 hitTest/变换, 用 circle 工具点击读回新建物件坐标 (350,192 精确) 一步排除逆变换嫌疑, 布景改 time<=2100 即全绿。CDP 布景先算 preempt 可见窗。④ 时间轴黄环比对不能用「前后递增」: 预览隐藏源滑条后, 两个预览单点的黄环像素自然比整条滑条黄环少 — 源已隐藏时 >0 即证明预览物件带选中样式。
- 回归: `npx tsc -b` 通过; v12/v15-v40 全部 check.mjs 绿; CDP 抽跑 v36 stream/v37 split/v39 curve/v30 rightclick/v32 tl-drag 全绿。
- 对应改动: convert/stream.ts (重写), DraggableDialog.tsx (DraftNum), convert/StreamDialog.tsx (重写), convert/SplitDialog.tsx + convert/CurveDialog.tsx (DraftNum), renderer.ts (drawSelectionDecor + 全时段选中环), EditorCanvas.tsx (预览 selected + Ctrl 切换), Timelines.tsx (预览物件绘制+黄环 + Ctrl 切换), App.tsx (快捷键条目), verifier/v40/*, verifier/v36/tests.ts (streamTimes 三参适配), verifier/v39/check.mjs (density 断言放宽)。

## v41 (2026-07-26)
- 位置: verifier/v41/
- 运行: `cd app && node verifier/v41/check.mjs`; `node verifier/v41/cdp-v41.mjs` (需 7100 dev server 已启动)
- 内容: 用户 5 项反馈修复 —
  1) **circleToBezier 顺时针弧变形 (合并/拆分 P 滑条形状丢失, 真实谱面 Crystalia 第3+4滑条实测 173.8px 偏差)**: bezierPath.ts 圆弧转贝塞尔在 cross<0 (dir=-1) 时, `a0 = start + dir*step*i` 对【已带符号】的 step 二次乘 dir, 扫描方向反转, 弧终点落在错误位置; 且 `chunks = ceil(total/(π/2))` 对负 total 算出 1 块。修复: `norm` 返回有符号 total (sign=dir), 分块取 `ceil(|total|/(π/2))`, 角度推进 `a0 = start + step*i` (不再乘 dir), 切向统一用角度增加方向 (-sin,cos) 配合有符号柄长 k=(4/3)tan(step/4)r — 逆时针弧 (dir=+1) 行为与旧实现逐点相同 (回归覆盖)。注意同文件 sliderToBezierSegments 被 F2 拆分/F3 合并/F4 互转共用, 该 bug 影响所有 P 滑条转换。
  2) **转连打变距语义修正**: v36-v40 的变距是【时间】间隔渐变 (错误), v41 改为时间间隔始终等距 (lazer convertToStream 语义), 曲线 + endPercent 只控制单点沿路径的【空间】分布 — 新导出 `streamFractions(p, times, duration)`: equal → 位置比例=时间比例 (末点不一定到路径尾, 与 lazer 一致); 变距 → 相邻间距按权重累积归一覆盖整条行程 (末点恒在路径尾), 权重钳制 >=0, endPercent 支持 0~400 (0 = 尾部间距趋 0)。streamTimes 不再引用 weight。
  3) **间距改节拍下拉框**: StreamDialog 间距 (拍) 从 DraftNum 改为 select, 选项 1/1~1/16 (分母与节拍吸附 [1,2,3,4,6,8,12,16] 同组), 遗留持久化值不在列表时动态补一个 option 兜底。
  4) **endPercent 支持 0%/1%/重打 100 — 根因是 React 经典 bug 而非 clamp**: StreamDialog/SplitDialog 把 `Row` 组件定义在组件函数体内, 每次渲染都是新组件类型, 整棵子树重挂载; 击键 -> onChange -> params 变化 -> 重渲染 -> 输入框被替换成新 DOM 节点 -> 失焦, 后续击键落空 (调试实测: 插入 '1' 后 activeElement=BODY, 旧节点 isConnected=false)。v40 的 DraftNum 草稿机制本身是对的, 但救不了节点重挂载。修复: Row 提升到模块级。endPercent clamp 同时放宽 min 5 -> 0。
- 实测: 纯函数 9 断言 (顺时针弧终点=c/过中间点 0.071px/径向偏差 0.014px 分 2 块; 逆时针回归; Crystalia 合并 P 部分最大偏差 0.26px (修复前 173.8px)/B 控制点原样/长度=几何全长 595); CDP 14 断言 (下拉 8 选项/默认 1/2->3 点 250ms/1/4->6 点 125ms/变距时间等距 102ms/空间间距前疏后密 37>20/Input.insertText 真实击键重打 100/0/1 + 逐键 1-0-0='100'/UI 合并贝塞尔锚点逐点命中/红锚点接缝/选中新滑条/undo 还原), 全程无页面异常。
- 坑: ① **组件内定义组件 = 每次渲染重挂载**, 对话框里任何局部子组件都是定时炸弹; 验证数字输入必须用 Input.insertText 逐键 (原生 setter 一把赋值测不出失焦)。② CDP 布景先算 vel: loaded map SM=1.4 + 绿线 -100 -> vel=0.28px/ms, len200 单程 714.3ms — 别按 500ms 一拍脑补点数。③ v40 「镜像均值」教训续集: 变距权重按段中点采样, endPercent=0 末段只是趋近 0 不精确为 0, 断言写单调递减即可。④ getSliderPath 按 id 缓存 — 纯函数调试自造物件时用大 id, 否则 genId 从 1 开始撞缓存得到"完美匹配"的假绿。
- 回归: `npx tsc -b` 通过; v12/v15-v41 全部 check.mjs 绿; CDP 抽跑 v36/v37/v38/v39/v40 全绿 (v40 A 段已适配节拍下拉框)。
- 对应改动: convert/bezierPath.ts (circleToBezier), convert/stream.ts (streamFractions + 语义), convert/StreamDialog.tsx (下拉框 + Row 模块级 + endPercent 0~400), convert/SplitDialog.tsx (Row 模块级), verifier/v36/tests.ts + verifier/v40/tests.ts (变距语义适配), verifier/v40/cdp-v40.mjs (下拉框适配), verifier/v41/*。

## v42/v43 (2026-07-26)
- 位置: verifier/v42/
- 运行: `cd app && node verifier/v42/check.mjs`; `node verifier/v42/cdp-v42.mjs` (需 7100 dev server 已启动)
- 内容: 转连打【按数量】模式的时间对齐节拍网格。经历两版语义, 以 v43 为准 —
  - v42 (初版, 已废弃): 均布时间吸附网格 + 同格去重 + 超尾丢弃。问题: count=16 只出 3 点 (数量名不副实), 且位置从吸附后时间推算, 时间挤向尾部时位置全堆在路径尾。
  - **v43 (现行)**: 先按数量把位置沿路径分布 (等距 = 索引均布 i/(n-1), 与 v41 一致; 变距 = 权重分布), 时间再按间距网格从头部逐个排: `times[i] = snap_red(head + i*div)`, div = spacingBeats * 滑条起点 beatLength。数量恒定 = N; 允许 (n-1)*div 超出滑条尾 — 超尾点照常生成且位置不堆在尾部; 头部 note 保持滑条起点不动 (即使不在网格上)。spacing 模式不变 (lazer 语义: 从头部按 div 等距到滑条尾, 位置 = 球在时间 t 的位置)。
  - **StreamDialog**: 间距 (拍) 下拉框两种模式都显示, count 模式下含义 = 时间网格 (带「时间对齐网格」提示)。
- 实测: 纯函数 8 断言 (count=5@1/2 恰覆盖全时长; count=6@1/2 -> 6 点末点 3250 超尾; count=16 恒 16 点; @1/1 -> head+i*500; @1/4 全在 125 网格; 位置均布 100..300 超尾点不堆尾; 头部@2010 不动; spacing@2010 不吸附); CDP 9 断言 (count 模式下拉框+提示; count=6@1/2 时间/位置; @1/4; @1/1; 应用后 6 单点全对齐且源滑条替换), 全程无页面异常。
- 坑: ① 「吸附 + 去重」和「数量恒定」不可兼得 — 用户要的是后者, 网格冲突交给预览可见性。② 该语义再次改变 count 模式点数/时间断言: v36 A/B/C (恢复 5 点 2000..3000 + 空间严格递减)、v40 B (16 点 2000..5750)、v41 B (8 点 2000..3750) 均已适配。③ slides=2 折返滑条 count 模式位置按索引均布行程 (fracs*slides 反弹), 时间只跨 (n-1)*div 不再摊满全时长 — v36 tests 折返段时间断言已改。
- 回归: `npx tsc -b` 通过; v12/v15-v42 全部 check.mjs 绿; CDP 抽跑 v36/v37/v38/v39/v40/v41/v42 全绿。
- 对应改动: convert/stream.ts (count 分支 head+i*div + streamFractions 索引均布), convert/StreamDialog.tsx (间距下拉框两模式显示), verifier/v36/tests.ts + cdp-stream.mjs, verifier/v40/cdp-v40.mjs, verifier/v41/cdp-v41.mjs, verifier/v42/*。

## v44 (2026-07-26)
- 位置: verifier/v44/
- 运行: `cd app && node verifier/v44/check.mjs`; `node verifier/v44/cdp-v44.mjs` (需 7100 dev server 已启动)
- 内容: 转换预览的 combo 数字/颜色与转换应用后完全一致 (时间轴 + 游玩区同管线)。
  - 根因: 预览物件不在 `bm.hitObjects` 里 — 时间轴 `computeCombos(bm)` 查不到预览 id, `?? { combo: 0, index: 1 }` 兜底 → 数字全显示 1、颜色全 combo0; 游玩区第二趟 `renderPlayfield` 把预览当整张谱面 `computeCombos(pbm)` → 数字从 1 重排, 不承接前文。
  - 改法: `renderer.ts` 新增 `mergedWithPreview(bm, prev)` — 源物件按 hideIds 隐藏 + 预览物件按时间并入排序, 返回视图直接喂渲染/combo 计算; EditorCanvas 改为**单趟** renderPlayfield (删第二趟预览渲染, selView 仍并入预览 id 保证选中样式, v40 的"未出现选中物件也画装饰"自动覆盖预览物件); Timelines 同一管线; 新增 CDP 钩子 `__osuComboAt(id)` 走同一 `computeCombos(mergedWithPreview(...))`。
- 实测: 纯函数 14 断言 (空预览返回原 bm/源隐藏/排序/原 bm 不变; 非 nc 滑条预览首点 {0,3} 末点 {0,7} 后续 {1,1}; nc 滑条预览首点 {1,1} 后续重编号 {2,1}; 预览 == 应用后逐时间点比对); CDP 13 断言 (count=5@1/2 预览 5 点; 非 nc 数字 3..7 不显示 1; 时间轴像素探针 combo0 红 161,21,25; 切 nc 后数字 1..5 + 后续重编号 + 像素 combo1 绿 21,161,25; 应用后 @2000/@3000/@4000 与预览一致), 全程无页面异常。
- 坑: ① **store.select() 原地改 Set, 引用不变** — React useMemo 依赖 store.selected 不会触发重算; CDP 里改完谱面要"拨动参数"强制 useMemo 失效 (滑条对象本身也要原地改, 因为 sliders memo 持旧引用)。② 转连打默认 count=8 (DEFAULT_STREAM_PARAMS), CDP 布景务必显式 __setCount。③ 时间轴圆内像素探针要避开中央白数字与白环: 取圆心偏左 12px (RAD 24)。
- 回归适配: v36/v40 各 2 条接线断言从"二次 renderPlayfield"旧架构改到 mergedWithPreview 单趟; v31 导入行断言放宽 (加了 mergedWithPreview)。
- 回归: `npx tsc -b` 通过; v12/v15-v44 全部 check.mjs 绿; CDP 抽跑 v36/v37/v38/v39/v40/v41/v42 全绿。
- 对应改动: osu/renderer.ts (mergedWithPreview), components/EditorCanvas.tsx (单趟渲染 + __osuComboAt), components/Timelines.tsx (合并视图), verifier/v31/check.mjs, verifier/v36/check.mjs, verifier/v40/check.mjs, verifier/v44/*。

## v45 (2026-07-26)
- 位置: verifier/v45/
- 运行: `cd app && node verifier/v45/check.mjs`; `node verifier/v45/cdp-v45.mjs` (需 7100 dev server 已启动)
- 内容: 用户 7 项反馈 —
  1) **游玩区框选只选当前可见物件**: marquee 的 objectsInRect 前加 `isVisibleAt(bm, o, currentTime)` 过滤 (与单击命中同一可见窗口), 不再把矩形区域全时间的物件都框进来。
  2) **上方时间轴物件行框选**: 物件行空白处按下拖动出青色虚线矩形 (与游玩区同款), 命中 = 物件时长 [time, end] 与矩形时间区间相交且纵向覆盖物件行; Shift 在现有选区上追加; 未拖出矩形 = 原单击行为 (清空 + seek); tick 行保持按下即 seek。canvasDragging 标志复用, 游玩区/下方时间轴拖拽经过不互相干扰。
  3) **游玩区扩大 ~10%**: viewTransform 高度方向 `* 1.1` (吃 PAD_Y 留白), 宽度适配 Math.min 兜底防溢出; 渲染/鼠标换算/__osuToClient/__osuToCanvas 共用同一函数自动一致。
  4) **左右键按节拍移动时间**: 移植 lazer `EditorClock.seek` (暂停 snapped 分支) 为纯函数 `seekByBeats` — 步长 = 红线 beatLength/divisor*amount, 向前 floor / 向后 ceil 吸附节拍网格, 红线边界向后用目标侧红线 beatLength, 向前不越过下一条红线, 向后不越过本红线起点 (首条除外可退到 0), 落回原地时沿方向多走一拍; Shift = 4 拍 (lazer Editor.cs amount 语义)。移除旧的固定 250ms 步进。
  5) **锁定间距倍率控件**: 锁定间距按钮右侧 range(0.1~3, step 0.05) + number 输入, 双向联动写回 `editor.distanceSpacing` (序列化/放置公式直接生效), data-ds-input 便于测试定位。
  6) **右上角选区信息面板**: 与上方时间轴同行 (时间轴 flex-1 让出右侧 w-32), 显示选中首件 (按时间) 坐标 `x:… y:…` 与前/后间距倍率 `Prev: …x` / `Next: …x`。纯函数 `selectionSpacingInfo`: 间距 = 前件结束位置(滑条按折返奇偶取头/尾)→首件头部 / 末件结束位置→后件头部, 单位 = `distanceSpacing * 100 * 间隔拍数` 的倍数 (与 snapPlacement 放置公式同单位 — 锁定间距 1x 放置的物件 Prev 恰为 1.00x); 间隔 ≤0 拍 (重叠/同刻) 显示 —。
  7) **follow points**: 新模块 `followPoints.ts` 对齐 lazer `FollowPointRenderer/FollowPointConnection/FollowPointLifetimeEntry` — 连接对 = 时间相邻物件 (后件 newCombo 或任一端转盘则断链); 起点 = 前件堆叠后结束位置, 终点 = 后件堆叠后头部; 点距 SPACING=32 首点 1.5*SPACING=48 末点 < distance-32; fadeOut = 前件结束 + fraction*间隔, fadeIn = fadeOut - 800*min(1,TimePreempt/450); 动画 (时长 = 后件 TimeFadeIn): 淡入 + 位置 fraction-0.1→fraction (Easing.Out 近似 easeOutQuart) + 缩放 1.5→1, fadeOut 后同 duration 淡出。renderer 画在物件下层, 尺寸 = end.Scale(radius/64) * 动画缩放, 贴图保持宽高比; skin.ts 新增 followpoint 字段 (public/skin/followpoint.png + 皮肤目录可覆盖 + 程序化柔边白点回退)。
- 实测: 纯函数 30+ 断言 (seekByBeats 单/双红线 13 条; followPoint 连接对/点位/时刻/淡入淡出/尾窗 15 条; stackedEndPosition 折返奇偶 3 条; spacingMultiplier/selectionSpacingInfo 8 条); CDP 17 断言 (左右键 1625/1500/Shift 2000; 全区域框选只中 [c2,c3]; 时间轴框选 [c3] + 单击空白清空 seek; 面板 x:200 y:100/Prev/Next 1.00x; DS 输入 2 → 滑条联动 + 面板变 0.50x; follow point 亮度探针 中点 729/空白 91/newCombo 断链 80/c1->c2 仍在 354), 全程无页面异常。
- 坑: ① **滑条 Next 间距的间隔拍数按滑条尾时间算** — len200/SM1.4@500ms 尾时间 1714ms, 测试布景按 500ms 一拍脑补会得出 beats<=0 的 null (v41 同款教训: 布景先算 vel)。② **CDP Input.dispatchMouseEvent 坐标取整**, win=6000 的时间轴 1px≈6ms, seek 断言容差放到 8ms。③ followpoint.png 是 16x22 非方形, 复用方形 drawSprite 会拉伸 — follow point 专用绘制保持宽高比。④ 时间轴 marquee 起点不能落在物件 marker 命中阈 (win/40=150ms) 内, 否则走物件拖拽分支 — 布景起点选在物件时间 ±150ms 之外。⑤ **lazer follow point 无"单点全 alpha"平台期** — aIn 满档时刻恰为 fadeOutTime (aOut 同时开始衰减), 断言逐点在各自 fadeOutTime 验到位, 不要找"全部 alpha=1 的时刻"。
- 回归适配: v23 框选断言放宽 (objectsInRect 改多行 + 可见过滤); v16 会话记忆日志断言兼容现有文案 ("已从会话记忆恢复", 该失败为先前遗留)。
- 回归: `npx tsc -b` 通过; v12/v15-v45 全部 check.mjs 绿; CDP 抽跑 v30/v32/v44/v45 全绿。
- 对应改动: osu/followPoints.ts (新), osu/seekSnapping.ts (新), osu/spacing.ts (新), osu/skin.ts (followpoint), osu/renderer.ts (drawFollowPoints), components/EditorCanvas.tsx (可见过滤 + *1.1), components/Timelines.tsx (时间轴框选 + SelectionInfoPanel), App.tsx (节拍 seek + DS 控件 + 顶部布局), verifier/v16/check.mjs, verifier/v23/check.mjs, verifier/v45/*。

## v46 (2026-07-26)
- 位置: verifier/v46/
- 运行: `cd app && node verifier/v46/check.mjs`; `node verifier/v46/cdp-v46.mjs` (需 7100 dev server 已启动)
- 内容: 修复"皮肤文件夹中的 followpoint 读取不正确"。对照 lazer 源码两个缺口 —
  1) **序列帧命名**: lazer 用 `GetAnimation("followpoint", …)` 加载 (OsuLegacySkinTransformer), 不少皮肤**只有 `followpoint-0.png` 序列帧、没有 `followpoint.png`**, v45 的候选名只有 `followpoint(@2x).png` → 静默回退默认点。fileVariants 为 followpoint 增加 `followpoint-0@2x.png` / `followpoint-0.png` 候选 (取第 0 帧静态显示, 编辑器不做帧动画)。
  2) **@2x 半尺寸**: osu framework 对 @2x 贴图 ScaleAdjust=2 (按一半像素尺寸绘制); follow point 是按贴图宽度定显示尺寸的精灵 (hitcircle 等显式尺寸绘制不受影响), @2x 皮肤会被画成 2 倍大。skin.ts 新增 `skinScaleAdjust: WeakMap<SkinImage, number>` (@2x 候选加载成功时记 2), renderer 绘制时 `img.width/adj`, 并补 lazer maxSize (128,64) 上限约束 (OsuLegacySkinTransformer GetAnimation maxSize)。
  - 另: skin.ts 末尾暴露 `window.__osuSkin` (applySkinFromDir/resetSkinToDefault/getSkin/skinScaleAdjust), CDP 可在页面内构造 mock FsDirLike 直调同管线验证。
- 实测: 接线断言 6 条全绿; CDP 12 断言 (只有 followpoint-0.png 的 mock 目录 → 红色序列帧上屏 (243,21,22); followpoint@2x.png 64px → adj=2 + 绿色上屏 + 264px 处无绿色溢出证明半尺寸; 恢复默认回退正常), 全程无页面异常。
- 坑: ① **CDP `awaitPromise` + 页面内 `await import()` 长链会偶发 "Promise was collected"** (V8 inspector 弱引用 promise 被 GC) — 长异步改「同步启动 + 轮询 window.__job」模式, evalJs 同时检查 r.error (顶层错误不只是 result.exceptionDetails)。② mock FsDirLike 只需 `{ kind, name, entries, getFileHandle }` 四个成员, getFileHandle 对缺失文件名必须 reject (loadOne 靠 catch 走下一个候选)。
- 回归: `npx tsc -b` 通过; v12/v15-v46 全部 check.mjs 绿; CDP 抽跑 v44/v45/v46 全绿。
- 对应改动: osu/skin.ts (fileVariants 序列帧候选 + skinScaleAdjust + __osuSkin 暴露), osu/renderer.ts (ScaleAdjust/半尺寸 + maxSize 约束), verifier/v46/*。

## v47 (2026-07-26)
- 位置: verifier/v47/
- 运行: `cd app && node verifier/v47/check.mjs`; `node verifier/v47/cdp-v47.mjs` (需 7100 dev server 已启动)
- 内容: followpoint **序列帧动画**支持 (用户皮肤 a(No hitsound): followpoint-0..9.png 共 10 帧, 空白帧 0-3/7-9 为 1x1 占位, 箭头帧 4-6 为 128x128 — 皮肤常用的亮灭节奏控制法)。
  - 对齐 lazer `GetAnimation("followpoint", animatable, looping, applyConfigFrameRate: true)` + `SkinnableTextureAnimation`:
    - applySkinFromDir 新增 followpoint 专用通道: 单图 followpoint(@2x).png 优先; 否则连续加载 `followpoint-{i}(@2x).png` 序列帧到首个缺失 (上限 120), 不再走 fileVariants;
    - 帧时长 (lazer getFrameLength, applyConfigFrameRate=true 分支): skin.ini `AnimationFramerate: N` > 0 → 1000/N; 否则 1000/帧数 (整圈 1 秒, 不是 60fps — 那是 applyConfigFrameRate=false 的默认值);
    - 每点动画时间基准 = 该点 fadeInTime (FollowPoint.AnimationStartTime, IAnimationTimeReference), 帧 = `floor((time - animStart)/frameMs) % 帧数` 循环; FollowPointDot 新增 animStart 字段;
    - Skin 新增 `followpointFrames` / `followpointFrameMs`; 渲染按帧选图 (ScaleAdjust/maxSize 约束逐帧生效 — 128x128 帧被 maxSize(128,64) 压到一半, 与 lazer 一致)。
- 实测: 纯函数 9 断言 (帧序号/循环/负 playback 回卷); 接线断言 13 条; CDP 11 断言 (仿用户皮肤 10 帧布景: 无 skin.ini → frameMs=100, t=1400 红帧 4 上屏 (155,8,10) / t=1700 空白帧 7 消失; AnimationFramerate: 20 → frameMs=50, 同 t=1700 改显红帧 5; 单帧 followpoint-0.png 兼容静态显示), 全程无页面异常。
- 坑: ① **lazer 序列帧默认不是 60fps** — applyConfigFrameRate=true 时无 ini 配置走 `1000/textures.Length` (整圈 1s), 用户皮肤 10 帧 → 100ms/帧, 直接决定亮灭节奏断言的时间点。② 负 playback 断言: -40ms → floor(-0.4)=-1 → 回卷帧 9 (不是直觉的帧 6)。③ 空白占位帧是 1x1 PNG, 绘制尺寸 ~0.57px 自然不可见, 无需特殊处理。
- 回归适配: v46 check.mjs 的 fileVariants 断言改到 v47 专用通道 (CDP 行为不变: 单帧 followpoint-0.png 仍加载为 frames=[0])。
- 回归: `npx tsc -b` 通过; v12/v15-v47 全部 check.mjs 绿; CDP 抽跑 v45/v46/v47 全绿。
- 对应改动: osu/skin.ts (followpoint 专用通道 + followpointFrames/FrameMs + skin.ini AnimationFramerate), osu/followPoints.ts (animStart + followPointFrameIndex), osu/renderer.ts (按帧选图), verifier/v46/check.mjs, verifier/v47/*。

## v48 (2026-07-27)
- 位置: verifier/v48/
- 运行: `cd app && node verifier/v48/check.mjs`; `node verifier/v48/cdp-v48.mjs` (需 7100 dev server 已启动)
- 内容: 修复"直线上相邻 follow point 间距明显比 osu! 宽"。根因不是点距 (SPACING=32/首点 48/末点 distance-32 的排布 v45 起就与 lazer FollowPointConnection 逐行一致), 而是**贴图尺寸的 maxSize 处理语义**: v46/v47 用 `box = min(1, 128/w, 64/h)` 等比缩放, 128x128 帧被缩成 64x64 显示 (CS4 下 ~36.5x36.5 osu px), 箭头变窄 → 间隙视觉偏宽。lazer `LegacySkinExtensions.WithMaximumSize` 实际是**居中裁剪** (`texture.Crop`, 逐轴独立取 `min(像素, maxSize*ScaleAdjust)`, 裁后保留 ScaleAdjust): 128x128 帧 → 裁出 128x64 横带按 128x64 osu px 绘制 (CS4 下 ~73x36.5, 箭头宽 73 > 点距 32 → 与 osu 一样交叠成链)。
  - followPoints.ts 新增纯函数 `followPointCrop(imgW, imgH, scaleAdjust)` (完全镜像 WithMaximumSize: 未超限原样 / 超限逐轴 min + 居中裁剪 / 显示尺寸 = 裁剪像素 / ScaleAdjust) 与常量 FP_MAX_W=128 / FP_MAX_H=64 (= OBJECT_RADIUS*2 / OBJECT_RADIUS)。
  - renderer.drawFollowPoints 改用 9 参数 drawImage (源裁剪矩形 + 目标矩形), 删除等比缩放 box。
- 实测: 纯函数 10 断言 (128x128→裁(0,32,128,64)显示128x64 / @2x 256x256→裁(0,64,256,128)显示128x64 / 未超限原样 / 只超宽时高度不放缩 / 两轴都超各取 min / @2x 未超限按半尺寸); 接线断言 10 条; CDP 13 断言 (128x128 左蓝右红单图: -28 osu px 蓝 / +12 红 / -40 背景 / 垂直 +25 背景 — 证明宽 73 且全宽内容保留; @2x 256x256 绿: 同宽; 32x32 小黄: 不裁不放 18.2x18.2), 全程无页面异常。
- 坑: ① 探针别放连接线右侧 — 后件 hitcircle (半径 36.5) 会盖住 follow point 右端 (follow point 画在物件下层), 前件在当前时刻已消失, 左侧才无遮挡。② `WithMaximumSize` 名字误导 — 不是缩放是 Crop, 且逐轴独立 ("check per-axis for the minimum dimension to avoid accidentally inflating textures with weird aspect ratios")。
- 回归适配: v46 check.mjs 两条渲染断言改到 followPointCrop 通道 (行为语义被 v48 取代: maxSize 从等比缩放改为居中裁剪)。
- 回归: `npx tsc -b` 通过; v1-v48 全部 check.mjs 绿 (v8/v13/v14 无 check.mjs, 仅 CDP 脚本); CDP 抽跑 v45/v46/v47/v48 全绿。
- 对应改动: osu/followPoints.ts (followPointCrop + FP_MAX_W/H), osu/renderer.ts (drawFollowPoints 裁剪绘制), verifier/v46/check.mjs, verifier/v48/*。

## v49 (2026-07-27)
- 位置: verifier/v49/
- 运行: `cd app && node verifier/v49/check.mjs`; `node verifier/v49/cdp-v49.mjs` (需 7100 dev server 已启动)
- 内容: **选中框缩放** (lazer SelectionBox 黄色选择框 + 边/角拖拽手柄)。调研对齐: SelectionBox.cs (框/手柄布局/可用性), SelectionBoxScaleHandle.cs (拖拽→倍率换算/Shift 锁比/Alt 默认原点), OsuSelectionScaleHandler.cs (Begin/Update/Commit, 单滑条特殊分支, 游玩区钳制), GeometryUtils.cs (GetSurroundingQuad/GetScaledPosition/ClampScaleToPlayfieldBounds)。
  - 新模块 `osu/selectionBox.ts` (纯函数):
    - 缩放参考包围盒 = 选中可移动物件 (排除转盘) 的位置盒, 滑条含全部控制点; 显示盒 = 位置盒按圆圈半径外扩 (lazer: 手柄画在视觉框上, 缩放数学用位置盒, 两者分离);
    - 手柄可用性: 宽>0 才有左右边, 高>0 才有上下边, 都有才有四角 (单圆圈 0x0 → 无手柄, 对齐 updateState);
    - dragToScale: 倍率 = 1 + 位移/对应边长, 边手柄另一轴清零, 上/左边方向取反, 角手柄 Shift 锁长宽比 (取 X/Y 均值);
    - 缩放原点 = 手柄对角锚点; Alt = 默认原点 (选区点最小包围圆圆心, Welzl);
    - clampScaleToPlayfield: lazer ClampScaleToPlayfieldBounds (axisRotation=0) 逐角钳制, Both 轴保持 X/Y 比例;
    - applyScaleDrag: 多物件只缩放位置 (滑条整体移动不缩路径不改长度) + 越界整体移回; 单滑条特殊分支 — 控制点绕头缩放 (禁镜像) + resnapSliderLength 节拍吸附 + 出界/非法整体回滚;
    - 每次鼠标移动从 Begin 快照重算 (lazer Update 语义, 不累积)。
  - EditorCanvas: 手柄命中 (8 屏幕 px 容差, 就近优先, 先于节点编辑/物件命中) → beginDrag → mousemove 实时 applyScaleUpdate → mouseup commit/undo (空点击弹空快照); 拖拽中 Shift/Alt 按下松开经 window key 监听实时重算; 渲染黄色边框 (#f2b544 ≈ YellowDark, 3px) + 8 个 10px 手柄方块 (屏幕恒定尺寸)。
- 实测: 纯函数 30 断言 (包围盒/手柄可用性/倍率换算/锁比/MEC/钳制/多物件缩放/单滑条吸附与回滚/快照重算不累积); 接线断言 22 条; CDP 9 断言 (黄框与手柄像素上屏; 真实 Input.dispatchMouseEvent 拖 cr 手柄 +40 osu px → c2.x=340 且拖拽中实时生效, 一次 undo 还原; Shift+角拖锁比 1.2x; Alt 默认原点 (250,150); 空点击不消耗 undo), 全程无页面异常。
- 坑: ① lazer 手柄画在**视觉框**(含半径)上而缩放除数是**位置盒**尺寸, 两者别混。② clampScaleToPlayfield 的 Both 分支按幅值逐角顺序钳制 (后一个角用已钳制的 s 重算), 测试预期要按顺序手算。③ CDP `Input.dispatchMouseEvent` 的 modifiers 位掩码: 1=Alt 8=Shift, mouseMoved 也要带 (React 从事件读 e.shiftKey)。
- 回归: `npx tsc -b` 通过; v1-v49 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v45/v48/v49 全绿。
- 对应改动: osu/selectionBox.ts (新), components/EditorCanvas.tsx (手柄命中/拖拽/键盘修饰/渲染), verifier/v49/*。

## v50 (2026-07-27)
- 位置: verifier/v50/
- 运行: `cd app && node verifier/v50/check.mjs`; `node verifier/v50/cdp-v50.mjs` (需 7100 dev server 已启动)
- 内容: v49 选中框的 5 项反馈修复。
  1. **缩放拖宽/高到一定程度卡住** (双因): ① `applyScaleDrag` 的游玩区钳制原先拿**当前(已缩放)包围盒**反推允许倍率 — 越拖钳越紧, 倍率被压回 1 卡死; 对齐 lazer `OsuSelectionScaleHandler.originalQuad` (OriginalSurroundingQuad), 改为传入 **Begin 盒** (新增第 7 参 `originalQuad`) 做钳制基准。② 拖出画布时 `onMouseLeave` 触发 `onMouseUp` 直接终止拖拽; 改为 **window mousemove/mouseup 接管缩放/旋转拖拽** (lazer 拖拽同样不依赖指针在控件内), `onMouseLeave` 在手柄拖拽中不再提前收尾。
  2. **仅选中一个单点/转盘时不显示边框**: 新增 `selectionBoxVisible` — 可动物件 (排除转盘) 位置点 ≥2 或唯一物件是滑条才有框 (单圆圈/单转盘位置盒 0x0, 无缩放意义, 对齐 lazer updateState 的手柄可用性语义延伸到整框)。
  3. **拖拽手柄光标形状**: 边/角手柄悬停 ew/ns/nwse/nesw-resize, 旋转手柄 grab (按下 grabbing), 起手即设光标, 空白恢复默认。
  4. **框四角外侧旋转手柄** (对齐 lazer SelectionBoxRotationHandle + OsuSelectionRotationHandler): `rotationHandlePoints` (四角沿对角线外移 12.5px, 半径 15px 屏幕恒定) / `hitRotationHandle` / `angleDeltaDeg` (归一 (-180,180]) / `snapRotation` (Shift 吸 15°) / `rotationOrigin` (默认原点 = 选区点最小包围圆 MEC 圆心) / `applyRotateDrag` (头绕原点、滑条控制点绕头、每次从 Begin 快照重算)。hover 四角附近才显示手柄 (黄圆 + 弧箭头), 旋转命中优先于缩放命中。
  5. **上方时间轴空白点击变成选中最近物件、框选失效**: `hitTestMarker` 删掉 `win/40` 时间窗与"时长条范围内即命中"短路 (长滑条/转盘连体条覆盖物件行大半区域, 空白点击总被某个条抢走), 改为纯像素阈值 (`RAD + 3` css px, `Math.abs(sx - px)`) — 只有真正点中头圆才选中拖拽, 其余一律进框选。
- 实测: 纯函数 + 接线断言共 27 条; CDP 19 断言 (A 缩放大幅右拖钳到 512 后回拖 2.4x 恢复响应不再卡住; B 单选圆圈无黄框/多选恢复; C 光标 ew-resize/grab/默认; D hover 显示旋转手柄 + 拖 90° 绕 MEC (250,150) 旋转 + 一次 undo 还原; E Shift+旋转吸附 15°; F 时间轴框选选中 2 物件 + 空白单击清空选区不选最近物件 + 点头圆选中), 全程无页面异常。
- 坑: **CDP 时间轴坐标假阳性** — 谱面默认 `timelineZoom = 2` (parser.ts:109, 可视窗 3000ms), 测试按 `win = 6000` 算坐标, 3500ms 落在可视窗外 → clientX 超出时间轴 canvas 甚至视口 → mousedown target=`<html>`、`document.elementFromPoint` = null, 框选从未发生, 断言却靠布景残留选区假通过 (后续 seek 日志才暴露: 鼠标移动走进了"按住左键空白 seek"分支)。修法: 布景显式 `timelineZoom = 1` + 启动加 `--window-size=1440,900` (无头默认 800x600 比应用 min-width 窄) + 框选断言前 `clearSelection()` 杜绝旧选区假阳性。判症特征: target=HTML + elementFromPoint=null = 坐标出视口。
- 回归适配: v49 tests.ts 的 5 处 `applyScaleDrag` 调用补 Begin 盒实参 (签名加第 7 参 `originalQuad`, 语义同 EditorCanvas 的 `sd.quad`)。
- 回归: `npx tsc -b` 通过; v1-v50 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v45/v49/v50 全绿。
- 对应改动: osu/selectionBox.ts (originalQuad 钳制 / selectionBoxVisible / 旋转手柄全套), components/EditorCanvas.tsx (window 拖拽接管 / 光标 / 旋转交互与渲染), components/Timelines.tsx (hitTestMarker 像素阈值), verifier/v49/tests.ts, verifier/v50/*。

## v51 (2026-07-27)
- 位置: verifier/v51/
- 运行: `cd app && node verifier/v51/check.mjs`; `node verifier/v51/cdp-v51.mjs` (需 7100 dev server 已启动)
- 内容: 修复"拖选中框下边时框的上边异常移动"。根因: `applyScaleDrag` 的 `moveSelectionInBounds` 越界判定用**全控制点包围盒** (`selectionScaleQuad`), 而中间控制点自节点编辑起就允许拖出游玩区 — 选区里有出界中间控制点时, 每次缩放更新都误判越界并整体平移 (哪怕 1.0 倍率也移), 拖下边整个框 (含上边) 瞬移。lazer `OsuSelectionScaleHandler.moveSelectionInBounds` 用的是 `GetSurroundingQuad(keys, startAndEndOnly: true)` — 只含物件头 + 滑条路径末端 (`enumerateStartAndEndPositions`: `h.Position` + `h.Position + path.PositionAt(1)`)。
  - selectionBox.ts 新增 `selectionStartEndQuad`: 头 + 滑条路径末端; 末端用**当前几何新建 SliderPath** 计算 (不用 getSliderPath 缓存 — 调用点在拖拽更新中、invalidatePath 之前, 缓存是上一帧几何)。
  - 注意 lazer 的**钳制** (`ClampScaleToPlayfieldBounds`) 仍用全控制点 `OriginalSurroundingQuad`, 只有**越界移回**用头+尾 — 两处盒不同, 别混 (本批只改后者)。
- 实测: 纯函数 11 断言 (头+尾盒排除出界中间控制点/单 cp 滑条末端即 cp 出界计入/1.0 倍率不再误报 changed/拖下边顶圈不瞬移/滑条尾出界仍整体移回贴底缘); 接线断言 6 条; CDP 4 断言 (圆圈 + 带出界中间控制点 (560,300) 滑条, 拖 bc 手柄 4 步全程圆圈保持 (200,100) — 旧实现第一帧即瞬移 (152,100); 滑条头缩放 (300,350); 一次 undo 还原), 全程无页面异常。
- 坑: 复现时先排掉了三个"看起来可疑但都符合 lazer"的方向 — ① 多物件滑条整体随头移动 (控制点不独立缩放) 导致"顶边是控制点时顶边会动", lazer 同语义 (`ClampScaleToPlayfieldBounds` 注释自认 "sliderends move with the sliderhead"); ② window mousemove 与 canvas onMouseMove 双触发, 缩放从快照重算幂等、旋转因 lastP 更新增量为 0 也幂等; ③ 钳制因 Begin 盒已出界把倍率压到 <1 (lazer 同款)。
- 回归: `npx tsc -b` 通过; v1-v51 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v49/v50/v51 全绿。
- 对应改动: osu/selectionBox.ts (selectionStartEndQuad + moveSelectionInBounds 换用), verifier/v51/*。

## v52 (2026-07-27)
- 位置: verifier/v52/
- 运行: `cd app && node verifier/v52/check.mjs`; `node verifier/v52/cdp-v52.mjs` (需 7100 dev server 已启动)
- 内容: 选中框三个投诉的处理。③"三点圆弧 (P) 滑条选中时框只包控制点没包整条滑条"是真实偏差, 已修; ①"双滑条拖下边/左边对边异常移动"②"拖边框不等比缩放选中滑条路径"经逐行对齐 lazer 源码确认是其**多选原生语义**, 非我们的偏差, CDP 用精确手算值锁定该语义防回归。
  - **修复 (③)**: lazer `SelectionHandler.Update` 的框 = 各选中 blueprint `SelectionQuad` 的 union 再 `Inflate(INFLATE_SIZE=5)`; `SliderSelectionBlueprint.SelectionQuad` = `SliderBodyPiece` (整条路径实体, 含路径半径) ∪ 头/尾圆 ∪ 控制点手柄 — P 滑条弧身鼓出控制点范围也在框内。新增 `selectionDisplayQuad(bm, objs, radius)`: 滑条取 `getSliderPath` 采样折线 (与渲染同一条中心线) 的包围盒, 圆圈取位置, 转盘排除, 统一外扩 `radius + SELECTION_BOX_INFLATE(5)`。EditorCanvas `currentQuads` 显示盒/手柄/旋转手柄全部换用; **缩放数学参考盒不变** (仍是控制点盒 `selectionScaleQuad` = lazer OriginalSurroundingQuad) — 显示盒与缩放盒分离, 别混。
  - **lazer 原生语义 (①②, 不改)**: `OsuSelectionScaleHandler.Update` 多选只缩 `ho.Position` (滑条控制点随头刚性平移, 源码注释明言 group selection 不缩路径; 仅单选滑条走 scaleSlider 缩路径, v49 已对齐)。框每帧由 blueprint SelectionQuad union 重算, 因此当顶/底边由**非原点侧滑条的路径**构成时, 拖对边该侧会随头移动 — lazer 同款 (`ClampScaleToPlayfieldBounds` 注释自认 "slider ends move with the slider head")。v52 新路径实体盒让框紧贴滑条身, 这种移动在视觉上不再"异常"。
- 实测: 纯函数 9 断言 (INFLATE=5/单圆圈盒/P 滑条框顶 58.5 包住弧顶 vs 旧 158.5/L 滑条+圆圈 union 排转盘); 接线断言 8 条; CDP 14 断言 (A: P 滑条弧顶 (250,100) 框顶探针黄、框上 4px 无黄、旧控制点盒顶无框线; B: 双横滑条拖下边 4 步全程 A 头/路径锚定 (150,100)-(350,100) 不动、框顶黄线全程在、B 钳到 sy=1.42 头 (150,384) 路径随头 (350,384) 长度不变、一次 undo; C: 竖滑条顶边由其路径构成, 拖下边 A 头 (150,384) 路径刚性偏移 (0,-200) 保持、无越界整体平移、一次 undo), 全程无页面异常。
- 回归适配: v49/v50/v51 CDP 坐标整体 +5px (旧显示盒 = 控制点盒 ± 半径, 新盒 ±(半径+5)); v50 A 段回拖断言放宽 ±1 (2.4x 理论 440 恰落 Math.round 半值边界, osu<->client 亚像素舍入); v51 check 的 import 断言补 getSliderPath。
- 回归: `npx tsc -b` 通过; v1-v52 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v49/v50/v51/v52 全绿。
- 对应改动: osu/selectionBox.ts (SELECTION_BOX_INFLATE + selectionDisplayQuad, import getSliderPath), components/EditorCanvas.tsx (currentQuads 显示盒换用), verifier/v52/*, verifier/v49|v50|v51 坐标适配。

## v53 (2026-07-27)
- 位置: verifier/v53/
- 运行: `cd app && node verifier/v53/check.mjs`; `node verifier/v53/cdp-v53.mjs` (需 7100 dev server 已启动)
- 内容: 上方时间轴加 lazer 风格药丸标签 (新模块 `osu/timelinePills.ts` 纯函数 + Timelines.tsx 绘制)。
  - **红线 -> BPM 红药丸** (lazer TimelineTimingChangeDisplay.TimingPointPiece): 文本 `{60000/beatLength:n1} BPM` (如 120.0 BPM), 色 Red2 `#eb4747`, 画在 tick 行上部 (y 63..76)。
  - **变速绿线 -> SV 绿药丸** (lazer DifficultyPointPiece): `sv = -100/beatLength` (legacy 绿线负 beatLength), 文本 `{sv:n2}x` (如 0.50x), 色 Lime1 `#b2ff66`, 画在 tick 行下部 (y 76.5..89.5)。`svChangePoints` 只给**实际变速**的绿线出药丸 — SV 原样重申/纯音量变化的绿线不出 (否则满屏重复标签); 基准 SV=1。
  - **物件 -> 粉药丸** (lazer SamplePointPiece): 文本 `{bank 字母}{:自定义序号} {音量}` — bank = hitSample.normalSet 继承链 (物件 -> timing point -> [General] SampleSet), normal/soft/drum -> N/S/D (lazer abbreviateBank); 序号 >1 加 `:n`; 音量 = hitSample.volume 覆盖否则 timing point volume (复用 hitSounds.objectVolume)。普通物件 Pink1 `#ff66ab`, slider Pink2 `#eb4791` (lazer AlternativeColor); 挂在时间轴头圆下方 (y 50..64 垂入 tick 行); `pillLayout` 过密收缩为 3px 圆点 (lazer SamplePointContracted)。
  - 药丸统一: 文字色 B5 `#222a28`, 胶囊圆角 = 高/2, 两侧 padding 5px (lazer HitObjectPointPiece)。
- 实测: 纯函数 17 断言 (BPM 一位小数/SV 两位小数/变速过滤/采样继承链 S 30・D 60・S:2 30/slider alt/收缩排布); 接线断言 12 条; CDP 8 断言 (横向扫描计数法抗字形干扰: 红药丸@y70 / 绿药丸@y83 / 纯音量绿线无药丸 / 单点 Pink1 / 滑条 Pink2 / 100ms 间距第二物件收缩为点), 全程无页面异常。
- 回归: `npx tsc -b` 通过; v1-v53 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v50 全绿 (时间轴交互不受影响)。
- 对应改动: osu/timelinePills.ts (新增), components/Timelines.tsx (三种药丸绘制), verifier/v53/*。

## v54 (2026-07-27)
- 位置: verifier/v54/
- 运行: `cd app && node verifier/v54/check.mjs`; `node verifier/v54/cdp-v54.mjs` (需 7100 dev server 已启动)
- 内容: 旋转手柄显示尺寸对齐 lazer。lazer `SelectionBoxRotationHandle` 基准 `Size = 15`, 基类 `SelectionBoxControl.UpdateHoverState` 在 hover/按住时 `ScaleTo(1.5)` -> 22.5px (v50 实现恒定 15px 偏小)。我们的手柄只在 hover/拖拽时显示, 显示即放大态: EditorCanvas 渲染尺寸 15px -> `15 * 1.5 * px` (22.5px 屏幕恒定), redo 箭头随之等比放大。基准常量 `ROT_HANDLE_SIZE = 15` 与命中逻辑不变 (lazer 命中区在静止尺寸 15px 触发 hover 后才放大)。
- 实测: 纯函数 3 断言 (常量 15/12.5 + 角点外扩); 接线断言 3 条; CDP 4 断言 (hover br 手柄后环形扫描测半径: 8 osu 环 16/16 黄 — 旧半径 ~6.1 osu 全灭, 10 osu 环 0/16 — 圆外; 画布缩放 1.2375 屏幕px/osu, 新半径 11.25 屏幕px ≈ 9.1 osu 实测吻合), 全程无页面异常。
- 坑: 手柄尺寸是**屏幕恒定 px**, CDP 探针必须用实测画布缩放 (1.2375, 随窗口/canvas 尺寸变) 换算 osu 距离, 不能假设 1:1; 环形 16 向扫描计数比单点探针抗箭头暗色笔画干扰。
- 回归: `npx tsc -b` 通过; v1-v54 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v50 全绿 (旋转拖拽交互不受影响)。
- 对应改动: components/EditorCanvas.tsx (旋转手柄渲染尺寸), verifier/v54/*。

## v55 (2026-07-27)
- 位置: verifier/v55/
- 运行: `cd app && node verifier/v55/check.mjs`; `node verifier/v55/cdp-v55.mjs` (需 7100 dev server 已启动)
- 内容: 三项需求。
  1. **物件吸附** (新模块 `osu/objectSnap.ts`, 对齐 lazer `OsuHitObjectComposer.TrySnapToNearbyObjects`): 阈值 `OBJECT_SNAP_RADIUS = 6.4` osu px (lazer `OsuHitObject.OBJECT_RADIUS(64) * 0.10`, 严格小于; 用户记忆中的"约4像素"实际为 6.4)。目标点 = 当前可见 (`isVisibleAt`, lazer alive blueprints) 且未选中物件的**中心 (未堆叠, lazer 去 StackOffset) + 滑条尾端** (偶数折返尾在头)。放置 (`snapPlacement`) 与拖拽移动 (`snapDragDelta`: 被拖物件头+滑条尾快照几何逐点试探, 最近一对修正位移) 都生效; 优先级**物件吸附 > 锁定间距** (lazer: 对象吸附 > 距离吸附 > 网格); lazer 无开关、无视觉指示 (预览直接跳过去)。
  2. **Ctrl+方向键逐 px 移动选中物件** (stable 同款): `store.nudgeSelectedPosition(dx, dy)` — 一次按键一次 undo, 滑条控制点随头平移 + invalidatePath。有选区时优先; 无选区时 Ctrl+左右仍是原来的跳前/后物件 (行为保留)。注意这让"有选区时 Ctrl+左/右跳物件"被 nudge 取代 — 是有意的需求覆盖。
  3. **Prev/Next 加原始像素**: `SelectionSpacingInfo` 新增 `prevPx/nextPx` (与倍率同一份 stacked 位置距离, 四舍五入), 面板显示 `0.00x(0px)` 格式。
- 实测: 纯函数 13 断言 (6.4 常量/目标点集合/严格小于边界 6.4 不吸/最近目标/拖拽位移修正/多点最近对/prevPx nextPx); 接线断言 13 条 (含放置先物件吸附后锁定间距的顺序断言); CDP 12 断言 (放置点 (205,103) 吸到 (200,100) 而 (220,140) 原样 ±1、拖拽 B->A 重合 + undo、拖拽 B->滑条尾 (350,300)、Ctrl+右右下 -> (202,101) + 三次 undo 逐步还原、面板 Prev: 7.07x(141px)/Next: 2.25x(180px)), 全程无页面异常。
- 坑: ① CDP 找新放置物件不能 `hitObjects.at(-1)` (按时间排序, 新物件 time=1375 排最前) 也不能 `id > 布景id` (genId 是全局计数器, 新 id 更小) — 用布景 id 集合差。② 放置第二点点到 (211,122) 不是 bug: 是 distanceLock 开着时锁定间距生效 (物件吸附未命中后的下一级), 测试布景显式 `distanceLock = false`。
- 回归: `npx tsc -b` 通过; v1-v55 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v45 (Prev/Next 断言是 includes 子串, 新格式兼容) / v50 / v53 全绿。
- 对应改动: osu/objectSnap.ts (新增), osu/spacing.ts (prevPx/nextPx), osu/store.ts (nudgeSelectedPosition), components/EditorCanvas.tsx (放置+拖拽吸附), components/Timelines.tsx (面板格式), App.tsx (Ctrl+方向键), verifier/v55/*。

## v56 (2026-07-27)
- 位置: verifier/v56/
- 运行: `cd app && node verifier/v56/check.mjs`; `node verifier/v56/cdp-v56.mjs` (需 7100 dev server 已启动)
- 内容: **网格吸附** (新模块 `osu/gridSnap.ts`, 对齐 lazer 三类 PositionSnapGrid)。
  - 语义 (逐行核对 lazer 源码): 正方形 = `RectangularPositionSnapGrid` (旋转后逐轴取整再转回); 三角形 = `TriangularPositionSnapGrid` (pixelToHex/hexToPixel 六边形网格, 线间距 spacing*sqrt(3)/2); 圆形 = `CircularPositionSnapGrid` (半径按间距取整, 中心点原样)。
  - 原点固定游玩区中心 (256,192) (lazer 默认值; 不做 X/Y offset 滑条, 保持简单)。间距 4..256, 初始 = [Editor] GridSize, 修改写回 `bm.editor.gridSize` (lazer 同款写回)。旋转仅正方形 (周期 90) / 三角形 (周期 60), 圆形禁用; `rotateVector` 用 lazer `GeometryUtils.RotateVector` 公式 (x'=x cos+y sin, y'=-x sin+y cos), 输入先 `normalizeRotation` 归一到周期内。
  - 优先级 (lazer `TryMoveBlueprints` :75-77): **物件吸附 > 锁定间距 > 位置网格 (最后应用并覆盖结果)**。滑条控制点 push 只过"物件吸附+网格", 不走锁定间距 (保持既有滑条放置行为)。
  - 网格线**始终显示** (lazer LayerBelowRuleset 无条件添加), 开关只管吸附; 线 alpha 0.1 / 过原点首线 0.2 / 圆环 0.2 首环 0.8, `strokeStyle='rgb(255,255,255)'` + globalAlpha 分级 (不能用 rgba 低 alpha 叠 globalAlpha, 会双重衰减)。开关默认关 (lazer TernaryState.False); lazer 的 Shift 瞬时反转与 GridFromPointsTool 未做 (超范围)。
  - UI: 工具栏锁定间距控件后加 ⊞ 网格开关 + 类型 select + 间距/旋转 number 输入 (data-grid-input=type/spacing/rotation)。
- 实测: 纯函数 19 断言 (rotateVector/normalizeRotation/snapSquare 含旋转 45 手算值 (301.25,192)/triangle 晶格点 (288,192) 与 (272,219.71)/circle len50->64 len40->32 中心点 钳制 (512,192)/线族法向); 接线断言 15 条; CDP 12 断言 (渲染亮度探针 __colMax: square x=288 线 113>90 线间 56<80, circle 首环 163>150 环间 <80; 三类放置吸附 square (290,226)->(288,224) triangle (305,218)->(304,220) circle (330,192)->(320,192); 网格覆盖物件吸附结果 (288,192) 而非 (290,194); 拖拽锚头落格点 (320,224) + undo; 关网格原样 ±1; 控件齐全/间距输入 64 写回 GridSize/圆形时旋转输入 disabled), 全程无页面异常。
- 坑: ① 首环 (r=spacing) 才是 alpha 0.8 的亮环, 最初探针打在 r=2*spacing 的第二环 (alpha 0.2) 导致亮度阈值失败。② 测 select 控件要用 HTMLSelectElement 原生 setter + change 事件 (与 input 的 setter 技巧同理)。③ v55 接线断言按旧源码文本匹配 `return p;`, snapPlacement 重构为 `return gridSnapAt(bm, p);` 后需同步更新断言文本 (语义不变)。
- 回归: `npx tsc -b` 通过; v1-v56 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v50 / v55 全绿。
- 对应改动: osu/gridSnap.ts (新增), osu/store.ts (gridSnap/gridType/gridSpacing/gridRotation), components/EditorCanvas.tsx (类型感知网格渲染 + gridSnapAt + 放置/拖拽/滑条控制点接线), App.tsx (工具栏控件), verifier/v56/*, verifier/v55/check.mjs (断言文本同步)。

## v57 (2026-07-27)
- 位置: verifier/v57/
- 运行: `cd app && node verifier/v57/check.mjs`; `node verifier/v57/cdp-v57.mjs` (需 7100 dev server 已启动)
- 内容: 两项 bug 修复。
  1. **网格间距输入框无法全选输入 10/20**: 旧实现 onChange 逐键 `Math.max(4, Math.min(256, v))` 钳制, 输入 "1" 立即被钳成 4, 永远输不出 "10"。改为 `GridSpacingInput` 组件 (App.tsx): 局部文本态 `useState<string|null>(null)`, 输入中不钳制, 仅合法值 (lazer 4..256) 才提交 store 并写回 `editor.gridSize`, 失焦 (onBlur setText(null)) 还原为已提交值。
  2. **锁定间距默认关**: lazer `ComposerDistanceSnapProvider.cs:63` `DistanceSnapToggle = new Bindable<TernaryState>()`, TernaryState 首成员为 False (`osu.Game/Graphics/UserInterface/TernaryState.cs:14`) -> lazer 默认关。store.ts `distanceLock = true` -> `false` (注释标明依据)。
- 实测: 接线断言 12 条 (默认 false/无残留 true/TernaryState.False 注释/GridSpacingInput 局部态/提交校验/移除逐键钳制/失焦还原/写回保留/tsc); CDP 7 断言 (fresh store distanceLock===false; 逐键 "1" 不提交框内仍显示 1; "10"/"20" 正常提交并写回 GridSize; "999" 超范围不提交; 失焦还原为已提交值), 全程无页面异常。
- 坑 (回归波及的旧断言): ① v56 check 按旧源码文本 `gridSize = c` 匹配, 重构后变量改名 `v` 需同步。② v45 CDP "空白区无 follow point" 探针 (256,250) 正好压在 v56 起始终显示的原点网格线 (x=256, alpha 0.2) 上 -> 布景显式 `gridSpacing = 256` 稀疏化网格 + 探针移到 (250,250)。
- 回归: `npx tsc -b` 通过; v1-v57 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v45 / v55 / v56 全绿。
- 对应改动: osu/store.ts (distanceLock 默认), App.tsx (GridSpacingInput), verifier/v57/*, verifier/v56/check.mjs + verifier/v45/cdp-v45.mjs (断言/探针同步)。

## v58 (2026-07-27)
- 位置: verifier/v58/
- 运行: `cd app && node verifier/v58/check.mjs`; `node verifier/v58/cdp-v58.mjs` (需 7100 dev server 已启动)
- 内容: **选区信息面板防换行**。v55 起 Prev/Next 带 `(px)` 后缀, 极端值如 `Prev: 999.00x(600px)` (20 个 11px 等宽字符 ≈ 133px + px-2 内边距 ≈ 149px) 超出旧 w-32 (128px) 导致换行。修复: SelectionInfoPanel `w-32` -> `w-40` (160px) 并加 `whitespace-nowrap` 兜底; 时间轴容器本是 `flex-1 min-w-0`, 面板加宽即自动缩短, 布局无需其他改动。
- 实测: 接线断言 7 条 (w-40/移除 w-32/nowrap/flex-1 布局/tsc); CDP 4 断言 (布景 1ms 内 600px -> 3000.00x(600px), 比 999.00x 更长的应力串; 面板宽 160; 三行 offsetHeight 均 20px 单行; 无纵向溢出), 全程无页面异常。
- 回归: `npx tsc -b` 通过; v1-v58 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v45 绿。
- 对应改动: components/Timelines.tsx (SelectionInfoPanel 宽度), verifier/v58/*。

## v59 (2026-07-27)
- 位置: verifier/v59/
- 运行: `cd app && node verifier/v59/check.mjs`; `node verifier/v59/cdp-v59.mjs` (需 7100 dev server 已启动)
- 内容: **播放速度 UI**。对齐 lazer `PlaybackControl.cs` (BottomBarContainer, 速度页签 Anchor.CentreRight 在底栏右侧): `PlaybackTabControl` 四档 `tempo_values = {0.25, 0.5, 0.75, 1}`, 百分比显示 (`value:0%` -> 25%/50%/75%/100%), 激活页签加粗高亮 (lazer textBold FadeTo)。实现在 BottomTimeline 右侧播放控制区 (时间显示左侧), "倍速" 小标签 + 四页签, 点击调既有 `store.setRate(v)` (store.playbackRate/clock.rate/WebAudio source.playbackRate 三链路此前已就绪, 播放中切换 = pause+play 重启 source 重锚定)。lazer 还调 AudioAdjustments.Tempo (变速不变调); 我们用 playbackRate (变速变调, WebAudio 无内置 tempo 算法), 差异从简。
- 实测: 接线断言 9 条 (四档值/百分比/setRate/激活加粗/底栏位置/store 三链路/tsc); CDP 15 断言 (4 页签标签与顺序、默认 1.0 且 100% 激活、暂停态四档往返点击 rate+加粗、播放中切 50% 不中断且 rate=0.5、半速实测 800ms 推进 408ms), 全程无页面异常。
- 回归: `npx tsc -b` 通过; v1-v59 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本); CDP 抽跑 v45 绿。
- 对应改动: components/Timelines.tsx (BottomTimeline 倍速页签), verifier/v59/*。

## v60 (2026-07-27; 2026-08-10 重写: signalsmith-stretch 替换手写 WSOLA)
- 位置: verifier/v60/
- 运行: `cd app && node verifier/v60/check.mjs`; `node verifier/v60/cdp-v60.mjs` (需 7100 dev server 已启动)
- 内容: **变速不变调** (lazer `AudioAdjustments.Tempo` 语义)。初版为手写 WSOLA, 现替换为 signalsmith-stretch 官方 Web Audio 发布版 (npm `signalsmith-stretch`, MIT, WASM/AudioWorklet, WASM 内嵌 base64 无外部资源), 提升 0.25x/0.5x/0.75x 变速音质:
  - `osu/clock/tempoWorklet.ts`: 封装 `SignalsmithStretch(actx)` 创建节点 + `TempoNode` 类型 (包无 TS 声明, 见 src/types/signalsmith-stretch.d.ts)。**buffer 模式**: 整首 PCM 经 `addBuffers` 移交节点内部缓冲, 不连接输入 (必须保持 numberOfInputs=1 默认; 为 0 时其静音分支解引用空输入列表会崩)。
  - 锚定: `schedule({output: startW, input: offset, rate})` 在 AudioContext 时间线上锚定 "谱面位置↔播放时刻", 与 `source.start(when, offset)` 同语义; 节点自补偿内部延迟 (默认 preset 总延迟 120ms, `latency()` 可查), 每渲染块按映射重定位 — 实测冲激落点偏差 <3ms (含 0.25x 与仅提前 20ms 排程), 全程无漂移, app/时钟层无需任何延迟补偿。
  - store: 时钟锚定 (`clock.rate`/`onStartedAtCtxTime(startW)`) 与 source 路径一致, hitsound/滑条循环排程不变; 播完由 tempoEndTimer 定时器处理 (节点无 ended 回执; **不能提前 schedule 未来 stop** — 其"清除其后排程"语义会把未来 start 一并丢弃); 未就绪回退 playbackRate (变调) 且就绪后自动 pause+play 重进; 换歌销毁旧节点 (持有旧 PCM); rate=1 不走引擎; HTMLAudio 降级 `preservesPitch` 不变; AnalyserNode(fftSize 4096) 频谱钩子保留。
- 实测: Node 沙箱加载**真实 WASM worklet** 23 断言 (注册/ready/延迟 120ms; 冲激落点 1.0/0.2/1.7/0.2ms; 0.5x 时长翻倍+基频 441Hz+起始前静音+收尾静音; 0.25x 基频 525Hz; stop 静音); 接线断言; CDP 全绿 (预热/0.5x tempoActive+半速 408ms/0.25x 频谱 14/14 命中原音高且无 1/4 频率峰值/seek 保持/ended 停曲末/rate1 tempoActive=false, 无页面异常)。
- 坑: ① schedule 的"清除其后排程"按 outputTime (缺省 = worklet 当前时刻) 判定, 未来 stop 会吞掉未来 start — 播完 stop 必须到点再发。② numberOfInputs=0 在 !active 分支解引用空输入列表崩溃, 必须保持默认 1 且不连接。③ schedule 消息需领先节点内部延迟到达才能完全补偿, 否则过渡处短暂 soft catch-up (位置映射仍精确, 无漂移)。
- 对应改动: osu/clock/tempoWorklet.ts (重写为 signalsmith 封装), osu/clock/wsola.ts (删除), osu/store.ts (引擎接线/播完定时器), components/Timelines.tsx (tooltip), src/types/signalsmith-stretch.d.ts (新增), verifier/v60/*。

## v61 (2026-07-28)
- 位置: verifier/v61/
- 运行: `cd app && node verifier/v61/check.mjs`; `node verifier/v61/cdp-v61.mjs` (需 7100 dev server 已启动)
- 内容: 两项对齐 lazer 的时间轴改动。
  1. **未变速绿线也显示 SV 药丸**: lazer `TimelineHitObjectBlueprint.cs:130-137` 每个 IHasSliderVelocity 物件都挂绿色 SV 胶囊, 无"与上一条不同才显示"判断; 等值剔除只在导出 .osu 时 (`LegacyBeatmapEncoder.cs:325` IsRedundant)。`svChangePoints` -> `svPoints` (全部绿线出药丸, SV 重申/纯音量/纯采样集变化的绿线同样显示)。
  2. **红绿线三角旗 -> 竖线**: 移除三角形旗标, 改为 lazer 色 (Red2 #eb4747 / Lime1 #b2ff66) 2px 全高半透明竖线 (alpha 0.55/0.45; lazer `PointVisualisation.cs` 为 4px 圆角竖条半透加色, 我们取竖线语义)。v28/v53 旧断言同步更新。
- 实测: 纯函数 7 断言 (SV 重申/纯音量/纯采样集绿线全出/排序/非 SV 绿线过滤); 接线断言 9 条; CDP 7 断言 (三条未变速绿线全出 0.50x 药丸/y=30 物件行区域有红绿竖线/旧三角旗位置无残留/无点处无竖线), 全程无页面异常。
- 回归: `npx tsc -b` 通过; v1-v61 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本; v28 旗标断言改竖线色); CDP 抽跑 v45 / v53 全绿。
- 对应改动: osu/timelinePills.ts (svPoints), components/Timelines.tsx (竖线渲染), verifier/v53/* + v28/check.mjs (旧断言同步), verifier/v61/*。

## v62 (2026-07-28)
- 位置: verifier/v62/
- 运行: `cd app && node verifier/v62/check.mjs`; `node verifier/v62/cdp-v62.mjs` (需 7100 dev server 已启动)
- 内容: 绿线音效集编辑 + 插入默认值克隆。
  1. **绿行全字段编辑** (.osu 绿行本就携带 SV+sampleSet+sampleIndex+volume+kiai, lazer `LegacySampleControlPoint`; 解析器 8 字段往返是既有能力): Timing 表格新增音效集下拉 (Normal/Soft/Drum=1/2/3)、自定义序号输入、kiai 勾选 (effects bit0), 红线另有"省略小节线"勾选 (bit3, lazer OmitFirstBarLine)。修改经 emit->dataVersion 触发 hitsound 事件表重建, 立即影响播放。
  2. **插入默认值克隆** (新模块 `osu/timingEdit.ts`, lazer `ControlPointList.addNew` :161-184 克隆语义): `defaultNewPoint` = 当前时间生效同类点 (effectivePointAt: 同类 time<=t 最后一条) 全字段克隆; 无同类点用格式常规默认 (红 500ms/绿 -100/set1/vol80)。替换原硬编码默认。
- 实测: 纯函数 14 断言 (effectivePointAt 边界/克隆全字段/无同类默认/setEffectBit 位运算); 接线断言 11 条; CDP 10 断言 (插入绿线克隆 SV0.5/Drum/idx2/vol45/kiai、插入红线克隆 150BPM/3拍/Soft/vol55、表格改音效集/序号/kiai/omit、序列化往返 `1000,-200,4,2,5,45,0,0` 与 `0,400,3,2,0,55,1,8`), 全程无页面异常。
- 回归: `npx tsc -b` 通过; v1-v62 全部 check.mjs 绿 (v8/v13/v14 仅 CDP 脚本)。
- 对应改动: osu/timingEdit.ts (新增), components/TimingPanel.tsx (表格列 + 插入克隆), verifier/v62/*。

## v63 — 上时间轴插入按钮 + 双击胶囊编辑弹窗
- `store.ts`: `timingPointDialog` 状态机 (open/close/apply/remove), apply 走 pushUndo + 替换或插入 + 按时间排序 (一次 undo)
- `TimingPointDialog.tsx`: 红/绿线全参数弹窗 (时间/BPM或SV/拍号/音效集/序号/音量/kiai/省略小节线), edit 模式带删除; BPM<->beatLength、SV<->beatLength 换算
- `Timelines.tsx`: 右上角 +红/+绿 按钮 (草稿 = defaultNewPoint 克隆当前时间生效点); hitTestTimingPill 按绘制同款几何 (文本宽+10, y=63/76.5 高13) 命中, 双击开 edit 弹窗
- 验证: verifier/v63 (tests 4 组 store 语义 + check 4 组源码断言 + cdp 4 组端到端: 插入克隆草稿/双击编辑音量/红线 omitBar+取消不变/弹窗内删除)

## v64 — 多边形生成 (lazer PolygonGenerationPopover)
- `convert/polygon.ts`: 移植 tryCreatePolygon — 弦长=DS×velocity×timeSpacing (velocity=100×SM×sv/beatLength, sv 取最近 endTime<=t 滑条自身绿线, clamp [0.01,10]), R=弦长/(2·sin(π/n)), θᵢ=起始角+(i+1)·2π/n, 圆心固定 (256,192); 顶点 3-32/圈数 1-10/起始角 0-180/DS 0.1-6; 出游玩区 => outOfBounds
- `snapBeatTime`: SnapTime 四舍五入到当前红线 beatLength/divisor 网格; 每点 t=SnapTime(t+timeSpacing)
- `PolygonDialog.tsx`: 四参数 + newCombo (默认跟随选区 NC 状态) + 实时预览 (hideIds 空) + 参数记忆 + applyConversion 一次 undo; 出界禁用创建
- 入口: Inspector 生成区按钮 (两分支) + Ctrl+Shift+D (lazer 同款快捷键)
- 验证: verifier/v64 (tests 5 组纯函数 + check 3 组源码断言 + cdp 4 组端到端: 快捷键开窗预览/改顶点实时更新+应用+undo/出界禁用/newCombo 仅首件); v36 旧断言同步 conversionDialog 联合类型

## v65 — 批量复制 (自研, lazer 无此功能)
- `src/osu/duplicate.ts`: `computeDuplicate` — 选中物件复制 N 份到后续时间; 第 i 份 = 时间 +i×间隔拍 (`advanceByBeats` 逐红线段换算, 跨 BPM 保拍位, 各物件按自身时间推进) + 绕锚点旋转 i×角 + 平移 i×向量 (累积); 锚点三模式与普通旋转相同 (选区包围盒/游玩区中心/自定义点); 转盘位置固定只动时间; 滑条控制点变换保留红锚点与长度; 副本全字段深拷贝继承 hitSound/newCombo
- `DuplicateDialog.tsx`: 次数 1-99/间隔 0.25-64 拍/旋转 ±360°/向量 ±512px; 锚点直接复用 store.originMode/customOrigin (画布自定义点拖拽生效); 实时预览 (hideIds 空, 原物件保留) + 参数记忆 + applyConversion 一次 undo
- 入口: Inspector 生成区 批量复制 按钮 (两分支, 未选中禁用)
- 验证: verifier/v65 (tests 4 组纯函数 + check 3 组源码断言 + cdp 6 组端到端: 预览/参数实时更新/三锚点旋转/平移累积/应用+undo/取消); v36/v64 旧断言同步 conversionDialog 联合类型

## v66 — 手绘滑条 (完整对齐 lazer B-spline 拟合)
- `freehand/pathApproximator.ts`: osu-framework PathApproximator 移植 — BSplineToPiecewiseLinear (Boehm 节点插入 + 自适应细分) / PiecewiseLinearToBSpline (Cox-de Boor 基矩阵 + Adam 优化, 每 11 步重排标签) / 弧长插值器
- `freehand/bsplineBuilder.ts`: IncrementalBSplineBuilder 逐行移植 — FD_EPSILON=2.0 采样 7 阶平滑, 32 窗口 4 倍均值拐角检测, Tolerance×曲率密度布点, 近直线特判, <4px 细节丢弃 (尾部跟随点), 全量 200 迭代 lr=5 / 绘制中末段 10 迭代带 mask / Finish 100 迭代
- `freehand/freehandFit.ts`: tryCircleArc (外接圆 + 损失/单向 ≤ 一圈判定) + 段组装 (段起点红锚点; 单段圆弧 => 整条 P)
- `EditorCanvas.tsx`: 滑条工具只有头部时左键按下 = 手绘候选 (排在末点切红之前, 否则头部起笔被截获), 超 4px 进 Drawing (Degree 4 / Tolerance 1.8 / Corner 0.4 / Circle 0.0015, 原始光标点不吸附), 实时拟合预览走 pendingSlider; 松开 Finish 建滑条 (单弧 P / 否则 B 红锚点加倍, 长度几何全长 + 锁定间距吸附, 一次 undo); window mouseup 兜底; 候选未拖动 = 单击放点 (近头部则切红)
- 验证: verifier/v66 (tests 6 组纯函数: 直线 2 点/圆弧 singleArc 半径 ≈ 50/L 形 2 段红锚点/FD_EPSILON 细节丢弃 + check 4 组源码断言 + cdp 4 组端到端: 弧 => P 长 76/直线 => B/L 形 => B 重复对/单击放点不回归)

## v67 — Ctrl+S 保存谱面 (lazer Editor Save 语义)
- `osu/saveMap.ts`: saveBeatmap 三通道按来源路由 — server (服务器直读目录, POST /api/local-fs/write 写回原文件) / native (File System Access 授权目录, 手势内 requestPermission readwrite 后 createWritable 写回) / download (.osz/拖拽/演示谱面, 兜底下载); mapFileName stable 命名 "Artist - Title (Creator) [Version].osu" 剔除 Windows 非法字符, ASCII 空回退 Unicode; pickSaveRoute 纯函数按目录对象能力 (writeFile/queryPermission) 判定
- `store.ts`: mapSource (曲库目录 + 原文件名, load() 第 5 参传入, SongLibrary openDiff 记录) + save() (反馈消息区分 已保存/已导出/保存失败, 2.6s 自动清除, lastSave 测试挂钩)
- `server/localFsCore.mjs`: /api/local-fs/write (POST, body=文件内容, 沿用 rootAbs 越界防护); vite.config.ts 与 electron/main.cjs 同步加请求体收集; localFsCore.d.mts 声明同步; serverFs.ts serverDir 实现 writeFile, library.ts FsDirLike 加可选 writeFile
- `App.tsx`: Ctrl+S (preventDefault 拦浏览器保存页); 工具栏 data-save-message 反馈; 导出 .osu 按钮复用 mapFileName/downloadText
- 验证: verifier/v67 (tests 4 组纯函数: 命名/路由/序列化往返/server 通道写出 + check 6 组源码断言 + cdp 4 组端到端: 无来源下载 stable 命名/服务器来源写回含修改物件/失败反馈不清 lastSave/反馈自动清除)

## v68 — 批量复制增强 (复制绿线 / 向量箭头拖拽 / 自定义锚点吸附)
- `osu/duplicate.ts`: DuplicateParams 加 copyGreenLines (默认关); computeDuplicateTiming 纯函数 — 源 = 落在任一源物件 [time, endTime] 内的绿线 (滑条 = 整条 duration, 单点/转盘 = 该刻), 每份按与物件相同的 advanceByBeats 拍偏移, 共享绿线去重 + 同份目标时刻撞车保留后者
- `store.ts`: conversionPreview/applyConversion 支持绿线副本 (timingPoints 第三参, 同一次 undo); dupVectorView (锚+向量, 非响应式画布每帧读) + dupVectorDragHandler (弹窗注册回写)
- `DuplicateDialog.tsx': "复制绿线" 勾选框 (显示将生成条数); 绿线副本预览上时间轴 (Timelines/renderer mergedWithPreview 合并, WYSIWYG); 向量≠0 时画布画青色箭头 — 锚 = 第一批(源)物件结尾 (最后源物件尾端, 滑条取 sliderTailPoint), 拖箭头头 (10px 命中) 实时回写 dx/dy
- `EditorCanvas.tsx': 自定义旋转锚点拖拽加 物件吸附 (全部可见物件中心/滑条尾, 6.4px) + 网格吸附, 与物件放置同级 (批量复制与变换共用)
- 验证: verifier/v68 (tests 4 组纯函数: 开关/范围/共享去重/跨红线拍位/预览合并 + check 5 组源码断言 + cdp 4 组端到端: 预览 4 条绿线+应用+undo/箭头锚+拖头改向量+预览联动/锚点物件吸附/锚点网格吸附); v34/v36/v65 旧断言同步 (语义不变)

## v69 — 修复: 批量复制预览滑条长度不随"复制绿线"切换变化
- 根因: 上时间轴 objEnd 始终用 bm.timingPoints 推导滑条时长 (长度/头部SV), 预览副本落在不同 SV 区时条长 = 落点现有 SV, 与勾选无关; 应用后 (绿线已写入) 行为不同 => 预览不 WYSIWYG
- `osu/renderer.ts': 抽 objectEndAt 纯函数 (滑条 = 长度/头部SV×折返, 转盘 = endTime 兜底 +1000, 单点 = time)
- `Timelines.tsx': objEnd 改用合并预览绿线后的 timing (排序), 勾选复制绿线时预览条长 = 应用后效果
- 验证: verifier/v69 (tests 2 组纯函数: 推导公式/SV 0.5 翻倍/折返/转盘 + 合并预览集成 + check 2 组源码断言 + cdp 1 组端到端: 黄描边跨度实测 714ms vs 357ms, 73px ≈ 期望 72px)

## v70 — 全页签上下时间轴 + timing 页签紧凑独立窗口
- `App.tsx`: TopTimeline + SelectionInfoPanel 移出页签条件, 所有页签(edit/timing/…)都显示上时间轴与下时间轴, 原页签 UI 排其下
- `osu/timingEdit.ts`: formatMsTime (h:mm:ss.mmm, 负值钳 0) + activeGreenAt (当前时间生效绿线, 红线后复位, 与 timingAt 同语义)
- `store.ts`: timelineHoverTp 字段 (上时间轴悬停命中的红/绿线)
- `Timelines.tsx`: TopTimeline onMouseMove 悬停追踪 (±4px 内最近红/绿线, 拖拽中不追踪), onMouseLeave 清除
- `TimingPanel.tsx`: full 模式重写为紧凑独立窗口卡片 (w-fit 居中, border-collapse, 单元格 px-2 py-1 text-center whitespace-nowrap 连续排版); 四项 — 1. 时间输入框后加 data-tp-fmt 时分秒显示; 2. 红绿线属性连续排版并居中; 3. 悬停上时间轴红绿线 => 对应行 data-hover-tp 高亮 (bg-sky-500/25); 4. 当前时间生效绿线行 data-active-green 实时高亮 (bg-emerald-500/20), seek 即变; 右侧 w-72 说明栏
- 验证: verifier/v70 (tests 2 组纯函数: formatMsTime 5 例 + activeGreenAt 6 例 + check 4 组源码断言 + cdp 4 组端到端: timing 页签双时间轴+行渲染/0:00:01.000 格式/悬停命中+行高亮+移开清除/seek 1200-1600-2100 生效绿线跟随)

## v71 — timing 窗口内滚动条 + 切页签自动滚到生效绿线行
- `TimingPanel.tsx`: 顶部控制栏 (CS/AR/OD/HP + 增线按钮) 固定不滚, 表格区独立滚动 (data-tp-scroll, full 模式 max-h-[65vh]) => 滚动条收进紧凑窗口内部
- `osu/timingEdit.ts`: scrollTargetIndex 纯函数 — 生效绿线行优先, 无生效绿线则最近一条 time <= t 的点, 全在之前则首行, 空表 -1
- `TimingPanel.tsx`: 挂载后 rAF 按 scrollTargetIndex 把目标行滚到容器中部 (容器内 scrollTop, 不动外层页面); 页签切换组件重挂载 => 每次切到 timing 都自动定位
- 验证: verifier/v71 (tests 1 组纯函数 7 例 + check 3 组源码断言 + cdp 3 组端到端: 26 行布景容器限高滚动/切入自动滚到生效绿线行 15 且可视/seek(500) 切走切回滚回顶部)

## v72 — timing 表头行固定在窗口内不滚动
- `TimingPanel.tsx`: thead 改 sticky top-0 z-10 + th 加底色 bg-[#16161d] 遮挡滚动内容 (data-tp-thead 测试挂钩), 类型/时间等表头行在表格滚动时固定可见
- 验证: verifier/v72 (纯样式改动无 tests; check 2 条源码断言 + cdp 2 组端到端: 自动滚动 257px 后表头贴容器顶 offset=0 / 手动滚到底部表头仍固定)

## v73 — 手绘滑条落盘对齐 lazer 导出 stable (B 样条→贝塞尔转换)
- 根因 (对照 lazer SliderPlacementBlueprint + BezierConverter.ConvertToModernBezier + framework PathApproximator.BSplineToBezier): v66 把 builder 的 degree-4 B 样条控制点原样存为 stable 'B' (贝塞尔锚点), 段内 <=5 点时两者恰好一致, >=6 点的平滑长段被当 degree-(n-1) 高阶贝塞尔渲染 => 振荡偏离手绘轨迹; 多段内弧段被当二次贝塞尔; tryCircleArc 两处 dir==0 未按 C# continue 跳状态更新
- `freehand/pathApproximator.ts`: 导出 bSplineToBezier (framework BSplineToBezier — Boehm 节点插入后各 piece 平铺, 相邻 piece 共享端点 = 连续重复点)
- `freehand/freehandFit.ts`: convertCircleToBezierAnchors 移植 (BezierConverter circle_presets 5 档 + de Casteljau 收敛到 thetaRange + 旋转归位); fitSegmentsToPoints 重写 — B 样条段 => bSplineToBezier (piece 接缝合并为红锚点), 弧段单段保留 3 点 'P' / 多段内 => 圆预设锚点, 非末段不重复尾点 (与 lazer 同构); tryCircleArc 两处 continue 语义修正
- EditorCanvas 无需改动: 预览/成图同走 fitSegmentsToPoints, 预览即 WYSIWYG
- 验证: verifier/v73 (tests 6 组纯函数: Boehm 平铺/圆预设贴合 r 误差 0.02px/8 点段 3 接缝且转换后路径 ≡ B 样条 (偏差 < 0.25 容差)/builder 长笔画集成/多段弧转换/单弧 P 与直线回归 + check 4 组源码断言 + cdp 3 组端到端: 波浪笔画 dup=3 接缝 偏差 2.24px/弧+拐角弧段多锚点 弧主体偏差 0.15px 全程 5.10px (拐角窗口平滑)/无异常); v66 旧断言全部保持绿

## v74 — 手绘滑条四项 (B4 少控制点落盘 / 拖过时间轴不 seek / 预览连线 / 一键手绘)
- **B4 落盘 (对齐 lazer 编辑器)**: 手绘非单弧滑条落盘 curveType 改 'B4' (lazer 扩展格式 B4|, degree-4 B 样条, 控制点 = builder 原始输出, 450px 波浪笔画 8 个控制点 vs v73 贝塞尔锚点 20 个); 弧特判仅单段 (整条 P), 多段内弧段保留 B 样条控制点 (形状不变点更少; lazer 记 PERFECT_CURVE 段但我方单类型模型不支持混合段类型)。注意: B4 与 lazer 保存的 .osu 一致, stable 无法读取 (lazer 自身同此前提, stable 导出需经 BezierConverter 转换, 转换器已保留备用)
- `sliderPath.ts`: computeRawPath 加 case 'B4' (bsplinePath: 重复点分段 + bSplineToPiecewiseLinear degree-4); resolveSliderCurveType B4 + 红点对保持 B4; PendingPoint.bspline 标记 => computePendingPath 段按 B4 渲染 (修复 3 点段误推断 P); parser/serializer 原样往返 B4
- **拖过时间轴不 seek (根因)**: canvas onMouseLeave 此前会调 onMouseUp => 手绘被提前 finish 且 canvasDragging 被清 => 按钮仍按着经过时间轴时误 seek; 修复: freehandRef/drawCandRef 进行中 onMouseLeave 不终止 (与 v50 缩放/旋转同机制, window mousemove 继续采样 + window mouseup 收尾); 候选登记时也置 canvasDragging=true
- **预览控制点连线**: drawPendingSlider 加 2px 白线连接控制点 (与选中滑条 lazer PathControlPointConnection 一致)
- **一键手绘**: 滑条工具无待放点时左键按下 = 立即放头 + 登记 isHead 手绘候选, 保持按住续拖直接进手绘 (lazer OnDragStart 手感); 松开未拖动 = 头已落好, 不加点不切红
- 验证: verifier/v74 (tests 4 组纯函数: B4 路径/类型解析/预览 bspline/.osu B4 往返 + check 4 组源码断言 + cdp 4 组端到端: 一键 B4/单击放头不回归/拖过时间轴不 seek 且笔画不中断/弦上白色连线像素 7/7); v66/v73 旧断言同步 v74 语义

## v75 — 落盘弧段保形 + Ctrl+G 反转 (lazer 对齐)
- **落盘弧段贝塞尔锚点转换**: 点击放置滑条时预览按段推断类型 (3 点段 'P' 圆弧渲染), 但 finishSlider 落盘 'B' 保持控制点不动, 3 点段被 de Casteljau 当二次贝塞尔 => 形状塌掉 (实测偏差 50px)。修复: sliderPath.ts 新增 preserveArcsForBezier — 'B' 控制点列按红锚点重复对分段, 恰 3 点的段走 v73 移植的 convertCircleToBezierAnchors (lazer BezierConverter 圆预设, lazer 导出 stable 同款), 段间共享点直接拼接自动形成重复对, 坐标取整; 共线 3 点段原样 (退化直线), 2 点/4+ 点段不动; 非 'B' 原样返回。转换后与预览弧偏差 0.22px, WYSIWYG 保持。坑: 段重拼接时别再补一个 dup — 相邻段本就共享边界点, 补了会变三连点 (退化零长段)。
- **Ctrl+G 反转 (lazer OsuSelectionHandler.HandleReverse + SliderPathExtensions.Reverse)**: 新增 src/osu/reverse.ts — reverseSlider: 新头 = PositionAt(length) 截断真尾端; 截断滑条 (几何 > length) 丢尾端整段 (保留跨界段); 'P' 单段截断重算中点 = PositionAt(length/2) 保形; 控制点列整体反转 (红锚点重复对反转后仍相邻, stable 单 curveType 模型免 lazer 的段类型前向传播); edgeSoundsRaw/edgeSetsRaw 按 '|' 分段反转。reverseSelection: 多选时间镜像 o.time = selectionEnd - (o.end - selectionStart) (duration 镜像前求值; 转盘同款只改 time 不动 endTime), 反转后按新时间重排且 newCombo 保持时序位置 (combo 数字位置不随物件走)。store.reverseSelected: 一次 undo + invalidate 滑条路径缓存 + beatmap 重排序; 单选非滑条无操作 (lazer CanReverse: >1 或任一滑条)。
- **键位冲突处理**: 原 Ctrl+G = 旋转 90° 让位给反转 (lazer Ctrl+G = Reverse); 旋转 90° 改绑 lazer 官方键位 Ctrl+, (逆时针) / Ctrl+. (顺时针) (SelectionBox.cs OnKeyDown: Key.Comma/Key.Period); Ctrl+H/J 镜像不变。Inspector 提示文本同步; v17 check 旧断言 (Ctrl+G 旋转) 同步为新键位。
- 验证: verifier/v75 (tests 12 组纯函数: 弧转换保形/共线退化/多段重复对/非 B 不动 + 反转头尾互换/形状精确反转/截断 P 保形/截断丢段/edgeSounds 反转/时间镜像/newCombo 保持/单选无操作 + check 6 组源码断言 + cdp 4 组端到端: 弧段落盘保形+红锚点保留/Ctrl+G 头尾互换+undo 还原/单 circle 无操作/双 circle 时间镜像+newCombo 时序); CDP 端口 9411 (9410 被本机其他服务占用); 坐标断言用 ±1 容差 (osu->client->osu 往返舍入); addObject 不自动选中, CDP 布景需显式 select。

## v76 — 放置预览幻影尾点 + 节点拖拽吸附
- **预览尾点手柄**: 创建滑条时预览不显示当前光标处 (滑条尾) 的控制点。sliderPath.ts 新增 pendingPhantomPoint (cursor 距末点 >2 才计入, 从 computePendingPath 抽出, 路径幻影点与渲染共用同一判定); drawPendingSlider 用同一判定把幻影尾点接入白色连线并画白色手柄 (lazer 放置预览: 光标即当前滑条尾的控制点)。
- **节点拖拽吸附**: 修改已建滑条时拖控制点 (含头部、红锚点成对) 原先只吃 round 不吸附; 现与放置同款规则 — 物件吸附 (snapToNearby <6.4px, 目标 = 除本滑条外的可见物件位置+滑条尾) 优先, 网格吸附 gridSnapAt 最后应用并覆盖; 仍不钳制游玩区 (v29 语义保持, 旧断言已同步)。放置侧 (放头/续点) v56 起本就有吸附, 未动。
- 验证: verifier/v76 (tests 2 组纯函数: 幻影点判定/computePendingPath 一致性 + check 3 组源码断言 + cdp 3 组端到端: 幻影手柄增亮 23->206/拖控制点吸附 circle/拖头吸附网格交点 (288,192)); v29 check 节点拖拽断言同步 (round(p)->round(sp))。

## v77 — Electron 原生 "文件" 菜单 (stable 风格)
- **需求**: 打包 exe 后窗口菜单栏最左侧加 "文件" 菜单 (浏览器/dev 无变化): 保存 (同 Ctrl+S) / 打开一个难度 (当前谱面内切换) / 打开最近的难度 (持久化记忆) / 打开歌曲文件夹 (文件浏览器) / 在记事本中打开.osu文件。
- **主进程 (electron/main.cjs)**: buildMenu() 动态建菜单 — 保存 (CmdOrCtrl+S accelerator, enabled 取决于已加载) 与难度/最近项均经 webContents.send("menu-cmd") 下发; 打开一个难度子菜单 = 渲染端上报的当前文件夹难度列表 (当前项加 ✓); 打开最近的难度子菜单 = settings.json recents (server/recentsCore.mjs pushRecent: 置顶+同键去重+上限10, 每次 menu-state 上报时持久化); 打开歌曲文件夹 = shell.openPath(songsDir+folderRel); 记事本 = spawn notepad.exe (detached+unref); 非服务器来源 (拖拽导入, folderRel=null) 时文件夹/记事本项禁用。menu-state IPC 收到后重建菜单。
- **preload/桥接**: osuEditor.menuState(state) + onMenuCommand(cb) (可退订); electronBridge.ts 类型同步 (ElectronMenuState/ElectronMenuCommand)。
- **渲染端 (src/osu/electronMenu.ts)**: reportMenuState (store.load 末尾调用, 非 Electron 无操作) — folderRel 取 serverDir 新增的 serverRel (FsDirLike 加可选字段), listDifficulties 组难度子菜单 ([version] fileName); handleMenuCommand — save => store.save, open => openServerDifficulty (serverDir('songs', rel)+loadDifficulty+store.load 记录来源, 与曲库 openDiff 同路径); App.tsx 订阅 onMenuCommand (open 后关曲库面板); window.__osuMenuCmd 调试暴露。
- 验证: verifier/v77 (tests 6 组 pushRecent 纯函数 + check 4 组源码断言 (main/preload/electronMenu/接线) + cdp 4 组: 非 Electron 惰性/夹具 Songs 目录 open 加载/切换同夹具难度 2/打开不存在文件静默失败; 布景临时改写 local-dirs.json (vite 每请求重读), finally 恢复)。坑: cdp 脚本算 ROOT 必须用 fileURLToPath (目录名含中文, 手写 pathname 解码会留 %E7 编码); 原生菜单/notepad/shell 无法 CDP, 仅 node --check + 源码断言覆盖。

## v78 — 自定义网格中心 (可拖拽)
- **需求**: 为网格指定自定义中心, 逻辑同自定义锚点中心 (customOrigin), 支持拖拽可视化的中心标记。
- **store.ts**: gridOrigin (默认 (256,192) = 游玩区中心, lazer OsuGridToolboxGroup StartPosition 默认) / gridOriginCustom (默认关) / setGridOrigin (取整) / setGridOriginCustom / currentGridOrigin() = custom ? gridOrigin : GRID_ORIGIN。UI 状态, 不入 undo/谱面 (对齐 customOrigin 惯例)。
- **EditorCanvas.tsx**: gridSnapAt 与物件拖拽网格吸附两处原点 GRID_ORIGIN => currentGridOrigin() (放置/节点拖拽/物件拖拽全部生效); 网格线渲染同一原点 (O = currentGridOrigin(), 所见即所吸); 标记渲染 = 青色 #4df3ff 方框 (rect m±7) + 十字 (±14~±4) + 中心实心点 (r2.5), 仅 gridOriginCustom 时显示, 与工具无关; mousedown 标记命中 (半径 12, 与自定义原点同款) 置于所有工具分支之前 => 全工具可拖, 只改原点不进 undo; 拖拽只做物件吸附 (snapToNearby), 不做网格吸附 — 网格以标记自身为原点, 吸附会自锁跳动 (用户反馈修正); 不钳制游玩区; window mouseup 重置 gridOriginDragRef。
- **App.tsx**: 网格旋转输入后加 "◎ 中心" 开关 (开启时青色高亮) + 开启后显示 x/y 两个 number 输入 (对齐 lazer StartPositionX/Y 可配)。
- 验证: verifier/v78 (tests 5 组纯函数: 方形自定义原点/原点吸自身/默认原点回归/圆形径向吸附/三角形原点附近 + check 3 组源码断言 + cdp 4 组端到端: 自定义原点放置吸附 (292,176)+关自定义回归 (288,192)/circle 工具+网格吸附开启下拖标记仍精确跟随 (150,120) 不吸自身网格且不误放物件/标记像素 rgb(77,243,255)/开关切换 custom 且 x/y 输入显隐)。坑: 采样标记像素前须把光标移开 (buttons:0 hover), 否则 circle 工具放置预览盖在标记上; v68 check 的 window mouseup 行断言同步 (同行新增 gridOriginDragRef 重置)。

## v79 — 上方时间轴: 点击不改时间 + 尾圆可命中
- **需求 (用户反馈)**: 点击上方时间轴不该改变当前时间; 左键点物件有时会跳时间且选不中鼠标下的物件; 右键物件有时删不掉。根因: 单击物件/尾端/空白均会 seek (对象时间/尾时间/点击位置), seek 后窗口重居中导致视觉错位; hitTestMarker 只测头圆, 点在滑条/转盘尾圆上时落空 => 走框选分支 seek 且选不中, 右键同逻辑删不掉。
- **点击不 seek (Timelines.tsx)**: finishMarkerDrag 三个收尾分支 (框选未移动/拖尾未移动/物件未拖动) 全部去掉 seek — 单击物件 = 仅选中, 单击空白 = 仅清空选区, 单击尾端 = 无操作; tick 行 mousedown 不再 seek (仅清空选区); 按住拖动 scrub seek 移除; TopTimeline 的 seekFromEvent 删除 (BottomTimeline 不受影响, 仍可点击定位)。
- **尾圆命中**: 命中逻辑抽为纯函数 src/osu/timelineHit.ts timelineMarkerHit — 头圆与尾圆 (end-time>1ms 的物件) 同为命中目标, 像素阈值 rad+3 就近胜出; 连体条中段仍不命中 (v50 框选保护语义保持)。左键选中/拖拽预备与右键删除共用此命中, 尾圆上右键删除修复。
- 验证: verifier/v79 (tests 9 组纯函数: 头圆/尾圆/就近/阈值/中段不命中/窗口外 + check 2 组源码断言 (finishMarkerDrag 内无 seek, scrub 已移除) + cdp 5 组端到端: 点头圆/点尾圆选中且时间不变/点中段清空选中/右键尾圆删转盘/右键头圆删单点); 旧断言同步 — v32 (点击=选中不 seek), v35 (单击尾端不 seek), v45 (单击空白仅清空), v50 (命中逻辑挪 timelineHit.ts)。

## v80 — 上方时间轴: 连体条中段单击选中/右键删除 (barHit 兜底)
- **需求**: 点击滑条中间部分也要能选中滑条。与 v50 (条中段命中会抢走框选) 调和: barHit 只在**单击(未拖动)且圆命中落空**时兜底 — mousedown 拖拽预备仍只认头/尾圆, 按住拖动经过条区域照常进框选; 拖动与单击分流后两者兼得。
- **timelineHit.ts 新增 timelineBarHit**: 条 [sx,ex] 含 px 且有时长 (end-time>1ms) 的物件中, 取 time 最晚者 (绘制序 = 时间序, 最晚画在最上层); 排除窗口外与无时长物件。
- **Timelines.tsx 接线**: finishMarkerDrag 框选收尾未拖动分支 — 落空时先查 barHit, 命中则 select([...base, barId]) (Shift 追加), 真空白才清空选区; onContextMenu 右键同款兜底, 条中段右键删除修复。
- 验证: v79 批次内扩展 (tests +6 组 barHit 纯函数: 中段/边界/空白/单点排除/重叠取最晚 + check 新增 barHit 断言 + cdp C 组改为中段单击选中, 新增 C2 条区域拖动仍框选, D 组改为右键条中段删除); v45 check 清空选区断言同步; 全量 check + v45/v50 CDP 回归通过。

## v81 — 工具栏清理 + 保存反馈挪右上角标题
- **删除无用按钮**: 「打开 .osu / .osz / 音频」(打开走曲库/拖拽导入) 与「导出 .osu」(保存走 Ctrl+S) 按钮及隐藏 file input、exportOsu 函数一并移除; downloadText/mapFileName import 清理 (下载兜底仍在 store.save -> saveBeatmap 内); TimingPanel 帮助文本「导出 .osu」-> Ctrl+S。
- **谱面名称加宽**: 右上角标题 max-w-72 (18rem) -> max-w-[36rem] (约 2 倍)。
- **保存反馈挪位**: 原工具栏独立 saveMessage span 删除, 改为右上角标题前缀 — 保存时名称前加 [已保存]/[已导出] 粗体前缀且整行变绿 (text-emerald-400), 失败 [保存失败] 变红; data-save-message 属性改挂标题 span (v67 CDP 兼容), 2.6s 后自动消失不变。
- 验证: verifier/v81 (无新增纯函数, check 3 组源码断言 — 注意别在注释里写被断言“已删除”的原字符串, 会自命中; + cdp 2 组: 按钮/file input 从 DOM 消失, Ctrl+S 后标题 [已导出] 绿色前缀+完整谱面名+2.6s 消失); v67 check 导出按钮断言同步为“已删除”, v67 CDP 回归通过。

## v82 — 上方时间轴: 放置中滑条预览 (幻影虚线条)
- **需求**: 新建滑条 (非手绘, 点击放点模式) 时上方时间轴不显示正在放置的新滑条。修复: 放置中 (tool=slider 且 pendingSlider 非空) 在物件行画幻影 — 白 16% 填充条 + 75% 虚线描边 (6/4 dash) + 头/尾圆环。
- **sliderPath.ts 新增 pendingSliderTimeline (纯函数)**: 预览区间与 finishSlider 落盘完全同规则 — 时间 = currentTime 按 beatSnap 吸附; 长度 = computePendingPath 几何全长 (含幻影光标点), 锁定间距吸整拍, 下限 20px; end = time + len/vel (slides=1)。手绘滑条复用 pendingSlider, 同样受益。
- **store.pendingCursor**: EditorCanvas mousemove 维护 (仅滑条放置中, 原始未吸附坐标, 与画布预览一致), finishSlider/finishFreehandSlider 落盘/退化时清空; 时间轴 rAF 直接读, 不需要 emit。
- 验证: verifier/v82 (tests 5 组纯函数: 时间吸附/时长换算/锁定间距整拍/下限 20px/幻影光标计入长度 + check 3 组源码断言 + cdp 1 组端到端: 放 2 控制点后时间轴条位置 14->52 增亮, 条外不亮, Escape 后消失且 pendingSlider 清空); v66 (手绘) CDP 回归通过。

## v83 — 预览代码复用收敛 (用户调研后的重构)
- **背景**: v82 后落盘长度规则有三份拷贝 (finishSlider/finishFreehandSlider/pendingSliderTimeline), 时间轴真实物件与幻影是两套平行绘制。本批纯重构, 无行为变化。
- **落盘规则收敛 (sliderPath.ts)**: 新增 snapPlacementTime (当前时间按 beatSnap 就近 tick) 与 placementLength (几何全长 -> 锁定间距吸整拍 -> 下限 20px); pendingSliderTimeline 改为委托这两个函数; finishSlider/finishFreehandSlider 各自的三行规则拷贝删除, 改调 placementLength + snapPlacementTime (EditorCanvas 内 beatPx/vel 局部计算清零, sliderVelocityAt import 移除)。预览=落盘从此同源。
- **时间轴绘制收敛 (Timelines.tsx)**: 提取 drawTimelineObject (连体条 + 尾圆 + 折返点 + 头圆 + combo 数字, 样式参数化: fill/barFill/barStroke/headStroke/dashed/slides/number/dur); 真实物件 (combo 染色/选中黄环/newCombo 粗环) 与 v82 放置预览幻影 (白色半透明虚线) 共用。尾圆描边沿用条样式等原实现细节逐一保留。
- 验证: verifier/v83 (tests 11 组纯函数: snapPlacementTime 吸附/placementLength 锁定间距+下限+取整/pendingSliderTimeline 委托后语义回归 + check 3 组: 委托断言, EditorCanvas 两处 placementLength 且无第三份拷贝, 绘制两调用点 + cdp 3 组: 幻影渲染不变 14->52, 双击落盘 time/length 与预览区间换算一致 (99=99), 真实连体条渲染不变)。坑: cdp 断言换算 length 必须用页面内 sliderVelocityAt (demo 谱 sliderMultiplier=1.4, 手写 vel=0.2 会算错); v15/v31 旧断言同步到收敛后位置。

## v84 几何辅助点/线吸附 (Mapping Tools SnappingTools 移植, 仅三种)
- 需求: 工具栏 "🧲 辅助" 按钮打开 Geometry Dashboard 风格面板, 三种辅助图形作用于选中滑条, 可独立开关 (默认全开), 均参与吸附
- 语义来源 osu_mapping_tools SnappingTools Generators:
  - LinearLineGenerator: L 型滑条 = 头->最后锚点的无限直线 (中间锚点忽略), 裁剪到游玩区四边外扩 1000px 的框 (GEO_CLIP_BOX=(-1000,-1000)-(1512,1384))
  - PerfectCircle(Blanket)Generator: 仅 P 型且恰好 3 控制点 => 三点外接圆 (barycentric 外心公式), 更多点直接排除
  - 吸附 RelevantLine/Circle/Point.NearestPoint: 线=垂足, 圆=径向投射到圆周, 点=自身; 点偏置 -3 (PointsBias=3, 点优先于线/圆); 阈值=OBJECT_SNAP_RADIUS 6.4 (同物件吸附)
- 与 mapping tools 的刻意差异 (按用户规格): 仅作用于选中滑条; 线/圆用红色虚线 (mapping tools 线默认绿); 线扩展到 "首/尾段恰 2 控制点" 的非 L 滑条 (红锚点重复对分段, 重复边界点只算分界不计入段内点数)
- 实现: src/osu/geometryHelpers.ts 纯函数 (circumCircle/sliderHelperCircle/sliderHelperLines/clipLineToBox/geoHelperSnap); store geoCenter/geoCircle/geoLines 默认 true + geoPanelOpen; EditorCanvas snapWithGeo (物件吸附与辅助吸附取更近者) 接 4 处: snapPlacement/放头/续点/节点拖拽 (自定义原点/网格中心锚点拖拽刻意不接); GeoSnapPanel 三行 toggle
- 验证: v84/tests.ts 纯函数 (外接圆/分段/裁剪/吸附优先级); v84/check.mjs 源码断言; v84/cdp-v84.mjs 端到端 (红虚线圆+青圆心像素/开关后消失/延伸线两侧像素/垂足吸附 (250,295)->(250,300)/圆心吸附 (152,139)->(150,137.5)/面板 3 开关生效)

## v85 按钮弹窗居中
- 需求: 所有功能按钮打开的小窗口显示在屏幕中央
- 排查: 按钮小窗全部走 DraggableDialog (F1-F4 转换/批量复制/多边形/TimingPoint/几何辅助共 7 个); 曲库/皮肤/向导等全屏遮罩本就 flex 居中, 无需改
- 实现: DraggableDialog 初始 pos 从固定 (120,100) 改为 null, useLayoutEffect 挂载后按实测宽高用 dialogCenterPos 纯函数居中一次 (负值钳 0), 测量前 left/top=-9999 藏屏外避免闪烁; 拖拽逻辑不变, 关闭重开重新居中 (不记忆拖动位置)
- 验证: v85/tests.ts (居中/钳 0/奇数取整); v85/check.mjs (接线断言 + 7 个弹窗覆盖面 + 4 个遮罩居中); v85/cdp-v85.mjs (面板中心=视口中心 ±2px/拖拽跟随不复位/重开复位居中)

## v86 Pattern 库 (参考 osu_mapping_tools PatternGallery, 规格与用户逐条确认)
- 功能: 选中物件收藏为 pattern (全局跨谱面, localStorage); pattern 库窗口 = 分类侧栏 + 缩略图网格 (120x90 黑底无网格, 复用 renderPlayfield 皮肤渲染, 逐物件 time=o.time+1 满 alpha); 缩略图拖到游玩区落盘, 拖到分类标签移动分类; 删除/双击重命名
- 时序按节拍数记录: beatTimeAt/msAtBeat (多红线分段, 首红线 beat=0, 互为逆); 收藏逐物件 beatOffset=beatTimeAt(obj)-beatTimeAt(首物件), 放置 time=msAtBeat(目标, startBeat+beatOffset) — 跨变 BPM 保节拍结构 (mapping tools ScaleToNewTiming 语义); 起点 = 当前编辑器时间吸附节拍
- 位置: 相对首物件偏移, 放置首物件跟随鼠标 (snapPlacement 物件/网格/几何吸附同源)
- 只存 hitObjects (位置/时间/曲线/hitsound/newCombo/hitSampleRaw 等), 不存红绿线; SV 只记等效值 px/beat (100*sliderMultiplier*绿线sv)
- 对齐选项 (互斥勾选, 默认都不勾=原样复制):
  1) 插入绿线对齐: 开头插绿线 sv=收藏pxPerBeat/(100*当前mult) (钳 0.1-10), 结尾 (startBeat+patternBeats) 插绿线还原该处原 sv; 同时间点绿线替换
  2) 缩放滑条对齐: scale=beatsLen*落点pxPerBeat/pixelLength, 控制点相对头缩放, 保占拍数
- 落盘: store.dropPattern 一次 undo, 选中新物件; 拖拽中幻影 WYSIWYG (含绿线预览, 走 mergedWithPreview); Esc 取消
- 落点判定: elementFromPoint — 分类标签=移动分类, 直接命中游玩区画布=落盘, 其他(面板/时间轴)=取消 (与幻影 cur.inside 一致)
- 修复: makePattern 滑条 endMs 浮点误差 (Math.round, 否则 beatsLen 差 1e-16)
- 验证: v86/tests.ts (节拍换算 round-trip/变 BPM/收藏/三种放置模式/sv 钳制); check.mjs 接线断言; cdp-v86.mjs (收藏/缩略图非黑/240BPM 下仍间隔一拍 250ms/绿线对齐+还原/互斥/分类拖拽移动/删分类回未分类/删除)

## v87 缩略图 90x90 + pattern 内部绿线
- 缩略图 120x90 => 90x90
- 问题: pattern 内含绿线的滑条时, 两种对齐模式都出错 — 插绿线对齐只按首物件 SV 插一条, 中间 SV 变化丢失; 缩放对齐的等效速度不含内部绿线, 含绿线滑条缩放倍率错误 (用户实例: 第二滑条 0.5x, 同谱面粘贴长度也错)
- 修复 (patternLibrary.ts):
  - StoredPattern 增 greenlines?: { beatOffset(拍), sv(倍率) }[] — makePattern 记录覆盖时间段 [首物件时间, startBeat+patternBeats] 内的绿线 (段外不记)
  - instantiatePattern: greenlineAlign | scaleAlign 两种模式都插入内部绿线 (sv 为相对倍率原样保留, 时间 = msAtBeat(startBeat+beatOffset)); greenlineAlign 的开头对齐线排在内部线之后, 同时间压过内部线
  - scaleAlign 的等效速度用 tpsEff (目标 timing + 内部绿线合并) 计算, 否则含绿线滑条 scale 翻倍
  - 都不勾仍原样复制 (不插内部线); 旧存档无 greenlines 字段按空处理
- 同步: v86 tests 源谱面绿线挪到 pattern 起点前 (起点上的绿线现在会被记为内部线); v86 check 绿线断言同步 mkGreen 重命名
- 验证: v87/tests.ts (记录范围/两种模式插入/缩放含内部线/240BPM/旧数据兜底); check.mjs 接线断言; cdp-v87.mjs (90x90/收藏记录/无绿线谱面拖出 3 条绿线 + 长度 140/70/缩放模式仅内部线且不翻倍)

## v88 辅助点/线显示范围 (面板两个互斥勾选项)
- 需求: 几何辅助面板加两个互斥勾选 — all = 当前显示(可见)的所有物件都显示辅助线/点; selection = 仅当前选中物件 + 上次选中其他物件时的辅助线/点 (默认 selection)
- 实现:
  - store: geoScope ('all'|'selection') + setGeoScope; prevGeoIds = 上次非空选择集, select/toggleSelect/clearSelection 变更选择前 rememberGeoSelection() 快照
  - geometryHelpers.ts 纯函数 geoHelperSources(scope, objects, selected, prevIds, visible): all => 可见滑条; selection => 选中 ∪ 上次选中 (上次选中不受可见性限制)
  - EditorCanvas geoSourceSliders 委托纯函数, 渲染块与 geoSnap 吸附共用同一来源 (渲染+吸附一致)
  - GeoSnapPanel 两个 checkbox: checked = geoScope === v, onChange setGeoScope(v) — 互斥且一个必开 (点已勾的不变)
- 语义确认 (CDP B 组): 清空选择后"上次选中"= 最近一次非空选择 (如最后是 L 则 L 辅助保留, P 消失)
- 验证: v88/tests.ts (all 可见滑条/选中 ∪ 上次/不可见保留/单点无辅助); check.mjs 接线断言; cdp-v88.mjs (选中切换与上次保留/清空后最近一次保留/all 无选择全显示 + 可吸附未选中物件辅助线/互斥勾选状态)

## v89 辅助显示范围加 none (与 all/selection 互斥)
- GeoSnapPanel 第三个互斥勾选项 "不显示任何辅助线/点"; geoHelperSources/store.geoScope/setGeoScope 类型扩为 'all'|'selection'|'none', none => 来源空 (渲染与吸附同时关闭, 因共用 geoSourceSliders)
- 排障: CDP 初判红像素谓词过松, 命中 (256,296) 暗黄标记 rgb(141,108,51) (r-g 仅 33); 谓词加 d[0]-d[1]>60 收紧
- 验证: v89/tests.ts (none=>空, all/selection 不受影响); check.mjs (类型扩展 + 面板三选项); cdp-v89.mjs (none 下辅助消失且不吸附/勾回 all 恢复/三选项恰一个勾选)

## v90 辅助线按钮改切换 + 新增「辅助线配置」按钮 (v89 撤销, 批次文件已删)
- 用户决定: 不要面板里的 none 勾选项; 显示/隐藏改由工具栏按钮直接切换
- 变更:
  - 撤销 v89: geoHelperSources/store.geoScope/setGeoScope 回到两范围 ('all'|'selection'), 面板删 none 勾选项, verifier/v89 删除
  - store 新增 geoEnabled = true + setGeoEnabled (总开关); EditorCanvas geoSourceSliders 开头 if (!store.geoEnabled) return [] — 渲染与吸附同时停 (同一来源)
  - App.tsx 工具栏: 「🧲 辅助」改名「🧲 辅助线」, 点击 = setGeoEnabled(!geoEnabled) (红色高亮 = 开); 旁新增「⚙ 辅助线配置」按钮 = 开面板 (沿用 data-geo-input="panel-toggle", 新增切换钮 data-geo-input="toggle")
- 验证: v90/tests.ts (两范围回归锚点); check.mjs (none 撤销 + 总开关 + 两按钮接线); cdp-v90.mjs (默认开有辅助/点按钮关 => 消失 + 不吸附/再点开恢复/配置按钮开面板恰两范围勾选项)

## v91 — 移动拖拽/自定义锚点吸附辅助线点
- 需求: 移动拖拽选中物件也要吸附辅助线/点 (v84 只接了放置/放头/续点/节点拖拽 4 处); 自定义锚点 (变换原点/网格中心/批量复制向量头) 拖拽也接辅助吸附。
- 实现: geometryHelpers.ts 新增纯函数 `geoDragCorrection(dragPts, dx, dy, snap, objCorrDist)` — 各拖拽点按当前位移试探取最近命中修正, `best.dist >= objCorrDist` 时不覆盖 (与物件修正取更近者), 修正位移 Math.round 取整。
- EditorCanvas.tsx: `geoSnap(bm, p, exclude?)` 加排除参数; 移动拖拽块在 snapDragDelta 物件修正后记录 corrDist, 再 `geoDragCorrection(dragPts, dx, dy, p => geoSnap(bm, p, store.selected), corrDist)` (排除被拖物件自身辅助防自锁); 网格中心拖拽 `setGridOrigin(snapWithGeo(bm, cp, snapToNearby(cp, targets)) ?? cp)` (物件+辅助取更近, 仍不做网格吸附防自锁); 变换原点 `setCustomOrigin(gridSnapAt(bm, snapWithGeo(...) ?? cp))`; 批量复制向量头先 snapWithGeo 再回写 dupVectorDragHandler。
- 验证: verifier/v91 (tests.ts geoDragCorrection 6 用例 + check.mjs 接线断言 + cdp-v91.mjs: 拖单点/变换原点标记/网格中心标记到 L 滑条延伸线附近均吸附到 y=300)。cdp C 组初稿拖到距线 7px 超阈值 6.4 未命中, 改布景为 5px 后通过 (测试边距问题, 非代码问题)。
- 回归适配: v68 check (dupVectorDragHandler 改 sp 实参 + 原点 snapWithGeo), v78 check (网格中心改 snapWithGeo), v84 check (snapWithGeo 计数 4→7)。

## v92 — pattern 收藏归入当前分类 + 快捷键提示修正
- 需求: pattern 库中点「收藏选中」应归入当前选中的分类 (原固定未分类); 主界面快捷键提示还是旧的「Ctrl+G 旋转90°」, 与实际键位 (Ctrl+G 反转) 不符。
- 实现: patternLibrary.ts `makePattern` 加第五参 `group: string = DEFAULT_GROUP`; store.ts `addPatternFromSelection(name, group?)` 透传; PatternPanel.tsx 收藏按钮传当前侧栏选中分类 `group`。
- App.tsx 快捷键提示: 「Ctrl+G 旋转90° (Shift 逆时针)」改为「Ctrl+G 反转选区 (时间镜像+路径反向)」+「Ctrl+,/. 旋转90° (逆/顺时针)」两行 (Inspector.tsx 的提示此前已正确)。
- 验证: verifier/v92 (tests.ts makePattern group 缺省/传参 + check.mjs 接线断言 + cdp-v92.mjs: 切到 G1 收藏归 G1 / 未分类收藏归未分类 / 提示文本断言)。回归 check 全绿, v86 CDP 抽跑通过。

## v93 — pattern 缩略图滑条串形修复 (缓存 id 冲突)
- 症状: 收藏一个滑条后, 后续收藏的滑条缩略图都渲染成第一个滑条的形状(带偏移)。
- 根因: sliderPath.ts `pathCache` 与 renderer.ts `bodyCache` 都按 `o.id` 缓存且 key 不含几何; patternThumb.ts 合成物件 id 用 `i+1`, 每个 pattern 的首物件都是 id=1, 互相撞缓存 (也撞真实物件 id), 第二个滑条直接复用第一个的路径+滑条身位图 (sprite 带绝对 osu 坐标 => 偏移)。
- 修复: patternThumb.ts 新增 `thumbBaseId(patternId)` — 按 pattern.id 哈希派生负 id 段起点 (段内 4096 槽, 真实物件 id 为正不冲突), 合成物件 `id: base - i`; 同 pattern 重绘 id 稳定 => 缓存命中正确。
- 验证: verifier/v93 (tests.ts thumbBaseId 稳定/负段/段不重叠 + check.mjs 接线断言 + cdp-v93.mjs: 横向滑条与纵向滑条各收藏, 缩略图粉色墨迹包围盒分别 宽>>高 / 高>>宽; 谓词 r>120&&g<160&&b>80&&r-g>30 排除黄跟随圈/青头圆/白边框的干扰)。回归 check 全绿, v86 CDP 抽跑通过。

## v94 — exe 启动恢复上次谱面
- 需求: exe 每次进入默认打开上次打开的谱面 (若存在), 而不是演示谱面。
- 实现: main.cjs 加 `get-recents` IPC (readSettings().recents ?? []); preload.cjs 暴露 `getRecents`; electronBridge.ts 加 `ElectronRecentEntry` 类型与 `getRecents()`; App.tsx 初始加载 effect 改异步 — Electron 下先取 recents[0] 经 `openServerDifficulty` 加载, 成功则 `setShowLibrary(false)` 直进编辑器; 无记录/目录已删等任何失败回退原演示谱面逻辑 (等待期间用户已从曲库加载则不覆盖)。
- 验证: verifier/v94 (check.mjs 接线断言, 无新纯函数 — pushRecent 已在 v77 覆盖; cdp-v94.mjs 用 Page.addScriptToEvaluateOnNewDocument 注入 mock window.osuEditor + 页面层 mock /api/local-fs/* 内存虚拟歌曲目录, 不依赖 dev server 真实曲库配置: A) recents[0] 存在 => 自动恢复该谱面且曲库界面不出现; B) recents 空 => 演示谱面 + 曲库界面显示)。踩坑: 虚拟目录里 .mp3 的 file 端点若 404, findFileInDir 大小写兜底分支的 getFile() 无 try/catch 会让 loadDifficulty 整体失败 → mock 需对音频返回 200。
- 注意: 未重新打包 exe (release 目录仍是旧版), 需要时跑 electron-builder。

## v95 — 新建滑条尾端吸附节拍 (lazer FindSnappedDistance)
- 需求: 新建滑条创建结束后尾端应吸附到节拍 (此前落盘 length = 几何全长, 尾端时间任意)。
- lazer 语义 (SliderPlacementBlueprint.updateSlider -> ComposerDistanceSnapProvider.FindSnappedDistance): 放置时 ExpectedDistance 恒过节拍吸附 — tick = vel * beatLength/BeatDivisor px, tick 数就近取整 (SnapTime round-to-nearest), 但绝不超几何全长 (超出 1ms 容差则退一个 tick); 与距离网格/锁定间距开关无关。
- 实现: sliderPath.ts `placementLength` 加第 7 参 `beatSnap`, 非锁定间距分支从 `Math.round(几何长)` 改为 `snapSliderLength(..., beatSnap)` (该函数是既有 lazer 移植, 节点编辑/合并/选框缩放已在用); 锁定间距分支不变 (整拍必在 tick 格上); 下限从 20px 变为 max(20px, 1 tick)。pendingSliderTimeline 透传 beatSnap => 时间轴预览=落盘同源不变。EditorCanvas finishSlider/finishFreehandSlider 两调用点传 `store.beatSnap`。
- 验证: verifier/v95 (tests 12 用例: snap 4/2/1 的就近取整+不超几何+1ms 容差边界 87/88px, 下限, 锁定分支不变 + check 接线断言 + cdp: 几何 160px => 落盘 4 tick=140 且尾端 1500 恰在 tick 上, 预览区间=落盘区间; 几何 110px => 3 tick=105)。
- 回归适配: v83 tests (placementLength 7 参, 0 -> 1 tick 25), v82 tests (仅头部预览下限 20px -> 25px => end 2125)。check 全绿, v83 CDP 抽跑通过。

## v96 — 辅助线默认关+记忆 / 节点拖拽排除自身辅助
- 需求1: 辅助线默认关闭, 且记住上次开关。实现: store.ts `LS_GEO_ENABLED = osu-editor:geo-enabled` + `loadGeoEnabled()` (缺省 false), `geoEnabled = loadGeoEnabled()`, `setGeoEnabled` 写 localStorage。
- 需求2: 拖直线滑条节点不吸自身延伸线 / 拖三点圆弧滑条节点不吸自身三点圆 (这些辅助由被拖点决定, 点必在线上, 只能辅助线跟点动)。实现: EditorCanvas `snapWithGeo` 加第 4 参 `exclude?: ReadonlySet<number>` 透传 `geoSnap`; 节点拖拽传 `new Set([nd.objId])`。移动拖拽此前已排除 store.selected, 不受影响。
- 验证: verifier/v96 (check 接线断言, 无新纯函数 — 持久化 helper 由 CDP 覆盖; cdp: 全新 profile 默认关 -> 切换开 -> reload 仍开; 拖 L 滑条尾节点到延伸线 5px 处不落 y=300; 拖三点圆中间节点到圆 5px 处不落回圆上)。
- 回归适配: v90 check/cdp (默认开断言 -> 默认关+记忆, 布景的 setGeoEnabled(true) 移除改为测默认关, 段落顺序调整为 关->开->关), v84 cdp 布景显式 setGeoEnabled(true)。check 全绿, v90/v84/v91 CDP 抽跑通过。

## v97 — 网格按钮文案: 网格 -> 网格吸附
- App.tsx 工具栏网格开关按钮文本 `⊞ 网格` 改 `⊞ 网格吸附` (与 title 提示一致)。纯文案, 无逻辑改动; verifier/v97 check 断言文案。回归 check 全绿。

## v98 — 时间轴折返标记改皮肤 reversearrow
- 需求: 上方时间轴折返滑条的折返标记用皮肤中的折返图片, 而不是一个白点。
- 实现: Timelines.tsx drawTimelineObject 折返段 — 删除 `rgba(255,255,255,0.85)` 的 3.5px 圆点, 改 `getSkin().reversearrow` drawImage (尺寸 rad*1.3); 方向: 奇数 repeat 节点在尾端 -> rotate π 朝左, 偶数节点在头端 -> 原向朝右 (与游玩区 renderer.ts:421 折返箭头同图同语义); 真实物件与放置预览幻影共用入口不变。
- 验证: verifier/v98 (check 接线断言: 皮肤贴图引入/旧圆点删除/方向 rotate; cdp-v98.mjs: slides=3 滑条布景, repeat 节点 36px 窗白像素 100 ≫ 旧圆点 38, 方向判别 = 箭头头部三角纵向跨度大于杆部 — s=1 左跨 10>右跨 5 朝左, s=2 右跨 10>左跨 5 朝右; 截图 v98-repeat-arrow.png 人工复核 ←/→ 正确)。踩坑: 质心偏移探针对真实皮肤箭头图 (杆+头质量近似对称) 无区分度, 换纵向跨度判别立即可靠。
- 回归: tsc + 全部 check 全绿, v53/v61 (时间轴 CDP) 抽跑通过。

## v99 — 1000 节点滑条渲染性能 (<10ms)
- 需求: 测试滑条渲染性能, 期望渲染 1000 个节点的滑条耗时 <10ms。
- 根因: 旧 bezierPath 每采样点 O(k²) de Casteljau 密集求值 (采样数 max(10,12k)), 1000 控制点单段 = 12000 采样 × ~500k 次内循环 ≈ 6e9 次运算, 冷路径卡数十秒 (稳态帧靠 pathCache/bodyCache 不受影响)。
- 优化 (sliderPath.ts `flattenBezier` 混合策略):
  - **<=24 点段**: 自适应剖分 (de Casteljau 中点剖分递归, 弦高 <=0.25px 输出弦, 深度兜底 24) — 输出比均匀采样稀疏且更准;
  - **>24 点段**: 截断 Bernstein 求值 (bernsteinAt) — 权重 b_i(t)=C(n,i)t^i(1-t)^(n-i) 集中在众数 round(n·t) 附近 (σ=√(n·t(1-t))), 从众数用相邻权重比向两侧递推, 相对权重 <1e-9 截断, 每点 O(窗口~6σ) 取代 O(n²); 采样密度保持旧版 12/控制点 (>0.5px 去抖);
  - **不可行的方案备查**: de Casteljau 剖分不降阶 (左右各仍 n 点), 大段递归每层 2^d·n² 指数爆炸 (初版实测 1000 点 sine 1469ms); lazer PathApproximator 在 osu.Framework (NuGet), 对大单段贝塞尔同样有此问题。
- 探针: EditorCanvas 每帧 renderPlayfield 耗时环形缓冲 `window.__perfRender` (900 帧); `window.__invalidatePath(id)` 失效路径+body 缓存 => 下一帧即冷帧。
- 实测 (verifier/v99): 纯函数 zigzag/sine 1000 点 6.0/3.8ms, SliderPath 全链路 3.4ms, 形状 vs 512 点密集 de Casteljau 偏差 <=0.3px; CDP 1000 节点 zigzag B 滑条: 稳态帧 p95=0.30ms (缓存命中), 冷帧 (路径剖分+重采样+离屏 body 描边全重算) 4.30ms, 均 <10ms。
- 踩坑: ① 高阶贝塞尔对折线控制多边形有强阻尼 (zigzag B 曲线塌向中线, 非硬角 — 硬角需红锚点分段); ② v9/v67 tests.ts 含顶层 await 需 --format=esm 且 v9 需在自身目录运行 (相对路径解析), 与本改动无关的既有约定。
- 回归: tsc + 全部 check + 全部 tests.ts 全绿, v38/v39/v73/v74 CDP 抽跑。

## v100 — 滑条头尾贴图回退对齐 lazer (皮肤 hitcircle 全透明场景)
- 用户报告: 滑条头是实心染色圆, 与 note 渲染不一致 — 其皮肤把 hitcircle 做成全透明 (note 合并到数字显示)。
- 根因: skin.ts 回退链 — sliderstartcircle 缺失时保留程序化实心白盘 (makeProceduralBase 初始值), 着色后 = 实心染色圆; note 用加载的全透明 hitcircle 故只显示环+数字。
- lazer 语义 (LegacyMainCirclePiece.load :64-103): 前缀贴图 (sliderstart/endcircle) 缺失 => 整组回退 hitcircle + hitcircleoverlay; 前缀 circle 存在但对应 overlay 缺失 => 无 overlay (不回退 hitcircleoverlay)。附加: lazer 有 FindProvider 层级 (beatmap 提供 hitcircle 时不用用户皮肤的 sliderstartcircle), 本项目单皮肤模型不适用。
- 实现: skin.ts `resolveSliderCircleFallback(skin, has, empty?)` — 缺失 circle 整组回退, 缺失 overlay 给 1x1 透明占位 (emptyImage); `applySkinFromDir` 与 `loadDefaultFilesInto` 加载完成后以 loadedKeys (实际提供的贴图) 各调一次。渲染层零改动 (note 与滑条头本就是 tinted+overlay+number 同构, 差别只在贴图槽位)。
- 验证: verifier/v100 (tests.ts 三场景桩贴图断言 + check 接线断言 + cdp: 页内 mock FsDirLike 只给 全透明 hitcircle + 白环 overlay, 滑条头/单点中心均暗 (7 vs 22, 差 15) 且白环同亮 (255/255); 截图 v100-slider-head.png 人工复核 滑条头 = 白环+数字与 note 一致)。踩坑: t=滑条头时刻滑条球正压头上, 探针打到球像素 (255) — seek 到中段再探; 单点 preempt 内淡入未完结时环读数偏暗, seek 对齐物件时间。
- 回归: tsc + 全部 check 全绿, v13/v93/v98 (皮肤相关) CDP 抽跑。默认 public/skin 四张头尾贴图齐全, 回退解析对其为 no-op, 默认观感不变。

## v101 — hitsound 总线余量 + 同采样并发上限 (密集 1/4 刺耳修复, 方案 A)
- 用户报告: 摆满 1/4 的段落音效明显比 lazer 吵 (谱面: 1357624 sabi - true DJ MAG top ranker's song Zenpen (katagiri Remix))。
- 诊断: ① 该图最密 1/4 段 (~88ms 间隔) 物件 hitSample 多为 1:0:0:0: -> hitnormal 走默认回退, 我们回退 stable 经典 normal-hitnormal (1.245s 长尾巴, 峰值 0.976), lazer 回退其自带采样 (更短更轻), 素材本身不同; ② 引擎侧无并发上限无总线余量, 88ms 间隔 vs 1.245s 尾巴 => 同采样叠 ~14 层, 与音乐混音后总线持续超满幅, Web Audio 输出硬削波 = 刺耳 (本批修复); ③ lazer 默认回退采样对齐属方案 B (未做)。
- lazer 语义: OsuGameBase.cs:93 `SAMPLE_CONCURRENCY = 6`, :301 `Audio.Samples.PlaybackConcurrency = 6` — 同一采样最多 6 个并发 voice, 超限偷最老 (BASS 采样语义); 单音音量公式 max(vol,5)/100 两边本已一致。
- 实现:
  - 新 `src/osu/clock/voiceLimiter.ts`: `SAMPLE_CONCURRENCY = 6` + `VoiceLimiter<K,V>` (按 buffer FIFO, register 逐出最老 / release 注销 / totalCount); erasableSyntaxOnly 禁参数属性, 用显式字段。
  - store.ts: `HITSOUND_BUS_GAIN = 0.8`; `ensureHitBus()` 建 hitsound 总线 GainNode(0.8) -> destination; `trackVoice(buf, src)` 登记并发 (超限 stop 最老, addEventListener('ended') 注销, 与循环音 onended 互不干扰); 两处出声点 (一次性 hitsound sink + sliderslide 循环) 均改 `gain.connect(this.ensureHitBus())` + `trackVoice`, store 内仅剩总线一处直连 destination; `debugVoiceStats {active, maxSeen}` 调试钩子。
- 验证: verifier/v101 (tests.ts 19 项: 上限/FIFO 逐出顺序/release 腾名额/无效 release/key 独立/clear/回收; check.mjs 接线断言; cdp-v101.mjs: 页内直驱 sink 连排 20 个 normal-hitnormal @20ms — 并发峰值恰 6 (无上限时 20), 轮询不超, 播完全部注销, 总线增益 0.8)。踩坑: GainNode.gain 是 float32, 断言需 ε=1e-6。
- 回归: tsc + 全部 check 全绿, v17 (排程延迟) / v24 (hitsound) CDP 抽跑通过。

## v102 — 上方时间轴增强: 全高度框选/边缘滚动累积/绿线选中拖拽/复制粘贴
- 需求: ① 下半部分(tick 行)也能起手框选; ② 框选拖到左右边缘自动滚动当前时间并跨滚动累积选中; ③ 框选命中绿线 SV 胶囊 -> 与选中物件同款黄描边 + 支持复制粘贴; ④ 单击绿线胶囊选中, 按住拖动改时间 (吸附节拍), 双击保持编辑。
- lazer 语义对齐:
  - **TimelineDragBox.cs**: 框选锚定"时间"而非屏幕 x — startTime = TimeAtPosition(mousedownX), 每条边 Box.X = PositionAtTime(t) 每帧重算, 滚动时锚边钉在时间上 => 跨滚动累积选中;
  - **TimelineBlueprintContainer.handleScrollViaDrag**: 边缘容差 40px, 基础速度 sign*min(10, overshootPx²) (overshoot clamp 40, ≥√10≈3.2px 即满速), ramp = min(1, 按住ms/5000) 且速度归 0 时清零重计;
  - **ReceivePositionalInputAt 越界**: 拖出 canvas 后 window mousemove 兜底继续跟踪。
- 实现:
  - 新 `src/osu/timelineSelect.ts` (纯函数): edgeScrollVelocity/edgeScrollRamp (ramp 独立 — 合进速度会 ramp=0 死锁, CDP 抓到), marqueeObjectIds (时长相交, v45 语义), marqueeGreenTimes, bandHit + 药丸纵带常量;
  - Timelines.tsx: marqueeRef 改 {tAnchor, px0, y0, x1, y1, base, baseGreens, scrollAccum, selKey}; 框选矩形与选区更新移入帧循环 (滚动帧指针不动也累积); mousedown 顺序 = 尾端 -> 物件 -> 绿线药丸 (选中+拖拽预备) -> 红线药丸 (单击惰性) -> 全高度框选; greenDragRef 拖绿线 (snapMs 吸附, beginDrag/commitDrag 一次 undo); drawPill 加 sel 参数画 #ffcc22 描边; 悬停绿线药丸 ew-resize;
  - store.ts: `selectedGreenLines` (time 键), selectGreenLines/selectWithGreens (非加选 select/clearSelection 连带清空绿线 — 单一选择模型), clipboardGreens 与物件共用时间原点 copy/paste, 同时刻粘贴覆盖不叠加, 粘贴后新绿线选中。
- 验证: verifier/v102 (tests.ts 21 项 — lazer 常量/速度曲线/端点相交; check.mjs 23 项; cdp-v102.mjs T1-T6: 下半起手框选/框选两绿线且不碰物件/单击选中不改时间/拖动吸附 1/4 => 2250/paste(6000) 参数保留+同时刻覆盖不叠加/边缘滚动 10000->21454 累积选中 13000+14000)。
- 回归适配: v45/v63/v79 check 旧源码断言按新语义改写 (marqueeRef 结构/hitTestTimingPill 返回 {idx,tp}/下半单击=未拖动框选落空仅清空; v79 的 seekFromEvent 断言限定顶部组件 — 下方时间轴同名函数误伤)。
- 回归: tsc + 全部 check 全绿, v31/v32/v35/v61/v63 (时间轴相关) CDP 抽跑通过。

## v103 — 波形/频谱悬浮窗 (Waveform/Spectrogram Panel, Audition 风)
- 需求: 上方时间轴正上方独立窗口 — 宽度恒与时间轴对齐 (X 不可动), 可 Y 轴拖动, 顶边拉伸高度 (默认 92px=时间轴高), 可折叠 (折叠=右侧 fixed 悬浮小窗, 两轴可拖, 不遮下方 UI); 波形图/频谱图可切换, 显示参考 Adobe Audition。
- 实现:
  - 新 `src/osu/fft.ts` (纯函数): 原位 radix-2 迭代 FFT (位反转+蝶形, 2 幂校验) / hannWindow / frameMagnitudes。
  - 新 `src/osu/waveformData.ts` (纯函数为主): AudioBufferLike 接口 (node 可测); computePeaks 1ms 分桶全声道 min/max; STFT 2048/512 Hann → dB 80dB 归一 → 256 对数 bin (30Hz–16kHz, logBinForFreq/freqForLogBin 互反); getSpectrogram 分块异步 (200 帧让出主线程) + ensureSpectrogram 同步取渐进数据; WeakMap 缓存随 buffer 回收; spectroColor Audition 风色带 (黑→深蓝→紫→红→橙→黄→白); pixelShift 滚动移位纯函数。
  - 新 `src/components/WaveformPanel.tsx`: 展开态 absolute left-0 right-0 bottom-full 锚在时间轴 flex-1 容器 (App.tsx 加 relative) — 宽度恒对齐; translateY(-offsetY) 只动 Y; 顶边 ns-resize 句柄拉高 (clamp 48..400); 折叠态 fixed z-40 小窗 (150x24) 两轴拖动, 默认右侧; rAF 帧循环只在展开态跑; 视口公式与 TopTimeline 逐像素一致 (win=6000/zoom, 中心 store.currentTime); 波形 = 对称绿渐变 (核心 #7fe07f/端部 #1e6e2e) + 中线 + 播放头; 频谱 = 离屏缓存滚动填充 (整像素 drawImage 平移 + 只补露出列, 亚像素 frac 累计; 尺寸/缩放/framesDone 变化全量重绘), 低频在下; 解码降级显示"音频不可用"。
  - store.ts: `getAudioBuffer()` 公开 getter; `wavePanelOpen`/`setWavePanelOpen` + localStorage `osu-editor:wavepanel-open` (默认关); 面板几何/模式存 `osu-editor:wavepanel:state`。
  - App.tsx: 工具栏「📈 波形」切换按钮 (data-wave-input=toggle)。
- 坑: ① 合成 PointerEvent 无活动指针, setPointerCapture 抛 NotFoundError — 全部 try/catch; ② CDP 测试同任务内派发 pointermove 后立即读 rect 拿到旧值 (React 批量更新未落 DOM) — 事件与断言拆两步 + sleep; ③ putImageData 未算到区域必须先填不透明黑 (alpha=0 会透出页面底色)。
- 验证: verifier/v103 (tests.ts 10 组 — FFT 峰值 bin/冲激平坦/hann 端点/peaks 分桶/双声道极值/mixdown/对数 bin 往返/dB 归一/色带单调/pixelShift/chirp 整曲频谱峰值位置; check.mjs 含 esbuild bundle 跑 tests + 50 项接线断言; cdp-v103.mjs T1-T7: 页内合成 1s 440Hz WAV 布景 → 对齐/绿波形像素/频谱非黑/Y 拖 X 不动/拉高 92→112/折叠小窗/小窗两轴拖+展开恢复)。
- 回归: tsc + 全部 check 全绿, v102 (时间轴) CDP 抽跑通过。

## v104 — 波形窗修复: 面板钳制/双向拖动 + 20ms 对齐补偿
- 问题: ① 波形/频谱相对时间轴右偏 ~20ms; ② 面板向上拖过工具栏后标题条被推出视口顶, 卡在遮挡工具栏的位置, 无法拖回也无法点 ✕ ("无法拖动/无法隐藏"); ③ 默认位(时间轴正上方)盖住页签/工具栏, 且只能上拖不能下移。
- 修复 (WaveformPanel.tsx):
  - `WAVE_VISUAL_OFFSET_MS = 20` (lazer Editor.WAVEFORM_VISUAL_OFFSET=20ms, 补偿解码/编码延迟): 波形/频谱采样取 t+20 → 内容左移 20ms 对齐时间轴。
  - `clampOffset`: 顶边 clamp [0, innerHeight-80], 以"自然顶边 baseTop=rect.top+offsetY"换算 — 允许负 offsetY (面板可下移到游玩区上方), 且顶边永不出视口 (标题条/✕ 始终可达)。
  - useLayoutEffect: 拉高/重挂载后 rect.top<0 自动 offsetY+top 下移回屏。
- 坑: 旧钳制 `maxOff=innerHeight-300` 与面板实际位置无关, offsetY 过大即把面板顶(含标题条/✕)推出视口 — 用户卡住症状的根源; CDP 合成事件测不出来, 需按几何推理 + 受信 Input.dispatchMouseEvent 验证。
- 验证: verifier/v104 (check.mjs 10 项接线断言; cdp-v104.mjs T1-T5: 500ms 冲激峰值列=x(480)±2px 证明补偿生效 (无补偿在 x(500)+4px 外)/上猛拖钳 top=0/下拖 200 跟随/拉高 200 后 top>=0/✕ 关闭卸载)。
- 回归: tsc + 全部 check 全绿, v103 CDP 抽跑通过。

## v105 — 波形窗: 右侧竖标题条 + 右上角模式按钮 + 半透明背景
- 需求: ① 标题条从顶部横条改为右侧竖条; ② 波形图/频谱图切换按钮像时间轴 +红/+绿 一样浮在波形右上角; ③ 波形/频谱背景半透明。
- 实现 (WaveformPanel.tsx):
  - 布局: 标题条 = `absolute right-0 top-0 bottom-0 w-[18px]` 半透明竖浮条 (竖排"波形" + 折叠 + ✕, 保留 data-wave=header 兼容历史 CDP), Y 拖动逻辑不变; 模式按钮 = `absolute right-6 top-[9px]` 浮层 (同 TopTimeline `absolute right-1 top-1` 的 +红/+绿 风格); 画布保持 w-full 全宽 → 时间刻度仍逐像素对齐; HEADER_H 常量移除。
  - 半透明: WAVE_BG 改 rgba(20,20,20,0.55); 频谱底 alpha=140, 数据像素 alpha 随强度 140→255 (SPECTRO_BG_ALPHA)。
  - **半透明 × 滚动缓存的合成坑**: ① 波形/频谱主画布每帧必须先 clearRect, 否则 source-over 逐帧累积变不透明+残影; ② 离屏同画布 drawImage 平移必须 `globalCompositeOperation='copy'`, 否则半透明源与自身重叠区二次叠加变深。
- 验证: verifier/v105 (check.mjs 15 项; cdp-v105.mjs T1-T6: 全宽对齐/竖条贴右缘宽 18 且拖 Y 跟随/模式按钮右上角浮层/波形 bg alpha=140 柱 255/频谱静音 140 强信号 >200/✕ 关闭)。注意: 频谱最强信号 t≈0.9 → alpha≈244, 断言不能卡 255 (alpha 随强度是设计)。
- 回归: tsc + 全部 check 全绿, v104 CDP 抽跑通过。

## v106 — 频谱逐列自适应 (去方格) + 波形/频谱偏移根因修复 (+20ms 归 0)
- 起因两问: ① 频谱能否 1ms 一帧去方格? ② +20ms 视觉补偿应查根因, 不该用魔数。
- **根因实测** (证据脚本 `verifier/v106/dbg-chrome-trim.mjs`, 实测文件 = 用户报告谱面 audio.mp3):
  - LAME3.100, LAME tag: encDelay=576/padding=984 (标准 576+529=1105 采样延迟); ffprobe start_time=0.025057。
  - **Chrome decodeAudioData 与 ffmpeg 一致地裁剪了编码延迟**: 同一文件首瞬态 Chrome=1414.13ms vs ffmpeg(untrimmed)=1414.15ms, 长度同为 386.106s → 我们解码管线无 bug, `WAVE_VISUAL_OFFSET_MS=20` (v104 引入) 在物理上是错的, **波形/频谱采样偏移归 0**; lazer 的 −20ms (Editor.WAVEFORM_VISUAL_OFFSET) 是其自身显示约定, 不是可移植的物理补偿。
  - **频谱右偏真凶 = FFT 窗口前缘效应**: 旧整曲路径帧取 [t, t+46ms] 窗口, 能量却画在帧起点 t → 系统性右偏半窗 ≈ +23ms (@44.1kHz, 2048 帧)。窗口改为以列中心为中心即修复。
  - 谱面瞬态 vs 节拍网格残差 δ≈+26ms 且随时间漂移 (12s 内 +26→+51) → 残差是 mapper 计时/编码版本差异, 任何常数都无法"正确"对齐 (佐证不该用常数补偿)。
- 实现:
  - waveformData.ts: 整曲路径 (SpectroData/computeSpectrogram/getSpectrogram/ensureSpectrogram/SPECTRO_HOP/渐进 framesDone) **全删**; 新 `spectroColumnAt(mono, sr, centerMs, out)` — 2048 Hann 窗**以 centerMs 为中心**取帧 (边缘零填充, 模块级 scratch 零分配) → FFT → 对数 bin; 新 `getSpectroColumn(buf, centerMs)` — WeakMap<buffer,{mono,sr,cols,lru}> 列缓存, key=round(ms), LRU cap `SPECTRO_LRU_CAP=10000` (~10MB)。
  - WaveformPanel.tsx: WAVE_VISUAL_OFFSET_MS 删除 (drawWave/drawSpectro 采样归 0); renderSpectroStrip 改逐列 — 每像素列取 `t0+((x+0.5)/W)*win` (像素中心, 无任何补偿) → getSpectroColumn; 有效分辨率恒 = msPerPixel, **任何缩放级别无方格**, 且比"1ms 整曲预计算"省 ~400MB 内存; 离屏滚动缓存 (v105 'copy' 平移) 不变, 滚动只补新露出列 (LRU 复用); 歌曲范围外列留半透明黑底。
  - 代价: 开面板/缩放突变时整窗 ~1200 列 FFT ≈ 60-90ms 一次性卡顿 (方案已接受)。
- 验证: verifier/v106 (tests.ts 5 组 — chirp 逐列峰值 bin/窗口居中 (500ms 冲激: col500=0.236 强, col480=col520=0.000 对称弱; 前缘窗口 col480 会强, 可区分)/边缘零填充/同 key 同引用/LRU 逐出; check.mjs 18 项; cdp-v106.mjs T1-T3: 波形冲激 x(500)±2px 偏移归 0/噪声信号区最长同值列连跑=1 <4 无方格/频谱冲激亮列 x(500)±2px)。
- 回归适配: v103 tests.ts T9 与 check.mjs (整曲 API 断言 → 逐列 API); v104 check.mjs/cdp T1 期望从 x(480) 改回 x(500) (补偿移除)。
- 回归: tsc + v1-v106 全部 check 全绿, v103/v104/v105 CDP 抽跑通过。

## v107 — 波形窗点击穿透 (画布/空白直达下层, 仅控件可点)
- 需求: 展开态波形/频谱窗挡住下层游玩区, 期望没点中右侧标题条/按钮时点击穿透到后面的控件。
- 实现 (WaveformPanel.tsx, 纯 CSS 方案 — 画布本身无任何指针交互逻辑): 面板容器 `pointer-events-none` (画布/空白处继承 → 点击/框选/拖动直达下层), 三个控件单独 `pointer-events-auto`: ① 顶边拉伸句柄 ② 波形图/频谱图模式按钮浮层 ③ 右侧竖标题条 (Y 拖动/折叠/关闭)。折叠小窗不受影响 (依然整体可拖)。
- 验证: verifier/v107 (check.mjs 8 项 — 容器 none/控件 3 处 auto/小窗不加 none; cdp-v107.mjs T1-T5: 画布中心 elementFromPoint 命中面板外/标题条仍命中/模式按钮命中且点击切频谱生效/拉伸句柄命中/画布处 Input.dispatchMouseEvent 受信点击目标在面板外)。
- 坑: T5 最初用 `document.dispatchEvent` 合成事件, target 恒为 document 测不出 hit-test → 改受信 `Input.dispatchMouseEvent`; check 统计 `pointer-events-auto` 个数时被注释里的同名文本干扰 → 只数 class 用法 `pointer-events-auto"`。
- 回归: tsc + v1-v107 全部 check 全绿, v105/v106 (波形窗相关) CDP 抽跑通过。

## v108 — 工具栏「曲库→重做」移入左侧栏 + 波形面板默认位适配
- 需求: 曲库/皮肤所在一栏中从「曲库」到「重做」的全部控件移入新增左侧栏; 控件略放大, 功能组间用线隔开。
- 实现 (App.tsx):
  - 顶部工具栏只留标题 + 右上角谱面信息/保存反馈 (不再含任何按钮);
  - 新主体结构 `flex-1 flex min-h-0` = 左侧栏 (`w-44 shrink-0`, 纵向滚动) + 右侧内容列 (页签栏 → 上时间轴+选区信息 → 主区域 → 下时间轴, 下方时间轴后闭合);
  - 左侧栏分组 (组间 `h-px bg-white/15` 分隔线 7 条): 文件 (曲库/皮肤) / 四工具 (2×2 网格) / 节拍吸附 / 锁定间距 (+倍率滑条数字) / 网格 (开关/类型/间距/旋转/中心+x/y) / 辅助线 (+配置) / pattern+波形 / 历史 (撤销/重做并排); 控件全宽 `px-3 py-1.5 text-sm` 略放大; 全部 data 属性原样保留 (历史 check/CDP 零适配)。
- **连带产品修复 (CDP 抓出)**: 工具栏缩为单行后, 时间轴上方只剩 ~82px, 放不下 97px 波形面板 — 默认位被 v104 钳制压到 top=0 遮住页签 (v103 CDP T1"面板在时间轴上方"/T4"上移 30"双双失败暴露)。WaveformPanel 默认 `offsetY = DEFAULT_OFFSET_Y = -200` → 面板默认停在时间轴下方游玩区顶部 (不遮页签/时间轴, 配合 v107 点击穿透), 用户可拖回上方 (持久化不变)。
- 回归适配: v103 cdp T1 改断言"默认停在时间轴下方且在屏内"; v86 cdp 落点位置断言放宽 ±1px (左栏使游玩区 1216→1040px, client→osu 取整量化差, 相对偏移 64 仍精确)。
- 验证: verifier/v108 (check.mjs 24 项 — 布局骨架/工具栏无按钮/侧栏控件齐全/分隔线≥7/略放大/波形默认位; cdp-v108.mjs T1-T5: 侧栏贴左缘宽 176/工具栏 0 按钮/分隔线 7/点滑条工具+网格吸附生效/侧栏右缘即右侧内容)。
- 回归: tsc + v1-v108 全部 check 全绿; v86/v103/v104/v105/v106/v107 CDP 抽跑通过。

## v109 — 左侧栏层级/宽度对齐右栏 + 「网格中心」文案
- 需求: ① 左侧栏层级改为位于上时间轴下方、下时间轴上方 (v108 是通高栏, 把上下时间轴挤窄了); ② 宽度与右侧 Inspector 栏一致; ③ 「◎ 中心」按钮文案改「网格中心」。
- 实现 (App.tsx): 页签栏/上时间轴移回根部 (恢复全宽); 主区域行 `flex-1 flex min-h-0` = 左侧栏 (`w-44`→`w-56`, 与右栏同宽) + 内容 (edit: 游玩区+右 Inspector 内嵌行; setup/timing 包 `flex-1 min-w-0 overflow-auto flex flex-col` 容器, 侧栏三个页签都显示) ; 下时间轴在主区域行之后。按钮文案 `◎ 中心` → `◎ 网格中心`。
- 验证: verifier/v109 (check.mjs 10 项 — 层级顺序/w-56 左右同宽/旧 w-44 移除/setup/timing 包裹/新旧文案; cdp-v109.mjs T1-T5: 侧栏顶=上时间轴底 175≈174/侧栏底=下时间轴顶 727/左右栏同宽 224 且右栏贴右缘/上时间轴恢复全宽左缘=0/网格中心文案+timing 页签下侧栏仍在上时间轴下方)。
- 回归适配: v108 check (结构段重写 — 页签栏夹在工具栏与侧栏之间, toolbar 切片到页签栏为止; w-44→w-56; 层级断言) 与 cdp (div.w-44→div.w-56, 宽度区间 200..260)。
- 坑: cdp-v109 T5b 误用 `typeof r5 === 'string'` 判空 — evalJs 恒返回字符串 ('missing' 或 JSON), 应只特判 'missing'。
- 回归: tsc + v1-v109 全部 check 全绿; v45/v56/v78/v84/v86/v103/v104/v107 CDP 抽跑通过。

## v110 — 工具栏加高 h-12: 波形面板最上方齐贴时间轴
- 需求: 加高「osu! 谱面编辑器」工具栏行, 使波形图拖到最上方 (offsetY=0) 时正好贴在上方时间轴之上且不重合。
- 几何: 工具栏 33 + 页签栏/边框 49 = 时间轴顶 82 < 面板高 97 (92 画布 + 5 拉伸句柄) → 差 15px。工具栏 `py-1.5` 改 `h-12` (48px) → 时间轴顶 = 48+49 = 97 = 面板高, offsetY=0 时面板 [0,97] 正好齐贴时间轴顶。
- 实现: App.tsx 工具栏加 h-12 (附几何注释)。
- 验证: verifier/v110 (check.mjs 5 项; cdp-v110.mjs T1-T3: 工具栏高 48/面板 offsetY=0 时 top≥0 且 bottom==时间轴顶 ±1/无异常)。
- 回归: tsc + v1-v110 全部 check 全绿; v103/v104/v108/v109 CDP 抽跑通过。

## v111 — 谱面信息移到游玩区左下角 + 变速播放频谱漂移修复
- 需求: ① 工具栏右侧谱面名移到游玩区左下角显示 (仿放置滑条提示样式); ② 开启歌曲变速 (0.25/0.5/0.75x) 时波形图/频谱图移动速度与上方时间轴不一致。
- 根因 (②, 纯数学可证): drawSpectro 滚动缓存旧簿记 `sc.t0 (上次平移时的帧时间) + frac (亚像素残差)` — **dx=0 的帧不更新 t0 却把该帧累计位移全塞进 frac**, 下一帧 `pixelShift(旧t0, 新t)` 又包含这段位移 → 双计。每轮 "dx=0→平移" 循环多移 ~0.5-1px 且随帧数线性累积 (verifier/v111 tests T4 实测: 0.25x 600 帧漂移 124.6px); 慢速滚动 (变速播放) 时 dx=0 帧占比高 → 频谱相对时间轴越播越偏早。波形模式每帧全量重绘不受影响。
- 实现:
  - `waveformData.ts`: 新纯函数 `spectroScrollStep(imgT0, t0, win, width)` → `{dx, newImgT0}` — imgT0 是离屏位图**精确表示的视口起点** (浮点毫秒), 平移 dx 像素后 `newImgT0 = imgT0 + dx*win/width`, 亚像素残差自然留在 imgT0 里, 不变式: 与当前 t0 偏差恒 ≤0.5px, 任何帧数/速率不累积。
  - `WaveformPanel.tsx`: scrollRef 改 `{cv, imgT0, win, w, h}` (frac 删除); drawSpectro 走 spectroScrollStep; 新露出列按位图自身时间基准 newImgT0 采样 (旧用帧时间 t0, 接缝混 ≤0.5px 时间差)。
  - `App.tsx`: 工具栏谱面信息 span 删除 → 游玩区 relative 容器内新增 overlay `absolute bottom-2 left-2 text-xs bg-black/60 rounded px-2 py-1 truncate max-w-[36rem] pointer-events-none`; 保存反馈逻辑原样 ([已保存] 前缀绿/失败红, data-save-message 属性保留, v67/v81 CDP 零适配)。
- 验证: verifier/v111 (tests.ts T1-T4: 基本步进/7 档速率各 10000 帧偏差恒 ≤0.5px/反复进退 3000 帧 ≤0.5px/旧簿记对照 600 帧漂移 124.6px 证明断言有效; check.mjs 13 项; cdp-v111.mjs: 谱面 overlay 贴游玩区左下角 8/8px 且工具栏无名 + 0.25x 播放 12s 后频谱冲激列 3000/4000ms 与期望列差 0.8/1.4px ≤2.5 (旧实现此处 >10px), 暂停后 0.2/0.9px, 时间轴 tick sanity 同步)。
- 回归适配: v110 check (工具栏不再含 data-save-message, 改断言在左下角 overlay); v108 check (同上); v103/v106 check (renderSpectroStrip 第三参 t0→newImgT0, import pixelShift→spectroScrollStep)。
- 回归: tsc + v1-v111 全部 check 全绿; v103/v104/v106/v110 CDP 抽跑通过。

## v113 — 绿线 Del/右键删除 + J/K 移动 + 复制粘贴绿线-滑条同刻偏差修复
- 需求: ① 上时间轴选中的绿线支持按 Del/Backspace 删除、右键删除; ② 选中绿线时 J/K 像选中物件一样前/后移一个吸附距离; ③ 修复复制多根绿线与滑条粘贴后, 原本与绿线同刻的滑条改用前一条绿线速度的问题。
- 根因 (③): `store.paste` 两条路径取整不对称 — 物件 `o.time = c.time + atTime` (不取整), 绿线 `Math.round(c.time + atTime)`。`atTime = currentTime` 常带小数 (音频时钟), 同刻复制的滑条与绿线粘贴后相差 frac(atTime) (<1ms), 滑条落在绿线**之前**; `timingAt` (parser.ts) 按 `p.time > time + 1e-6` 截断, 于是滑条取到前一条绿线的 SV。duplicate.ts 路径本就双边取整, 只有 paste 不对称。
- 实现:
  - `store.ts deleteSelected`: 守卫改为 `!selected.size && !selectedGreenLines.size`; 选中的绿线按 time 键过滤删除 (红线不受影响), 与物件共用一次 undo (快照本就含 timingPoints)。
  - `store.ts deleteGreenLinesAt(times)`: 新方法, 一次 undo 删除指定时刻绿线并同步选区; 时间轴右键用。
  - `store.ts nudgeSelected`: 同上守卫修正; 选中绿线 `tp.time += ms` 后 timingPoints 重排序, `selectedGreenLines` 按新 time 重键 (同 Timelines 拖拽的换键模式)。App.tsx 的 J/K 路由 (步长 = `Math.round(red.beatLength / beatSnap)`) 不变, 物件/绿线/混合选区一键同动。
  - `store.ts copy/paste`: 物件时间改走 `Math.round(c.time + atTime)` 与绿线同路径, 同刻复制粘贴后严格相等; 顺带修复 `endTime` 不平移的旧 bug (copy 转相对时间, paste 还原取整) — 旧逻辑复制的转盘粘贴后 endTime 仍是原绝对时刻。
  - `Timelines.tsx onContextMenu`: 物件命中前先 `hitTestTimingPill` — 绿线药丸右键删除 (点在选中绿线上删全部选中绿线, 否则只删该线); 红线右键不动作。
- 验证: verifier/v113 (tests.ts: 混合选区删除/仅绿线删除/右键删除/J-K 平移重键排序/同刻滑条+绿线 frac(atTime)=0.4 粘贴后时间严格相等且 sliderVelocityAt 取到同刻 SV=2.0 (旧实现得 0.28)/转盘 endTime 平移, 各附 undo 恢复断言; check.mjs 14 项接线断言)。注意: tests.ts 里源物件 id 勿用 1 — parser.genId 是进程内计数器从 1 起, 粘贴新物件会撞 id。
- 回归: `npx tsc -b --force` + v1-v112 全部 check 全绿 (v60 除外 — 其 signalsmith-stretch DSP 断言由另一并行任务处理, 与本批改动无关: v60 tests.ts 不 import 任何 src 文件)。

## v114 — 右键已选中项删整个选区 + Q/W/E/R 改 lazer 三态语义
- 需求: ① 选中多个物件/绿线时, 右键其中一个应删除所有选中 (而非只删点中的那个); ② 选中多个物件时 Q/W/E/R (newCombo/whistle/finish/clap) 应统一作用于全部选中物件。
- 根因 (②): 旧实现 `toggleSelectedHitSound` 逐物件 XOR (`hitSound ^ bit`)、`toggleSelectedNewCombo` 逐物件取反 — 混合选区 (部分有位部分没有) 按键后各翻各的, 观感就是"没对所有选中生效"。lazer 依据: `HitObjectComposer.checkToggleMappingFromKey` (Q/W/E/R -> 三态按钮) + `DrawableTernaryButton.Toggle` (False/Indeterminate -> True, True -> False) + `EditorSelectionHandler.SetNewCombo` — 即**未全有则全部置位, 全有才全部清位**。
- 实现:
  - `store.ts toggleSelectedHitSound`: 先 `every()` 判全有, 再走既有 `setSelectedHitSoundBit(bit, !all)` 统一置/清; `toggleSelectedNewCombo` 同理统一 `o.newCombo = on`。均一次 undo, 空选区无操作。
  - 右键删除三处统一语义: **点中已选中项 -> `store.deleteSelected()` 删整个选区 (物件+绿线, 一次 undo); 点中未选中项 -> 只删该项** (旧路径保留)。`EditorCanvas.tsx onContextMenu` (物件)、`Timelines.tsx onContextMenu` (物件 marker/bar 兜底、绿线药丸)。
- 验证: verifier/v114 (tests.ts: 混合选区首按全部置位且保留其它位/全有才全清/undo 恢复/newCombo 三态/空选区不入栈; check.mjs 9 项: 三态接线 + XOR 已删 + 三处右键整区删除 + 未选中单删路径保留)。
- 回归适配: v113 check (绿线右键断言改 v114 语义: 选中->deleteSelected/未选中->deleteGreenLinesAt); v24 check (toggleSelectedNewCombo 断言 `o.newCombo = !o.newCombo` -> `o.newCombo = on`, 意图"只动 newCombo 位"不变)。
- 回归: `npx tsc -b --force` + v1-v113 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v115 — 左侧栏「锁定物件」(stable Lock Notes)
- 需求: 左侧栏加锁定物件开关 (stable 「编辑 > Lock Notes」; lazer 无此功能, 语义照 stable), 开启后无法移动/修改任何物件。
- 语义界定 (stable): 锁定只挡**已有物件**的变更 (移动/时间/几何/音效/删除/转换), **放置新物件、粘贴、批量复制 (纯新增)、绿线编辑不受影响**; 选中/框选仍可用。
- 实现 (统一守卫, 不集中拦截 undo/emit):
  - `store.ts lockNotes = false` (UI 状态, 开关走 emitSelection 不 bump dataVersion)。方法级守卫: `deleteSelected`/`nudgeSelected` 改 `delObjs`/`moveObjs` 短路 (锁定时物件跳过, 绿线照删/照动); `nudgeSelectedPosition`/`applyTransform` (旋转/镜像/缩放)/`reverseSelected`/`applyToSelected` (hitsound/newCombo/hitSample)/`updateObject` 直接 return; `applyConversion` 仅 `removeIds.length` 时拦 (批量复制 removeIds=[] 放行)。
  - UI 直改路径守卫: `EditorCanvas` — 旋转/缩放手柄、节点编辑、物件移动拖拽 (可选中不可拖)、右键控制点操作与通用删除; `Timelines` — 拖尾改折返、物件时间拖拽 (可选中)、右键删物件 (绿线右键放行); `Inspector` — `upd` 数值/下拉编辑。
  - `App.tsx` 左侧栏「🔒/🔓 锁定物件」开关 (琥珀色高亮=开, data-lock-notes 挂钩), 放在「锁定间距」组后。
- 验证: verifier/v115 (tests.ts 6 组: 删除/J-K/Ctrl+方向键/变换/Q-W-E-R/updateObject/删源转换被拦且无 undo 入栈, 绿线/放置/纯新增/解锁恢复放行; check.mjs 23 项: 全部守卫点接线 + 开关接线 + addObject 不加守卫)。
- 回归适配: v113 check (deleteSelected/nudgeSelected 守卫重构为 delObjs/moveObjs 短路, 断言同步); v35 check (拖尾判定行加锁定短路, 优先级断言同步)。
- 回归: `npx tsc -b --force` + v1-v114 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v116 — 批量复制「缩放/份」+「添加绿线缩放滑条」
- 需求: 批量复制新增「缩放/份」输入框与「添加绿线缩放滑条」勾选框。缩放 0.1 => 第 1 份 1.1x/第 2 份 1.2x...; -0.1 => 0.9x/0.8x...。勾选后滑条参与缩放并添加绿线, 否则滑条不缩放。**（v694 起改为逐份连乘：0.1 => 1.1x/1.21x...；-0.5 => 0.5x/0.25x...）**
- 语义: 第 i 份几何缩放 s = 1 + i×scalePerCopy (绕既有锚点, 先缩放再旋转再平移; 下限 0.1 防负缩放)。圆圈/滑条头尾位置按 s 缩放; 转盘照旧不动。滑条未勾选时 k=1 (只旋转+平移, 几何与长度原样)。**（v694: s 改为 (1 + scalePerCopy)^i）**
- 补偿绿线 (勾选且 s≠1): 几何缩放 s 使滑条像素长度变 s 倍 → 时长变 s 倍; 对每份每条滑条生成两条绿线 — **头部 SV = 生效SV×s / 尾部还原生效SV**, 拷贝时长与原件一致 (mapping 常用的几何缩放+SV补偿手法)。生效 SV 判定基于谱面绿线 + v68 绿线副本; 尾时间按缩放后 SV 推导 (`sliderVelocityAt`); 同刻冲突头部优先; 绿线字段克隆该时刻生效绿线 (`defaultNewPoint`, lazer addNew 语义)。
- 实现: `duplicate.ts` — `DuplicateParams` 加 `scalePerCopy` (默认 0) / `scaleSlidersGreenLines` (默认 false; loadParams 合并默认值, 旧存档兼容); `computeDuplicate` 的 rot 带缩放系数 k, 滑条 `length` 同步缩放 (2 位小数); 新纯函数 `computeDuplicateScaleTiming(bm, objs, p, base)`。`DuplicateDialog.tsx` — 「缩放/份」DraftNum (-0.99..5, step 0.05) + 勾选框, 预览/应用改用 `allTiming = 复制绿线 + 补偿绿线`。
- 验证: verifier/v116 (tests.ts 7 组: 0.1/-0.1 逐份缩放坐标/滑条勾选与否/补偿绿线头 SV×s 尾还原且时长不变/生效 SV 乘算基准/空条件/多份独立/默认参数与 v65 行为一致; check.mjs 15 项)。
- 回归适配: v65/v68 check (预览/应用绿线参数 `timing` -> `allTiming`)。
- 回归: `npx tsc -b --force` + v1-v115 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v117 — 滑条节点多选 (Alt 层): 框选/多选节点 + 整体拖动/旋转/缩放
- 需求: 支持框选、多选滑条节点, 选中的节点可一起拖动/旋转/缩放, 同时保证原有其他功能正常; 选中滑条时在游玩区边缘提示此高级用法。
- 交互设计 (lazer 无此功能, 自研; 与 lazer 已有 Alt 场景 — 缩放手柄默认原点/Alt+滚轮/Alt+QWER — 不冲突):
  - **不是新工具/新模式**: Alt 修饰键临时进入「节点层」, 物件层行为零改动 (无 Alt 时单击节点仍是单点拖拽; 白点切红自 v118 起需 Ctrl+点击)。
  - Alt+点选节点 = 选中 (Shift/Ctrl = 加选/减选); Alt+空白拖动 = 节点框选 (修饰键追加); 节点所在滑条自动并入物件选区 (节点层是物件选区的细化)。
  - 节点选区非空时, 选中框/旋转/缩放手柄 (v49/v50 全套几何) 自动作用于选中节点 — `currentQuads` 分流到 `nodeBounds`; Esc 先退节点层再清物件选区。
  - 选中滑条且节点层未激活时, 游玩区下边缘画半透明黄色提示文案。
- 实现:
  - 新纯函数模块 `nodeSelection.ts`: `ctrlPoints` (含头部+堆叠偏移) / `nearestNode` (跨滑条最近优先, 并列取序号在前) / `nodesInRect` / `nodeBounds` (q/dq 分离同款) / `withRedPartners` (v29 语义: 红锚点重复对不拆散) / `snapshotNodes` / `transformNodesFromSnapshot` (从 Begin 快照重算, 取整写回)。
  - `store.ts`: `selectedNodes` / `nodeSelectionCount` / `setSelectedNodes` (自动并入物件选区) / `toggleSelectedNode` / `clearNodeSelection`; 联动清空接入 select(非加选)/toggleSelect/clearSelection/selectGreenLines/selectWithGreens/deleteSelected。
  - `EditorCanvas.tsx`: 4 个拖拽 ref (移动/框选/缩放/旋转); Alt 分支排在旋转/缩放手柄之后、单滑条节点编辑之前; 节点拖动锚点吃物件/辅助线/网格吸附 (排除被拖滑条自身, v96 同款防自锁), 拖拽中 resnapSliderLength + invalidatePath + commitDrag; 手柄拖拽复用 dragToScale/anchorOpposite/anchorAxis/angleDeltaDeg/snapRotation, Alt=默认原点 (节点集 MEC 圆心), 收尾语义与物件层一致 (动过 commit, 没动 undo 弹空快照); window mousemove/mouseup/keydown/keyup 同步接线; 渲染 = 黄环高亮 (#f2b544, 屏幕恒定半径) + 黄色虚线框选矩形 + 下边缘提示。
  - v115 lockNotes 门控覆盖全部新入口。
- 验证: verifier/v117 (tests.ts 9 组 27 断言: 纯函数 + store API/联动清空; check.mjs 30 项: Alt 分支/分流/四个 ref/收尾 x2/渲染三件套/提示条件/App ESC/lockNotes 门控)。
- 回归适配: v84 check (snapWithGeo 计数 7 -> 8, 新增节点拖动吸附点)。
- 回归: `npx tsc -b --force` + v1-v116 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v118 — 滑条节点编辑对齐 stable: 按住 Ctrl 点击才插白点/白点转红
- 需求: 原来鼠标点到滑条线就插新白点、点白点就转红; 用户习惯 osu!stable 行为 — 需按住 Ctrl 再点击才插白点/转红。
- 语义 (stable): **Ctrl+点击线段** = 在最近点插入白点; **Ctrl+点击白点** = 转红; 直接点击 (无 Ctrl) 只选中/可拖拽, 不改形。红->白仍是右键 (v29, 不变, 不需 Ctrl); 节点拖拽/删除/Alt 层 (v117) 不受影响。
- 实现 (`EditorCanvas.tsx`): `nodeDragRef` 加 `toggleRed = 按下时 ctrlKey||metaKey`; 线段命中插点循环整体包进 `if (e.ctrlKey || e.metaKey)` (不按 Ctrl 落到物件命中 = 选中/拖整物件); onMouseUp 未拖拽分支 `next = ctrl && nd.toggleRed && !isRedPairPoint(...) ? toggleSliderPointRed : null` (无 Ctrl 弹空快照, 无操作)。
- 验证: verifier/v118 (check.mjs 8 项: toggleRed 字段/接线、插点 Ctrl 门控、切红 Ctrl 门控、拖拽与右键不受影响)。本改动为交互门控, 纯函数 (insertSliderPoint/toggleSliderPointRed) 未动, 沿用 v25/v26 测试。
- 回归适配: v29 check 断言 `!isRedPairPoint(...) ? toggleSliderPointRed` 仍匹配 (前置加了 nd.toggleRed); v29/cdp-redpair.mjs (CDP 手工测试, 需 dev server) 模拟的是无 Ctrl 点击, 其行为预期已过时, 如重跑需加 Ctrl。
- 回归: `npx tsc -b --force` + v1-v117 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v119 — 网格类型新增「无网格」(显示/吸附全关, 贴近游玩表现)
- 需求: 网格模式下拉加「无网格」— 显示的网格与游玩时表现不同, 关闭网格后更贴近游玩表现。
- 实现: `gridSnap.ts` GridType 联合 + `'none'`, `snapToGrid` 对 none 直通 (不吸附也不钳制, 与完全不开网格吸附行为一致); `store.ts` gridType 类型联合同步; `EditorCanvas.tsx` — 网格线渲染、自定义网格中心标记显示/拖拽均在 none 时停; `App.tsx` 下拉加「无网格」选项, 旋转输入在 none 时禁用 (`rotationPeriod('none') = null`, 与 circle 同款)。
- 语义边界: 无网格 ≠ 关闭「网格吸附」开关 — gridSnap 开关控制吸附, gridType 'none' 同时停显示与吸附; 间距 (GridSize) 照常可编辑 (谱面属性, 切回其他类型即用)。
- 验证: verifier/v119 (tests.ts 7 断言: none 直通/不钳制/无旋转周期 + 其余类型行为不变; check.mjs 9 项接线)。
- 回归适配: v56 check (gridType 类型联合断言 +none); v78 check (网格中心标记显示/拖拽条件断言 +none 门控)。
- 回归: `npx tsc -b --force` + v1-v118 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v120 — 未保存改动提示 (切换谱面/难度/关闭编辑器前弹保存/废弃弹窗)
- 需求: 改动谱面后, 浏览其他谱面/其他难度/关闭编辑器都会直接废弃当前改动; 需要弹窗提示保存/废弃。
- 脏标记: `store.dirty` — 埋点在 `pushUndo` (全部谱面变更的统一入口: 组件直调或 beginDrag), `load`/ `save` 成功时清除 (undo 回到原样不清脏, 常规编辑器语义)。`save()` 改返回 `Promise<boolean>` (保存并继续依赖成功与否)。
- 拦截: `store.guardUnsaved(action)` — 脏时把 action 登记为 `pendingAction` 并返回 false (调用方直接 return), 弹窗确认后重入原动作。接线点: SongLibrary `openDiff` (浏览其他谱面/难度)、App `importFiles` 的 .osz/.osu 两支 (拖入导入)、`openServerDifficulty` (Electron 菜单「打开一个难度/最近的难度」, 启动恢复时 dirty=false 自然放行)。
- 关闭编辑器: Electron — 渲染端经 `dirtyState` IPC 上报脏标记, 主进程 `win.on("close")` 拦截并回发 `close-request`, 渲染端弹同款提示, 确认后 `confirmClose` 真正关窗 (菜单退出同理被拦); 浏览器 — 仅非 Electron 注册 `beforeunload` 原生提示。`getElectronAPI` 加 `typeof window === 'undefined'` 守卫 (node 单测环境)。
- 弹窗: `UnsavedDialog.tsx` (z-60 盖住曲库) — 保存并继续 (保存失败不执行后续动作, 弹窗保留) / 废弃改动 / 取消, 三按钮带 data-unsaved-dialog 挂钩。
- 验证: verifier/v120 (tests.ts 5 组 13 断言: load 清脏/pushUndo 置脏/guardUnsaved 放行与拦截/resolvePendingAction 取消与确认/无谱面放行; check.mjs 21 项: store/拦截点/Electron 三进程通道/弹窗接线)。
- 回归适配: v67 check (save() 返回类型 Promise<void> -> Promise<boolean>)。
- 回归: `npx tsc -b --force` + v1-v119 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v121 — 菜单栏最右侧「未保存改动」指示器 (⚪ + 文本)
- 需求: 文件/设置菜单栏最右侧加谱面改动指示器, 小白点加文本形式; 有改动才显示, 保存后消失。
- 实现 (electron/main.cjs): buildMenu 模板末尾 (「设置」之后) 条件追加 `{ label: "⚪ 有未保存改动", enabled: false }`; `dirty-state` IPC 处理器里 isDirty 翻转即 buildMenu — v120 的脏标记链路 (pushUndo 置脏 / save+load 清脏 -> reportDirtyState 上报) 驱动, 实时出现/消失, 无需轮询。
- 验证: verifier/v121 (check.mjs 5 项: 条件项文本与禁用、位置在设置之后、翻转即重建、脏标记链路)。纯 main.cjs 改动, 无 ts 变更。
- 回归: v1-v120 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v122 — hitsound 修复: 密集段消音 + 暂停时音效一起停 (+ 听感延迟)
- 需求: hitsound 感觉有延迟; 短时密集音效 (180bpm 1/8 塞满) 直接消音; 暂停歌曲时音效要一起停。
- 根因 (消音/听感延迟同根): v101 的 VoiceLimiter 把**提前 ~250ms 预排程 (lookahead) 的未来 voice 也计入并发名额**。密集段未来 voice 占满 6 个名额, 正在发声的 voice 一开口就被当"最老"瞬杀 — 听感近乎完全消音, 偶发残响也让人误以为延迟。
- 修复 (对齐 lazer BASS 语义 — 并发只数发声中的 voice):
  - `voiceLimiter.ts` 重构: `register(key, v, start, end)` 带发声区间 (AudioContext 时间), 只统计与新 voice **同时发声**的旧 voice, 超限才逐出最老; 新增 `drain()` (暂停清空); 未来预排程 voice 不占名额。
  - `store.ts trackVoice(buf, src, gain, startCtx, endCtx?)`: 发声起点 = `max(排程时刻, 现在)`; 被逐出的最老 voice 在新 voice 发声时刻 `setTargetAtTime(0, ·, 0.008)` (~25ms 淡出) 后 stop — 防咔哒; 一次性 hitsound 与 sliderslide 循环两处出声点同款接线。
  - 长尾巴样本 (hitfinish ~400ms) 密集触发时上限兜底仍在 (稳态并发 ≈ 时长/间隔 > 6 才逐出)。
- 暂停修复: 新增 `stopAllHitVoices()` (drain 后停止全部 voice, 含已预排程未发声的 — 旧实现暂停后这些还会响 ~250ms), 接入 `stopSource()` (暂停/换谱/变速重启都经此处); 排程器 `setMuted(true)` 已有。恢复播放时 `resync()` 游标从头重算, 暂停窗内被杀的音效自动重排。
- 验证: verifier/v122 (tests.ts 4 组: 180bpm 1/8 密集段零逐出复刻/同时发声超限逐出/长尾巴兜底/drain 清空; check.mjs 11 项接线)。
- 回归适配: v101 tests.ts 重写为新 register 语义 (9 组), v101 check.mjs 断言同步 (sounding 过滤/新签名/gain 记录/trackVoice 两处调用)。
- 回归: `npx tsc -b --force` + v1-v121 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v123 — 未保存改动指示器移到应用内顶栏最右侧 (替代 v121 菜单项)
- 起因: v121 的原生菜单项指示器无法显示在窗口最右侧 (Windows 原生菜单项不支持右对齐)。
- 实现: `App.tsx` 顶栏 (h-12 标题行) 加 `flex-1` 撑开后渲染指示器 — 白点 (rounded-full bg-white) + 「有未保存改动」文本, `store.dirty` 为真才显示, data-dirty-indicator 挂钩; `store.setDirty` 翻转时 `emitPlayback()` 即时显隐。`electron/main.cjs` 移除菜单指示项与 dirty-state 里的 buildMenu 调用 (dirty-state 仍供关闭拦截)。
- 验证: verifier/v123 (check.mjs 6 项: 条件渲染/挂钩/白点/文本/最右侧位置/即时刷新)。
- 回归适配: v121 check 重写 (菜单指示器已移除, 断言脏标记链路保留)。
- 回归: `npx tsc -b --force` + v1-v122 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v124 — 未保存改动指示器移到游玩区左下角谱面信息前
- 需求: 指示器改到游玩区域左下角的谱面信息前, 与 [已保存] 标记位置相同。
- 实现: `App.tsx` 左下角谱面信息 pill (v111) 内, 谱面名前加 `[⚪ 未保存]` 前缀 (data-dirty-indicator 挂钩) — 与 `[已保存]` 前缀同位置同 `<b>` 样式, 未保存指示排在保存反馈之前 (两者实际互斥: 保存成功即清脏); 顶栏指示器 (v123) 移除。setDirty 翻转 emitPlayback 即时显隐保留。
- 验证: verifier/v124 (check.mjs 4 项: 前缀文本/位置在 pill 内/在谱面信息前/在已保存前缀前)。
- 回归适配: v123 check 重写 (顶栏指示器已移除, 断言即时刷新链路与指示器存在)。
- 回归: `npx tsc -b --force` + v1-v123 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v125 — spinner 缩圈 + 转盘旋转对齐 osu!lazer
- 需求: 修复 spinner 缩圈异常 + 转盘不旋转, 表现与 osu!lazer 对齐。
- lazer 出处: `LegacyOldStyleSpinner.cs` (经典皮肤: 缩圈 ScaleTo(SPRITE_SCALE*1.86) 起 → ScaleTo(SPRITE_SCALE*0.1, duration) 终, 即相对转盘 ~1.4x → ~0.08x, 贯穿整个转盘期间; 开始前恒定不缩) + `DefaultSpinnerDisc.cs` (ambient 自转 RotateTo(25*duration/2000, preempt+duration), 即恒定 12.5°/s, 从 preempt/2 前起转)。
- 实现: `src/osu/renderer.ts` — 新增导出纯函数 `spinnerApproachRatio(frac)` (frac<=0 恒定 1.4, 期间线性 1.4→0.08) 与 `spinnerAmbientRotation(dtMs, preemptMs)` (0.0125°/ms × max(0, dt+preempt/2)); `drawSpinner` 加 `preempt` 参数 (调用处 renderPlayfield 传入), 转盘改为恒定大小 360 并用 drawSprite 旋转参数自转, 缩圈尺寸走 spinnerApproachRatio。移除旧的错误范围 (缩圈 2.2→1.0, 转盘 360*(1-frac*0.12) 缩放)。
- 验证: verifier/v125 (tests.ts 10 项纯函数断言 + check.mjs 11 项源码接线断言)。
- 回归: `npx tsc -b --force` + v1-v124 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v126 — 视觉间距辅助线 (物件等距轮廓, 可调距离)
- 需求: 在物件周围一定距离处绘制与物件等距的辅助线, 距离可调, 加到辅助线设置窗口。
- 实现:
  - `geometryHelpers.ts`: `geoDistSources()` (范围语义同 geoHelperSources, 但作用于单点+滑条, 转盘排除) + `offsetPolyline(pts, d)` (折线双侧等距偏移: 顶点法线=相邻段法线平均, miter 补偿限幅 3 倍防尖刺, 重合点沿用前段法线, 掉头段退化单侧法线)。
  - `store.ts`: `geoDist` (默认关, 避免默认干扰) + `geoDistValue` (默认 50 osu px, setGeoDistValue clamp 0-500); setGeoFlag 键加 'geoDist'。
  - `GeoSnapPanel.tsx`: 第四行开关「视觉间距辅助线 (Distance Guides)」+ 行尾 px 数字输入 (关时禁用)。
  - `EditorCanvas.tsx`: 几何辅助块后渲染 — 轮廓距离 = csToRadius(CS) + geoDistValue (物件边缘等距); 单点=金色虚线圆环, 滑条=offsetPolyline 左右偏移线 + 头尾半圆端帽; 样式 rgba(242,181,68,0.8) dash [6,5] (与红色几何辅助/黄色框选区分); 受 geoDist 开关 + 工具栏「辅助线」总开关控制, 范围共用 geoScope。仅视觉参考, 不参与吸附。
- 验证: verifier/v126 (tests.ts 12 项: 直线双侧偏移/直角 miter 长度与方向/锐角限幅/重合点/单点/来源筛选; check.mjs 19 项接线断言)。
- 回归: `npx tsc -b --force` + v1-v125 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v127 — 删除标题行 + 波形/频谱默认画在上方时间轴背景 (废弃 WaveformPanel)
- 需求: ① 删除「osu! 谱面编辑器」标题行 (无实际功能); ② 波形图/频谱图默认显示在上方时间轴背景, 废弃原悬浮窗; ③ 时间轴物件/各种线显示在波形上层; ④ 时间轴右侧加波形图/频谱图切换钮 + 背景/上层切换钮; ⑤ 波形切到上层时右侧按钮仍需更高层级。
- 实现:
  - 新增 `src/osu/waveformDraw.ts`: drawWave/drawSpectro/renderSpectroStrip 与配色常量从 WaveformPanel 原样抽出 (滚动缓存类型导出为 SpectroScroll 接口; import 改 './waveformData')。
  - `store.ts`: wavePanelOpen 默认改开 (无存储时 true); 新增 waveMode ('wave'|'spectro') / waveOnTop (bool) 状态 + setter + localStorage 持久化 (osu-editor:wavepanel:mode / ontop)。
  - `Timelines.tsx` TopTimeline: drawWaveLayer() 在帧循环内两级绘制 — 背景模式 (waveOnTop=false) 在时间轴内容之前 (物件/红绿线/tick/药丸/时间针自然在上层), 上层模式在帧尾当前时间针之后 (canvas 内最上层); 频谱滚动缓存 spectroScrollRef 移入本组件。右侧按钮组加 z-10 (DOM 恒高于 canvas 内容), 新增「波形图/频谱图」(data-wave=mode) 与「背景/上层」(data-wave=layer) 切换钮 (波形显示时才渲染)。
  - `App.tsx`: 删除 h-12 标题行; 移除 WaveformPanel import/渲染; 左栏「📈 波形」按钮语义改为时间轴波形显示开关 (title 更新)。
  - 删除 `src/components/WaveformPanel.tsx`。
- 验证: verifier/v127 (check.mjs 21 项: 标题行删除/面板废弃/store 默认开与持久化/两级绘制顺序/切换钮/z-10)。
- 回归适配: v103 (面板段重写为 waveformDraw+TopTimeline 接线), v104 (钳制断言删除, 20ms 偏移断言迁 waveformDraw), v105 (面板 chrome 删除, 半透明断言迁), v106/v111/v112 (读取路径改 waveformDraw, import 路径改 './waveformData', v111 滚动缓存类型改 SpectroScroll 接口), v107 (点击穿透语义作废, 重写为面板删除+按钮 z-10 记录), v108 (工具栏断言改删除断言, offsetY 断言删除), v110 (加高对齐语义作废, 重写保留 v111 左下角信息断言)。
- 回归: `npx tsc -b --force` + v1-v126 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v128 — 歌曲库会话缓存: 二次打开免重扫 + 记住上次位置
- 需求: 歌曲库记住上次位置, 未刷新时第二次打开不用重新加载。
- 实现 (`src/components/SongLibrary.tsx`): 模块级 `libraryCache` 会话缓存 (rootName/dirs/难度数徽标/搜索词/选中歌曲/难度列表/滚动位置)。
  - 状态初值全部取缓存 (dirs/filter/selName/diffs/scrollTop/meta); 恢复目录后缓存按目录名匹配命中 → 跳过 startScan, 日志「已从会话缓存恢复列表 (未重新扫描)」, 并补取选中歌曲背景 (objectURL 不跨挂载)。
  - 滚动位置: view.top 初值取缓存, root 就绪且列表挂载后一次性 scrollTop 恢复。
  - 失效时机: 任何显式扫描 (「重新扫描」/「更换目录」/拖拽导入/授权后首扫) 走 startScan → 顶部 `libraryCache = null`; 换目录打开时清掉按旧缓存初始化的状态再重扫。
  - 安全: scanDoneRef 标记 — 扫描中途关闭面板不写缓存, 下次打开重扫, 防残缺列表被当成完整结果; 'loading' 占位徽标不入缓存。
- 验证: verifier/v128 (check.mjs 19 项: 缓存结构/失效时机/初值恢复/命中跳扫顺序/scanDone 门槛/滚动恢复/快照字段)。
- 回归: `npx tsc -b --force` + v1-v127 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v129 — 游玩区扩大 (上 18px/下 10px 间隔) + 面板半透明浮层
- 需求: 增大游玩区域, 与上时间轴留 18px、与下时间轴留 10px 间隔; 上下时间轴/左右侧栏背景改半透明, 能看到背后游玩的物件。
- 实现:
  - 布局重构 (`App.tsx`): 主区改相对容器 — edit 页签时 EditorCanvas 铺满底层 (absolute inset-0 z-0); 上时间轴行/中间行(左侧栏+内容+右检查器)/下时间轴组成浮层列 (z-10)。浮层列整体 pointer-events-none, 各面板 pointer-events-auto (中央空隙点击直达画布); setup/timing 页容器也补 pointer-events-auto。
  - 游玩区定位 (`EditorCanvas.tsx` viewTransform): 预留常量 PANEL_TOP_H=93 (92 canvas + 1 border) / PANEL_BOTTOM_H=82 (80 h-20 + 2 border) + 间隔 GAP_TOP=18 / GAP_BOTTOM=10 → RESERVED_TOP=111 / RESERVED_BOTTOM=92; 可用高度 = 画布高 − 上下预留, 缩放公式不变 (*1.1), oy 从预留顶起算。面板行高改动需同步常量 (注释注明)。
  - 半透明: 左右侧栏/右检查器 bg-[#16161d]/75; 上时间轴 canvas 底 rgba(12,12,17,0.72); 下时间轴 canvas 底 rgba(16,16,24,0.7) + 容器 bg-[#151520]/70; SelectionInfoPanel bg-[#0c0c11]/72。
- 验证: verifier/v129 (check.mjs 16 项: 预留常量/间隔/oy 起算/画布底层/浮层列/pointer-events/各处半透明)。
- 回归适配: v108/v109 (侧栏类名加 /75, setup/timing 容器加 pointer-events-auto), v28/v45 (缩放公式断言 r.height → availH)。
- 回归: `npx tsc -b --force` + `npx vite build` + v1-v128 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v130 — 游玩区高度利用系数 1.1 → 1.2 (下时间轴间隔 64px → ~13px)
- 需求: 下时间轴间隔实测 64px 过大, 改成原来的 1/5 (~13px); 游玩区域同步再放大。
- 根因: viewTransform 高度缩放系数 1.1 刻意保留 PAD_Y 呼吸空间 → 垂直 slack ≈ 8.6% 可用高, 居中分摊后实测间隔 = 10 + slack/2 ≈ 64px。
- 实现 (`EditorCanvas.tsx` viewTransform): 系数 1.1 → 1.2 (几乎吃满 PAD_Y 留白) → slack ≈ 0.69% 可用高, 实测间隔 ≈ 10 + availH×0.35% ≈ 13px (= 64/5, 用户规格); 游玩区高度同步再放大 ~9%。居中公式与 GAP_TOP=18/GAP_BOTTOM=10 规格不变。
- 验证: verifier/v130 (check.mjs 6 项: 系数/注释/规格保留/居中公式/slack 数值)。
- 回归适配: v45 check (断言 1.1 → 1.2)。
- 回归: `npx tsc -b --force` + v1-v129 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v131 — 皮肤修复: followpoint 序列帧优先 + 滑条球按贴图固有尺寸
- 需求: 皮肤 "- (RX) Fantastical Evening Star" 的 followpoint 不显示; 滑条球大小疑似未与 lazer 对齐。
- 诊断:
  - followpoint: 该皮肤 followpoint.png 是 1x1 透明占位图, 真实内容在 followpoint-{n} 序列帧 (60 帧, 40 帧 1x1 占位 + 20 帧 128x10 箭头)。我们加载器单图优先 → 加载占位图, followpoint 全不显示。lazer `LegacySkinExtensions.GetTextures`: animatable 时先查 followpoint-0, 有帧即整组动画, 静态图被忽略 — 我们顺序反了。
  - 滑条球: 该皮肤 sliderb.png 为 170x170 含 ~21px 透明内边距 (球内容 128px)。lazer `LegacySliderBall` AutoSize = 贴图尺寸 (上限 MAX_FOLLOW_CIRCLE_AREA_SIZE = OBJECT_DIMENSIONS*3 = 384), 即按贴图固有尺寸 170/128 × 2r 绘制, 视觉球与 note 等大; 我们压进 2r 盒子 → 视觉球小 25%。
- 实现:
  - `skin.ts`: followpoint 通道改序列帧优先 (帧连续加载到首个缺失, 有帧即整组动画, 无帧才回退单图); 默认帧率 1000/帧数 → 1000/60 (lazer SIXTY_FRAME_TIME); 新增 `skinSpriteWidth` WeakMap — 皮肤目录 sliderb 登记固有宽度 (img.width ÷ ScaleAdjust), 程序化回退 sliderb 登记 128 (= 2r 盒子, 默认皮肤外观不变)。
  - `renderer.ts`: 滑条球绘制尺寸 = size × min(固有宽度 ?? 128, 384) / 128。
- 验证: verifier/v131 (check.mjs 12 项: 帧优先顺序/单图回退/60fps/宽度登记/渲染接线)。
- 回归适配: v47 check (帧时长默认断言 1000/帧数 → 1000/60)。
- 回归: `npx tsc -b --force` + v1-v130 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v132 — 显示设置面板 (页签栏右侧, 5 个显示开关)
- 需求: 应用内顶栏添加显示设置: ① 是否使用皮肤中的物件/滑条颜色 ② 滑条中间细实线确认轨迹 ③ 开关缩圈 ④ 开关滑条渐出 ⑤ 开关 note 点击特效 (命中暂留放大淡出 vs 立即消失)。
- 实现:
  - 新增 `src/osu/displaySettings.ts` (纯数据层, 无 React): `DisplaySettings` 五开关 (skinColors/sliderPathLine 默认关, approachCircle/sliderFadeOut/hitExplosion 默认开 = 保持旧行为), 可变单例 `displaySettings` 渲染循环直读, `setDisplayFlag` 翻转 + localStorage (`osu-editor:display-settings`) 持久化。
  - `skin.ts`: Skin 接口 + `comboColors`/`sliderBorder`/`sliderTrackOverride` (程序化回退 `[]`/null/null); 新增 `parseSkinIniColours` 解析 skin.ini `[Colours]` 段 (Combo1..8 跳号按编号排序转 '#rrggbb', SliderBorder/SliderTrackOverride); applySkinFromDir 内 skin.ini 文本改共享读取 `iniTextP` (AnimationFramerate 与 [Colours] 共用, 不再重复读文件)。
  - `renderer.ts`: `comboColor(bm, combo, override?)` 加可选第三参 (皮肤色优先, 向后兼容); 新增 `sliderBodyColors` (开皮肤颜色时 skin.ini border/track 优先, 未定义回退谱面); drawSlider 画 body 后 `sliderPathLine` 开时沿 path.points 画 2px 白细实线 (alpha 0.45); drawApproach 开头 `!approachCircle` 直接 return; bodyCache key 本含 border/track, 换色自动失效。
  - `lifecycle.ts` alphaAt: 结束判定后两分支 — 关滑条渐出时 slider 结束立即 0, 关点击特效时 circle 命中立即 0 (结束前行为不变; spinner 不受影响)。
  - `Timelines.tsx`: 时间轴物件 combo 染色同步皮肤颜色开关 (getSkin().comboColors override)。
  - `store.ts`: `displayPanelOpen`/`setDisplayPanelOpen`/`setDisplayFlag` (转发 displaySettings setter + emitSelection)。
  - 新增 `src/components/DisplayPanel.tsx` (仿 GeoSnapPanel 开关行, DraggableDialog); `App.tsx` 页签栏右侧 flex-1 撑开 + 「👁 显示设置」按钮, 面板挂载。
- 验证: verifier/v132 (tests.ts 32 项纯函数断言: 默认值/翻转/[Colours] 解析含跳号与缺段/comboColor override/alphaAt 两开关分支互不串扰; check.mjs 源码接线断言 24 项)。
- 回归适配: v31 check (Timelines 染色行第三参 override → 断言放宽为前缀匹配)。
- 回归: `npx tsc -b --force` + v1-v131 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v133 — 视觉间距辅助线滑条轮廓修复: 折线 miter 偏移 → 描边环带法 (精确等距)
- 需求: 滑条的视觉间距辅助线不对, 没有正确计算各种类型滑条边缘外扩对应距离。
- 根因: v126 用 `offsetPolyline` (顶点法线 = 相邻段法线平均 + miter 补偿限幅 3 倍) 画路径双侧轮廓。顶点法线 miter 只在采样点法线方向上恰好等距: 曲率半径 < 偏移量的内弯处偏移折线自交产生尖刺/回折 (限幅仅缓解), 急弯/回头段退化处理也只是近似 — 贝塞尔/完美圆弧等曲线滑条的等距轮廓普遍不准。
- 修复 (`renderer.ts` 新增 `drawDistanceGuideRing`, 与 drawSliderBodyOutline 同离屏模式): 粗描边 (半径 distR + w/2, lineJoin/lineCap = round) 后 destination-out 镂空 粗描边 (半径 distR - w/2, 下限 0.001 保护), 留下宽度 w 的环带, 中心线距路径恒为 distR。canvas 圆角 join/cap 粗描边区域 = 路径与半径 R 圆盘的 Minkowski 和, 对直线/贝塞尔/完美圆弧/急弯任意滑条类型都是精确等距轮廓; 内弯自动裁剪, 端帽自动为半圆 (v126 手绘头尾半圆端帽移除)。代价: 环带实心 (虚线无法沿环带边缘)。
- 附带修复 (`EditorCanvas.tsx`): 间距辅助线随堆叠偏移平移 (g.translate + 圆环 o.x+dx/o.y+dy, 与物件显示位置对齐; 此前画在堆叠前坐标); 滑条环带金色实心 rgba(242,181,68,0.8) 宽 1.5 osu px, 单点保持金色虚线圆环。
- `geometryHelpers.offsetPolyline` 保留 (v126 纯函数测试仍用), 注释标注已被描边环带法取代、不再用于渲染。
- 验证: verifier/v133 (check.mjs 15 项源码接线断言: 环带导出/圆角 join cap/双描边半径/变换沿用/离屏复用/堆叠偏移/offsetPolyline 移除)。
- 回归适配: v126 check (offsetPolyline 双侧轮廓/头尾半圆端帽/单点圆环坐标断言 → 环带法 + 堆叠偏移新断言)。
- 回归: `npx tsc -b --force` + v1-v133 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v134 — 视觉间距辅助线支持吸附 (物件边缘贴金色环带)
- 需求: 视觉间距辅助线没有吸附效果 (v126 原设计为仅显示)。
- 实现:
  - `geometryHelpers.ts` 新增 `distGuideSnap(p, distR, dragR, circles, paths)` 纯函数: snap 目标 = 源轮廓外扩 (distR + dragR) 的等距曲线 — 单点源为圆环 (径向投射), 滑条源为路径等距曲线 (沿最近点法向投射; 折线最近点含端点, 端帽半圆自然覆盖); 阈值 OBJECT_SNAP_RADIUS (6.4 osu px, 同物件/几何辅助吸附); 长路径段包围盒早退 (性能); 语义 = 被拖/放置物件边缘恰好贴上环带 (两物件边缘间距 = geoDistValue)。
  - `EditorCanvas.tsx` 新增 `geoDistSnap(bm, p, exclude)`: 与渲染同一来源 (geoDistSources/geoScope/geoEnabled 总开关 — 所见即所吸), 含堆叠偏移, exclude 拖拽中物件防自锁 (同 geoSnap)。
  - `snapWithGeo` 改漏斗形式: 物件吸附 / 几何辅助吸附 / 间距辅助线吸附三者取更近者 — 放置 (snapPlacement)、节点拖拽、原点拖拽全部生效; 物件移动拖拽链在 geoDragCorrection 后追加第三级 `q => geoDistSnap(bm, q, store.selected)` (corrDist 传递比较, 更近者胜; 顺带修正 v91 链路应用 gc 后未更新 corrDist 的近似)。
  - `GeoSnapPanel.tsx`: 开关行与页脚描述同步 ("边缘吸附到环带, 间距恰为设定距离"; 移除"仅显示, 不参与吸附")。
- 验证: verifier/v134 (tests.ts 11 项纯函数断言: 单点内/外侧径向投射、阈值边界、多源取近、滑条中段法向投射、端帽等距、路径上除零保护、空来源; check.mjs 14 项源码接线断言)。
- 回归适配: v96 check (snapWithGeo 透传 exclude 断言 → 漏斗数组形式)。
- 回归: `npx tsc -b --force` + v1-v133 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v135 — 上方时间轴右侧加「关闭波形/频谱」按钮
- 需求: 给上方时间轴加一个关闭波形图/频谱图的按钮 (此前只能从左侧栏「波形」开关关闭)。
- 实现 (`Timelines.tsx`): 时间轴右侧按钮组 (z-10 浮层) 的 wavePanelOpen 条件块内, 「波形图/频谱图」「背景/上层」之后加 `data-wave="close"` ✕ 按钮, 点击调 `store.setWavePanelOpen(false)` — 与左侧栏「波形」开关同一状态 (localStorage 记忆), hover 变红提示关闭语义。
- 验证: verifier/v135 (check.mjs 4 项: 按钮存在/同一状态/条件块内顺序/z-10 保持)。
- 回归: `npx tsc -b --force` + v1-v134 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v136 — 修复「废弃改动」无效: 弹窗确认后动作重入 guardUnsaved 被二次拦截
- 现象: 切换至另一个难度时, 在"未保存的改动"窗口中点击「废弃改动」没有任何效果 (弹窗看似不关/重开, 难度不切换)。
- 根因: 切难度 (electronMenu.openServerDifficulty)、曲库开难度 (SongLibrary.openDiff)、拖入文件 (App.importFiles ×2) 的流程第一行都是 `guardUnsaved(重入动作)`。点「废弃改动」`resolvePendingAction(true)` 执行该重入动作 → 重入 `guardUnsaved` → 脏标记仍在 (dirty 仅在 load/save 成功时清) → 再次拦截, pendingAction 重设, 弹窗重开 — 用户看来就是"点击没效果"。(关窗流程的 pendingAction 是直接 confirmClose 不重入守卫, 本不受影响。)
- 修复 (`store.ts`): 新增 `bypassUnsavedOnce` 一次性放行标记 — `resolvePendingAction(true)` 先清 pendingAction (弹窗立即关), 再在标记下同步执行动作: 重入 `guardUnsaved` 首行消费标记直接放行, 难度正常切换; `try/finally` 保证动作未走 guard 时标记不外泄 (不会意外放行下一次拦截)。「保存并继续」路径 save() 本已清脏, 行为不变; 动作中途失败时脏标记保留, 仍可 Ctrl+S 手动保存。
- 验证: verifier/v136 (check.mjs 9 项: 标记存在/bypass 在脏检查前/resolve 置位+finally 消费/先清 pendingAction/三个重入拦截点仍在)。
- 回归适配: v120 check (guardUnsaved 放行断言窗口 120 → 600 字符, 容纳前置 bypass 块)。
- 回归: `npx tsc -b --force` + v1-v135 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v137 — 上方时间轴暗化层: 波形下层暗化波形 / 波形上层暗化内容 (同一层半透明暗色)
- 需求: 波形显示在上层时, 物件和红绿线等元素需要暗化 (放一层半透明的暗色控件) 并显示在下层; 波形显示在下层时, 波形需要暗化 (还是之前那一层半透明的暗色控件)。
- 实现 (`Timelines.tsx`): 新增 `drawDimOverlay` (rgba(8,8,12,0.5) 全时间轴覆盖, css px 坐标系 — drawWaveLayer 结束后已复位, 直接接着画即可)。背景模式: `drawWaveLayer → drawDimOverlay` (波形暗化, 后画的时间轴内容保持正常亮度); 上层模式: 时间轴内容全部画完 (当前时间针之后) `drawDimOverlay → drawWaveLayer` (内容暗化, 波形全亮最上层)。两种模式用同一层暗色, 波形与内容的相对层级不变。
- 验证: verifier/v137 (check.mjs 8 项: 共用暗化层/颜色/全覆盖/背景模式顺序/上层模式顺序/上层在时间针之后)。
- 回归适配: v127 check (两分支单行 drawWaveLayer → 带 drawDimOverlay 的块形式, 层级断言同步)。
- 回归: `npx tsc -b --force` + v1-v136 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v138 — 波形上层模式修复: 离屏合成, 下层时间轴内容透出 (半透明底)
- 现象: 波形位于上层时, 看不到下层的物件、绿线等原上方时间轴内容; 期望波形在上层是半透明背景, 类似之前的独立波形图窗口。
- 根因: `drawWave`/`drawSpectro` 内部 `setTransform(identity) + clearRect(W,H)` (v105 独立窗口设计: 半透明底需每帧清帧防 source-over 累积)。v127 移入时间轴后, 上层模式直接画主画布时 clearRect 把已画好的时间轴内容 (物件/红绿线/v137 暗化层) 整片抹成透明 — 下层内容不是被遮住, 是被擦除了。
- 修复 (`Timelines.tsx`): `drawWaveLayer` 加 `onTop` 参数 — 上层模式先画到离屏画布 `waveTopScratchRef` (clearRect 只清离屏), 再 `drawImage` 整体贴回主画布; 波形半透明底 (WAVE_BG 0.55 / 频谱 SPECTRO_BG_ALPHA 140) 透出下层经 v137 暗化层压暗的物件/红绿线, 观感 = 旧独立波形窗口。背景模式下方无内容, 保持直接画 (clearRect 无害, 行为不变)。
- 验证: verifier/v138 (check.mjs 10 项: onTop 参数/离屏 ref/离屏绘制+贴回/两调用点/半透明底保留)。
- 回归适配: v127/v137 check (上层分支断言兼容 `, true` 参数)。
- 回归: `npx tsc -b --force` + v1-v137 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v139 — 间距辅助线吸附语义修正: 参考点直接吸到「可见环带」(WYSIWYG)
- 现象: v134 实现吸附后, 用户反馈视觉间距辅助线对放置/移动物件仍然没有吸附效果。
- 根因: v134 采用"物件边缘贴环带"语义 — snap 目标 = distR + dragR (源轮廓外扩 distR 后再外扩一个被拖物件半径)。吸附带位于可见金色环带外侧一个物件半径处 (CS4 ≈ 36 osu px); 用户自然地把物件中心拖到金线上, 光标距吸附带恰有一个半径远, 永不触发 — 表现就是"没有吸附"。
- 修复: `distGuideSnap` 目标改为 distR (= 绘制的环带中心线, 去掉 dragR 参数) — 参考点 (物件头/尾中心, 即光标持点) 直接吸附到画出来的那条线, 所见即所吸。吸附来源/阈值 (6.4px)/防自锁/漏斗与拖拽链接线全部不变。
- 文案同步: GeoSnapPanel 开关行与页脚改为"物件中心吸附到环带线" (移除"边缘贴环带"描述); EditorCanvas 注释同步。
- 验证: verifier/v139 (check.mjs 7 项变更点断言: 目标=distR/dragR 移除/调用点/文案); verifier/v134 tests.ts 纯函数断言按新语义重写 (target=60: 单点内外侧径向投射/阈值边界/多源取近/滑条法向/端帽等距/除零保护)。
- 回归适配: v134 check (语义断言更新为 distR 目标 + 去 dragR; 注释提及用分号区分代码)。
- 回归: `npx tsc -b --force` + v1-v138 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v140 — 脏标记按内容指纹判断: 无实际改动/撤销回保存态不显示未保存
- 现象: 没有实际改动物件/timing (或者撤销了) 的情况下, 仍显示为未保存。
- 根因: v120 在 `pushUndo` 统一埋点 `setDirty(true)` — 只要执行过操作就置脏, 不区分操作是否真的改了内容; 撤销回保存态也不会清 (dirty 仅 load/save 时清)。
- 修复:
  - 新增 `src/osu/dirtyFingerprint.ts` (纯函数): 谱面内容指纹 = 六段数据 (hitObjects/timingPoints/difficulty/editor/general/metadata, 与 snapshot() 同范围) 的 JSON 序列化; 选择集/播放时间等非数据状态不参与。
  - `store.ts`: `savedFingerprint` (load/save 成功时更新基准) + `refreshDirty()` (当前指纹 !== 基准 => 脏), 挂 `emit()` 漏斗 — 所有数据变更路径 (离散操作/undo/redo/拖拽提交) 都会经过; `pushUndo` 不再盲置脏 (pushUndo 发生在变更前, 本就无法判断是否真有改动)。undo 回保存态 → 指纹一致 → 指示器消失; redo → 重新变脏; 操作结果与原状相同 → 不脏。附带修正: 书签/timelineZoom 等 [Editor] 段变更现在也会正确置脏 (此前不经 pushUndo 永不脏)。
- 验证: verifier/v140 (tests.ts 9 项纯函数断言: 幂等/深拷贝一致/物件 timing 难度 书签改动检测/改回原值归位; check.mjs 10 项源码接线断言)。
- 回归适配: v120 check (pushUndo 置脏断言 → v140 不再盲置脏), v121 check (置脏断言 → refreshDirty)。
- 回归: `npx tsc -b --force` + v1-v139 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v141 — 废弃 曲线互转/拖文件开谱面, 新增 三点圆弧→贝塞尔
- 需求: 废弃「贝塞尔→卡特姆」「卡特姆→贝塞尔」「拖文件进窗口打开谱面」三个功能 (用不到), 补充三点圆弧滑条转贝塞尔滑条的按钮。
- 废弃曲线互转 (v39 F4 引入): 删除 `convert/CurveDialog.tsx` (B→C 采样参数窗) 与 `convert/curveConvert.ts` (catmullToBezierSlider/bezierToCatmullSlider 无其他引用); Inspector 移除 `data-conv-apply="c2b"` / `data-conv-open="curve"` 两按钮; App.tsx 移除 CurveDialog import 与挂载; store `conversionDialog` 联合类型去掉 curve 项。bezierPath.ts 的 `catmullToBezier` 保留 (sliderToBezierSegments 的 C 分支在用)。
- 废弃拖文件开谱面 (`App.tsx`): 删除整个 `importFiles` (.osz 解压打开 / .osu+同批音频背景 / 单独补音频背景三分支, 含两处 v120 guardUnsaved 拦截)、根 div 的 onDragOver/onDragLeave/onDrop 与 dragOver 遮罩, 连带清理孤儿 import (parseOsu/invalidatePath/SAMPLE_FILE_RE)。开谱面入口保留曲库 openDiff 与菜单 openServerDifficulty。
- 新增 圆弧→贝塞尔 (`Inspector.tsx` SliderConvertButtons): 选区含 P 滑条时显示 `data-conv-apply="p2b"` 按钮, 无参数不弹窗 — `sliderToBezierSegments` (P 型三点步进 circleToBezier, ≤90° 分块 k=4/3·tan(θ/4) 近似, 误差 <0.03%) → `segmentsToPoints` (段接缝重复点红锚点) → `{ ...o, id: genId(), curveType: 'B', curvePoints: pts.slice(1) }` (浮点不取整), `applyConversion(selP.map(o=>o.id), out)` 一次 undo; 只动 P 滑条, 其他选中物件不进 removeIds。转连打/合并为滑条按钮不动。
- 验证: verifier/v141 (tests.ts 11 项纯函数断言: 三点弧形状偏差 <0.5px/端点不变/过中间点/5 点两段接缝红锚点/退化 2 点转直线/字段保留/纯函数不改原物件; check.mjs 25 项源码接线断言: 三功能移除 + p2b 接线 + bezierPath 复用件完好)。
- 回归适配: v39 check/tests (曲线互转三节断言与 C↔B 纯函数测试随功能废弃移除, sliderPath catmull 端点断言保留), v36 check (conversionDialog 联合类型断言去 curve 项), v85 check (DraggableDialog 用户列表去 CurveDialog), v120 check (拖入 .osz/.osu 两处拦截断言移除), v136 check (同)。
- 回归: `npx tsc -b --force` + v1-v140 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v142 — 上方时间轴: 滑条中段可选中+拖动, 折返点显示与滑条尾同款圆圈
- 需求: ① 上方时间轴的滑条中段也需要能选中、拖动滑条; ② 滑条折返也需要显示和滑条尾一样的圆圈。
- ① 中段选中+拖动 (`Timelines.tsx` mousedown): 头/尾圆命中落空后、绿线药丸/框选前新增连体条中段分支 (复用 v80 纯函数 `timelineBarHit`, 限物件行 y<=OBJ_H) — 命中即与圆命中同款: Shift/Ctrl 加选减选/单选, 非锁定物件时准备 `markerDragRef` (anchorId=barId, 吸附节拍拖动多选同 delta 跟随, 一次 undo)。命中优先级: 尾端 resize > 头/尾圆 > 中段 > 绿线药丸 > 框选。框选不再能从条上起手, 但 v102 全高度起手保持 — 物件行空白处与行下方任意高度仍可框选 (v50 "长滑条条占满行导致框选进不去"的教训由全高度框选化解); timelineHit.ts 注释同步。v115 锁定物件语义保持: 可选中不可拖; v80 mouseup 单击兜底与右键删除兜底不动。
- ② 折返点圆圈 (`drawTimelineObject`): 每个 repeat 节点先画与滑条尾同款的圆 (st.fill 填充 + 沿用条样式的描边环), 皮肤 reversearrow 画在圆圈上指示方向 (奇数节点朝左/偶数朝右, v98 语义保留) — 真实物件与放置预览幻影共用入口, 两处同时生效。
- 验证: verifier/v142 (check.mjs 17 项源码断言: 折返圆填充/描边/箭头在上/贴图保留; 中段 barHit/物件行限制/markerDrag 预备/加选/优先级顺序/锁定语义/旧路径保留; timelineHit 注释同步)。
- 回归适配: 无 (v50/v79/v80/v98/v102 旧断言全部兼容)。
- 回归: `npx tsc -b --force` + v1-v141 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v143 — followpoint 序列帧默认帧时长修正: 1000/帧数 (皮肤亮灭节奏恢复, 连线不再断裂)
- 现象: 皮肤 "a(No hitsound)" 的 followpoint 显示异常 — 本该连接滑条尾到下一物件的连线断裂, 只剩零星可见段。
- 根因: 该皮肤 followpoint-0..9.png 共 10 帧, 仅帧 4-6 是箭头 (116x4 横线), 帧 0-3/7-9 为 1x1 空白占位 — 皮肤常用的亮灭节奏控制法, 依赖"整组帧 1 秒一轮"的默认帧时长。v131 把无 skin.ini AnimationFramerate 时的默认帧时长从 1000/帧数 改成 1000/60 (误读 lazer SIXTY_FRAME_TIME 注释) — 亮灭加快 6 倍 (周期 166.7ms, 可见窗 50ms), 相邻 follow point 的帧相位差 (~50ms 级) 超过可见窗, 静态时刻只剩 ~30% 点可见 → 连线看似断裂。
- 依据 (lazer `LegacySkinExtensions.getFrameLength`): `applyConfigFrameRate=true` (followpoint 的调用方式) 且 ini 无 AnimationFramerate 时默认帧时长 = `1000 / textures.Length` (整组 1 秒一轮); SIXTY_FRAME_TIME 仅用于 `applyConfigFrameRate=false` 的路径。
- 修复 (`skin.ts`): `followpointFrameMs` 默认 `1000 / 60` → `1000 / frames.length`; ini `AnimationFramerate > 0` 时 `1000 / rate` 不变; 序列帧优先通道/渲染按帧选图/animStart 语义全部不变。
- 验证: verifier/v143 (check.mjs 10 项: 默认 1000/帧数/SIXTY_FRAME_TIME 移除/lazer 依据注释/通道与渲染逻辑不变)。
- 回归适配: v131 check (默认帧率断言 1000/60 → 1000/帧数, 即恢复 v47 语义), v47 check (同; v47 CDP 的 frameMs=100 断言本就是 1000/10, 无需改动)。
- 回归: `npx tsc -b --force` + v1-v142 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v144 — 缩圈按物件颜色染色 + 音量设置 (主/歌曲/音效三级)
- 需求: ① 缩圈也需要按物件颜色染色; ② 显示设置按钮左边加个音量设置, 支持分别调整主音量、歌曲音量、音效音量。
- ① 缩圈染色 (`renderer.ts`): `drawApproach` 加 `color` 参数, 贴图改 `tintedSprite(skin.approachcircle, color)` (与 hitcircle 同款 multiply 乘算, WeakMap 缓存) — 单点与滑条头两个调用点均传 combo 色 (v132 皮肤颜色开关同源); spinner 缩圈 (spinnerApproach) 不动。
- ② 音量设置:
  - 新增 `volumeSettings.ts` (纯数据层, 仿 displaySettings): master/music/effects 三字段 (0-100 钳制取整), localStorage 'osu-editor:volume-settings' 持久化; `musicGain() = 主×歌曲`, `effectsGain() = 主×音效`。
  - `store.ts`: 新增音乐总线 `ensureMusicBus()` — 常速 source 与变速 tempoNode 统一经此进 destination (增益 = musicGain); hitsound 总线增益 = `HITSOUND_BUS_GAIN × effectsGain()` (v101 余量保留, 单点/滑条/循环音全覆盖); 兜底 `<audio>` 设 `volume = musicGain()`。`setVolume()` 持久化 + `applyVolumeBuses()` 同步现存总线 + emitSelection; `volumePanelOpen` 面板开关。
  - `VolumePanel.tsx` (新, DraggableDialog 仿 DisplayPanel): 三条 range 滑条 + 百分比显示; App.tsx 页签栏「显示设置」左侧加 🔊 音量 按钮并挂载面板。
- 验证: verifier/v144 (tests.ts 13 项纯函数断言: 默认/主音量对两路/歌曲只影响音乐/音效只影响音效/静音/上下限钳制/取整; check.mjs 22 项源码接线断言)。
- 回归适配: v101 check (直连 destination 断言 1 处 → 2 处: v144 新增音乐总线 ensureMusicBus)。
- 回归: `npx tsc -b --force` + v1-v143 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v145 — 锁定间距修复 (放置/拖动) + 间距面板实时更新
- 需求: ① 锁定间距对拖动/放置生效 (参考 osu!lazer CircularDistanceSnapGrid: 以前件结束位置为圆心、期望距离为半径的圆投影);
        ② 间距面板 (SelectionInfoPanel) 在拖动物件/预览放置时实时更新。
- 修复 (EditorCanvas.tsx):
  - snapPlacement 原用 `(o.endTime ?? o.time)` 找参考件/算间隔拍数 — 滑条 endTime 字段恒 undefined, 长滑条结束时刻被当开始时刻,
    期望距离算错; 现复用 spacing.ts 共享纯函数 distanceLockRef (结束时刻 = hitObjectEndTime, 结束位置按折返奇偶取滑条头/尾)。
  - 锁定间距指示线原从 prev.x/prev.y (滑条头) 画线, 现从参考件结束位置 (滑条尾端) 画。
  - 滑条头部放置原只走 gridSnapAt(snapWithGeo(...)) 完全不经 snapPlacement, 锁定间距不生效; 现 isHead 时走 snapPlacement
    (物件吸附 > 锁定间距 > 网格), 第二个起的控制点维持原规则不走锁定间距。
  - 拖动分支新增锁定间距: 锚 = 被拖首件头, 参考件排除被拖集合, 投影到期望距离圆 (多选整体同 delta);
    顺序 = 物件/几何/间距辅助吸附 < 锁定间距投影 < 网格吸附 (网格最后覆盖, 与 lazer TryMoveBlueprints 一致)。
- 面板实时更新:
  - EditorCanvas 拖动分支原地改坐标不经 emit, React 面板不刷新 — 拖动末尾 `if (d.moved) store.emitSelection();`。
  - store 新增 placementPreview + setPlacementPreview (圆整整数 px, 相同值不重复 emit 防重渲染风暴);
    EditorCanvas onMouseMove 在 圆圈工具/滑条无锚点 且 非拖拽非播放 且 光标在区内 时写 snapPlacement 结果 (所见即所得),
    onMouseLeave 置空; SelectionInfoPanel 无选区时显示预览 Prev 间距 (Next 显示 —)。
- 验证: verifier/v145 (tests.ts 15 项纯函数断言: 单点/滑条折返奇偶/exclude/滑条进行中不作参考/DS 公式/0.25 拍下限/预览圆整;
  check.mjs 28 项源码接线断言, 含 v45 公式与 v55 吸附优先顺序保持)。
- 回归: `npx tsc -b --force` + v1-v144 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v146 — 右侧栏变换面板输入框 (旋转角度/缩放倍率/自定义原点 x/y) 全选输入不失焦
- 根因: Btn/NumIn/TransformPanel 原定义为 Inspector 组件内部的组件, 每次重渲染 (如输入一个数字触发 setState)
  都会生成新的组件类型, React 卸载并重建整个子树 => 输入框 DOM 被替换 => 失焦。
  对照: 左侧栏网格间距输入 (App.tsx GridSpacingInput) 是模块顶层组件 + 局部文本态, 类型稳定故不失焦。
- 修复 (Inspector.tsx):
  - Btn/NumIn 提升为模块顶层组件 (纯 props 驱动, 类型稳定, 重渲染保留 DOM)。
  - NumIn 改局部文本态 (与 GridSpacingInput 同款): 输入过程不用数值覆盖文本 (可全选重输/输小数点/负号),
    合法值实时提交, 失焦还原。
  - TransformPanel 含大量闭包不便提升, 改以普通函数调用 {TransformPanel()} 渲染 (两处调用点),
    不再形成每渲染更换的 JSX 组件边界。
- 验证: verifier/v146 (check.mjs 19 项源码接线断言: 顶层定义位置/局部文本态三要素/函数调用渲染/testid 与旋转缩放原点接线保留)。
- 回归: `npx tsc -b --force` + v1-v145 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v147 — 显示设置新增「note 打击动画」开关 (关 = 命中后残留 800ms 渐隐不放大)
- 需求: 现有「note 点击特效」关 = 命中立即消失; 新增「打击动画」开关 — 关 = 命中后不播放变大动画,
  物件原大小残留 800ms 线性渐隐再消失 (osu!stable 编辑器 compose 界面同款表现)。
- 实现:
  - displaySettings.ts: 新增 hitAnimation (默认 true 维持旧行为, localStorage 持久化, 缺省 true)。
  - lifecycle.ts: 新增 HIT_LINGER=800; alphaAt 在 关打击动画+点击特效开 时按 800ms 线性渐隐;
    isVisibleAt 可见窗口同步延长到 800ms (否则 240ms 后物件被剔除看不到残留)。
    优先级: 点击特效关 = 立即消失 (判定在前), 打击动画仅在点击特效开时有意义; 滑条不受打击动画开关影响。
  - renderer.ts: hitFade (命中放大系数) 受 hitAnimation 门控, 关 = 不放大 (放大公式 1+hitFade*0.4 不变)。
  - DisplayPanel.tsx: 新开关行「note 打击动画 (Hit Animation)」, 排在点击特效之后。
- 验证: verifier/v147 (tests.ts 16 项纯函数断言: 默认 240ms 淡出/800ms 残留渐隐三点采样/可见窗口边界/
  滑条不受影响/点击特效优先级/还原; check.mjs 15 项源码接线断言)。
- 回归适配: v132 check (开关行数 5 → 6)。
- 回归: `npx tsc -b --force` + v1-v146 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v148 — 滑条 SV 修复: 红线不再重置 SV + 路径末端延长到 pixelLength (对照 lazer 源码)
- 现象: 本编辑器拉的滑条末节点恰好在滑条尾, 同一 .osu 在 osu!stable 中更长 (末节点明显早于尾)。
- 对照 lazer 源码确认两个问题:
  1. SV 被红线重置 (parser.timingAt 遇红线 green=null): lazer ControlPointInfo 中 TimingPoint 与
     DifficultyPoint (SliderVelocity) 分表独立二分查找, 红线【不】清除 SV。导致红线后所有滑条 SV 错误回退 1.0,
     放置长度吸附/endTime/tick 全部与 stable 不一致。
     注意 timingAt 的 green 清零是【采样语义】(stable 红/绿线都携带 sampleSet/volume, 最后一条线生效),
     hitsound 解析依赖, 保持不变; 故新增 svPointAt (只跟踪绿线) 供 SV 查询:
     parser.sliderVelocityAt/svMultiplierAt、patternLibrary.pxPerBeatAt/svAt、duplicate 局部 svAt 全部改用它。
  2. SliderPath 只截短不延长: lazer SliderPath.calculateLength 在 ExpectedDistance > 几何全长时
     沿末端切线线性延长 (例外: 路径末两点重合则不延长, stable 同款)。本编辑器此前 clamp,
     pixelLength > 几何长度的滑条 (stable 放置吸附向上取整/手改 length 都会产生) 显示偏短。
     修复: buildEvenSpacing 末端延长 (重合端点例外在 raw 上判定 — 重采样去重会抹掉重合点)。
- 回归适配 (旧断言编码的正是被修复的旧行为):
  - v69 tests: "不复制绿线 => 目标区 SV 1" 前提在修正语义下需显式 SV 复位绿线, 补 green(1600,-100)。
  - v75 tests: 未截断贝塞尔/截断弧两节原用 length=150(>几何) 与哨兵 100000, 改用 sliderGeometryLength 几何全长。
  - v141 tests: pathOf 原用哨兵 expectedLength=100000, 改用 sliderGeometryLength (不截短不延长)。
- 验证: verifier/v148 (tests.ts 17 项纯函数断言: svPointAt 红线不清除/边界/速度公式; 末端延长直线+折线/
  重合例外/截短不变/等长不动作; check.mjs 12 项源码接线断言)。
- 回归: `npx tsc -b --force` + v1-v147 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v149 — 锁定间距: 滑条拉满控件宽度 + 上限 10x + 间距随当前 SV (lazer DurationToDistance)
- 需求: ① 锁定间距滑条拉长, 滑条+输入框+文本填满控件宽度; ② 上限 3x → 10x; ③ 间距与当前 SV 挂钩, 对齐 lazer。
- 实现:
  - spacing.ts 新增 distanceSnapPxPerBeat(bm, refTime) = DS * 100 * SliderMultiplier * SV(refTime)
    (lazer EditorBeatmap.DurationToDistance 同源: distance = 100 * SM * SV * 拍数, 参考时刻 = 前件结束时刻);
    distanceLockDistance (放置/拖动期望距离) 与 spacingMultiplier (间距面板单位) 共用该基准, 自洽 1.00x;
    拍长按参考时刻红线 (lazer referenceTime), 0.25 拍下限保留 (v145)。
  - App.tsx 控件: label w-full + range flex-1 min-w-0 (原 w-16), 输入框 w-14 shrink-0; range/number max 3→10,
    数字输入钳制 0.1..10; 提示文案说明 1x 随 SV 变化。
- 回归适配 (旧断言编码旧单位 DS*100*拍数):
  - v45 tests: 间距节期望值除以 SM(1.4) (1.00x→0.714x 等), 注释说明。
  - v45 check: 倍率公式断言 → distanceSnapPxPerBeat(bm, fromEndTime) * beats。
  - v145 check: 期望距离/倍率公式断言 → distanceSnapPxPerBeat 版。
- 验证: verifier/v149 (tests.ts 10 项纯函数断言: SM/SV/叠加/参考时刻拍长/下限/面板单位/边界;
  check.mjs 13 项源码接线断言)。
- 回归: `npx tsc -b --force` + v1-v148 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v150 — altruism v1 hitcircle 偏小 (固有尺寸渲染) + 播放中无法点击皮肤面板
- 需求: ① 皮肤 altruism v1 (hitcircle.png 150px) 的 hitcircle 显示偏小; ② 播放音乐时无法点击皮肤窗口中的任意皮肤。
- 实现:
  - ① lazer LegacyMainCirclePiece: hitcircle 族贴图 AutoSize + WithMaximumSize(OBJECT_DIMENSIONS*2=256),
    按贴图像素 ÷ ScaleAdjust 固有尺寸显示, 不拉伸进 2r 盒子 (旧逻辑把 150px 贴图压回 128 盒子显得偏小)。
    skin.ts: INTRINSIC_SIZE_KEYS 集合 (hitcircle/overlay + sliderstart/endcircle 族 + sliderb) 在
    applySkinFromDir 登记固有宽度进 skinSpriteWidth; 新增 hitcircleSpriteWidth(img) = min(固有宽度, 256),
    未登记回退 128 (= 盒子, 默认皮肤/程序化回退行为不变)。
    renderer.ts: drawCircle (含命中缩放 scale) / drawSlider 头尾 / drawPendingSlider 头部改用固有尺寸;
    EditorCanvas 放置预览 (circle/slider 起点) 同步固有尺寸。
  - ② 根因: SkinListPanel 的 Row 是组件内定义组件 — 播放中 EditorCanvas 每帧 emitPlayback → App 60fps
    重渲染 → Row 组件类型每次渲染都变 → React 每帧重挂载按钮 → mousedown 后 mouseup 落在被卸载节点上,
    click 永不触发 (暂停时不重渲染所以能点)。修复: Row 提升为模块级组件, current/busy/onChoose 走 props。
- 回归适配: v131 check — sliderb 登记断言从 `key === 'sliderb'` 改为 INTRINSIC_SIZE_KEYS.has(key) 形式,
  并断言集合仍含 sliderb。
- 验证: verifier/v150 (tests.ts 8 项纯函数断言: 回退 128/150px/@2x ScaleAdjust/overlay 120/封顶 256/
  绘制尺寸换算; check.mjs 24 项源码接线断言)。
- 回归: `npx tsc -b --force` + v1-v149 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v151 — 左侧栏控件大小/布局调整
- 需求: 常用按钮放大, 不常用缩小: ① 曲库/皮肤半宽并排一行; ② 选择/单点/滑条/转盘扩一倍, 一行一个;
  ③ 网格吸附按钮与网格类型下拉各缩一半放一行; ④ 网格间距与旋转放一行。
- 实现 (App.tsx 左侧栏, 纯布局):
  - 曲库/皮肤包入 `flex gap-1.5`, 各 `flex-1 min-w-0`。
  - 工具按钮容器 `grid grid-cols-2` → `flex flex-col`, 按钮 `w-full text-left` (原半宽 px-2)。
  - 网格吸附按钮 + 类型下拉包入 `flex gap-1.5`, 各 `flex-1 min-w-0`; 间距与旋转合并为一个 flex 行
    (旋转输入 data-grid-input="rotation" 等行为属性不变)。
- 验证: verifier/v151 (check.mjs 17 项源码结构断言; 纯布局无纯函数 tests.ts)。
- 回归: `npx tsc -b --force` + v1-v150 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v152 — timing/song setup 页签上下时间轴不随播放滚动
- 需求: timing 与 song setup 页签中, 上/下时间轴在歌曲播放时不滚动。
- 根因: 播放位置推进 (store.currentTime = store.positionMs()) 只在 EditorCanvas 的 rAF 循环里做,
  而 EditorCanvas 仅 edit 页签挂载; 其他页签里 currentTime 冻结, 时间轴虽有自有 rAF 重绘但读的是旧值
  (positionMs 内的 hitsound 排程/滑条循环音在这些页签同样不走)。
- 实现: 全页签常驻的 TopTimeline rAF 循环开头兜底推进 — 每帧 store.tickClock() (暂停中相位跟踪,
  与 EditorCanvas 一致) + 播放中 store.currentTime = store.positionMs() + 播完自停;
  edit 页签与 EditorCanvas 双泵推进同值, 幂等无害 (排程器/循环音均为游标式, 二次调用自然跳过)。
- 验证: verifier/v152 (check.mjs 12 项源码接线断言: 泵存在/播完自停/时间轴全页签常驻/EditorCanvas 原泵保留)。
- 回归: `npx tsc -b --force` + v1-v151 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v153 — 快捷键 V: 跳转到最后一个物件的时间位置
- 需求: 按 V 跳转到最后一个物件的时间位置。
- 实现 (App.tsx 键盘处理, 无修饰键块内, 与 Q/W/E/R/J/K 同块): `store.seek(Math.max(...bm.hitObjects.map(o => o.time)))`
  (取最大 time, 不假定 hitObjects 有序); 无谱面/无物件不动作; 输入框聚焦与曲库/皮肤面板打开时守卫不触发 (既有);
  右栏快捷键帮助列表补 "V 跳到最后一个物件" 条目。
- 验证: verifier/v153 (check.mjs 6 项源码接线断言)。
- 回归: `npx tsc -b --force` + v1-v152 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v154 — 点击重叠物件优先选中离当前时间最近者
- 需求: 点击重叠的物件时, 优先选中离当前时间最近的物件。
- 根因: EditorCanvas hitTest 倒序遍历返回首个命中 — 重叠时恒选"数组靠后 (= 绘制上层)"的物件, 与当前时间无关。
- 实现: 新增纯函数 src/osu/hitPick.ts pickTimeNearestHit(hits, currentTime) — |time - currentTime| 最小者胜,
  时间差相同取数组靠后者 (上层, 与旧同刻堆叠行为一致); hitTest 改为正序收集全部命中后走挑选,
  命中几何 (滑条路径点 r / 转盘中心 170 / 单点 r*1.1) 与可见性过滤 (isVisibleAt) 不变。
- 验证: verifier/v154 (tests.ts 7 项纯函数断言: 空/单命中/近者优先/等距取上层/同刻堆叠/三重叠;
  check.mjs 11 项源码接线断言)。
- 回归: `npx tsc -b --force` + v1-v153 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v155**: 下方时间轴重构为 osu!stable 样式 + 书签。红/绿线=全高 timing 竖线; 蓝线=[Editor] Bookmarks (parser 解析/序列化条件写出, Ctrl+B 当前位置添加, Ctrl+Shift+B 删除 500ms 阈值内最近书签, store.addBookmark/removeBookmarkNear 带 undo); kiai 绿线区间橙色填充; 黄线=PreviewTime; 物件粉线改粉点 (arc); 左侧新增当前时间+百分比块 (data-bottom-time), 原右侧时间 span 删除。tests.ts 4 组 Bookmarks 解析/序列化 round-trip 纯函数测试 + check.mjs 源码断言。
- **v156**: 原生顶层 Timing 菜单 (仿 osu!stable, 无死菜单项全接线)。节拍类型 radio (2/4~7/4, 勾选当前生效红线拍号)、节拍器 checkbox (store.metronome + tickMetronome lookahead 250ms, 首拍 hitwhistle 全量/其余 hitnormal 七成, 走 hitsound 总线计并发)、添加红线 Ctrl+P / 绿线 Ctrl+Shift+P、重置当前区间、删除Timing区间 Ctrl+I、重新对齐当前区间 (snapTimeToRedBeat 按 beatSnap)、Timing设置 F6 (→timing 页签)、全部重新对齐、整体平移所有物件时间 (模块级 ShiftAllDialog, 见 v150 教训)、重新计算滑条长度 (resnapSliderLength)、删除所有Timing区间、设为预览点。渲染进程经 timing-menu-state 上报勾选状态 (值变化才发)。tests.ts 测 activePointAt/snapTimeToRedBeat/metronomeBeats + check.mjs 断言 bridge/preload/main/路由全链。**适配**: v101 出声点计数 2→3 (节拍器新增 ensureHitBus+trackVoice 一处)。
- **v157**: timing 窗口 All/红线/绿线页签过滤 (i 保持全局索引, updateTp/滚动定位不受影响) + 绿线行首 checkbox 多选 (与上时间轴药丸选区共享 store.selectedGreenLines) + 批量编辑栏 (SV/音效集/序号/音量/kiai 即时应用到所有选中线, 一次 undo) + 删除所选。store 新增 toggleGreenLineSelected/updateGreenLinesAt。check.mjs 纯源码断言。
- 回归: `npx tsc -b --force` + v1-v157 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v158**: 下方时间轴进一步对齐 osu!stable — 新增每拍节拍刻度 (底部短刻度, 小节首拍按 meter 加长加亮, 绘制于 kiai 橙区之上/timing 线之下), 移除原 5 秒刻度与数字标签; 播放头改白色 2px 竖线并去掉粉色已过区域填充; 物件粉点加亮至 0.9/半径 3。新增 ↑/↓ 跳到前/后一条书签 (App.tsx, Ctrl+↑/↓ 的选区逐 px 移动不受影响), 快捷键帮助补条目。**适配**: v155 粉点透明度断言 0.7→0.9。
- 回归: `npx tsc -b --force` + v1-v158 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v159**: 下方时间轴 stable 布局精调 — 新增水平中线 (全宽 1px); 物件粉点半径 1 且落在中线上; 红/绿 timing 线只画上半 (0~mid); 书签蓝线只画下半 (mid~height); 预览点黄线全高; kiai 橙区改半高 (上半, 不再占满)。**适配**: v158 粉点半径断言 3→1 (落中线), 节拍刻度层序断言针串随注释改名更新。
- 回归: `npx tsc -b --force` + v1-v159 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v160**: 滑条长度始终 ≤ 末控制点位置 (几何全长), 对齐 lazer 编辑器规则 (本地源码): SliderPlacementBlueprint.updateSlider / SliderPathExtensions.SnapTo — ExpectedDistance = FindSnappedDistance(Path.CalculatedDistance), 吸附源即几何全长; ComposerDistanceSnapProvider.FindSnappedDistance 超 1ms 行程退一格 (GetBeatLengthAtTime = beatLength/divisor, 与本工程 tick 回退等价)。改动: ① snapSliderLength 末尾硬钳 — 1ms 容差内保留 tick 数意图但返回值 floor 到几何全长 (round 会回超); ② placementLength 锁定间距分支原 Math.round 直接向上入 (可超几何近半拍, 触发 v148 末端切线延长), 现超 1ms 退一拍 + min(..., geoCap=floor(geo)); 非锁定分支同样 min(..., geoCap); 20px 下限让位于几何钳制 (几何 <20 时取几何)。渲染端 v148 末端切线延长保留 (lazer calculateLength 对旧谱面 pixelLength>path 的 stable 兼容, 末两点重合不延长)。**适配**: v26 (174.9→174, 下限 tick 超几何改钳几何), v82/v83/v95 (锁定 160→退一拍 100, 长度 0→1px, 源码断言随新写法), v117 (边缘提示文案被并行任务更新, 断言跟随)。
- 回归: `npx tsc -b --force` + v1-v160 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v161**: 下方时间轴微调 — 红/绿/蓝/黄线统一 1px (原 2px); kiai 橙区垂直居中于中线 (y=mid/2 高=mid, 中心恰在中线上)。白色播放头 2px、中线 1px 不动。**适配**: v155 黄线断言 2→1px; v159 红/绿/蓝/黄线宽断言 2→1px + kiai 位置断言 0→mid/2。
- 回归: `npx tsc -b --force` + v1-v161 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v162**: 上方时间轴同刻物件按文件顺序从下往上堆叠 (level 0 = 文件靠前 = 最下)。timelineHit.ts 新增纯函数 stackInfo (按 time 分组计数) / stackLayout (count>1 时半径随件数缩小 — 2 件 23/3 件 18/下限 4, 层距 ≤10px, 最下贴行底); timelineMarkerHit/timelineBarHit 加可选 py+geom 参数 — geom 仅对堆叠件返回 {y,rad} 走 2D 命中, 非堆叠 undefined 保持旧 x-only/全行 y 行为 (向后兼容, 旧 7 参调用不变)。渲染 drawTimelineObject 按堆叠 y/rad; 命中 4 处 (markerHit/滑条尾端/barHit x3 单击兜底+mousedown+右键) 全部跟随堆叠位置。**适配**: v50/v79 (阈值断言改按件半径 or+3, markerHit 调用签名), v83/v127 (drawTimelineObject 参数 cy,RAD→lay.yOf/lay.rad), v142 (markerHit 调用签名)。
- 回归: `npx tsc -b --force` + v1-v162 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v163**: 左侧栏"网格中心"下方新增「▣ 限制物件在游玩区内」开关 (data-grid-input="limit-playfield"), 默认开启 = 既有行为。store.limitToPlayfield + setLimitToPlayfield; snapToGrid 加可选第 6 参 clampToPlayfield (默认 true 保持旧行为, false 时跳过 PW/PH 钳制)。EditorCanvas 四处接线: ① gridSnapAt 传开关 (网格吸附随之放开); ② 放置锁定间距分支关闭后不钳制; ③ 拖动钳制 x/y 随开关; ④ 放置预览门控 inside || !limitToPlayfield (关闭后区外也显示幻影/预览)。tests.ts: snapToGrid 默认钳制/不钳制/区内不变/none 原样 共 8 断言。**适配**: v145 (放置预览区外置空断言改 (inside || !limitToPlayfield))。
- 回归: `npx tsc -b --force` + v1-v163 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v164**: 修复曲库窗口在搜索框内按下鼠标拖选文本、移出窗口松开时误关闭。根因: 遮罩裸用 onClick={onClose}, mousedown 在输入框/mouseup 在遮罩时 click 事件落到共同祖先(遮罩)触发关闭。改为 backdropDownRef 记录 mousedown 落点, mouseup 时要求"按下+松开都在遮罩本体"(e.target === e.currentTarget)才关闭, 反向拖动(遮罩按下/窗内松开)同样不关。✕ 按钮关闭不受影响。纯源码断言 (无纯函数改动)。
- 回归: `npx tsc -b --force` + v1-v164 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v165**: 批量复制窗口打开且旋转锚点勾选「自定义」时, 画布上的自定义锚点标记始终显示 — 点击他处取消选中不再消失。EditorCanvas originMarkerVisible 条件放宽为 `自定义模式 && (有选区 || conversionDialog === 'duplicate')`; 绘制与命中拖拽共用该函数, 无选区时锚点仍可拖动 (回写 store.customOrigin 供弹窗使用)。普通旋转的自定义锚点 (无窗口时) 仍需选区, 旧行为不变。纯源码断言 (无纯函数改动)。
- 回归: `npx tsc -b --force` + v1-v165 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v166**: 批量复制弹窗与左侧栏变换(选区)原点数据分离。store 新增 dupOriginMode (默认 selection) / dupCustomOrigin (默认游玩区中心) / setDupOriginMode / setDupCustomOrigin (取整) / currentDupOrigin(); DuplicateDialog 三模式 radio 与锚点坐标输入改读写 dup 套, computeDuplicate 原点随之; EditorCanvas originMarkerVisible 改为弹窗打开时看 dupOriginMode==='custom' (v165 的"取消选中不消失"语义保留), 新增 activeCustomOrigin() 路由 (弹窗打开 = dupCustomOrigin), 标记绘制/命中/拖拽写入全部走它, 拖拽经 setO 路由写 dup/普通原点。Inspector 仍用自己的 originMode/customOrigin, 互不影响。**适配**: v34 (命中改 activeCustomOrigin), v65 (弹窗断言改 dup 套), v91 (拖拽改 setO 路由), v165 (originMarkerVisible 新三元)。
- 回归: `npx tsc -b --force` + v1-v166 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v167**: 移植 lazer (Version 20260706) osu!standard 星数计算, 游玩区左下角谱面信息结尾追加 `· ★x.xx`。新模块 `src/osu/starRating.ts` (入口, 对应 OsuDifficultyCalculator.cs CreateDifficultyAttributes 主流程) + `src/osu/starrating/`: diffUtils.ts (DiffUtils.cs), preprocessing.ts (OsuDifficultyHitObject.cs / DifficultyHitObject.cs / SliderEventGenerator.cs / Slider.cs 的 Velocity/TickDistance/nested 生成), evaluators.ts (SnapAim/Agility/FlowAim/Speed/Rhythm/Reading Evaluator), skills.ts (Aim=VariableLengthStrainSkill, Speed/Reading=HarmonicSkill)。无 mod 简化 (clockRate=1): 不算 Flashlight (flashlightRating=0, SumCognitionDifficulty(reading,0)=reading), 不算 LegacyScoreSimulator 相关 attributes; aim/speed/reading Rating、CountTopWeighted*、GetDifficultSliders 等中间量按源码全算并导出 computeStarRatingAttributes 供对账。复用工程 sliderVelocityAt (与 lazer 100*sm/GetPrecisionAdjustedBeatLength 同公式; 差异: lazer 钳 SV 到 [0.1,10] 且经 float 精度调整, 工程未钳制, 常规谱面无差异) 与 stacking.ts computeStackOffsets (= lazer StackedPosition) 及 sliderPath 缓存。显示: store 新增 starRating/setStarRating (emitSelection, UI 状态不入 undo); App.tsx 以 getDataVersion() 驱动 useEffect + setTimeout 200ms 防抖异步重算 (clearTimeout 清理), 算完前显示上次结果。测试不变量: 空谱面=0, 单圆圈=0 (lazer 首个物件不产生难度物件对), 双圆圈小正值 (0.01~0.5), 同节奏远跳>近跳, 滑条/折返/转盘无 NaN, 200 物件 200bpm 密集谱面∈[1.5,8] (实测 4.88), 同排布 BPM 翻倍星数>1.3x (实测 2.79→4.91)。
- 回归: `npx tsc -b --force` + v1-v167 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v168**: 显示设置新增「背景图亮度」数值滑条 (0-100%, 默认 35 = 旧固定 globalAlpha 0.35, 默认表现与之前完全一致)。displaySettings.ts: DisplaySettings 加 bgBrightness (读取/写入均钳制 0-100 取整), 新增 BoolDisplayKey 类型 (布尔开关键) + setDisplayNumber; store.setDisplayNumber 转发 + emitSelection; DisplayPanel 开关行下方加滑条行 (样式仿 VolumePanel); EditorCanvas 背景渲染 alpha = bgBrightness/100 (旧 0.35 移除)。**适配**: v132 (setDisplayFlag 签名 keyof DisplaySettings → BoolDisplayKey)。
- 回归: `npx tsc -b --force` + v1-v168 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v169**: 游玩区左下角谱面信息拆成两段: 上段 = `CSx ARy · N 物件 · ★s.ss` (whitespace-nowrap, 避免长曲名/难度名把统计/星数顶出视野), 下段 = 艺术家-歌曲名[难度名] 保留原 bottom-2 left-2 位置, [⚪ 未保存] 指示器与 [已保存] 反馈仍在名称前 (data-dirty-indicator/data-save-message 不变), 容器 flex flex-col gap-1 + max-w-[36rem] 截断上限保留。**适配**: v110/v111 (bottom-2 left-2 单行断言 → 两段容器)。
- 回归: `npx tsc -b --force` + v1-v169 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v170**: 修复皮肤 skin.ini [Fonts] HitCirclePrefix 被忽略导致的圈内数字不显示 (Saraune Leaves: HitCirclePrefix=blank, default-N.png 是 1x1 透明占位, 真实数字在 blank-N@2x.png)。skin.ts 新增 parseSkinIniFonts (段边界到下一 [Section], 键大小写不敏感, 非法值 null); applySkinFromDir 数字加载改为 前缀→default-N 回退链 (loadOne 并入), Skin 加 hitCircleOverlap 字段; renderer drawNumber 支持 HitCircleOverlap 字距 (步进 = 字宽 - overlap, ini 1x 逻辑像素, @2x 按 ScaleAdjust 折算), 未定义时保持旧 33/35 字距。
- 回归: `npx tsc -b --force` + v1-v170 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v171**: 重叠命中时已选物件优先 — 拖动/右键已选中物件不再被 v154"离当前时间最近"逻辑重选到重叠的未选中物件。hitTest 收集全部命中后先筛已选子集 (selHits), 非空则在已选子集内挑时间最近, 空则维持 v154 全命中时间最近; mousedown (拖动/选中) 与右键删除两处调用点共用, 一处修复全生效。**适配**: v154 (返回值断言改已选优先版)。
- 回归: `npx tsc -b --force` + v1-v171 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v172**: 皮肤窗口 (SkinListPanel) 打开时滚动到当前选中皮肤并尽量居中。当前行加 data-skin-current 标记, 列表容器挂 listRef, skins/current 加载完成后 querySelector + scrollIntoView({block:'center'}) (列表太短或行贴边时自动贴边, 不会过卷)。纯源码断言 (无纯函数改动)。
- 回归: `npx tsc -b --force` + v1-v172 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v173**: 修复"数字即圈"皮肤圈内数字/圈显示过小 (a(No Number): default-N = 160x160 整圈贴图, hitcircle/overlay = 1x1 占位, 旧逻辑把所有数字压到固定 52/128 盒子高)。对齐 lazer LegacySpriteText (FontUsage size=1 + glyph scale=1/ScaleAdjust = 贴图自然尺寸): drawNumber 签名改收 128 盒子 (box=2r), 每字形高 = box × 贴图逻辑高/128, 宽按宽高比, 各自垂直居中; 经典 35x52 数字结果与旧固定高度完全相同, HitCircleOverlap 分支保留 (overlap 换算盒子单位)。两处调用点 (单点/滑条头) 同改。**适配**: v18 (52/128 断言改固有尺寸公式), v48 (box 变量检查限定 drawFollowPoints 函数体)。
- 回归: `npx tsc -b --force` + v1-v173 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v174**: 圈内数字补上 stable/lazer 的 0.8x 统一缩放 — v173 只移植了 LegacySpriteText 的自然尺寸, 漏了 OsuLegacySkinTransformer.HitCircleText 的 `hitcircle_text_scale = 0.8f` (注释原话: stable applies a blanket 0.8x scale to hitcircle fonts)。修正后: "数字即圈"皮肤 (default-N = 160x160) 160×0.8 = 128 正好一圈大小, 与 stable/lazer 一致; overlap 字距同样乘 0.8。lazer 另有 MaxSizePerGlyph=OBJECT_DIMENSIONS*2/0.8=320 的超大字形裁剪, 极端情况未实现 (已注释留档)。**适配**: v173 (heights 断言补 × TEXT_SCALE)。
- 回归: `npx tsc -b --force` + v1-v174 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v175**: 滑条球 (sliderb) 保持贴图固有宽高比 + 沿路径切线旋转 — 皮肤 "kongehund mapping 2.0" 的 sliderb@2x.png 是 1500x236 宽幅技巧贴图 (品红圆环 + 贯穿横线, 模拟 stable 球随路径旋转的轨迹线效果), 旧代码压进方形盒子 → 球环被拉成竖椭圆。修正: 新增 drawSpriteRect (带旋转矩形绘制), 球宽取 skinSpriteWidth 登记固有宽度、球高取贴图实际高度 / ScaleAdjust, 高 >384 时等比缩小 (lazer MAX_FOLLOW_CIRCLE_AREA_SIZE = OBJECT_DIMENSIONS*3, lazer 为居中裁剪此处从简), 旋转角取球位置前后 ±1.5px 的路径切线。lazer 出处: LegacySliderBall.cs (AutoSize = 贴图逻辑尺寸, 父级带 Rotation, 注释 "undo rotation on layers which should not be rotated" 证明球随方向旋转)。**适配**: v131 (sbW 宽度 cap 断言 → natW/natH 分开 + drawSpriteRect 断言, 固有宽度与 384 上限语义保留)。
- 回归: `npx tsc -b --force` + v1-v175 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v176**: 修复 v175 回归 — 滑条球对几乎所有皮肤偏大一圈。原因: v175 改按固有宽高比绘制时丢掉了 v131 `size*(sbW/128)` 中的 `size/128` CS 缩放因子, 球不再随物件缩放。lazer 出处: DrawableSliderBall.cs — ball (SkinnableDrawable) 无 RelativeSizeAxes 保持贴图固有逻辑尺寸, 但整体位于 DrawableSlider 内随 HitObject.Scale (= CS 缩放) 缩放。修正: drawSpriteRect 宽/高均乘 csK = size/128。v175 的宽高比/切线旋转/384 上限语义不变。**适配**: v175、v131 (drawSpriteRect 调用签名断言补 csK)。
- 回归: `npx tsc -b --force` + v1-v176 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v177**: spinner 转盘转速对齐 osu!lazer — v125 把 ambient 误作恒定 12.5°/s 且完全没有主动旋转, 转盘看起来几乎静止。lazer 实际有两层旋转: ① ambient (DefaultSpinnerDisc.cs updateStateTransforms): 从 preempt/2 前起, 在 (preempt+duration) 内共转 25*duration/2000 度; ② 转盘期间主动旋转 = RotationTracker 输入驱动, autoplay 下为 0.05 rad/ms ≈ 477.46 SPM (OsuAutoGenerator.cs 注释 "0.05 rad/ms, or ~477 RPM, as per stable")。编辑器无输入, 转盘期间按 0.05 rad/ms 模拟, 结束后保持最终角度。spinnerAmbientRotation 加 durationMs 参 (ambient 速率与 clamp 都依赖 duration)。**适配**: v125 (check.mjs 签名/速率/调用处断言, tests.ts ambient 断言)。
- 回归: `npx tsc -b --force` + v1-v177 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v178**: 滑条表现对齐 osu!lazer 两处 — ① 滑条头被点击后头圈消失: 编辑器按 autoplay 于 dt=0 命中, 头圈/overlay/数字经 sliderHeadHitState 门控 (lazer DrawableHitCircle.UpdateHitStateTransforms: 无打击动画 FadeOut(60ms); 开「打击动画」时同单点 240ms 放大 1.4x 爆炸淡出; 关「note点击特效」立即消失)。② slider tick 不再一次性全显示: sliderTickState 渐进出现 (lazer DrawableSliderTick + DrawableOsuHitObject.InitialLifetimeOffset=TimePreempt — 各自在 自身时间-preempt 出现, FadeIn(ANIM_DURATION=150ms) + ScaleTo(0.5→1, 600ms, OutElasticHalf)); 球经过后 150ms 淡出为既有语义保留。outElasticHalf 公式逐字取自 osu-framework DefaultEasingFunction.cs (elastic_const=2π/0.3, const2=0.075)。**适配**: v150 (尾部 cw→ecw, 头 cw 含 hs.scale)、v173 (drawNumber 第二调用点 r*2→size*hs.scale)。
- 回归: `npx tsc -b --force` + v1-v178 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v179**: 滚轮 seek 修复 — ① 游玩区滚轮原被 `if (!store.playing)` 屏蔽, 播放中无法滚轮改时间, 已解除; ② 三处滚轮 (游玩区/上时间轴/底部时间轴) 统一走 seekByBeats (v45 移植的 lazer EditorClock.seek 语义: 向前/后跳一个 1/beatSnap 网格点, 处理红线边界), 替换掉上时间轴不吸附的 ±step (播放中连续时间落点在网格外) 与底部时间轴固定 len/40 步进 (与细分无关)。Ctrl+滚轮缩放 TimelineZoom 保留。seekByBeats 行为由 v45 测试覆盖, v179 仅做接线断言。
- 回归: `npx tsc -b --force` + v1-v179 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。
- **v180**: 转盘放置逻辑对齐 osu!lazer SpinnerPlacementBlueprint — 旧实现左键直接放置且终点固定 +4 拍; lazer 为两段式: 左键提交起点 (BeginPlacement commitStart, 吸附当前细分网格) → 放置中终点实时跟随编辑器当前时间 (updateEndTimeFromCurrent: EndTime = max(StartTime + 起点处一拍, SnapTime(当前时间)), 滚动时间轴/播放即拉长) → 右键完成 (EndPlacement); 放置中左键无效, 预览 SpinnerPiece alpha 0.5。实现: store.pendingSpinner (起点 ms, null=未放置); sliderPath.spinnerPlacementEnd 纯函数; renderer.drawPendingSpinner (alpha 0.5 复用 drawSpinner); EditorCanvas 左键/右键分支 + 渲染预览; App 工具切换(快捷键+按钮)/Esc 取消放置。
- 回归: `npx tsc -b --force` + v1-v180 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v181 界面 emoji 图标 → lucide-react
- App.tsx / DraggableDialog / FirstRunWizard / PatternPanel / SkinListPanel / SkinPicker / SongLibrary / Timelines / TimingPanel / UnsavedDialog / Inspector 共 11 文件: 🔊👁📁🎨📏🔒🔓◎▣⊞🧲⚙📦📈↩↪★✕✓🎵⚠⏮▶⏸⏹⏭↺↻⇋⇅ 全部换成 lucide 组件; ⚪脏标记 → CSS 圆点 span; 帮助文本 ↑/↓ 键盘提示保留。
- 新增 AGENTS.md: 界面图标一律 lucide-react, 禁用 emoji/Unicode 符号图标。
- check.mjs: 扫 src 全库无 emoji/符号图标残留 (剥注释, 白名单文本箭头) + 各文件 lucide 接入断言 + AGENTS.md 规范断言。
- 适配旧断言: v15 (🎨皮肤→Palette) / v90 (🧲⚙→Magnet/Settings2) / v97 (⊞→Grid3x3) / v108 (📁🎨↩↪◎→组件名) / v109 (◎→Crosshair) / v124 (⚪→CSS圆点) / v151 (⊞锚点→Grid3x3) / v164 (✕→X) / v167 (★→Star) / v169 (星数锚点→toFixed(2))。
- 回归: `npx tsc -b --force` + v1-v181 全部 check 全绿 (v60 除外 — 另一并行任务处理中, 见 v113 条目)。

## v182 帧率适配显示器刷新率
- electron/main.cjs: `app.commandLine.appendSwitch("disable-frame-rate-limit")` (app ready 前) — 解除 Chromium 默认 60fps 帧率上限, rAF 按显示器 vsync 触发 (144Hz/165Hz 不再锁 60)。渲染循环本来就是 rAF 驱动, 无需改渲染代码。
- check.mjs: 断言开关存在且在 whenReady 前 / 未 disableHardwareAcceleration / 渲染循环为 rAF。
- 回归: v1-v182 全绿 (v60 除外)。

## v183 缩圈命中贴边渐隐 (对齐 osu!stable)
- src/osu/renderer.ts drawApproach 加 pinAfterHit 参数: 「打击动画」关 (= stable 编辑器暂留模式, 点击特效开) 时, 单点命中后缩圈不再消失, 固定贴在圈边 (最终大小 = 2r 盒子), 随本体按 HIT_LINGER 800ms 整体渐隐 (透明度继承 caller globalAlpha); 打击动画开 / 点击特效关 / 滑条维持 lazer 行为 (命中即消失)。
- 回归: `npx tsc -b --force` + v1-v183 全绿 (v60 除外)。

## v184 谱面信息移到页签栏 (song setup 左侧居中)
- src/App.tsx: 游玩区左下角的两段谱面信息移到页签栏 — compose/timing 页签后接一个 flex-1 居中容器, 其右为 song setup 页签 (单独渲染), 再右为音量/显示设置; 无谱面时 flex-1 占位保持右侧按钮靠右。两个 Label: 左 = 名称 (艺术家-歌曲名[难度名], max-w-28rem 截断, 未保存指示器/保存反馈随行), 右 = 数据 (CS/AR/物件数/★星数)。data-dirty-indicator / data-save-message 属性不变。
- 适配旧断言: v28 (song setup 锚点 → setTab('setup')) / v81 (max-w-36rem → 28rem) / v110 / v111 (左下角 → 页签栏容器与锚点) / v124 (pill 截取范围) / v169 (两段 → 名称左/数据右, 顺序断言反转)。
- 回归: `npx tsc -b --force` + v1-v184 全绿 (v60 除外)。

## v185 自动备份谱面
- server/backupCore.mjs (新, ESM 纯逻辑): 备份文件夹 = `艺术家_歌曲名` (非法字符剔除, 兜底 Unknown Artist/Title); 备份文件 = 原谱面文件名(去 .osu) + `_YYYYMMDD_HHmmss.osu`; performBackup: 内容与上次备份相同 → 不新建, 把上次备份重命名为最新时间 (同秒重名跳过 rename); 不同谱面独立文件夹。
- electron/main.cjs: BACKUP_ROOT = exe 同目录/backup_beatmaps (isPackaged; dev 回退 app/backup_beatmaps); IPC `backup-beatmap` / `open-backup-folder` (shell.openPath, 无备份时报"尚无备份"); 文件菜单新增「查看备份」→ menu-cmd `open-backups`; main() 动态 import backupCore。
- electron/preload.cjs + src/osu/electronBridge.ts: 暴露 backupBeatmap / openBackupFolder, ElectronMenuCommand 加 open-backups。
- src/osu/store.ts: backupNow(trigger, content?) — 仅 Electron; save() 成功后 `void this.backupNow('save', r.text)`; openBackupFolder()。失败静默不打断编辑。
- src/App.tsx: setInterval 10 分钟 `store.backupNow('auto')`; 菜单命令 open-backups → store.openBackupFolder()。
- .gitignore: backup_beatmaps/。
- check.mjs: backupCore 真临时目录单测 (created/renamed/同秒/内容变化/独立文件夹) + 全链路接线断言。
- 回归: `npx tsc -b --force` + node --check main/preload + v1-v185 全绿 (v60 除外)。

## v186 song setup 移到谱面信息左边
- src/App.tsx: 页签栏顺序改为 compose / timing / song setup → 谱面信息容器 (flex-1 居中) → 音量/显示设置; song setup 与 compose/timing 重新并排, 谱面信息在其右侧居中。
- 适配旧断言: v184 (顺序反转 + 截取边界) / v111 (左右关系断言) / v124 (pill 截取上界改 data-volume-panel-btn)。
- 回归: `npx tsc -b --force` + v1-v186 全绿 (v60 除外)。

## v187 撤销 v182 帧率开关 (帧率暴跌修复)
- electron/main.cjs: 移除 `disable-frame-rate-limit` — 实测部分机器上该开关让 Chromium 合成器非节流连发, rAF 每秒数百次触发全量 React 重渲染, CPU 打满界面卡顿。原生 rAF 本身跟随显示器 vsync (高刷屏自动高帧率), 无需开关。
- verifier/v182/check.mjs 改写为撤销断言 (开关调用不存在 / rAF 循环确认)。
- 回归: v1-v187 全绿 (v60 除外)。

## v188 滑条"头尾异色"定位 + 时间轴 ±2ms 堆叠 + 转盘放置幻影
- 定位结论: 游玩区"粉色滑条头+蓝色滑条尾"不是染色 bug — 谱面 7157 粉圈与 7158 蓝滑条同坐标 (188,17)、相差 1ms (Aspire 式叠放), 游玩区按 stable/lazer 规则早物件画在上层, 粉圈盖住蓝滑条头; 上方时间轴按文件序画, 蓝滑条头反而盖住粉圈, 两处都"正确"但表现不一致。
- src/osu/timelineHit.ts: stackInfo 同刻判定从精确相等放宽为排序后相邻 ≤2ms 链式归组 (STACK_EPS=2), 组内 level 仍按文件顺序 — 1ms 偏移的叠放对现在在时间轴上也上下堆叠可辨认, 命中几何同步跟随 (stackGeomOf 不变)。
- src/components/Timelines.tsx: 放置转盘时上方时间轴画虚线幻影连体条 (tool='spinner' && pendingSpinner!==null, 终点 = spinnerPlacementEnd 落盘规则, 与滑条幻影同款 drawTimelineObject)。
- 适配: verifier/v162/check.mjs 旧断言 `counts.get(o.time)` → `STACK_EPS = 2` (纯函数行为不变)。
- 回归: v1-v188 全绿 (v60 除外)。

## v189 时间轴堆叠/绘制序修订 (撤销 v188 的 ±2ms)
- src/osu/timelineHit.ts: stackInfo 恢复精确 0ms 同刻分组 (撤销 v188 的 STACK_EPS=2 链式归组); stackLayout 堆叠 ≥2 件不再缩小半径 (rad 恒为 rad0, 仅压缩层距, 仍不出行界)。
- src/components/Timelines.tsx: 物件按时间倒序绘制 (晚物件先画, 早物件压上层, 与游玩区/stable 一致) — Aspire 式 1ms 偏移叠放中早物件不再被晚物件头圆盖住; 同刻组内稳定排序保持文件顺序。
- 适配: v162/tests.ts stackLayout 数值更新 (不缩半径后的 rad/yOf), v162/check.mjs 恢复 counts.get 断言; v188 堆叠相关断言改为"精确同刻"语义 (转盘幻影断言保留)。
- 目测: 自建谱面 (2000ms 粉圈 + 2001ms 蓝滑条同坐标 / 5000ms 三件同刻) — 粉圈压蓝滑条头上层; 同刻三件 rad=24 不缩小。
- 回归: v1-v189 全绿 (v60 除外)。

## v190 粉药丸 (音量胶囊) 全收缩成点修复
- 原因: v189 物件改倒序绘制后 samplePills 按 x 降序收集, pillLayout 依赖升序输入, 除首个外全部误判重叠 → 稀疏物件也只显示圆点。
- src/components/Timelines.tsx: 药丸在 pillLayout 前按 x 升序排序 (物件倒序绘制保持不变)。
- 回归: v1-v190 全绿 (v60 除外)。

## v191 工具按钮加 Lucide 图标
- src/App.tsx: 选择/单点/滑条/转盘 4 按钮文本前分别加 MousePointer2/Circle/Spline/Disc 图标 (遵循 AGENTS.md 禁用 emoji 图标规范)。
- 回归: v1-v191 全绿 (v60 除外)。

## v192 快捷键镜像/旋转围绕游玩区中心
- src/App.tsx: Ctrl+,/. 旋转90° 与 Ctrl+H/J 水平/垂直镜像 4 个快捷键改传 'playfield' 原点 (256,192), 对齐 osu!stable; Inspector 面板按钮仍用界面所选原点 (选区/游玩区/自定义)。帮助文本与 Inspector 提示同步更新。
- 适配: verifier/v17/check.mjs、verifier/v75/check.mjs 快捷键断言更新为带 'playfield' 参数。
- 回归: v1-v192 全绿 (v60 除外)。

## v193 滚轮 seek 对齐 lazer (播放中滚动卡顿修复)
- 参考 lazer: Editor.OnScroll (Editor.cs:740) 刻度累积 + Editor.cs:1254 seek 播放分支 (amount = divisor × BPM/120) + EditorClock.seek (EditorClock.cs:99, 播放中 ×(1+250/(int)BeatLength), snapped=false, 立即硬 seek) + TrackBass.Seek (不 stop/start, 直接 ChannelSetPosition)。
- src/osu/seekSnapping.ts: 新增 wheelSteps (增量累积到 120px 一刻度才触发, 反向折返, deltaMode 归一 — 触摸板精密滚动不再每事件都 seek) 与 playingWheelStepMs (播放中步长 = BeatLength × BPM/120 × (1+250/(int)BeatLength), 墙钟基准 500ms, 不吸附)。
- src/osu/store.ts: 新增 wheelSeek (三处滚轮入口共享累积器; 暂停仍走 seekByBeats 吸附) 与 seekWhilePlaying (播放中不 pause/play: 即时重建源 4ms 锚定, 音乐总线 ~8ms 淡出淡入防咔哒, hitsound voices 不动, tempo 节点走 schedule 重定位)。
- 三处 onWheel (EditorCanvas/上时间轴/下时间轴) 收敛到 store.wheelSeek; 上时间轴 Ctrl+滚轮缩放保留。
- 适配: verifier/v179/check.mjs 滚轮断言改为 wheelSeek 入口 (暂停网格吸附语义不变, 断言 wheelSeek 内部仍走 seekByBeats)。
- 回归: v1-v193 全绿 (v60 除外)。

## v194 参考 Bpm-Measurer 优化频谱显示
- 参考 本机 Bpm-Measurer 项目 (components/Visualizer.tsx + utils/audioUtils.ts): FFT_SIZE=1024、Hann 窗、-80dB 地板、分段色带 黑→紫(0.25)→红(0.5)→黄(0.75)→白(1)。
- src/osu/waveformData.ts: SPECTRO_FRAME 2048→1024 (瞬态时间分辨率 46ms→23ms @44.1k, 鼓点竖纹更锐利; v106 窗口居中保持, scratch/LRU 随之 1024); spectroColor 从 7 锚点 Audition 风 RAMP 改为 Bpm-Measurer 分段线性式 (中高强度更饱满, 旧 RAMP 数组删除)。
- 波形不动: v105 Audition 风绿色填充 + 半透明底是用户指定, 保留 (Bpm-Measurer 波形仅描边且 stride 抽稀, 不如现有实现)。
- 截图对比 (verifier/v194-shot.mjs, 用后已清理): 频谱鼓点竖纹明显更锐利, 整体更亮更饱满; 波形无变化。
- 适配: verifier/v103 (SPECTRO_FRAME 断言 2048→1024; 色带锚点断言改分段式; T7 单调性允许 ≤2 段间回落 — 分段 [0.25,0.5) 内 b 128→0 与 r 128→255 对冲; T9 峰值 bin 容差 2→4 — 1024 帧 binHz 变粗, 低频对数 bin max 池化摊峰); v106 无需改 (getSpectrogramColor 注释措辞误触其 getSpectrogram 删除断言, 注释改写规避)。
- 回归: v1-v194 全绿 (v60 除外)。

## v195 缩圈命中后反弹 (关「打击动画」暂留模式)
- 需求: 关 note 打击动画后, 缩圈缩到圈边不能就此停住, 要以缩小差不多的速度向外反弹一点再停下 (对齐 stable 编辑器观感)。
- src/osu/lifecycle.ts: 新增常量 `APPROACH_BOUNCE = 0.1` (初版 0.2, 用户要求停住 1.1) 与纯函数 `approachBounceScale(dt, preempt)` — 反弹速度 = 缩圈速度 (每 ms 3/preempt 个盒子), 反弹持续 APPROACH_BOUNCE×preempt/3 ms (AR10≈15ms), 之后固定 1.1x; dt<0 clamp 到 1。
- src/osu/renderer.ts: drawApproach 的 pinAfterHit 分支 (v183 暂留贴边) 从固定 `size` 改为 `size × approachBounceScale(dt, preempt)`; 非暂留模式 (打击动画开/点击特效关/滑条) 不变, 命中即消失。
- DisplayPanel.tsx: hitAnimation 描述补「缩圈缩到圈边后向外反弹一点再停住」。
- 目测 (verifier/v195-shot.mjs, 用后已清理): 单物件谱面三帧截图 — 命中前缩圈 1.8x → 反弹半程 → 停住后随本体渐隐 (圈略大于 note 边)。
- 适配: verifier/v183/check.mjs 贴边断言改为 pin = size × approachBounceScale。
- 回归: v1-v195 全绿 (v60 除外)。

## v196 paste 取整 round → floor (粘贴时刻与底部时间戳显示一致)
- 现象: [EX] 谱面把 15186 的绿线复制到显示为 0:55.749 的位置, 新绿线落在 55750 而非 55749。
- 根因: 节拍吸附经红线 1665 (142BPM, 422.535211267606ms/拍) 走 128 拍得 currentTime=55749.507; 底部时间戳 fmt 用 **floor** 显示 (0:55.749), 而 store.paste 用 **Math.round** 取整 → 55750, 显示与落点差 1ms; 且 55749 已有目标绿线时 round 后不等, 覆盖判定 (v102) 失效变成新增错位线。
- 修复 (store.ts paste): 物件 time/endTime 与绿线 time 三条取整路径统一 Math.round → **Math.floor**, 粘贴时刻 == 显示时刻 (WYSIWYG)。
- 安全性: 放置路径仍是 round (snapPlacementTime), round(f) ≥ floor(f) 恒成立 → 同一 currentTime 下放置的物件不会早于粘贴的绿线, timingAt 不会取到前一条 SV (v102/v113 的 SV 取错方向不可能复现); v113 的同刻相等语义 (物件绿线同路径取整) 保持。
- 适配: verifier/v113/check.mjs 取整断言 round → floor (v113/tests.ts 的 paste(10000.4)→10000 两种取整结果相同, 无需改)。
- 验证: verifier/v196 (tests: 55749.507 复现布景粘贴落 55749 且覆盖既有线不新增 / 同刻滑条+绿线 floor 后仍严格相等且 SV=2.0 / round≥floor 恒等; check: 三路径 floor 断言 + fmt floor 前提断言)。
- 回归: v1-v196 全绿 (v60 除外)。

## v197 播放性能优化 (大谱面卡顿: 4299 物件 / 1447 timing 点的 Crystal Gravity [Gravisphere Crisis])
- 诊断: CDP Profiler 采样播放 8:08~8:15 段 7s — 优化前 >20ms 帧占 34.2% (中位 16.7/p95 25ms), 热点: 上时间轴 draw 18.8%、hitObjectDuration+hitObjectEndTime 18% (每帧每滑条 sliderVelocityAt 全表双线性扫 1447 点)、canvas 原生 arc/fill/fillRect ~19%。
- 修复 ① lifecycle.ts: 新增滑条时长**帧级 memo** — `sliderDurationMemo(points, mult, o)`: 键=物件引用 (校验 time/length/slides), timing 内容指纹 (长度+逐点 time/beatLength 折叠) 失效; `beginLifecycleFrame()` 由 store.tickClock 在每帧渲染前调用推进帧号, 指纹每帧最多算一次 (任何 timing/物件修改都会触发重绘=新帧, 不会读陈旧值)。hitObjectDuration 与 renderer.objectEndAt 都改走 memo (objectEndAt 语义不变: 内部同公式)。
- 修复 ② Timelines.tsx 上时间轴物件循环: drawList 本就按时间升序 (parser/store 全程维护), 改倒序索引遍历, 删掉每帧 `[...drawList].sort()` (4299 物件每帧 nlogn 排序+数组分配)。v189 倒序绘制语义不变; 窗口外跳过用 continue 不用 break (长滑条/转盘起点在窗口左外但身体仍可见)。
- 复测同段: >20ms 帧降到 2.1%, 中位 12.5ms / p95 16.7ms; 上时间轴 draw 18.8%→0.7%, 时长计算 18%→1%; 主线程出现 22.6% idle。残余大头是 canvas 原生光栅 (~26%, 真实绘制开销) 与 React dev 模式开销 (打包 prod 更低), 暂不值得继续动。
- 适配: v189/v190 (倒序断言改倒序索引遍历), v69 (objectEndAt 断言改 sliderDurationMemo 路径)。
- 验证: verifier/v197 (tests: memo 值与非 memo 一致/同帧缓存/跨帧 timing 指纹失效/同帧物件 time-length-slides 变化失效/hitObjectDuration+endTime 语义不变; check: 四处接线断言)。
- 回归: v1-v197 全绿 (v60 除外)。

## v198 播放中滚轮 seek 不再补播被滚过区间的 hitsound (用户反馈: 滚轮扫过的物件音效全补响)
- 根因: seekWhilePlaying 里 scheduler.resync() 只跳过未排程的旧事件, 但 lookahead 250ms 内**已 schedule 进 WebAudio** 的 voice 不会被取消 (v193 当时刻意绕开), 每滚一格就爆发一段旧区间音效。
- 修复 (store.ts seekWhilePlaying): resync 前 `stopAllHitVoices()` (drain 全部 voice 并 stop, 含预排程未发声的) — 对齐 lazer seek 期间静音采样的行为; v193 的"不停 voice"断言已反转适配。
- 验证: verifier/v198 (check: seekWhilePlaying 内 stopAllHitVoices 先于 resync + stopAllHitVoices drain 定义)。
- 回归: 全绿 (v60 除外; v193 断言适配)。

## v199 滑条折返箭头画在头/尾圈之下 (用户反馈: reverse arrow 应在 hitcircle 下面)
- renderer.ts drawSlider: 折返箭头绘制段整体移到滑条头圈/尾端圈**之前** (层级对齐 lazer DrawableSliderRepeat 压在圈下); `const size = r * 2` 声明随之上移。sliderRepeatAlpha 显示时机逻辑不变。
- 验证: verifier/v199 (check: 箭头段位置在头圈/尾圈之前 + size 声明先于使用)。
- 回归: 全绿 (v60 除外)。

## v200 暂留模式命中后 hitcircle 本体变白 (用户反馈: 打击动画关的暂留模式下, 原版被击那刻本体变色)
- renderer.ts drawCircle: 暂留条件收敛为局部 `linger = hitExplosion && !hitAnimation`; linger 且 dt>=0 时 hitcircle 染色由 combo 色改 `'#ffffff'` (stable 同款: 已打过的 note 本体变白, 与缩圈贴边渐隐共存); overlay/数字不变; drawApproach 的 pinAfterHit 参数复用同一 linger 变量。
- 适配: v12/v150 (hitcircle 染色变量 color → bodyColor), v183 (pinAfterHit 内联条件 → linger 变量)。
- 验证: verifier/v200 (check: linger 条件 + bodyColor 分支 + drawApproach 复用)。
- 回归: 全绿 (v60 除外)。

## v201 combo 颜色顺序对齐 lazer (用户反馈: combo color 与原版相反)
- 根因: computeCombos 从 0 开始编号且忽略 comboSkip — 但 stable/lazer 的 `ComboIndexWithOffsets` 首物件 = 1 (lazer EditorBeatmapSkin 注释: "the actual effective first combo colour ... is the one with index 1, not 0"), 即原版首个 combo 实际用 [Colours] 下标 1 (Combo2), 本实现整体偏了一位。
- 修复 (renderer.ts computeCombos, 对齐 lazer OsuHitObject.UpdateComboInformation): 返回 { combo, comboWithOffset, index } —
  - combo = ComboIndex (首 combo=1, newCombo +1, 不含跳色位) → 皮肤 combo 色用 (lazer SkinComboColourLookup 用 ComboIndex);
  - comboWithOffset = ComboIndexWithOffsets (newCombo 时 += 1 + comboSkip) → 谱面 [Colours] 用 (lazer LegacyBeatmapSkin.GetComboColour);
  - spinner 永不开始新 combo; 首物件与 spinner 后首个非 spinner 物件强制 new combo; 显示数字 index 语义不变。
- 消费方: renderPlayfield / Timelines 上时间轴按 skinColors 开关分别取 ci.combo / ci.comboWithOffset; 放置预览颜色 = 下一 new combo 索引, 无物件时 = 1。
- 适配: v31 (时间轴染色断言), v44 (预览 combo 期望值 0-based → 1-based, index 不变)。
- 验证: verifier/v201 (tests: 首 combo=1 / comboSkip 只进 WithOffsets / spinner 不开新 combo + spinner 后强制 / 首物件为 spinner 边界; check: 三处消费方断言)。
- 回归: 全绿 (v60 除外)。

## v202 上时间轴 new combo 圆圈去掉加粗描边 (用户反馈: NC 特别加粗边框看着怪)
- Timelines.tsx: newCombo 物件不再用 '#ffffff' + 3.5px 加粗描边 (lazer/stable 时间轴 NC 无特殊粗环, lazer TimelineHitObjectBlueprint 仅按 combo 色填充), 统一为普通 rgba(255,255,255,0.55)/2.5px; 仅选中态保留黄环 4px。
- 验证: verifier/v202 (check: NC 特亮/加粗分支已删, 选中粗环保留)。
- 回归: 全绿 (v60 除外)。

## v203 暂留模式滑条头暂留 (用户反馈: 打击动画关时滑条头被打到不会像一般 note 一样暂留)
- 根因: sliderHeadHitState 暂留分支是 60ms 淡出 (lazer 无打击动画 FadeOut(60)), 而单点在 v147 起是原大小 HIT_LINGER(800ms) 渐隐 — 头圈闪没, 单点暂留, 表现不一致。
- 修复 (renderer.ts): sliderHeadHitState 暂留分支改 `1 - dt/HIT_LINGER` (与单点一致); 暂留命中后 sliderstartcircle 本体同 v200 单点变白 (`headColor`); 打击动画开 (240ms 爆炸) / 点击特效关 (即消失) 分支不变。
- 适配: v178 (60ms 断言 → HIT_LINGER), v150 (sliderstartcircle 染色变量 color → headColor)。
- 验证: verifier/v203 (tests: 暂留 400ms alpha=0.5 不放大 / HIT_LINGER 后消失 / 打击动画开与点击特效关分支不变; check: 接线断言)。
- 回归: 全绿 (v60 除外)。

## v204 slidertick 出现时机对齐 lazer SliderTick (用户反馈: sliderpoint 渐显逻辑与 stable 不一致)
- 查证: lazer `SliderTick.ApplyDefaultsToSelf` — tick 的 TimePreempt **不是**整段 AR preempt, 而是 `(tickTime - spanStart)/2 + offset`, offset = spanIndex>0 ? 200 (注释明说是 stable 的偏移, 避免 repeat 段 tick 出现太晚) : preempt×0.66。之前 v178 实现用整段 preempt, 首段 tick 出现过早 (几乎随滑条淡入全程可见), 与 stable 观感不符。
- 修复: renderer.ts 新增 `sliderTickPreempt(tickTime, spanStart, spanIndex, preempt)` (lazer 公式原样), sliderTickState 签名加 spanStart/spanIndex; hitSounds.ts `SliderTickPoint` 加 `spanIndex` 字段 (排布循环的 s 直接写入, 渲染端 spanStart = o.time + spanIndex*span)。淡入 150ms / 弹入 600ms OutElasticHalf / 球过后 150ms 淡出不变。
- 适配: v178 tests/check (tick 段改新签名, 数值断言改按公式算 showAt)。
- 验证: verifier/v204 (tests: 首段 offset=0.66×preempt / 后续 span offset=200 且 span 开始前出现 / 与旧逻辑差异边界 / 状态机边界; check: 公式 + 接线断言)。
- 回归: 全绿 (v60 除外)。

## v205 上时间轴折返箭头与 note 圆等大 (用户反馈: 折返图标太小)
- Timelines.tsx drawTimelineObject: reversearrow 绘制盒子 rad*1.3 → rad*2 (与头/尾圆直径一致; 游玩区 reversearrow 盒子也是 2r)。
- 适配: v98 (箭头尺寸断言 rad*1.3 → rad*2)。
- 验证: verifier/v205 (check: 尺寸断言 + 旧值已删)。
- 回归: 全绿 (v60 除外)。

## v206 滑条放置: 双击已存在末点 = 置红不结束 (用户反馈: 双击稍快就结束放置而不生成红节点) [已被 v208 取代]
- 根因: mousedown 里 `e.detail === 2` 直接 finishSlider, 且排在末点切红逻辑之前 — 双击末点时第二击 (detail=2) 先把滑条结束了; React onDoubleClick 又会再补一次 finish。
- 修复 (EditorCanvas.tsx):
  - detail===2 分支前置判定: 命中已存在末点 (8px 内) 且该末点**不是**本次双击第一击刚放的 (`lastPushRef` 记 idx+时间, 500ms 内同 idx 视为刚放) → `redAnchor = true` + return, 不结束;
  - 第一击刚放的末点 (双击空白) 保持原行为: 第二击 finishSlider 结束放置;
  - `dblRedSkipRef` 吞掉紧随的 React onDoubleClick finish;
  - 四处放点路径 (头 push / mousedown 直推 / window mouseup 提交 / canvas onMouseUp 提交) 都记 lastPushRef。
- 验证: verifier/v206 (check: 置红路径/justPlaced 判定/onDoubleClick 吞掉/4 处 lastPushRef)。
- 回归: 全绿 (v60 除外)。

## v207 滑条节点放置预览幻影吸附网格/辅助线 (用户反馈: 节点放置模式下预览节点不吸附)
- 根因: 控制点落点在 mousedown 里走 v56 吸附公式 (物件吸附+辅助线 snapWithGeo > 网格 gridSnapAt), 但预览幻影 (画布光标 + store.pendingCursor 上时间轴幻影点) 一直用原始未吸附坐标 — 预览与落点不一致。
- 修复 (EditorCanvas.tsx): 吸附公式收敛为 `snapSliderCtrlPoint(p)` (内部同一公式); mousedown 两处落点路径 (直推/候选提交 sp0) 与两处预览 (onMouseMove pendingCursor、renderPlayfield 幻影光标) 全部共用 — 幻影节点 = 点击落点, 所见即所放。头部幽灵 (pendingSlider 为空时) 维持原始光标 + snapPlacement 不变。
- 适配: v145 (控制点公式断言改 snapSliderCtrlPoint), v15 (renderPlayfield cursor 断言容注释行), v84 (snapWithGeo 计数 8 → 直接 6 + 共享 1)。
- 验证: verifier/v207 (check: 共享函数定义/公式内容/pendingCursor 与画布光标接线/落点两处同公式)。
- 回归: 全绿 (v60 除外)。

## v208 滑条放置: 双击 = 末点置红, 永不结束放置 (stable 语义; v206 修正方向错了, 用户复测仍未修复)
- v206 的误判: 以为用户是"双击已存在的末点", 保留了"末点是本次双击第一击刚放的则照常 finish"的 justPlaced 例外 — 但用户的实际操作是 stable 习惯: **在任意位置双击放红节点** (第一击放点, 第二击置红), 恰好命中 justPlaced 例外 → 依旧结束放置。
- 修复 (EditorCanvas.tsx, 取代 v206):
  - `e.detail >= 2` 且命中末点 (8px) → `redAnchor = true` + return, 不再有任何 finish 分支; 双击空白处 = 第一击放点 + 第二击置红 (stable 快速放红锚点操作);
  - 结束放置入口: 右键 (onContextMenu finishSlider, 保留) / 单击头部闭环 (收紧为 detail===1);
  - 无待点时 detail>=2 直接吞掉 — 否则双击头部闭环后第二击会在原地新起一条滑条;
  - dblRedSkipRef 吞 React onDoubleClick finish 保留; lastPushRef/justPlaced 全部移除。
- 适配: verifier/v206/check.mjs 改为转发 v208 (标注已取代); v118 (插点断言间距 600→700, 注释变长所致, 语义不变)。
- 验证: verifier/v208 (check: 吞空双击/置红路径/无 justPlaced+lastPushRef/双击分支无 finishSlider()/单击闭环保留/右键结束保留)。
- 回归: 全绿 (v60 除外)。

## v209 Electron 原生「编辑」菜单 (stable 同款) + 旋转/缩放独立窗口
- 需求: exe 菜单栏补「编辑」菜单 (撤消/重做/剪切/复制/粘贴/删除/全选/仿制/反选/翻转×2/旋转90°×2/旋转.../缩放.../清除音效×2/重置combo组颜色/重置休息时段/前移/后移); 选中相关项无选区时置灰; 仿制 = 打开批量复制窗口; 旋转/缩放 = 打开独立窗口 (功能复制自左侧栏, 左侧栏保留)。
- main.cjs: 「编辑」菜单插在「文件」与 Timing 之间; accelerator 全部 registerAccelerator:false (仅显示快捷键, 不全局截获 — 否则 Ctrl+C/V/X/A/Z/Y 会破坏输入框编辑; 实际按键仍走 App.tsx keydown); 置灰状态经 ipc "edit-menu-state" 上报 {hasMap, hasSelection, hasClipboard} 后 buildMenu 重建。
- store.ts 新方法: selectAllObjects / cut (copy+deleteSelected, 一次 undo) / hasClipboard / nudgeSelectedBySnap (J/K 逻辑下沉, App 快捷键与菜单共用) / clearHitSounds('selected'|'all', hitSound+hitSampleRaw+edgeSoundsRaw+edgeSetsRaw 清零) / resetComboFlags (清全部 newCombo+comboSkip) / resetBreaks (删 rawSections.Events 的 2,/Break, 行, 注释保留, 无 break 不动作); transformDialog 字段 + open/close (无选区不开)。
- 撤销体系: Snapshot 增 rawSections (resetBreaks 改 [Events] 原文需可撤销); copy() 末尾补 emitSelection (复制后「粘贴」置灰态即时刷新)。
- electronBridge/preload: ElectronMenuCommand 增 21 个 edit-* 命令 + menuEditState 通道。
- electronMenu.ts: edit-* 命令分发; 旋转90°/镜像与快捷键同语义 (围绕游玩区中心, v192); 仿制无选区忽略。
- App.tsx: 新增快捷键 Ctrl+X 剪切 / Ctrl+A 全选 / Ctrl+D 批量复制 / Ctrl+Shift+R 旋转窗口 / Ctrl+Shift+S 缩放窗口 (后两者判定在 Ctrl+S 之前, 原 Ctrl+S 无 shift 守卫); J/K 改调 nudgeSelectedBySnap; edit-menu-state 值变化才上报; 挂载 TransformDialog。timingAt import 清理 (不再直接使用)。
- TransformDialog.tsx (新): DraggableDialog, 原点三选+自定义坐标 (与左侧栏同一 store.originMode/customOrigin), 旋转 = 角度+逆/顺时针, 缩放 = 倍率+应用; 窗口保持打开可连续应用。
- Electron 冒烟: 17 个 accelerator 字符串 (含 CmdOrCtrl+,/. registerAccelerator:false) buildFromTemplate + setApplicationMenu 通过。
- 验证: verifier/v209 (tests: 全选/剪切一次 undo/hasClipboard/吸附移动/清音效 selected+all+undo/重置 NC/重置 breaks+undo+无 break 不动作/窗口开关; check: 上述接线断言)。
- 回归: 全绿 (v60 除外)。

## v210 编辑菜单: 「仿制 (批量复制)...」改名「批量复制...」+ 新增「对称...」窗口
- 需求: 菜单项改名; 新增「对称...」(无快捷键, 选中置灰), 打开对称窗口 — 对称轴三选 (选区/中心/自定义), 选区/中心模式选轴向 (竖直线=左右镜像 / 水平线=上下镜像), 自定义模式用两个位置点决定对称轴直线, 两点无法拖到同个位置。
- transform.ts: reflectObjectsAcrossLine 纯函数 (垂足镜像公式 q=p1+d·t, 像=2q−p; 两点重合 len2<1e-9 返回空不动作; 滑条头+全部控制点整体镜像, 转盘不参与 — 复用 transformObjects 约定)。
- store.ts: transformDialog 扩 'symmetry'; symAxisMode/symAxisDir/symP1/symP2 状态 (与自定义原点同款: 画布渲染/拖拽共用); setSymPoint 最小间距 4px (过近沿拖拽方向钳制, 完全重合取 +x 顶开); symAxisLine() 按模式换算线上两点 (选区模式无有效选区/只选转盘返回 null); reflectSelected() (lockNotes/空选区/只选转盘守卫, 一次 undo)。
- EditorCanvas.tsx: 对称窗口打开即画虚线对称轴预览 (紫色 #c586ff, 与橙色原点/青色网格中心区分; 延长 1200px 覆盖区外); 自定义模式画两个端点标记; 端点命中/拖拽 (symPointDragRef, 与自定义原点同级吸附: 物件/辅助线取更近者 + 网格吸附), mouseup 清理。
- TransformDialog.tsx: 对称模式 UI — 轴模式 radio / 轴向 radio (非自定义) / 两点坐标输入 + 拖拽提示 (自定义) / 应用对称按钮; 窗口保持打开可连续应用。
- main.cjs/electronBridge/electronMenu: 「批量复制...」改名, 「对称...」菜单项 + edit-open-symmetry 命令。
- 适配旧断言: v209 (菜单项文案 + transformDialog 类型加 symmetry); v84 (snapWithGeo 计数 6→7, 对称轴端点拖拽新增一处)。
- 验证: verifier/v210 (tests: 竖直/水平/斜线镜像、滑条整体镜像、转盘不变、重合守卫、最小间距钳制、三模式换算、undo 恢复、lockNotes; check: 接线断言)。
- 回归: 全绿 (v60 除外); tsc + vite build 通过。

## v211 锁定间距: 移除 0.25 拍下限 (对齐 lazer; 修复亚 0.25 拍间隔间距不随时间缩小)
- 用户复现: 间隔 <0.25 拍 (1/8、1/16 密排) 放置时, 锁定间距恒为 0.25 拍距离, 不随间隔缩小 — 与 lazer 不符。
- lazer 依据: `CircularDistanceSnapGrid.GetSnappedPosition` fixedTime 分支 = `DurationToDistance(fixedTime − StartTime) × DSmultiplier`, `ComposerDistanceSnapProvider.DurationToDistance` = `duration/beatLength × 100×SV×SM` (GetBeatLengthAtTime 与 GetBeatSnapDistance 的 BeatDivisor 相互抵消), **无任何下限**; 间隔 0 → 距离 0 (叠在前件末端)。
- 修复 (spacing.ts distanceLockDistance): `Math.max(0.25, beats)` → `Math.max(0, beats)`; 负间隔钳 0 (不出负距离/反向)。放置 (snapPlacement) 与拖拽 (EditorCanvas v145/v149 两处) 共用该函数, 一并生效。
- 适配: v145 tests/check (0.2拍 30→24, 负间隔 30→0, 下限断言改 0); v149 tests/check (0.2拍 25→20, 同上)。
- 验证: verifier/v211 (tests: 1/8 拍=17.5px/1/16 拍=8.75px/间隔0=0/负间隔钳0/4 拍=560px 不变; check: 下限删除 + EditorCanvas 两处共用入口不变)。
- 回归: 全绿 (v60 除外); tsc 通过。

## v212 Electron 菜单栏新增「作图」菜单 (多边形生成 / 滑条转连打 / 合并滑条)
- 需求: exe 菜单栏添加「作图」菜单, 3 项: 多边形生成... / 滑条转连打... / 合并滑条。
- main.cjs: 菜单插在「编辑」与 Timing 之间; accelerator 带 registerAccelerator:false (仅显示, 不截获按键, 与编辑菜单同); 置灰规则: 多边形生成按 hasMap, 转连打按 hasSlider (选中含滑条), 合并按 selMulti (选中≥2); edit-menu-state 接收扩字段。
- electronBridge.ts: ElectronMenuCommand 增 compose-polygon/compose-stream/compose-merge; ElectronEditMenuState 扩 hasSlider/selMulti。
- electronMenu.ts: compose-polygon → openConversion('polygon') (无需选区); compose-stream → 选中含滑条才 openConversion('stream'); compose-merge → sel.length<2 忽略, 否则 computeMerge(bm, sel, beatSnap) 非 null 时 applyConversion (与 Inspector onMerge 同一逻辑, 直接应用无弹窗)。
- App.tsx: edit-menu-state 上报扩 hasSlider (bm.hitObjects.some(o => selected.has(o.id) && o.type==='slider')) / selMulti (selCount>=2), 去重 key 五段。
- 验证: verifier/v212 (纯 check 接线断言; 功能本体 polygon/stream/merge 各有历史 verifier 覆盖)。
- 回归: 全绿 (v60 除外); tsc 通过。

## v213 上方时间轴: 选中滑条头/折返点/尾节点, 单独加 hitsound (对齐 osu!stable)
- 需求: stable 中可在上方时间轴选中滑条某个节点, W/E/R 只对该节点加 Whistle/Finish/Clap。数据层 (edgeSoundsRaw/edgeSetsRaw 解析/写回/复制/反转/拆分) 与播放端 (hitSounds.ts nodeSounds 逐 edge) 本就保真, 缺的只是 per-edge 编辑交互。
- 新模块 src/osu/edgeSounds.ts (纯函数): parseEdgeSounds (raw 缺省/段缺失回落 hitSound, 与播放端同语义) / setEdgeSoundBit (materialize 时先按当前有效值填满全段 — 只改目标端点, 其余端点听感不变) / toggleEdgesHitSound (三态: 未全有则全置位) / setEdgeSoundBitAll (物件级位同步所有段) / resizeEdgeStrings (slides 变化同步 edge 串段数)。
- timelineHit.ts: 新增 timelineNodeHit (只命中滑条节点 k=1..slides, 返回 {id, edge}; 头圆不走此路); timelineMarkerHit 不动。
- store.ts: selectedEdges: Map<objId, Set<edge>> (节点宿主滑条保留在 selected 中 — J/K/删除等物件级操作照常); selectEdges (additive 同物件加选/减选) / clearEdgeSelection / isEdgeSelected / toggleEdgeHitSound (一次 undo); select/toggleSelect/clearSelection/selectGreenLines/selectWithGreens/deleteSelected 同步清 edge 选区; setSelectedHitSoundBit 扩展: edge 串已 materialize 的滑条全段同步置/清位 (stable: 整条选中时音效作用到所有节点, 否则显式段盖掉回落导致快捷键静默失效)。
- Timelines.tsx: mousedown 优先级 = 拖尾把手 (8px) → hitTestNode (折返点/尾端圆 → selectEdges, 无拖拽) → hitTestMarker (头/物件级) → 连体条 → 绿线药丸 → 框选; 拖尾把手单击未拖动 → 选中尾节点 (finishMarkerDrag tail 分支); 拖尾改 slides 后 resizeEdgeStrings + 丢弃超范围节点选区 (顺手修了 edge 串长度与 slides 脱节的隐患); drawTimelineObject 增 edgeSel (选中节点黄环, 节点选区存在时整条不再高亮) / edgeSounds (节点圆内侧顶部 hitsound 色点: Whistle 绿/Finish 红/Clap 蓝, 避开下方 sample 药丸)。
- App.tsx: W/E/R 经 hs() 路由 — selectedEdges 非空走 toggleEdgeHitSound, 否则物件级; Q (newCombo) 保持物件级。
- 适配: v24 (W/E/R 断言改 hs() 路由形式)。
- 验证: verifier/v213 (tests: 回落/materialize/三态/全段同步/段数截断补长/节点命中含头不命中与近者胜; check: 上述接线断言)。
- 回归: 全绿 (v60 除外); tsc 通过。

## v214 全局禁用 UI 文本选择 (框选经过按钮/面板文字不再误选文本)
- 问题: 框选/拖拽经过顶栏「音量」「显示设置」等 UI 文本时, 浏览器进入原生文本选择态, 干扰框选交互。
- 修复 (src/index.css): body 全局 user-select: none; input/textarea/contenteditable 保持 user-select: text (输入编辑不受影响)。工程内大部分组件本就有 select-none, 此处兜底全局。
- 验证: verifier/v214 (check: CSS 规则断言); vite build 通过; 回归全绿 (v60 除外)。

## v215 暂留模式 (关打击动画) 滑条头/尾圈同单点淡出, 不随滑条身一起消失
- 问题: 关「note 打击动画」(点击特效开, 即暂留模式) 时, 滑条头/尾圈随滑条身一起消失 (身体 240ms 淡出后整体剔除), 不像单点那样命中后原大小 800ms 渐隐。
- lifecycle.ts: isVisibleAt 暂留窗口 (hitExplosion 开 + hitAnimation 关 → HIT_LINGER 800ms) 从单点扩到滑条 — 头/尾圈残留期不被 240ms 窗口剔除; alphaAt 不动 (滑条身仍按「滑条渐出」开关 240ms/立即消失)。
- renderer.ts: 新增 sliderTailLingerAlpha(dtEnd) 纯函数 (暂留模式下结束时刻 = 尾圈命中, 800ms 线性渐隐, 非暂留/未结束 null); renderPlayfield 暂留滑条 alpha<=0 不剔除, drawSlider 新增 nodeLinger 参数;
  - 头圈: 暂留模式命中后 (dt>=0) 独立 alpha (sliderHeadHitState, 不再乘滑条身 alpha — 短滑条身先没头圈继续渐隐), 缩圈同单点贴边 (pinAfterHit, v183 语义), 本体变白 (沿用 v203);
  - 尾圈: 暂留模式结束后独立 alpha 0.5×渐隐 + 变白 (同单点 v200), 不随滑条身淡出; 其他模式 (打击动画开/点击特效关) 行为完全不变。
- 适配: v147 (滑条可见窗口断言改结束+800ms + isVisibleAt 源码断言适配), v144 (drawApproach 调用点 2→4)。
- 验证: verifier/v215 (tests: 尾圈渐隐曲线/非暂留 null/头暂留回归/滑条窗口延长与边界; check: 接线断言)。
- 回归: 全绿 (v60 除外); tsc 通过。

## v216 播放中滚轮 seek 音质修复 — 总线 dip 改 per-source 交叉淡变
- 问题: 播放中滚轮 seek 后音乐听起来破碎/发闷 (类低码率/削频); 暂停再播放正常。
- 根因: seekWhilePlaying 每个滚轮步进都对共享 musicBus 增益 setTargetAtTime(0, τ=1.5ms) 瞬时拉零再恢复; 滚轮连击 = 全轨反复静音, 且下一次 cancelScheduledValues 会截断恢复斜坡使增益长时间偏低。暂停→播放路径不动总线增益, 故正常。
- 修复 (store.ts):
  - 新增 sourceGain (每条常速 source 独立增益) / tempoGain (变速支路独立增益);
  - seekWhilePlaying: 移除总线 dip — 旧 source 经其 sourceGain ~12ms 淡出后 stop(now+50ms), 新 source 经新 sourceGain 从 0 起 ~10ms 淡入 (交叉淡变); 变速支路 dip 只作用 tempoGain (恢复目标 1, 非 musicGain);
  - play(): 常速 source 同样经 sourceGain (启动 ~10ms 淡入防咔哒); stopSource 释放 sourceGain; ensureTempoNode 接线改 node→analyser→tempoGain→音乐总线; setAudio 换歌清空 tempoGain。
- 适配: v193 (总线 dip 断言 → 交叉淡变断言), v144 (source/tempoNode 直连总线断言 → 经中间增益)。
- 验证: verifier/v216 (字段/交叉淡变/变速支路/播放接线/释放/既有语义回归断言)。
- 回归: v101/v122/v144/v193/v198/v215/v216 全绿; tsc 通过。

## v217 全局等比缩放 — 窗口变小时四周控件与中间区一起等比缩小
- 问题: 原布局「四周 shrink-0 固定 (左右栏 w-56/页签栏/上下时间轴) + 中间 flex-1 弹性」, 窗口分辨率变小时只挤压中间游玩区, 四周控件不变小。
- 方案 (App.tsx + src/osu/uiZoom.ts): 最外层套 zoom 容器 — zoom = clamp(min(窗口宽/2560, 窗口高/1440), 0.6, 1), resize 监听更新; 外层 h-screen w-screen 不缩放, 内层布局尺寸 = 100/zoom vw/vh, 经 zoom 缩放后恰好填满窗口。单一系数 X/Y 等比不变形; 不等比余量由 flex-1 中间区吸收 (不留白)。
- canvas 适配 (修正「上时间轴物件圆不缩小/游玩区与上下时间轴间距比例变化」): CSS zoom 下 getBoundingClientRect/clientX 是视觉 px, canvas 内固定 px 绘制 (RAD=24 物件圆/药丸/RESERVED 面板预留) 必须在布局 px 空间 — uiZoom.ts 提供 zoomRect (布局空间 rect) / zoomClientX/Y (事件坐标转换) / zoomDpr (= dpr×zoom, backing = 屏幕物理像素不糊); EditorCanvas 与 Timelines 全部改走该约定, 手柄命中容差按视觉 px 基准换算, __osuToClient 乘 zoom 回视觉坐标 (CDP 兼容)。
- 验证: verifier/v217 (共享模块/容器/两 canvas 组件适配断言); tsc + vite build 通过。

## v218 滑条长度按当前节拍细分的 1/2 对齐 (如 1/4 -> 1/8)
- 需求: 放置滑条时 (游玩区与上方时间轴), 滑条长度始终按当前节拍细分的 1/2 对齐; 仅当 当前细分×2 存在于配置 (BEAT_SNAP_OPTIONS = 1/2/3/4/6/8/12/16) 时才用 ×2, 否则退回当前细分 (1/12 -> 1/12, 1/16 -> 1/16)。滑条节点仍随编辑实时改动, 不参与对齐。
- 实现: 吸附细分只在 snapSliderLength 内换算一次, 游玩区放置 (finishSlider/finishFreehand -> placementLength)、上方时间轴放置预览 (pendingSliderTimeline -> placementLength)、节点编辑重吸附 (resnapSliderLength) 全部共用; 放置时刻 snapPlacementTime 仍按当前细分 (beatSnap), 控制点位置不参与对齐。
- 验证: verifier/v218。

## v219 滑条长度对齐补漏 (亚 tick + 游玩区预览截断)
- 问题①: 长度低于 1/2 细分 (几何不足 1 个长度细分 tick) 的滑条在上方时间轴中仍没对齐 — placementLength 亚 tick 分支受 20px 下限 / geoCap 钳制, 时间轴预览/落盘退化为不对齐的 floor(几何)。
- 修复①: snapSliderLength 对齐到 1 tick, 允许超几何全长; 亚 tick 分支去掉 20px/geoCap 钳制。
- 问题②: 游玩区域中正放置的预览滑条长度完全没对齐。
- 修复②: drawPendingSlider 滑条身按 placementLength 吸附后长度截断 (truncatePathAtLength), 与 finishSlider 落盘/时间轴预览同一规则; 控制点/连线不截断, 仍随光标实时走。
- 验证: verifier/v219。

## v220 右下角 FPS 帧数显示 — 悬浮于其他所有控件之上
- 实现 (FpsCounter): 独立 rAF 计帧, 每 500ms 刷新读数; fixed 右下角, z-[100] (高于 v120/v191 的 z-[60] 模态), pointer-events-none 不挡交互; 挂在 App 外层 (v217 zoom 容器之外), 不随 uiZoom 缩放。
- 验证: verifier/v220。

## v222 滑条转连打: 指数变化曲线 + 指数参数 (两位小数, 仅选中指数变化时显示)
- stream.ts: StreamCurve 增 'expo', StreamParams 增 exponent (>0, 默认 2); 权重 w(p) = 1 + (k-1) * p^exp — exp=1 同线性, >1 前慢后快, 0<exp<1 前快后慢, exp 钳制 >=0.01。
- StreamDialog.tsx: 间距曲线下拉框增「指数变化」; 指数输入框 (step 0.01, 写入时四舍五入到两位小数) 仅 params.curve === 'expo' 时渲染; 附带 同线性/前慢后快/前快后慢 提示。
- 验证: verifier/v222。

## v223 游玩区平移/缩放 — 左侧栏开关 + x/y/scale 输入框, 中键拖动
- 需求: 左侧栏添加开关, 开启后支持按住鼠标中键拖动游玩区域; 开关下方是游玩区 x 偏移 / y 偏移 / 缩放倍率 (默认 1.0) 三个输入框, 简写 x/y/scale。
- 实现: store.ts 新增 playfieldPan 字段; playfieldTransform = 适配变换上叠加偏移 (osu px, 不随用户倍率放大) 与缩放倍率, 等价 translate(ox,oy) scale(base) translate(panX,panY) scale(s); 渲染/命中/toOsu/__osuToClient 共用。关闭时退回默认适配视图 (已设值保留, 不写入谱面)。
- 验证: verifier/v223; 同步更新 v210/v217 适配。

## v224 游玩区平移控件布局调整
- 需求: x/y 两个输入框平分一行; scale 改名「缩放」并移到「游玩区平移」按钮同一行, 按钮宽度缩为之前一半左右, 缩放放按钮后面。
- 实现 (App.tsx): 开关按钮半宽 (flex-1) 与「缩放」输入框同一行; x/y 两个 PanNumInput grow 平分下一行。
- 验证: verifier/v224。

## v225 文本补偿缩放 — 小窗口下文本不再随控件同比例缩得过小 (方案A)
- 问题: v217 全局等比缩放用单一 zoom 系数, 窗口变小时文本与控件一起线性缩小 (zoom=0.6 时 12px 文本视觉仅 7.2px), 不可读。
- 方案: 控件尺寸仍按 uiZoom 线性缩, 文本按更缓的 sqrt 曲线缩 — textZoom = clamp(√uiZoom, 0.8, 1) (uiZoom.ts), 布局空间补偿系数 textZoomComp = textZoom/uiZoom。
- 实现: App.tsx zoom 容器挂 ui-zoom-root 类 + 注入 CSS 变量 --fs-comp (随 useUiZoom resize 重渲染更新); index.css 容器兜底字号 calc(16px × --fs-comp) + text-xs..text-3xl 及 text-[9/10/11px] 覆盖 (calc(原值 × --fs-comp), 特异度 0,2,0 压过 tailwind 单类), line-height 保持原值防裁剪。
- 适配: v217 (import 断言放宽 — 同排新增 textZoomComp)。
- 验证: verifier/v225 (补偿函数/变量挂载/CSS 覆盖断言); tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v226 播放中滚轮 seek 音质再修复 — v216 交叉淡变改回硬切换 (2ms 防爆音斜坡)
- 问题 (用户反馈): 播放时滚滚轮音乐仍降质; 播放时用鼠标点时间轴不复现。
- 根因: v216 的 ~10-20ms 交叉淡变单次 seek 不可闻, 但滚轮连击时链式重叠 — 任意瞬间 2~4 份"同曲不同进度"同时发声 (播放中滚轮步长 ~0.5s/格), 听感 = 持续双重曝光/响度抽动 = 降质; 时间轴点击 seek 走 pause/play 零重叠硬切, 故干净。
- 修复 (store.ts seekWhilePlaying): 统一切换时刻 startW = now+3ms — 旧源经 sourceGain 2ms 线性斜降到 0、startW+10ms 停止 (非 v216 的 50ms 长尾); 新源 startW 启动、2ms 斜升到 1; 重叠窗 ~2ms 仅防爆音咔哒, 听感 = 即时跳位 (对齐 stable/lazer)。变速支路 tempoGain dip 缩为贴紧切换点的单次 ~5ms 短窗 (不再"立即拉零+延迟恢复")。
- 适配: v216 (交叉淡变形状断言废止, 保留接线/总线断言), v193 (锚定改 ≤4ms, 淡变断言改硬切换)。
- 验证: verifier/v226; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v227 红线重置滑条 SV 为 1.0x (stable 语义; 推翻 v148 的 lazer 语义)
- 用户反馈: 遇到紅線不會重製成1.0x滑條速度。
- 考据: stable 行为 = 红线重置 SV ("不重置"只是 2020 社区提案/lazer 改动, ppy/osu#10267); v148 曾按 lazer ControlPointInfo 分表语义改为不重置, 本编辑器对齐 stable, 复原重置语义。
- 实现: parser.svPointAt 红线清零 (p.uninherited → green = null); duplicate.ts 局部 svAt 同步 (红线 sv=1); patternLibrary 两查询点共用 svPointAt 自动获得新语义。timingAt 采样语义 (红线清零 green 供 hitsound) 不变。
- 适配: v148 (SV 断言全部反转为重置语义, 滑条路径末端延长断言保留), v149 (distanceLockDistance 红线后期望值 400→200)。
- 验证: verifier/v227 (源码结构) + v148 tests.ts (行为数值); tsc 通过。

## v228 物件/节点拖拽移出画布不中断
- 用户反馈: 拖住物件不放開時即使游標滑到UI區域回來playfield一樣會拖著物件。
- 根因: onMouseLeave 对物件拖拽 (dragRef)/节点拖拽 (nodeDragRef)/节点整体拖动 (nodesMoveDragRef) 没有豁免, 光标一出画布就调 onMouseUp 终止拖拽 (v50/v74 只豁免了缩放/旋转/手绘)。
- 实现 (EditorCanvas.tsx): ① onMouseLeave 豁免三个拖拽 ref; ② window mousemove: 拖拽激活且事件目标不在画布上时复用 onMouseMove 拖拽分支继续跟随 (位移按 mousedown 快照重算, 幂等); ③ window mouseup: 三者其一仍在则走 onMouseUp 同一收尾 (commit/undo/切红; 画布内松开时 React onMouseUp 已清 ref, no-op)。
- 适配: v74 (onMouseLeave 条件断言放宽)。
- 验证: verifier/v228; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v229 游玩区平移功能支持 Alt+滚轮缩放
- 需求: 游玩区平移改成支持 alt+鼠标滚轮缩放大小。lazer 语义考据: 时间轴 Alt+滚轮 = 缩放 (ZoomableScrollContainer.OnScroll), 游玩区纯 Alt+滚轮在 lazer 空闲, 可安全占用。
- 实现 (EditorCanvas.tsx onWheel): 仅 playfieldPanEnabled 时生效; 每刻度 ×1.1 (Math.pow(1.1, -dy/100), 滚轮上 = 放大), 钳 0.1..10 (同左侧栏缩放输入框); 以光标为焦点 — panX/panY 同步补偿 (s0-s1)*p, 光标下内容不动; deltaMode 归一化与 wheelSteps 同款; Alt 分支 return, 不再触发 wheelSeek, 非 Alt 保持 v193 seek。
- 验证: verifier/v229; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v230 滑条转连打指数曲线修复 — 段末采样 (指数越大变化越集中尾部)
- 问题 (用户反馈+截图): 指数变化没效果 — 按数量 4 / 变化到 5% / 指数 10 时 4 个单点几乎等距。
- 根因: 权重采样在段中点 p=(j+0.5)/(n-1) 恒 <1, 高指数时 w=1+(k-1)p^exp ≈1 全程平坦 (末段也只采到 p=5/6, (5/6)^10≈0.16, 远不到 k=0.05), 指数越大反而越平坦。
- 修复 (stream.ts streamFractions): expo 曲线采样点改段末 (j+1)/(n-1) — 末段间距恰 = endPercent% (端点语义, 与「变化到 %」字面一致), 指数越大变化越集中在尾部; linear/bell/bellInv 保持段中点采样不变。截图场景 (n=4, k=0.05, exp=10) 分布从 [35.2%,35.1%,29.7%] 变为 [49.2%,48.4%,2.5%]。
- 适配: v222 (weight 调用断言更新)。
- 验证: verifier/v230 (行为数值: 端点语义/指数单调性/exp=1 线性剖面 + linear/bell 中点采样回归); tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v233 滑条点拖拽死区 4px → 1 格 (与 hitcircle 一致)
- 用户反馈: 滑條點移動有死區, 要過一定值才會移動, 不像 hitcircle 有 1 格位置移動就會反應。
- 实现 (EditorCanvas.tsx): nodeDragRef (单节点) 与 nodesMoveDragRef (整体拖动) 的 moved 阈值 `Math.hypot(...) <= 4` → `Math.abs(dx)+Math.abs(dy) <= 1` (同物件拖拽 dragRef 表达式); 未移动时 mouseup 仍视为点击 (Ctrl 切红/白点切红语义保留)。v66 手绘滑条候选阈值 (<=4px) 非节点拖拽, 不变。
- 验证: verifier/v233; tsc 通过; v117/v118/v119 回归绿。

## v234 操作提示迁移至右侧栏 Inspector
- 需求: ① 按住 Alt 的滑条节点控制提示移到右侧栏; ② 开启游玩区平移后「按住中键拖动游玩区、Alt+滚轮缩放游玩区」说明也写到右侧栏。
- 实现: 删 EditorCanvas 画布内 fillText 提示 (原 v117); Inspector.tsx 新增 HintsBlock — select 工具+非播放+未进节点层+选中有滑条时显示节点控制文案, playfieldPanEnabled 时显示平移/缩放说明; 单选与多选/未选中分支均渲染。
- 适配: v117 (画布提示文案/条件断言改写为 Inspector 侧)。
- 验证: verifier/v234; tsc 通过。

## v231 滑条控制点样式: 默认 stable 方格 (显示设置可切 lazer 圆点)
- 需求: 滑条控制点改成默认 stable 滑条点 (红/白色小方格), 支持在显示设置里切滑条点类型 (stable/lazer)。
- 实现: displaySettings 新增 `sliderPointStyle: 'stable'|'lazer'` (默认 stable, 白名单解析, 配套新增 StrDisplayKey/setDisplayString 字符串型持久化通道); DisplayPanel 加「滑条控制点样式」下拉; renderer 新增 drawControlPointHandle 统一入口 — stable = fillRect/strokeRect 实心方格 (~8 屏幕像素宽: g 带 dpr×zoom×scale 总变换, getTransform 反算 osu 单位边长 10/k, 描边 1 屏幕像素; 初版 osu 单位 5/14 实测偏差, 按用户截图两轮校准), lazer = 原圆点, 红白/#222 描边语义不变; stable 模式下控制点连线同步改 1 屏幕像素 (lazer 保持 2 osu 单位); drawSelectionDecor 控制点循环与 drawPendingSlider (含幻影尾点) 3 个调用点全走该入口。
- 适配: v76 (幻影尾点断言改 drawControlPointHandle 调用), v132 (DisplayPanel 行计数 6→8)。
- 验证: verifier/v231; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v232 物件选中效果: 默认 stable hitcircleselect (显示设置可切 lazer 描边)
- 需求: 物件选中效果改成默认 stable 效果 (仅在单点、滑条头、滑条尾显示皮肤中的 hitcircleselect.png, 滑条不描边), 支持在显示设置里切选中效果类型 (stable/lazer)。
- 实现: skin 加载 `hitcircleselect.png` (@2x 走既有 fileVariants+skinScaleAdjust 通道), 无图时程序化回退 (drawHitcircleSelect: 256px 浅蓝 #99ccff 圆角方框, arcTo); displaySettings 新增 `selectionStyle: 'stable'|'lazer'` (默认 stable); DisplayPanel 加「物件选中效果」下拉; renderer drawSelectionDecor 分支 — lazer = 原描边环/虚线环全保留, stable = 滑条不描边, 改在滑条头/滑条尾 (路径终点) 与其他物件中心画 hitcircleselect (drawSelectionBox, 与 hitcircle 族同公式: 边长 = 圈直径 2r × 贴图固有宽/128, 与圆圈一样大, hitcircleselect 已入 INTRINSIC_SIZE_KEYS; 初版 r*2.2 盒子偏小已修正); 控制点连线与手柄两模式都保留 (样式由 v231 控制)。
- 验证: verifier/v232; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v235 吸附到物件总开关 (左侧栏, 默认开启)
- 需求: 左侧栏「网格中心」按钮下方加一个控制吸附到物件的开关, 控制所有吸附到物件上的行为, 默认开启。
- 实现: store.objectSnapEnabled (默认 true) + setObjectSnapEnabled; EditorCanvas 四处拦截 — snapWithGeo 入口 (放置/拖拽/节点拖拽的物件点 + 几何辅助 + 间距辅助线吸附总入口), geoSnap/geoDistSnap 入口 (物件拖拽时几何/间距修正回调直连), snapDragDelta 调用处 (拖拽整体校正); 关闭后仅余网格吸附。App.tsx 网格中心区块后加「吸附到物件」按钮 (Target 图标, 青色高亮 = 开)。
- 验证: verifier/v235; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v236 对称滑条 (Inspector + 作图菜单「对称滑条...」)
- 需求: 选中单个滑条时, 右侧栏与 exe 作图菜单加「对称滑条」入口; 弹窗支持将选中滑条所有节点做 轴对称/中心对称/中心旋转n次/方向平移n次, 拼到原滑条头/尾(可选)并预览; 节点编辑后预览实时跟随; 自定义对称轴/对称中心/旋转中心/旋转角/平移向量与向量增量; 仿批量复制的每份节点大小缩放增量。
- 实现: 新纯函数模块 src/osu/convert/symSlider.ts (computeSymSlider(bm,o,params)); 新弹窗 src/components/convert/SymSliderDialog.tsx (仿 DuplicateDialog: DraggableDialog + loadParams 持久化 + setConversionPreview 预览, 节点内容签名作 useMemo 依赖以响应就地节点编辑)。
  - 变换 (二轮修正后): axis = 直线镜像, 轴向三选 v/h/custom (删选区/中心 — 拼接对齐后轴位置被平移覆盖), v/h 轴过拼接锚点 (仅方向有效), custom = axisP1/axisP2 两点直线 (画布紫色端点+虚线可拖, v210 同款); point = 绕拼接锚点 180° (对称中心配置删除, 拼接对齐后等价); rotate = 第 i 份绕旋转中心转 i×rotateDeg (中心三选+可拖圈保留); translate = 第 i 份位移 i·(dx,dy) + i(i-1)/2·(ddx,ddy) (缩放锚点三选保留); 缩放 1+i×scalePerCopy (axis/point 锚点=拼接点)。axis/point 份节点反转 (镜像翻手性)。
  - 拼接 (链式对齐平移, 整数偏移): 拼尾 = 份1首→原滑条尾, 份i首→份i-1末; 拼头 = [份1..份n, 原] 序列, 份n末→原头, 份i末→份i+1首; 对齐后接缝恒重合走红锚点去重; none = 独立副本不平移。length = 几何总长, 拼尾 endTime += duration×(份数+1), 拼头 time -= duration×(份数+1)。
  - 自定义锚点画布圈: point/rotate/translate 锚点选自定义时画布渲染青色圈可拖拽 (store.symSliderAnchorView + symSliderAnchorDragHandler, dupVector 同款非响应式模式; mousedown 命中 12px 同自定义原点, 拖拽吃物件/辅助线吸附无网格), Dialog 回写 customX/customY (1 位小数)。
  - 接线: store.conversionDialog 加 'symSlider'; Inspector 单选滑条转换区按钮; electronBridge 命令 compose-sym-slider + editState 加 selSingleSlider (App.tsx 上报, main.cjs 置灰); main.cjs 作图菜单「对称滑条...」。
- 适配: v36/v64/v65 (conversionDialog 联合类型正则加可选组, 断言语义不变), v84 (snapWithGeo 调用点计数 7→9, 锚点圈+轴点拖拽各增 1 处), v210/v223 (mouseup 重置行加 symAxisPointDragRef)。
- 验证: verifier/v236 (102 项断言); tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v237 圆弧转贝塞尔误差驱动减点
- 需求: 滑条「圆弧→贝塞尔」尽量生成更少控制点 (用户确认: 误差驱动自动最少段)。
- 实现 (src/osu/convert/bezierPath.ts circleToBezier): 固定 90° 分块 → 误差驱动 — ARC_BEZIER_ERR=0.2 (osu px), unitArcBezierErr (单位弧 64 采样最大径向误差) + maxArcAngleForErr (二分 40 次), thetaMax = clamp(误差≤0.2px 最大角, 90°, 180°), chunks = ceil(|total|/thetaMax); k 公式/带符号 step/共线退化不变。
- 效果: 小半径大弧减段 (r=30 的 150° 弧 2 段→1 段, 减段弧误差 ≤0.2px); 大半径弧受 90° 下钳与旧实现逐点一致 (v41 Crystalia 用例不受影响)。
- 适配: v41 (旧 90° 分块表达式断言改 thetaMax)。
- 验证: verifier/v237 (减点实证/段数单调/误差阈值/端点精确/共线退化); tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v238 批量复制间隔 (拍) 改节拍分数下拉 (v239 取代为 a×1/b)
- 需求: 批量复制的间隔 (拍) 改成 1/2、1/4、1/8、1/16 等形式, 而不是 0.25 拍。
- 实现 (DuplicateDialog.tsx): DraftNum 小数输入 → select 下拉 (v239 起进一步改为 a×1/b, 见下); 内部 params.intervalBeats 仍存数字拍, computeDuplicate/时间换算/持久化格式不变; DOM 钩子 data-conv="intervalBeats" 不变。
- 适配: v65 (五个参数输入断言中 intervalBeats 改 select 形式); v239 起本验证器断言更新为 BEAT_DENOMS 形态。
- 验证: verifier/v238; tsc 通过。

## v239 批量复制间隔 = a × 1/b 拍 (a,b 均为整数)
- 需求: 间隔 (拍) 应该是 a*1/b 拍 (a,b 均为整数), v238 只有 1/b, 补充分子 a 的设置。
- 实现 (DuplicateDialog.tsx): INTERVALS 下拉 → BEAT_DENOMS 分母表 [1,2,3,4,6,8,12,16] + splitBeat 分解 (数字拍 → 首个使 v*b 为整数且 >=1 的分母; 遗留小数回退 a=v,b=1, 用户改 a 取整后收敛); UI = DraftNum(a, min 1) +「× 1 /」+ select(b); 回写 intervalBeats = a/b (数字拍, 持久化/计算不变)。
- 验证: verifier/v239; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v240 直线滑条新增白点切换为圆弧
- 需求: 给已有的直线滑条新增白色控制点时滑条类型应切换为圆弧 (此前新增后仍为直线)。
- 实现 (EditorCanvas.tsx 节点层插入处): 插入前记 wasLinear, insertSliderPoint + applySliderPoints 后若仍为 'L' 且恰 3 点 (头+新点+尾) 则 curveType='P' (stable 同款); 仅插入路径升级 — resolveSliderCurveType 的 L 保持语义不动, 拖动/删除已有折线 (L 3 点) 节点不变形。
- 适配: v26 (插入后 resnap 断言放宽为含中间升级步骤的同序匹配)。
- 验证: verifier/v240; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v241 放置态: 放置工具下 Q/W/E/R 预设下次放下物件的 NC/音效
- 需求: 放置物件前按 Q 能将下次放下的物件设置为 new combo; W/E/R 也能为下次放置的物件增加音效。
- 实现: store.placeNewCombo/placeHitSound + toggle 方法 (默认关; **NC 仅一次 — 放置一个物件后自动复位, W/E/R 音效位放置后保持**); App.tsx 快捷键按 store.tool 分流 — 放置工具 (circle/slider/spinner) → 放置态, select 工具 → 选中物件/时间轴节点 (v213) 原语义; EditorCanvas 四处放置点 (circle/finishSlider/finishFreehandSlider/finishSpinner) 读放置态并在放置后复位 NC — **slider/spinner 原硬编码 newCombo:true 移除, 统一由放置态决定 (行为变化: 放滑条/转盘默认不再自动 NC, 需要时按 Q)**; 左栏工具区放置工具激活时显示放置态指示行 (NC/口哨/Finish/拍手 高亮)。
- 验证: verifier/v241; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v242 转换窗口关闭时保存参数
- 需求: 批量复制等窗口应该在关闭时保存其值, 而不是仅在应用时保存。
- 实现 (src/components/DraggableDialog.tsx): 新增 useSaveParamsOnClose(key, params) — ref 跟随最新值, 卸载 cleanup 落盘 (应用/取消/X 关窗统一覆盖); 五个转换弹窗全部接线 (duplicate/stream/split/polygon/symSlider); 应用按钮的即时 saveParams 保留 (双写无害)。
- 验证: verifier/v242; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v243 对称滑条圆弧 (P) 源先转贝塞尔
- 需求: 使用对称滑条时, 如果当前所选滑条是圆弧滑条, 需要转成贝塞尔, 否则滑条形状不一致。
- 实现 (src/osu/convert/symSlider.ts computeSymSlider): curveType='P' 时先 sliderToBezierSegments+segmentsToPoints 展开为贝塞尔节点 (v237 误差驱动减点, 误差 ≤0.2px), workType='B' 参与变换/拼接 — 否则拼接结果恒 'B', 原弧段被当普通贝塞尔控制点 (三点一段折线/二次曲线), 与原圆弧形状不一致; join='none' 独立副本 curveType 也用 workType (随转换变 'B'), length 按 workType 几何重算; L/B 源不受影响, 原对象不被改。
- 验证: verifier/v243 (副本/拼接 curveType + 几何一致性采样 ≤1px + 拼接全长 ≈2× 弧长 + 时长翻倍 + L/B 源不变); tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v244 放置态指示移到右侧栏顶部且始终显示
- 需求: 将放置态 Q/W/E/R 预设下次放置物件的 UI 移到右侧栏顶部且始终显示。
- 实现 (src/App.tsx): 左栏工具区的 v241 放置态指示行 (仅放置工具时条件显示) 移除, 同款指示块 (NC(Q)/口哨(W)/Finish(E)/拍手(R) 高亮逻辑不变) 改挂右侧栏 <Inspector /> 之前 (border-b 分隔), 不再按 store.tool 条件渲染 — select 工具下也可见。
- 适配: v241 (指示位置断言注释更新为右栏顶部, 断言本身不变)。
- 验证: verifier/v244; tsc 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v245 全选/播放性能优化 (CDP 实测驱动)
- 需求: 2000 物件全选达到 60 帧; 1000 绿线播放达到至少 240 帧。
- profile (verifier/v245/profile.mjs, 无头 Edge + CPU Profiler, 合成 2000 物件/1000 绿线谱面):
  基线 A=2.8fps (帧忙 337ms — 逐物件选中装饰的软件光栅占满), B=60fps (帧忙 11.3ms —
  emitPlayback 每帧全量 React 重渲 + 两时间轴全量重绘 + svPoints 每帧排序 + measureText 每药丸每帧)。
- 优化 (A): renderer.ts 选中装饰离屏层缓存 drawSelectionLayer (键 = 数据版本+选区签名+变换矩阵+画布尺寸+
  样式开关+皮肤序号; 帧内 1 次 drawImage; v40 不可见选中物件画装饰语义保留; 视觉差异: 装饰整体盖在物件上层);
  followPointPairs 按谱面缓存; EditorCanvas currentQuads (选中框包围盒)/computeCombos 帧级 memo;
  网格/背景/边框静态层缓存 (staticLayerRef)。
- 优化 (B): store.emitPlaybackFrame 逐帧独立通道 + usePlaybackFrame (仅 TimingPanel 订阅; emitPlayback
  保留给脏标记/弹窗/菜单等低频轻量刷新); Timelines 上时间轴红/绿线同色合批一次 fill、节拍 tick 按级合批、
  药丸 measureText 缓存 (measureCached)、svPoints/stackInfo/computeCombos 帧级 memo;
  BottomTimeline 静态层缓存 (kiai/刻度/红绿线/书签/粉点全入层, 只播放头逐帧画; 粉点 arc 改 2px 方块)。
- 实测结果 (GPU 无头 Edge): A 2.8fps→240fps (rAF 上限, 帧忙 0.25ms), B 60fps→240fps (帧忙 0.26ms)。
  运行: node verifier/v245/profile.mjs (需 7100 dev server; PROFILE_SW=1 软件渲染对照)。
- 适配: v40 (装饰统一层构建) / v56, v61, v78, v117, v119, v152, v158, v159, v161, v162, v190 (源码断言跟随新形态)。
- 验证: verifier/v245; tsc -b 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。
## v246 普通谱面跑不满帧率修复 (波形合批 + backing 取整 + 层裁剪)
- 需求: v245 后全选/播放场景帧数明显提高, 但打开任意谱面都跑不到 240 帧。
- 根因 1 (波形面板, 最大头): drawWave 逐列 fillRect (3757 列/帧 × 240fps ≈ 90 万次/秒; CDP fillRect 探针
  实测为全部画布操作第一位, 分辨率越高列越多; 波形面板默认开启 → 任意谱面受害)。修复: 列汇成单 Path 一次 fill。
- 根因 2 (backing 分数尺寸): 三处画布 `c.width !== r.width * dpr` 整数比分数恒真 → 每帧重建位图
  (uiZoom×devicePixelRatio 几乎恒为分数, 非 2560×1440 窗口或 125%/150% 缩放必中)。
  修复: uiZoom.ts fitCanvas (round + 返回 sx/sy 精确变换系数), 主画布/上/下时间轴三处统一。
- 根因 3: v245 静态层/选中装饰层整画布尺寸, 大窗口高 dpr 每帧全幅 blit 带宽浪费。
  修复: 静态层裁剪到游玩区设备矩形 (+8px), 选中层裁剪到选区内容包围盒 (路径点 ± 2r+16, 画布外不贴)。
- 附带: 上时间轴物件数字 fillText 位图缓存 fillTextCached (密集谱面 600+ 次/帧字形光栅热点)。
- 实测 (verifier/v245/profile.mjs, 无头 Edge RTX4090 硬件加速, 2K 窗口 dsf1.5):
  C 静止 203.6→239.3fps, D 播放 216.5→237.7fps, A/B 顶满 240;
  场景E 密集播放 (PROFILE_E_INTERVAL): 20/s (≈300BPM 1/4 连打) = 239.5fps, 40/s = 217fps, 100/s ≈ 113fps
  (同屏 ~220 物件缩圈 overdraw 的光栅面积上限, 超真实谱面密度 5 倍, canvas2d 物理上限; 物件本体
  draw call 合成缓存实测无提升已回退)。
  探针: verifier/v246/fillrect-probe.mjs / area-probe.mjs / gpu-probe.mjs / shot.mjs (需 7100 dev server)。
- 适配: v245 (层原点/空标记与贴回偏移断言跟随新形态), v217 (zoomDpr → fitCanvas 断言跟随)。
- 验证: verifier/v246; tsc -b 通过; 全量回归除既有基线失败 (v28/v137/v138/v142) 外全绿。

## v247 exe (Electron) 大窗口掉帧修复 (强制 ANGLE OpenGL 后端)
- 现象: 打包 exe / npx electron 在 2560x1511 最大化窗口下任意谱面仅 ~88fps (frameP95=12.6ms ≈ 3 个
  240Hz vsync), JS 帧忙仅 0.3ms — 与页面内容无关, 是 Chromium 150 默认 D3D11 呈现路径在大窗口下的
  容器级问题。同机 headed Edge 同尺寸 240fps 满帧。
- 诊断 (verifier/v246/electron-npx-probe.mjs, 直起 node_modules electron 二进制免打包快速迭代):
  基线 88fps; 800x600 小窗口 240 满帧 (→ 窗口尺寸相关呈现成本); force-color-profile=srgb 无效 (排除 HDR);
  use-angle=vulkan 34fps 软件光栅不可用; use-angle=d3d11on12 83fps 同默认; **use-angle=gl 240 满帧**。
  GPU feature 对比 (verifier/v246/gpu-compare.mjs): Electron 与 Edge 光栅特性均 enabled, 差异在呈现路径。
- 修复: electron/main.cjs 顶层 `app.commandLine.appendSwitch("use-angle", "gl")` (app ready 前)。
- 进程卫生坑: 便携 exe 是 NSIS 自解压壳, kill 壳不杀真实 App 进程 (解到 %TEMP%); 探针一律直起
  node_modules/electron/dist/electron.exe (杀 PID 即真杀)。
- 验证: verifier/v247; npx electron 实测静止/播放 88→240fps。
## v248 exe 内嵌服务器端口 7100 → 7199
- 7100 是 dev vite 端口, 旧版 exe 优先绑 7100, 与 dev server 同开时 Windows SO_REUSEADDR 语义下
  双 listener 都 LISTENING, exe 可能加载到 dev 代码/端口混乱。7199 为 exe 专用, 被占仍回退随机端口。
- 验证: verifier/v248。
## v249 独立窗口抗全局缩放 (分辨率缩小时不跟随缩小)
- 需求: 显示设置/音量设置/多边形生成/批量复制等所有独立窗口, 分辨率缩小后不随 v217 全局 zoom 缩小,
  除非视口比窗口自然尺寸还小 (才等比缩小容纳)。
- 实现: DraggableDialog 自身反缩放 zoom c=fit/z (fit=dialogFit 容纳系数, 留 8px 边距) + --fs-comp:1
  (覆盖 v225 文本补偿, 恢复自然字号); pos 改视觉 px, left=pos/fit (Chromium 150 实测 fixed 的 left/top
  与宽高一样被 祖先zoom×自身zoom 连乘); resize 后拖拽位置钳回视口。遮罩居中型 (UnsavedDialog/
  SkinListPanel/FirstRunWizard) 走 uiZoom.useCounterZoom (反缩放 + 实测中心差 transform 补偿收敛)。
- 坑: 无头 Edge 119 的 getBoundingClientRect 不反映 CSS zoom, 本验证必须用 Electron (Chromium 150)
  驱动壳 (verifier/v249/el-driver) 实测。
- 实测 (cdp-v249.mjs): 1280x720 (zoom=0.6) 多边形窗口视觉宽 300=自然宽 (旧行为 180) 且居中 ±0.5px,
  拖拽 (+100,+80) 精确跟随; 360x280 极小窗口 fit=0.88 收缩不溢出; UnsavedDialog 同样反缩放+居中。
- 适配: v85 (定位断言跟随 pos/fit 新形态)。
- 验证: verifier/v249 (check 含 dialogFit 纯函数边界); tsc -b 通过。
## v250 多选拖动选中标记不跟随修复 (缓存键 dataVersion → getVersion)
- 现象: 选中多个物件拖动时, 物件本体走了但选中标记 (hitcircleselect 辉光/选中框) 停在原位。
- 根因: v245 性能优化把选中装饰层 (renderer.drawSelectionLayer) 与选中框 (currentQuads) 缓存键定为
  dataVersion; 拖拽移动是原地改坐标 + emitSelection (刻意不 bump dataVersion — 避免 hitsound 事件表
  重建), 键不变 → 层不重绘。物件本体不受影响 (主渲染每帧读活坐标)。
- 修复: 几何相关缓存键改用 store.getVersion() (emit/emitSelection/emitPlayback 都 bump; 播放逐帧走独立
  playbackFrameVersion 不冲缓存)。位置无关派生数据 (堆叠偏移/combo 信息) 仍用 dataVersion。
- 坑: CDP Input.dispatchMouseEvent 不触发本 canvas 的拖拽, 沿用 v26 模式直接向
  canvas.cursor-crosshair 派发 MouseEvent。
- 实测 (cdp-v250.mjs): 选两个孤立单点拖 (+100,+70), 新头位置有亮色选中装饰、旧位置零残留。
- 适配: v245 (cacheKey 断言跟随 getVersion)。
- 验证: verifier/v250; tsc -b 通过。

## v251 播放中滚滚轮后 hitsound 16kHz+ 消失 (音质劣化) 修复
- 根因 (探针实测定位, verifier/v251/*.mjs): Chromium 对 `start(when)` 的 **when 非采样整数** 的
  AudioBufferSourceNode 走线性插值渲染路径 — 最小复现 (frac-when-probe): when 偏移 0.5 采样 =>
  16kHz -6dB / 22kHz -17dB 低通倾斜, 与故障录谱逐频点吻合。
- 触发链: 播放中滚滚轮 → `seekWhilePlaying` 落点来自浮点 `positionMs()` (相位跟踪时钟, 亚 ms 精度)
  → 重锚后 hitsound 排程时刻 = startW + (整数 mapMs - 浮点 t)/1000 **全部落上小数采样相位**
  → 之后所有 hitsound 被低通; 小数相位接近 0.5 采样时最重 (故时好时坏/双态)。
  点时间轴/暂停再播的位置是整数 ms (48k 下 = 采样整数), 故不复现 — 与用户反馈完全吻合。
- 修复 (store.ts):
  1) `seekWhilePlaying`/`play` 的锚点 (音乐源 offset 与 startW) 吸附到采样网格 (≤0.5 采样 ~10µs, 不可闻);
  2) hitsound sink / 节拍器 / 滑条循环音的 when 逐个吸附到采样整数
     (44.1kHz 设备上整数 ms 也非采样整数, 仅靠锚点吸附不够);
  3) `stopAllHitVoices` 改走新增 `allHitVoices` 主集 — 只 drain 限流器会漏掉被并发上限逐出的 voice
     (其淡出/停止排程在旧时间线上, seek 后退时幽灵重播叠加)。
- 探针 (Electron 直起 node_modules/electron/dist/electron.exe, 内嵌 dist 与 exe 同音频路径):
  wheel-spectrum-probe (双总线分带对比) / voice-diff-probe (voice 级锚点对比) /
  storm-trace-probe (HF 逐 50ms 时序) / raw-capture-probe (worklet 原始采样+Goertzel 离线分析) /
  bisect-probe (单次 seek 即复现) / frac-when-probe (Chromium 线性插值最小复现)。
- 实测: 修复前 bisect B(单次 seek)/C(风暴) 常态化 -3~-8dB 且逐 run 抖动; 修复后 4 连跑 A/B/C
  全等 (-76.4dB), wheel-spectrum 全频段 SPECTRUM_SAME。
- 适配: v122 (stopAllHitVoices 断言改为 allHitVoices 主集); v226 (startW 断言跟随采样吸附); v60 (时钟锚定断言跟随吸附后 offset)。
- 验证: verifier/v251; tsc -b 通过。

## v252 左下角时间/百分比播放中实时刷新
- 需求: soulten「左下角的資訊在播放時不會改變」(显示类4, bug)。
- 根因: BottomTimeline 只用 useEditor() 订阅; 播放逐帧走独立通道 playbackFrameVersion
  (v245 性能设计, 不 bump 主 version), 播放中左下角文本静止。
- 修复: BottomTimeline 增加 usePlaybackFrame() (与 TimingPanel 既有模式一致)。
- 验证: verifier/v252; tsc -b 通过。

## v253 帧数显示开关 (显示设置)
- 需求: soulten「fps顯示開關」(没那么重要1, 用户要求提前做)。
- 实现: displaySettings.showFps (默认 true 保持 v220 行为) + 显示设置面板开关行
  + App.tsx 按开关条件挂载 FpsCounter (关 = 完全不挂载)。
- 验证: verifier/v253; tsc -b 通过。

## v254 选中包围框 (黄框) 开关 (显示设置)
- 需求: soulten「增加黃框開關」(显示类2)。
- 实现: displaySettings.selectionBounds (默认 true 保持 v49 行为) + 显示设置面板开关行
  + EditorCanvas 选中框整块 (v49 黄框 + 缩放/旋转手柄) 门控; 物件选中效果本身不受影响。
- 验证: verifier/v254; tsc -b 通过。

## v255 上下时间轴半透明开关 (显示设置)
- 需求: soulten「上下時間軸UI半透明」(显示类3)。
- 实现: displaySettings.timelineTransparent (默认 true = 更透 alpha≈0.4, 关 = v129 的 0.7 暗底)。
  触点: 上时间轴帧填充 / 下时间轴静态层 (缓存 key 含开关, 切换即重建) / 无谱面分支 /
  底栏容器 / 右上信息面板 (后两者改内联样式读 displaySettings)。
- 验证: verifier/v255; tsc -b 通过。

## v256 播放按钮配色改低调
- 需求: soulten「右下角的播放按鈕怎麼特別紅...」(没那么重要5)。
- 实现: bg-pink-500/hover:bg-pink-400 → bg-white/10/hover:bg-white/20 (与回到开头按钮一致)。
- 验证: verifier/v256; tsc -b 通过。

## v257 stable 滑条控制点再缩小
- 需求: soulten「stable滑條點有點肥」「點還是有點肥」(没那么重要2)。
- 历史: 16 → 5/k (v231) → 10/k (边长翻倍对齐 stable ~8x8) → v257 改 7/k
  (stable 实测 ~8x8 含描边; 7/k 填充 + 1/k 居中描边 ≈ 8px 总宽)。
- 验证: verifier/v257; tsc -b 通过。

## v258 数值输入框 Adobe 式拖动调值
- 需求: soulten「增加數值的控制方法」(机制类1) —「可以做成adobe那樣按住數字就可以靠滑鼠
  水平方向移動改變數值, 會比放一個小滑條好調」。
- 实现: DraggableDialog 的 DraftNum (7 个对话框 45 处共用的数字输入组件) 加 pointer 拖动:
  pointerdown 记录起点并 setPointerCapture; 3px 阈值进入拖动 (不影响点击聚焦/选字);
  1px = 1 step, Shift ×10, Alt ×0.1; 按 step 小数位取整防 0.30000000004;
  拖动中光标 ew-resize 且阻止文本选择; 抬起后 blur 退出草稿态回显最终值。
- 范围: 仅 DraftNum 覆盖的转换对话框; 裸 input (TimingPanel/Inspector/SetupPage/GeoSnapPanel) 后续补。
- 验证: verifier/v258; tsc -b 通过。

## v259 hover 滑条点预览 (stable 同款)
- 需求: soulten「游標在滑條上的時候顯示其滑條點」「滑上去時想要跟stable一樣會預覽滑條的點」(机制类3)。
- 实现: renderer.ts 控制点连线+手柄抽为导出函数 drawSliderControlPoints (选中装饰/hover 共用);
  EditorCanvas onMouseMove 选择工具 + 非拖拽 + 无对话框时 hitTest 记录 hoverSliderRef
  (仅未选中滑条); 渲染循环叠加画控制点 (alpha 0.75 区别于选中态, 含堆叠偏移); 出画布清除。
- 验证: verifier/v259; tsc -b 通过。

## v260 右上角详细信息显示选中滑条点
- 需求: soulten「右上角的詳細資訊不會顯示滑條點的資訊」(机制类6)。
- 实现: SelectionInfoPanel 在 nodeSelectionCount > 0 时改显示节点列表
  (标题「滑条点 ×N」+ 每节点 #序号/红白锚点/x,y 坐标, 最多 3 行 + 计数);
  索引语义与 EditorCanvas 节点选中同源: ctrl = [头, ...curvePoints], 红 = 与前一点同坐标。
- 验证: verifier/v260; tsc -b 通过。

## v261 恢复播放防闪回
- 需求: soulten「暫停後撥放的瞬間 會突然顯示更早時間軸的畫面」。
- 根因: play() 锚定 startW = ctx 现在 +20ms 启动 (v216 确定性锚定), positionMs 渲染取
  heardNowMs = rawNow - outputLatency (~5-40ms) — 启动后最初几帧渲染位置比暂停点早几十 ms。
- 修复: play() 记录 resumeFloorMs = 暂停点; positionMs 钳制渲染位置不低于该下限,
  时钟自然超过后自清; pause() 清除。hitsound 排程走 rawNowMs/ctxTimeForMapTime 不受影响。
- 验证: verifier/v261; tsc -b 通过。

## v263 窗口条隐藏 (Electron)
- 需求: soulten「視窗條隱藏」「再許個願 視窗條可以隱藏」(显示类6)。
- 实现: 显示设置面板 Electron 专属开关 → preload setHideTitleBar → IPC set-hide-title-bar
  写 settings.json; createWindow 读 hideTitleBar → titleBarStyle:'hidden' + titleBarOverlay
  (#101016 底/白图标, 保留原生最小/最大/关闭); 页签栏兼作拖拽区 (-webkit-app-region: drag,
  各按钮 no-drag, 右侧留白 140px 避开 overlay); 重启后生效 (titleBarStyle 只能建窗时指定)。
- 注: v262 (stable 选中框样式) 经与用户确认暂缓 — 差异点需先对齐 stable 客户端实测。
- 验证: verifier/v263; tsc -b 通过。

## v264 拖动滑条点性能优化 (用户反馈 100fps)
- 需求: soulten「移動滑條點的時候剩下100fps」。
- profile (verifier/v264/profile-nodedrag.mjs, 2000 物件谱面单滑条节点拖动画圆 3s, CDP+CPU Profiler):
  优化前 83.8fps / busyAvg 8.23ms — 热点: getBoundingClientRect (每 mousemove + 每帧多次),
  dirtyFingerprint (commitDrag→emit 全表指纹 O(n)), React 全树重渲 (每 mousemove 全量 emit),
  dataVersion 失效 (堆叠偏移/combo/下时间轴静态层/hitsound 事件表)。
- 修复:
  1) uiZoom.zoomRect 缓存 (WeakMap + resize/scroll 失效 + 2s TTL; 画布为 v129 浮层布局, rect 仅窗口变化时变);
  2) 节点拖动 rAF 节流 — mousemove 只记 pending 最新光标, 帧循环每帧最多应用一次
     (applyNodesMoveDrag/applyNodeDrag 抽出), mouseup 落点补齐;
  3) store.commitDragFrame 轻量逐帧提交 — bump version (v250 装饰层键跟随) 但不 bump dataVersion
     且不算脏指纹; 拖拽结束 mouseup 走完整 commitDrag() 补齐 (hitsound 事件表/脏标记)。
- 实测: 83.8 → 193.7fps, busyAvg 8.23 → 1.04ms (dev 模式 jsxDEV 占残余热点大头, 生产 exe 更高)。
- 验证: verifier/v264 (check + profile); tsc -b 通过。

## v265 Alt 框选只选滑条点 (忽略 hit circle/slider)
- 需求: soulten「然後alt框選就只框選滑條點吧? 忽略hit circle跟slider」。
- 根因: setSelectedNodes/toggleSelectedNode 把节点所在滑条自动并入 store.selected
  → 蓝框选中标记 (用户截图), 且 Delete 会误删整条滑条。
- 修复: 两个节点选区 API 不再并入物件选区; Alt 层进入时清空已有物件选区;
  渲染补画 — 对有选中节点但物件未选中的滑条画控制多边形/手柄 (原靠并入触发 drawSelectionDecor;
  与 v259 hover 预览同一 drawSliderControlPoints)。
- 适配: v117 (并入断言反转)。
- 验证: verifier/v265 + verifier/v266/cdp-v266.mjs (E2E: 框内 circle 不选, 物件选区为空); tsc -b 通过。

## v266 拖已选滑条点移动整组 + Alt 点击切换节点选中
- 需求: soulten「框選兩個或以上滑條點時 用游標移動其中一個滑條點就能移動整個框選組,
  然後alt的功能就可以變成選取更多滑條點或著取消已經選取的滑條點」。
- 旧模型 (v117): Alt+点击节点 = 重置选区并开始拖动; Alt+Shift/Ctrl+点击 = 切换。
- 新模型: Alt+点击 = 纯切换 (加选/取消, 不拖动); 普通 (无修饰键) 拖拽已选节点 = 整组移动
  (走 nodesMoveDragRef, 红锚点伙伴/吸附/阈值与旧 Alt 拖动一致); Alt+空白拖动 = 节点框选 (不变)。
- 验证: verifier/v266 (check + cdp E2E: 整组同 delta 移动/Alt 点击取消与重新加选); tsc -b 通过。

## v267 选中多个滑条节点时黄框恢复显示
- 需求: 用户反馈「选中多个滑条节点时的黄框消失了, 导致无法对选中的节点旋转/缩放」。
- 根因: v265 起节点选区不再并入物件选区 (selectedNodes 独立), 而 v49 黄框门控只看
  store.selected.size > 0 — 纯节点选区时门控为假, 黄框与旋转/缩放手柄整组消失。
- 修复: EditorCanvas 黄框门控补上 store.nodeSelectionCount > 0
  (currentQuads/手柄命中本身已支持节点层, 见 v117, 无需改)。
- 适配: v254 (门控断言扩展为物件选区或节点选区)。
- 验证: verifier/v267; tsc -b 通过。

## v268 详细信息滑条点改首末节点距离
- 需求: 用户反馈「详细信息显示滑条点需要显示所有节点中最前一个节点距离前一个节点的距离,
  与最后一个节点距离后一个节点的距离, 而不是现在每个节点」。
- 实现: SelectionInfoPanel v260 逐节点列表替换为 nodeInfo — 滑条点 ×N /
  前 #i← Npx (最前选中节点到前一节点) / 后 #j→ Npx (最后选中节点到后一节点);
  跨滑条按物件时间排序取两端, 无端点显示 —; 索引语义不变 (ctrl=[头,...curvePoints])。
- 适配: v260 (逐节点列表断言替换为首末距离断言)。
- 验证: verifier/v268; tsc -b 通过。

## v269 数值框拖动调值敏感度 5px = 1 step
- 需求: 用户反馈「数值框拖动调值的敏感度太高了, 调成默认5像素1step」。
- 实现: DraggableDialog DraftNum 拖动公式 d.v0 + dx * step * mult → d.v0 + (dx / 5) * step * mult
  (v258 原 1px = 1 step 太敏感; Shift ×10 / Alt ×0.1 倍率与 3px 点击阈值不变)。
- 适配: v258 (公式断言更新)。
- 验证: verifier/v269; tsc -b 通过。

## v270 游玩区预留还原 (铺满方案被否决)
- 经过: v270 初版把「时间轴半透明」开启时 viewTransform 预留改为 0 (游玩区铺满全画布,
  让物件透到面板后面); 用户反馈「不该调整为游玩区铺满全画布, 还原成给上下时间轴预留
  111px/92px」→ 已还原 v129 固定预留。半透明无效的真正根因与修复见 v271。
- 适配: v129/v130 断言随之还原。
- 验证: verifier/v270 (还原确认); tsc -b 通过。

## v271 时间轴半透明减淡波形底/暗化层 (修复「底色是纯黑的」)
- 需求: 用户反馈「时间轴半透明仍然无效, 上下两个时间轴的底色是纯黑的」。
- 根因: v255 只降了时间轴 canvas 底 alpha (0.4), 但波形链路还有两层暗色叠加 —
  上时间轴 = WAVE_BG rgba(20,20,20,0.55) + drawDimOverlay rgba(8,8,12,0.5),
  透过率 0.45*0.5 ≈ 22%, 叠在 #111116 画布底色上观感纯黑;
  下时间轴 = canvas 底 0.4 + 容器 div 0.4, 透过率 36%。
- 修复 (半透明开关「开」时, 「关」保持原值): waveformDraw WAVE_BG 0.55→0.25 (waveBg()),
  SPECTRO_BG_ALPHA 140→70 (spectroBgAlpha()), SpectroScroll 缓存键补 bgA (开关切换即重建离屏);
  Timelines drawDimOverlay 0.5→0.2; 下时间轴容器 div 0.4→0.25。
- 适配: v105 (频谱像素公式 bgA 变量化), v111 (SpectroScroll 接口补 bgA), v129 (容器 alpha)。
- 验证: verifier/v271; tsc -b 通过; build 通过。

## v272 时间轴半透明 alpha 再降 (修复「还是会遮挡物件」)
- 需求: 用户反馈「上下时间轴还是会遮挡物件, 上时间轴开启波形图后倒是有点透明」
  (截图: 下时间轴带完全遮住大圆环; 上时间轴波形模式隐约透出物件)。
- 分析: v271 后透过率 — 上时间轴 0.6 / 下时间轴 0.45, 白色物件仍太暗, 观感=遮挡。
- 修复 (半透明开关「开」时, 「关」保持原值, 全部再降一档): 上时间轴帧填充 0.4→0.15;
  下时间轴静态层/无谱面分支 0.4→0.15; 容器 div 0.25→0.1; SelectionInfoPanel 0.4→0.15;
  波形底 0.25→0.12; 频谱底 70→40; 暗化层 0.2→0.1。
  现透过率: 上无波形 0.85 / 波形模式 ≈0.79 / 下时间轴 ≈0.77。
- 适配: v255/v129/v271 断言更新到终值。
- 验证: verifier/v272; tsc -b 通过; build 通过。

## v273 选中物件当前时间不可见时仍可交互
- 需求: 用户反馈「选中物件后, 即使点击的选中物件当前时间不可见, 也需要能交互
  (拖动等所有适用于当前可见物件的交互)」。
- 根因: hitTest 命中候选只含 isVisibleAt 可见物件 — 不可见的选中物件有选中装饰层
  (drawSelectionDecor 不过滤可见性, 蓝框可见) 却点不中。
- 修复: EditorCanvas 两处放开已选例外 —
  1) hitTest 候选 = 可见物件 ∪ 已选中物件 (v171 已选优先语义不变, 未选中不可见物件仍不可点);
  2) v266 整组节点拖的滑条候选同样放开已选节点所在滑条 (节点选区独立于物件选区, v265)。
  框选 (物件/节点) 仍只框可见物件 (v45/v117 语义不变)。
- 适配: v266 (grp 截取窗口 900→1300, v273 插入注释所致)。
- 验证: verifier/v273; tsc -b 通过; build 通过。

## v274 上下时间轴每帧清画布 (残影 + 半透明累积成不透明的真根因)
- 需求: 用户反馈「v272改动导致播放时上方时间轴有残影, 且上下时间轴仍然完全不透明」。
- 根因: TopTimeline/BottomTimeline 的 draw 循环从不 clearRect — v246 后 backing 尺寸不变时
  canvas 位图保留, 半透明底 fillRect 每帧 source-over 叠加:
  · alpha 0.4/0.72 时 3~5 帧收敛到≈不透明黑 = 历轮「半透明无效/底色纯黑」的主因
    (v270/v271/v272 降 alpha 都只延缓收敛; 波形开时"有点透明"是因 drawWave 内部有 clearRect);
  · alpha 降到 0.15 (v272) 后收敛变慢 (残量 0.85^n), 移动物件拖出残影尾巴。
- 修复: 两个 draw 循环开头 setTransform(identity) + clearRect 全画布, 再进 css px 坐标系。
- 验证: verifier/v274; tsc -b 通过; build 通过。

## v275 旋转/缩放拖拽中选中装饰层实时跟随
- 需求: 用户反馈「旋转/缩放选中物件时, 物件选中效果没有跟着动」(截图: 物件已变形,
  黄框跟随, 但选中描边停在原位)。
- 根因: drawSelectionLayer 是缓存层 (v246), key 含 cacheKey = String(store.getVersion()) (v250);
  而 applyScaleUpdate/applyRotateUpdate/applyNodeScaleUpdate/applyNodeRotateUpdate 四个拖拽应用函数
  只改数据 + invalidatePath, 从不 bump version → key 不变 → 装饰层停在 Begin 快照位置
  (物件本体每帧重画、黄框每帧从 currentQuads 实时算, 所以只有缓存装饰层不动)。
- 修复: 四个函数末尾 moved 时走 store.commitDragFrame() 轻量逐帧提交 (v264 通道:
  bump version 但不 bump dataVersion/不算脏指纹); mouseup 仍走完整 commitDrag() 不变。
- 验证: verifier/v275; tsc -b 通过; build 通过。

## v276 已聚焦输入框内框选文字不触发拖动调值
- 需求: 用户反馈「框选输入框中数字时不要触发左右拖动数值」。
- 根因: v258 DraftNum pointerdown 无条件 setPointerCapture + 记拖动起点 — 已聚焦输入框内
  拖动 (想框选数字) 超 3px 即被接管为调值, preventDefault 阻止选字。
- 修复: pointerdown 时若输入框已聚焦 (document.activeElement === currentTarget) 直接 return,
  拖动留给原生文本选择; 调值只在未聚焦输入框上按下拖动 (= 点击即聚焦的那次交互)。
- 验证: verifier/v276; tsc -b 通过; build 通过。

## v277 框选进行中时间改变时保留已选中但不可见的物件/节点
- 需求: 用户反馈「框选物件时如果时间改变, 不要取消选中哪些已选中但当前时间不可见的物件」。
- 根因: 框选拖动每帧重算选区 = 按下时 base + 当前框内「可见」物件 (v45); 框选进行中
  播放/滚轮/边缘滚动改变时间后, 之前框进但已不可见的物件掉出重算结果 = 被取消选中。
- 修复: 重算时并入「已选中但当前不可见」的物件 (物件框选 keepHidden) 与
  「所在滑条不可见的已选节点」 (节点框选 keepNodes, 经 nodeEntries);
  可见物件的反向框选取消语义不变 (可见物件不进 keep 集)。
- 验证: verifier/v277; tsc -b 通过; build 通过。

## v278 网格吸附旋转角度与网格中心持久化 (重启恢复)
- 需求: 用户反馈「加上记住网格吸附旋转角度和网格中心的功能, 关闭exe后下次打开能恢复成上次设置的样子」。
- 实现: store.ts 新增 LS_GRID_SETTINGS = 'osu-editor:grid-settings' (localStorage, Electron 同样持久):
  loadGridSettings 模块级加载 (rotation 钳 ±180 / origin 钳游玩区 / custom 布尔), 三个字段初始化
  用持久化值; 新增 setGridRotation setter (App.tsx 两处直接字段赋值改走 setter),
  setGridOrigin/setGridOriginCustom/setGridRotation 内 saveGridSettings() 即时写盘
  (画布上网格中心标记拖拽经 setGridOrigin, 一并覆盖)。
- 验证: verifier/v278; tsc -b 通过; build 通过。

## v279 窗口条隐藏只隐标题栏, 保留菜单栏
- 需求: 用户反馈「隐藏标题栏应该只隐藏标题栏, 不要把exe的菜单栏也隐藏了」。
- 根因: v263 用 titleBarStyle:'hidden' — Windows 上该模式会连带隐藏应用菜单栏。
- 修复: frameless 配置显式 autoHideMenuBar: false, 建窗后 setMenuBarVisibility(true);
  标题栏隐藏/窗口按钮 overlay/拖拽区行为不变 (v263)。
- 验证: verifier/v279; build 通过。

## v279 窗口条隐藏保留菜单栏 — 原生方案实测不可行 (被 v280 取代)
- 需求: 用户反馈「隐藏标题栏应该只隐藏标题栏, 不要把exe的菜单栏也隐藏了」。
- 结论: Windows 上 titleBarStyle:'hidden' (WCO) 不渲染菜单栏; autoHideMenuBar:false +
  setMenuBarVisibility(true) 打包实跑截图实证无效 (verifier/v279/menubar-shot.png)。
  无效代码已移除, 菜单栏改应用内自绘 → v280。

## v280 应用内 HTML 菜单栏 (VS Code 同款)
- 实现: main.cjs buildMenu 模板序列化 (serializeMenuItems: label/enabled/separator/radio●/
  checkbox✓/accelerator/submenu, 叶子分配 id → menuActions 执行表, role reload/devtools/quit
  等价实现), buildMenu 末尾 send("menu-definition") + get-menu-definition handle (页面首拉)
  + menu-item-click 执行; preload/bridge 三 API; MenuBar.tsx 顶级横排 + 下拉 + hover 子菜单,
  CmdOrCtrl→Ctrl 显示, 点击外部/Esc 关闭, 菜单条兼拖拽区 (右侧留白 140 避开 overlay);
  App.tsx hideTitleBar 时页签栏上方渲染; 原生菜单仍 setApplicationMenu (accelerator 全局生效)。
- 验证: verifier/v280/check.mjs + cdp-v280.mjs (electron 实跑: 菜单条 6 顶级项渲染,
  「编辑」下拉 22 项含 accelerator 显示, 点击「全选」selected.size=586 生效, 点击外部关闭);
  整屏截图确认菜单条显示在标题栏原位置; tsc -b / build 通过。

## v280 二轮修正: 页签栏移除 paddingRight 140
- 需求: 用户反馈「— ▢ ✕不该导致下面的两个按钮左移」(音量/显示设置被无故左移)。
- 根因: v263 给页签栏加 paddingRight:140 避开 overlay 窗口按钮; v280 新增菜单条行
  (h-7) 后 overlay (高 32px) 只覆盖窗口顶行 (= 菜单条行, 菜单条自身留白 140),
  页签栏在其下方不被覆盖, 140 留白纯属多余。
- 修复: App.tsx 页签栏 style 移除 paddingRight (保留 drag 区); verifier/v263 断言同步更新。

## v281 两种标题栏模式统一用应用内自绘菜单条
- 需求: 用户要求「把未隐藏标题栏的菜单条也改成用隐藏标题栏的菜单条」。
- 实现: App.tsx 无条件渲染 <MenuBar overlay={hideTitleBar} /> (不再仅 hideTitleBar 时);
  MenuBar.tsx 新增 overlay prop — hideTitleBar 时保留 drag 区 + paddingRight:140
  (避开 WCO 窗口按钮), framed 模式 (原生标题栏在窗口上方) 无 drag/留白;
  main.cjs 主窗口 autoHideMenuBar:true — 原生菜单栏默认隐藏避免重复,
  原生菜单仍 setApplicationMenu (accelerator 全局快捷键保留, Alt 可临时呼出, Electron 固有行为)。
- 验证: verifier/v281/check.mjs + cdp-v281.mjs (electron 实跑两模式: 菜单条 6 顶级项均渲染,
  framed paddingRight=0/无 drag, overlay paddingRight=140/drag; CDP 截图 v281-framed.png /
  v281-overlay.png); framed 模式整屏截图确认原生菜单栏不重复显示, 音量/显示设置贴右不左移;
  tsc -b / build 通过; v280 断言同步更新。

## v282 缩放支持仅X轴/仅Y轴
- 需求: 用户反馈缩放窗口只有单一倍率, 需要支持仅缩放 x 轴或仅缩放 y 轴。
- 实现: transform.ts scaleObjects(objs, c, sx, sy=sx) 非等比 (sy 缺省=sx 保持旧行为);
  滑条 pixelLength 系数 — 等比=s, 仅单轴 (另一轴=1)=该轴系数, 两轴不同且都≠1=几何平均 √(sx·sy) (近似);
  store.scaleSelected(sx, sy, origin) 兼容旧调用 scaleSelected(s, origin);
  Inspector 左侧栏缩放行 + TransformDialog 缩放窗口: 倍率改为 x/y 两个输入框 (仅X: y 填 1; 仅Y: x 填 1),
  testid 新增 factor-y (原 factor = x 轴)。
- 验证: verifier/v282/check.mjs; esbuild 打包 transform.ts 实跑 — 等比×2/仅X/仅Y/双轴(2,4)
  坐标与长度均符合预期 (双轴 len=141·√8≈399); tsc -b / build 通过;
  v17/v33/v146/v209 旧断言同步更新, 全量回归回基线 (v28/v137/v138/v142)。

## v283 滑条路径实现与 osu!lazer 全面对齐 (7 项差异修复)
- 背景: 用户要求对比项目与 lazer 滑条实现差异并全部修复 (分析依据: lazer master
  SliderPath.cs / ConvertHitObjectParser.convertPoints / framework PathApproximator.cs /
  CircularArcProperties.cs)。
- 修复 (src/osu/sliderPath.ts + parser.ts):
  1. P 型点数 ≠3: 解析层 (parser.ts) 整条转 BEZIER, 3 点共线转 LINEAR (lazer convertPoints);
     computeRawPath('P', ≠3点) 兜底同样转贝塞尔 (原按步进 2 拼多段三点弧 — 形状完全不同);
  2. Catmull-Rom 采样密度 15 → 50 (lazer catmull_detail, 急弯/bulb 处不再切角);
  3. pixelLength 截断精确落点: 跨界按 (expected-prev)/d 插值出精确切点 (lazer calculateLength
     把末顶点精确移到 expectedDistance), cumulative 表与 totalLength 不再矛盾, 尾部对齐 lazer;
  4. 末尾重复控制点: 末控制点不开启新隐式段, 重复对保留在同一贝塞尔段 (更高阶, 原降一阶);
  5. >24 控制点贝塞尔: 移除自研双轨 (弦高剖分/12n 等参采样+截断 Bernstein), 全阶数统一
     lazer 移植 (二阶差平坦度 0.25 + de Casteljau 中点剖分 + bezierApproximate), 迭代栈无递归;
  6. 圆弧: 采样数 = ceil(θ / (2·acos(1−0.1/r))) (径向误差 ≤0.1px), subPoints >= 1000 回退贝塞尔,
     退化 (近共线, cross AlmostEquals 1e-7) 回退贝塞尔 (原回退折线);
  7. length 缺失/<=0: 用几何全长 (lazer ExpectedDistance=null), 不再截到 100px。
- 测试修正: v283 tests 的距离度量改为点到折线 (原点到顶点把零弦误差误判为大偏差;
  线性段与 lazer 一样不细分); 差异4 判别点改 t=0.5 (两曲线 t≈0.65 处实距仅 ~3px);
  圆弧切点容差 0.15 (截断沿折线, lazer 同款固有偏差); v141 多点弧参考路径改显式两段三点弧
  (computeRawPath('P', ≠3点) 语义已变); v39/v99 断言同步更新。
- 验证: verifier/v283/check.mjs (esbuild 数值测试: 截断切点/P 转换/catmull 50/末尾重复保留/
  30 点参数速度剧变最大弦偏差/圆弧采样 18 点径向误差 0/超大弧回退/退化回退/length 兜底) 全过;
  tsc -b / build 通过; 全量回归回基线 (v28/v137/v138/v142)。

## v284 时间轴半透明成为唯一行为 (显示设置开关移除)
- 需求: 用户要求「时间轴应该默认就是半透明的, 不要在显示设置里加开关」。
- 实现: displaySettings.ts 移除 timelineTransparent 字段/默认值/持久化读取 (localStorage
  残留键忽略); DisplayPanel.tsx 开关行移除; 所有按开关三元的底色固定为「开」值 —
  waveformDraw waveBg 固定 rgba(20,20,20,0.12) / spectroBgAlpha 固定 40 (SPECTRO_BG_ALPHA=140
  分支删除); Timelines 上帧填充 0.15 / 下静态层+无谱面分支 0.15 / 暗化层 0.1 / 容器 div 0.1 /
  SelectionInfoPanel 0.15; 静态层缓存 key 不再含开关。
- 验证: verifier/v284/check.mjs 全过; tsc -b / build 通过; v105/v129/v132/v255/v271/v272/v274
  旧断言同步更新, 全量回归回基线 (v28/v137/v138/v142)。

## v285 节拍吸附补上 lazer 跨红线就近规则
- 背景: 与 lazer 时间对齐逻辑全面对比后发现的差异 — lazer ControlPointInfo.GetClosestSnappedTime
  (无 referenceTime 分支): 就近 tick 吸附后, 若 TimingPointAfter(time) (严格大于 time 的第一条红线)
  存在且不比就近 tick 更远则吸附到红线起点 (等距取红线, `Abs(time-snapped) < Abs(time-after.Time)
  ? snapped : after.Time`); 项目 5 处吸附函数只有当前红线网格就近取整。变速图在下条红线前不足
  半 tick 处放置/拖动, 两边落点差几~几十 ms。
- 实现: parser.ts 新增 nextRedAfter + snapAcrossRedLine 共享助手; 接入 — snapPlacementTime
  (sliderPath.ts, 放置时刻/转盘终点随之生效) / snapBeatTime (polygon.ts 多边形) / snapMs
  (Timelines.tsx 物件/绿线拖拽) / snapTime (EditorCanvas.tsx 放置与拖放) / timingResnap
  (store.ts 包 snapTimeToRedBeat)。滑条长度吸附 (snapSliderLength/placementLength) 不适用 —
  lazer FindSnappedDistance 带 referenceTime=滑条头, 该分支本来就不做跨红线 (有源码断言保护)。
- 验证: verifier/v285 (esbuild 数值: nextRedAfter 严格大于语义/tick 更近保持/红线更近跨线/
  等距取红线/无下条红线原样/过 red1 后按新网格/负时间 clamp 保留; 源码断言 5 触点 +
  长度吸附不适用); tsc -b / build 通过; 全量回归回基线 (v28/v137/v138/v142)。

## v286 快捷键设置页面 + 自定义改键
- 需求: 显示设置左边加快捷键设置按钮, 用于设置所有快捷键。
- 实现:
  - osu/hotkeys.ts (新建): HOTKEY_ACTIONS 注册表 (41 动作, id/label/category/defaults/menuId);
    组合键规范 "Ctrl+Shift+S" (修饰序 Ctrl→Alt→Shift); 匹配规则 — 带修饰精确相等, 无修饰绑定
    忽略 Shift (保旧 Shift+Q=Q 行为); 覆盖语义 = 改键替换该动作全部默认键; 持久化 localStorage
    'osu-editor:hotkeys'; menuId 动作经 preload setAcceleratorOverrides → main.cjs acc() 同步原生
    菜单 accelerator (save/timing 4 项真注册改键, 编辑/作图菜单 registerAccelerator:false 仅同步显示)。
  - App.tsx: keydown 整体重写为注册表派发 (findHotkeyAction → switch), 语义全部保留 (空格
    preventDefault / 工具切换清放置态 / QWER 放置预设 vs select 切换 / ctrl-arrow 选区 nudge 优先 /
    seek Shift=4拍 / Esc 节点选区优先); 页签栏「显示设置」左侧新增「快捷键」按钮; 底部帮助块加
    自定义改键提示。
  - HotkeyPanel.tsx (新建): DraggableDialog 按分类列出全部动作; 点击键位 chip 进入捕获态
    (按任意键… Esc取消), 冲突红字提示且不改键; 被覆盖动作显示重置按钮; 底部「全部恢复默认」;
    捕获期间 setHotkeyCapture(true) 屏蔽全局派发。
- 行为变化 (有意): Ctrl+1 等带修饰组合不再误触工具切换 (旧代码不看修饰); 带修饰组合精确匹配,
  原「判定顺序敏感」(如 Ctrl+Shift+S 必须先于 Ctrl+S 判定) 问题消失。
- 验证: verifier/v286 (esbuild 数值: 规范化/派发匹配/覆盖语义/冲突检测/Electron accelerator;
  源码断言注册表/派发/按钮/面板/IPC); tsc -b / build 通过; v24/v32/v45/v55/v64/v67/v75/v77/
  v113/v153/v155/v156/v158/v180/v209/v241 旧 keydown 源码断言同步为注册表派发形式, 全量回归
  回基线 (v28/v137/v138/v142)。

## v287 测试游玩功能 (参考 lazer EditorPlayer)
- 需求: 参考 lazer 源码实现测试游玩; 可玩判定; 血条显示但不失败; 打完直接返回编辑器;
  从当前时间的前几秒开始游玩 (逻辑参考 lazer)。
- lazer 依据 (本地 osu.Game 核对): EditorPlayer.cs (markPreviousObjectsHit 满分预填/preventMiss/
  ShowResults=false/CheckModsAllowFailure=false/完成延迟 Exit+RestoreState); OsuHitWindows.cs
  (great/ok/meh = floor(DR(od,range))-0.5, MISS_WINDOW=400); Judgement.cs (NumericResultFor
  300/100/50/tick10/repeat30/tail150, HealthIncreaseFor MAX=0.05); HitResult.cs AffectsCombo
  (小 tick 不影响, LargeTickMiss/SliderTailHit 影响); SliderInputManager+DrawableSliderBall
  (跟随圈 = 半径×2.4, 跟踪需按住击打键); Spinner.cs (CLEAR_RPM(90,150,225)/COMPLETE_RPM(250,380,430),
  gap2) + DrawableSpinner (Progress≥1 Great / >0.9 Ok / >0.75 Meh / else Miss)。
- 起始时间: editorTime ≤ 首物件 → 从头 (lazer gameplayStart 语义); 否则 startTime = editorTime-3000
  (用户需求"前几秒开始"); editorTime 前结束的物件/nested 满分预填不可玩不判 Miss, 跨越的滑条
  head 预填、后续 nested 照常判定。
- 实现:
  - starrating/preprocessing.ts: buildSliderData/SliderData/SliderNested/difficultyRange/
    TAIL_LENIENCY/endTimeOf 改 export (纯导出)。
  - osu/gameplay/judgement.ts (新建): hitWindows/judgeDelta/NUMERIC_SCORE/HEALTH_DELTA/
    AFFECTS_COMBO/spinnerRequired/spinnerResult/TestScore (线性标准分 100万×已得/满分,
    不做 lazer ScoreProcessor 0.7combo+0.3acc 加权 — 已知取舍)。
  - osu/gameplay/testPlaySession.ts (新建): 会话状态机 — hit() 过早点击忽略/半径外忽略/最近
    |delta| 判定; update() circle 超 meh 窗 miss; slider 球位置 cycle 折返同 renderer,
    tracking = dist≤2.4r && 按住, nested 到点按 tracking 判 (tail -36ms 宽限), 头 miss 不阻止
    后续跟踪; spinner 光标绕心转角解卷绕累计, 每圈 tick +10, 超要求圈 +50, 结束按 progress 判。
  - renderer.ts: RenderCtx 加可选 gameplay 字段 (缺省路径零变化) — 单点/滑条头爆炸锚定实际
    命中时刻, miss 不爆; tick 未跟踪到点即隐; 跟随圈仅 tracking 显示; 转盘转角由玩家驱动
    (prehit 回退 autoplay)。
  - components/TestPlayOverlay.tsx (新建): 全屏覆盖层, 进入 pause+seek(startTime)+play()
    (hitsound/节拍器现成调度), rAF 渲染 renderPlayfield+gameplay + HUD (血条/分数/acc/combo/
    判定弹出/光标), Z/X/鼠标左键击打, Esc 退出 → pause+seek 回 editorTime; 谱面结束+1.5s 自动退出。
  - App.tsx: 页签栏「测试游玩」按钮 (快捷键左侧) + 挂载 + 全局热键门控 (showLibrary||showSkin||
    testPlay) + 菜单命令门控 (testPlayRef); hotkeys.ts 注册 test-play 默认 F5 (可改键,
    preventDefault 防浏览器刷新)。
- 验证: verifier/v287 (esbuild 数值: 判定窗/judgeDelta/TestScore/转盘公式/会话五场景;
  源码断言 25 条; cdp-v287.mjs electron 端到端: 进入/lead-back 起播/时钟前进/canvas 有内容/
  Esc 退出回 editorTime); tsc -b / build 通过; v125/v147/v153/v178 旧断言同步 (gameplay 分支
  形参变化), 全量回归回基线 (v28/v137/v138/v142)。

## v288 游玩击打键 (Z/X) 加入快捷键设置界面
- 需求: Z/X/鼠标左键是否可在快捷键界面改键 — Z/X 已注册, 鼠标左键为鼠标事件无法作为键盘
  组合改键 (固定, 代码注释注明)。
- 实现: hotkeys.ts 新增 test-hit-1/test-hit-2 (默认 Z/X, 「测试游玩」分类) + matchesHotkey
  助手 (与 findHotkeyAction 同一匹配规则: 带修饰精确/无修饰忽略 Shift); TestPlayOverlay
  击打判定改走注册表, 按住状态布尔改计数 (双击打键同按不互相清) + window blur 清零防卡住;
  顶部提示动态显示当前绑定 (formatCombo+effectiveBindings)。
- 验证: verifier/v288 (数值: 默认 Z/X/互不串/Shift 松弛/Ctrl 精确/改键生效与重置;
  源码断言 7 条); v287 断言同步; tsc -b / build 通过。

## v289 鼠标按键加入快捷键面板 + 全部按键纳入注册表规则
- 需求: 本项目所有按键都需加入快捷键设置界面并立下规则; 鼠标按键也进快捷键面板 (新功能)。
- 实现:
  - hotkeys.ts: 鼠标组合体系 — MOUSE_BUTTON_TOKENS (0左/1中/2右/3/4侧) + comboFromMouseEvent
    (规范组合如 "Ctrl+MouseRight", 未知按键 null) + isMouseCombo + matchesHotkeyMouse
    (与键盘同一匹配规则: 带修饰精确/无修饰忽略 Shift); test-hit-1 默认绑定加 MouseLeft;
    新增 test-exit (退出测试游玩, 默认 Escape, 「测试游玩」分类); pushMenuAccels 跳过鼠标
    组合 (非法 Electron accelerator, 菜单保留默认显示); formatCombo 补鼠标中文名。
  - HotkeyPanel.tsx: 捕获态重构统一 settle(combo), 新增 window mousedown 捕获 (录入鼠标
    按键) + contextmenu 抑制 (右键改键不弹菜单); 提示改「按任意键/鼠标键… Esc取消」。
  - TestPlayOverlay.tsx: 击打判定加 isHitButton (matchesHotkeyMouse), mouse 按住状态布尔
    改计数 (多键同按不互清) + blur 清零; 退出键由硬编码 Escape 改走 test-exit 注册表
    (preventDefault+stopPropagation); 顶部提示动态显示击打键/退出键当前绑定。
  - AGENTS.md: 追加「快捷键注册规则 (v289)」节 — 新快捷键必须注册进 HOTKEY_ACTIONS
    (组合格式含 MouseLeft/MouseMiddle/MouseRight/Mouse4/Mouse5), 豁免: 拖拽中修饰状态
    跟踪、输入框/弹窗局部 Enter/Esc。
- 说明: 鼠标绑定的消费方目前是测试游玩击打键; 全局鼠标按键派发暂无其他消费方。
- 验证: verifier/v289 (数值: comboFromMouseEvent/isMouseCombo/matchesHotkeyMouse 松弛与
  精确/改键覆盖鼠标绑定/重置/test-exit/formatCombo; 源码断言 17 条); v286/v288 断言同步
  (捕获提示文案、test-hit-1 默认绑定); tsc -b / build 通过; 全量回归回基线
  (v28/v137/v138/v142)。

## v290 曲库搜索对齐 lazer: 元数据索引 + 查询语法 + 扁平难度列表
- 需求: 曲库搜索对齐 lazer (键值对查询语法); 用户选定支持 star= 星级过滤 (后台渐进计算,
  结果缓存 IndexedDB), 曲库改 lazer 风格扁平难度列表 (不再左目录/右难度两栏)。
- 实现:
  - librarySearch.ts (新): parseLibraryQuery/matchLibraryEntry 纯函数 — key op value
    (op: = : != !: < <= <: > >= >:, 值支持 "..." 引号短语); 数值键 star/stars/sr (容差 0.005,
    无星级不命中)、ar/cs/od/hp/dr (0.05)、bpm (0.5)、length (1:30/1h2m3s/纯秒, 容差=最小
    单位一半)、keys (mania 键数=cs, 仅 mode=3 精确); 文本键 creator/author/mapper/artist/
    title/diff/source/tag (仅 =/!=, tag 逐词 contains); mode 键 (std/taiko/catch/mania 或
    0-3, 项目补充); 未知键不退化留作自由文本; [...] 段 → diff 过滤; "..." 词边界短语 /
    "..."! 整字段相等; 纯数字 term 兜底 beatmapID/beatmapSetID; 多 term AND; 自由文本匹配
    字段含 dirName (兼容旧目录名搜索)。不支持 status/played/lastplayed/ranked/created/
    divisor/ln (无本地数据源)。
  - libraryIndex.ts (新): LibraryIndexEntry (难度级元数据+size/lastModified+star);
    parseIndexEntry 轻解析 (逐键提取 + 众数 beatLength 换算 BPM [lazer 口径] + 首/尾物件
    时长 [spinner 取 end time, 滑条只算起点 → 长滑条谱偏短, 注释注明]); buildLibraryIndex
    50 文件/批 yield 让出主线程, 传缓存即增量 reconcile (size+lastModified 比对, 未变更
    复用含 star, 新增/变更重解析, 删除剔除); runStarQueue 后台星级队列 (仅 mode=0 无 star,
    每 macrotask 1 张 parseOsu+computeStarRating, 每 20 张节流落库, isCancelled 中断)。
  - library.ts: DB_VERSION 2→3, 新 store 'libraryIndex' (contains 守卫补建兼容旧库),
    idbLibraryIndexGet/Put/Del (key=rootName)。countDifficulties 保留未删 (无其他引用,
    仅 SongLibrary 徽标链路删除)。
  - SongLibrary.tsx 重写: 单栏扁平难度列表 (虚拟化 ROW_H 34, artist - title + 粉色
    [version] + mode 徽标 + 右侧 creator·BPM·星级 [lucide Star, 算好才显示]); 搜索框接
    parseLibraryQuery/matchLibraryEntry (空串显示全部); 排序下拉 (目录/title/artist/
    creator/bpm/star/length/难度数); 右栏详情/预览 (背景横幅+完整元数据+「打开」按钮);
    单击选中双击打开; 启动读 IDB 索引缓存立即可搜 → 后台 reconcile; 头部状态行
    N 难度 / M 目录 · 索引中… · 星级计算中 x/y。保留: 拖拽 Songs 导入、授权流程
    (permNeeded)、服务器直读恢复、诊断日志、v128 会话缓存 (结构换为索引条目, 「扫描中途
    关闭不写缓存」规则不变)、openDiff 的 v120 guardUnsaved 与 v67 来源记录。
- 说明: 星级仅 osu!standard (calculator 限制), 其他 mode 不参与 star= 过滤; lengthMs 为
  近似值 (非 lazer drain length)。
- 验证: verifier/v290 (数值: 查询解析/匹配 35 断言 + parseIndexEntry 合成 .osu 14 断言;
  源码断言 28 条); v128 断言同步 (缓存结构换索引条目); v20 断言同步 (DB_VERSION 3);
  v181 ★ → lucide Star 顺带合规; tsc -b / build 通过; 全量回归回基线
  (v28/v137/v138/v142)。

## v291 曲库 UI 反馈修正 (加宽/固定右栏/占位先行显示/默认选中当前谱面/索引等待提示)
- 需求: 曲库界面宽度 +50%; 右侧详情预览宽度固定不随谱面变化; 优先按旧方式显示所有谱面
  (建索引太慢) 并默认选中当前打开的谱面; 索引后台建立, 仅搜索需要索引时提示等待。
- 实现:
  - libraryIndex.ts: 新增 placeholderFromDirName (目录名 → 占位条目, "setid Artist - Title"
    解析, fileName='' 标记, 不入 IDB/会话缓存)。
  - SongLibrary.tsx: startScan 无 IDB 缓存时先列全部目录占位 (不读文件, 秒出), 索引批次
    渐进替换已覆盖目录占位, 完成后剔除剩余占位 (无 .osu 目录消失, 防占位入会话缓存);
    selKey 初值/重扫回退取 store.mapSource (当前打开的谱面), scrollToSelRef 控制条目出现
    后一次性滚动定位+补背景 (用户点击/缓存恢复不触发); queryHasConds (键值条件/[diff] 段)
    时占位不参与条件过滤, 且索引建立中显示 needsIndexHint (纯文本搜索不受限, 占位可直接搜);
    占位条目双击/「打开」经 listDifficulties 懒解析目录开第一个难度; 布局 w-[920px]→
    w-[1380px], 左栏改弹性, 右栏 w-[380px] shrink-0 固定。
- 验证: verifier/v291 (数值: placeholderFromDirName 五种目录命名; 源码断言 9 条);
  v128 断言同步 (selKey 初值); tsc -b / build 通过; 全量回归回基线 (v28/v137/v138/v142)。

## v292 快捷键设置面板字体调大
- 需求: 快捷键设置里的字体太小。
- 实现: HotkeyPanel.tsx 分类标题 10px→12px, 动作名 11px→13px (列宽 w-40→w-44),
  键位按钮/捕获提示 10px→12px, 冲突提示与底部说明 9px→10px, 全部恢复默认按钮 10px→12px;
  面板宽度 460→520 配套。
- 验证: verifier/v292 (源码断言 7 条); tsc -b / build 通过; 全量回归回基线 (v28/v137/v138/v142)。

## v293 快捷键面板字体再调大 + 曲库优先为选中谱面建索引
- 需求: 快捷键设置面板字体还是太小; 优先为曲库界面中当前选中的谱面建立索引。
- 实现:
  - HotkeyPanel.tsx: 分类 12→13px, 动作名 13→14px (text-sm, 列宽 w-44→w-48, 行距 py-0.5→py-1),
    键位按钮/捕获提示 12→13px, 冲突提示/底部说明 10→11px, 面板宽 520→560。
  - libraryIndex.ts buildLibraryIndex: 目录枚举先缓冲成表, 新增 prio 回调参数 — 每处理一个
    目录前取最新优先目录名插队 (索引途中改选立即生效), 已处理不重复; 无效目录回退原顺序。
  - SongLibrary.tsx: prioDir = 当前选中项 (selKeyRef) 的目录名传入。
- 验证: verifier/v293 (数值: 伪 FsDirLike 测枚举顺序/prio 最先/动态插队/无效回退 4 条;
  源码断言 8 条); tsc -b / build 通过; 全量回归回基线 (v28/v137/v138/v142)。

## v294 测试游玩 Mod (EZ/HR/HT/DT/RX/AP/AT)
- 需求: 游玩测试支持选择各种 mod (relax/hardrock/easy/dt 等)。
- 实现:
  - gameplay/mods.ts (新建): TestModId 七种 + toggleMod 互斥 (EZ↔HR, HT↔DT, AT↔RX/AP,
    AT=RX+AP 合体) + adjustDifficulty (lazer 本地源码核对比率: EZ 全项 ×0.5; HR hp/od/ar
    ×1.4 封顶 10, cs ×1.3 封顶 10) + clockRate (DT 1.5/HT 0.75) + applyHardRockFlip
    (hitObjects y 与 curvePoints → 384−y, 浅克隆不污染编辑器谱面) + localStorage 持久化
    (osu-editor:testplay-mods)。
  - testPlaySession.ts: update 第 4 参 relax — Relax 逐帧自动击打 (光标在半径内且进 meh
    窗口, 按实际 delta 判 300/100/50, lazer 同款非全 300), 滑条免按键跟随; sliderBallAt
    提取共用; autoCursorPos (AP: 滑条跟球/跳最近 pending 物件)。
  - TestPlayOverlay.tsx: 左上角 mod 栏 (点击 toggleMod → 存 localStorage → effect deps
    [mods] 重开会话, editorTime 用 ref 固定为初次进入值); effBm 克隆应用 difficulty/翻转
    (renderer 的 AR 缩圈自动生效); DT/HT 走 store.setRate (现成不变调变速引擎), cleanup
    恢复 prevRate; AP 时忽略 mousemove 每帧取 autoCursorPos; 点 mod 栏不触发击打
    (data-mods-bar 守卫)。
- 取舍: NF 不提供 (测试游玩本就永不失败); HD/FL 视觉 mod 暂不支持; DT/HT 不做 lazer
  Frequency 变调 (用不变调引擎); 判定窗按地图时钟不变 (墙钟随 rate 自然收紧, 与 lazer
  等效); 现代 lazer 标准化计分倍率全 1, 本项目线性标准分不做倍率; AP 光标无平滑动画。
- 验证: verifier/v294 (数值: 互斥/比率/封顶/翻转/clockRate/EZ 判定窗放宽/RX 自动击打/
  RX 免按键跟随/AP autoCursorPos/无 RX 不自动 16 条; 源码断言 16 条); tsc -b / build
  通过; 全量回归回基线 (v28/v137/v138/v142)。

## v295 — 变速变调/不变调双模式 (对齐 lazer 语义)
- 背景: 用户反馈 DT/HT 与编辑器倍速"音质完全不一样/很差"。考证 lazer 本地源码
  (D:/Projects/osuMapEditor/osu): DT/HT 走 ModRateAdjust.cs → AdjustableProperty.Frequency
  (直接重采样, 变调变速, 零拉伸失真); 编辑器 PlaybackControl.cs:79 走
  AdjustableProperty.Tempo (BASS 不变调拉伸)。本项目此前一切变速都走 signalsmith-stretch
  不变调 (v60), 时间拉伸算法涂抹瞬态 → "糊"。
- 实现:
  - store.ts: 新增全局 rateAdjustPitch (默认 true=变调, localStorage
    osu-editor:rate-pitch, '0'=不变调) + setRateAdjustPitch (持久化/同步降级 <audio>
    preservesPitch/播放中且 rate≠1 时 pause+play 重锚定/emit)。play() 两处变速支路
    条件加 !rateAdjustPitch — 变调时走 BufferSource.playbackRate 重采样 (Web Audio
    原生, 与 lazer Frequency 同语义, 瞬态零失真); 不变调时才走 signalsmith-stretch。
  - TestPlayOverlay.tsx: DT/HT 强制 rateAdjustPitch=true (与 lazer ModRateAdjust 完全
    对齐), cleanup 先恢复 prevPitch 再恢复 prevRate。
  - Timelines.tsx: 底栏倍速组新增「变调」切换按钮 (data-speed-pitch, 激活高亮,
    tooltip 说明两模式语义)。
- 取舍: 默认变调 (stable 风格、DT/HT 与 lazer 一致、瞬态清晰); 想要 lazer 编辑器那种
  不变调可点底栏「变调」按钮切回 signalsmith。v294 笔记中"DT/HT 不做 Frequency 变调"
  的取舍被本版推翻。
- 验证: verifier/v295 (源码断言 11 条: 字段默认值/持久化/双支路条件/重采样/强制与
  恢复/切换按钮); v60 三处断言同步更新为双模式语义; tsc -b / build 通过; 全量回归
  回基线 (v28/v137/v138/v142)。

## v296 — 编辑器倍速回归不变调 + 曲库屏蔽全局星数计算
- 倍速: 用户试用 v295 后决定编辑器倍速固定用不变调 (signalsmith-stretch, lazer 编辑器
  PlaybackControl Tempo 语义)。store.rateAdjustPitch 默认改 false 且不再持久化, 底栏
  「变调」切换按钮移除; 变调 (Frequency 重采样) 仅测试游玩 DT/HT 内部强制使用
  (与 lazer ModRateAdjust 对齐), TestPlayOverlay 退出恢复 prevPitch。v295/v60 断言同步。
- 曲库: 屏蔽全局星数队列 (runStarQueue 调用/starProg 状态/头部进度全移除;
  libraryIndex.ts 导出保留, 已缓存星数仍随索引 reconcile 显示)。原因: 全库
  parseOsu+computeStarRating 太慢; 且星级就地写回经 starProg 依赖每张触发整表
  重过滤/重排/重渲染。连带修两个索引途中的选中问题:
  1) 选中占位条目 (key='dir/') 后该目录被索引 → 占位剔除 → 选中消失: 批次到达时
     把占位选中迁移到该目录第一个真实难度。
  2) 初始定位当前谱面后, 后续批次插入/剔除把选中行挤出屏幕: 索引途中定位 effect
     不消费 scrollToSelRef (每批重新居中), 索引完成才停; 新增 programmaticScrollRef
     区分程序/用户滚动, 用户手动滚动/点击立即脱离跟随。
- 验证: verifier/v296 (7 条); v290 头部断言同步; tsc -b / build 通过; 全量回归回基线
  (v28/v137/v138/v142)。

## v297 — 曲库索引提速: Worker 化 + trustNames 快路径 + UI 节流 (方案 A+B)
- 慢因分析: v290 全库索引对每个 .osu 都 getFile() stat (有缓存也一样, reconcile 靠
  size+lastModified), 1 万难度仅 stat 就要数秒~数十秒; 无缓存首次还要逐文件读文本;
  且每 50 文件一批就 setEntries(整表拷贝)+重过滤+重渲染, 索引期间主线程被渲染风暴
  占满 → "索引期间用不了"。v290 前的旧版只枚举目录名 + 懒解析, 所以秒开。
- 实现 (用户选定方案 A+B):
  - libraryIndex.ts: IndexScanOpts.trustNames 快路径 — 目录内 .osu 文件名集合与缓存
    一致即整目录复用 (纯 entries() 枚举, 零 getFile); 不一致才落慢路径逐文件 stat。
    同名内容变更快路径检测不到 → 手动「重新扫描」传 thorough=true 做彻底校验。
  - buildLibraryIndexAuto: FileSystemDirectoryHandle 结构化克隆交给
    libraryIndex.worker.ts (新建), 枚举/读文件/解析全部移出主线程, 批回传;
    prio 批粒度推送, isCancelled 即 terminate; 服务器直读模式 (无 native) 或
    Worker 创建失败回退原主线程 generator (buildLibraryIndex 本体保留)。
  - SongLibrary: startScan(h, native, thorough) 全调用点更新; 批次节流入
    pendingEntriesRef, 至多 250ms flush 一次 setEntries, 终态立即刷新; 扫描开始/
    卸载清定时器防过期 flush。
- 验证: verifier/v297 (14 条); v128 一处断言前缀匹配同步; tsc -b / build 通过
  (worker chunk 独立产出); 全量回归回基线 (v28/v137/v138/v142)。

## v298 — 测试游玩 HUD 皮肤贴图 + mod 持久化回归断言
- mod 记住: v294 已实现 (localStorage osu-editor:testplay-mods, useState(loadTestMods)
  初始化 + 切换即 saveTestMods), 下次打开测试游玩与重启 exe 都会恢复勾选; 本版在
  verifier 补回归断言, 代码无需改动。
- HUD 皮肤化 (skin.ts):
  - 新增字段 hit300/hit100/hit50/hit0 (判定弹出), scorebarBg/scorebarColour (血条),
    scoreDigits[10] (score-0..9) + scoreX (score-x); 全部可选/可空, 缺失回退原程序化
    文字/色条。
  - 双通道加载: public/skin 默认皮肤 (pending +20) 与用户皮肤目录 (total +20),
    @2x 优先走 fileVariants/skinScaleAdjust 既有约定。
- TestPlayOverlay 渲染:
  - 判定弹出: 有贴图按固有尺寸绘制 (@2x 减半, 上限圈径×1.2 防巨型皮肤图), 上浮渐隐
    不变; 无贴图回退彩色文字。
  - 血条: scorebar-bg 按固有宽高比绘制 + scorebar-colour 按 hp 裁剪填充; 缺失回退色条。
  - 分数/combo: drawSkinNumber 逐字取 score-0..9 / score-x, 任一字形缺失整串回退
    monospace 文字; acc 保持文字 (用户未要求)。
- 验证: verifier/v298 (13 条); tsc -b / build 通过; 全量回归回基线 (v28/v137/v138/v142)。

## v299 — 曲库索引期可用性: 文件名骨架列表 (取代占位条目)
- 反馈: 索引期间还是用不了 / 不要自动滚动 / 不要显示「索引中」/ 索引前也要显示
  难度名 / 索引前后左侧表现基本相同。
- 根因补强: v291 占位条目是一目录一行 (key='dir/'), 索引后替换为多难度行
  (key='dir/file') — key 变 → 选中丢、行数变 → 列表跳动; 且行上带「索引中…」标记。
- 实现:
  - libraryIndex.ts: difficultyFromFileName (osu 命名约定 "Artist - Title (Creator)
    [Version].osu" 纯字符串解析, 各段可缺) + enumerateDifficultySkeletons (纯枚举
    文件名, 零 getFile/读文本, prio 插队, 每目录 yield 让出主线程); LibraryIndexEntry
    新增 partial 标记。
  - SongLibrary startScan 无缓存分支改两阶段: Pass A 骨架先行 (行外观/key 与索引后
    完全一致, 可直接选中/双击打开); Pass B 全解析同 key 就地升级 (idxByKey),
    不换 key → 选中不丢/行不跳。落库剔除 partial (size=0 会触发下轮重解析)。
  - 定位 effect 回归一次性 (v296 的索引期跟随移除 — 行位置不再漂移, 无需跟随;
    用户手动滚动仍取消定位); 行渲染去掉「索引中…」占位样式, 骨架/真实条目统一外观
    (骨架右侧只显示谱师, BPM 解析后补上); 条件搜索排除 partial; 详情面板 partial
    分支显示文件名解析信息 + 「详细参数索引中」。
- 验证: verifier/v299 (12 条); v291/v296/v297 断言同步; tsc -b / build 通过;
  全量回归回基线 (v28/v137/v138/v142)。

## v300 — 测试游玩游玩区与编辑器同尺寸 + acc 皮肤数字
- 游玩区大小: TestPlayOverlay 原用 min(w/512,h/384)*0.95 居中公式, 与编辑器
  (RESERVED 111/92 预留 + PAD_Y 40 + 1.2 系数) 不一致 → 圆圈大小/手感不同。现将
  EditorCanvas.viewTransform 导出并在 overlay 的渲染与 toOsu 命中映射两处复用,
  同一公式同一参数 → 游玩区大小与谱面编辑器完全一致 (横屏下高度为约束, 全屏 overlay
  与编辑器主区算出同一 scale)。游玩区平移/缩放 (playfieldPan) 不套用 — 那是编辑
  导航辅助, 测试游玩始终完整游玩区。
- acc 皮肤数字: skin 新增 scorePercent/scoreDot (score-percent.png/score-dot.png,
  默认皮肤与用户皮肤目录双通道, @2x 走 fileVariants 既有约定); drawSkinNumber
  支持 '%'/'.' 字符, acc (如 97.50%) 整串皮肤数字右对齐, 任一字形缺失回退
  monospace 文字。
- 验证: verifier/v300 (8 条); tsc -b / build 通过; 全量回归回基线 (v28/v137/v138/v142)。

## v301 — F07 超长滑条冻结白屏+失色修复 + F05 旋转/缩放窗口实时预览
- F07 (P0): 拉超长滑条画面冻结白屏、恢复后物件失色。根因: sliderBodySprite 离屏位图
  尺寸无上限 — 放置预览可拖出游玩区数千 px, 包围盒 × 超采样 (最高 4) 分配数万 px 边长
  位图打爆 GPU 进程 (白屏), 恢复后各缓存贴图失效 (失色)。修复: MAX_DIM=8192 /
  MAX_AREA=8192×4096 上限, 超上限降超采样倍数 q (保底 0.05, 极端滑条变糊但永不冻结);
  退化路径 (w/h 非正) 保底 1×1 防 NaN; EditorCanvas 渲染主循环加 try/catch —
  单帧异常只跳过本帧, 不再杀死 RAF 循环 (此前一帧崩溃 = 永久白屏)。
- F05a: 旋转/缩放窗口实时预览 — store 新增预览会话 API (beginTransformPreview 备份选中
  物件几何 / previewTransform 回滚后按当前参数变换, 不入 undo / commitTransformPreview
  以预览前状态推一次 undo 并应用, 随后以提交态为新基准 / endTransformPreview 关窗回滚到
  最后提交)。TransformDialog 改值即时预览 (相对上次提交, 不叠加; 原点按基准态选区解析),
  应用按钮走 commit, 直接关窗 = 回滚。
- F05b (旋转点了无法应用): store 层回归测试证明旋转链路正常; 统一走预览提交后改值即见
  效果, 感知问题消解; 若仍复现需用户给重现步骤。
- 验证: verifier/v301 (单测 6 节 + 源码断言); v19/v209/v282 断言同步 (q 下限 0.05 /
  key 精度 3 位 / 对话框走 commitTransformPreview); tsc -b 通过。

## v302 — F02 选中滑条锚点被层裁剪 / F04 滑条尾限制 / F09 缩放卡死 / F11 框选拖出中断
- F02: 选中滑条后锚点/连线在矩形区域外被裁。根因: v246 选中装饰离屏层 (selLayer) 内容
  包围盒只含采样路径点, 贝塞尔控制点可远在路径包围盒外 (牵拉曲线但曲线不到达) → 画进层
  时被裁 (hover 预览画主画布不裁, 故 hover 能看全)。修复: 包围盒并入头 + 全部控制点。
- F04: 拖动滑条时尾端不受「限制物件在游玩区域内」约束。修复: 物件拖拽的共享 delta 按
  全部被拖点 (头 + 控制点 + 滑条尾路径终点) 钳到界内, 不再只钳头部; 已在界外的点不纳入
  (防 Begin 即越界的物件被强制拉回/卡死)。
- F09: 包围框缩放手柄拖动时, 单滑条任一锚点出游玩区就整组卡死 (applyScaleDrag 单滑条
  分支出界整体回滚)。修复: 改为钳制倍率让界内点留界内 (拖动继续, 到边界停住; 每点变换
  = origin + (p − origin)·s 逐点求允许倍率上限), 越界点不压回; 仅零长路径仍回滚;
  applyScaleDrag 加第 9 参 limitToPlayfield (默认 true), 关闭限制时不钳制不移回。
- F11: 框选 (物件/节点 marquee) 拖到 UI 区域中断。根因: v228 的 window 接管只接了
  物件/节点拖拽, 漏了 marquee; 且 onMouseLeave 排除列表也没有 marquee → 离开画布即
  收尾。修复: window mousemove/mouseup 与 onMouseLeave 排除列表三处补上 marqueeRef/
  nodeMarqueeRef。
- 验证: verifier/v302 (13 条源码断言); v49/v50 断言与单测同步 (出界回滚 → 钳制倍率,
  新增 Begin 越界可缩放/关闭限制不钳制用例); tsc -b 通过。

## v303 — F01 曲库基础字号增大
- 用户 1920x1080 仍嫌曲库字体小 (排除缩放因素, 直接上调基础字号): ROW_H 34→44;
  列表行主文本 text-xs→text-sm, 次级文本 10px→text-xs; 搜索框/排序/按钮/详情面板
  全文上调一档 (text-xs→text-sm, 详情标题 text-sm→text-base); 全文不再有 10px 文本。
- 验证: verifier/v303 (6 条); tsc -b 通过。

## v304 — F06 数值框滚轮调值 / F08 锚点快捷键变换 / F10 框选 Alt 配色
- F06: DraftNum 悬停滚轮直接调值 (勿需聚焦, 上滚 +step 下滚 −step, Shift ×10 / Alt ×0.1
  与拖动调值同款); React onWheel 是 passive 无法 preventDefault, 改挂原生非 passive
  监听, 每渲染重挂保持闭包新鲜; 聚焦态滚轮同步刷新 draft 显示。
- F08: 多选滑条锚点支持快捷键变换 — store 新增 rotateSelectedNodes/flipSelectedNodes
  (原点 = 锚点包围盒中心, 走 snapshotNodes+withRedPartners 快照, 红锚点成对不拆,
  resnapSliderLength 实时吸附, 一次操作一次 undo); App 快捷键与 Electron 菜单的
  rot-cw/rot-ccw/flip-h/flip-v 在有节点选区时作用于锚点, 否则维持物件选区 (游玩区中心)。
- F10: 框选配色随 Alt 实时切换 — altHeldRef 由 keydown/keyup/mousedown 同步 (blur 复位),
  渲染循环每帧读取; 普通 = 蓝虚线+半透明蓝填充 (77,243,255), 按住 Alt = 橙黄 (242,181,68),
  松开即恢复; 物件框选与节点框选同规则 (节点框选原固定黄色改为随 Alt)。
- 验证: verifier/v304 (单测 4 节 + 源码断言); tsc -b 通过。

## v305 — F03 stable 选中效果对齐实机 (圆环/边框高亮, 取代皮肤方框)
- 用户对比截图确认: stable 圆圈选中 = 橙黄圆环 (hover 另有蓝色圆环), 滑条选中 =
  sliderborder 蓝色高亮描边; v232 的 hitcircleselect 圆角方框与实机不符。
- renderer: 新增导出 drawSelectionRing (橙黄 #f5a623, 半径 1.06r, 线宽 0.14r 保底 2);
  drawSliderBodyOutline 加颜色参数并导出 (默认青 #4df3ff); drawSelectionDecor 的 stable
  分支改为 — 圆圈/转盘橙黄圆环, 滑条蓝色 (#4a90e2) 边框描边 + 头尾橙黄圆环;
  drawSelectionBox (皮肤方框) 移除 (皮肤 hitcircleselect 加载/程序化回退保留)。
- EditorCanvas: hoverObjRef 跟踪悬停未选中物件 (与 hoverSliderRef 同门控), stable 模式下
  画蓝色 hover 环 (滑条 = 蓝色边框描边, 与控制点预览叠加); 光标出游玩区清理。
- DisplayPanel「物件选中效果」选项文案 stable 选框 → stable 圆环, 描述同步。
- 验证: verifier/v305 (9 条); v232 断言同步重写; tsc -b 通过。

## v306 — F07 复查修复: 近共线三点圆弧 (头夹在两锚点间) 几何爆炸冻结白屏
- 用户补充复现路径: 不需拉长锚点 — 三点圆弧滑条让三点近共线且头夹在另外两锚点之间即可
  (thetaRange≈2π, 半径可达数万 px, 弧长逼近整个巨圆, v283 的 subPoints>=1000 兜底在
  r≲2 万时不触发)。几何全长爆炸 -> 放置/拖拽重吸附 (resnapSliderLength) 把 o.length 毒化到
  ~12.7 万 px -> 采样点 ~25 万 + 滑条身离屏位图数万 px (v301 上限内仍达 33.5M px ≈ 132MB)
  -> GPU 打崩冻结白屏, 恢复后贴图失效物件失色。
- 修复: 移植 lazer PathControlPointVisualiser.EnsureValidPathTypes — 3 点圆弧包围盒
  (circularArcBBox = CircularArcBoundingBox 移植: 起/终点 + 扫掠范围内四个基准角极值)
  宽 >=640 或高 >=480 时 perfectArcPath 运行时回退二次贝塞尔 (lazer 编辑器直接把该段转
  BEZIER, 同款形状取舍); v283 subPoints>=1000 兜底保留作双保险。放置预览/几何全长/重吸附
  全部收敛 (病态弧 geo 21795px -> 465px)。
- renderer sliderBodySprite: q 下限 0.05 顶破 MAX_AREA 的漏洞修复 — 改
  min(4, max(1,ss,0.005), 上限项), 上限永远优先 (v148 末端延长 length≫几何时包围盒可达
  数十万 px, 原下限会产生 50M px ≈ 200MB 位图)。
- 验证: verifier/v306 (tests.ts 8 条单测 + 源码断言); v301/v19 q 表达式断言同步; 全量回归回基线。

## v307 — 缩放窗口 x:y 比例固定
- TransformDialog 缩放模式新增「x:y 固定」复选框 (默认关): 锁定后改任一轴, 另一轴按当前
  factor:factorY 比例联动 (x=y 时即等比缩放); 联动走 changeFactor/changeFactorY, DraftNum
  拖动/滚轮 (F06) 调值同样生效; 联动值保留 4 位小数。实时预览 (v301) 自动跟随联动后的双轴值。
- 验证: verifier/v307 (6 条); tsc -b 通过。

## v308 — 选中效果修正: hover 不显示选中样式 + stable 选中覆盖原边框
- 用户反馈 (附 stable/本编辑器对比截图): (1) 悬停滑条/单点不该出现选中样式 (蓝边/黄环) —
  stable 悬停无效果; (2) stable 选中是橙黄环/蓝边「覆盖」原有 hitcircle 边框与滑条白边,
  v305 实现是在外面多加一圈描边 (原白边仍可见, 不对)。
- EditorCanvas: hoverObjRef 及渲染循环 hover 蓝环块移除 (v259 滑条控制点 hover 预览保留)。
- renderer drawSelectionRing: 弧半径 r*1.06 (圈外) → r - 0.3lw (外缘 ≈ r, 环压在 hitcircle
  白边上), 附 lw*0.6 外发光 (stable 光晕)。
- renderer drawSliderBodyOutline 加 cover 参数: stable 选中走 cover — 描边 0.96r 镂空 0.79r,
  环带 0.79..0.96r 恰好覆盖白边带 (paintSliderBody 白边 = 0.8125..0.922r) 不外凸, 外缘
  shadowBlur 10 蓝辉光; lazer 分支保持原外凸环 (r*2+5 / 镂空 r*2-1.5) 不变。
- 验证: verifier/v308 (11 条); v305/v232/v259 断言同步; 全量回归回基线。

## v309 — 框选/节点选区三 bug (CDP 实机验证)
- bug1: 按住 Alt 开始框选后中途松开 Alt, 框色变蓝 (v304) 但逻辑仍按节点框选 (选中滑条锚点)。
  新增 syncMarqueeMode: mousemove/mouseup 入口按当前 Alt 态迁移 marqueeRef <-> nodeMarqueeRef
  (转物件框选清节点选区; 转节点框选清物件选区 v265), 框选逻辑与框色始终一致。
- bug2: Alt 框选选中的红锚点无法单击取消 — 红锚点 = 重复点对, 框选同时选中两个下标, 而
  Alt+单击 nearestNode 只切序号在前的下标, 另一个仍选中。Alt+单击改整对切换 (已选整对取消/
  未选整对加入, v29 重复对不拆散语义)。
- bug3: 多选锚点的黄框拖拽无法拉到 UI 下 — CDP 复现: 按下点在黄框内但不在锚点 10px 内时,
  落到 hitTest 选中滑条并清掉节点选区, 转成物件拖拽 (物件钳制在游玩区内, y 到底边 384 即停)。
  修复: 按下点在节点黄框 dq 内也整组拖 (吸附锚 = 最近已选节点); 节点拖拽不钳制, 可拖出 UI。
- 验证: verifier/v309 (14 条) + probe-verify.mjs CDP 实机三场景全过; v266 断言同步; 全量回归回基线。

## v310 — 选中效果线宽微调 (用户嫌 v308 仍过粗)
- 圆圈橙黄环 (drawSelectionRing): 线宽 0.14r → 0.105r (75%), 保底 2 → 1.5;
  弧半径 r-0.3lw → r-lw (v310b, 用户截图确认 r-0.5lw 仍偏外) — 整环落在圆圈边缘内侧;
  外发光 lw*0.6 随线宽缩小。
- stable 滑条描边 (drawSliderBodyOutline cover): v308 的 0.79r..0.96r 粗环带 →
  0.81r..0.925r 精确覆盖原白边带 (paintSliderBody 白边 = 0.8125..0.922r, ±1% 余量防毛刺),
  即只是让滑条原有描边变蓝; 外缘 shadowBlur 10 蓝辉光保留。
- 验证: verifier/v310 (11 条); v305/v308 断言同步到新数值; 全量回归回基线 (v28/v137/v138/v142)。

## v311 — 圆圈橙黄环与滑条选中描边同宽并完全覆盖
- v310 的环 (lw=0.105r, 弧 r-lw → 环带 0.8425..0.9475r) 在滑条头内侧露出一段蓝色圆弧:
  蓝边带 0.81..0.925r 的下段 0.81..0.8425 未被环盖住。用户要求环宽 = 滑条边缘宽且全覆盖。
- drawSelectionRing: lw → 0.115r (= 蓝边带宽 0.925-0.81), 弧半径 r-0.5lw →
  环带 0.81r..0.925r, 与 drawSliderBodyOutline cover 的蓝边带逐点重合 — 滑条头/尾环恰好替换蓝边。
- 验证: verifier/v311 (5 条); v305/v308/v310 断言同步; 全量回归回基线。

## v312 — 波形漂移修复 (44100Hz 设备 +0.227% 线性漂移, 用户反馈"越往后越偏")
- 根因: computePeaks 的 `spb = Math.round(sr×msPerBucket/1000)` — 44100Hz 设备 44.1→44,
  每桶少算 0.1 采样, 波形相对时间轴线性拉伸 +0.227% (3:43 处 ≈508ms ≈ 148BPM 的 5/4 拍, 与用户反馈吻合);
  48000Hz 设备 spb=48 整数零误差 → 开发机 (48k) 无法复现。播放不经过分桶故不受影响 ("播放同步只有波形偏")。
- 定位过程: audio-probe.html 探针 (verifier/tools/) 在用户机器测得 AudioContext=44100Hz,
  文件 SHA-256/解码时长/首个非静音采样与本地完全一致 → 排除文件/解码差异, 锁定分桶取整。
- 修复: 分桶改逐采样 `b = floor(i×k)`, k = 1000/(sr×msPerBucket), 桶数 ceil(length×k), 任何采样率零漂移。
- 验证: verifier/v312 (44100Hz 50s 冲激落桶 50000 / 旧漂移位 50113 为空 / 60s 恰 60000 桶 /
  48000Hz 回归 / 22050Hz); v103/v112 兼容 (v103 T3 顺带发现 k 公式须含 msPerBucket 分母);
  全量回归回基线 (v28/v137/v138/v142)。

## v313 — 所有游玩区交互可拖到四侧 UI 下方 (节点包围框拉伸等)
- 用户反馈: 滑条点包围框拉伸拖拽仍无法拖到 UI 下方, 要求所有游玩区交互都支持。
- CDP 复现 (verifier/v313/probe-nodescale.mjs): 拖 bc 手柄到画布底+120px, 只应用了画布内 3 步
  (尾点 290→366), 出画布瞬间拖拽被结算。事件本身到达 window (capture 探针确认),
  真凶 = onMouseLeave 守卫列表漏了 nodeScaleDragRef/nodeRotateDragRef (onMouseUp 直接 commit/undo)
  与 panDragRef; 标记类拖拽 (自定义原点/网格中心/批量复制向量/对称锚点与轴点) 同样不在守卫内,
  且 window mousemove 转发也没接它们 (出 UI 即冻结)。
- 修复: 守卫补齐全部 18 个拖拽状态 ref; window mousemove 的 onMouseMove 转发条件补齐
  标记类拖拽 + 中键平移 (节点手柄拖拽 v117 已有独立转发分支)。
- 验证: CDP 探针通过 (尾点 290→481, 与全程位移换算精确一致); verifier/v313 (29 条);
  全量回归回基线。

## v314 — 修正 v311 选中环弧半径算术错误 (用户: "藍色的框對了 黃色還是太大")
- v311 以为弧半径 r-0.5lw 时环带落在 0.81r..0.925r, 但 r-0.5lw 是环带**中心线**,
  实际环带 = [r-lw, r] = 0.885r..1.0r — 整体偏外, 滑条蓝边下段 0.81..0.885r 仍露出。
- 修正: 蓝边带中心 = (0.81+0.925)/2 = 0.8675r, drawSelectionRing 弧半径改 r*0.8675
  (lw 保持 0.115r) → 环带 = 0.8675r±0.0575r = 0.81r..0.925r, 与蓝边带逐点重合。
- 验证: verifier/v314 (7 条, 含算术自洽断言); v311 断言同步修正 (注明当时的弧半径写错);
  v305/v308/v310 早已断言 0.8675r; 全量回归回基线。

## v315 — F16+F17: 变换对话框修正 (倍率默认1/角度默认0/xy固定持久化/旋转应用按钮)
- F16: 缩放窗口倍率输入默认 1 (原为空/上残值); xy 固定勾选 localStorage('tf-scale') 持久化。
- F17: 旋转窗口角度默认 0; 加「应用旋转」按钮 (带符号角度, 正=顺时针);
  选区切换时 endTransformPreview+beginTransformPreview 重开会话 (原预览残留)。
- 验证: verifier/v315; v307 断言同步。

## v316 — F18a/b+F20: Alt 层锚点高亮与 hover 预览守卫
- F18a/b: 新增 hoverNodeRef + refreshHover() (Alt keydown/keyup/blur 与 onMouseMove 共用);
  Alt 层画锚点高亮环 (未选橙黄 #f5a623 / 已选红 #ff6666, 半径 9);
  Alt+点击候选在清选区之前取, 且含 selected/selectedNodes 例外 (原点击即清选区无法加选锚点)。
- F20: hover 预览加 isVisibleAt 守卫 — 滚轮改时间使滑条离开视线后预览消失 (选中滑条保留)。
- 验证: verifier/v316; v259/v266 断言同步。

## v317 — F19: Alt+Shift 框选减选
- nodeMarqueeRef 加 subtract 标志 (仅 Shift 无 Ctrl/Meta 时 true); mousemove 减选分支剔除框内锚点。
- 验证: verifier/v317; v117/v277 断言同步。

## v318 — F24a/b: 放置幽灵注入渲染管线 + 右键完成保留滑条
- F24a: 放置预览不再画光秃幽灵, 改为构建 ghost 物件 (circle id:-1 / slider id:-2, 与落盘同公式),
  mergedWithPreview 合并视图按签名缓存 (ghostViewRef) — 预览外观与放下完全一致
  (完整 note 外观/follow point/连击数字联动); 幽灵滑条接管身/头时 drawPendingSlider 只画骨架;
  spinner 中心预览保留。
- F24b: 放置滑条右键 = 先落幻影点 (snapSliderCtrlPoint, 距末点≥8px) 再 finishSlider (对齐 stable;
  原为直接取消退出)。
- 验证: verifier/v318 + CDP 冒烟 probe-ghost.mjs (画面哈希变化/渲染循环存活/无异常);
  v44/v219/v241 断言同步 (v241 计数 4→6)。

## v319 — F28: Ctrl+点击插点对齐 lazer SliderSelectionBlueprint
- 门槛改为 hitTest(p)?.id === so.id (命中滑条身即插, 去掉 6px 上限 — 原离滑条稍远即取消选中);
  插入点为光标原位置 (raw = 未吸附坐标), 下标 = 最近控制点线段 (零长红锚点对跳过, 默认末尾段)。
- 验证: verifier/v319; v118/v240 断言同步 (insertSliderPoint 导入移除)。

## v320 — F22: 转盘最短 1 tick + 时间轴拖右缘改时长
- spinnerPlacementEnd 最短时长 1 拍 → 1 个吸附 tick (beatLength/beatSnap);
  上方时间轴拖转盘右缘改 endTime (stable 同款): hitTestTail 扩到 spinner,
  spinnerResizeRef 拖拽骨架 (beginDrag/commitDrag/undo), snapMs 吸附, 最短 1 tick。
- 验证: verifier/v320; v180 tests/check 同步 (新期望 2125/2250 等)。

## v321 — F18c/F21/F23/F25/F26: 固定键位分区/提示动态化/字体/网格保持/吸附快捷键
- F25: gridType 并入 grid-settings 持久化 (loadGridSettings 读/saveGridSettings 写),
  App.tsx 下拉改走 setGridType (原直接字段赋值不保存)。
- F26: Shift+数字1-8 直接设节拍细分 (e.code 防 Shift 变换键符; 先于 findHotkeyAction 拦截,
  防 Shift 松弛匹配误判 tool-select); 游玩区 Ctrl+滚轮循环 BEAT_SNAP_OPTIONS;
  上方时间轴 Alt+滚轮调锁定间距倍率 ±0.1 钳 0.1..10 (仅上时间轴 — 其他位置 Alt+滚轮仍是游玩区缩放)。
- F18c: 快捷键面板新增「固定键位 (不可修改)」静态分区 (Alt+点击/拖动/减选/Ctrl+插点/中键平移/
  滚轮组合/右键 等 10 条)。
- F21: hotkeys.ts 新增 hotkeyLabel(id) (当前生效主键展示名); 左栏工具/撤销重做 title/放置态指示/
  右栏提示块/Inspector 镜像·多边形按钮/TimingPanel 说明全部动态化;
  HotkeyPanel 改键/重置后 store.emit() 触发订阅组件重渲染。
- F23: MenuBar 菜单文本 13→15px (快捷键列 11→13px); SetupPage 标签 xs→sm/节标题 sm→base;
  TimingPanel 表格容器与说明栏 xs→sm/标题 sm→base。
- 验证: verifier/v321 (36 条); v119/v241 断言同步。

## v322 — F27: 左下角时间点击输入/复制 (stable Jump to time) + Ctrl+C 系统剪贴板带时间
- parser.ts: serializeHitObjectLine 单行序列化抽出 (serializeOsu 复用, 行为不变) +
  stableTimestamp "mm:ss:ms" 补零。
- store.copy(): 内部剪贴板不变, 另向系统剪贴板写 stable 文本 "mm:ss:ms (hitobject行)"
  每物件一行按时间排序 (可直接粘到 stable); 权限拒绝/非安全上下文静默忽略。
- BottomTimeline: 左下角时间点击 → 输入框 (初值 stableTimestamp 且全选可复制);
  parseJumpTime 支持 mm:ss:ms / ss:ms / 点分隔, Enter 跳转, Esc/失焦关闭, 按键 stopPropagation。
- 验证: verifier/v322 (24 条)。

## v323 — 曲库卡死修复 (用户反馈: 曲库改搜索后经常卡死, 无操作也卡死, 关不掉/杀不掉)
- 根因 1 (未响应+关不掉): /api/local-fs/* 处理器用 readdirSync/readFileSync/writeFileSync 同步磁盘 I/O。
  exe 索引曲库期间渲染端连发数千个 list/file 请求, Electron 主进程事件循环被占满 →
  OS 判窗口"未响应"且无法处理关闭/结束进程。修复: server/localFsCore.mjs 全改 fs.promises 异步,
  electron/main.cjs 与 vite.config.ts 两个挂载点 await; localFsCore.d.mts 类型同步。
- 根因 2 (无操作也卡死): 关闭曲库面板只清 flush 定时器, 不取消扫描 — 扫描生成器继续跑完
  (exe 服务器直读无 native 句柄 → 主线程回退路径), 用户回编辑器"什么都没做"时后台仍在
  连发请求+逐文件解析。修复: SongLibrary 卸载 cleanup 里 bump scanGenRef (批内取消, 先于写会话缓存)。
- 根因 3 (扫描过程本身卡死): parseIndexEntry 对 [HitObjects] 全量 split('\n').map(trim).filter
  三遍遍历 — 故事板谱 .osu 可达数十 MB/数百万行, 渲染主线程单文件数秒, 触发 Windows 未响应判定。
  修复: 首/末行改逐行扫描助手 (firstSignificantLine/lastSignificantLine, 碰线即返),
  20MB 故事板谱解析实测 ~6ms。
- 验证: verifier/v323 (静态断言 + 临时目录功能回归 config/list/file/write/404/403/并发 50
  + esbuild 现打包 parseIndexEntry 巨型/常规功能与耗时); v67 断言同步 (writeFileSync → fs.promises.writeFile)。

## v324 — F28 再反馈: 选中滑条插点仍落空 (重叠物件抢命中)
- 根因: v319 门槛 `hitTest(p.x, p.y)?.id === so.id` — hitTest 在多物件重叠命中时按
  「离 currentTime 最近」挑选 (pickTimeNearestHit), 选中滑条会被旁边时间更近的重叠物件
  抢走命中 → 插点落空 → 掉到通用分支 Ctrl+点击 toggleSelect/清空 → 丢选区。
  lazer 中选中物件的 SliderSelectionBlueprint 有输入优先级, OnMouseDown 先于其他物件
  处理 Ctrl+点击 → addControlPoint, 不经全局 hitTest 挑选。
- 修法 (EditorCanvas mousedown 插点块):
  1) 门槛改为直接测该滑条自身路径 (getSliderPath 采样点 + csToRadius 圆圈半径容差,
     含堆叠偏移), 不经 hitTest;
  2) 落空守卫: Ctrl+点击落空任何物件 = 不动选区直接 return; 命中其他物件仍 fall through
     走 toggleSelect (对齐 lazer ctrl+click 切换语义)。
- 保留 v319 语义: 光标原位置插入/最近线段下标/零长红锚点对跳过/v240 直线升级圆弧/SnapTo。
- 验证: verifier/v324 (12 条); v319/v118 断言同步修订 (旧 onBody=hitTest 断言 → 新形态)。

## v326 — F28 三次反馈: stable 语义, Ctrl+左键点击任何位置都添加滑条锚点
- 用户澄清: "不是无需 Ctrl，是 Ctrl+左键点击任何位置能添加滑条锚点" — stable 选中滑条后
  Ctrl+点击无命中要求; v319 (命中蓝图才插) 与 v324 (直接路径命中门槛 + 落空守卫) 均不符。
- 修法 (EditorCanvas mousedown): Ctrl 分支移除 onBody/hitTest 门槛与落空守卫, 直接插点;
  已有节点手柄优先 (nearestCtrlPoint 分支先行 return, Ctrl+点击白点 = 选中/切红不误插)。
  插入语义不变 (光标原位置/最近线段下标/零长红锚点对跳过/v240 直线升级圆弧/SnapTo)。
  hitTest(p.x,p.y) 调用点回落为 2 处 (mousedown 选中/拖动 + 右键删除)。
- 适配: v171 (3→2 调用点), v118/v319/v324 断言同步 (门槛存在 → 门槛移除)。
- 验证: verifier/v326 (11 条); tsc 通过。

## v327 — 上方时间轴转盘改灰色 (spinner 不参与 combo 染色)
- 需求: 转盘本身不染色, 时间轴中不应按 combo 上色。
- 修法: Timelines.tsx 物件绘制处 `o.type === 'spinner'` 用新增常量 SPINNER_GRAY (#8f8f8f),
  其余物件 comboColor 染色逻辑 (v31/v132/v201) 不变; fill/barFill 链路不变。
- 验证: verifier/v327 (4 条 + tsc); v31/v132/v201/v83 回归通过。

## v328 — Alt 按下/松开时选中物件/滑条点 hover 高亮不即时更新 (用户反馈)
- 根因: electron/main.cjs autoHideMenuBar:true + 原生菜单仍 setApplicationMenu (注释自述
  "Alt 可临时呼出原生菜单") → Windows 下按 Alt 唤出原生菜单并抢焦点, 窗口 blur → blur 处理器
  复位 altHeldRef → Alt 层 hover (v316 F18a 锚点高亮环 / v304 F10 框选配色) 按下/松开都无变化。
- 修法: EditorCanvas 全局 key 处理器对 Alt 键 preventDefault (keydown/keyup 共用 handler),
  阻止菜单激活的默认行为; 菜单 accelerator 全局快捷键不受影响; blur 复位保留作真正失焦兜底。
- 验证: verifier/v328 (6 条 + tsc); v304/v316 回归通过。

## v329 — 同时间点放置新物件自动删除旧物件 (stable 语义)
- 需求: 在已有物件的时间点放置新物件时自动删除旧物件, 与 stable 对齐。
- 修法: store.addObject 统一实现 — pushUndo 后先 filter 删同 start-time 旧物件再 push+sort
  (一次 undo)。addObject 全部 4 个调用点均为放置路径 (单点/滑条完成×2/转盘提交),
  粘贴/批量复制等不经此路, 不受影响。
- 验证: verifier/v329 (5 条 + tsc); v180/v188/v82 回归通过。

## v330 — 游玩区相关快捷键可改键 + Alt+滚轮行为随平移开关切换
- 需求: 没开游玩区平移时 Alt+滚轮 = 改锁定间距; 开了平移时 Alt+滚轮 = 游玩区缩放;
  且游玩区相关快捷键支持在快捷键绑定中调整。
- hotkeys.ts: 新增滚轮组合体系 (comboFromWheelEvent/isWheelCombo/matchesHotkeyWheel,
  方向不入键, 增减由动作内部按 deltaY 决定); 新动作分类「游玩区」: playfield-pan-drag
  (MouseMiddle) / playfield-zoom-wheel (Alt+Wheel) / distance-lock-wheel (Alt+Wheel);
  后两者语境互斥 (平移开/关) 经 conflictOk 豁免允许同键; pushMenuAccels 跳过滚轮组合。
- EditorCanvas: 平移拖拽 (mousedown) / 缩放滚轮 / 锁定间距滚轮全部改绑定匹配;
  onWheel 按平移开关分流 (开=缩放, 关=锁定间距, 钳 0.1..10)。
- Timelines: 上时间轴 Alt+滚轮锁定间距改 distance-lock-wheel 绑定匹配 (平移开关无关)。
- HotkeyPanel: 捕获态支持滚轮 (wheel 监听 passive:false, Esc 取消不变); 固定键位区移除
  中键平移/Alt+滚轮两条 (已可改键); 捕获提示加"滚轮"。
- 适配: v223 (button===1 → matchesHotkeyMouse), v229 (e.altKey → matchesHotkeyWheel),
  v321 (上时间轴 Alt 断言改绑定匹配/e.altKey 计数 1→0/固定区条目移除),
  v286/v289 (捕获提示与菜单跳过断言加滚轮)。
- 验证: verifier/v330 (19 条 + tsc); 上述旧验证器回归通过。

## v331 — 旋转窗口预览后直接点选其他物件: 旧物件不复原且不能撤销 (用户反馈)
- 根因 (竞态): 回滚靠 TransformDialog 的 React effect (v315 F17c), 但画布 mousedown 的
  beginDrag/pushUndo 在 effect 运行**之前**执行 → undo 快照带着预览态; mouseup 空拖拽
  store.undo() 把预览态顶回当前态 = "不复原 + 不能撤销"。功能复现确认 store 层原逻辑单独跑没事,
  必须 select→pushUndo→effect→mouseup-undo 全链才暴露。
- 修法 1 (store.ts): pushUndo 守卫 — 预览会话 (tfBackup) 中物件选区签名 (新增 tfSelKey/selKeyOf)
  已变 → 快照前同步 restoreTransformBackup。单点兜底覆盖所有选区变更路径 (画布点击/框选/
  时间轴/Alt 层直改 selected 等), 不依赖 React effect 时序; 同选区 pushUndo 不误触发。
- 修法 2 (TransformDialog): 选区切换时角度/倍率归零 (用户反馈: 选其他物件旋转角度不归零);
  对话框 effect 的 end/begin 保留作双保险。
- 验证: verifier/v331 (静态 8 条 + esbuild 打包功能全链复现 4 条 + tsc); v315/v301/v209/v210 回归通过。
  - 追加 (用户反馈 "縮放也是相同問題 / 取消選取不復原 / 新選物件不預設1倍"): 缩放与旋转共用同一
    tfBackup 预览会话, pushUndo 守卫与选区切换归零 (setFactor(1)/setFactorY(1)) 对缩放同样生效;
    v331 功能测试补缩放竞态与取消选取 (clearSelection) 路径; v120 pushUndo 断言窗口放宽 (前置守卫注释)。

## v332 — Alt 按下/松开 hover 高亮仍不即时刷新: 主进程拦截 Alt (v328 渲染端拦不住)
- 用户反馈: v328 后松开/按下 Alt 时选中的物件/滑条点仍无即时变化。
- 根因: Electron 原生菜单的 Alt 激活是 OS 层行为 (非 DOM 默认行为), 渲染端 keydown
  preventDefault 拦不住 — autoHideMenuBar 下 Alt 仍唤起原生菜单抢焦点 (blur 复位 altHeldRef)。
- 修法: electron/main.cjs 主窗口 before-input-event 拦截 Alt (e.preventDefault);
  DOM keydown/keyup 照常下发 (渲染端 refreshHover 链路不变), v328 渲染端 preventDefault 保留双保险。
  菜单 accelerator 无 Alt 组合 (grep 确认 0 个), 无快捷键损失。
- 注意: 此修复在主进程, 需重打包 exe 后实测确认 (静态验证器只能断言接线)。
- 验证: verifier/v332 (4 条); v328/v279/v280/v281 回归通过。

## v333 — Alt+框选中松开/按下 Alt 立即切换选区类型 (用户反馈: 要移动鼠标才刷新)
- 用户反馈: Alt+左键拖动框选 (锚点框选) 后松开 Alt, 应切为物件框选 (选中单点/滑条),
  但实际仍选中滑条锚点, 要移动一下鼠标才刷新。浏览器中同样复现 (非 v328/v332 的菜单抢焦点问题)。
- 根因: v309 的 syncMarqueeMode (框选类型随 Alt 切换) 只在 mousemove/mouseup 入口调用,
  Alt 键事件不触发; 且类型转换后选区也要等 mousemove 才按矩形重算。
- 修法 (EditorCanvas): 框选选区重算抽出 recomputeMarqueeSelection (光标取 cursorRef,
  节点/物件两种框选逻辑原样保留); keydown/keyup/blur 处理器在 altHeldRef 更新后即调
  syncMarqueeMode + recomputeMarqueeSelection — Alt 松开/按下零鼠标移动即时切换并重算。
- 验证: verifier/v333 (8 条 + tsc); v309/v304/v117/v277/v317/v316 回归通过。

## v334 — 节拍切分吸附补齐 5/7/9 + Ctrl+滚轮改 ×2/÷2 (soulten 反馈, 对齐 stable)
- 用户反馈 (截图): stable 节拍细分全集为 1,2,3,4,5,6,7,8,9,12,16 (我们缺 5/7/9);
  且 Ctrl+滚轮应为 ×2/÷2, ÷2 无相同值时往下(更小)取最近分割值, ×2 往上(更大)取最近分割值。
- 修法:
  1) sliderPath.ts BEAT_SNAP_OPTIONS = [1,2,3,4,5,6,7,8,9,12,16] (补 5/7/9);
     v219 滑条长度 1/2 吸附 (sliderLengthSnapDivisor) 的 includes 查找逻辑天然兼容, 无需改;
  2) EditorCanvas onWheel Ctrl 分支由「循环相邻档」改为 ×2/÷2:
     上滚 cur*2 取 find(v>=target) (无则钳 16), 下滚 cur/2 取 reverse find(v<=target) (无则钳 1);
     例: 3÷2→1, 5×2→12, 7÷2→3, 9×2→16。
- 无需改: App.tsx Shift+Digit1-8 位置索引映射与下拉框 map 均自动跟随新列表
  (Shift+5=1/5 等与 stable 列表顺序一致; 12/16 无键位, 与 stable 相同)。
- 验证: verifier/v334 (12 条 + 数值映射验证 + tsc); v218 断言同步为新列表/新映射; v321 Ctrl 分支断言同步。

## v335 — 左下角跳转框: 纯 ms 输入 + 粘贴物件文本跳转并选中; 复制文本改 lazer 格式
- 用户反馈 (soulten): stable 的 Jump to time 可打纯数字不用冒号 (126666 -> 02:06:666);
  复制出的文本与 stable/lazer 不一致, 且两种格式粘进左下角都不会选取复制的物件。
- v335b 纠正 (核对 lazer 源码 osu.Game/Screens/Edit/Compose/ComposeScreen.cs 后):
  初版误以为 lazer 复制 = 纯 .osu 物件行 — 实际 lazer Copy() 写系统剪贴板的只是
  getTimestamp() 文本, 物件本体走内部 JSON 剪贴板 (不落系统文本)。
- 修法:
  1) store.copy(): 系统剪贴板文本 = lazer 格式 "mm:ss:fff (combo号,...) - "
     (combo号 = computeCombos().index = lazer IndexInCurrentCombo+1, 按时间排序;
     时间戳取最早选中物件); 内部剪贴板逻辑不变;
  2) Timelines.tsx 跳转框: parseJumpTime 新增纯毫秒分支; submitComboSelection 解析
     lazer/stable 组合号格式并按 combo 序号从时间戳向后逐个选中 (对齐 lazer
     OsuHitObjectComposer.SelectFromTimestamp; 有选区时 seek 到时间戳之后首个物件);
     parseClipboardObjects 兼容粘贴 .osu 物件行 (含旧版 stable "mm:ss:ms (物件行)" 前缀格式),
     按 时间±1ms/坐标±2px 匹配选中 (坐标不匹配退回仅按时间); onPaste 从 clipboardData
     取原文 (单行 input 会吃换行) 解析为物件文本则立即处理并关闭, Enter 走同一入口。
- 验证: verifier/v335 (26 条 + 数值验证 + tsc); v322 断言同步 (复制格式/Enter 入口)。

## v336 — exe 下 Alt 按下/松开完全无反应 (框选颜色都不变): 只拦 keyUp + IPC 转发
- 用户反馈: 松开/按下 Alt 时选中的物件/滑条点仍无即时变化; 现在松开 Alt 后框选颜色都不变了。
- 根因 (CDP 实测定位, verifier/v336/cdp-v336-electron.mjs): v332 在 electron/main.cjs 的
  before-input-event 对 Alt 一律 preventDefault — Electron 中 preventDefault 会阻止事件下发到页面,
  渲染端 keydown/keyup 永远收不到 Alt, altHeldRef 恒定 false。
- v336 初版 (全拦 + IPC 双向转发) 实测仍失败: Windows 菜单激活发生在 Alt **松开**,
  keyUp 被 preventDefault 后不下发 DOM, 且实测 preventDefault keyDown 时 keyUp 连
  before-input-event 都不再到 — 松开态丢失。
- 最终修法 (实测通过): 只 preventDefault keyUp (拦菜单激活), keyDown 放行让页面走原生
  DOM keydown 更新 altHeldRef; keyUp 的松开态经 "alt-key" IPC 通道转发渲染端
  (preload onAltKey → EditorCanvas 订阅: altHeldRef + refreshHover + syncMarqueeMode +
  recomputeMarqueeSelection, 与 DOM keydown/keyup 同一套后续动作)。
- 验证: verifier/v336/check.mjs (静态 13 条 + tsc); cdp-v336.mjs (浏览器真实输入, 6 条);
  cdp-v336-electron.mjs (Electron 真实主进程链路, 4 条 — A1/B1 框选即时切换 + E1 只拦 keyUp)。
  注意: 需重打包 exe 后真实键盘实测确认 (CDP 注入事件与真实按键同走 before-input-event, 已尽力逼近)。
- 回归: v332/v333/v328 通过。

## v338 — 崩溃日志 (用户反馈 Ctrl+Shift+R/Ctrl+S 白屏, 本地无法复现)
- 用户反馈 (soulten): 按 Ctrl+Shift+R 白屏, Ctrl+S 也会; 重开后能进编辑页, 但开旋转/缩放窗口就白。
  本地无法复现 → 需要现场数据。
- 修法 (全链路崩溃日志):
  1) main.cjs: logCrash() 追加写 <userData>/crash.log (单条截 4KB, 文件超 1MB 重开);
     "renderer-error" IPC 收渲染端上报; render-process-gone (reason: crashed/oom/...) 与
     unresponsive 主进程直接落盘;
  2) preload reportError(msg) → electronBridge ElectronAPI.reportError;
  3) src/main.tsx 最早期装 window error + unhandledrejection 钩子 (仅 Electron),
     同消息 5s 节流 (渲染循环每帧抛错不刷屏), 单条截 3500 字。
- 用法: 让用户复现白屏后把 %APPDATA%/osu-map-editor/crash.log 发回来。
- 验证: verifier/v338 (12 条 + tsc); Electron 端到端实测: 页面抛错/未处理 rejection 均落盘
  (%APPDATA%/osu-map-editor/crash.log 拿到带堆栈的两条记录)。

## v339 — 最小字号规则: 缩放后视觉字号不低于 12px
- 用户规则: 即使窗口缩小 (v217 全局 zoom), 最小字号也不能低于 12px;
  soulten 指出快捷键面板 / 底部时间 / 倍速按钮 / 检查器「未选中物件」字小。
- 修法: index.css 的 v225 文本补偿规则全部改 `max(calc(原补偿), calc(12px / var(--ui-zoom,1)))`
  — 布局字号下限 = 12px/zoom, 视觉恰 12px; App 根容器新增 `--ui-zoom` 变量;
  独立窗口 (DraggableDialog/useCounterZoom) 反缩放后已是自然字号, 设 `--ui-zoom:1` 不参与换算。
- 注意: zoom=0.6 时 12px 视觉 = 20px 布局, 小窗口下文本相对控件变大, 窄栏可能换行/截断 — 用户明确接受的取舍。
- 验证: verifier/v339 (规则覆盖/数值断言 + tsc)。

## v340 — 密集谱面交互帧数: 物件场景静态层 + 选中装饰 sprite 缓存
- 用户反馈 (soulten): 框选到物件后一直拖曳帧数很低; 拖滑条甩动也低; 选滑条点拖曳稳 240。
- profile (verifier/v340/profile-electron.mjs, Electron production 构建, 1000 物件同屏合成场景):
  修复前 D1 物件框选/D2 拖滑条 renderPlayfield 每帧 ~20ms ≈ 21fps (D3 节点框选同场景也 20fps —
  差异根因是「同屏可见物件数」而非操作类型), CPU 热点 = 逐物件 save/restore/drawImage +
  选中装饰的 shadowBlur 弧/整层尺寸描边合成。
- 修法:
  1) renderer.ts 物件+followPoint 场景静态层 (sceneLayer): 键 = 时间+dataKey(dataVersion)+
     谱面引用序号+皮肤内容序号(新增 skinContentSeq, 异步贴图逐张填充单例的问题)+变换+
     显示设置+排除集签名; 命中时每帧 1 次 drawImage。播放/平移/幽灵预览 (bmRender!==bm) 走原路径。
  2) 拖拽/变换中的物件 (EditorCanvas 传 staticExclude: 物件拖拽取 selected∪dragRef.ids,
     节点拖拽取 selectedNodes 键集) 不进层, blit 后实时补画 (几何原地改动不 bump dataVersion)。
  3) 选中滑条描边 sliderOutlineSprite 逐滑条缓存 (invalidatePath 联动失效; 原每物件整层离屏
     清屏+双描边+shadowBlur); drawSelectionRing 改全局共享 sprite (原每物件 shadowBlur arc)。
  4) 关键 bug: staticScene 门最初用 !store.canvasDragging — 该标记在框选/拖拽时也为 true,
     恰好把需要缓存的场景全关了 (CDP __sceneDbg 键漂移计数定位)。
- 调试设施: window.__perfScene/__perfSel (渲染器分段), __perfTlA/__perfTlB (上下时间轴),
  __sceneDbg (静态层重建计数/键漂移); profile-electron.mjs 含 E0 静止对照。
- 效果 (同机 Electron): D1/D2 renderPlayfield 20ms → 0.16ms, fps 21→50 (打平 E0 静止底噪,
  剩余瓶颈是本测试环境软件光栅全幅合成, 真机 GPU 下上限更高); A/B/C 场景仍 240 满帧。
- 验证: verifier/v340/check.mjs (渲染耗时阈值 + 静态层重建次数 + 物件仍渲染像素兜底 + tsc);
  全量回归回到基线 (v28/v137/v138/v142 为既有失败); v225/v232/v27/v45/v305/v308/v310/v311/v314
  的源码模式断言随重构更新 (语义断言保留)。

## v341 — 全选物件掉帧到 1fps (大选区拖动)
- 用户反馈 (soulten): 全选物件后掉帧到 1fps; 选取框拖曳/拖滑条甩动帧数低 (v340 已修框选静止态)。
- profile (verifier/v341/repro.mjs, Electron production, 1000 物件同屏密集场景):
  全选静止已被 v340 修好 (sel 0.25ms); 全选拖动仍 25fps — 剩三个热点:
  1) 物件拖拽未做 rAF 节流 — CDP 以 250/s 灌 mousemove 时每事件全量 apply+emitSelection
     (React 面板重渲染), 同帧重复执行; 2) 选中装饰层 selLayer 键含 getVersion (v250),
     拖拽逐帧 bump → 千件装饰逐帧重建实测 40ms+/帧; 3) 拖拽应用循环逐 id find 是 O(n²),
     滑条尾每 mousemove new SliderPath。
- 修法:
  1) 物件拖拽 rAF 节流 (同 v264 节点拖拽): mousemove 只记 dragRef.pending, 帧循环
     applyObjectDrag 每帧最多应用一次; onMouseUp flush 末帧落点再 commitDrag。
  2) 平移拖拽层 dragLayer (renderer.ts): 全体同 delta (uniform) 时被拖物件合成独立层,
     每帧按 (当前位移-构建时位移) 仿射偏移 blit; follow point 两端都被拖的进层 ('both'),
     恰好一端的实时补画 ('xor')。界外钳制分歧 (uniform=false) 回退 v340 实时补画。
  3) 选中装饰层 selTranslate: 拖拽集覆盖整个选区时, 装饰层用稳定键 (dataVersion) 构建一次,
     同位移差 blit (层结构 +bx/by 记录构建时位移)。
  4) 按住未拖动 (moved=false) 不再排除重建 — 物件仍在原位, 静态层内容本就正确
     (此前全选按住不动也每帧全量重画千件, 19ms/帧)。
  5) 拖拽起点预算 objs 映射 (杀 O(n²) find) 与 tails 滑条尾点 (杀逐帧 new SliderPath);
     objectSnapPoints 目标预算收进 objectSnapEnabled 开关内。
- 效果 (同机 Electron, 1000 物件同屏全选拖动): renderPlayfield 20ms → 2ms, 装饰层 41ms → 1ms,
  mousemove 处理 3.2ms → 0.37ms (节流); fps 2 → 40 (合成极端场景+CDP 事件 flood 下限,
  真机更高)。稀疏 2000 物件全选静止稳 240fps。
- 调试设施: window.__dragPath ('translate'/'live-exclude'), __dragState (moved/uniform/dx/dy/n),
  __perfMove (拖拽应用分段)。
- 验证: verifier/v341/check.mjs (全选静止 render<1.5ms / 未拖动不进排除层 / 拖动走 translate 层
  且 render<4ms,sel<2ms); v55/v235/v245/v302 源码模式断言随重构更新 (语义保留); 全量回归。
- 已知边界: 密集场景静止帧数上限 (~53fps) 由测试环境软件光栅全幅 blit + 上时间轴每帧重画
  (tlA ~5ms, 暂停时也逐帧重绘) 决定, 非本次范围; 真机 GPU 下上限更高。
- 环境敏感 (v349b 回归实测): v340/v341 是硬件/谱面依赖的性能断言 — GPU 被占 (如本地跑
  LLM, 显存 43GB) 时 v341 全选静止 renderAvg 可到 150ms 级假失败; v340 重建计数依赖
  测试基准谱面 (最近打开的谱面) 的 CS/边界钳制行为, 换谱面后拖到边缘可能走 live-exclude
  实时变异路径 (dataKey 逐次 bump) 导致 rebuilds 4 > 2 假失败。判读时先确认 GPU 空闲
  且基准谱面未变, 失败需用 v340 探针思路 (dump __sceneDbg diff 逐字段) 区分真假回归。

## v342 — hover 滑条点预览消失时机对齐 stable
- 用户反馈 (soulten): 00:16.861 结束的滑条到 00:17.639 还能看到控制点连线, stable 最后出现
  在 00:17.083 (≈ end+222ms)。
- 根因: hover 预览/Alt 锚点环的可见性走 isVisibleAt — 暂留模式 (打击动画关+点击特效开) 下
  滑条残留窗是 HIT_LINGER(800ms), 预览跟着多挂 ~560ms。
- 修法 (EditorCanvas): hover 滑条点预览与 F18a Alt 锚点环的结束侧门控收紧为
  time <= hitObjectEndTime(bm, o) + HIT_FADE(240) (起始侧仍按 preempt), 选中滑条装饰不受影响。
- 验证: verifier/v342/check.mjs (暂留模式单滑条: end+100ms hover 预览像素差存在,
  end+500ms 消失; 旧门控下 end+500ms 断言必挂, 有判别力); v316 F20 源码断言同步更新。

## v343 — Alt+Shift 节点框选改 toggle (可加可减)
- 用户反馈 (soulten): alt+shift 框选碰到已选取的滑条点取消选取是对的, 但框到未选中的应该加入
  — 「現在變成橡皮擦了只能減少不能增加」。
- 修法 (EditorCanvas recomputeMarqueeSelection): subtract 分支从纯减选改对称差 —
  框内已选剔除 + 框内未选加入 (base∪keepNodes 与框内集合 XOR)。
- 验证: verifier/v343/check.mjs (Electron 功能: 预选 idx1, 框 idx1+idx2 → 得 {2}; 同框再来
  一次 → 还原 {1}); verifier/v317 断言更新为 toggle 语义。

## v344 — 旋转/缩放窗口对含单点的选区白屏
- 用户反馈 (soulten): 「旋转...」窗口对单个单点旋转会白屏 (0.1.3 就有; 此前「Ctrl+Shift+R /
  开启旋转或缩放视窗就白掉」同根因)。
- 根因: store.beginTransformPreview 备份选中物件几何时 deepCopy(o.curvePoints) — 单点/转盘
  curvePoints=undefined → JSON.stringify 得 "undefined" → JSON.parse 抛 SyntaxError;
  异常发生在 TransformDialog 的 useEffect (开窗即触发) → 无 ErrorBoundary, React 整树卸载,
  #root 清空 = 白屏。滑条有 curvePoints 数组不触发, 所以表象是「含单点才白屏」。
- 修法: deepCopy 加 undefined 防御 (store.ts:39) + beginTransformPreview 缺省不拷贝。
- 验证: verifier/v344/check.mjs (Electron: 单点选中开旋转窗/输入角度预览/应用/缩放窗同路径,
  全程无异常 + #root 存活; 混合选区旋转 90° 位移符合手算; 另确认 DraftNum 选择器用
  data-conv 而非 data-tf — data-tf 是左侧栏 Inspector NumIn 的)。

## v345 — 不能撤销到上次保存 (undo 链卫生重构)
- 用户反馈 (soulten): 「有時候會遇到不能撤銷到上次保存」(确认远未到 200 步上限)。
- 调查结论 (对照本地 lazer 源码 D:\Projects\osuMapEditor\osu):
  lazer 同样存完整谱面快照 (LegacyBeatmapEncoder 编码 .osu 文本 byte[], 上限 50, 回滚用
  DiffPlex diff-patch 保留对象引用) — 差距不在快照粒度, 在漏记路径/去重/事务边界。
  我们的三类真实根因:
  - A 类 (主因): editor 段在快照/脏指纹内, 但 beatDivisor (set beatSnap, store.ts) /
    timelineZoom (Timelines Ctrl+滚轮/+-按钮) / distanceSpacing (Alt+滚轮/左侧栏滑条/输入框)
    / gridSize (App GridSpacingInput) 全部直写只 emit 不 pushUndo — 保存后任何一次这类高频
    操作 → 栈底永远 ≠ 保存指纹, 脏标记永不消。
  - B 类: 变换预览会话的洞 — v331 的 pushUndo 守卫只覆盖「选区变化」; 预览中按编辑快捷键
    (App onKey 不屏蔽变换窗口) 或 Ctrl+S (save 存预览态指纹) 都会让撤销链错位。
  - C 类: 空拖拽收尾 store.undo() 把当前态塞进 redoStack (垃圾 redo 项), 且拖拽按住期间
    有快捷键入栈时会误弹别人的快照。
- 修法:
  1) store.setEditorField 统一入口 (4 个字段全部入 undo; 同字段 800ms 连写合并一条 —
     滚轮/输入框连发不刷屏; App/Timelines/EditorCanvas 共 8 处调用点改造)。
  2) pushUndo 无条件先 restoreTransformBackup (移除 v331 selKey 守卫, 选区不变也安全);
     save() 同样先回滚预览再序列化。
  3) App onKey: transformDialog 开着时屏蔽编辑类快捷键 (放行 save/窗口切换/Esc 关窗)。
  4) store.cancelDragNoop: beginDrag 记录栈深, 空拖拽收尾仅当快照仍在栈顶才静默弹出
     (不进 redoStack), 否则回退 undo(); EditorCanvas 11 处 + Timelines 4 处替换。
  5) 备注: store.updateObject (无 pushUndo 无 emit) 确认为无调用方的死代码, 未启用, 保留待清理。
- 注: 未做 lazer 式「入栈指纹去重」— 我们是 push-before-mutate 模式 (beginDrag 先快照后改),
  入栈时无法知道操作是否有改动, 去重只能在操作后做, 而 emit 时机不统一风险大; 用
  cancelDragNoop + 各方法 guard-先于-push 的定点清理达到同等效果。
- 验证: verifier/v345/check.mjs (Electron: 改细分→放物件→撤销到底=干净基线; timelineZoom
  连写合并一条; 预览中入栈不带预览态; 空拖拽不污染 redo; 预览中 Delete 被屏蔽)。
- 旧断言同步: v32/v49/v117/v320 (空拖拽收尾 store.undo→cancelDragNoop)、v45/v56/v57/v321/v330
  (distanceSpacing/gridSize 直写→setEditorField)、v331 (selKeyOf/tfSelKey 签名守卫段改断言
  v345 无条件回滚+cancelDragNoop, 功能竞态链复测不变)。
- 插曲: 本批编辑曾把 9 个文件整文件 CRLF 化, 导致读源码类 verifier 批量假失败 (详见
  DEVELOPMENT.md 坑 #25); 已统一转回 LF 并加排查纪律。

## v346 — 多语言模块 (简体中文/繁體中文/English)
- 需求: 所有显示文本走多语言翻译, 先支持简中/繁中/英文三种。
- 架构 (对齐本地 lazer 源码 osu.Framework.Localisation 的 TranslatableString 方案):
  调用点携带「符号键 + 内联英文原文」`t('app.undo', 'Undo')`, 语言词典按符号键覆盖,
  缺失回退英文原文; 符号键稳定, 改文案不破坏翻译, 加语言=加词典。
  - src/i18n/index.ts: translate/tNow (非 React)/useT (useSyncExternalStore 订阅, 切换全树刷新);
    持久化 localStorage 'i18n.lang'; 默认 ?lang= > 存储 > navigator.language 探测;
    debug 语言 (?lang=debug) 渲染 [[key]] 暴露未接入文案 (lazer debug locale 同款)。
  - zh-CN: dicts/zh-CN/ 15 个功能分片 (693 key), zhCN.ts 聚合。
  - zh-TW: zhTW.ts 键级覆盖 → 否则对 zh-CN 译文做术语替换 (s2t.applyTwPhrases:
    默认→預設/文件→檔案/鼠标→滑鼠/复制→複製 等) + 逐字转换 (s2t.S2T_TABLE 223 字映射
    + S2T_SAME 同形字集, 覆盖词典全部 595 用字)。
  - en: 无词典 (内联英文原文即译文, 同 lazer)。
- 改造规模: 30+ 文件 ~5700 字 CJK 全部接入 (15 个并行批次, 各带分片); 动态文本域
  (hotkeys 注册表 51 动作+9 分类/StreamDialog 5 曲线/VolumePanel 3 行) 采用「数据带英文
  字段 + 显示处 t(前缀+id, en)」模式; 持久化数据名 ('默认皮肤'/'未分类') 数据不动、
  显示时匹配翻译。
- Electron 原生菜单: main.cjs 内嵌三语标签表 MENU_LABELS + 新增 menu-lang IPC
  (preload menuLang / electronBridge 类型), electronMenu.ts onLangChange 订阅上报,
  切换语言主进程重建菜单 (onMenuDefinition 推送, 自绘 MenuBar 自动刷新)。
- UI: 页签栏右侧 LangSwitcher 下拉 (Globe 图标)。
- 跨文件契约: App 用 startsWith(t('app.save_failed')) 判保存状态红/绿,
  store.save_failed 译文必须以其开头 (en+zh 双语成立, verifier D 段断言)。
- 验证: verifier/v346/check.mjs — A 静态 key⊆词典+英文原文一致; B 无闲置 key;
  C src(i18n 外) 无 CJK 字符串残留 (白名单: hotkeys 注册表数据/持久化数据名);
  D 动态前缀域+菜单 IPC+save_failed 契约; E s2t 覆盖率 100% + esbuild 转换抽样
  + translate 回退链真跑; F tsc; G Electron CDP 四语言切换 DOM 断言+持久化+切换器跟随。
- 旧断言同步 (59 个 verifier): 断言中文字面量的旧 verifier 批量失效, 全部改为
  「源码存在 i18n key (+英文原文/插值参数) + zh-CN 词典分片译文正确」双重断言,
  Electron 菜单类改为 mT("menu.*") + main.cjs MENU_LABELS 译文断言; 语言无关,
  验证意图不变, 无真回归, 未动生产代码。v343 为并行负载下的 flaky (CDP 运行时类,
  不断言文本)。

## v347 — skin.ini SliderBorder 始终生效 (不再挂「使用皮肤颜色」开关)
- 需求: 未选中滑条边框应读 skin.ini 的 SliderBorder (例:
  F:\Backup\D\osu!\Skins\- (RX) Fantastical Evening Star\skin.ini 的 SliderBorder: 82,82,82),
  此前始终纯白。
- 根因: v132 起解析 (skin.ts parseSkinIniColours) 与渲染 (renderer.ts sliderBodyColors)
  链路都在, 但 SliderBorder 的取用被包在 displaySettings.skinColors (显示设置「使用皮肤
  颜色」, 默认关) 分支内 — 开关不开就读不到。
- 决策 (对齐 osu! 行为): SliderBorder 移出开关分支始终生效 —
  `skin.sliderBorder || bm.colors.sliderBorder || '#ffffff'`; 「使用皮肤颜色」开关现在
  只管 combo 颜色与 SliderTrackOverride。DisplayPanel 该项描述文案同步
  (descEn 注明 SliderBorder always applies regardless of this toggle;
  zh-CN display.skin_colours_desc 同步)。
- 验证: verifier/v347/check.mjs — 源码形态断言; esbuild 真跑 parseSkinIniColours 读
  真实 F 盘 skin.ini 断言 #525252/#000000/Combo #ad3cbf,#599eff (文件不存在 soft-skip);
  CDP 像素实测 (滑条体中点法线 0.87r 探针): skinColors=false 下 白(243,243,243) →
  注入 sliderBorder='#525252' 重新 load → 灰(79,79,79) → 还原 → 白, 证明开关关闭时
  也生效且滑条贴图缓存按 border 作 key 无残留; tsc。

## v348 — SliderBorder 优先级随「使用皮肤颜色」开关翻转
- 用户修订 (v347 规则的更正): 开「使用皮肤颜色」优先 skin.ini SliderBorder, 否则用谱面
  sliderBorder, 谱面没有则用皮肤的, 皮肤没有则用默认 — 即开关是「谁优先」而非「是否生效」。
- 修法:
  1) renderer.ts sliderBodyColors: border 移回分支内并按开关翻转优先级 —
     开: skin > bm > '#ffffff'; 关: bm > skin > '#ffffff' (track 逻辑不变)。
  2) parser.ts 去除 `bm.colors.sliderBorder = '#FFFFFF'` 回填 — 回填会让关开关时谱面侧
     永远非空, 皮肤回退轮不到; 留空 ('') 表示谱面未定义, 渲染层走回退链 (全 src 仅
     renderer 消费该字段, 序列化器本就不写 SliderBorder, 无其他影响面)。
  3) DisplayPanel/词典描述再次同步 (开: 皮肤优先; 关: 谱面优先; 未定义回退另一侧再默认)。
- 验证: verifier/v347/check.mjs 修订 — CDP 像素补优先级段: 关+谱面红/皮肤灰 → 红;
  开 → 灰; 开+皮肤 null → 红; 回退链原段保留。v19 断言同步为新关分支形态; v132/v346 复跑。

## v349 — 默认英文 + 首次启动先选语言
- 需求: 默认语言改英文; 首次启动最先选语言。
- 修法:
  1) i18n/index.ts: detect 链改 `?lang= > localStorage > navigator.language 探测 > 'en'`
     (v349 初版去掉探测; v349b 应用户要求放回, 仅作存储之后的回退, 末位默认仍是 en);
     新增 isLangUnset() (无 ?lang= 且无存储 = 首次); setLang 改为未变化也先落盘
     (首启默认 en 时用户选 English 也必须持久化, 否则下次启动还弹浮层)。
  2) 新组件 LangFirstRun.tsx: isLangUnset 时渲染 z-[9999] 全屏浮层 (盖 FirstRunWizard/曲库),
     标题三语并列 (translate 强制三语言各渲染同一 key, 不依赖当前语言), 三个原生名按钮
     (data-lang-pick 探针); 选后 setLang+关闭; onLangChange 订阅外部改语言也关闭
     (LangSwitcher/verifier __osuSetLang 途径)。App.tsx 挂在 UnsavedDialog 之后。
  3) zh-CN 词典 app 分片加 app.lang_first_title='选择语言' (繁體走 s2t 自动转换)。
- 验证: verifier/v349/check.mjs — A 源码形态 (探测链顺序/setLang 先落盘/词典 key);
  B CDP: Page.addScriptToEvaluateOnNewDocument 固定系统语言 (en-US → 界面英文; zh-TW →
  探测生效界面繁體且浮层仍在), 点繁體 → 浮层消失+持久化, 再 reload → 浮层不再出现;
  C tsc。注意 reload 等待用「旧页置标记, 新页标记消失」判定, 否则 waitReady 会命中
  reload 前的旧页 DOM (本次踩过)。
- 旧断言同步: v346 复跑通过 (新增词典 key 有 LangFirstRun 调用点, 非闲置)。

## v350 — 右上角「刷新谱面」按钮 (外部修改后从磁盘重载)
- 需求: 在 osu! 本体/记事本等外部修改 .osu 后, 一键重新加载当前谱面更新表现。
- 修法 (App.tsx):
  1) 页签栏右侧按钮 (RefreshCw 图标, data-reload-map-btn, 显示设置/语言切换旁);
     store.mapSource (v67 记录的谱面磁盘来源: 目录+文件名) 为 null 或重载中时禁用。
  2) reloadMap: guardUnsaved 确认 (未保存改动丢弃) → loadDifficulty(src.dir, src.fileName)
     重读原文件 → store.load(..., src) (mapSource 不变, 保存仍写回原文件) →
     seek(min(原当前时间, 末物件 endTime+5s)) 尽量保留编辑位置; 失败 alert。
- 验证: verifier/v350/check.mjs — A 源码形态; B CDP: 按钮可用性、点击后 beatmap 对象
  更换、当前时间保留 (60000→60000)、mapSource 不变; C tsc。无磁盘来源时断言禁用态
  并 soft-skip 功能段。s2t 补同形字「刷」「磁」(v346 覆盖率), v346 复跑。

## v351 — 左栏配色统一 + 时间轴药丸字号缩放补偿
- 用户反馈 (soulten 两图): 图一左栏「颜色有点杂」; 图二分辨率缩小后上方时间轴样本药丸
  ($xx)/SV 药丸 (0.00x) 文字超小。
- 配色 (App.tsx, 按用户指定):
  1) 曲库按钮平时无颜色 (bg-white/10, 跟皮肤一样) — 原 pink-500/30;
  2) 工具激活态 (选择等) 改用曲库原颜色样式 bg-pink-500/30+border-pink-400/40 (保留 font-bold),
     原亮粉 bg-pink-500;
  3) 锁定间距高亮 cyan → amber (同锁定物件), 倍率滑条 accent-cyan-400 → accent-amber-400;
  4) pattern 高亮 red → emerald (同波形)。
- 字号 (Timelines.tsx): 新增 pillFont(base) = `bold ${max(base×textZoomComp, 12/uiZoom)}px`
  — 与 CSS 文本同规则 (index.css v225/v339), 视觉字号 max(base×textZoom, 12px) 不低于 12px。
  样本药丸 (原固定 10px) 与 timing 药丸 (原固定 9.5px) 的绘制与命中测试全部改走 pillFont
  (命中不同字号会点不中); 药丸高度随字号下限撑高 (timing 13→max(13,12/z+2), 样本
  14→max(14,12/z+2)), 撑高后 timing 药丸 py 上抬防裁出画布。文本/测宽缓存 key 含 font
  字符串, 缩放换档自动分桶无串扰。
- 验证: verifier/v351/check.mjs — A 源码形态 (四处配色类名 + pillFont 规则 + 绘制/命中
  同式); B CDP DOM 类名实测 (曲库无粉/选择 pink-500/30/锁定间距 amber/pattern emerald,
  按钮定位按文本正则三语兼容, 不依赖当前语言); C tsc。v149 断言同步 (accent-cyan→amber);
  v108/v86/v191 复跑。

## v352 — 滑条限界改「头/尾中心」+ 页签快捷键 F1/F2/F3
- 用户反馈: 1) 开「限制物件在游玩区域内」时滑条限制的是滑条点, 应该只限制头尾的中心;
  2) compose/timing/song setup 加快捷键 F1/F2/F3。
- 限界 (EditorCanvas 物件拖拽共享 delta 钳制): 钳制点集从「头+全部控制点+滑条尾」
  (v302/F04) 收窄为「头+滑条尾中心」— 控制点出界成形合法 (单节点拖拽 v29 起本就不钳);
  已在界外的点不纳入钳制的规则不变。节点拖拽/节点组拖拽/缩放旋转变换路径本就不含
  控制点钳制或走包围盒语义, 未动。
- 快捷键: hotkeys 注册表导航组新增 tab-compose/tab-timing/tab-setup (F1/F2/F3, 可改键,
  快捷键面板自动列出); App onKey 分发 setTab('edit'/'timing'/'setup'); 页签按钮加
  hotkeyLabel 提示 (compose F1 / timing F2 / song setup F3); zh-CN 词典三个动作 key。
- 验证: verifier/v352/check.mjs — A 源码形态; B CDP 按键实测 F2→timing/F3→song setup/
  F1→compose (激活页签按 bg-[#2563eb] 判定); C tsc。v302 F04 断言同步为 v352 语义
  (钳制块内不含 orig.curve); v53/v217 断言随 v351 药丸高度/导入同步; v302/v53/v217/
  v346/v286 复跑。

## v353 — 显示设置「滑条渐变轨道」开关
- 用户需求: 显示设置加开关, 滑条轨道中心亮、边缘暗的径向渐变 (附 lazer/stable 截图);
  不叠多层 mesh, 可用 shader — 本项目渲染器为 Canvas2D, 改为离屏贴图构建时多层描边实现,
  bodyCache (v19) 按物件缓存, 逐帧零成本。
- 公式 (本地检出 D:/Projects/osuMapEditor/osu/.../LegacySliderBody.cs + LegacyUtils.cs,
  InterpolateNonLinear 默认 Easing.None 即线性): 轨道 [border 内缘 0.8125r, 圆心] 线性渐变,
  外缘 = framework Darken(accent, 0.1) (c*0.95-25.5), 圆心 = legacy 私有 lighten(accent, 0.5)
  (amount 先 *0.5, 即 framework Lighten 0.25: c*1.125+63.75); accent = SliderTrackOverride
  ?? combo 色; 轨道整体 Opacity(0.7) 沿用既有 destination-out 0.3 步骤。
- 实现 (renderer.paintSliderBody): 开关开时轨道改 24 层 destination-over 描边离散逼近渐变
  (先窄/亮后宽/暗 — destination-over 后画垫底); 关时保持 v19 纯黑轨道 (默认)。
  滑条身贴图缓存 key 与静态场景层 key 均含开关位, 翻转即时生效。
- displaySettings 加 sliderGradientTrack (默认 false) + DisplayPanel 开关行 + zh-CN 词典
  (AGENTS.md 同期新增「参考 osu! 源码」节: lazer 本地检出路径, 禁抓 GitHub)。
- 验证: verifier/v353/check.mjs — A 源码形态; B CDP 像素实测 (红轨道: 关时中心/边缘
  亮度差 0; 开时中心 168,37,38 vs 边缘 156,15,16, 中心 G 通道与亮度显著更高); C tsc。
  v346/v132/v19/v340-342 复跑。

## v354 — 滑条轨道色走边框同款优先级翻转
- 用户反馈: v353 渐变轨道效果不错, 但轨道颜色需要走类似滑条边框的逻辑 (v348)。
- sliderBodyColors 的 track 此前: 开 = 皮肤 > 谱面 > combo 色; 关 = 谱面 > combo 色
  (完全不查皮肤 SliderTrackOverride)。改为与 border 同一套翻转:
  开: 皮肤 > 谱面 > combo 色; 关: 谱面 > 皮肤 > combo 色 (缺省互相回退, 都没有才 combo 色)。
- 验证: verifier/v354/check.mjs — A 源码形态; B CDP 像素 (渐变轨道开, 探滑条体中心:
  关+谱面红/皮肤蓝 -> 红; 关+谱面无 -> 蓝 (新增回退); 开+两边都有 -> 蓝; 开+皮肤无 -> 红);
  C tsc。v347/v353/v132/v346 复跑。

## v355 — 重新对齐Bookmark区间 + 上方时间轴书签细蓝线
- 用户需求: 1) Timing 菜单「重新对齐当前Timing区间」下面加「重新对齐Bookmark区间」;
  2) 上方时间轴补充 bookmark 显示 — 位于 note 下方的细蓝线, 高度与上方时间轴相同。
- resnap (store.timingResnap scope + 'bookmarks'): 区间 = 最后一个 <= 当前时间的书签 ->
  下一个书签 (之前无书签从头起, 之后无书签到尾; 无书签不动作), 物件 time/endTime 吸附
  生效红线节拍网格 (复用原主体, 含 v285 跨红线就近规则), 一次 undo。
  链路: main.cjs 菜单项 (resnap_current 之下, 三语文案) -> bridge timing-resnap-bookmarks
  -> electronMenu 路由 -> store。
- 时间轴 (Timelines 上方时间轴绘制段): 书签全高 1px 蓝线 rgba(80,160,255,0.9) (与下方
  时间轴 v155 同款), 合批一次 fill, 画在物件行之前 (压于 note 圆之下), 视口外剔除。
- 验证: verifier/v355/check.mjs — A 源码形态 (链路 + 菜单位置 + 绘制顺序); B CDP:
  区间内物件吸附网格/区间外不动/一次 undo; 蓝线像素实测 (书签处找到蓝主导像素,
  无书签同位置无; 中心列有微蓝色时间针, 对照须避开); C tsc。
  v156/v155/v53/v217/v285/v61/v159/v346 复跑。

## v356 — 滑条球渲染健康性验证 (「有些時間點可以顯示sliderball 有些不行」)
- 用户反馈 (soulten 两图): 有些时间点能显示 sliderball 有些不行。
- 调查结论: 渲染器无 bug — 合成直滑条 slides=1/3 各 5 个分数点 (0.05~0.95) 探针,
  球+跟随圈全部渲染 (亮度差 60+); 球绘制门控仅 dt ∈ [0, duration]。
  用户看到的「没球」是物件落点时间错误的表象 (见 v357): 在音乐正确时刻,
  写错时间的滑条还没开始, 自然没有球。
- 验证: verifier/v356/check.mjs — A 源码门控; B CDP slides=1/3 各 5 点可见性
  (球在时 vs approach 无球亮度差 > 12); C tsc。

## v357 — 粘贴目标时间吸附节拍网格
- 用户反馈 (soulten/None1637): 预览时间轴 52786 物件却放在 56787 (差 4001ms),
  重新对齐能救回; 「用这个编辑器做出来的图得到 stable 重新对齐一遍」。
- 定位: 放置/拖拽/resnap 全部走同一 snapPlacementTime 公式 (逐一排查), 唯一不走
  吸附的物件时间写入是 paste — atTime 直接用未吸附的 currentTime; lazer 源码
  (本地检出 ComposeScreen.cs:158) = beatSnapProvider.SnapTime(clock.CurrentTime)
  - Min(StartTime), 锚点先吸附。播放中/节拍间暂停时粘贴, 物件全部落在网格外,
  正好解释「stable 里要重新对齐」的系统性反馈。
- 修复 (store.paste): 锚点 at = snapPlacementTime(timingPoints, atTime, beatSnap),
  物件与绿线同一锚点; v196 floor 语义不变。
- 验证: verifier/v357/check.mjs — A 源码形态; B CDP: 离网格 29.7ms 粘贴 ->
  落点 = floor(吸附时刻), 选中副本, 一次 undo; C tsc。v113 断言同步 atTime→at;
  v196/v102/v83/v285/v335/v322 复跑。
- 备注: 若用户后续仍复现「放置 (非粘贴) 落点漂移」, 需要该 .osu 文件进一步排查
  (谱面不在本机曲库; 已排除吸附公式/红线查找/时间显示链路)。

## v358 — 自定义多键绑定 + 上方时间轴 lazer 加性缩放 (stable Alt+滚轮)
- 需求 (soulten): 1) 预设可绑两键但自定义只能绑一键; 2) 物件时间轴缩放 stable
  快捷键是 Alt+滚轮 (快捷键面板改不了), 且缩放倍率粒度太粗。
- 多键绑定 (hotkeys.ts): 覆盖值 Record<actionId, combo> → combo[], setHotkeyOverride
  兼容单串/数组, loadOverrides 兼容读取旧单串持久化; HotkeyPanel 点击键位=改绑该
  下标, 「+」追加绑定, 「×」删单个绑定 (删光恢复默认); 每个绑定键都参与匹配/冲突检测。
- 时间轴缩放 (Timelines.tsx): 新可改键动作 timeline-zoom-wheel (导航分类, 默认
  Alt+Wheel + Ctrl+Wheel, 与游玩区两 Alt+Wheel 动作 conflictOk 语境互斥); 缩放改
  lazer ZoomableScrollContainer.AdjustZoomRelatively 同款加性步进 — 每刻度
  (max-min)×0.02 = 0.155 (相对 TimelineZoom), 高倍放大下相对步进更细, 替代旧
  ×1.25 乘性档位; +/− 按钮 ±2 刻度同步。上时间轴 Alt+滚轮不再调锁定间距
  (stable 语义; 锁定间距滚轮仅游玩区未开平移时生效)。
- 配套: v321/v330 断言同步; s2t S2T_SAME 补「光」; i18n zh-CN 补键。
- 验证: verifier/v358/check.mjs — A tests.ts 数据层 (数组覆盖/匹配/冲突/豁免);
  B 源码形态; C CDP: Alt/Ctrl+滚轮 ±0.155 加性缩放, 数组覆盖 F9/F10 双键删除,
  旧单串 F8 兼容; D tsc。回归: v286/v288/v289/v321/v330/v193/v334/v345/v346。

## v359 — Timing 界面: 行尾按钮放大并排 + 垂直满版 + 加线自动滚动
- 需求 (soulten/None1637): 「這兩個按鈕太小了」「轉到時間軸跟刪除橫向分開」
  「應該垂直滿版」「如果加新線不在現在的畫面中要自己滾輪滾下去」。
- 按钮 (TimingPanel 行尾): → 跳转与 × 删除放入 inline-flex gap-1.5 并排分开,
  跳转在前 (破坏性操作靠后), 统一 px-2 py-1 rounded hover 底; → 字号 text-base,
  X 图标 w-3.5→w-4; 补 title (timing.seek_title / timing.delete_title)。
- 垂直满版: full 窗口根加 flex-1 min-h-0 flex flex-col (my-4→my-2), TimingPage
  包裹改 flex flex-col 传导高度, 表格滚动区 max-h-[65vh] → flex-1 min-h-0 —
  窗口撑满页签内容区高度 (下方全局时间轴不遮挡), 嵌入模式仍 max-h-44。
- 加线自动滚动: 抽出 scrollRowToCenter (v71 挂载定位复用); addTimingPoint 记录
  新点引用, 排序后 indexOf 取全局下标滚动居中; 新线被 All/红线/绿线页签过滤
  隐藏时先切到对应页签再滚。
- 验证: verifier/v359/check.mjs — A 源码形态; B CDP: 窗口填充页签区 >90% 且
  底边距 <16px, 歌尾加绿线新行自动滚入视野; C tsc。v70/v71 断言同步;
  回归 v62/v70/v71/v72/v81/v157/v245/v252/v321/v346。

## v360 — 多滑条点快捷键旋转/缩放 + 时间轴覆盖区锚点穿透
- 需求 (soulten): 1) 讓多個滑條點也能快捷鍵縮放旋轉; 2) 重疊到時間軸的滑條點
  不能點擊取消, 而且也不能拖動 (stable 也不能, 修成可以拖動的看看)。
- 节点变换窗口 (需求 1): Ctrl+Shift+R/S 旋转/缩放窗口在有选中滑条锚点时进入
  节点模式 — 原点恒 = 锚点包围盒中心 (F08), 隐藏原点选择行并显示提示;
  store 新增节点预览会话 begin/preview/commit/endNodeTransformPreview (与物件版
  v301 同构: 备份节点坐标+滑条长度, 预览回滚后按参数变换不入 undo, commit
  undo 快照取预览前, 关窗回滚到最后提交); 实时预览随改值刷新。修复
  openTransformDialog 守卫: 仅锚点选区 (无物件选中) 时旋转/缩放窗口也可打开
  (对称仍需物件选区)。
- 穿透 (需求 2): 画布全幅垫底 (v129), 上/下时间轴半透明覆盖预留带, 带内锚点
  此前被时间轴 DOM 挡住无法点击/拖拽。EditorCanvas 把 onMouseDown 的 Alt 节点
  切换/框选与整组拖拽分支抽为 nodeAltPress/nodeGroupDragPress, 并注册
  store.playfieldNodePress; TopTimeline mousedown 最先询问 — 命中锚点/节点黄框
  即按画布同一逻辑处理 (Alt = 切换选中/框选, 无修饰 = 整组拖), 时间轴不再
  seek/选物件。拖拽走 window 级 mousemove, 经过 UI 区不断线。
- 配套: v266/v309/v316/v317 断言同步到抽函数形态; v209/v301/v315/v331 断言
  同步节点模式分支; s2t S2T_SAME 补「盒」。
- 验证: verifier/v360/check.mjs — A 源码形态; B CDP: 反解 client→osu 坐标造
  覆盖带锚点滑条, 时间轴上按下=穿透拖拽 (位移 = 60/缩放), Alt+点击=取消选中
  且时间轴不 seek; 节点预览改参数相对基准不叠加/关窗回滚/提交一次 undo;
  仅锚点选区可开缩放窗口且隐藏原点行; C tsc。回归: v117/v209/v228/v233/v266/
  v273/v301/v302/v304/v309/v313/v315/v316/v317/v331/v333/v344/v129/v346。

## v361 — 四侧 UI 覆盖区锚点优先 (v360 穿透扩展)
- 用户反馈: 「第二个需求是四侧UI下都要优先与滑条锚点交互, 现在实测仍然交互不了」
  — v360 只挂了 TopTimeline canvas; 实际上四侧面板 (上/下时间轴 + 左/右侧栏)
  全是盖在全幅画布上的 pointer-events-auto 浮层 (App v129), 逐个挂钩不可行。
- 方案: EditorCanvas 注册 window 捕获阶段 mousedown 统一拦截 — 目标非游玩区
  画布且非交互控件 (button/input/select/textarea/a/label/[role=button]/[data-dialog]
  保持控件优先) 时先试 store.playfieldNodePress (v360 同一节点按下逻辑: Alt =
  切换选中/框选, 无修饰 = 整组拖拽), 命中则 preventDefault+stopPropagation
  (捕获阶段先于 React 根监听, 面板/时间轴收不到事件); 未命中照常放行。
- 验证: verifier/v361/check.mjs — A 源码形态; B CDP: 反解坐标造下时间轴带/左侧栏
  覆盖区锚点, 穿透拖拽 (事件被吞 + 锚点移动 + 下时间轴不 seek), 无锚点处下时间轴
  点击仍正常 seek, 侧栏按钮 mousedown 不被吞 (控件优先); C tsc。
  回归: v360/v266/v309/v316/v317/v273/v129。

## v362 — 放置滑条幽灵身消失 + 四侧穿透补全单锚点拖拽
- 回归 A (用户实测: 放置滑条放头点后只剩控制骨架, 幽灵滑条身/头部 note 外观不渲染):
  根因不在 v353-v361 — 像素对照证实 v352 与 v361 渲染逐像素一致 (v353 渐变轨道/
  v354 轨道色优先级均无辜)。根因是 v318 (afcfed3, 幽灵注入渲染管线) 起幽灵滑条的
  控制点列取自 computePendingPath().controlPoints — 只含已落锚点 pend, 不含 cursor
  幻影点; 只放头点时幽灵退化为 1 控制点零长路径, drawSlider 正常被调 (alpha=1)
  但路径零长 → 滑条身无任何可画内容。修复: computePendingPath 控制点列与类型推断
  并入幻影点 (pts = pend + 幻影; 红点仍只在非末位加倍), 幽灵身随光标延伸, 与落盘
  同形; finishSlider 传 cursor=null 行为不变, drawPendingSlider 只用 raw/length 不受影响。
- 回归 B (用户实测: 四侧 UI 覆盖下滑条锚点仍无法交互): v361 的 window 捕获拦截只
  覆盖 Alt 切换/框选与已选节点整组拖拽; 画布最常见的「选中单个滑条直接拖锚点」
  (onMouseDown 的 nodeDragRef 单节点拖拽, 含红锚点成对) 与 Ctrl 加锚点未走穿透,
  覆盖区点锚点被时间轴/侧栏吞成 seek。修复: onMouseDown 单滑条节点按下抽为
  singleSliderNodePress (锚点命中 → nodeDragRef 拖拽含 pairWith 红对/toggleRed;
  Ctrl → 光标处插点), playfieldNodePress 按 onMouseDown 同序补上 (Alt → 整组拖 →
  单滑条节点按下), 两边共用同一函数无逻辑分叉; 拖拽 mousemove/mouseup 走既有
  window 兜底 (v228/v313), 上时间轴穿透 (v360) 同步受益。
- 验证: verifier/v362/check.mjs — A 源码形态; B CDP: 下时间轴/左侧栏覆盖区
  选中单滑条 (仅物件选区) 直接拖锚点位移精确 (60/缩放 ±8) 且不 seek, Alt+点击
  切换节点选中, 无锚点处点击仍正常 seek, Ctrl+点击穿透加锚点, 侧栏按钮控件优先,
  空谱面放头点后幽灵滑条身管身横截亮度 255 ≫ 修复前仅骨架线 ≈136; C tsc。
  回归: v361/v360/v266/v309/v316/v317/v318/v353。

## v363 — 手绘拖拽预览头部光秃/错色 + 过去节拍吸附幽灵头淡出
- 修复 A (用户实测: 按住左键手绘拖拽滑条, 预览头圈黄褐色实心、无 combo 数字、颜色不对):
  候选按下即置 canvasDragging=true (EditorCanvas onMouseDown), 幽灵块被 !store.canvasDragging
  跳过 → 全程走 drawPendingSlider 光秃头分支 (sliderstartcircle 着色+overlay, 无 drawNumber),
  且颜色误取全谱最大 combo 索引+1 而非插入点 combo。修复: 幽灵块门控放行 placingDrag
  (drawCandRef/freehandRef 任一进行中都渲染幽灵; 拖出游玩区同样保持), 幽灵在渲染序上
  后画且先铺不透明底, 光秃头被完全覆盖, renderer 零改动; 手绘拟合点带 bspline 标记时
  幽灵直接按 'B4' 渲染控制点列 (与落盘 finishFreehandSlider 同源, 跳过 preserveArcsForBezier
  不转圆预设贝塞尔); store.pendingSlider 类型补 bspline 可选字段。
- 修复 B (普通点击放置同样有问题): 幽灵 time 就近吸附可落到过去节拍 → dt>=0 →
  sliderHeadHitState/alphaAt 把幽灵头当"刚命中"在 240ms 内淡出 (慢 BPM + 1/1 吸附时头
  整个消失)。修复: 幽灵 time 钳制不早于当前时间 (ghostTime = max(snap, now)), 预览
  永不按已命中渲染; 落盘 time 公式不动 (稳定吸附语义, 用户未抱怨落盘)。已知小代价:
  吸附到过去时幽灵排序位置与落盘可能差一格, combo 数字边缘情况差 1, 可接受。
- 验证: verifier/v363/check.mjs — 源码形态 (placingDrag 门控/ghostTime 钳制/B4 分支);
  CDP: 手绘拖拽进行中头圈白色数字笔画 408 ≈ 点击放置对照 409 (逐像素均值差 1.7,
  修复前光秃头 ≈0), 拟合点 bspline 标记走 B4; beatSnap=1 seek 到拍后 0.45 拍
  (dt≈159ms, 过去拍吸附) 圆圈/滑条幽灵头圈亮度 255 不淡出, 与整拍参照一致; tsc。
  回归: v362/v318/v353/v361/v266 (v318 幽灵块提取窗口 2600→3400, 块因注释变长)。

## v364 — 滑条尾长"只吸 1/1"调查: 当前构建吸附正确, 全路径行为锁定
- 用户反馈: 拉滑条 (按住左键 freehand 拖拉 / 点击放点后移动光标) 尾长只吸附 1/1 整拍,
  不吸当前节拍细分 (截图框出上方时间轴细分刻度处尾吸不上去)。
- CDP 逐路径实测结论 (测试谱该段 SV=4, beatPx=1120):
  落盘 (finishSlider/finishFreehandSlider) 与两处预览 (v318 幽灵滑条 length / v82 顶部时间轴
  pendingSliderTimeline 幻影条) 共用 placementLength → snapSliderLength, tick 网格 =
  sliderLengthSnapDivisor(beatSnap) = 当前细分的 1/2 (v218 规则, ×2 在配置内时, 否则退回当前细分)。
  beatSnap 1/1~1/12 六档 × 几何扫描全部落在对应细分网格且存在非整拍结果; 真实鼠标交互
  (点击放头+幻影) 预览时长与落盘 length/vel 逐 ms 一致 (88.2/58.9/44.1ms 全对),
  freehand 拖动中与落盘后均在 1/8 网格; 游玩区幽灵管身截图证实 geo=300px 时管身截到
  280px=2 tick (骨架线到幻影点, 管身到吸附尾)。**"只吸 1/1" 在当前构建不复现, 无代码修复。**
- 症状最可能来源 (供用户排查): ① distanceLock (锁定间距) 开启 — 该分支设计上吸附整拍
  (v145/v160, 验证器断言其语义不变: 亚拍几何钳几何全长, 超拍几何吸整拍), 表现与反馈完全一致;
  ② v362 之前的旧构建 — 当时放置幽灵滑条身不渲染 (v362 已修), 看不到吸附效果。
  遗留观察 (未改动): distanceLock 分支的 distanceSpacing 参数只参与 >0 判断, 吸附目标恒为
  整拍 (不乘 spacing, 也不除 beatSnap) — 与 lazer DistanceSnapProvider 的细分距离网格不同,
  如需对齐 lazer 另行评估。
- 附带改动: store.ts 调试暴露新增 __osuSnap (placementLength/snapPlacementTime/
  pendingSliderTimeline/sliderLengthSnapDivisor/snapSliderLength 纯函数), 与既有
  __osuStore/__osuToClient 同模式, 供验证器直接断言吸附网格。
- 验证: verifier/v364/check.mjs — 源码形态 (v218/v219 规则与四处调用链); CDP:
  六档 beatSnap 网格扫描 / 三档交互预览=落盘 / freehand 拖动中与落盘网格 / distanceLock
  语义不变; tsc。回归: v363/v362/v318/v219。

## v365 — 锁定间距 (distanceLock) 滑条尾长统一按节拍细分吸附
- 用户确认 v364 的"只吸 1/1"症状时锁定间距确实开着, 并要求锁定间距也不按整拍吸附、
  统一按节拍细分吸附。修改: placementLength 的 distanceLock 分支吸附网格由"整拍"
  (v145/v160 旧语义, distanceSpacing 只参与 >0 判断) 改为 distanceSpacing × 细分步长
  (与非锁定分支同一 sliderLengthSnapDivisor 网格; lazer DistanceSnapProvider.
  GetBeatSnapDistance 与倍率无关、由消费方自乘倍率 — 本地检出 osu.Game/Rulesets/Edit/
  IDistanceSnapProvider.cs:32 注释证实, 即此语义)。spacing=1.0 与关闭锁定间距逐值相等;
  spacing=1.5 每步为细分刻度 1.5 倍; v218 (×2 细分) / v219 (亚步长对齐 1 步允许超几何) /
  v160 (超几何 1ms 退一格 + 硬钳) 规则在该分支同款适用。影响面 = placementLength 全部
  调用方 (v318 幽灵滑条 / finishSlider / finishFreehandSlider / v82 时间轴幻影), 预览=落盘
  自动一致; 圆圈/物件放置间距不走此函数, 不受影响。
- 验证: verifier/v365/check.mjs — 源码形态 (stepPx 公式/退一格/v219 例外/旧整拍公式移除);
  CDP: spacing 1.0/1.5 × beatSnap 1/2、1/4 矩阵扫描 32 几何全落 spacing×细分网格且不超几何,
  spacing=1.0 与非锁定逐值相等, 亚步长几何对齐 1 步 (v219), 真实交互 (distanceLock 开)
  预览时长=落盘时长 (88.2/132.4/44.1/66.2ms 全对) 且尾端在步网格; tsc。
  verifier/v364 D 段同步更新为 v365 新语义 (注明有意变更)。
  回归: v364/v363/v362/v318/v219。

## v366 — SV 绿线/红线边界处放置预览与落盘统一时间基准 (预览≠落盘修复)
- 用户反馈: 当前时间正好位于改变 SV 的绿线上时, 放置预览异常使用上一根绿线的 SV,
  预览 ≠ 落盘。排查确认边界比较本身没错 — 共用 SV 查询 svPointAt/timingAt (parser.ts)
  本来就是包含式 (绿线精确时间上该绿线生效, 对齐 osu 规则, = 落盘正确语义); 根因是
  【时间基准分裂】: 预览各路径 (v318 幽灵滑条 length / pendingSliderTimeline 时间轴幻影 /
  renderer drawPendingSlider 截断) 全部用 store.currentTime 取 SV/算长度, 落盘物件却是
  o.time = round(snapPlacementTime(...)) (就近吸附, 可落到 currentTime 之前), 渲染/实际行为
  用 sliderVelocityAt(o.time) — 绿线/红线落在吸附 tick 与 currentTime 之间时两侧 SV/BPM
  不同, seek 到边界 ±1ms 即可复现, 预览与落盘时长差一整倍。
- 修复 (统一为落盘语义 — 物件恰在绿线上时该绿线生效):
  1. placementLength (sliderPath.ts) 内部先把基准时间吸附+取整
     (t = round(snapPlacementTime(...)) = 落盘 o.time 同公式), timingAt/vel/tickPx/
     snapSliderLength 全部以 t 为准; 所有调用方 (幽灵/finishSlider/finishFreehandSlider/
     renderer 截断/pendingSliderTimeline) 自动一致。红线 (BPM) 同类问题由同一机制覆盖
     (snapAcrossRedLine 吸到下一红线起点时 vel/tick 用新红线 beatLength, 与落盘同源)。
  2. pendingSliderTimeline: time = round(snapPlacementTime(...)), vel 用该时刻 (= 落盘时刻)。
  3. EditorCanvas 幽灵: 撤销 v363 的 ghostTime = max(snap, now) 钳制 (它让幽灵渲染时间与
     落盘时间不同源, 反而加重分裂), 幽灵 time 改回落盘时间公式。
  4. renderer drawSceneObjects: 放置幽灵 (id<0) 抗淡出 — dt 钳到 <0 (按"即将到来"渲染),
     dtRaw>=0 时 alpha 强制 1 且在 alpha<=0 剔除之前生效; 取代 v363 钳制的抗淡出作用,
     且不改变幽灵 timing 身份 (SV/combo 排序与落盘一致)。转换/图案预览物件均为 genId 正 id,
     不受影响。
- 验证: verifier/v366/check.mjs — 源码形态 (四处修复点); CDP 实测: seek 到 SV 绿线精确
  时间 ±0ms/±1ms 三组 (T_g 在 1/4 网格, SV 1.0x→2.0x) + off-grid 绿线两组 (吸附落绿线前/
  跨过绿线) + 红线 BPM 减半一组 (红线前 1ms 吸到红线起点), 真实鼠标放滑条, 逐组断言
  预览(pendingSliderTimeline) 时刻/velocity/时长 = 落盘 (length/sliderVelocityAt(o.time));
  tsc。修复前同脚本复现 12 处失败 (时长差 2 倍), 修复后全过。
  verifier/v363 源码断言同步更新 (ghostTime 钳制 → renderer 抗淡出, 注明有意变更),
  其 CDP B 段 (过去节拍吸附不淡出) 语义不变继续通过。
  回归: v365/v364/v363/v219。

## v367 — 缩放类数值框精细度 ×10 (步进 ÷10 + 显示 3 位小数)
- 用户反馈「缩放(1个选中)」变换窗口 (TransformDialog) 倍率 x/y 输入框调整精细度不够 (拖动/
  滚轮/步进太大, 显示 2 位小数 0.59), 要求所有缩放相关 UI 数值精度增加一位。修改:
  1. TransformDialog 缩放窗口 倍率 x/y (testid factor/factor-y): step 0.05 → 0.005 + digits=3
     — 滚轮 (v304) 与拖动调值 (v258/v269, 5px=1step) 共用 step prop, 步进自动同步 ÷10;
     xy固定 (lockRatio) 联动另一轴逻辑不动 (round4 保留)。
  2. DuplicateDialog / SymSliderDialog 每份递增缩放 (scalePerCopy): step 0.05 → 0.005 + digits=3。
  3. App.tsx 游玩区平移 Zoom 框 (v223/v224 左侧栏): 显示取整 ×100 → ×1000, step 0.1 → 0.01,
     digits=3 (Alt+滚轮 ×1.1/刻度 手势灵敏度不动, 仅数值框)。
  4. 显示机制: DraftNum (DraggableDialog) 与 PanNumInput (App) 新增 digits prop — 非草稿/
     非聚焦态 value.toFixed(digits) 显示 (1 → "1.000"), 聚焦/拖动/滚轮时仍显示原始编辑文本。
  内部存储本来就是浮点不动。刻意不改: BPM/SV 框 (TimingPointDialog step 0.01)、锁定间距倍率
  (DistanceSpacing step 0.05, 间距语义非缩放)、Inspector 变换面板 NumIn (step="any" 无步进,
  任意精度输入)。
- 验证: verifier/v367/check.mjs — 源码断言四处缩放框新 step/digits + digits 机制 + 非缩放框
  精度不变; CDP 实测: 缩放窗口 factor 框 step=0.005 / 初始显示 "1.000" / 滚轮一格 +0.005
  (= 原 0.05 的 1/10) 显示 "1.005", 游玩区 Zoom step=0.01 / playfieldScale=1.23456 显示
  "1.235" (原 2 位只到 "1.23"), Duplicate/SymSlider 两窗口 scalePerCopy step=0.005 显示
  "0.000"; tsc。verifier/v224 的 Zoom 行源码断言同步更新为 v367 新值 (注明有意变更)。
  回归: v366/v331/v224。

## v368 — 游玩区外滑条 hover 不预览控制点修复 (refreshHover 去掉游玩区边界门控)
- 用户反馈: 游标放在游玩区外 (x>512/y>384) 的滑条上时不显示控制点连线/手柄预览
  (区内 hover 正常, v259 功能; v316 收敛到 refreshHover, v342 收紧过结束侧门控)。
- 根因: refreshHover (src/components/EditorCanvas.tsx) 早退门控含 `!cp.inside` —
  cp.inside = onMouseMove 算的「光标在游玩区矩形 (0..512×0..384) 内」; 悬停区外滑条时
  inside=false → hoverSliderRef (普通层控制点预览) 与 hoverNodeRef (Alt 层锚点高亮环,
  v316) 一并清空。hitTest/nearestNode 本身都没有游玩区边界裁剪 (纯按 osu 坐标距离命中),
  该门控是唯一拦截点; v163 起区外物件本就可渲染/放置预览, hover 预览应同样不受边界限制
  (出画布清空由 onMouseLeave 负责, v259 原有逻辑不变)。
- 修复: refreshHover 门控去掉 `|| !cp.inside` 一处 — 普通层与 Alt 层 (同一门控) 同时恢复;
  v342 时间门控 (滑条身消失时机 end+HIT_FADE 后预览消失) 与 v316 Alt 层候选逻辑均未动。
- 验证: verifier/v368/check.mjs — 源码断言 (门控不含 cp.inside/其余门控与 v259 出画布清空/
  v342 时间门控不变); CDP 实测 (双滑条场景: 区内 200,192 + 区外 560,250): A 区内 hover
  预览正常 (差异像素 72), B 区外 hover 出控制点预览 (82, 修复前=0), C Alt 层区外叠加渲染
  (50, 修复前=0), D 区外滑条 end+500ms 预览消失 (0, v342 时间门控不变); tsc。
  verifier/v366 场景执行器顺带加固 (幻影-头距离 ≈160 osu px 偏差 >40 时重算 tail 再悬停,
  消除偶发首跑布局未稳导致的 flaky)。
  回归: v366/v363/v342/v316/v259。

## v369 — 「限制物件在游玩区域内」拖曳钳制改实时判定 (区外起拖全程失效修复)
- 用户反馈: 拖曳开始时滑条头/尾有一端在游玩区外, 这次拖曳全程限界钳制失效 (即使两端拖回区内也不再钳; 必须先把头尾放回区内并停拖, 下次拖曳才正常)。期望: 拖曳全程按当前实时位置持续钳制, 与拖曳起始状态无关。
- 根因: applyObjectDrag (EditorCanvas.tsx) 共享 delta 钳制按拖拽起始 orig 位置判定「界内才纳入钳制」(v302/F04 规则), 起始在界外的头/尾整段拖拽被排除在钳制点集外; 且逐件头部钳 (v163) 会把起始界外的头强制拉回界内 (与 v302「越界点不压回」冲突)。
- 修复: 钳制按上一帧应用后的当前位置 (orig + d.deltaX/d.deltaY) 逐点给出本帧 dx/dy 允许区间 — 界内点保持界内; 界外点不许比起始更往外、可向界内移动, 一旦进界即按界内点钳制; 逐件应用处不再各自钳头部 (共享 delta 已钳好, 位移恒一致, uniform 恒 true)。
- 验证: verifier/v369 (源码断言 + CDP 实测: a 尾区外起拖更外拖整件钳住/拖回入区跟随/再出界尾钳 512; b 头区外起拖不压回/往界内尾钳 512; c 区内起拖行为不变; d 多选共享 delta 三组场景)。
- 回归: v352/v364/v365/v366/v367/v368 全绿; tsc 通过。

## v370 — Shift 锁比只对 4 个斜角手柄生效 (isCorner 误判修复)
- 用户反馈: 黄色 8 手柄包围框按住 Shift — 单物件时 4 角 + 左右边中点都锁比缩放 (上下边无反应); 多物件时左右边中点按 Shift 拖曳会脱离游标而不是等比缩放。
- 根因: selectionBox.ts isCorner = `a.length === 2 && a[1] !== 'c'` 只查第二字符, cl/cr (左右边中点) 被误判为角 → Shift 锁比对其错误生效: 边手柄 sy 已清零, 锁比取 (sx+1)/2 同赋两轴 → X 倍率减半 (手柄跟不上游标) 且 Y 凭空缩放; 多物件扁框下最明显。tc/bc 因 a[1]==='c' 恰好被排除, 故上下边表现"正常"。
- 修复: isCorner 改为 `a[0] !== 'c' && a[1] !== 'c'` (两轴都不居中才是真角), 与 lazer `!anchor.HasFlag(x1) && !anchor.HasFlag(y1)` 逐字对应; Shift 只在 tl/tr/bl/br 锁 1:1, 四条边一律单轴缩放且 Shift 无效果。
- 验证: verifier/v370 (纯函数: 8 手柄无 Shift 基线 + Shift 仅角锁比/边不变 + anchorAxis 回归; 源码断言)。
- 回归: v49/v50/v117/v209/v212/v369 全绿; tsc 通过。

## v371 — Alt 节点框选收窄: 只框第一条滑条 + Alt 点选滑条限定框选范围
- 用户需求 (soulten): 一次几乎不会同时动两条滑条 — a) Alt/Shift+Alt 框选改成只框选「第一个框到的滑条」的锚点; b) 新增 Alt 点选滑条 (可复选), 存在被点选滑条时框选就只能框这些滑条的锚点。
- 实现:
  - nodeSelection.ts: 新增 firstFramedSliderId — 距框选起点最近的框内节点所在滑条;
  - store.ts: altPickSliders 状态 (toggleAltPickSlider/clearAltPickSliders, 换谱清空);
  - EditorCanvas: nodeAltPress 未命中锚点时命中滑条本体 → 切换点选 (不再落成空白框选); 节点框选重算时 — 有点选滑条则只框点选集, 否则框到多条滑条只保留第一条 (subtract/toggle 语义不变); 点选滑条画青色虚线控制多边形+节点圆点高亮 (独立于 nodeSelectionCount 门控)。
- 适配: v333 (recomputeMarqueeSelection 提取窗口 2600→3400); v343 初跑失败为 CDP 实测 flaky, 新构建复跑通过。
- 验证: verifier/v371 (firstFramedSliderId 纯函数 6 项 + 源码断言); 回归 v309/v333/v343/v360/v369/v370 全绿; tsc + vite build 通过。

## v372 — Timing 窗口对齐 stable F6 反馈批 (精度/拍号/圆点/音量%/音效集合并/Ctrl+Shift 多选)
- 用户反馈 (soulten, 附 stable F6 截图): 6 项 —
  1) BPM/SV 输入精度太低 (stable 允许 13 位小数): 新增 PreciseInput — 聚焦期间保留用户原文 (controlled 值重算会吞掉 "."), 失焦回规范显示; fmtTpPrec = 13 位有效数字去尾零防浮点噪声; 行 BPM/SV 与绿线批量 SV 全部换用;
  2) 绿线不显示拍号, 红线拍号显示为 n/4 (meter 输入 + "/4" 后缀, 绿行该列留空);
  3) 线型改左侧红 (#eb4747) /绿 (#b2ff66) 小圆点区分 (data-tp-dot), Type 列文字移除;
  4) 音量显示为 n% (行与批量栏均加 % 后缀);
  5) 音效集+序号合并显示 (sampleSetCode: Soft+0→S, Soft+1→S:C1, Soft+2→S:C2; Normal→N, Drum→D), 表头并为 Sample 单列, 编辑控件同列保留;
  6) 行点击文件管理器式多选 (点在输入控件上不触发): 单击=单选, Ctrl=切换, Shift=锚点范围 (rangeTimes 按可见行序); 红绿线通用 — store.clickTimingLine + tpSelAnchor, 集合复用 selectedGreenLines (语义扩为选中 timing 点); 新增红线批量编辑栏 (音效集/序号/音量/kiai/删除, updateTimingPointsAt/deleteTimingPointsAt 红绿通用)。
- 适配: v157 (sv 批量字段改 PreciseInput 属性透传断言)。
- 验证: verifier/v372 (sampleSetCode/rangeTimes/fmtTpPrec 纯函数 + 源码断言 + v157 结构回归); 回归 v157/v62/v359/v371 全绿; tsc + vite build 通过。

## v378 — 滑条锚点交互补全 + 四侧 UI 覆盖区穿透完整优先级链 + 选中框装饰固定屏幕 px
- 用户反馈: 6 项 — 1) 没选中滑条时不能直接拖它的锚点 (要先点物件选中, stable 可直接拖);
  2) 四侧 UI (上/下时间轴/侧栏) 盖住的物件本体/包围框缩放/旋转手柄不能交互 (v360-v362 只通了
  Alt 层/整组拖/单滑条锚点); 3) 覆盖区右键不能删锚点/红转白; 4) 关掉「选中包围框」后复选滑条点
  的节点框仍隐形命中 (看不见却能拖); 5) Alt hover 锚点环/选中节点黄环半径随游玩区缩放变化;
  6) 旋转手柄相对框角的偏移随游玩区缩放变化 (hover 光标与命中位置随之漂移)。
- 修复 (EditorCanvas.tsx 除注明外):
  1) onMouseDown 物件命中前插入 unselectedSliderNodePress (1594): 未选滑条锚点按下 = 自动选中
     该滑条并转 singleSliderNodePress 节点编辑; 头部锚点 (idx 0) 刻意排除 — 头部 = 物件本体抓取点,
     空选区按头部仍是物件拖拽 (v369 语义不变); Shift 保留物件加选不进入。物件命中段抽为
     objectPress (1608) 供穿透共用;
  2) playfieldNodePress 穿透补全为 onMouseDown 完整优先级链 (457): selectionHandlePress
     (旋转→缩放, 1516 抽出) → Alt → 整组拖拽 → 单滑条节点 → 未选滑条锚点 → 物件本体拖拽;
     新增 store 桥 playfieldAnchorHit (store.ts:1281) — 捕获拦截里锚点命中先于「控件优先」判定
     (输入框/按钮下的锚点也能拖, 只有锚点压过控件, 物件/手柄命中仍保持控件优先);
  3) 右键锚点操作抽为 sliderAnchorContextPress (1635) + store.playfieldNodeContext 桥 +
     contextmenu 捕获监听: 覆盖区右键删白点/红转白 (头部右键吞掉不删, 与画布 onContextMenu 一致);
  4) currentQuads (145): 「选中包围框」开关进 memo 键并整体门控 — 关闭时节点选区也不生成 quads
     (原开关只挡黄框绘制, 节点框 dq 仍参与整组拖拽 insideBox 与手柄命中 = 隐形包围框);
  5) Alt hover 环半径 9/uiZoom()/scale (964, 原固定 9 osu px 是真 bug) 与选中节点黄环
     10/uiZoom()/scale (1063, 补 uiZoom) — 任何缩放组合下固定屏幕 px, 线宽同款;
  6) selectionBox.ts: rotationHandlePoints/hitRotationHandle 加第 4 参 out (384/395, 默认
     ROT_HANDLE_OUT=12.5 保持 v50/v54 纯函数兼容); 绘制 (1032) 与命中 (1526) 统一传
     rotHandleOut() = ROT_HANDLE_OUT/uiZoom()/playfieldScale (371) — 偏移固定屏幕 px,
     显示位置 = 命中位置。
- 顺带真 bug 修复 (回归暴露): store.load 加 invalidatePath() (store.ts:542) — pathCache 按物件 id
  缓存, 换谱后新物件 id 撞上旧谱滑条 id 时 hitTest/渲染沿用旧几何 (点不中/画错形状); 默认谱面
  id=101 恰为 slider, v369 测试物件 id=101 撞上后 (a) 段空选按头 hitTest 不命中
  (restore() 早有同款清理「防止旧滑条残留」, load 漏了)。
- 验证器加固/适配:
  - v378/v369/v368/v362 ready 后加 __osuSetLang('en') — v349 LangFirstRun 首跑语言框的
    localStorage 按 dev 端口隔离, 端口变即弹全屏遮罩 (z-9999) 拦截真实鼠标事件与
    elementFromPoint (本轮 v369 b0/v368 hover 三处/v378 2b inBottom 批量失败的共同根因);
  - v362 加 resetSkinToDefault (用户皮肤 sliderBorder=#525252 灰边使 G 白边亮度 >165 断言失效,
    仅改运行内存不动用户配置) + G 横截采样跨度按 radius*szx 动态化 (固定 ±100px 在 2560 宽屏
    szx≈3.3 下采不到 ≈121px 处的白边);
  - v378 2b/2c 落点从覆盖带上沿 (br.top+12) 改垂直中央; 残留 flaky 真根因 (本轮定位):
    显示设置持久化在 localStorage, 测试收尾 setDisplayFlag 的写盘是 leveldb 异步 flush,
    会被 electron.kill() 抢先 — 前次运行残留的 selectionBounds=false 使 currentQuads 门控
    (需求4) 返回 null, 手柄 quads 不生成 → 2b/2c 穿透假失败 (CDP 探针证实拦截链/桥函数/
    selectionHandlePress 全部正常, 隔离环境派发必现 consumed=true)。加固: setup 显式
    setDisplayFlag('selectionBounds', true) 与持久化状态解耦; 适配 v362 (窗口 900→1400,
    singleSliderNodePress 断言改 if-return)、v50 (rotationHandlePoints(dq)→(dq, rotOut) 断言)、
    v316 (高亮环截取窗口 1200→1600, v378 换算注释撑长)、v317 (inRect→inRect0,
    适配 v371 框选收窄重构, toggle 分支本体未变)。
  - v362 G 残留 147 失败的复核结论 (本轮): 147 恰为持久化用户皮肤 sliderBorder=#525252 灰边
    的亮度 (CDP 探针实测: 灰皮肤 147, resetSkinToDefault 同步生效后 243, 与 sliderGradientTrack
    无关) — resetSkinToDefault (check.mjs:84) 已覆盖该根因, 本轮 4 连跑全 243 未复现;
    断言内嵌诊断 (borderSrc/ls) 保留, 若再发可直接读出当时生效的描边来源。
- 验证: verifier/v378 (tests.ts 纯函数 rotationHandlePoints out 参数 7 项 + check.mjs 源码断言 +
  CDP 27 项实测: 1a-1d 未选滑条拖锚点/中段仍物件拖, 2a-2c 下时间轴穿透物件拖拽/缩放/旋转手柄,
  3a-3c 覆盖区右键删锚点/控件上锚点优先/非锚点按钮不吞, 4a/4b 关包围框后节点框不画不命中,
  5a-5d 黄环 zoom1/zoom2 半径不变, 6a/6b 手柄 grab 光标+像素定位)。
- 回归: v371/v369/v368/v362/v361/v360/v309/v316/v317/v266/v376/v374 全绿 (串行; 注意多验证器
  并行跑 CDP 会资源争抢 flaky, 回归请串行); tsc + vite build 通过。

## v379 — 旋转/缩放窗口: 无选区可开 + 开窗可撤销/拖曳 + 预览不被拖曳中断
- 用户反馈: 4 项 — 1) 旋转/缩放窗口应能无选区快捷键打开 (先开窗后选物件), 未选中时无效果;
  2) 先预览旋转/缩放再拖曳物件后关窗, 撤销回不到最初谱面; 3) 窗口开着时 Ctrl+Z 无效、
  一拖曳物件就弹回原点; 4) 调值实时预览被拖曳中断。
- 根因与修复 (store.ts 除注明外):
  1) openTransformDialog 旧守卫「无选区不开」— 改为旋转/缩放始终开窗 (对称仍需选区);
     commitTransformPreview 空选区 no-op (原会压空 undo 快照清 redo); 原生编辑菜单
     「旋转.../缩放...」启用条件 hasSelection→hasMap (electron/main.cjs:496);
     TransformDialog 空选区提示 (i18n transform.no_selection_hint);
  2)/3b)/4) 同源: beginDrag 走 pushUndo 先回滚预览再快照 (物件瞬回预览前 = 拖曳回原点),
     且 tfBackup 基准不随拖曳更新 — 关窗/再次调值把拖曳位移抹掉、undo 链错位。修复:
     beginDrag 遇预览会话 (tfBackup/tfNodeBackup) 时快照直接取当前(预览)态 (dragPreviewSession
     标记); commitDrag 确认拖拽发生后把预览固化为独立 undo 步 (快照=预览前基准, 插在拖拽
     快照之下) 并以拖拽后几何重立基准 — 撤销链 当前 →(undo 拖拽)→ 预览态 →(undo 预览)→ 最初;
     cancelDragNoop 清标记 (纯点击不固化预览); 节点会话 (tfNodeBackup) 同构;
  3a) App.tsx 预览会话快捷键屏蔽名单放行 undo/redo; store.undo/redo 预览会话感知
     (先回滚未提交预览再撤销/重做, 事后以新状态重立基准, 窗口保持打开)。
- 顺带重构: pushUndo 入栈段抽为 pushSnapshot (beginDrag 预览起步共用); 适配旧断言
  v331 (回滚先于快照 → 先于 pushSnapshot 调用 + pushSnapshot 承担入栈)、v120 (v140 注释
  随行 pushSnapshot)。
- 验证: verifier/v379/check.mjs (源码断言 + CDP 21 项实测: 1a-1f 无选区开旋转/缩放窗、
  空选区调值/应用 no-op、选中即生效、Esc 回滚; 2a-2f 预览→拖曳→调值→关窗→逐步撤销回最初
  (hitObjects 全字段归一化对比); 3a 开窗 Ctrl+Z/Ctrl+Y; 3b 拖曳不弹回原点; 4a/4b 拖后
  预览基准=拖拽后几何; 5a-5d 节点模式同构)。setup 归一 localStorage (hotkeys 改键覆盖/
  tf-scale lockRatio) 与皮肤, 防跨运行污染。
- 回归: v378/v362/v360/v345/v344/v331/v120 全绿 (串行); tsc + vite build 通过。

## v380 — 时间类: 放置偏差1ms + bookmark 区间对齐边界 + 网格间距撤销回复
- 用户反馈: 3 项 — 1) 放置 (含复制粘贴等方式) 的物件仍可能与当前时间点偏差 1ms;
  2) 前后两条 bookmark 线按「重新对齐Bookmark区间」后, 后线物件被吸到线后、前线物件被吸到线前;
  3) 手动改网格间距后撤销或刷新不回复间距值 (v373 已修 store 层, 本版复核并补漏网路径)。
- 根因与修复:
  1) paste 取整与放置入口不一致 (src/osu/store.ts paste): 放置 (finishSlider/圆圈/转盘) 全部
     Math.round(吸附值), 唯独粘贴用 v196 引入的 Math.floor(c.time + at) — 非整节拍 tick
     (如 BPM 175.23 的 1941.6196) 点击放置落 1942、粘贴落 1941, 差 1ms。修复: 物件/endTime/绿线
     三处 floor → round, 与放置统一; 适配旧验证器 v113/v196/v357 (floor 断言改 round,
     v196/tests.ts 期望同步改写; v357 顺带修正因 v364 import 扩展而过时的引入断言)。
  2) timingResnap('bookmarks') 边界归属 (src/osu/store.ts): 区间 [lo, hi) 前线 inclusive,
     压前线的物件被就近吸附到线前 tick; 靠后线的区间内部件就近吸附可越过后线。修复:
     正好压前/后线的物件作为区间锚点不动; 吸附结果越界时改取区间内贴近边界的 tick
     (ceil/floor 朝向内侧), 区间内无 tick 则不动; 书签列表防御性排序
     (parser 保持文件顺序, 乱序 .osu 会取错区间)。
  3) v373 复核: store.load/restore 重置 gridSpacing 本身正确 (CDP 实测撤销/重做/刷新均回复)。
     漏网路径在 UI 层 (src/App.tsx): a) 间距输入框聚焦时 Ctrl+Z 被快捷键处理的
     INPUT/SELECT/TEXTAREA 早退吞掉 (number 输入框无原生文本撤销) — 改为 number 输入框内
     放行 undo/redo 快捷键; b) GridSpacingInput 本地 text 态在外部撤销/重做/刷新后滞留,
     显示旧间距 — committed 外部变化时 useEffect 丢弃本地文本。
- 验证: verifier/v380/check.mjs (源码断言 + CDP: 1a 3 BPM (120/175.23/90.5) × 7 档 beatSnap ×
  5 采样时刻的点击放置+粘贴 time == round(理论吸附) 偏差 0; 2a-2e 压线锚点不动/区间内吸附/
  靠后线不越界/区间外不动/一次 undo; 3a-3e 真实输入框路径改间距→聚焦 Ctrl+Z 回复且显示回复/
  Ctrl+Y 重做/刷新谱面跟随磁盘值)。setup 归一 __osuSetLang/localStorage hotkeys/皮肤。
- 顺带适配: v364 CDP 段启动会恢复 localStorage 持久化的上次谱面, SV=4/beatPx=1120 校准在他人
  环境失效 — CDP 开头归一为固定谱面 (红线 1000/500ms + 绿线 1001/-25, SM=2.8), 与本批源码改动
  无关 (sliderPath/parser/sampleBeatmap 均未动)。
- 回归: v379/v378/v373/v366/v365/v364/v357/v355/v285/v196/v113 全绿 (串行); tsc + vite build 通过。

## v381 — 设置/UI 类: 时间轴SV/音量开关 + 拖动调值开关 + 移动死区开关 + hover锚点位置 + 枚举框滚轮循环
- 用户反馈: 5 项 — 1) 显示设置加开关控制上方时间轴是否显示 hitsound volume 与 SV 标记;
  2) 设置加开关控制数值框能否按住左右拖动改值 (默认能); 3) 设置加物件移动死区开关
  (开 = 起始移动最小 2px 现状, 关 = 1px; 包围框手柄与滑条点本就不受此死区影响);
  4) 指针悬停滑条点时不显示该点位置信息, 应要有; 5) 枚举下拉框 (如网格类型) 支持滚轮调整,
  滚到末尾循环回开头 (反向亦然)。
- 实现:
  1) displaySettings 新增 timelineSvSample (默认开); Timelines.tsx 粉药丸收集/绘制、SV 药丸
     绘制、SV 药丸命中测试三处门控 (关 = 不画也不可点); DisplayPanel.tsx 加开关行。
  2) 新模块 src/osu/editorPrefs.ts (localStorage 持久化, 模式同 displaySettings):
     dragAdjustNumbers 默认开; DraftNum onPointerDown 早退门控 (关 = 拖动不改值, 滚轮/键入保留)。
     开关放在快捷键设置面板顶部新增「通用」区 (HotkeyPanel.tsx), 经 store.setEditorPref 翻转。
  3) editorPrefs.moveDeadzone2px 默认开 (2px); EditorCanvas applyObjectDrag 死区阈值改取 prefs
     (>1 = 2px / >0 = 1px)。顺带修复潜伏 bug: 原死区内 (1px 微拖) 仍实时改写物件坐标,
     只是 moved=false 不 emit/不入 undo, 松手 cancelDragNoop 弹空快照不还原 → 静默移位且无撤销;
     现死区内直接 return 不应用位移。节点拖拽 (nodeDragRef/nodesMoveDragRef) 与包围框手柄
     (scaleDragRef/rotateDragRef) 各自 moved 逻辑不动。
  4) store 新增 hoverNode + setHoverNode (同值不 emit 防 mousemove 重渲染风暴);
     EditorCanvas refreshHover 同步 hover 锚点 (Alt 层最近锚点 + 非 Alt 悬停选中滑条手柄,
     命中同 mousedown nearestCtrlPoint), onMouseLeave/非 select 工具/拖拽中清空;
     Timelines.tsx SelectionInfoPanel 新增 hover 分支 (优先级: 节点选区 > hover > 物件/预览),
     显示滑条点序号与 x/y 坐标。
  5) 新模块 src/osu/selectWheel.ts: window 捕获阶段全局 wheel 监听, 悬停 <select> 滚动切选项
     (跳过 disabled, 取模首尾循环), 原生 value setter + change 事件驱动 React 受控组件,
     改键捕获态 (hotkeyCaptureActive) 让位; App.tsx 挂载一次覆盖全部枚举框。
- 验证: verifier/v381/check.mjs (源码断言 + CDP 18 项实测: 1a-1c fillText 拦截实测药丸显隐
  (BPM 红药丸不受影响); 2a-2e 拖动调值开/关/滚轮保留/再开; 3a-3e 死区开 1px 不动/2px 动/
  关后 1px 即动/再开复原; 4a-4d hover 锚点出序号+坐标/空白与移走不显示; 5a-5b 网格类型下拉
  滚轮逐项切换且首尾双向循环)。setup 归一 __osuSetLang/localStorage hotkeys/皮肤/editorPrefs/
  displaySettings; 合成 PointerEvent 打 setPointerCapture noop 补丁。
- 顺带适配旧验证器断言 (refreshHover/onPointerDown 块变长, 逻辑不变): v316 窗口 1200→2400,
  v368 窗口 1400→2400, v258 窗口 300→420。
- 回归: v380/v379/v378/v368/v367/v316/v269/v258 全绿 (串行); tsc + vite build 通过。

## v382 — 慢放音质: 编辑器慢放对齐 osu!stable (变速变调) + 自研窗 sinc 重采样引擎
- 用户反馈: 慢放 (0.5x/0.75x, 底栏倍速) 音质比不上 osu!stable, 各频率有失真。
- 诊断 (verifier/v382/measure.mjs, CDP 真实 Electron 内 OfflineAudioContext 渲染测试音 + FFT):
  - 编辑器慢放原路径 = signalsmith-stretch 不变调拉伸 (v296 语义, 非 stable); 稳态单音
    杂散 ~-50dB, 且保时音高本身与 stable 的 HT/慢放 (音高随速度下降) 语义不同。
  - 变调回退/测试游玩 DT-HT 原路径 = Chromium AudioBufferSourceNode.playbackRate
    线性插值重采样 — 实测 0.5x: 5kHz 杂散总量 -31dB / 10kHz -19dB (峰值 -22dB),
    镜像+混叠折回可闻频段, 即"各频率失真"的来源; 0.75x 同样量级。
- 实现:
  1) 新 AudioWorklet 处理器 src/osu/clock/rateResampler.worklet.js: 48-tap Blackman 窗
     sinc 插值 (2048 相位量化表), 减速全带宽重建 (镜像抑制 >70dB), 加速 cutoff=1/step
     抗混叠; 对称窗零群延迟, schedule({output,input,rate}) 在 AudioContext 时间线锚定,
     语义同 AudioBufferSourceNode.start(when, offset); buffers 消息可附带原子 schedule
     (离线渲染下背靠背 postMessage 第二条不送达的防护)。封装 src/osu/clock/rateWorklet.ts
     (?raw 内联 + blob URL 注入, 无外部资源)。
  2) store: rateAdjustPitch 默认改 true (编辑器固定变调, 对齐 stable; signalsmith 不变调
     路径保留为备选, 无 UI 入口); 新增 rateNode/rateGain/rateEndTimer/rateActive 与
     ensureRateNode (幂等预热, PCM transferable 移交); play()/seekWhilePlaying()/
     stopSource()/setAudio() 各加 sinc 支路 (v226 seek dip、v251 采样网格吸附、
     v144 音乐总线、v198 hitsound 停voice 等既有语义全部保留); worklet 未就绪回退原生
     playbackRate 并就绪后自动重进。hitsound 不走变速 (与现状一致, 仅时序随 clock 拉伸)。
  3) Timelines 倍速 tooltip 与 zh-CN 词典改述为变速变调语义。
- 验证: verifier/v382/check.mjs = 源码断言 + 测量断言 (sinc 0.5x/0.75x 单音杂散 <-75dB、
  峰值 <-85dB、THD<0.01%, multi 杂散 <-75dB, 10kHz@0.5 较 Chromium 改善 >40dB;
  实测 0.5x 单音杂散 ~-89dB/峰值 ~-97dB) + CDP 6 组功能实测 (0.5x 走 rateActive 支路且
  谱面位置按 0.5x 推进 / 播放中 seekWhilePlaying 落点正确 / 变速 0.5→1→0.75 支路切换 /
  暂停冻结与继续 / 0.5x 下 hitsound 按拉伸时序发声)。
- 顺带修订: verifier/v295/check.mjs 默认断言 false→true (v382 语义修订, 双模式结构保留)。
- 回归: v381/v380/v379/v378/v226/v295 等 (见任务回报); tsc + vite build 通过。

## v383 — 验证器环境归一加固 (纯测试基建, 不动 app 行为)
- 背景事故: 某次验证器运行把真实 userData (%APPDATA%/osu-map-editor/settings.json) 清成
  0 字节并污染 localStorage → firstRun 向导遮罩 (z-[60]) 吃真实点击 + recents 丢失停在曲库界面
  (App.tsx 快捷键处理 showLibrary 时直接 return) → 热键类 CDP 用例大面积假失败, 语言/显示设置
  断言漂移。
- 根因调查 (谁清了 settings.json):
  1) 主因: electron/main.cjs "menu-state" IPC 每次加载谱面都 readSettings→非原子
     writeFileSync settings.json (recents 持久化); 验证器收尾 electron.kill() 在 Windows 上
     = TerminateProcess 立即断, 落在 writeFileSync 的截断-写入窗口即留下 0 字节文件。
     所有直连真实 userData 的 CDP 验证器每次跑都在写真实配置, 属于结构性风险。
  2) 帮凶: verifier/v281 从 Node 侧直写真实 settings.json (hideTitleBar 开关, 跑完还原;
     中断即丢配置)。
  3) localStorage (i18n.lang / osu-editor:hotkeys / osu-editor:display-settings) 同理被用例
     直接写进真实 profile。
- 加固方案 (verifier/_lib/env.mjs 共享 helper):
  - launchIsolatedElectron(root, port, { seed, settingsPatch, extraArgs }): mkdtemp 独立
    --user-data-dir, 播种真实 settings.json 副本 (缺失/损坏不播种); settings/localStorage 写入
    全部落临时 profile, 真实 userData 只读; killIsolated 杀进程+回收临时目录。
  - normalizeEnv(evalJs): 就绪等待 + __osuSetLang('en') + resetSkinToDefault + backdrop 语义
    (mousedown+mouseup 落遮罩本体) 关曲库面板 — 必须走 onClose, 只摘 DOM 不行 (showLibrary
    状态仍拦快捷键) + 清已知污染 localStorage 键 (不全清, 全清会触发 v349 首跑语言框)。
  - 首跑向导 (播种缺失时出现) 不能 el.remove() (React commit 崩溃) 也不能 display:none
    (向导内 useCounterZoom 量到 0 尺寸 → setState 死循环, React #185 整树卸载, 快捷键监听
    全灭 — v383 实测); 它不拦快捷键/合成事件, 仅挡 CDP Input 真实点击, 保留即可。
- 迁移范围: v340-v369/v378-v382 全部 CDP check.mjs (34 个) + v382/measure.mjs +
  v340/{profile-electron,debug-key}.mjs + v281 (根因修复: 改走 settingsPatch, 不再碰真实
  settings.json)。更早的 cdp-vXXX/probe 类历史脚本 (v13-v337) 属一次性调试件, 未迁移。
- 顺带修复: src/i18n/s2t.ts 补 7 个未覆盖字 (药→藥/触→觸 入 S2T_TABLE, 粉丸死才就 入
  S2T_SAME; display.ts/hotkey.ts 既有文案引入, v346 E 段覆盖率断言 HEAD 上就红)。
- 验证: verifier/v383/check.mjs = 源码断言 (helper 导出/迁移到位/v281 不再直写) + CDP-A
  播种路径 (谱面恢复/无向导/热键通路/真实 settings.json 全程未变/临时 profile 回收) + CDP-B
  无播种路径 (模拟配置丢失: 向导出现但热键与归一仍可用)。
- 回归: 33 个迁移 check.mjs 串行全绿 (含 v346 补表后); v281/v379 单跑全绿; npm run build 通过。

## v385 — 慢放语义修正 (编辑器慢放=不变调, 对齐 lazer 编辑器) + 实时路径瞬态修复
- 语义修正 (用户澄清 + lazer 源码考据, 本地检出 D:/Projects/osuMapEditor/osu):
  - osu.Game/Screens/Edit/Components/PlaybackControl.cs:79: 编辑器播放速度走
    AdjustableProperty.Tempo = 保时音高时间拉伸 (BASS FX / SoundTouch 类);
    RateAdjustModHelper.cs: adjustPitch=true 的 Frequency (变速变调) 是 DT/HT mod 语义,
    不是编辑器慢放。v382 "stable 慢放=变调" 系误判。
  - 改动: store.rateAdjustPitch 默认改回 false (编辑器慢放 = signalsmith-stretch 保时音高);
    v382 的窗 sinc 变调引擎保留给测试游玩 DT/HT (仍比 Chromium 线性插值干净 ~70dB);
    Timelines 倍速 tooltip / zh-CN 词典文案改回不变调语义; v295/v382 验证器断言适配。
  - v384 的 compare-lazer.mjs 以 Frequency (理想重采样) 为基准, 语义已失效, 由
    verifier/v385/check.mjs 取代 (v384 诊断件已清理)。
- 瞬态修复 (v384 实时录音诊断: CDP 真实 dist app, 音乐总线并联 capture worklet 录原始
  PCM — 稳态两条引擎在实时路径都已干净 (sinc 支路 0.5x 杂散 -88dB, 与离线基线一致;
  glitch=0), 用户听到的"音质不行"来自瞬态):
  1) 起播沿咔哒: play() 变速支路无启动斜坡, stretch/重采样引擎从任意相位全幅起输出,
     实测沿跳变 ~0.61 → tempo/rate 两支路加 3ms 起播斜坡 (v216 source 支路同款),
     修复后 0.003 (store.ts play());
  2) 变速切换拼接: setRate 播放中 pause/play 重启 → ~20ms 静音间隙 + 0.62 阶跃咔哒
     → 同引擎内变速 (目标非 1x) 改走 seekWhilePlaying 重锚定 (dip 防咔哒平滑拼接),
     修复后跳变 0、无长间隙; 顺带补 seekWhilePlaying 的 clock.rate 同步 (变速后谱面
     位置推进速率跟随新倍速, 否则 positionMs 仍按旧速率走)。
- 验证: verifier/v385/check.mjs = 源码断言 + 实时录音测量断言 (峰位保持 <1% 偏差 —
  实测 <0.1%; 稳态 glitch=0; 单音杂散 ~-50dB 即 signalsmith 固有水平, 与 lazer BASS FX
  同量级; 起播沿 <0.1; 拼接 jumps=0 且无 >10ms 零跑) + CDP 功能回归 7 组 (默认不变调 /
  0.5x tempo 支路推进 / seekWhilePlaying / 无缝变速位置连续且按新倍速推进 / 回 1x /
  暂停继续 / hitsound 拉伸时序)。
- 回归: v382/v383/v381/v380/v379/v378/v295/v226 (见任务回报); tsc + vite build 通过。

## v386 — v381 两个 editorPrefs 开关挪位: 快捷键面板「通用」区 → 菜单栏「设置」菜单
- 起因: v381 把「数值框拖动调值」(editorPrefs.dragAdjustNumbers, 默认开) 与「物件移动死区 2px」
  (editorPrefs.moveDeadzone2px, 默认开) 放进了快捷键设置面板顶部通用区, 用户要求放到菜单栏。
- 改动 (数据层不动 — editorPrefs.ts / store.setEditorPref / DraftNum 门控 / 死区阈值全保留):
  - electron/main.cjs: 「设置」菜单在「重新配置 osu! 目录与皮肤」下新增两个 checkbox 菜单项
    (MENU_LABELS 三语内嵌标签); 勾选状态 = editorPrefsState (渲染进程经 "editor-prefs-state"
    IPC 上报, 默认全开, 值变化才发); 点击 → menu-cmd { type:'settings-toggle-editor-pref', key }。
  - electron/preload.cjs + src/osu/electronBridge.ts: menuEditorPrefsState 通道 + 命令类型。
  - src/osu/electronMenu.ts: handleMenuCommand 处理翻转 (store.setEditorPref 取反)。
  - src/App.tsx: store.subscribe 上报 editorPrefs 勾选状态 (同 v156 timing-menu-state 模式),
    翻转后主进程 buildMenu 重建勾选。
  - src/components/HotkeyPanel.tsx: 删通用区 (PREF_ROWS / pref-general-section / editorPrefs import);
    src/i18n/dicts/zh-CN/hotkey.ts: 删 pref.* 五键 (菜单文案在主进程 MENU_LABELS, zh-TW 内嵌同步)。
- 验证: verifier/v386/check.mjs = 源码断言 (菜单/IPC 链路 + 面板移除 + i18n 清理) + CDP 实测:
  设置菜单两 checkbox 存在且默认勾; store.setEditorPref 后菜单勾选同步; 菜单 DOM 点击全链路
  (menu-item-click → 主进程 → menu-cmd → editorPrefs 翻转 → 勾选重建); 关闭后 DraftNum 拖动
  不改值/滚轮保留/再开恢复 +5; 死区关后物件 1px 即动/再开 1px 不动; 快捷键面板打开后无通用区。
- 回归适配: v381 check.mjs 的「设置面板通用区开关行」断言改为「HotkeyPanel 不含 + 主进程菜单含」
  (头部注明 v386 挪位), 行为断言不变。
- 回归: v381/v383/v380/v385 串行全绿; tsc + vite build 通过。

## v387 — 手绘滑条全面对齐 lazer: B4 恢复一等 curveType + stable 兼容警告/一键全图转贝塞尔
- 起因: 用户要求手绘滑条逻辑完全照搬 lazer; 有 B4 的谱面提示不兼容 stable 并提供一键转换。
  审计结论: bsplineBuilder.ts / freehandFit.tryCircleArc 已是 lazer 忠实移植, 偏差在蓝图层/存储层。
- 改动:
  - src/osu/parser.ts: 撤销 v377 读入 'B<n>' 即转 'B' 与落盘兜底 — B4 读入/写回原样保留;
    段内类型字母 token (lazer v128 逐段类型, 无 ':') 容错跳过。
  - src/osu/sliderPath.ts: 新增 parseBSplineType; computeRawPath 恢复 'B<n>' 分支
    (bsplineRawPath 上浮, 加 degree 参数); resolveSliderCurveType 保持 B4 (编辑锚点不冲掉类型)。
  - src/components/EditorCanvas.tsx: finishFreehandSlider 非单弧落 'B4' (builder 控制点原样,
    撤销 v377 的 bsplineToStableBezier 落盘); 手绘幽灵直接 'B4' 渲染 — 预览=落盘同形。
  - src/osu/freehand/pathApproximator.ts: 新增 bSplineToBezierSegments (Boehm 段列)。
  - src/osu/convert/bezierPath.ts: sliderToBezierSegments 加 B<n> Boehm 分支 (split/merge/stream/
    sym 下游全通); convert/symSlider.ts: 拼接保持 'B4' (红锚点接缝 = B 样条分段, 形状无损)。
  - src/osu/convert/convertB4.ts (新): countBSplineSliders / convertBSplineSlidersToBezier
    (bsplineToStableBezier 双候选少锚点 + 取整; 对应 lazer LegacyBeatmapExporter.MutateBeatmap)。
  - src/osu/store.ts: b4SliderCount getter + convertAllBSplineSliders (一次 undo + 2.6s toast)。
  - UI: App.tsx 右侧栏顶部 B4 警告条 (data-b4-warning, count>0 显示) + 全部转贝塞尔按钮;
    作图菜单 compose-convert-b4 (main.cjs MENU_LABELS 三语 + electronBridge 命令类型 +
    electronMenu 分发); Inspector 下拉 B4 选项 (B<n> 按原 degree 显示) + 内联 stable 不可读提示。
  - i18n: zh-CN app.b4_warning/app.b4_convert_all/convert.b4_none/convert.b4_converted/
    inspector.curve_bspline/curve_bspline_hint。
- 与 lazer 已知偏差 (单 curveType 模型): 多段笔画内弧段不逐段替换为 P (形状一致, 锚点略多);
  批量转换用双候选 (更少锚点, <=1px) 而非纯 Boehm; 保存含 B4 不弹窗, 警告条常驻。
- 验证: verifier/v387/check.mjs = 纯函数断言 (parseBSplineType / computeRawPath B4≡bsplineRawPath /
  Boehm 往返零误差 / resolveSliderCurveType 保持 / parser B4 往返+字母容错 / convertB4 计数+形状偏差+取整 /
  builder 冒烟) + 接线断言 (parser/sliderPath/EditorCanvas/convert/store/UI/i18n 全链路)。
- 回归适配: v377 (前提反转: 读入/落盘转换撤销, B4 渲染恢复)、v66/v74/v363 (落盘/幽灵断言改 B4)、
  v236 (symSlider 拼接 curveType 断言改 joinType) 均标注 v387 适配; v73/v75 不受影响。
  v346: s2t.ts S2T_SAME 补 兼/警/告/挪/拉 五字 (简繁同形; 顺带覆盖 v386 遗留的 挪拉)。
- 回归: tsc + vite build 通过; 受影响验证器 v66/v73/v74/v75/v236/v363/v377/v346 全绿。
  全量回归另发现 ~24 个 HEAD 上即失败的陈旧验证器 (v15/v28/v40/v60/v82/v83/v95/v132/v163/v217 等,
  经 HEAD worktree 基线对照确认非本次回归, 多为 v163/v365/v366 等旧改动后未适配), 未在本次范围内处理。

## v388 — 数值框滚轮优先调值 (不滚背景) + 选中集 B4 一键转贝塞尔
- 需求: (1) soulten 反馈右侧栏数值框上滚轮滚的是面板/背景, 无法连续调值 — 要求指针在数值框上时
  滚轮优先改数值; (2) 选中物件含 B4 时 Inspector 加「转为贝塞尔」按钮 (v387 只有全图版)。
- 改动:
  - src/osu/numberWheel.ts (新): installNumberWheel — window 全局 wheel 监听 (冒泡阶段非 passive),
    命中 input[type=number] (非 disabled/readOnly) 时 preventDefault 并按 step 属性加减
    (缺省/any → 1; Shift×10 / Alt×0.1 与 DraftNum 同款倍率; 按 step 小数位取整防浮点漂移;
    min/max 属性钳制), 原生 value setter + input 事件触发 React onChange (与 selectWheel v381 同款手法)。
    挂冒泡阶段: DraftNum (v304) 自带的元素级滚轮处理先执行并 preventDefault, 本监听检查
    e.defaultPrevented 跳过, 不重复加减; 改键捕获态 (hotkeyCaptureActive) 让位。
  - src/App.tsx: 挂载 installNumberWheel (紧邻 installSelectWheelCycle)。
  - src/osu/convert/convertB4.ts: convertBSplineSlidersToBezier 加可选 onlyIds: Set<number>
    (缺省 = 全图, v387 行为不变)。
  - src/osu/store.ts: convertSelectedBSplineSliders (选中无 B4 静默; 否则 pushUndo → 按选中集转换 →
    选中物件 invalidatePath → 2.6s toast → emit; 原地改不换 id)。
  - src/components/Inspector.tsx: SliderConvertButtons 加 selB4 过滤 + 「B 样条→贝塞尔 ({n} 条)」按钮
    (data-conv-apply="b4toB"; 单选/多选转换区共用此组件, 两处自动生效)。
  - i18n: zh-CN inspector.bspline_to_bezier (用字均在 s2t 表内, v346 断言通过)。
- 验证: verifier/v388/check.mjs = 纯函数断言 (onlyIds 只转选中集/空集不动作/缺省全图兼容) +
  接线断言 (numberWheel 全要点 + App 挂载 / convertB4.onlyIds / store / Inspector 按钮 / i18n)。
- 回归: tsc + vite build 通过; v387/v346/v381/v377/v236 全绿。
  v304 在此环境失败为历史遗留 (esbuild CLI 无法打 store.ts 传递依赖的 ?raw 导入, HEAD 上同样失败,
  与本次无关)。

## v389 — 滑条右侧 % 数值点击变输入框 (音量设置 / 背景亮度)
- 需求: soulten 反馈音量窗口最右边的 % 数应该可以打数字调整; 同款滑条 (显示设置背景亮度) 一并支持。
- 改动:
  - src/components/DraggableDialog.tsx: 新增共享组件 ClickPct — 平时显示「n%」按钮 (data-pct-display),
    点击变 input[type=number] (data-pct-input, autoFocus 全选); 键入实时生效 (0..100 取整钳制),
    Enter/失焦关闭, Esc 恢复编辑前的值; 滚轮调值由 v388 全局 numberWheel 自动覆盖。
  - VolumePanel.tsx: 主/歌曲/音效三行换用 ClickPct (store.setVolume);
    DisplayPanel.tsx: 背景亮度行换用 ClickPct (store.setDisplayNumber)。
    旧 data-volume-value / data-display-value 属性移除。
  - i18n: zh-CN panels.pct_click_edit (tooltip「点击直接输入数值」, 用字均在 s2t 表内)。
- 验证: verifier/v389/check.mjs = 接线断言 (ClickPct 组件要点 / 两面板接线 / 旧属性移除 / i18n / v168 适配标注)。
- 回归适配: v168 (百分比文本断言改 ClickPct 接线, 标注 v389)。
- 回归: tsc + vite build 通过; v144/v168/v388/v346 全绿。

## v390 — 底栏布局改 lazer 式: 大号时间+当前 BPM / 删「回到开头」/ 测试游玩挪右下角
- 需求 (截图对齐): 左侧大号时间 + 紫色进度% + 黄色当前 BPM; 右侧圆形播放钮 → 倍速 → 黄色全高测试按钮;
  删除「回到开头」按钮; 测试游玩按钮从页签栏挪到右下角; 各控件大小与截图对应。
- 改动:
  - src/components/Timelines.tsx (BottomTimeline):
    - 左侧块: 时间改 stableTimestamp (mm:ss:fff 零垫, 与截图 04:13:315 同款) text-xl 粗体;
      下方一行紫色进度% + 黄色 `{bpm} BPM` (data-bottom-bpm; 当前生效红线 60000/beatLength 取整,
      timingAt 纯函数; 无谱面不显示); 宽度 w-24→w-28。点击时间跳转输入框 (v322/v335) 保留。
      fmt() 删除 (无引用)。
    - 右侧块: 顺序 = 圆形描边播放钮 (w-11 h-11 rounded-full border-2, 低调配色意图保留 v256)
      → 倍速列 (标签+25/50/75/100%) → 黄色全高测试游玩按钮 (bg-yellow-400 黑字, self-stretch px-6,
      data-testplay-btn); 「回到开头」按钮删除 (Square 图标导入移除; zh-CN timeline.back_to_start_title 键删除)。
    - BottomTimeline 加 onTestPlay prop。
  - src/App.tsx: 页签栏测试游玩按钮删除 (Play 图标导入移除), BottomTimeline 传 onTestPlay; F5 快捷键不变。
- 验证: verifier/v390/check.mjs = 接线断言 (时间/BPM 块 / 控件顺序 / 回到开头移除 / 按钮挪位 / 适配标注)。
- 回归适配: v287 (按钮位置断言改 App.onTestPlay + Timelines.data-testplay-btn)、v256 (低调配色断言改描边圆钮)、
  v252 (签名提取正则适配 onTestPlay 参数) 均标注 v390; s2t.ts S2T_SAME 补 局 (布局, 简繁同形)。
- 回归: tsc + vite build 通过; v155/v252/v256/v287/v346/v389/v390 全绿。
- v390-2 (截图精修): 进度% 取整 (98%); 播放圆钮 w-9 h-9 (直径 ≈ 栏高 46%); 倍速控件去边框改纯文本页签
  (激活白色加粗/其余 white/45, gap-3); v256/v390 断言同步适配。
- v390-3 (用户复核回调): 时间字体改回 text-xl 粗体等宽 (v390-2 的 28px 细体不如原版); 下行改
  justify-between — BPM 右缘与上方时间右缘对齐; 倍速标签文案「倍速」→「播放速度」且改 items-start
  左对齐 25% 页签; s2t S2T_SAME 补 截 (截图)。
- v390-4: 对齐仍偏差 — 根因是容器固定 w-28 比时间文字实际宽度大, 差值落在右缘; 改容器 w-fit
  (min-w-24) 随时间文字收缩, justify-between 的 BPM 右缘即时间右缘, 与字体度量无关。

## v391 — 游玩区平移加旋转 + 左侧栏布局 (开关独占行, 缩放/旋转下一行)
- 需求: 游玩区平移功能加旋转; 游玩区平移按钮单独一行, 下一行放缩放和旋转。
- 变换模型: screen = O + B·pan + B·s·F(x), F(x) = 绕游玩区中心 (256,192) 转 θ (最内层);
  平移/缩放语义不变 (pan 在旋转外层, 中键拖动 1:1 跟随光标不受影响)。
- 改动:
  - src/osu/pfRotate.ts (新, 纯函数): pfRotFwd/pfRotInv (度, 绕中心; deg=0 原样返回)。
  - src/osu/store.ts: playfieldRotation = 0 (视图辅助, 不入谱面, 关闭保留值)。
  - src/components/EditorCanvas.tsx: playfieldTransform 返回 rot (关闭/非法倍率 → {...base, rot: 0});
    渲染 scale 后最内层 translate(中心)→rotate→translate 回; toOsu 撤销旋转 (命中/放置仍在未旋转
    osu 系, 全部交互逻辑零改动); __osuToClient/__osuToCanvas 先 pfRotFwd 再仿射;
    Alt+滚轮缩放锚定补偿改用 F(p) (pan' = pan + (s0−s1)·F(p), rot=0 时退化为原式);
    静态层缓存键加 m0.b/m0.c, 旋转时放弃紧凑裁剪改整画布 (旋转非常态, 带宽换正确性);
    中键平移不变。选中框/手柄/网格/穿透链全部经 toOsu 或 ctx 变换, 自动正确。
  - src/App.tsx: 平移按钮 w-full 独占一行 (撤销 v224 与缩放同行), 下一行 Zoom + Rot 两个
    PanNumInput grow 平分 (Rot 步进 1, 1 位小数, 不钳范围), x/y 行不变。
  - i18n: zh-CN app.playfield_rot = 旋转; playfield_pan_title 加旋转说明。
- 验证: verifier/v391/check.mjs = 纯函数断言 (pfRotFwd/Inv: 零转角引用返回/中心不动点/90°/180°/
  任意角往返) + 接线断言 (store/变换/渲染/toOsu/正变换×2/锚定补偿/静态层/UI/i18n/适配标注)。
- 回归适配: v224 (开关整行宽 + 缩放 grow 与旋转同行, 原「同行/不 grow」断言撤销)、v229 (锚定补偿 p→fp)、
  v367 (Zoom 正则加 grow)、v223 (return 形状 + 计数 11 + v367 漂移的 digits 断言一并适配)、
  v217 (__osuToClient x→p.x) 均标注 v391。
- 回归: tsc + vite build 通过; v223/v224/v229/v234/v330/v367/v378(CDP)/v245/v246/v346 全绿。
  v378 CDP 段首跑 8 处失败、原样重跑全绿 = flaky (时序敏感), 非本次回归。
  v217 残留 1 处失败 (Timelines e.clientX 穿透代码, HEAD 上即失败, v360/v378 引入) 未在本次范围处理。

## v392 — CDP 测试窗口多屏让位 (不占主屏)
- 需求: 多屏环境下跑验证器时弹出的编辑器窗口不要占用主屏。
- 改动:
  - verifier/_lib/env.mjs launchIsolatedElectron: spawn env 注入 OSU_VERIFIER=1
    (42 个走共享 helper 的 CDP 验证器全覆盖; 更老的独立 launch 脚本不走 helper, 未覆盖)。
  - electron/main.cjs createWindow: OSU_VERIFIER=1 且存在非主屏显示器时, 窗口初始位置 =
    该屏 workArea 中央 (screen.getPrimaryDisplay/getAllDisplays); 单屏或正常运行 (无环境变量) 行为不变。
- 验证: verifier/v392/check.mjs = 接线断言 (env 注入 / screen 引入 / 非主屏查找 / workArea 居中 / 构造传入)。

## v393 — pattern 库「不记录物件音效」勾选框
- 需求: pattern 库加勾选框, 勾选后收藏的 pattern 不记录物件音效 (hitSound/自定义采样/滑条边音效)。
- 改动:
  - patternLibrary.ts makePattern 加 opts { noHitsound }: 勾选时 hitSound 归零、hitSampleRaw/edgeSoundsRaw/edgeSetsRaw 不存;
    newCombo/comboSkip/曲线数据不受影响 (不属于音效)。
  - store: patternNoHitsound (默认 false) + setPatternNoHitsound, addPatternFromSelection 传入选项; 只影响新收藏, 已存 pattern 不变。
  - PatternPanel.tsx: 对齐选项行追加勾选框 (data-pattern-nohitsound), 行加 flex-wrap 防挤压。
  - zh-CN 词典: pattern.no_hitsound / no_hitsound_hint。
- 验证: verifier/v393/check.mjs (纯函数: 默认记录/noHitsound 剥离/落盘默认音效 + 源码断言)。
  回归: tsc + vite build + v86/v87/v346 全绿。

## v394 — 手动改过曲线类型的滑条不再被节点编辑强制改型
- 需求 (soulten): 在 L/C 模式放红点、或有红点时放白点会强制切换到贝塞尔; 手动改过的模式不要切换。
  仅记录本次编辑, 不存档。
- 改动:
  - store.ts: manualCurveType: Set<number> (手动改过曲线类型的滑条 id) + markManualCurveType(id); load() 换谱清空。
  - Inspector.tsx: 曲线类型下拉 onChange 先 markManualCurveType(o.id) 再 upd。
  - EditorCanvas.tsx: applySliderPoints 对记录内的滑条跳过 resolveSliderCurveType (不再红点=>B / P≠3降级);
    Ctrl 插点的 L→P 升级 (v240) 同样跳过。
- 验证: verifier/v394 (纯函数守卫语义 + 源码断言); 适配 v240 (升级断言加守卫)。

## v395 — 多边形生成不限制顶点超出游玩区
- 需求 (soulten): 多边形顶点超出游玩区不再拦截 (原 lazer 同款「无法创建」)。
- 改动: polygon.ts 移除出界提前返回 (outOfBounds 恒 false, 字段保留兼容); PolygonDialog 移除红色警告行;
  zh-CN 词典删 convert.polygon_out_of_bounds; s2t S2T_SAME 补「照」。
- 验证: verifier/v395 (源码断言 + 复用 v64 纯函数); 适配 v64 (出界段改断言照常生成, 出界源码断言反转)。

## v396 — 滑条转连加快捷键 (默认 Ctrl+Shift+F)
- 改动: hotkeys.ts 注册 stream 动作 (变换类, 默认 Ctrl+Shift+F, menuId compose-stream 可改键);
  App.tsx keydown 派发 (选中集含滑条才开窗, 与菜单同规则); main.cjs compose-stream 菜单显示快捷键 (acc() 同步改键);
  Inspector 滑条转连打按钮加 {key} 提示; zh-CN 词典 hotkey.action.stream / sliders_to_stream 加 {key}。
- 验证: verifier/v396 (源码断言); 适配 v212 (菜单项断言接受新 accelerator)。

## v397 — 面板前/后位置距离按 1.0x 间距基准 (不受间距控制影响)
- 需求 (soulten): 右上角详细信息的前位置/后位置距离 (如 1.2x) 不再随当前 DistanceSpacing 变化, 固定按 1.0x 间距计算。
- 改动: spacing.ts spacingMultiplier 基准 = distPx / (100 * SM * SV * 间隔拍数) (不含 DS; DS<=0 不再返回 null);
  distanceSnapPxPerBeat / distanceLockDistance (锁定间距放置) 仍含 DS 不变。selectionSpacingInfo 与 previewSpacingInfo 同源生效。
- 验证: verifier/v397 (纯函数: DS=1/2/0.5/0 同距离同倍率 + 放置基准不变 + 源码断言);
  适配 v45 (DS=2 仍 0.714x + 公式断言)、v149 (DS=0 不再 null + check 公式断言)、v145 (公式断言)。
- 回归: tsc + vite build 通过; v45/v55/v64/v65/v145/v149/v212/v240/v242/v286/v346 全绿。

## v398 — 滑条转连打间距曲线重做 (自定义勾选 + 指数底数/倍率/重复+镜像)
- 需求 (soulten): ①旧「指数」字段是幂指数不是底数, 用起来不像; ②UI 对齐批量复制弹窗风格:
  不勾「自定义连打间距」= 普通固定间距; 勾选后出三项 — 指数底数 (预设 1 = 线性) /
  倍率% (旧「变化到%」, 阈值放大到 2000%, 正反方向调节精度相同) / 重复次数 + 是否镜像重复。
- 改动:
  - stream.ts: StreamCurve 废弃; StreamParams 改 customSpacing/expoBase/rampPercent(1~2000)/repeats(1~16)/mirrorRepeat;
    权重 streamSpacingWeight = 1+(k-1)·(B^ph-1)/(B-1) (B=1 线性, B>1 前慢后快, B<1 前快后慢; 相位按重复次数分段,
    镜像时奇数段反向); migrateStreamParams 迁移遗留参数 (linear→底数1; expo→底数=旧指数值; bell→重复2+镜像;
    bellInv→倍率 200-end+重复2+镜像; equal→固定间距)。采样: 非镜像段末 (v230 端点语义), 镜像段中点 (保对称)。
  - StreamDialog.tsx: 曲线下拉框移除, 改自定义勾选框 (data-conv=custom-spacing), 勾选后三行
    (testid=expo-base 0.01~100 step0.01 / ramp-percent 1~2000 / repeats 1~16 + data-conv=mirror-repeat)。
  - zh-CN 词典: +stream_custom_spacing/stream_fixed_hint/stream_expo_base/stream_ramp_percent/stream_repeats/stream_mirror;
    -curve_*/stream_end_percent/stream_exponent; s2t S2T_TABLE 补 旧→舊。
- 验证: verifier/v398 (底数形状端点/单调性/重复镜像/迁移/固定间距 + 源码断言);
  适配 v36/v40 (tests+check)/v41/v222 (重写)/v230 (tests+check)/v346 (动态域 curve_*→stream_*)。
  回归: tsc + vite build + v36/v41/v222/v230/v346 全绿; v40 残留 1 处失败 (Ctrl+点击切换选中, HEAD 遗留非回归)。

## v399 — 对称滑条开启时拖拽圆弧头节点旋转崩溃修复 (转换预览渲染缓存回收)
- 需求 (soulten): 开启对称滑条功能时, 拖拽圆弧滑条头节点旋转 n 圈后页面崩溃。
- 根因: 转换预览物件每次重算都用新 genId, 而渲染层按物件 id 缓存滑条路径 (sliderPath.ts pathCache) /
  滑条身贴图与描边贴图 (renderer.ts bodyCache/outlineCache, invalidatePath 联动清除) — 旧预览 id 的缓存条目
  永不失效, 拖动几千帧内存暴涨页崩。已排除 computeSymSlider/SliderPath 纯计算崩溃 (15120 次路径采样复现脚本全过)。
- 改动: store.ts 新增私有 clearConversionPreviewCache (遍历预览物件逐个 invalidatePath);
  setConversionPreview 换代前 / applyConversion 应用前 / closeConversion 关闭时三处调用回收。
  放置幽灵 (v318, id<0, 不走 setConversionPreview) 不受影响。
- 验证: verifier/v399 (源码断言: 三处回收 + 缓存按 id 键控前提)。
- 回归: tsc + vite build 通过; v44 (转换预览)/v236/v243 (对称滑条)/v340 (贴图缓存) 全绿。

## v400 — 右键删除滑条头节点 (lazer 语义: 下一点变新头)
- 需求 (soulten): 支持右键删除滑条头节点 (参考 lazer)。
- 改动: sliderPath.ts deleteSliderPoint 允许 index 0 — 去掉首点, 下一个控制点变新头 (滑条起点移到该点,
  applySliderPoints 天然把 pts[0] 写成新头); 头部只删单点 (pts[0]==pts[1] 成对时留下同坐标点作新头, 几何起点不变);
  删后不足 2 点不可删。EditorCanvas.tsx sliderAnchorContextPress 的 i===0 分支从「吞掉不删」改为删头 +
  写回 + resnapSliderLength 重吸附 + invalidatePath, 不可删时仍吞掉 (右键头 ≠ 删滑条); 红转白/删白点分支不变。
  放置中滑条右键 = 完成放置, 不受影响。
- 验证: verifier/v400 (纯函数: 删头/头部成对/下限保护/非头部行为不变 + 源码断言);
  适配 v25 (tests: 删头断言替换头部保护; cdp: 右键头部删除后起点移到 (200,100), undo 链改 5 步; README 规格行标注)。
- 回归: tsc + vite build 通过; v25/v26/v29/v35/v44/v236/v243/v340/v399 全绿;
  v118/v319/v326 失败为 HEAD 遗留陈旧断言 (git stash 验证与本次改动无关)。

## v401 — Alt 框选后 Alt+点选无法取消红锚点修复 (同坐标锚点整组切换)
- 需求 (soulten/None1637): 用 Alt 框选锚点后, 按住 Alt+点选不能取消框选锚点; 红色锚点必现, 太密的红色锚点也会遇到。
- 根因: v309 的 Alt 点选只切换 redPairPartner 一个配对; 同坐标下标 3 个及以上时 (三连重复点 / 两对红锚点
  同坐标重合 — 太密红锚点滑条常见), 框选把同坐标全部下标选中, 点选只切一对, 剩余下标仍选中 (锚点看起来仍选中),
  而再点 nearestNode 仍返回同坐标序号在前的下标 → 只把那一对加回, 0→满 死循环永远取消不掉。
  复现: 纯函数模拟框选+连点, 三连 [1->3->1->3] / 双对重合 [2->4->2->4] 均清不掉 (单红对正常)。
- 改动: sliderPath.ts 新增 altNodeToggleGroup — 与命中点同坐标的全部下标视为一个锚点整组切换:
  整组已全选 → 全部取消; 否则先补齐整组 (再点即整组取消)。EditorCanvas nodeAltPress 命中分支改用之
  (单白点/单红对行为不变); redPairPartner 保留给节点拖拽 (pairWith) 使用。
- 验证: verifier/v401 (纯函数: 白点/红对/三连/双对重合的切换组 + 端到端模拟连点 4 次 0->满->0->满 稳定交替 + 源码断言);
  适配 v309 (bug2 段改断同坐标整组)、v266 (Alt 点击断言)、v117 (加选/减选断言)。
- 回归: tsc + vite build 通过; v266/v304(HEAD 即崩溃)/v309/v316/v317/v360/v371/v401 通过或与 HEAD 持平;
  v117 残留 1 处 (渲染: 选中节点黄环, HEAD 遗留非回归)。

## v402 — 暂留模式 (关打击动画) 滑条锚点可交互时间范围异常变大修复
- 需求 (soulten): 关闭打击动画时 Alt 选取锚点的时间范围异常巨大; 不只 Alt 选取, 滑条的互动时间都变长了;
  开打击动画时正常 (有预览线才能选)。
- 根因: 锚点交互候选 (Alt 点选 nodeAltPress / 节点框选 / hover 锚点 / 整组拖 nodeGroupDragPress /
  未选滑条锚点按下 unselectedSliderNodePress / 时间轴覆盖区穿透 playfieldNodePress) 用 isVisibleAt 过滤,
  而暂留模式 (点击特效开 + 打击动画关) 下 isVisibleAt 为 v215 头/尾圈渲染残留延长到 end+HIT_LINGER(800ms) —
  滑条身 end+HIT_FADE(240ms) 已消失, 锚点不可见却仍能被框选/点选 (比正常窗口多挂 ~560ms)。
  渲染侧 hover 预览/锚点高亮环早在 v342 已收紧到 end+HIT_FADE, 交互侧漏改。
- 改动: lifecycle.ts 新增 sliderAnchorInteractiveAt (= [time-preempt, end+HIT_FADE], 不受暂留模式影响,
  与 v342 渲染门控同窗); EditorCanvas 锚点候选 5 处 + 节点框选 candidates/keepNodes (v277 例外同口径) 改用之。
  isVisibleAt 渲染窗口不变 (头/尾圈残留照常渲染); hitTest 物件级过滤不变 (残留期头/尾圈可见, 仍可点选本体);
  已选中滑条的锚点编辑 (singleSliderNodePress) 不受窗口限制 (选中装饰常驻, 有意为之)。
- 验证: verifier/v402 (纯函数: 三种开关组合下交互窗边界 + isVisibleAt 不变 + 源码断言);
  适配 v273/v316 (候选例外断言改锚点窗口文本)。
- 回归: tsc + vite build 通过; v7/v27/v45/v147/v154/v215/v273/v277/v316/v342/v360/v371 全绿。

## v403 — 曲库: 未索引谱面按文件名信息可搜 + 选中谱面插队解析
- 需求 (soulten): ①未索引完的谱面要等几分钟才索引到, 应能按文件名中有的信息先搜到;
  ②索引中的谱面右侧一直显示"索引中", 当前选中谱面应提前插队。
- 改动 1 (骨架可搜): librarySearch.ts 新增 partialQueryNeedsIndex (查询是否含骨架答不了的文件内容条件:
  数值/length/keys/mode/tag/source) 与 matchLibraryEntryPartial (仅文件名可答条件参与:
  自由文本 + [diff] 段 + artist/title/creator/author/mapper/diff 文本键)。SongLibrary 筛选改
  `e.partial ? matchLibraryEntryPartial : matchLibraryEntry`; 「等待索引」提示 (needsIndexHint) 收窄到
  仅含文件内容条件时显示。骨架的 beatmapSetID (目录名前缀) 数字兜底搜索同样可用。
- 改动 2 (选中插队): SongLibrary 新增升级叠加层 (upgradesRef/demandParsedRef/upgradeTick) —
  选中骨架条目时立即按需枚举+parseIndexEntry 其目录全部 .osu (一目录仅数文件, 秒级), 同 key 覆盖骨架,
  右侧详情/筛选即时变完整; 不等后台索引队列 (v293 的 prioDir 目录插队保留, 本改动解决"队列还远"的体感)。
  视图层 viewEntries 叠加 upgradesRef (后台批次到达时同 key 同内容, 幂等); 重扫清空叠加层;
  scanGen 守卫 (关面板/重扫即取消)。
- 验证: verifier/v403 (骨架文件名可答条件命中/排除 + 提示条件 + 完整条目行为不变 + 源码断言);
  适配 v299 (骨架搜索断言)、v291 (提示条件断言)。
- 回归: tsc + vite build 通过; v290/v291/v293/v297/v299 全绿。

## v404 — 交互优先级: 滑条锚点 > 可交互UI > 物件 > 不可交互UI
- 需求 (soulten/None1637): v378 让四侧 UI 下物件完整穿透后, 点下方时间轴会选中物件而不是跳转;
  soulten 定优先级 — 只有滑条点可以无视所有 UI 选取; 物件在快捷键注释这种不能互动的 UI 下能拖曳。
- 改动:
  - store.ts: 新增 playfieldAnchorPress 桥字段 (锚点级穿透)。
  - EditorCanvas.tsx: 注册 playfieldAnchorPress = Alt 锚点切换/框选 → 已选节点整组拖 → 选中单滑条锚点编辑 →
    未选滑条锚点自动选中 (与 playfieldNodePress 同序, 但不含旋转/缩放手柄与物件本体);
    window 捕获拦截对 data-ui-interactive 容器只放锚点级穿透 (物件/手柄不再吞事件),
    data-ui-pass 容器 (不可交互 UI) 维持 playfieldNodePress 完整穿透链; 锚点压过控件不变 (v378)。
  - Timelines.tsx: TopTimeline mousedown 改问 playfieldAnchorPress (物件本体不再穿透时间轴)。
  - App.tsx: 四侧容器 (上时间轴行/左栏/右栏/底栏) 标 data-ui-interactive;
    右栏底部快捷键注释块标 data-ui-pass (其下物件仍可拖拽)。
- 验证: verifier/v404 (源码断言: 锚点级链组成/捕获优先级顺序/四侧标记/pass 豁免);
  适配 v360 (TopTimeline 穿透断言)、v378 (onDown 提取窗口 700→1400)、v70 (BottomTimeline prop 形态, HEAD 遗留)。
- 回归: tsc + vite build 通过; v45/v129/v360/v361/v362/v378(残留 1 处 CDP flaky, 与 HEAD 持平)/v401/v402/v403 全绿或持平。

## v405 — 旋转/缩放窗口布局对齐 stable (Rotate by / Scale by)
- 需求: 布局照 stable 截图重构 (顶部提示语 + 滑条与数值框联动 + 分组框), 尽量保留现有功能;
  「逆时针」「顺时针」按钮用户认不出含义, 改名「逆时针旋转一次」「顺时针旋转一次」。
- 改动:
  - transform.ts: 新增纯函数 axisScaleFactors (「应用于 X/Y 轴」勾选换算, 未勾选轴倍率按 1 =
    stable 的 Apply to X-axis/Y-axis) / angleForDirection (选方向 = 角度取符号绝对值, 顺正逆负) /
    directionForAngle (输入角度反推方向, 0 保持原方向)。
  - TransformDialog.tsx: 旋转 = 提示语「输入旋转角度:」+ 滑条(±180°)与角度框联动 + 方向分组
    (dir-cw/dir-ccw 单选, 与角度符号双向同步, tf-rotate 关窗记忆) + 原点分组 (游玩区中心/选区中心/
    自定义, 顺序对齐 stable; 节点模式仍隐藏, 原点恒锚点包围盒中心);
    缩放 = 提示语「按倍率缩放选中物件的间距:」+ 滑条(0.1..2)与 x 倍率框联动 + 原点分组 + 应用于分组
    (axis-x/axis-y 勾选 + y 倍率框 + x:y 固定, 均并入 tf-scale 关窗落盘);
    预览/提交统一走 sx/sy = axisScaleFactors(factor, factorY, axisX, axisY); 分组用 fieldset+legend
    (Group 组件); 滑条 className accent-sky-500 与音量窗口一致; 对称模式不变。
  - 保留功能锚点: apply-rotate/lock-ratio/factor/factor-y (step 0.005, digits 3) 等 testid 与属性不变;
    预览会话/选区切换归零/undo 语义不变。
  - i18n: 新增 angle_prompt/scale_prompt/direction/apply_to/axis_x/axis_y/ccw_once/cw_once;
    selection/center 改「选区中心/游玩区中心」; 闲置 key angle/factor 移除; s2t S2T_SAME 补「某」。
- 验证: verifier/v405 (tests.ts 纯函数: axisScaleFactors 四组合/angleForDirection/directionForAngle;
  check.mjs 源码断言: 滑条联动/分组框/方向同步/轴向勾选/按钮改名/持久化/词典);
  适配 v282 (提交改传 sx/sy)、v307 (lockRatio 并入 scaleParams)、v315 (tf-scale 持久化新形态)、
  v360 (节点提交 sx/sy + 原点分组框断言)。
- 回归: tsc + vite build 通过; v282/v307/v315/v346/v367 全绿; v344/v360/v379 (CDP) 全绿。

## v406 — 滑条尾吸附节拍开关 + 验证器窗口不抢焦点
- 需求1: 开关控制拉滑条时滑条尾是否吸附节拍细分; 用户确认作用范围 = 放置拖尾 + 节点编辑后重吸附都受控, 默认开 (=现状)。
- 改动:
  - editorPrefs.ts: 新增 sliderTailSnap (默认 true, localStorage 'osu-editor:editor-prefs' 持久化)。
  - sliderPath.ts: placementLength / resnapSliderLength 开头各加闸 — 关时直通 max(1, floor(几何全长)),
    跳过 snapSliderLength/锁定间距步长。所有调用点 (放置 1877/1927、节点拖拽 1965/1999、插删点、
    红转白、变换手柄、timingRecalcSliders、TransformDialog、merge) 因共用这两个函数全部受控。
  - App.tsx: 左栏 Lock Notes 下方新增整宽开关按钮 (data-slider-tail-snap="toggle", Magnet 图标,
    store.setEditorPref 翻转); i18n app.slider_tail_snap/_title。
  - electron/main.cjs: OSU_VERIFIER=1 时 BrowserWindow show:false 创建 + maximize 后 showInactive() —
    验证器窗口不再抢焦点 (用户反馈跑回归测试窗口弹出打断输入); v392 的多屏挪位逻辑保留, isVerifier 提取共用。
    老脚本若不经 launchIsolatedElectron 可手动 OSU_VERIFIER=1 前缀获得同样行为。
- 验证: verifier/v406 (tests.ts: 开=吸附 8tick=100 / 关=直通 110 / 锁定间距分支同直通 / 下限 1px;
  check.mjs: 字段/闸/按钮/词典断言)。回归: v160/v218 残留失败为 HEAD 遗留 (git stash 对比确认, v365/v366 改语义后的陈旧断言),
  v219/v365/v381/v386/v346 全绿; CDP v344/v379 + 焦点敏感 v332/v336 在 showInactive 下全绿。

## v407 — 时间轴 Alt+拖滑条尾 = 改绿线 SV 调时长 (不加折返)
- 需求2: 上方时间轴拖滑条尾默认仍改折返; 按住 Alt 拖尾 = 增/改绿线 SV 使滑条持续时间变化而长度/折返数不变
  (用户确认触发方式 = Alt, 不加开关)。
- 改动:
  - 新模块 src/osu/timingSv.ts: svForDuration (由目标时长反解 SV, 钳 [0.1,10], 非法入参 null) /
    beatLengthForSv (-100/sv) / svAt (svPointAt, 红线重置 stable 语义) / greenLineAt (同刻绿线)。
  - Timelines.tsx: tailResizeRef 加 mode/svOld/headGreen/headCreated/restore/lastEnd; 按下时 e.altKey 定模式
    并记 svOld = 头处旧 SV; mousemove SV 分支: 目标尾时间 snapMs 吸附节拍 → applySvTailDrag:
    头绿线已有则改/否则插入 (采样字段继承现有点, effects=0), 尾时间插恢复绿线还原 svOld (逐帧先摘后插,
    跨度内有其他 timing 线则不插 — 已知限制, 与 osu duration 头 SV 口径一致), 拖回原时长摘除本次新建头绿线;
    全程 beginDrag/commitDrag = 一步 undo。折返模式 (不按 Alt) 与单击尾端选尾节点不变。
- 验证: verifier/v407 (tests.ts: 反解闭环 length/vel=目标时长/slides 入公式/钳制/红线重置;
  check.mjs: mode 分支/绿线增改/恢复点/摘除逻辑断言)。回归: v35/v79/v213/v320/v322/v345 全绿, tsc 通过。

## v408 — 复制选中滑条锚点, Ctrl+V 按加点规则插入滑条
- 需求3: 支持复制选中的滑条锚点并插入滑条; Ctrl+V 插入位置与添加单个锚点 (v319/v326) 同规则。
- 改动:
  - sliderPath.ts: 新增 insertAnchorGroup(points, segIdx, group) — 整组插到 segIdx 段后, 组内顺序/红对保留。
  - store.ts: 新增 nodeClipboard (相对首锚点偏移序列) 与 cursorOsu (EditorCanvas toOsu 每次换算时写入);
    copy() 前置节点分支 — 节点选区非空且属同一条滑条时复制锚点 (不动物件剪贴板/系统剪贴板;
    跨多条滑条落空), 物件/绿线复制清空锚点剪贴板; paste() 前置锚点分支 — nodeClipboard 非空 +
    恰好选中一条滑条 + 光标已知 时走 pasteNodesIntoSlider: 段下标 = 距光标最近非零长控制点线段
    (跳零长红对), 整组平移使首锚点落在光标原位置 (撤堆叠), resolveSliderCurveType 保型
    (v394 手动改型例外) + resnapSliderLength + invalidatePath, 一次 undo, 粘贴后选中新插入组。
  - EditorCanvas.tsx: toOsu 写 store.cursorOsu。
- 验证: verifier/v408 (tests.ts: 插入下标/顺序/红对保留/钳制/不改入参; check.mjs 源码断言);
  适配 v102 (paste 守卫两语句化)、v322 (copy 正则窗口 1600→2600)。回归: v102/v113/v209(HEAD 即崩, 遗留)/
  v265/v322/v357/v380/v401 全绿或持平, tsc 通过。

## v409 — 在选中锚点处分割滑条
- 需求4: 支持在选中的滑条锚点处将滑条分割, 分割后的子滑条将被选锚点各复制一份 (缝点双侧共有)。
- 改动:
  - sliderPath.ts: 新增纯函数 splitSliderAtAnchors(o, indices) — 下标按整条控制点数组 (0=头点);
    排序去重并剔除头尾锚点 (无可切点返回 null); 缝点双侧各一份; curveType: L 段保持 L,
    P 段恰 3 点保持 P 否则 B, B/B<n>/C 一律 B; slides=1; hitSound/newCombo/comboSkip/hitSampleRaw
    仅首段; edgeSoundsRaw/edgeSetsRaw 首段继承头端、末段继承尾端、中间缝填 '0'/'0:0' (原串存在才写)。
  - store.ts: 新增 splitSelectedSliderNodes() — 每条带节点选区的滑条各自分割 (支持多滑条),
    子滑条时间顺序衔接 (下段开始 = 上段结束, 时长 = length/vel), 每段 resnapSliderLength
    (遵守 v406 尾吸附开关), 一次 undo, 完成后清空节点选区并选中全部子滑条。
  - Inspector.tsx: 单选/多选两个 Convert 区新增「在锚点处分割」按钮 (data-conv-apply="split-anchors",
    nodeSelectionCount>0 时显示); 词典 zh-CN/inspector.ts 加 inspector.split_at_anchors; s2t 补「割」。
- 验证: verifier/v409 (tests.ts: L/P/B/B4/C 继承/缝点双份/头尾剔除/hitsound 分配/null 情形/不改入参;
  check.mjs 源码断言)。回归: v213/v401/v37 全绿; v117 选中节点黄环失败已 stash 对比确认为 HEAD 遗留;
  v346 (补字后) 与 tsc 通过。

## v410 — 不按 Alt 点选滑条锚点 (需求5)
- 选中滑条后不按 Alt 单击锚点即可选中锚点 (多选也支持); 点选与拖拽共存。
- 改动 (EditorCanvas.tsx):
  - singleSliderNodePress: mods 补 shiftKey; 命中锚点按下时 —
    无修饰: setSelectedNodes 单选替换为该锚点 (物件选区保留), 拖拽走 nodesMoveDragRef 整组拖通道
    (该点已在节点选区, 红对由 withRedPartners 带上), 未过移动死区松手 = 纯点选 (cancelDragNoop 弹空快照);
    Shift+点击: altNodeToggleGroup 整组加选/减选 (v401 同坐标语义), 纯切换不开拖拽 (对齐 v266 Alt 纯点选);
    Ctrl+点击: 保持现状 — nodeDragRef 单点拖 + 松手切红 (v118), 不动节点选区。
  - nodeGroupDragPress: 直接命中未选锚点时 return false 放行点选 (黄框 dq 内但未命中锚点仍整组拖, v309 不变)。
  - 未选滑条锚点 (unselectedSliderNodePress) 按下 = 选中该滑条并同时选中该锚点, 拖拽照旧。
- 验证: verifier/v410 (源码断言 + CDP 冒烟: 无Alt点选=1/Shift加选=2/Shift减选/拖拽位移/单击未选锚点单选替换/Ctrl切红不动选区)。
  适配 v362 (singleSliderNodePress 签名补 shiftKey)。
  回归: v25/v266/v309/v401/v402/v404/v360/v361/v305/v306/v307/v277/v344 全绿; v369/v362 复跑转绿 (CDP flaky);
  v117/v118/v378(2a-2c)/v379(6处) 失败经 stash 对比确认均为 HEAD 遗留 (本机环境); tsc + vite build 通过。

## v411 — 修「时间轴 Alt+拖滑条尾改 SV 无效, 只能拉出橙色框」
- 根因: TopTimeline mousedown 开头把事件委托给 store.playfieldAnchorPress (v360/v404 穿透链),
  其 Alt 分支无条件进 nodeAltPress — Alt+空白 = 节点框选 (橙色框), 事件被吞,
  Timelines 的拖尾分支 (v407, e.altKey 定 SV 模式) 永远执行不到。
- 修复 (EditorCanvas.tsx): playfieldAnchorPress 的 Alt 分支加命中预检 — 只在命中锚点 (切换选中)
  或滑条本体 (Alt 点选, v371) 时穿透; Alt+空白 return false 放行给可交互 UI。
  行为变化: Alt+空白节点框选在时间轴等可交互 UI 上不再触发 (画布内与不可交互 UI 上不变)。
- 验证: verifier/v411 (源码断言 + CDP: Alt+拖尾 → 选区保留/折返数不变/新增绿线/无框选/不 seek;
  无修饰拖尾仍改折返)。适配 v404 (anchorPress 正则窗口 1200→2200)。
  回归: v404/v360/v361/v407/v35/v213/v410 全绿, tsc + vite build 通过。

## v412 — 直线手绘滑条落 'L' 而非 'B4'
- 问题: 拉一条直线滑条 (按住拖动手绘) 也被标记为 B4 并触发 B4 警告条。
  根因: finishFreehandSlider 非单弧一律落 'B4'; 直线拖动因共线让 tryCircleArc 圆弧拟合失败
  (circularArcProperties 退化 invalid), singleArc=false。
- 修复:
  - freehandFit.ts: 新增 collinearLinePoints(ctrl, tol=3) — 所有中间点到 首→尾 连线垂直距离 ≤3 osu px
    判定共线, 返回折叠后的 [首, 尾]; 否则 null。
  - EditorCanvas finishFreehandSlider: 无红锚点分段 (points 无 red) 且共线时折叠落 'L';
    有红锚点的共线多段不折叠 (分段语义保留); 单弧 'P' / 其余 'B4' 不变。
- 验证: verifier/v412 (tests.ts: 共线/微抖/超容差/斜线/两点/退化/不改入参; check.mjs 源码断言)。
  适配 v377/v66/v74 (落盘类型断言加 linePts 分支)。回归: v387/v388/v377/v66/v73/v74 全绿, tsc 通过。

## v413 — Ctrl+点物件不生成滑条锚点
- 需求 (soulten): 按住 Ctrl 不能点选多个滑条 — Ctrl+点击落在互动物件上时应做多选切换,
  不要在物件上生成滑条点; 没有选到互动物件 (空白) 才可以生。
- 改动 (EditorCanvas.tsx): singleSliderNodePress 的 Ctrl 插点分支 (v118/v319/v326) 前置
  `if (hitTest(p.x, p.y)) return false;` — 命中任何互动物件 (含本滑条身) 放行给 objectPress
  走 v40 的 Ctrl toggleSelect; 空白处维持 v326 插点语义不变; 锚点手柄上的 Ctrl 拖拽/切红 (v410)
  分支在前, 不受影响。
- 验证: verifier/v413 (源码断言 + CDP: Ctrl 点圆圈=多选不插点 / Ctrl 点空白=插点 / Ctrl 点锚点=切红)。
  适配 v326/v319 (blk 结尾正则 return;→return true; 消掉 HEAD 遗留失败并转绿,
  命中门槛断言改写为 v413 新语义)、v402 (锚点候选计数 5→6, v410 点选候选 +1)。回归见 v415 节。

## v414 — 物件移动死区开关同步移除滑条点死区
- 需求 (soulten): 滑条点其实也有移动死区, 关闭「物件移动死区 2px」选项时把滑条点的死区也移掉。
- 改动 (EditorCanvas.tsx): applyNodeDrag 与 applyNodesMoveDrag 的起步阈值由恒定 1 osu px 改为
  `<= (editorPrefs.moveDeadzone2px ? 1 : 0)` — 开关关闭时阈值归零, 任意位移即生效。
- 验证: verifier/v414 (源码断言两条阈值语句 + CDP: 关开关后 1px 微拖即位移 / 开开关时 1px 不位移)。

## v415 — 拖滑条点时 HUD 显示节点实时坐标
- 需求 (soulten): 滑条点在移动时右上角信息显示的不是它的资讯, 应该显示位置 (x/y)。
- 改动:
  - store.ts: 新增 `activeNodeDrag: { objId: number; idx: number } | null` — Ctrl 单点拖起手时设置
    (+emitSelection), mouseup 清空; SelectionInfo.nodeInfo 结构补 `x/y` 字段。
  - Timelines.tsx SelectionInfoPanel: 最高优先级 dragPt 分支 — 拖拽中显示
    `Slider Point #i/n` + 实时 `x:.. y:..`; 单节点选区 (非拖拽) 的 nodeInfo 分支也渲染坐标行。
- 验证: verifier/v415 (源码断言 + CDP: 拖拽中面板显示节点坐标 / 松手后恢复物件信息)。
- v413–v415 回归: v410/v401/v402/v404/v360/v361/v35/v213/v266/v309/v344/v379/v346/v233/v268
  全绿或持平 (v379 6 处失败为 HEAD 遗留, stash 对比确认); tsc + vite build 通过。

## v416 — 测试游玩 HUD: 皮肤光标 + 光标拖尾 + 隐藏系统光标
- 需求: 游玩时光标对齐 osu! stable/lazer — 皮肤 cursor.png 居中绘制, cursortrail.png 拖尾
  (最近 ~120ms 轨迹渐缩渐隐, 按住击打键更密/更不透明), 覆盖层隐藏系统光标。
- 改动:
  - osu/skin.ts: Skin 接口加可选 `cursor`/`cursortrail` 字段, SKIN_FILES 注册
    cursor.png/cursortrail.png (默认皮肤与用户皮肤目录共用既有通道, 用户目录 @2x 优先,
    skinScaleAdjust 半尺寸绘制); resetToProcedural 显式清两字段 (可选字段不在程序化底内,
    不换肤清场会旧肤残留)。
  - osu/gameplay/hud.ts (新建): TRAIL_MS=120 / updateTrail (按住逐帧采样, 未按住 8ms 节流)
    / trailAlpha (渐隐, 按住 0.8 vs 0.45) / trailScale (1→0.3 渐缩) — 纯函数可单测。
  - TestPlayOverlay.tsx: 拖尾先画光标后画; 光标尺寸 = 固有尺寸 (@2x 减半) 上限圈径
    (与 v298 判定弹出同一取舍, 保持简单), 按住 ×1.15; 皮肤缺失回退原白圈 (按住略缩),
    拖尾皮肤缺失不画; 覆盖层根 div 与 canvas 加 cursor-none, mod 栏/退出/跳过按钮
    本就有/补 cursor-pointer。
- 验证: verifier/v416 (tests.ts: 节流/逐帧/修剪/渐隐渐缩数值; check.mjs: skin.ts 字段注册
  与清场、绘制顺序、回退、cursor 样式断言)。

## v417 — 测试游玩 HUD: 谱面背景 + 压暗
- 需求: 测试游玩绘制谱面背景图 (编辑器已有的 store.backgroundImg), cover 铺满 512×384
  osu 坐标区 (居中), 其上 0.7 黑压暗; 转盘期间 renderer 既有额外压暗照旧叠加;
  背景未加载/不存在维持纯黑。
- 改动:
  - osu/gameplay/hud.ts: coverRect(imgW, imgH, boxW, boxH) — cover 适配矩形 (max 比例,
    居中, 退化尺寸回退整盒防 NaN)。
  - TestPlayOverlay.tsx: 渲染循环内在 renderPlayfield 之前绘制背景 + rgba(0,0,0,0.7)
    压暗 (条件绘制, 缺图维持纯黑); 每帧读 store.backgroundImg, 异步加载完成自动出现。
- 验证: verifier/v417 (tests.ts: 16:9/竖图/同比例/0 尺寸; check.mjs: 绘制顺序、压暗层、
  条件绘制、转盘压暗保留断言)。

## v418 — 测试游玩 HUD: 歌曲进度条
- 需求: 画面底部 (避开左下 combo) 横向进度条 — 细轨道 + 已播放高亮填充, 进度 =
  (currentTime - 首物件时间) / (末物件结束时间 - 首物件时间), 钳 [0,1], 白色半透明。
- 改动:
  - osu/gameplay/testPlaySession.ts: 新增只读 `firstTime` (构造时首物件时间, 复用既有
    first 局部变量)。
  - osu/gameplay/hud.ts: playProgress(time, firstTime, lastEnd) — 钳 [0,1], 无效区间返 0。
  - TestPlayOverlay.tsx: HUD 段 combo 之后画进度条 — 60% 宽居中 (避开左下 combo),
    轨道 rgba(255,255,255,0.25) + 填充 rgba(255,255,255,0.85)。
- 验证: verifier/v418 (tests.ts: 边界/中点/钳制/无效区间; check.mjs: 公式、颜色、布局、
  绘制顺序断言)。

## v419 — 测试游玩 HUD: Skip 跳过按钮
- 需求: currentTime 在首个物件前且距离 >3000ms 时, 画面下方中间显示 DOM 按钮「跳过」
  (i18n); 点击 store.seek(首物件时间 - 2000); 点按钮不触发击打判定。
- 改动:
  - osu/gameplay/hud.ts: canSkip(time, firstTime) (time < firstTime - 3000) /
    skipTarget(firstTime) (firstTime - 2000) — 跳过落地 (2000 < 3000) 后按钮自然隐藏。
  - TestPlayOverlay.tsx: showSkip state + skipRef (rAF 内可见性变化才 setState);
    firstTimeRef 供 onClick; mousedown 防护 `[data-mods-bar],[data-skip-btn]`;
    按钮样式仿 mod 栏 (bottom-16 居中, font-mono, cursor-pointer 恢复 v416 隐藏的光标)。
  - i18n: zh-CN/panels.ts 加 'testplay.skip': '跳过' (跳同形/过在字表, s2t 无需补字)。
- 验证: verifier/v419 (tests.ts: 显示边界/落地隐藏; check.mjs: 源码断言 + CDP:
  造首物件 10s 的图 → 进测试游玩 → 按钮出现且文案 en=Skip → 点击 seek≈8000 →
  按钮隐藏 → 退出还原 editorTime=0)。
- v416–v419 回归: tsc (tsconfig.app.json) + vite build 通过; v287/v288/v289/v294/v295/v298/
  v300/v390/v385/v147/v178/v401/v402/v404/v410/v413/v346 全绿 (exit 0)。v346 期间因新词条
  注释混入「過/射」字触发 s2t 覆盖率断言 (扫描含注释), 改注释措辞后转绿, 词典本身无需补字。

## v420 — 测试游玩: Hit lighting 命中泛光
- 需求: 物件命中时在命中位置画皮肤 hitlighting.png (@2x 优先), 加色混合 lighter,
  约 240ms 内放大淡出, 画在物件爆炸下层; miss 不触发; 皮肤缺失不画。
- 改动:
  - osu/skin.ts: Skin 接口加可选 `hitlighting`, SKIN_FILES 注册 hitlighting.png
    (@2x 走 fileVariants/skinScaleAdjust 既有通道), resetToProcedural 显式清场。
  - osu/gameplay/hud.ts: HIT_LIGHTING_MS=240 / hitLightingState(age) — null 不画,
    alpha 1→0, scale 1→1.8 线性。
  - osu/renderer.ts: drawSceneObjects gameplay 分支, 物件本体 (drawCircle/drawSlider 分派)
    之前绘制 — gi.state==='hit' 且距 gi.hitAt ≤240ms 时以 lighter 混合画于命中位置
    (含堆叠偏移); 尺寸 = 固有尺寸 (@2x 减半) 128-box 上限 256, 同 v150 hitcircle 族取舍。
    滑条泛光锚定头命中位置; 转盘 gi.state 永不为 'hit', 天然不触发。
- 验证: verifier/v420 (tests.ts: 状态函数边界/单调性; check.mjs: 皮肤注册/lighter/
  命中条件/绘制顺序断言)。

## v421 — 测试游玩 HUD: Combo 数字弹出动画
- 需求: 左下 combo 计数在 combo 增加时弹跳 — 瞬时 ~1.6x, 150~200ms 缓动回 1.0
  (lazer ComboCounter pop); 归零/断连击不弹跳。
- 改动:
  - osu/gameplay/hud.ts: COMBO_POP_MS=180 / comboPopScale(age) = 1+0.6(1-k)² (ease-out)。
  - TestPlayOverlay.tsx: 会话内 prevCombo/comboPopAt 追踪, rAF 每帧算缩放; combo 绘制
    (皮肤数字与文字回退) 以左下锚点为中心包 save/translate/scale/restore, popS=1 时不变换。
- 验证: verifier/v421 (tests.ts: 1.6x/180ms/单调回落; check.mjs: 触发条件与包裹断言)。

## v422 — 测试游玩: 被动掉血 (HP drain)
- 需求: 游玩中随时间缓慢掉血, 速率随 HP 难度缩放 (EZ/HR 调过的 hp 直接用); 首物件前不掉,
  break 段内不掉; 血量钳 [0,1], 永不失败规则不变。
- 量纲取舍: 按需求给定 hpDrainRate × 0.018/s 实现。已核对 lazer 源码
  (osu.Game/Rulesets/Scoring/DrainingHealthProcessor.cs): lazer 实为按谱面命中序列
  二元搜索自适应速率 (目标最低血 HP0≈99%/HP5≈90%/HP10≈40%, 且 drain 期间不产生失败),
  固定 0.018/s 比 lazer 激进 (HP5 ≈ 0.09/s), 但简单且无判负风险, 测试游玩场景可接受 —
  取舍已在 hud.hpDrainPerMs 注释注明。
- 改动:
  - osu/gameplay/hud.ts: hpDrainPerMs(hp) = hp × 0.018 / 1000 (注释注明出处与取舍)。
  - osu/gameplay/judgement.ts: TestScore.drain(amount) — 钳 [0,1], 负数忽略。
  - osu/gameplay/testPlaySession.ts: update() 顶部按帧差结算 — 条件
    `time > drainT && time >= firstTime && !inBreak(time)` (首物件门控 + v423 breaks 段内不掉;
    seek 倒退不掉), drainT 每帧更新 (break 边界误差 ≤1 帧)。
- 验证: verifier/v422 (tests.ts: 量纲/钳制/session 集成 — 首物件门控/HP0/break 段内外/
  seek 倒退; check.mjs 源码断言)。

## v423 — 测试游玩: Break 休息段提示
- 需求: break 进行时画面中央偏上显示剩余秒数 + 「Break」字样 (i18n); 血量 >50% 绿向上箭头
  否则红向下 (lazer break 末 pass/fail 箭头简化, 画简单三角); 无 break 段不显示。
- 数据方案 (改动最小): break 不经 parser 建模 — parser 本就 byte 级保留 [Events] 原文
  (rawSections.Events), store.resetBreaks 同款正则 (2,start,end / Break,start,end);
  TestPlaySession 构造时 parseBreaks(bm.rawSections?.['Events']) 解析为 breaks: BreakSpan[],
  inBreak() 供 v422 drain 门控共用。
- 改动:
  - osu/gameplay/hud.ts: BreakSpan / parseBreaks (大小写兼容, 倒置/非法丢弃) / breakAt (含边界)。
  - osu/gameplay/testPlaySession.ts: readonly breaks + inBreak()。
  - TestPlayOverlay.tsx: HUD 段末尾 — breakAt(session.breaks, time) 命中时画
    pass/fail 三角 (中央偏上 0.26H) + t('testplay.break','Break') + 剩余秒数 (ceil)。
  - i18n: zh-CN/panels.ts 加 'testplay.break': '休息' (s2t 已覆盖, 无需补字)。
- 验证: verifier/v423 (tests.ts: 解析数字/关键字/大小写/注释/背景行/倒置/边界命中;
  check.mjs: 会话解析入口/覆盖层绘制/i18n 断言)。
- v420–v423 回归: tsc + vite build 通过; v346 因注释混入「均」字触发覆盖率断言,
  注释改纯 ASCII 措辞后转绿 (词典本身无需补字); 全量 25 个验证器回归见本节末结论
  (v287/v288/v289/v294/v295/v298/v300/v390/v385/v147/v178/v401/v402/v404/v410/v413/
  v346/v416–v419/v420–v423 全绿)。

## v424 — 批量删除选中滑条锚点 (Delete 键)
- 需求 (soulten): 框选了一串滑条锚点按 Delete 想一次性删掉, 现状只能右键逐个点删
  (且节点+物件同选时 Delete 会误删整条滑条)。
- 语义 (对齐 v401 选中语义/lazer, 取舍见代码注释):
  - 同坐标配对组整组删 (withRedPartners 展开 — 红锚点对选其一等于选整组, 删也整组删;
    含头部成对时头对整组删, 与 v400 右键头部只删单点不同 — 批量语义以选区为准);
  - 头/尾被删: 剩余首/尾点数组平移成新头/尾 (v400 同款); 删后剩余 <2 控制点 → 删整个滑条
    (避免非法物件); curveType 保型/重解析同右键单点口径 (resolveSliderCurveType,
    v394 manualCurveType 例外); resnapSliderLength (v406 尾吸附开关); invalidatePath;
    一次 undo; 清节点选区保物件选区; lockNotes 不动; 右键单点删除路径不变。
- 改动:
  - sliderPath.ts: 新增纯函数 deleteSliderPoints(pts, indices) — 越界忽略/空集返回副本/
    剩余 <2 返回 null/不改入参。
  - store.ts: 新增 deleteSelectedNodes() — 上述语义全量落地 (App 'delete' 分支路由目标)。
  - App.tsx: 'delete' 分支 — 节点选区非空优先 deleteSelectedNodes (物件+节点同选优先节点,
    注释说明), 否则维持 deleteSelected 删物件/绿线现状。
  - hotkeys.ts: 'delete' 条目标签补「(物件/选中锚点)」(快捷键帮助面板说明; 无新 i18n key)。
- 验证: verifier/v424 (tests.ts: 批量删中间/头/尾/头尾同删/红配对整组/剩余<2 null/越界/
  不改入参/withRedPartners 展开; check.mjs 源码断言 + CDP: 选红对一个点 Delete 整组删/
  undo 还原/全选节点 Delete 删整物件/空节点选区维持删物件)。
- 回归: v400/v401/v402/v404/v409/v410/v411/v413/v414/v415/v266/v309/v346/v416–v423 全绿;
  tsc + vite build 通过。

## v425 — 右栏 (Inspector) 按钮组件化: Btn 组件
- 需求: 右栏按钮三处手写样式 (v146 模块级 Btn / 转换区 cls / 删除按钮) 高矮不齐;
  数字输入框与按钮不等高; 图标靠 -mt-0.5 hack 对齐。
- 改动:
  - 新建 src/components/Btn.tsx: variant normal (bg-white/10 系) / primary
    (bg-pink-500 hover:bg-pink-400 font-bold, 仿转换弹窗主按钮) / danger (bg-red-500/30 系,
    仅删除用); 统一 h-7 px-2 rounded text-[11px] inline-flex items-center justify-center
    gap-1 whitespace-nowrap select-none disabled:opacity-40; data-* 属性经 rest spread
    透传 (data-conv-*/data-tf 等 CDP 钩子原样保留)。不用闲置 shadcn ui/button
    (亮色 HSL token 与深色 UI 不搭)。
  - Inspector.tsx: 全部手写按钮 (模块级 Btn/cls/删除) 替换为新组件 (删除 variant="danger");
    图标 14px + 文本 gap-1 居中 (去掉对齐 hack); NumIn h-7 与按钮等高 (原 py-0.5 矮一截)。
- 取舍: primary 用白字 — 需求描述含「黑字」但项目弹窗主按钮 (SplitDialog/StreamDialog 等)
  均为 text-white font-bold, 从「仿弹窗主按钮」目标与项目现状。
- 验证: verifier/v425 (纯源码断言: 组件存在/三 variant/旧样式串清零/danger 接线/
  NumIn h-7/CDP 钩子 split-anchors×2·polygon×2·data-tf·data-hs 全保留)。

## v426 — 右栏视觉宽度恒定 (224/zoom) + 变换/转换区布局韧性
- 需求: 右栏固定 224 布局 px (w-56), 根容器 CSS zoom (v217) 缩小后右栏被同比压窄,
  变换行 flex-wrap 混排互相挤压。
- 改动:
  - App.tsx: 右栏 w-56 改 style={{ width: 224 / uiZoom }} (uiZoom 取 v217 useUiZoom 通道) —
    布局宽随 zoom 反比, 视觉恒定 224px; 只改右栏, 左栏 w-56 不动。
  - Inspector.tsx 变换区: 旋转/缩放/镜像三行改 label+输入框一行 (NumIn 默认
    flex-1 min-w-0 吸收剩余宽, 调用点固定 w-16/w-14 清零; 自定义原点输入对 w-full 整行)、
    按钮独占下一行 — 旋转/镜像 grid grid-cols-2 (按钮 w-full), 缩放单按钮 w-full;
    label 加 whitespace-nowrap。
  - 转换/生成 4 处按钮排 (单选/多选各 2): flex gap-1.5 flex-wrap 改 flex flex-col gap-1,
    每枚按钮整行不再挤一排。
- 验证: verifier/v426 (源码断言: 224/uiZoom 接线且仅一处/右栏不再 w-56/grid×2/flex-col×4/
  NumIn flex-1/固定宽清零/CDP 钩子保留; probe-width.mjs 一次性 CDP 抽测: 2560×1560 下
  getBoundingClientRect 宽 = 224.0 视觉 px)。

## v427 — Inspector 英文长文案缩短
- 需求: 英文按钮文案过长 (Counterclockwise 16 字符等), 且不接受 CCW 类纯字母缩写。
- 改动 (en 内联默认值 + zh-CN 词典同步):
  - 旋转按钮: 文本只留 Rotate (en/zh 均同词), 方向靠 RotateCcw/RotateCw 图标表达;
    完整文案进 title tooltip (en 'Rotate 90° counterclockwise'/'Rotate 90° clockwise',
    zh '逆时针旋转一次'/'顺时针旋转一次')。
  - 镜像按钮: 'Horizontal ({key})'/'Vertical ({key})' 砍 ({key}) 修饰 (半宽按钮放不下
    'Horizontal (Ctrl+H)'), hotkey 挪进 tooltip — 'Flip horizontally ({key})'/
    zh '水平镜像 ({key})', 仍经 hotkeyLabel 随 v321 改键同步; 快捷键在下方 hint 行也可见。
  - 'Split at Selected Anchors' → 'Split at Anchors' (×2 处, zh '在锚点处分割' 不变)。
  - 其余逐个判断保留: 'Apply Factor'/'Sliders to Stream'/'Merge into Slider' 等 ≤17 字符
    已够短; 'Split Slider (Equal Time)'(25)/'Polygon Generator ({key})' 整行按钮放得下;
    hint/tooltip 段落可换行不动。词典新用字 (次) 已在 s2t S2T_SAME 表内, 无需补字。
- 验证: verifier/v427 (词典/源码断言 + en 长度巡检: >25 字符仅限 tip/hint/整行按钮类);
  v346 (A-G 全绿, 含 s2t 覆盖率与四语言 CDP 切换)。
- v425–v427 回归: tsc (tsconfig.app.json) + vite build 通过; v346/v409/v213/v410/v413/
  v401/v402/v404 全绿。宽扫 30 个 Inspector 相关旧验证器: 本次改破 v404 (右栏 div 换行接
  style)/v108/v109 (右栏 w-56 断言)/v146 (Btn 模块顶层断言→独立模块导入) 均已适配并标注,
  适配后 v404/v146 全绿, v108/v109 各残留 1 条与 HEAD 持平 (下时间轴位置旧断言, HEAD 即红);
  v115(3)/v117(1)/v321(4)/v36(1) 失败经 git stash 对比确认均为 HEAD 遗留 (数目持平);
  其余 23 个全绿。

## v428 — 左侧栏视觉宽度恒定 (224/zoom) + 抗挤压
- 需求 (用户截图): 左栏「Grid Snap」带图标按钮文字换行成两行、控件被挤压; 根因同右栏 —
  v426 只改了右栏, 左栏 (App.tsx w-56) 仍固定 224 布局 px 随 zoom 缩小。
- 改动 (src/App.tsx, 只改样式不改功能):
  - 左栏 w-56 改 style={{ width: 224 / uiZoom }} — 与 v426 右栏同方案, 视觉恒定 224px,
    zoom=1 排版在任意缩放级别一致。
  - 栏内 15 枚 px-3 py-1.5 按钮 (曲库/皮肤半宽/工具/各开关/Grid Snap) + 6 条标签行
    (节拍/倍率/ZoomRot/xy/间距旋转/原点坐标) + 撤销重做半宽钮统一 whitespace-nowrap;
    PanNumInput 外层 span 同步 nowrap。
  - v430 首跑实测驱动的两处修复: en 'Song Library'→'Library' (半宽钮 101px 放不下 117px
    内容, 砍修饰词, 全名在 title; zh 曲库不变); 锁定间距倍率 range 加 h-7 (原生默认太矮,
    0.6 档视觉 9.6px <14 不可用阈值)。
- 验证: verifier/v428 (源码断言: 左栏 224/uiZoom 接线/不再 w-56/左右共 2 处/nowrap 计数);
  v430 ui-audit 两档尺寸复跑左栏零违规。
- 旧断言适配 (均标注): v108/v109 (左栏 w-56→224/uiZoom), v217 (左右栏 w-56 计数→224/uiZoom
  计数, 该断言 v426 时已破), v149 (range 类串 +h-7), v351 (CDP 按 'Song Library' 找钮→
  兼容 'Library')。

## v429 — 右栏按钮快捷键从文本挪到 tooltip
- 需求: 右栏按钮文本不再显示快捷键 ('Delete (Del)'/'Sliders to Stream (1, Ctrl+Shift+F)'/
  'Polygon Generator (Ctrl+Shift+D)'), 悬停 tooltip 显示 功能详情+快捷键 (hotkeyLabel
  通道, 随 v321 改键同步); 与 v427 旋转/镜像同一模式。项目无现成 tooltip 组件, 用原生 title。
- 改动 (src/components/Inspector.tsx + zh-CN/inspector.ts):
  - stream: 文本 'Sliders to Stream ({n})', title=inspector.stream_tip
    ('Convert sliders to a circle stream ({key})'/'把滑条转成连打单点 ({key})');
  - polygon ×2: 文本 'Polygon Generator', title=inspector.polygon_tip;
  - delete: 文本 'Delete'/'删除', title=inspector.delete_tip ('Delete selected objects
    ({key})'/'删除选中物件 ({key})');
  - 词典注释的「曾」字补进 s2t S2T_SAME (v346 E 覆盖率)。
  - 范围外说明: duplicate 按钮文本本无快捷键后缀 (Ctrl+D 在菜单/快捷键面板可见), 未动。
- 验证: verifier/v429 (源码+词典断言); v346 A-G 全绿。

## v430 — 界面不可用控件/按钮换行检测 (常驻 UI 审计)
- 新建 verifier/ui-audit/check.mjs (CDP, launchIsolatedElectron): 2560×1440 (zoom 1) 与
  1280×720 (zoom 0.6 档) 两种尺寸 (Emulation.setDeviceMetricsOverride — setWindowBounds
  对启动最大化窗口不生效, 实测) × 全选/单选滑条两种选区态遍历 DOM:
  - 按钮换行: Range.getClientRects 行顶去重, 容差 max(8, 0.7×字号) — 同行为 baseline 对齐的
    混合字号 (text-lg+text-xs 页签/工具钮) 不误报; nowrap 横向溢出 (scrollWidth>clientWidth)
    也算违规;
  - 不可用控件: 视觉高 <14 或宽 <20 (checkbox/radio 原生小控件豁免) / 被 overflow:hidden
    祖先裁剪 (最近滚动容器 auto/scroll 停止上溯 — 右栏滚动可达内容不误报); disabled 豁免;
  - 输出 选择器路径+文本+实测尺寸(+裁剪几何), 白名单机制 (path/text 子串+kind, 逐条注明原因)。
- 首跑发现与处置:
  - [修, v428] 'Song Library' 半宽钮横向溢出 117>101 → en 改 'Library';
  - [修, v428] 锁定间距 range 0.6 档 9.6px 高 → h-7;
  - [误报修复] 混合字号按钮 (页签/工具) 行高容差 2px→max(8,0.7fs); 右栏滚动内容裁剪误判
    → 最近滚动容器语义;
  - [白名单遗留, 非左/右栏] 上时间轴紧凑按钮 (data-wave=mode/layer/close, data-tp-add,
    缩放 +/-) 0.6 档视觉 9.6px; 底栏控制行 1280×720 横向超宽 — data-speed-input 速度钮与
    data-testplay-btn 被右侧裁切 (实测元素 x=1263..1487 > 视口 1280)。待单独版本处理。
- 最终: 两档尺寸 UI_AUDIT_CLEAN (exit 0, 白名单 7 条打印不计失败)。
- v428–v430 回归: tsc + vite build 通过; v346/v425–v429/v404/v409/v213/v103/v151/v223/v224/
  v235/v351/v367/v380/v381/v406/v45/v56/v77/v78/v84/v86/v90/v94/v97 全绿; v426/v149/v351/
  v108/v109/v217 适配后转绿或与 HEAD 持平; v108(1)/v115(3)/v163(2)/v391(1) 失败经 git stash
  对比均为 HEAD 遗留 (数目持平)。

## v431 — 独立弹窗交互层级高于物件/锚点 (点击穿透屏蔽)
- 需求: 所有独立弹窗 (Rotate/Scale/Duplicate/多边形/滑条转连打/分割/显示设置/音量设置等)
  压在游玩区上时, 点弹窗任意位置 (含 padding/空白) 不得穿透到背后的物件/锚点; 右键同理。
- 根因 (EditorCanvas window 捕获穿透链, v361/v378/v404):
  1) onDown: v378 让 anchorFirst (锚点命中 playfieldAnchorHit) 先于控件判定计算并压过一切,
     而 [data-dialog] 排除排在其后 — 弹窗正好压在锚点上时左键穿透 (选中锚点/开拖);
  2) onCtx (v378 右键穿透): 完全没有对话框排除 — 弹窗上右键穿透删锚点/红转白
     (sliderAnchorContextPress, 选中单滑条时白锚点 curvePoints-1)。
  弹窗普通区域 (无锚点) 的左键原本已被旧 :551 控件/对话框排除挡住 (回归保留)。
- 修复 (最小改动):
  - EditorCanvas onDown: `if (el.closest('[data-dialog]')) return;` 提前到 anchorFirst 计算
    之前; 旧控件选择器里的 [data-dialog] 移除 (已由提前排除覆盖);
  - EditorCanvas onCtx: 同款 [data-dialog] 排除;
  - 非 DraggableDialog 的弹窗根元素补 data-dialog: SongLibrary/FirstRunWizard/UnsavedDialog/
    SkinListPanel/SkinPicker/LangFirstRun (DraggableDialog 自带 data-dialog={testid},
    Rotate/Scale/Duplicate/Polygon/Stream/Split/SymSlider/显示/音量/热键/图案/几何/Timing 点
    等全部共用, 自动覆盖)。shadcn ui/dialog 系仅被未引用的 command.tsx 残留使用, 跳过。
- 不穿透面边界: hover/wheel 本就不穿透 — 弹窗渲染在 App 根层 (EditorCanvas 兄弟),
  画布 onMouseMove/onWheel 是画布容器上的 React 监听, 弹窗事件不冒泡经过; window 级
  wheel (numberWheel/selectWheel) 按 target 过滤 input/select; window mousemove 只在
  拖拽进行中续喂 (v228/v313 有意设计, 含批量复制向量/对称锚点标记拖拽, 不动)。
- 验证 (verifier/v431/check.mjs): 源码断言 (排除先于 anchorFirst / onCtx 排除 / 各弹窗
  data-dialog 覆盖) + CDP (端口 9501): 8 锚点滑条环绕游玩区中心 + 显示设置面板 (视口居中
  必盖住锚点) — A 弹窗上左键不穿透 (selected/nodes 不变; 修复前 nodes>0), B 弹窗上右键
  不删锚点 (curvePoints 8→8; 修复前 8→7), C padding 点击无 seek/选区/拖拽副作用,
  D 关窗后同位置点击恢复选中物件。全绿。
- 回归: tsc + vite build 通过; v360/v401/v402/v404/v411/v413/v409/v410/v346 全绿;
  ui-audit UI_AUDIT_CLEAN; v361 两处失败为适配 (v431 移动 [data-dialog] 写法 + v428 左栏
  去 w-56 class 致 `div.w-56` 选择器失效 → 改几何特征查找), 适配后全绿。

## v432 — 左栏英文横向溢出修复 (Zoom 输入被裁 / Grid Rotation 溢出栏外)
- 用户反馈 (英文界面截图): ① Playfield Pan 'Zoom [1.000] Rot [0.0]' 同行, 英文 label 把输入框
  挤到 ~55px, '1.000' 尾位被裁; ② Grid Snap 'Spacing [32] px … Rotation [90.0] °' 同行,
  实测 ~276px 超栏内容宽 223px, 左栏出现横向滚动条, Rotation 输入溢出栏外要滚动才摸得到。
- 根因: 左栏视觉宽恒定 224px (v428), 两行按中文宽度设计 ('间距'/'旋转' 2 字 ≈ 'Spacing'/
  'Rotation' 一半宽), 英文必然溢出; 旧 ui-audit 漏检 — clippedBy 对滚动容器豁免
  (overflow-y:auto 连带横向也可滚 → 「滚动可达」不算裁切)。
- 修复 (行重构为主, 裁剪兜底为辅):
  - App.tsx: Zoom/Rot 拆两行, Spacing/Rotation 拆两行 — 各 label shrink-0 + 输入框
    flex-1 min-w-0 拉满剩余宽 (x/y 行不变); GridSpacingInput w-12 → flex-1 min-w-0,
    rotation input w-14 → flex-1 min-w-0 (消灭固定宽堆砌);
  - 左栏容器加 overflow-x-clip 兜底, 注释注明: 裁剪会掩盖未来视觉问题, 但 ui-audit
    col-hscroll 按 scrollWidth 口径检测不受影响, 有恃无恐才加。
- ui-audit 扩展 (verifier/ui-audit/check.mjs):
  - 双语遍历 en/zh-CN (原只靠 normalizeEnv 归一 en; 溢出与文案宽度强相关, 两种都要跑);
  - col-hscroll: 左/右栏容器 scrollWidth > clientWidth+1 → 违规 (附最超出行诊断) —
    堵「滚动可达」豁免漏洞;
  - num-clip: type=number 且 scrollWidth > clientWidth+3 → 违规 (数字裁位不可读;
    +3 阈值滤 Chromium spin button 固有 ~2px 占位 — 167px 宽框显示 '90' 也报 +2 的
    固有差实测确认)。
- en 首跑抓到 (全部即本版修复对象): Zoom num-clip 59>53, 左栏 col-hscroll 276>223
  (最超出行超 61px), spacing num-clip 47>45 (固有差, 阈值化后消); zh 无新增。
- 验证 (verifier/v432/check.mjs): 源码断言 (两行各自独占/无 w-12/w-14 固定宽/左栏
  overflow-x-clip/ui-audit 三能力) + ui-audit 子进程双语两档 UI_AUDIT_CLEAN + tsc。
- 回归: tsc + vite build 通过; v426/v425/v149/v346/v361 全绿; v428/v108 适配后绿或与
  HEAD 持平 (v428 标签行 6→8, v108 容器 class 加 overflow-x-clip); v217(1)/v108(1)/
  v109(1) 失败经 git stash 对比均为 HEAD 遗留 (数目持平)。

## v433 — 快捷键速查面板补全固定手势 (Alt+拖滑条尾改 SV 等)
- 用户反馈: 「Alt+左键拖动上方时间轴滑条尾改绿线 SV」(v407) 在快捷键速查面板看不到描述。
  要求系统盘点所有固定交互 (不在可改键注册表 hotkeys.ts 的鼠标手势/修饰组合/固定按键),
  凡速查面板未列的全补。
- 盘点 (grep EditorCanvas/Timelines/App 全部修饰键/鼠标分支, 对照表 verifier/v433/inventory.md):
  41 项 — ✅已有 5 (框选/Ctrl+点选/滚轮走时间等) / 📋注册表 10 (Alt+滚轮缩放、中键平移、
  Q/W/E/R 放置预设、时间轴缩放滚轮等 — 设置面板可见可改, 不重复) / — 不单列 4 (基础拖动、
  转盘右键完成等, 注明原因) / ➕新增 12 条 + 2 条文案更新。
- 新增条目 (App.tsx 右栏 cheatsheet, 两个子分组):
  - 游玩区手势: 右键物件删除 (v30/v114) / 选框手柄旋转缩放+Shift/Alt 修饰 (v49/v50) /
    锚点点选·Alt 切换·Alt 框选·Shift 减选 (v371/v410/v266/v317) / Ctrl+点击插锚点·Ctrl+点锚点
    转红 (v319/v326/v413/v118) / 右键锚点删白点红转白 (v29/v400) / Ctrl+滚轮吸附加倍减半·
    Shift+1..8 设细分 (v334/v321) / 滑条放置 Ctrl=红点·拖动=手绘·双击末点置红·右键完成
    (v208/v66/v318) / 弹窗标记可拖动 (v313);
  - 时间轴手势: 拖物件/连体条/绿线改时间·拖转盘右缘改时长 (v32/v142/v102/v320) /
    拖滑条尾改折返·**Alt+拖尾改 SV**·点折返圆选节点 (v35/v407/v213 ← 用户点名) /
    双击 BPM/SV 药丸编辑·右键物件/绿线删除 (v63/v31/v113) / 下时间轴点击拖动跳转;
  - 文案更新: hk_copy_paste/hk_delete 补「物件/选中锚点」(v408/v424)。
- 用户候选答复: 在锚点处分割 (v409) 无快捷键 (Inspector 按钮); Ctrl+拖拽无此手势;
  双击时间轴仅药丸编辑; Q/W/E/R 与中键/Alt+滚轮均在注册表。
- 词典: zh-CN app.ts +16 key; s2t 补 势补绘 (S2T_TABLE) + 末 (S2T_SAME); en 走 t() 回退。
- 验证 (verifier/v433/check.mjs): 新增 key ⊆ zh 词典且面板引用 / 更新文案含锚点中英对应 /
  注册表与画布无 v433 痕迹 (纯文档) / 对照表覆盖全部用户候选 / tsc。全绿。
- 回归: tsc + vite build 通过; v346 (含 s2t 覆盖率/CDP 四语言) / ui-audit (面板变长无换行溢出,
  双语两档 CLEAN) / v432 / v428 全绿。

## v434 — 快捷键设置界面固定键位区补全
- 用户指正: v433 补的是右栏速查面板, 但要看的是**快捷键设置界面** (HotkeyPanel)。
- 改动: HotkeyPanel.tsx 固定键位区重构为「游玩区/时间轴」两子组, 复用 v433 速查面板的
  app.hk_* 词条 (同源, 双语一致); 旧 hotkey.fixed.* 八条明细 (与新条目重复) 从组件与 zh-CN/hotkey.ts
  词典移除, 仅留 fixed.title。右栏速查面板 v433 内容保留。
- 验证: tsc 通过 (本轮起应用户要求不跑回归批测, 太慢)。

## v435 — 左栏 Playfield Pan / Grid Snap 恢复紧凑单行
- 用户反馈: v432 拆两行后输入框独占整行过大; 「为什么不简写英文的旋转为 rot 而是要改大输入框」。
- 改动 (App.tsx): Zoom/Rot 恢复单行 (两个 grow PanNumInput 平分, 同 x/y 行; en 标签本就 Zoom/Rot);
  Grid Snap 的 Spacing/Rotation 恢复单行, en 标签 'Rotation'→'Rot' (与 Playfield Pan 一致, zh 旋转 不变),
  输入框 flex-1 min-w-0 平分剩余宽度。v432 的 overflow-x-clip 兜底与 ui-audit col-hscroll/num-clip 检测保留。
- 适配: verifier/v432/check.mjs 两段结构断言改写为 v435 单行口径 (注释标注)。
- 验证: tsc 通过。

## v436 — 测试游玩只读 (禁改任何物件)
- 用户实测: 游玩测试界面中还能拖动滑条节点。
- 根因: EditorCanvas 的 window 捕获穿透链 (v378/v404) 不感知 TestPlayOverlay,
  覆盖层全屏但左/右键事件仍被链上锚点/物件分支消费。
- 修复 (TestPlayOverlay.tsx): 根元素加 data-dialog="testplay" — v431 的弹窗排除
  (`el.closest('[data-dialog]') return`, 左键 onDown :552 / 右键 onCtx :572) 直接放行,
  游玩中无法选中/拖动/删除物件与锚点; 击打输入由覆盖层自处理不受影响; 键盘与菜单本就有
  testPlay 屏蔽 (App.tsx:278/412)。
- 验证: tsc 通过; 源码确认 v431 排除点在锚点判定之前。

## v437 — 批量复制窗口「镜像重复」选项
- 需求 (soulten「重複次數&是否鏡像重複」): 用户澄清是**批量复制**窗口要加镜像重复
  (滑条转连打的 指数底数/倍率/重复次数+镜像 v398 已有, 不缺)。
- 语义 (用户确认): 隔份镜像 + 轴可选 — 第 2/4/6… 份绕锚点轴向几何镜像 (位置与滑条形状都翻转),
  平移向量不镜像 (各份仍沿向量行进); 轴 = vertical 竖直轴(左右翻转) / horizontal 水平轴(上下翻转)。
- 改动:
  - duplicate.ts: DuplicateParams + mirrorRepeat/mirrorAxis (默认关/竖直轴, 遗留持久化参数自动取默认);
    computeDuplicate 在缩放+旋转之后、平移之前对第偶数份做镜像 (转盘不动)。
  - DuplicateDialog.tsx: 「旋转锚点」区后新增「镜像重复」行 — checkbox + 勾选后出轴向下拉
    (data-conv="mirrorRepeat"/"mirrorAxis")。
  - i18n: zh-CN/convert.ts +4 key (镜像重复/提示/两轴名)。
- 验证: verifier/v437 (tests.ts 纯函数 9 组: 不开镜像不变/竖直/水平/隔份/平移不镜像/滑条控制点/
  旋转逐份递增后镜像/转盘不动/不改入参; check.mjs 源码断言 + tsc)。全绿; 按用户要求未跑回归批测。

## v438 — 未选滑条锚点全部可直接拖 + 右键删点
- 需求 (soulten): 没选取滑条时要能直接跟所有滑条点互动 (含头节点), 也要能直接右键删滑条点。
- 改动 (EditorCanvas.tsx):
  - unselectedSliderNodePress 删掉 `hitNode.idx === 0` 排除 — 未选滑条头节点也可直接拖
    (原 v369/v378 头部=物件抓取点语义废除), 命中自动选中后走 singleSliderNodePress 节点拖拽。
  - playfieldAnchorHit 未选分支改为 `!mods.shiftKey && !store.selected.has(hitNode.objId)` (头不再排除)。
  - sliderAnchorContextPress 重构: 删除逻辑抽成内嵌 deleteSliderAnchor (保留 v400 删头/v29 红转白/
    白点删除/仅剩2点吞掉); 新增未选滑条路径 (候选排除已选、跨滑条最近优先), 右键删点不动选区。
- 验证: verifier/v438 (源码断言 + CDP: A 拖头自动选中且尾不动 / B 右键删未选中锚点 /
  C 右键删头新头递补 / D 仅2点吞掉 / E 落空删整物件 v30 不变)。全绿。
- 连带适配: verifier/v378 (`hitNode.idx === 0` 源码断言反转为不存在; CDP 2a/2b/2c 见 v442 节的 v404 反转)。

## v439 — Ctrl+点击选中滑条本体恢复插锚点
- 需求 (soulten): Ctrl+左键点击已选中滑条的身体应能加锚点 (v326 行为), v413 的守卫把它一并挡掉了。
- 根因: v413 为「Ctrl+点其他物件 = 多选不插点」在 singleSliderNodePress Ctrl 分支一刀切 return false,
  命中本滑条身也被放行成多选。
- 改动 (EditorCanvas.tsx): Ctrl 分支改 `hitTest(p)` 按 id 排除本滑条 — 命中本滑条身继续插点,
  命中其他物件才放行多选 (v413 保留)。
- 验证: verifier/v439 (源码断言 + CDP: A Ctrl+点本滑条身插点 1→2 且选区不动 / B Ctrl+点其他物件加选不插点)。全绿。
- 连带适配: verifier/v413 (源码正则改 v439 新码; 新增 CDP 用例 B2 覆盖 Ctrl+点本滑条身插点)。

## v440 — Alt 框选只框已选滑条的锚点
- 需求 (soulten): 点选 slider (可复选) 后, Alt 框选只能框选被点选 slider 的点。
- 改动 (EditorCanvas.tsx): recomputeMarqueeSelection 节点框选收窄链最前加 selSliderIds
  (物件选区内的滑条), 优先级: 已选滑条 > Alt 点选滑条 (v371a) > 第一框到滑条 (v371b)。
- 依赖 v441 (Alt 不再清物件选区) — 否则「已选滑条」前提在进入 Alt 框选时即被清空。
- 验证: verifier/v440 (源码断言 + CDP: A 无已选 → 第一框到收窄不变 / B 已选 440002 → 只框它的锚点且物件选区保留 /
  C 复选两滑条 → 两条锚点都框进)。全绿。

## v441 — Alt 点选/框选不再清空物件选区
- 需求 (soulten): alt 選取不應清掉普通選取狀態。
- 改动 (EditorCanvas.tsx): 删两处 `store.selected.clear()` — nodeAltPress 入口 (v265 语义废除) 与
  syncMarqueeMode 物件框→节点框迁移。Delete/旋转/缩放本就节点优先 (App.tsx), 安全。
- 验证: verifier/v441 (源码断言 + CDP: A Alt+点锚点切节点选中且物件选区保留 / B Alt+空白单击 /
  C Alt+框选 / D 框选中途按 Alt 迁移 — 物件选区全保留)。全绿。
- 连带适配: verifier/v316 (F18b 改断言 nodeAltPress 无 selected.clear)、v362 (用例 C 改 objSelKept)。

## v442 — 刷新后下方时间轴约 3 秒才变成正常大小
- 需求 (soulten): 刷新後要等三秒下方時間軸才會是正常大小。
- 根因: songLength() 优先取 audioBuffer.duration, 但 decodeAudioData 是秒级耗时; 解码完成前
  既无 audioBuffer 也无降级 this.audio, 只能退回「谱面末物件+2s」的短长度 — 时间轴全程按错误的
  短长度画, 解码完成后整体重排, 用户感知为"3 秒后才正常"。探针实测 (CPU 6x 降速):
  谱面长度 144s → 解码就绪 (≈2.9s) 跳变到音频时长 158s; 底栏 canvas 尺寸本身全程正常。
- 改动 (store.ts): setAudio 起解码的同时挂 `<audio preload=metadata>` 探针 (loadedmetadata ~100ms 级),
  拿到时长写入新字段 audioMetaDuration 并 emit (带 audioUrl 换歌守卫, 拿到即 removeAttribute('src') 释放);
  songLength() 在解码完成前退回该探针时长; 换歌重置为 0。
- 验证: verifier/v442 (源码断言 + CDP CPU 6x 降速刷新全程采样: 探针时长 2079ms 到位,
  早于解码就绪 2883ms, 解码前后 songLength 一致 158114ms)。全绿。
- 连带适配 (与 v438-v442 代码无关的环境腐化, 一并修): v362/v378 的 `div.w-56` 左栏选择器
  在 v428 (左栏去 w-56 class 改 style 宽度 224/uiZoom) 后失效 — 按 v361 同款几何特征查找
  (贴左缘/高等同主区/宽 100-400 的 data-ui-interactive 列) 替换共 6 处;
  v378 CDP 2a/2b/2c (下时间轴物件本体/缩放/旋转手柄穿透) 在 v404 (可交互 UI 只放锚点级穿透) 后
  语义已反转 — 断言改为不吞事件/正常 seek/不拖拽不缩放不旋转 (v404 验证器覆盖新语义)。
  旧码+旧验证器基线实测同样失败, 证实为腐化非本次回归。
- 回归: tsc + vite build + v438/v439/v440/v441/v442 新验证器 + 单跑 v413/v316/v362/v378/v410/v401/v402/v400/v404 全绿;
  按惯例未跑大批量回归。

## v443 — 滑条长度吸附细分 ×2 开关 (设置菜单 checkbox, 默认关)
- 需求 (soulten「两倍精度的slider做个开关」): v218 的「滑条长度按当前节拍细分 1/2 (分母 ×2) 吸附」
  做成开关放进设置菜单, 且默认改为关闭 (关 = 按当前细分整格吸附; 开 = 恢复 v218 行为)。
- 改动:
  - editorPrefs.ts: +sliderHalfSnap (默认 false; 持久化 `p.sliderHalfSnap === true` — 遗留数据无此键取关)。
    注释标明从属关系: sliderTailSnap (v406) 总开关关 = 长度直通几何全长不走吸附网格, 本开关无效果。
  - sliderPath.ts: sliderLengthSnapDivisor 开头 `if (!editorPrefs.sliderHalfSnap) return beatSnap;` —
    全部 ×2 吸附点 (placementLength 的 tickPx / snapSliderLength 的 div, resnapSliderLength 经后者)
    都经此函数, 单点接线; v218 ×2 查找逻辑 (配置内 ×2, 否则退回) 保留在开关开启路径。
  - 设置菜单 (v386 通道): main.cjs editorPrefsState + sliderHalfSnap (默认 false, 上报 `=== true` 解析),
    词典 +menu.slider_half_snap (en/zh-CN/zh-TW), 设置菜单 checkbox 项;
    electronBridge.ts ElectronEditorPrefsState + menu-cmd key 联合类型各加 sliderHalfSnap;
    App.tsx 勾选状态上报带上该键。
- 验证: verifier/v443 (tests.ts 纯函数: 默认关/两态 divisor/整格与 1/2 细分吸附数值;
  check.mjs 源码断言 + CDP 运行期 setEditorPref 翻转即时生效并持久化)。全绿。
- 连带适配:
  - 本版改破: verifier/v35 (右键命中断言随 v438 重构的 deleteSliderAnchor/soff 变量更新)。
  - 默认关直接影响的: v364/v365 CDP 段开头显式 setEditorPref('sliderHalfSnap', true)
    (断言对象是 v218 ×2 网格本身); v26/v83/v95/v160/v219 tests.ts 顶部同样显式开启。
  - 既有腐化 (基线实测同样失败, 非本次回归): v218/v95 的 placementLength 源码断言
    (v366 起形参 currentTime→t); v334 onWheel 正则窗口 2000→4000 (处理器被后续版本加长);
    v83/v95/v160 锁定间距断言按 v365 语义 (步长=倍率×细分 tick, spacing=1 ≡ 无锁网格) 重算期望值
    (130→125 / 160→150 / 210→210 / 亚步长对齐 1 步允许超几何); v160 锁定分支源码断言随 v365 重写更新;
    v364 sliderLengthSnapDivisor 源码断言纳入 v443 守卫行。
- 回归: tsc + vite build + v443 + 单跑 v218/v219/v334/v364/v365/v406/v26/v83/v95/v160/v35 全绿;
  按惯例未跑大批量回归。

## v444 — 刷新谱面音频文件未变时不重新解码
- 用户提出: 刷新谱面如果音频文件没变不该重新解码。
- 根因: loadDifficulty 每次 `URL.createObjectURL` 新建 blob URL, setAudio 按 URL 判新旧,
  刷新必重新 fetch + decodeAudioData (秒级, 正是 v442 用探针绕过的那段耗时)。
- 修复:
  - library.ts: LoadedSong + `audioKey` (`name:size:lastModified` 文件身份)。
  - store.ts: 单条缓存 `audioCache`; setAudio(url, audioKey) 命中即直接复用 AudioBuffer
    (跳过 fetch/解码/v442 元数据探针, 时长直填 buffer.duration, 预热变速引擎照旧), 解码成功才写缓存。
  - 三条 loadDifficulty 链路 (App 刷新/曲库打开/菜单与启动恢复) 全部透传 audioKey;
    同曲换难度同样命中。
- 遗留说明: hitsound 采样 (decodeSamples) 与背景图刷新仍每次重载 (解码量小, 未做缓存)。
- 验证: verifier/v444 (纯源码断言 + tsc) 全绿; vite build 通过。

## v445 — 测试游玩帧数优化 (游玩中暂停编辑器/时间轴底层渲染 + 背景离屏预渲染 + HUD 数字串缓存)
- 起因: 用户反馈测试游玩帧数很低。先 profile 再动手 — 新 verifier/v445/profile.mjs
  (CDP 隔离 Electron, cygnus 真实难图 786 物件/峰值 13 obj/s + 合成 12 obj/s×60s 连打, AT mod 全自动,
  覆盖层分段耗时 __tpPerf + 分阶段跳过 __tpSkip, 默认皮肤/用户皮肤两场景)。
- profile 结论 (baseline, 2560×1560@240Hz dpr=1):
  - 覆盖层自身极便宜 (帧忙均值 0.268ms): clear 0.068 / bg 0.008 / scene 0.148 / popup 0.006 /
    trail 0.004 / hud 0.031 —  suspected 背景重采样/拖尾/HUD 都不是大头;
  - **真瓶颈 = 覆盖层之下的浪费渲染**: 游玩中编辑器画布 renderPlayfield (0.163ms/帧) + 上时间轴
    (0.448ms/帧, 含波形/频谱) + 下时间轴照旧每帧全跑 — CPU 是覆盖层自身的 ~2.3 倍, 且双倍 GPU
    光栅/合成 (2560×1560 整画布 ×2)。峰值密度窗 (8s 99 物件) fps 239.5→203.3 (deltaP95 8.4ms),
    用户皮肤场景同现 (208); 低端机上该浪费按比例放大, 即用户体感低帧来源。
- 优化 (源码改动均带 v445 注释):
  1) store.ts 新增普通字段 `testPlayOpen`; TestPlayOverlay 挂载置位/卸载复位;
     EditorCanvas 渲染循环 + Timelines 上/下时间轴 draw 循环首行门控 — 游玩中暂停底层渲染
     (覆盖层 z-80 不透明全屏接管; 时钟相位由覆盖层每帧 positionMs 维持, v152 播放泵语义不受影响,
     退出即恢复, CDP 实测退出后 __perfRender/__perfTlA 立即回填);
  2) TestPlayOverlay 背景图走离屏预渲染层 (cover+0.7 压暗预合成到游玩区设备像素位图,
     键=背景图引用/画布尺寸/适配变换, 命中每帧 1 次 1:1 blit; v417 原实现每帧从 2000px 原图重采样);
  3) HUD 皮肤数字串按槽位 (score/acc/combo) 离屏缓存 — 串内容/缩放/皮肤不变每帧 1 次 blit,
     变化才 clearRect+重排进同一张位图 (不新建画布, 避免贴图分配抖动; 原逐字形 ~19 次 drawImage/帧)。
- staticScene 引入 gameplay 的调研结论 (不做): 游玩可见集 = 活跃时间窗 (preempt+渐隐),
  窗外物件已被 isVisibleAt/alpha 剔除, 窗内物件 (缩圈/淡入/滑条身收缩/爆炸) 逐帧随时间变,
  静态层键含 rc.time 必每帧重建 — gameplay 无可缓存内容, 维持 renderer 既有 `!rc.gameplay` 停用。
- 复测 (同机同图同条件, verifier/v445/profile-results.json vs profile-baseline.json):
  R (默认皮肤) 开局窗 239.5→240, **峰值密度窗 203.3→240 (deltaP95 8.4→4.3ms)**;
  R2 (用户皮肤) 峰值窗 208→239.6; S (720 物件连打) 全程 240 钉死;
  游玩帧总 CPU 0.89ms→0.33ms (-63%, 底层渲染计数归零), 覆盖层帧忙 0.33ms ≤ 4.17ms (240fps 预算)。
- 取舍: 背景层内存 ~游玩区设备像素×4B (1440p 窗口 ≈12MB); HUD 槽位 3 张小位图; profile 钩子
  (__tpPerf/__tpSkip) 缺省零开销; 游玩中 TimingPanel 逐帧高亮/时间轴暂停刷新 (不可见, 退出即恢复);
  游玩视觉与判定逻辑不变 (爆炸/泛光/压暗/拖尾/判定弹出全保留, v416/v417/v287 验证器适配后全绿)。
- 验证: verifier/v445 (profile.mjs 前后对比; check.mjs 接线断言 + CDP 门槛: 门控计数归零/
  帧忙 ≤1.5ms/游玩 fps 两窗取优贴近 vsync 上限/退出后底层渲染恢复); 单跑 v287/v294/v298/v300/
  v340/v416/v417 全绿 (v417 背景条件绘制断言随离屏层改写适配); tsc + vite build 通过;
  按惯例未跑大批量回归。

## v446 — 谱面背景图铺满整个画布 (编辑模式 + 测试游玩)
- 需求: 背景图 cover 铺满整个画布/窗口, 不再只铺 512×384 游玩区。
- 编辑器 (EditorCanvas.tsx):
  - 新全屏背景离屏层 `bgFullLayer` (模块级, 键 = 图引用 + 画布 backing 尺寸 + bgBrightness):
    cover 整画布 + v168 亮度 alpha 语义不变, 每帧 1 次 identity blit; 画在游玩区变换**之前** —
    固定不随 v223 平移/缩放 / v391 旋转。
  - 游玩区静态层 (v245) 不再铺背景图, 只保留游玩区内的额外 0.45 压暗 (有背景图时才压) —
    物件可读性与旧版一致; 静态层键仍含背景图有无 (压暗联动失效)。
  - 绘制顺序变化注明: 网格线原先在背景之下 (bg alpha 0.35 盖过), 现网格在背景之上 — 网格相对
    背景略亮一点点, 属可忽略的观感差异 (且对可读性有利)。
- 测试游玩 (TestPlayOverlay.tsx): v445 离屏背景层改为整画布尺寸 (coverRect 目标 PW×PH → 画布
  backing), 0.7 压暗照旧现覆盖全屏; 层键只含图引用 + 画布尺寸 (scale/ox/oy 出键), 不随适配变换。
- 无背景图时两边维持现状 (编辑器 #111116 / 游玩纯黑)。
- 取舍: 全屏层位图 = 整画布 backing (2560×1560 ≈ 16MB) 一张, 换每帧 1 次 blit; 游玩区外亮度 =
  bgBrightness 全屏生效 (原先区外无背景), 游玩区内亮度 = bgBrightness + 0.45 压暗, 与旧版区内一致。
- 验证: verifier/v446 (源码断言 + CDP 像素抽查: 游玩区外像素 = 0.35×bg + 0.65×#111116 逐通道
  ±8 吻合, 游玩区内 = 额外 0.45 压暗吻合, 游玩覆盖层四角不再纯黑 [v445 前 = #000]; 双模式截图
  目测正常, 用后已清理)。单跑 v445 (帧数门槛/门控) / v417 / v416 / v168 全绿
  (v417 cover 目标断言与 v168 alpha 变量名随 v446 改写适配); tsc + vite build 通过; 未跑大批量回归。

## v447 — 内存占用优化 (变速引擎懒建+互斥销毁 / 撤销栈 200→50 / 频谱退出释放)
- 起因: 用户任务管理器截图 osu! Map Editor (5 进程) 占 ~2.5GB。先量化再动手 — 新
  verifier/v447/mem-profile.mjs (CDP 隔离 Electron + 页内结构清点 + OS 侧进程树 RSS,
  分阶段: 空app→开cygnus(786物件/131s@48k)→双引擎→撤销填满→频谱扫全程→测试游玩→退出)。
- 优化前画像 (mem-baseline.json, 2560×1560@240Hz, 进程树 RSS):
  空 app 790 → 开图 857 → 双引擎 907 → 撤销满栈 928 → 频谱 988 → 游玩 993 MB。
  构成大头: 变速引擎 PCM 副本 ~48MB/个 (tempo/rate 各持整份 PCM, 解码即预热当前模式,
  切过一次模式后双份常驻 = +96MB); 频谱 mono 混合 25MB + LRU ≤10MB (开过一次频谱后常驻);
  撤销满栈 ~20MB (快照 = 六段全表 JSON 深拷贝 ~0.1MB/条 × 200); 背景图解码 11MB;
  全屏离屏层数张 ×16MB (v445/v446 帧数优化载体, 不动); Electron/Chromium 基座 ~500MB (不动)。
- 优化 (源码改动均带 v447 注释):
  1) store.ts 变速引擎懒建 — setAudio 解码/缓存命中不再预热 (v382 预热移除);
     首次变速播放走 play() 既有兜底 (本次原生 playbackRate, 引擎就绪自动 pause/play 重进,
     音质最终不变 — v385/v382 频谱/glitch 断言全绿)。
  2) store.ts 引擎互斥销毁 — play() 一支路起用即 destroy 另一支路; setRateAdjustPitch 切换同步销毁;
     destroyTempoNode/destroyRateNode 收口 (含播完定时器), tempoGen/rateGen 令牌防在途加载复活;
     setAudio 换歌销毁复用同助手。两引擎永不并存, 不用变速时零副本。
  3) store.ts 撤销栈上限 200→50 (pushSnapshot + 拖拽预览收口两处; undo/redo 机械路径 CDP 断言)。
  4) waveformData.ts 新增 dropSpectroCols + store.setWaveMode 离开频谱即释放 mono+LRU, 重进现算。
- 复测 (同机同图同条件, mem-after.json vs mem-baseline.json, 进程树 RSS):
  空 app 790→711 (-80, 演示曲引擎预热身去除) / 开图 857→698 (-159) /
  双引擎场景 907→755 (-153, 引擎 ×2→×1) / 撤销满栈 928→821 (-107, estUndo 39→10MB) /
  频谱 988→874 (-114) / 游玩中 993→844 (-150) / 退出后 984→847 (-138)。
  JS 堆: 频谱扫全程后切回波形, 游玩阶段堆 100.7→67.4MB (-33 ≈ mono25+LRU 部分, 证明释放生效)。
- 取舍: 首次变速播放短暂原生音质+一次自动重进 (兜底路径既有, 非新增); 撤销 50 步上限 (需求允许);
  频谱关闭后再开需重算 mono (一次性线性扫描) 与列缓存; DT/HT 游玩与慢放编辑交替时引擎随互斥
  重建 (每次换向一次懒建); DT 游玩退出 (直接置位路径) 后 rate 引擎留存至下次引擎播放/换歌 — 遗留小项。
- 验证: verifier/v447 (mem-profile.mjs 前后对比; check.mjs 接线断言 + CDP: 解码后引擎零常驻/
  首次变速兜底接管/DT 互斥销毁/切回重建/撤销 50 截断+undo/redo 可用/频谱往返无异常, 23 断言全绿);
  单跑 v385/v382 (引擎音质: 峰位/glitch/hitsound 时序/暂停续播, 全绿) / v444 / v105 / v106 / v60 静态
  全绿 (v60 cdp 为 7100 dev-server 旧基建未跑, 引擎覆盖由 v385 承接; v60 一处 zh-CN 词典断言
  滞后于 v296 译文改动, 顺带适配); tsc + vite build 通过; 按惯例未跑大批量回归。

## v448 — exe 模式测试游玩时禁止拖动窗口
- 场景: hideTitleBar (v263) 下页签栏兼作窗口拖拽区 (-webkit-app-region: drag);
  游玩中按住甩动鼠标触及拖拽区会拖动窗口。
- 修复: App.tsx 页签栏 app-region 在 testPlay 时降级 no-drag (游玩结束恢复);
  TestPlayOverlay 根元素显式 no-drag 双保险。仅 Electron 生效 (浏览器端 app-region 无作用)。
- 验证: verifier/v448 (源码断言 + tsc) 全绿。
- 注: 自本版起执行新规则 — 每版本完成即 commit + tag + push。

## v449 — 刷新谱面内存泄漏修复 (blob URL 不释放)
- 起因: 用户任务管理器报本编辑器 ~2.5GB, 确认在多次刷新谱面 (v350 reloadMap) 后累积。
- 复现/定位: 新 verifier/v449/check.mjs — CDP 隔离 Electron 开 cygnus 后点 [data-reload-map-btn]
  × 20 (真实 reloadMap → loadDifficulty → store.load), 每次等重解码完成 + HeapProfiler.collectGarbage
  后采样 JS 堆 + OS 进程树 RSS (分主进程/renderer)。修复前 (mem-before.json): 主进程 RSS 单调爬升
  123→183MB (末3次均值−前3次均值 = +49.3MB, ~2.9MB/次 ≈ 本图音频 3.1MB+背景 0.6MB 的 blob 钉住;
  用户真实大图 10-20MB/次), renderer/JS 堆均平 — 符合 blob 存储在主进程的特征。
- 根因: loadDifficulty 每次 URL.createObjectURL(audio/bg), store.setAudio/setBackground 换新 URL
  从不 revokeObjectURL 旧值 — 每个 blob URL 钉住整份 File, N 次刷新累积 N 份。
  v444 缓存命中分支更冤: 新 URL 从未被消费 (不 fetch) 也照样留存。
- 修复 (store.ts, 均带 v449 注释; 所有权约定: blob URL 随 load/setAudio/setBackground 参数移交 store,
  换新即 revoke 旧值, 任意时刻至多存活 1 份; 同字符串守卫防误销在用 URL, 仅 blob: 才 revoke):
  1) setAudio 常规路径: 换新 revoke 旧 audioUrl (解码期新 URL 供 fetch/v442 探针, 之后仅作身份记录);
  2) setAudio v444 缓存命中: 立即 revoke 未被消费的新 URL, audioUrl/audioBuffer 继续复用旧值;
  3) setBackground: 换新 revoke 旧 backgroundUrl (旧图已解码进 backgroundImg, revoke 不影响已加载像素);
  4) v442 元数据探针 removeAttribute('src') 移出匹配分支 — 被替换的过期探针也释放连接。
- 复测 (mem-after.json, 同机同图 20 次刷新): 主进程 RSS 增量 −10.8MB (平顶, r1~r6 暖机微涨后
  工作集修剪回落), 总 RSS −5.4MB, JS 堆 +0.4MB; 20/20 刷新成功, 刷新后音频解码/背景图/物件数/
  播放暂停完好; 合成用例验证缓存命中分支新 URL 立即 revoke 且旧 URL/buffer 复用。10 项断言全绿。
- 验证: verifier/v449 (mem-before/mem-after 对比 + 门槛断言: 暖机后主进程RSS增量<25MB /
  总RSS<150MB); tsc + vite build 通过; 按惯例未跑大批量回归。
- 备注: Electron 服务器模式 serverFile.getFile() 的 File 无真实 lastModified (每次取件=当时刻),
  v444 audioKey 在该模式下永不命中 (每次刷新全量重解码, 瞬时双份 PCM 靠 GC 回收, 非常驻) —
  属既有行为, 本版未动; 浏览器 FS-Access 模式 lastModified 稳定, 缓存命中正常 (分支 2 已覆盖)。

## v450 — Electron 服务器模式刷新提速 (/api/local-fs/file 带真实 mtime, v444 缓存生效)
- 起因: v449 遗留项 — 服务器模式 serverFile.getFile() 构造 File 不带 lastModified (=构造时刻,
  每次取件都不同), v444 audioKey (name:size:lastModified) 永不命中 → 每次刷新谱面都重新
  fetch + decodeAudioData; 浏览器 FS-Access 模式 File 自带真实 mtime, 不受影响。
- 修复 (均带 v450 注释):
  1) server/localFsCore.mjs file 端点: fs.promises.stat 取 mtimeMs, 响应头 X-File-Mtime 带回
     (返回结构新增可选 headers 字段, localFsCore.d.mts 类型同步);
  2) electron/main.cjs + vite.config.ts 两个挂载点透传附加响应头;
  3) src/osu/serverFs.ts getFile: 读 X-File-Mtime → new File([blob], name, { lastModified });
     头缺失 (旧服务端/静态部署) 回退旧行为, 浏览器模式不经此路径不受影响。
     音频/背景/采样/.osu 文本全走同一 getFile 包装, 一处修复全部受益 (采样不做缓存, 仅 mtime 附带)。
- 验证: verifier/v450 (静态 7 项 + CDP 8 项全绿) — 隔离 Electron 开 cygnus 插桩
  actx.decodeAudioData (>1MB 负载=歌曲): 刷新 ×2 零歌曲解码、audioCache.key 稳定
  (audio.mp3:3137942:1785853002259 三次相同); Node 侧 utimes 改 audio.mp3 mtime +60s 再刷新 →
  恰好 1 次重解码且 key 更新 (外部修改正确失效; 测完 mtime 已还原); 刷新耗时 命中 51ms vs
  重解码 509ms (load 52 + decode 457, 本图 3.1MB mp3; 大文件差距更大); 播放/背景回归正常;
  tsc + vite build 通过; 按惯例未跑大批量回归。
- 备注: 缓存命中时 loadDifficulty 仍会 fetch 音频字节 (3MB localhost ≈ 毫秒级) 才拿到 File 算
  audioKey — 解码才是大头, 不在本版范围; 如需再优化可加 HEAD/mtime 探测端点。

## v451 — 屏外物件拖入屏内笔直硬切口 (拖拽层/选中装饰层建层时画布裁剪)
- 起因: 用户报告 — 把屏外物件拖入屏内时屏外部分被笔直硬切口截断, 拖回不补。
- 根因: v341 平移拖拽层 drawDragLayer 与选中装饰层 drawSelectionLayer (selTranslate
  路径) 的离屏位图构建时用 bboxToDevice 裁剪到画布 — 拖拽起点部分在屏外的物件,
  其屏外部分从未画进位图; 拖拽中按位移差 blit 这块残缺位图 → 屏外部分永远缺失,
  切口 = 构建时画布边 (笔直), 拖回屏内也不补 (层键在 selTranslate 下稳定, 不触发重建)。
- 修复 (src/osu/renderer.ts, 均带 v451 注释):
  1) bboxToDeviceRaw (不裁剪浮点设备矩形) 抽出, bboxToDevice 改为其裁剪版;
  2) drawDragLayer 重写: 每帧覆盖核验 — 当前位移下内容设备包围盒 ∩ 画布 = need
     (物件坐标拖拽中已含位移, need 随位移实时滑动), 越出已绘区域 (层矩形+位移差)
     即按 need 外扩 REVEAL_MARGIN(384) 重建 (不裁剪画布, 位图 ≤ 画布+2×边距有界);
     blit 逻辑不变;
  3) drawSelectionLayer: 抽出 selectionContentBBox (保留 v302 控制点并入),
     needRect() 懒算 (层命中且非拖拽零开销), 仅 rc.selTranslate 时边距建层+覆盖核验,
     非拖拽保持 v246 画布紧裁剪 (不破带宽优化)。
- 验证: verifier/v451 (静态 5 项 + CDP 全绿) — 页内生成候选滑条段清单 (直线 L 段,
  段中点离锚点 ≥22 osu 避开 v438 节点拖拽, 头/段中点指定半径无邻居), 抓段中点上推至
  头出画布顶 → 松手 → 清选再抓同段拖回原位, 中途 (头已回屏内, 鼠标未松) 头部 160px
  crop 存像素快照, 松手后同位置逐像素 diff (任一通道差>40 记 changed):
  修复前 diffRatio=59.82% (brightDuring=4221 vs brightAfter=19271 — 整个头球没画进位图,
  松手后才补上), 修复后 diffRatio=0.00% (19282≈19271, dCenter=0px)。
  (旧 brightAt 21×21 亮像素断言曾跑出修复前假绿 — 采样框骑切口边界+头球中心深色,
  已弃用改 crop diff 度量。) tsc + vite build 通过; probe.mjs 为一次性截图诊断, 截图已清理。
- 回归: v340/v302 全绿; v245/v246 三条静态断言适配新代码形态 (功能保留仅更名/重构:
  drawImage 局部别名 sl、empty=!dev (need 空即空层)、层原点 dev.rx/dev.ry),
  适配后 V245_ALL_PASSED + V246_ALL_PASSED; v341 全选拖动 renderPlayfield 阈值
  (render<4ms) 修复前基线同红 (4.32ms vs 修复后 4.19/4.96ms, 统计无差) — 本机环境
  阈值紧的历史滞后, 非本版引起, 断言未动。

## v452 — 滑条锚点命中判定 = 显示尺寸 (放置/选中/拖拽/右键删/穿透全链路)
- 起因: 用户反馈 — 放置滑条时离上一节点较近会无法放置节点, 希望点击判定和显示的一样大;
  且不限于放置 (新增滑条节点等其他情况同样改成与显示大小一致)。
- 根因: 锚点命中全是固定 osu 单位阈值 — nearestNode (nodeSelection.ts) 与 nearestCtrlPoint
  (EditorCanvas) 默认 maxDist=10, 放置流程 6 处硬编码 < 8 / >= 8; 而绘制 (renderer
  drawControlPointHandle, v231) stable 样式为屏幕固定 ~8px 实心方格 (7/k 边长 + 1/k 居中描边,
  k = 设备px/osu单位), lazer 为头 r7/其余 r6 圆点。默认窗口 k≈2.9 时 stable 手柄可见半径
  仅 ~1.4 osu — 判定圈 (10/8 osu) 比显示大 3-7 倍, 点显示手柄外的空白也被吞成切红/拖拽。
- 改动 (均带 v452 注释):
  1) src/osu/nodeSelection.ts: 新增 anchorHitRadius(isHead, devicePxPerOsu) — stable = 4/k
     (8/k 方格内切圆, 宁小勿大; k=0 兜底 ||1 与 renderer hypot 同款), lazer = 头 7/其余 6;
     nearestNode 第 4 参 maxDist=10 改为 devicePxPerOsu, 逐节点按头/非头各自半径判定,
     「跨滑条最近优先, 并列取序号在前」语义不变 (严格 <)。
  2) src/components/EditorCanvas.tsx: 新增 devicePxPerOsu() (k = c.width/r.width ×
     playfieldTransform(r).scale — 与渲染主变换 setTransform(sx)×scale 同公式, v391 旋转
     不影响模长); nearestCtrlPoint 同款改签名 (末参 devicePx); 7 处 nearestNode +
     3 处 nearestCtrlPoint 调用全部带 k; 放置流程 6 处阈值 — 双击末点置红 (v208) /
     点击末点切红 / 右键完成落幻影点 (v318) 用末点半径 (pend.length===1 时末点即头,
     isHead=true), 点击头部闭环 / 手绘候选松开距头切红 (v66/v74, onMouseUp 与 window
     mouseup 两处) 用头半径; 逻辑分支顺序不动, 只换阈值。
  3) 范围外不动: 绘制代码本身、缩放/旋转手柄 tol (10/8 视觉px 换算, v217)、物件本体 hitTest。
- 阈值映射 (旧 → 新): 锚点命中 maxDist=10 → anchorHitRadius(idx===0, k); 放置 6 处固定 8 →
  头 anchorHitRadius(true, k) / 末点 anchorHitRadius(pend.length===1, k)。
  具体: stable 样式一律 4/k (默认窗 ~1.4 osu); lazer 头 7 / 其余 6 osu。
- 验证: verifier/v452 (纯函数 12 项 + 静态 25 项全绿) — esbuild buildSync 打包 tests.ts 断言
  半径公式 (stable=4/k、lazer=6/7、k=0 兜底) 与 nearestNode 逐点半径/最近优先/并列语义;
  check.mjs 断言共享函数存在、新签名、6 处阈值替换、旧 maxDist/固定 8 清空、范围外不动。
  tsc -p tsconfig.app.json --noEmit + vite build 通过; 按惯例未跑大批量回归。
- 回归: 与旧阈值/签名断言直接冲突的 8 个验证器适配后全绿 (v35/v49/v117/v316/v318/v326/v411/
  v438, 各加 v452 适配注记); v117 '渲染: 选中节点黄环' 与 v326 两条 v413 断言为 HEAD 遗留红
  (git stash 对比确认与本版无关, 未修); v117/tests.ts esbuild 打包红 (store 依赖链 ?raw
  worklet 导入) 同为遗留; v401/v378 tests 全绿。

## v453 — 移除 Alt 点选滑条后的青色虚线标记
- 用户反馈 (soulten, None1637 指示): Alt 点击滑条后出现的青色 (#4df3ff) 虚线控制多边形 + 节点圆点
  标记多余 —— Alt 点选后滑条本体已被普通选中 (v438), 选中高亮足以指示, 「蓝色点线标识」删除。
- 改动: EditorCanvas.tsx 渲染层删除 v371 的 altPickSliders 高亮块; altPickSliders 状态与
  v371a 框选收窄逻辑保留 (store.ts 字段/toggle/clear、recomputeMarqueeSelection 收窄不变)。
- 验证: verifier/v453 (源码断言: 高亮块移除 + 状态/收窄保留); v371 断言适配取反后全绿,
  v440 (含 CDP 框选收窄) 全绿; tsc -p tsconfig.app.json --noEmit + vite build 通过。

## v454 — Alt+拖时间轴滑条尾改 SV: 恢复绿线改插后续滑条头
- 用户要求: 不再把 SV 恢复绿线插到当前滑条尾; 后续有滑条物件且 (当前滑条头, 后续滑条头] 内
  没有能挡住本次 SV 改动的红/绿线时 (都是硬 SV 边界, 红线也重置 SV 见 svPointAt v227), 把恢复
  svOld 的绿线插到后续滑条头上; 后续滑条头前已有线则无需插; 无后续滑条则完全不插。
- 改动: timingSv.ts 新增纯函数 svRestoreTargetAt(points, hitObjects, afterTime) → 后续滑条头时刻
  或 null; Timelines.tsx applySvTailDrag 恢复绿线段改为逐帧先摘后插到该时刻 (原 spanClear/尾时刻
  插入逻辑删除); 头绿线增改/拖回原时长摘除 (sameSv) 等行为不变。
- 验证: verifier/v454 (svRestoreTargetAt 纯函数 11 项: 无后续/圆圈不算/多条取最早/绿线红线遮挡/
  头处恰有线/边界口径/同刻堆叠 + 源码断言); v407 断言适配后全绿; tsc + vite build 通过。

## v455 — 设置「Alt拖尾 SV 超界插红线扩程」(svRedlineBoost, 默认关)
- 用户需求: Alt 拖时间轴滑条尾改 SV 时, 若反解 svReq 超过 10 或低于 0.1 (原 v407 直接钳制导致时长
  拉不到位), 开启本设置后插入 BPM 翻 2^n 倍的红线并使绿线 sv/2^n, 实现超过 10sv / 小于 0.1sv 的
  等效变速 (duration = L·(B0/2^n)/(100·sm·(svReq/2^n))·slides 与目标时长严格相等), 且插入还原红线。
- 实现:
  - timingSv.ts: svForDurationRaw (不钳制反解, svForDuration 改为其钳制包装); svRedlineBoost(svReq)
    → { redScale, sv } (n=ceil(log2(超界倍数)), sv>10 → redScale=2^n 即 BPM×2^n, sv<0.1 → 2^-n);
    bpmRestoreTargetAt — 还原红线插入位置决策 (同 svRestoreTargetAt 的后续滑条头目标, 但遮挡只看红线,
    BPM 不被绿线重置)。
  - Timelines.tsx applySvTailDrag: svReq 恒按拖拽前 tr.redOld 反解 (头红线会改 o.time beatLength,
    不能再读 timingAt); boost 帧增/改头红线 beatLength=redOld/redScale (头处已有红线则改不新建),
    回到范围内/拖回原时长 (restored 按未钳制 svReq 判定) 时新建线摘除、被改线还原; 还原红/绿线
    两个目标先算后插, 同刻红线先插 (新 sortTps: 同刻红线排绿线前, svPointAt 红重置→绿生效)。
  - 设置接线仿 v443 全链: editorPrefs (默认 false) / electronBridge (state+key 联合) /
    main.cjs (勾选状态+checkbox 菜单项+三语标签 menu.sv_redline_boost) / App.tsx 上报。
- 验证: verifier/v455 (纯函数 30+ 项: raw 不钳制/boost n 值与落回范围/等效时长不变式/bpm 遮挡只看红线
  + 源码断言); v407/v454/v443 断言适配后全绿; tsc + vite build 通过。

## v456 — 设置项文案: Alt拖滑条尾变速通过变BPM突破sv上限
- 用户反馈 v455 设置名「Alt拖尾 SV 超界插红线扩程」太抽象, 改为「Alt拖滑条尾变速通过变BPM突破sv上限」
  (zh-TW: Alt拖滑條尾變速通過變BPM突破sv上限; en 不变)。仅文案, 逻辑/键名 (svRedlineBoost) 不变。
- 验证: v455 断言钉住新文案, 全绿。

## v457 — 设置「Alt拖滑条尾变速还原后续sv」(svTailRestore, 默认开)
- 用户需求: 加个设置控制 Alt 拖滑条尾变速是否还原后续 sv, 默认开启; 关闭后不插入还原绿线/红线。
- 实现: editorPrefs +svTailRestore (默认 true, 遗留持久化无此键 `!== false` 取开); applySvTailDrag
  还原线插入块门控 `if (!restored && editorPrefs.svTailRestore)` — 摘除上一帧恢复线仍在门控之前
  (开关中途关闭也能清干净); 目标计算 (svRestoreTargetAt/bpmRestoreTargetAt) 不变。
  设置走 v386 菜单通道全链 (electronBridge 联合类型 / main.cjs 勾选状态+checkbox+三语标签
  menu.sv_tail_restore / App.tsx 上报)。
- 验证: verifier/v457 (源码断言: 开关默认开/菜单接线/门控位置); v443/v454/v455 断言适配后全绿,
  v407 全绿; tsc + vite build 通过。

## v458 — 修复: 当前时间完全不显示的滑条也能被选中
- 用户报 bug: 当前时间完全不显示的滑条 (screenshot: 已结束很久的长滑条), 点击游玩区后被整物件选中
  (蓝色滑条身 + 橙黄头尾环 + 选中框全亮)。
- 根因: unselectedSliderNodePress 的锚点候选含「有已选节点的滑条」例外 (v316/F18b 节点级操作需要),
  节点选区残留让不可见滑条的锚点保持可交互; v438 的「命中锚点即 store.select 进入节点编辑」对它们
  同样生效 → 不可见滑条被物件级选中 (选中装饰层又把滑条身画出, 看起来像凭空选中)。
- 修法: 锚点命中后, 滑条当前时间不可见 (sliderAnchorInteractiveAt 假) 且未物件选中时, 不再
  store.select, 退为纯节点操作 (选中该锚点 + 可整组拖, v410 同语义), 物件选区不动; 可见滑条的
  v438 自动选中不变, 节点级 Alt 操作 (nodeAltPress 本就不带物件选中) 不受影响。
- 验证: verifier/v458 (源码断言: 门控在 store.select 前/退级分支/v438 保留/候选口径不变);
  v438/v402/v404/v452 全绿; v378 一次运行偶遇 2 条 CDP 红, 复跑 (含本改动) 全绿 = 偶发非回归;
  tsc + vite build 通过。

## v459 — Alt 点选滑条机制整体移除 (判定也不留)
- 用户反馈 (soulten/None1637): v453 只删了 Alt 点选滑条的青色虚线显示, 判定还在
  (Alt+点击滑条本体 = 点选 → 后续节点框选只框被点选滑条); 「判定還在 (其實不用留了吧?)」。
- 移除: store 的 altPick 状态字段/toggle/clear 方法与 load() 清空; nodeAltPress 里
  「Alt+点击滑条本体 (未命中锚点) → 切换点选」分支 (现在与 Alt+空白同处理 = 直接起节点框选);
  recomputeMarqueeSelection 框选收窄的 v371a 点选分支 (收窄只剩 v440 已选滑条 > v371b 第一框到);
  v411 穿透 playfieldAnchorPress 的 Alt 分支去掉本体判定 (只穿锚点 — 本体点选没了,
  UI 上 Alt+点滑条身不该误起节点框选)。
- 验证: verifier/v459 (源码断言: 状态/分支/穿透全删, v440/v371b 收窄保留, 优先级不变);
  v371/v453/v411/v440/v373/v317/v333 断言适配后全绿; tsc + vite build 通过。

## v460 — stable 风「地图已保存」中央横条 (Ctrl+S)
- 用户需求: 做一个类似 stable osu! 的保存 UI — 按下 Ctrl+S 后弹出屏幕中央横着的黑底
  「地图已保存」条; 动画: 黑底从中间向上下两边迅速扩大, 从一半高度扩大到目标高度的 1.1 倍,
  再迅速缩小为 1 倍, 约 0.1s。
- 实现: store.saveFlashSeq 保存成功自增 (快捷键/原生菜单 accelerator 都汇于 store.save,
  失败不触发); 新组件 SavedFlash (App 外层 v217 zoom 容器外, 不随界面缩放, z-[200] +
  pointer-events-none 悬浮于所有控件之上) — 全宽横条 h-14 bg-black/70, CSS keyframes:
  scaleY 0.5 →(60ms) 1.1 过冲 →(100ms) 1.0, 停留约 1.2s, 末尾 0.3s 淡出, 总时长 1.6s;
  key={seq} 重挂载, 连续保存重播动画。文案 i18n: zh-CN「地图已保存」/ zh-TW s2t / en "Map saved"。
- 验证: verifier/v460 (源码断言: 触发器只挂成功路径/组件结构/keyframes 时序/挂载位置/文案键);
  tsc + vite build 通过。

## v461 — 删除旧的保存成功反馈 (页签栏 [已保存]/[已导出] 绿字)
- 用户需求: 成功反馈已由 v460 stable 风中央「地图已保存」横条取代, 去掉原来的
  「按下保存后谱面信息变成绿色并加 [已保存] 前缀」代码。
- 改动: store.save() 成功路径不再写 saveMessage, 同路径的 2.6s 清除定时器一并删除;
  词典键 store.save_saved / store.save_exported 删除 (全 src 无残留引用)。
  保留: 保存失败红字 (save_failed) 与 B4 转换等 saveMessage 提示 — App.tsx 页签栏
  展示逻辑 (data-save-message / 前缀渲染 / 失败变红判定) 不动; lastSave 测试挂钩不动。
  SavedFlash 横条加 data-saved-flash 测试钩子。
- 验证: verifier/v461 新增; v67 check/cdp 与 v81 cdp 适配 (成功 → 断言 saveMessage=null
  + saveFlashSeq 自增 + [data-saved-flash] 横条显示, 失败路径断言不变); v67 check 顺带
  修复 v444 起过时的 load() 签名断言 (+audioKey); v460/v81/v110/v111/v124/v169 全绿;
  tsc + vite build 通过。

## v462 — 修复: 选中滑条后 Alt 框选明显掉帧
- 根因 (profile 定位): 框选每次 mousemove 全量重算选区并无差别 emit — setSelectedNodes/select
  无论内容是否变化都 bump version, 连锁两处高开销: ① 选中装饰层 (renderer selLayer) 键含
  getVersion → 逐帧重建, 选中滑条时每次 = 滑条路径采样 + outline sprite 重画 (装饰内容与框选
  完全无关, 这就是「选中滑条后」才明显掉帧的原因); ② React 全树 (App/Inspector/Timelines)
  每次 mousemove 重渲染。
- 修复: ① setSelectedNodes/select 内容相同不替换不 emit (新纯函数 nodeSelectionEquals;
  select 守卫保留「清空节点/绿线/边选区」语义 — 子选区非空时仍放行); ② 框选 (物件/节点)
  期间冻结 renderPlayfield cacheKey (marqueeFreezeKeyRef) — 装饰层键不变不再逐帧重建;
  节点高亮/框选矩形本来就是主通道逐帧直绘不走缓存层, 显示不受影响。
- 验证: verifier/v462 (nodeSelectionEquals 单测 9 项 + 源码断言 + CDP: 空白框选 12 步移动
  0 emit (修复前 ≈12), 锚点进框仅变化瞬间 emit (12 步 → 1 次, 框选结果不变)); CDP Profiler
  佐证剩余耗时为合成/绘制而非 JS; v265 两条过时断言适配 (500 字符窗口上限被 v462 注释顶破
  → 放宽; 「Alt 进层清物件选区」语义 v441 已故意废除 → 断言更新); v440/v371/v411/v459/v317/
  v333/v343/v277/v453 全绿; tsc + vite build 通过。
- 备注: dbg-perf.mjs 密集谱面 (1500 物件 5ms 间距) 实测 renderPlayfield 框选期间
  avg 0.1ms (修复前 0.35ms); 验证器环境为离屏软合成, 绝对 fps 不代表真机, 真机收益主要来自
  每次 mousemove 的 React 全树重渲染与滑条装饰层重建被消除。

## v463 — Alt 拖滑条尾 SV 接 1/2 细分开关 + 时间轴头尾重叠头优先 + 旋转浮窗应用后关窗
- 用户需求 (soulten/None1637):
  1) 開了1/2細分 alt拉滑條尾不是雙倍精度 — 上方时间轴 Alt+拖滑条尾改 SV (v407) 的目标尾时间
     吸附仍按当前节拍细分整格, 未随「滑条长度 1/2 细分」开关 (v443, editorPrefs.sliderHalfSnap) ×2。
     注: 用户一度补充「是新建滑条时的拉滑条」— 探针 (verifier/v463/probe.mjs) 实测点击式与手绘
     放置落盘长度在开关两态分别精确落在 1/4 / 1/8 网格 (len 40 vs 60, geo 65), 放置侧本就正确,
     无需改; 唯一缺 ×2 的是 Alt 拖尾 SV 路径。
  2) 滑條頭跟尾疊再一起 優先選擇滑條頭 (現在是優先選尾) — 上方时间轴头/尾圆重叠 (超短滑条) 时
     点击被拖尾分支 (hitTestTail, 阈值 8px 先行) / 尾端节点分支 (hitTestNode) 抢走。
  3) 旋转浮窗「应用旋转」点击后自动关窗 (第一個點擊後自動關閉選轉浮窗); 逆/顺时针旋转一次
     保持不关窗可连续应用。
- 改动:
  1) Timelines.tsx snapMs 加可选 divisor 参数 (默认 store.beatSnap, 行为不变); SV 拖尾分支传
     sliderLengthSnapDivisor(store.beatSnap) — 开关开 = ×2 精度 (×2 不在 BEAT_SNAP_OPTIONS 退回
     当前细分), 关 = 原样。绿线拖拽/转盘右缘/marker 拖拽三个调用方不传第二参, 不受影响。
  2) timelineHit.ts 新增纯函数 timelineHeadHit (头圆专用命中, 与 timelineMarkerHit 同几何/堆叠/
     最近者胜出规则, 只测头圆); Timelines.tsx mousedown 先算 hitTestHead — 命中头圆时跳过拖尾与
     尾端节点分支, 直通物件选中/拖动 (markerDrag)。头尾不重叠时行为完全不变 (头圆命中本来就
     落 marker 分支)。
  3) TransformDialog.tsx 旋转模式「应用旋转」onClick = commit + store.closeTransformDialog();
     底部提示旋转模式专用文案 (footer_hint_rotate, zh-CN 字典 + 兜底串), 缩放/对称不变。
- 验证: verifier/v463 (源码断言 + CDP: Alt 拖尾关=1/4 网格/开=1/8 网格两态; 头尾重叠点击后拖动
  = 移动物件时间且不改折返/不建绿线/不选尾节点; 应用旋转关窗 + 逆时针旋转一次不关窗)。
  适配: v379 (无选区点应用后窗已关, 后续用例重开); v407/v411 (SV 分支 snapMs 针串/窗口);
  v35/v142 (tailId/id 判定行针串加 headId 守卫; v142 顺带修 v217 起过时的 zoomClientX/Y 针串)。
  回归: v407/v454/v455/v457/v443/v411/v364/v365/v344/v213/v35/v142/v162/v320/v315/v405 全绿。
  既有遗留 (与 v463 无关, stash 验证 v462 上同样红): v379 预览+拖曳流 6 项 (2/3 段),
  v301 esbuild 打不了 rateResampler.worklet.js?raw (音频改造遗留)。
  tsc + vite build 通过。

## v464 — 新功能: 贝塞尔滑条转 B4 (B 样条)
- 用户需求: 加个将贝塞尔滑条转 B4 的功能 (v387/v388 只有反向的 B4→贝塞尔)。
- 算法 (convertB4.ts 新增 bezierAnchorsToBSpline / convertBezierSlidersToBSpline):
  贝塞尔路径 SliderPath.computeRawPath('B') 密集采样 → IncrementalBSplineBuilder
  (osu-framework 移植, 与手绘落盘 finishFreehandSlider 同管线: 2px 平滑采样 + 局部曲率
  拐角检测分段 + 最小二乘拟合; 容差 1.0px 比手绘 1.8 更贴合, 拐角阈值 0.4, degree 4) →
  分段控制点展平 (非首段段起点 = 红锚点重复一次, .osu 惯例; 仅末段补终点)。
  首末控制点强制 = 原贝塞尔首末锚点 — builder 按 FD_EPSILON=2px 采样, 末端拟合系统性
  短 ~2-3px (手绘场景无感, 转换场景尾锚点必须保真; clamped B 样条过首末控制点)。
  仅转 'B' (L/P/C/B<n> 不动); length/时间/音效/id 不变; 原地改写, 一次 undo。
- 入口: 作图菜单「全部贝塞尔滑条转B4」(compose-convert-bezier-b4, 三语) +
  Inspector「贝塞尔→B4 ({n} 条)」(选中集含 'B' 时出现, data-conv-apply="btoB4");
  store.convertAllBezierSlidersToB4 / convertSelectedBezierSlidersToB4 (一次 undo + 2.6s toast;
  无 'B' 时仅提示 convert.bez_b4_none)。
- 验证: verifier/v464 (纯函数: S 曲线/红锚点硬拐角/直线保真 < 2px 且尖角不圆化、端点贴合、
  退化 null、onlyIds 与字段不变; 源码接线断言; CDP: Inspector 按钮文案/点击转换/id 不变/
  toast/撤销还原/全图只动 'B'/空态提示); v387/v388/v425/v66/v236 回归; tsc + vite build 通过。

## v465 — 修复: 上方物件时间轴滑条尾圆完全遮住 note (两段式绘制)
- 用户反馈: 「上方物件時間軸的滑條尾不該完全遮住note」(滑条头时间早于同刻/近刻 note,
  旧原子绘制 + 倒序遍历 = 滑条整体后画, 尾圆把 note 头圆完全盖住)。
- 方案: TopTimeline 物件行改两段式 (Timelines.tsx) — TimelineObjectStyle 加
  `part?: 'all' | 'body' | 'head'` (缺省 all = 旧行为, 幻影两处调用不传); 主循环包成
  body/head 两段: 先画全部物件的身体 (连体条/尾圆/折返点/reversearrow), 再画全部
  头圆/note (stable 层级 = 圆压条)。两段各自保持倒序, v189 头圆相互压盖语义不变。
  节点音效色点拆分: k=0 跟头圆段, k>=1 跟尾/折返圆; sample 药丸只随 body 段收集一次。
  尾节点选中黄环/色点在 body 段会被 note 头圆盖住 — 符合「note 优先」语义, 有意为之。
  已否决替代方案: 缩小尾圆半径 (note 中心仍被遮)。
- 验证: verifier/v465 (源码断言 + CDP 像素: 几何锚定三探针 tailOnly/noteOnly/overlap,
  重叠透镜区 4/4 点 = note 头圆填充色而非尾圆色; 不靠 combo 色名, 皮肤/设置可改配色)。
  适配: v188 (v463 加的 sliderLengthSnapDivisor 让导入行针串过时)。
  回归: v142/v205/v213/v53/v189/v162/v463/v197 全绿。tsc + vite build 通过。

## v466 — 改进: Alt 拖滑条尾红线扩程改 Mapping Tools 同款 1ms 窗口
- 用户要求: 调研 mapping tool 插红线改 SV 的做法, 应用给「Alt 拖滑条尾加红线突破 sv 上限」。
- 调研结论 (OliBomby/Mapping_Tools `SliderVelocityFixer.Fix`, 由 Sliderator "DelegateToBpm" 调用):
  变速红线 `redlineOn.Offset = T-1` (MpB ×= SV/-100), 还原红线 `redlineAfter.Offset = T`
  (原红线完整拷贝), 两者 OmitFirstBarLine=true; `hitObject.Time -= 1` — 滑条前移 1ms 落入
  [T0-1, T0) 窗口 (同刻红线对滑条生效, 不前移则吃到还原后 BPM)。还原钉在 T0 而非 T0+1 的原因:
  T0 通常在拍上, 红线锚回 T0 后续节拍网格零偏移 (钉 T0+1 会把之后所有节拍/小节线带偏 1ms)。
- 应用 (保留 v455 的 BPM×2^n + 绿线 sv/2^n 配合方案, 不全权委托 BPM):
  applySvTailDrag 扩程帧: 滑条 `o.time -= 1` (tr.boostShifted 一次性防漂移); 变速红线插 T0-1
  (beatLength = redOld/2^n, 参数拷贝按下时捕获的 tr.redOldTp, effects|8 省略首小节线; T0-1
  已有红线则采用并记 redOnOrig 收尾还原); 还原红线插 T0 (redOldTp 拷贝, effects|8; T0 已有红线
  直接利用); 绿线跟滑条到 T0-1 (本次新建的 T0 绿线摘除由 boostGreen 接替; T0 已有用户绿线还原
  svOld 不搬动, 另建 boostGreen)。绿线 sv 按本帧实际头时刻反解 (svReqA/redScale, 尾落点精确 =
  吸附目标, CDP 实测误差 0ms); 扩程/还原判定仍按原始头 T0 反解 (svReq, 拖回原时长精确触发还原)。
  扩程失活/拖回: 滑条退回 T0, 新建线摘除, 已采用线还原原值。撤销 v455 后续滑条头还原红线
  (timingSv.bpmRestoreTargetAt 删除 — BPM 在 T0 即还原不再泄漏); v454/v457 后续滑条头 svOld
  还原绿线保留 (T0 还原红线把 SV 重置为 1, svOld≠1 时仍需), svTailRestore 开关只管这根绿线;
  还原红线@T0 是窗口收口必要部分, 恒插不受门控。遮挡查询前先摘除上一帧自家还原红线。
- 验证: verifier/v466 (源码断言 + CDP 真实 Alt 拖拽三段: A 扩程终态 = 滑条 T0-1 + 变速红线
  250/effects|8 + 还原红线 500/effects|8 + boostGreen sv≈7.81 + 尾落点误差 0ms + 后续滑条头
  svOld=1 还原绿线 + 撤销全还原; B 扩程中拖回原尾 = 新建线全摘除退回 T0; C 开关关 = 钳制 10x
  无红线不前移)。适配: v455 (落点断言移交 v466, tests 删 bpmRestoreTargetAt 段)、v457 (还原红线
  改名针串 + 语义注释)、v407 (导入行针串)。回归: v455/v457/v407/v463/v454/v443/v35/v142/v320/v465
  全绿。tsc + vite build 通过。

## v467 — 修复+改进: 暂留模式滑条 end+240ms 后不可选; 测试游玩默认开打击动画
- 需求 1: 关「note 打击动画」(暂留模式) 时滑条在结束 240ms (HIT_FADE) 后就无法选中 —
  滑条比较大容易误选。此前 hitTest/框选走 isVisibleAt, 暂留模式 (点击特效开+打击动画关)
  下为头/尾圈渲染残留放到 end+HIT_LINGER(800ms), 滑条身 240ms 已消失却仍能点中/框中。
- 修复: EditorCanvas 新增模块级 objectSelectableAt(bm, o, time) — 滑条恒按滑条身窗口
  [time-preempt, end+HIT_FADE] (sliderAnchorInteractiveAt 同款, 与 v402 锚点交互窗一致),
  单点/转盘仍 isVisibleAt。单击 hitTest 候选与框选两处 (keepHidden + objectsInRect 候选)
  全部改走之; v273/v277 已选中物件例外保留。打击动画开时 isVisibleAt 滑条窗本来就是
  end+240, 故仅暂留模式行为变化, 无需判断开关。
- 需求 2: 测试游玩默认开启 note 打击动画。TestPlayOverlay 挂载时记原值并强制
  displaySettings.hitAnimation = true, 退出恢复原值; 直接改可变单例 (渲染每帧读),
  不走 setDisplayFlag 不持久化。displaySettings 挂 window.__osuDisplaySettings
  (typeof window 守卫, v402 等 node bundle 无 window; __osuStore/__osuSkin 同惯例)。
- 验证: verifier/v467 (源码断言 + CDP: 暂留模式 end+500 点头不可选/end+100 可选/框选不含,
  打击动画开对照一致; F5 进测试游玩断言 hitAnimation false→true, Escape 退出恢复 false)。
  适配: v273/v154/v277/v402 的 hitTest/框选可见性针串改 objectSelectableAt (行为收紧属预期)。
  回归: v273/v402/v342/v154/v277/v287/v294/v147/v215 全绿。tsc + vite build 通过。

## v468 — 改进: 滑条锚点交互判定 +2 屏幕像素余量
- 需求: 滑条锚点在当前基础上加 2 屏幕像素的额外交互检测区域 (只放宽命中, 绘制不变)。
- 实现: nodeSelection.ts anchorHitRadius 两个分支各 +2/k (k = 设备px/osu单位, 0 兜底按 1) —
  stable (4+2)/k; lazer 头 7+2/k / 其余 6+2/k。全部锚点判定 (nearestNode/nearestCtrlPoint/
  放置流程 6 处/双击闭环 finishSlider/手绘松开切红/右键落幻影点) 都走这一个函数, 改一处全覆盖。
- 验证: verifier/v468 (esbuild bundle 纯函数数值断言: lazer k=2 头 8/非头 7、k=0 兜底;
  stable k=2 → 3、k=0.5 → 12; 源码断言两分支 +2/k + EditorCanvas 7 处调用不变)。
  适配: v452 tests.ts/check.mjs 数值与针串改新半径 (stable 6/k; lazer 头 7+2/k 非头 6+2/k;
  不命中用例外移到 3.5/8.5)。回归: v452/v402/v318/v35 全绿。tsc + vite build 通过。

## v469 — 修正+提速: stable 选中效果改皮肤 hitcircleselect.png (lazer 才是橙黄环); 曲库索引并发池
- 需求 1: 用户指正 v305 方向反了 — stable 选中效果就是皮肤 hitcircleselect.png (默认皮肤该图
  恰为橙黄圆环, F03 截图的"黄圈"即它, 换皮肤则随皮肤变); 橙黄圆环是 lazer 的选中效果。
  修复: renderer.ts drawSelectionDecor 两样式互换 — stable = 新增 drawHitcircleSelectMark
  (皮肤 hitcircleselect.png, 128-box 公式同 hitcircle 族, 无图跳过; 圆圈中心/滑条头尾各一张,
  滑条蓝色边框高亮不变); lazer = drawSelectionRing 橙黄环 (圆圈 + 滑条头尾, 青色虚线环移除,
  滑条青色描边环不变)。displaySettings 注释/DisplayPanel 英文文案/zh-CN 词典选项
  (stable 皮肤图 / lazer 圆环) 同步更新。
- 需求 2: 曲库索引建立太慢 (搜文件名要等几分钟)。调研 (子代理报告): exe 服务器直读模式
  索引在主线程跑且每个 .osu/每个目录一次串行 HTTP roundtrip (libraryIndex.ts 逐文件 await),
  3 万难度 = 3 万次串行 fetch。采用方案 A (并发池, 改动最小收益最大):
  libraryIndex.ts 新增 DIR_CONCURRENCY=8 / FILE_CONCURRENCY=8 — buildLibraryIndex 重构为
  目录级 8 路 worker + 目录内文件级 8 路 worker 推条目进 results 缓冲, generator 侧攒 50 条/批
  yield (增量 size+lastModified 比对/trustNames 快路径/prio 插队/取消语义全保留, 250ms 兜底唤醒
  防取消死锁); enumerateDifficultySkeletons 同模式目录级 8 路并发 (Pass A 骨架先行提速,
  文件名搜索可搜时间提前)。worker 版 (native 模式) 跑同一函数同样受益。
- 验证: verifier/v469 (esbuild bundle 假文件系统 20/10/10ms 人工延迟: 72 条目齐全+字段正确,
  全量 208ms vs 串行估算 1920ms ≈ 9x; 增量全复用同对象+star 保留; trustNames 零 getFile 139ms
  vs 480ms; prio 目录首波完成; 取消及时收尾; 骨架枚举 93ms vs 480ms; 并发池产出 = parseIndexEntry
  直出)。适配: v232 (选中效果断言改 v469 语义+选项改名), v297 (trustNames 针串 batch.push→
  pushEntry), v290 (v444 audioKey 既有失配, 断言改前缀), v245 (v462 cacheKey 冻结键既有失配)。
  回归: v469/v232/v245/v305/v308/v310/v311/v314/v340/v259/v290/v297/v299/v323 全绿。
  tsc + vite build 通过。

## v471 — 修复: stable 选中时蓝色滑条边框高亮覆盖 hitcircleselect 辉光
- 需求: 用户皮肤 (a(No hitsound), hitcircleselect.png 为 256px 半透明粉白辉光环) 选中滑条时
  辉光被蓝色滑条边框高亮切断成两截; stable 实机头/尾保持原白边、辉光完整压上层。
  用户明确否定尺寸原因 (v470 改尺寸系误判, 已 revert)。
- 根因 (真实皮肤 CDP 探针实证): v305 的 stable 滑条选中蓝色高亮描边 (cover 模式, 不透明
  蓝带 0.81..0.925r + 外缘辉光) 包住了头/尾圈区域; z-order 与尺寸本就正确, 问题纯粹是
  蓝带不该包头尾 — 半透明辉光 (固有宽度公式 4r 绘制, 带落在 0.88~1.24r) 与蓝带交叠被盖。
- 修复: renderer.ts sliderOutlineSprite 新增第 8 参 excludeCaps=false (缓存键追加标志位);
  cover 分支在镂空 trace 之后以 destination-out 在滑条头/尾各挖一个 r+12/q 半径的孔
  (12/q 余量覆盖蓝带外缘+辉光), 挖完恢复原合成模式。调用处 (drawSelectionDecor) 仅
  stable 模式传 true, lazer 模式行为不变。
- 验证: verifier/v471 — 源码断言 (参数/缓存键/挖孔顺序/调用处) + CDP (页面内 canvas 生成
  256px 半透明粉环 mock 皮肤经 applySkinFromDir 应用, 直线滑条三处采样: 头部 0.9r 处
  r-b=26 辉光完整 (修复前蓝带 r-b≈-152), 身体中段 0.8675r 处 b-r=152 蓝带保留, 尾部同头部)。
  探针 probe.mjs 与截图已清理。回归: v305/v308/v310/v311/v314/v232/v469/v245/v340/v246/v342
  全绿。tsc + vite build 通过。

## v472 — 修复: 皮肤无 hitcircleselect 时 stable 选中回退 lazer 橙黄圆环
- 需求: 皮肤中没有 hitcircleselect 时需要回退为 lazer 的选中时橙色环 (原行为: v232 程序化
  浅蓝圆角方框兜底)。
- 修复: skin.ts — makeProceduralBase 不再生成 hitcircleselect (hitcircleselect: undefined),
  程序化选框函数 drawHitcircleSelect (浅蓝圆角方框) 整体移除; renderer.ts —
  drawHitcircleSelectMark 无图时改调 drawSelectionRing (默认 #f5a623 橙黄环, 与 lazer 同款)
  代替跳过。皮肤提供该图时行为不变 (v469 皮肤图 + v471 挖孔均不受影响)。
- 验证: verifier/v472 — 源码断言 + CDP (空 mock 皮肤 applySkinFromDir 后 hitcircleselect 为
  undefined; 选中单圆圈在 0.8675r 环带两处采样均为精确 #f5a623 [245,166,35])。
  适配: v232 (程序化回退三断言改 v472 语义), v469 (无图跳过断言改无图回退橙黄环)。
  注意: exe CDP 验证器加载 dist 构建产物, 改动后须先 vite build 再跑验证器 (本轮首跑
  漏 build 导致 hasSelect=true 假红)。回归: v232/v469/v471/v305/v308/v310/v311/v314/v340/v342
  全绿。tsc + vite build 通过。

## v473 — 修复: v471 挖孔半径过大导致圈附近滑条边框变暗 (暗环)
- 需求: 用户反馈 v471 修复方式错误 — "现在的滑条选取样式旁边有一圈暗暗的 (stable 选取
  样式才有)"。根因: v471 挖孔半径 r+12/q 大于圆圈视觉半径, 圈外一圈蓝带 (含外缘辉光)
  被误删 → 圈周暗环, 尤其沿身体方向孔外扩 ~36px 处蓝带断开。
- 修复: renderer.ts sliderOutlineSprite 第 8 参 excludeCaps 布尔改为 capHoleR 半径对
  (null=不挖孔, lazer 不变); 调用处传头/尾圈视觉半径 r*hitcircleSpriteWidth(sliderstart/
  endcircle)/128 (同物件层绘制公式, 随皮肤固有尺寸走)。孔恰等于圈 footprint: 圈内由物件层
  已绘制的圆圈 (白边+半透明 interior) 自然接管, 圈外蓝带完整保留。缓存键改含两半径。
- 验证: verifier/v473 — 源码断言 + CDP (v471 同款粉环 mock 皮肤: 头部 0.9r 辉光完整
  r-b=26; 身体蓝带保留 b-r=152; 新增暗环检查 — 头旁圈外蓝带点与同距离仅辉光参照点对比
  b 通道差 60, v471 挖除时≈0; 尾部同头部)。注意: 辉光带 (≤1.25r) 内单点色断言会被粉色
  辉光混淆, 须用同距参照点差分。适配: v471 (源码断言改 v473 签名/缓存键/挖孔半径)。
  回归: v471/v305/v308/v310/v311/v314/v469/v472/v232/v340/v342 全绿。tsc + vite build 通过。

## v474 — 改进: 对称滑条三点圆弧 (P) 源独立副本不再强制转贝塞尔
- 需求: 用户收回 v243 的副本场景 — 三点圆弧滑条用对称滑条生成独立副本时被强制转成贝塞尔,
  失去圆弧可编辑性; 要求不再强制转换。
- 分析: 拼接 (join≠'none') 不能不转 — 单类型模型不支持多段 P (renderer/parser 对 P≠3
  回退贝塞尔, lazer 同款), 不转则原弧段被当普通贝塞尔控制点导致形状不一致 (v243 初衷);
  独立副本每份仍恰好 3 点, 镜像/旋转/平移后三点仍决定同一圆弧, 保留 'P' 形状天然一致。
- 修复: symSlider.ts computeSymSlider — P→B 转换条件由 `o.curveType === 'P'` 收窄为
  `&& p.join !== 'none'`; join='none' 副本 curveType/length 按 'P' 原样保留/重算。
- 验证: verifier/v243 适配 (副本断言改 'P' 保留+3 节点+几何偏差 0.000px — 比贝塞尔转换的
  ≤0.2px 更精确; 拼接断言不变仍 'B' 保形; 新增中心对称副本保留 P 断言)。回归:
  v236/v243/v387/v399/v237 全绿。tsc + vite build 通过。

## v475 — 新功能+改进: 缩放浮窗双按钮 (会关闭/但不关闭); 全局视觉最小字号 12→13px
- 需求 1 (soulten): 缩放窗口底部按钮拆成「应用倍率 (会关闭)」跟「应用倍率但不关闭」。
  TransformDialog 缩放模式改 v463 旋转同款双按钮: 「应用倍率」(data-tf=apply-scale) =
  commit + closeTransformDialog; 新增「应用倍率但不关闭」(data-tf=apply-scale-stay) =
  commit 不关窗可连续应用 (每次应用一次撤销)。zh-CN 词典加 apply_scale_stay(+title),
  apply_scale_title/footer_hint 改双按钮语义。
- 需求 2 (soulten): 字體會不會有點小 — index.css 的 v339 视觉字号下限 12px → 13px
  (14 条规则 max(calc(原补偿), calc(13px / var(--ui-zoom,1)))); zoom=1 时 <13px 的基础字号
  (text-xs 12px 与 9/10/11/12px 任意值类) 一并抬到 13px, ≥13px 原样; DraggableDialog/
  uiZoom.ts 注释同步。独立窗口 (反缩放自然字号) 不参与, 不受影响。
- 顺手修复既有红: v346 简繁覆盖率 — v460/v461 (地图已保存/保存成功/中央横条) 引入的
  地/功/央/横 四字未入 s2t 表 (地功央入 S2T_SAME, 横→橫 入 S2T_TABLE)。
- 验证: verifier/v475 — 源码断言 (双按钮/词典/13px 下限) + CDP (缩放窗 stay 按钮应用
  1.5x 且保持开窗, 物件 x 100→22 实测生效 — 滑条只驱动 x 倍率, y 框独立默认 1 不动;
  apply 按钮应用后自动关窗)。适配: v339 (12→13 全文), v225 (字号规则断言改 13px)。
  回归: v475/v339/v463/v346/v405/v225/v249/v315/v367 全绿。tsc + vite build 通过。

## v476 — 修复+改进: 转换窗口 Ctrl+Z 后幽灵预览 stale (选不到滑条点); 保存提示字体放大恒定
- 需求 1 (用户): 「地图已保存」横条字体太小 — SavedFlash 挂在 v217 zoom 容器外本就
  不随分辨率缩放, 但 text-xl (20px) 在高分辨率下相对放大的 UI 显小; 改固定 fontSize: 28,
  条高 h-14 → h-16, 依然恒定不随分辨率变化。
- 需求 2 (soulten): 對稱滑條 ctrl+z 之後選不到滑條點 — 根因: restore() 就地深拷贝替换
  hitObjects, bm 引用不变, 转换窗口物件 useMemo 依赖 [bm, selected, conversionDialog]
  感知不到 undo/redo → obj 引用 stale, 幽灵预览停留在撤销前位置且 hideIds 把恢复后的
  真身 (含锚点) 藏掉 — 看到的滑条点不到, 真锚点不可见。修复: store 新增 historySeq
  字段, undo()/redo() 自增; SymSlider/Duplicate/Split/Stream 四个转换窗口 memo 依赖
  补 store.historySeq (PolygonDialog 不引用 hitObjects 不受影响)。
- 验证: verifier/v476 — 源码断言 (historySeq 字段/undo/redo 自增/四窗口依赖/28px 字号)
  + CDP (对称滑条开窗鼠标真拖锚点 → undo: 幽灵几何 == 恢复后真身几何且 historySeq+1,
  Alt 选锚点正常; redo 对称一致; SavedFlash computed fontSize = 28px zoom=1)。
  适配: v460 (横条高度断言 h-14 → h-16)。回归: v476/v236/v243/v345/v346/v399/v460/v463/v475
  全绿 (v379/v301 为既有红, 见各自小节)。tsc + vite build 通过。

## v477 — 改进: 旋转窗口打开即聚焦角度输入框 (直接键盘输入角度)
- 需求 (soulten): 打開的時候能不能直接透過鍵盤輸入角度 — 旋转窗口打开后不用鼠标点
  输入框, 直接键入角度。
- 实现: TransformDialog rotate 模式挂载后 focus + select 角度框 (组件每次开窗重新挂载,
  mode 依赖也覆盖窗口间切换); number 输入框聚焦时全局快捷键本就放行 (App onKey INPUT
  早退), select() 使键入直接替换当前 0 (Chrome number 框 selectionStart 恒 null,
  全选效果由键入替换行为体现)。
- 验证: verifier/v477 — 源码断言 + CDP (开窗焦点在角度框; Input.insertText '45' 替换
  为 45 而非 045; 原点切游玩区中心后 45° 实时预览生效, (100,100)→(211,17) 取整)。
  回归: v477/v475/v463/v315 全绿。tsc + vite build 通过。

## v478 — 改进: 菜单栏字号 15→17px; 独立窗口顶栏避让 + 内容过高改滚动
- 需求 (soulten): 英文菜單字有點小 然後關閉按鈕重疊到頂部 無法透過點選關閉。
- 菜单字号: v225 √zoom 缓缩下菜单栏 15px 在 1080p (zoom 0.75) 视觉仅 13px, 英文比 CJK
  更显小。MenuBar 顶栏标签/子菜单行/叶子项 text-[15px] → text-[17px] (快捷键列 13px 不动),
  index.css 补 text-[17px] 同款补偿规则。
- 窗口遮挡: 英文长文本使显示设置等窗口自然高 (1307px) 超过视口, dialogFit 整窗缩小后
  顶到窗口顶部 (标题栏与页签栏行重叠), 且字号被等比缩得更小。DraggableDialog 两处改:
  1) 顶栏避让 — App 页签栏打 data-app-chrome, 打开居中区改为顶栏之下, 拖拽/resize 钳制
     y 下界 = 顶栏底沿, 标题栏 (含 X) 永不进入顶栏区域;
  2) 内容滚动 — 内容自然高超过「视口-顶栏-边距-标题栏」时内容区 maxHeight + overflow-y
     auto 滚动, 不再只靠整窗等比缩小 (fit 仍管宽度容纳; v249 公式/接线不变)。
- 排查记录: 探针在 1920x1080 英文环境实测 X 即使重叠菜单栏/页签栏 drag 区真实点击仍可
  关闭 (Chromium app-region 不吞上层内容点击), 未复现点击失效; 顶栏避让从结构上消除
  该重叠类问题。
- 验证: verifier/v478 — 源码断言 (17px 三处/css 规则/chromeBottom/三处钳制/overflow)
  + CDP 1920x1080 英文 (对话框顶 61 ≥ 顶栏底 58; 底 1077 ≤ 1080; 内容区 overflow=auto
  且可滚; 菜单视觉 14.7px; 真实点击 X 关闭; 拖到 y=-200 钳回顶栏之下)。
  适配: v321 (菜单字号断言 15→17)。回归: v478/v249/v225/v280/v281/v321/v339/v475/v477/v236
  — v281 1 处与 v321 8 处失败为 v477 既有红 (git stash 对照确认, 与本版无关), 其余全绿。
  tsc + vite build 通过。

## v479 — 修复: 物件时间轴选取滑条尾后再点头选不上头
- 需求 (soulten): 在物件時間軸上選取滑條尾部之後再點頭沒辦法選取滑條頭。
- 根因: 时间轴点尾圆/折返点走 selectEdges (同时把物件级 selected 设为该物件); 再点头圆时
  命中分支只在「物件未选中」时才 select — 物件已在选区 → 什么都不做, 尾节点选区残留,
  等于头选不上 (点连体条中段同病)。
- 修复: Timelines 头圆分支 + 连体条分支各加一条 — 单选且存在节点/尾选区时点头/条
  select([id]) 清掉节点选区, 回到物件级选中 (select 自带无变化不 emit; 多选时保持
  v32 不塌缩行为不动)。
- 验证: verifier/v479 — 源码断言 + CDP (win=1500 实测: 点尾圆偏 15px 选尾节点避开 8px
  拖尾把手 → 点头圆正中清尾选区物件保持选中 → 再点尾圆往返通畅 → 点连体条中段同样回到
  物件级)。回归: v479/v213/v463/v465/v320/v407 全绿。tsc + vite build 通过。

## v480 — 修复+新功能: Ctrl+R 刷新图谱跳未保存警告; song setup 滑条速度绿线 SV 补偿弹窗
- 需求 1 (soulten, 极度危险): ctrl+R 刷新圖譜不會跳保存警告 — 设置菜单「刷新」用 Electron
  role:reload = webContents.reload() 整页重载, 未保存改动直接丢弃。改为菜单项显式
  accelerator CmdOrCtrl+R + click 发 menu-cmd {type:'reload-map'}, 渲染端 App 经
  reloadMapRef (防 [] 依赖 effect 陈旧闭包) 走 v350 reloadMap — 内含 guardUnsaved 确认;
  serializeMenuItems 的 role:reload 分支一并移除。
- 需求 2 (用户): song setup 调整滑条速度 (sliderMultiplier) 后弹窗询问是否同步调整所有
  绿线 SV 保持滑条速度不变; 无绿线覆盖的位置补绿线; SV 超 0.1~10 额外提醒; 不插红线。
  - timingSv.ts 纯函数: planSvCompensation (现有绿线 SV ×f [f=旧/新倍率] 钳 0.1~10 并计
    outOfRange; stable 语义红线重置 SV=1 (svPointAt v227), 故每条同刻无绿线的红线时刻补插
    SV=f 绿线) + applySvCompensation (绿线改写 beatLength; 插入拷贝同刻红线音效字段并排在
    红线后 — svPointAt 顺序扫描同刻红先绿后才生效)。
  - SetupPage: 滑条速度改草稿提交输入框 (聚焦 blur/Enter 落值, v388 滚轮等未聚焦改动即时
    落值), 落值后 500ms 防抖弹窗, 连改基线 = 本轮首改前倍率 (svBaseRef); 弹窗显示 f/插入
    条数/越界提醒, 「同步调整」一次 undo, 「不调整」不动绿线。
  - s2t 字表补 偿→償/钳→鉗 (S2T_TABLE) + 否乘 (S2T_SAME)。
- 验证: verifier/v480 — 源码断言 + CDP 全链路 (造脏后经菜单定义找到「刷新」项 menuItemClick
  → 未保存弹窗出现且改动未丢; setup 页签改倍率 2.4→1.2 → 弹窗出现含插入说明无越界提醒 →
  应用后绿线 1→2 条, SV 1.5→3 / 插入 SV=2; 再改 f=10 → 越界提醒显示, 「不调整」绿线不变)。
  适配: v280 (role reload 断言反转), v350 (store.load 签名补 audioKey 可选参 — v444 既有红
  顺手修)。回归: v480/v350/v280/v281/v407/v463/v476/v120/v136/v227/v346 — v281 1 处为 v477
  起既有红 (stash 对照确认), 其余全绿。tsc + vite build 通过。

## v481 — 滑条转连打窗口下半部分参数不记忆 (soulten)
- 现象: 窗口上半部分 (方式/数量/间距) 能记忆上次选项, 下半部分 (自定义连打间距组:
  expoBase/rampPercent/repeats/mirrorRepeat) 每次开窗都丢。
- 根因: v398 migrateStreamParams 用 {...DEFAULT_STREAM_PARAMS, ...raw} 合并, 遗留字段
  curve/endPercent/exponent 被原样带回迁移结果; v242 关窗保存又把它们写回 localStorage,
  于是下次开窗 raw.curve !== undefined 永远成立 → 每次重新迁移, 迁移分支里的
  expoBase=Math.max(0.01, raw.exponent ?? 2) 等映射反复覆盖用户修改。上半部分走 {...p}
  保留用户值所以正常 — 与用户描述「下半没有, 上半好像有」完全吻合。
- 修复 (stream.ts): 迁移时先解构剥掉 curve/endPercent/exponent 再合并, 结果干净; 老用户
  首次开窗仍会被迁移覆盖一次 (最后一次), 之后关窗保存即干净 blob, 不再重触发。
- 验证: verifier/v481 — 源码断言 + CDP (播种带 curve 的旧 blob → 刷新 → 开窗迁移一次 →
  改下半部分 3.2/215/2/镜像 → X 关窗 → 断言保存 blob 无遗留字段 → 两次重开全部保持)。
  回归: v398/v242/v476 全绿。tsc + vite build 通过。

## v482 — 物件时间轴小滑条拖不了尾段 (soulten)
- 现象: 物件时间轴上小滑条 (尾圆与头圆屏上重叠) 悬停光标显示 ew-resize (选中尾部),
  但实际拖不动尾段。
- 根因: v463「头尾重叠头优先」在 mousedown 命中头圆 (RAD+3=27px) 即跳过 hitTestTail,
  小滑条尾端 8px 热区整个被头圆热区覆盖 → 拖尾永不触发; 悬停光标只看 hitTestTail,
  未应用头优先 → 显示层与触发层规则不一致。
- 修复 (Timelines.tsx): hitTestTail 改返回 {id, d} 距离; 新增 headDist 头圆中心距离助手;
  mousedown 与悬停光标共用距离裁决 — 尾端更近则拖尾, 头更近则头优先 (v463 点头附近的
  语义保留, v463 行为用例原样通过)。
- 验证: verifier/v482 — 源码断言 + CDP (布景尾距头 15px: 悬停尾 ew-resize/悬停头 pointer;
  按尾端正中右拖折返 1→5 时间不动; 按头圆心拖动整体移动折返不变)。
  适配: v463 源码断言更新为距离裁决语义。回归: v463/v479/v320 全绿。tsc + vite build 通过。

## v483 — 开游玩区平移后光标在游玩区外拉滑条无法实时预览 (用户反馈)
- 根因: 放置幽灵/幻影尾点的渲染门控用 cur.inside (osu 坐标 ∈ [0,512]×[0,384])。无平移时
  游玩区≈铺满画布, osu 界外只有窄留白碰不到; 开平移 (尤其缩小) 后画布大片区域逆变换落在
  osu 界外 → inside=false → 预览冻结。toOsu 对界外坐标工作正常, pendingCursor 一直在更新,
  纯粹是渲染门控丢弃 (EditorCanvas.tsx 三处: 幽灵总开关/computePendingPath 幻影点/
  renderPlayfield 幻影点参数)。
- 修复: cursorRef 拆出 over (光标在 canvas 元素上, onMouseMove 置 true/onMouseLeave 置 false),
  三处渲染门控 inside→over; inside 保留给真正需要 osu 界语义的逻辑 (limitToPlayfield 钳制、
  间距面板预览)。幻影点 pendingCursor 与落点同公式 (snapSliderCtrlPoint), 预览=落盘不受影响。
- 钩子: window.__placeGhost (与 __dragState 同款调试/验证钩子, 渲染循环每帧赋值)。
- 验证: verifier/v483 — 源码断言 + CDP (开平移 scale 0.6: osu 界外两点幽灵渲染且实时跟随
  len 480→540; 界内对照正常; mouseleave 后清除)。
- 适配: v363 源码断言 inside→over (语义变宽, placingDrag 豁免不变)。
- 回归: v163/v207/v223/v228/v318/v363/v366/v391 — v163×2/v223×1/v366×1/v391×1 为既有红
  (stash 对照确认改动前后数量一致), 其余全绿。tsc + vite build 通过。

## v484 — 移动滑条点后旋转没效果 (soulten, 截图标题「旋轉 (1 個選中)」)
- 根因: 按下锚点拖动会把节点选区收敛成被拖的 1 个锚点 (v410 语义, 物件仍在选区)。
  此时开旋转/缩放浮窗按 v360 规则 (nodeSelectionCount > 0) 进节点模式, 原点 = 单点
  包围盒中心 = 点自身 → 绕自身旋转/缩放是恒等变换 = 「没效果」。store 旋转数据链逐行
  核对无 stale 缺陷, 截图标题「(1 個選中)」佐证。
- 修复 (TransformDialog.tsx): nodeMode 要求 ≥2 锚点; 单锚点+物件在选区 → 回落物件模式,
  旋转/缩放整条滑条 (与不移动时的基线一致)。纯 Alt 单锚点且无物件选区场景行为不变
  (物件模式空选区 no-op, 与原恒等 no-op 等价)。
- 验证: verifier/v484 — 源码断言 + CDP 复现原场景 (真实拖锚点 → 选区收敛 [1] → 开
  rotate-dlg 原点行可见 = 物件模式 → 应用 90° 几何确实变化 → 自动关窗 v463 保留)。
- 适配: v360 (nodeMode 断言 >0→>1; D 段布景改 setSelectedNodes 两锚点保持测节点模式 UI)。
- 回归: v360/v379/v315/v344/v463/v477 全绿; v304 为既有红 (esbuild 无法处理
  rateResampler.worklet.js?raw, 打包阶段失败, stash 对照确认改动前后一致)。tsc + vite build 通过。

## v485 — 「這還沒修, 選轉跟縮放都不會有效果」(soulten 对 v484 的追评) — 快捷键路径
- 确认过程: v484 只修了浮窗路径 (TransformDialog nodeMode ≥2 锚点); 排查发现快捷键路由
  (App.tsx rot-ccw/rot-cw/flip-h/flip-v) 仍是 nodeSelectionCount 非 0 即走节点变换 — 拖锚点
  选区收敛为 1 (v410) 后单锚点绕自身旋转/镜像 = 恒等。缩放快捷键 (open-scale) 开浮窗,
  v484 已覆盖; 用户大概率走 Ctrl+,/Ctrl+. 快捷键旋转 → 「還沒修」。
- 修复 (App.tsx): 4 处路由改 nodeSelectionCount > 1; 单锚点+物件在选区 → 回落物件变换
  (游玩区中心, 与原 fallback 相同)。store 层 rotateSelectedNodes/flipSelectedNodes 不动
  (API 语义不变, v304/v360 直测通过)。
- 验证: verifier/v485 — 源码断言 ×4 + CDP (单锚点 Ctrl+. → 物件级旋转 (200,150)→(298,136)
  精确命中游玩区中心旋转; 双锚点 Ctrl+, → 节点级旋转 (275,225) 保留; 单锚点 Ctrl+H →
  物件级镜像 (312,150))。
- 适配: v75 两条路由断言 (>0 → >1)。
- 回归: v75/v192/v360/v379/v484 全绿; v209/v304 为既有红 (esbuild 无法处理 ?raw 导入,
  打包阶段失败, 与本次无关)。tsc + vite build 通过。

## v486 — 滑条批量插入锚点 (弹簧滑条, 新功能)
- 需求: 沿主滑条按节拍间隔采样位置/切线, 把子滑条模板的锚点形状按主滑条切线旋转对齐后
  批量"盖章"插入, 生成弹簧状滑条; 多规则带优先级; 可选改 SV 保留主滑条时长。
- 语义 (用户确认): 消除 a×1/b = 吞掉原路径 (erase=0 纯叠加); 子滑条 = 捕获选中滑条快照
  (+ srcId 活链接); 预览期拖源滑条锚点预览实时联动 (不做插入后锚点联动拖拽)。
- 计算层 src/osu/convert/anchorStamp.ts (纯函数): 主滑条 sliderToBezierSegments +
  measureSegments, extractRange 保形截取 + 模板段旋转变换, segmentsToPoints 红锚点硬接;
  优先级冲突窗 (min 两者间隔/2) 去重; 吞除推进 cursor (被吞插入点丢弃); 结果转 'B' +
  length=sliderGeometryLength (不走 resnapSliderLength); keepDuration → svForDurationRaw
  反解头绿线 (有则改无则插, 同刻红先绿后) + svRestoreTargetAt 恢复线, 越界 0.1~10 钳+警告。
- 浮窗 AnchorStampDialog: 主滑条开窗时固定 (选区让给模板捕获); 规则列表 (优先级/捕获/
  间隔 a×1/b/消除 a×1/b, 分母到 1/128 — 浮窗本地 STAMP_DENOMINATORS, 不动全局
  BEAT_SNAP_OPTIONS); sig 签名 (含 store.getVersion) 实现源滑条拖锚点预览实时联动;
  预览 conversionPreview (hideIds=[主滑条], timingPoints=SV 绿线, 源滑条不隐藏可拖)。
- 基建: applyConversion 加可选第 4 参 replaceTiming (全量替换, 稳定排序保持同刻红先绿后);
  conversionDialog +'anchorStamp'; Inspector 选中单滑条分支「插入锚点 (弹簧)」按钮; i18n 注册。
- 验证: verifier/v486 — 源码断言 + CDP 全链路 (捕获 P/3 模板 → 预览 B 滑条 52 锚点含 SV
  绿线 → 活链接改模板锚点预览 len 1002→1303 实时变 → SV 预览 1.00→4.18 → 应用后头绿线
  SV=4.176 时长 487.5ms 不变 ±2ms → undo 一步还原含绿线; 优先级 P1 1/4 + P2 1/2 → P2 点
  全被吞, 插入数=P1)。
- 适配: v68 (applyConversion 签名断言补第 4 参)。
- 回归: v242/v398/v481/v243/v408/v480/v407/v68 全绿。tsc + vite build 通过。

## v487 — 验证器窗口彻底不抢 OS 焦点 (focusable:false)
- 需求: v406 (show:false + showInactive) 后用户仍反馈测试打开的 exe 窗口间歇抢焦点。
  Windows 上 showInactive 不保证永不抢焦 (任务栏按钮/窗口管理器仍可能激活)。
- 修复: electron/main.cjs — OSU_VERIFIER 窗口选项加 `focusable: false` (Electron
  BrowserWindow 官方"永不获取 OS 焦点"开关); 不影响渲染/rAF, CDP Runtime.evaluate 与
  Input.dispatch* 合成注入均绕过 OS 焦点路由, 验证器全部功能不受影响。
- 验证: verifier/v487 — 源码断言 (focusable:false + showInactive 保留) + CDP
  (document.hasFocus()=false; rAF 渲染循环正常; F2 合成 keydown 冒烟)。
- 回归: v486/v477/v359/v407/v242/v480/v484/v485/v483/v463。

## v488 — 插入锚点 (弹簧): 模板默认垂直 + 旋转角度控制
- 需求: 盖章模板默认垂直于主滑条方向 (原为沿切线 0°), 且支持控制旋转角度。
- 改动: anchorStamp.ts — AnchorStampRule 加 `rotate` (度, 相对切线对齐的偏转角,
  屏幕坐标正角 = 视觉顺时针), newRule 默认 90 (垂直); 盖章变换 dTheta =
  theta - thetaT + rot; 旧存档无 rotate 字段回退 90 (计算层 Number.isFinite 防御 +
  浮窗载入时补默认)。
- 浮窗: 每条规则加「旋转」DraftNum (-360~360°) + 提示文案; zh-CN i18n ×2。
- 验证: verifier/v488 — 源码断言 ×7 + CDP (水平主滑条+水平线模板: 默认 90° 盖章
  偏离主线 80px 垂直; 改 0° 全共线偏离 0; 改 45° 偏离 ≈56.6 = 80·sin45°)。
- 回归: v486 (动态几何断言不受影响)/v242/v68 全绿。tsc + vite build 通过。

## v489 — 插入锚点 (弹簧): 规则加时间偏移 + 拍数分子框收窄
- 需求: 每条规则加时间偏移参数 (相位); 规则里 a×1/b 的 a 输入框太大, 调小一半。
- 计算层: AnchorStampRule 加 `offsetNum/offsetDen` (a×1/b 拍, 默认 0×1/4); 采样改为
  d 从 offset 弧长起按 step 递增 (d<1px 的头部点跳过 — offset=0 时行为与 v486 一致,
  首点在 1 个间隔处); 旧存档无 offset 字段回退 0 (计算层 Number.isFinite + 浮窗载入补默认)。
- 浮窗: 规则卡加「偏移」BeatFrac (分子允许 0); DraftNum 加可选 `w` 属性 (默认 w-20),
  BeatFrac 分子传 w-10 (收窄一半, 分母 select 不变)。
- 验证: verifier/v489 — 源码断言 ×8 + CDP (offset 0 → 插入点 100+step; offset 1×1/8 +
  间隔 1/4 → 相位平移半间隔, 100+step/2 有点/100+step 无点; 分子框宽 40px)。
- 回归: v488/v486/v242/v68/v477 全绿。tsc + vite build 通过。

## v490 — 多选滑条锚点粘贴改为创建新滑条
- 需求: 多选滑条锚点的复制粘贴, 从「按加点规则插进当前选中滑条」(v408) 改成
  「在光标处创建一根使用这些锚点的新滑条」。
- 改动: store.ts — pasteNodesIntoSlider 删除, 新增 pasteNodesAsNewSlider(atTime):
  无选中滑条要求; 需 ≥2 锚点 (单锚点落空走物件粘贴); 首锚点落光标原位置取整
  (新物件无堆叠偏移); 时间 = round(snapPlacementTime) 与物件粘贴同一吸附锚点 (v357/v380);
  curveType = resolveSliderCurveType(pts,'L'); 长度 resnapSliderLength (尾吸附开关同放置);
  一次 undo; 成功后选中新滑条。未用导入清理 (sliderPath 插入管线两件 + stacking)。
- 适配: v408 验证器 store 断言改新语义 (insertAnchorGroup 纯函数保留, tests.ts 单测不动)。
- 验证: verifier/v490 — 源码断言 ×3 + CDP (选锚点 1,2 复制 → 清空选择 → 光标 (300.4,319.6)
  粘贴 → 新滑条 (300,320)+(300,420), 源滑条不变, 时间吸网格, 选中新滑条, undo 还原)。
- 回归: v408/v102/v357/v409/v424 全绿; v113/v319/v326/v380 为既有红 (stash 到 v489 复跑
  同样失败, 与本次无关)。tsc + vite build 通过。

## v491 — 拖物件到时间轴左右边缘自动滚动 (stable 对齐)
- 需求: 物件时间轴上拖物件到左右边缘时时间轴应自动滚动, 把物件时间移到当前视窗外
  (stable: 拖著物件到邊緣會讓時間軸移動; 旧实现 dMs = 指针位移×win/width, win 与
  currentTime 无关, 物件最多到视窗边缘)。
- 改动: Timelines.tsx — markerDragRef 加 x1/scrollMs/scrollAccum/lastDelta; 拖拽应用抽
  applyMarkerDrag (delta = 指针位移 + scrollMs 滚动累计), onMouseMove/window 兜底
  (新增物件拖拽越界跟踪)/帧循环三处共用; 帧循环内指针入边缘 40px 容差 →
  edgeScrollVelocity/Ramp (lazer handleScrollViaDrag, 与 v102 框选同参数), seek 实际
  生效量计入 scrollMs (钳制安全), applyMarkerDrag 推出物件; 播放中不滚 (视图跟音频钟)。
- 验证: verifier/v491 — 源码断言 ×6 + CDP 合成鼠标 (按住右边缘 900ms 滚动 654ms,
  物件推出原视窗右缘 +656ms, 物件跟随指针 ±600ms, undo 还原)。
- 适配: v35 — v482 起 tailId 改距离裁决行, 旧针串 stale (既有红), 更新针串并保留
  「拖尾判定优先于物件拖拽」顺序断言。
- 回归: v102/v213/v320/v35/v407/v463/v479/v79 全绿; v113/v319/v326/v380 为既有红
  (stash 到 v489 复跑同样失败)。tsc + vite build 通过。

## v492 — 测试游玩 HUD 锚窗口四缘 (lazer 默认布局)
- 需求: 游玩模式的分数/combo/血条/进度条应在窗口边缘 (原锚游玩区四角, 游玩区居中时
  HUD 悬在半空)。
- 改动: TestPlayOverlay.tsx — HUD 定位从游玩区角 (ox/oy/PW/PH) 改窗口缘 (r.width/r.height):
  血条左上 (mX=8, mTop=8×scale), 分数/acc 右上 (r.width-8), combo 左下 (comboBot =
  r.height-12×scale, 抬高避开进度条), 进度条铺满窗口底边 (bx=0, bw=r.width, 贴底;
  v418 居中 60% 宽语义作废 — lazer SongProgressBar 即全宽贴底)。
- 验证: verifier/v492 — 源码断言 ×7 + CDP 像素扫描 (底边进度条横贯 100%; 右上分数/acc
  白字; 左下 combo 白字; 左上血条; Esc 退出)。
- 适配 (均为 v445 slot 签名/v492 锚位的陈旧针串, 适配前即红): v298 (drawSkinNumber slot
  首参 + 分数锚位), v300 (acc slot+锚位), v418 (进度条全宽贴底), v421 (combo slot 针串)。
- 回归: v287/v294/v416/v417/v419/v420/v422/v423/v445/v446 全绿。tsc + vite build 通过。

## v493 — GitHub Releases 更新检测 (徽章提示 + 更新内容 + 确认更新)
- 需求: 从 GitHub Releases 检测更新 — 提示可更新、显示更新内容、用户主动点击后确认是否更新
  (数据源 https://github.com/None1637/osuMapEditor/releases)。
- 链路: 渲染进程不直连 GitHub (CSP/跨域) — `ipcMain.handle("check-update")` 主进程
  node:https GET api.github.com/repos/None1637/osuMapEditor/releases/latest (UA 头,
  8s 超时), 返回 {ok, current, update}; `open-external` IPC 仅放行 https:// →
  shell.openExternal。纯函数在 server/updateCheckCore.mjs: parseSemverTag 只认 x.y.z
  语义版本 tag (vXXX 构建标签/草稿/同版 → null), isNewer 三段数字比较, pickUpdateInfo
  抽出 {version, url, publishedAt, notes}。
- UI (components/UpdatePrompt.tsx): 启动 3s 自动静默检测 → 有更新出右下角徽章
  (data-update-badge, ✕ 本次忽略) → 点开确认窗 (当前→新版本号/发布日期/更新内容
  pre-wrap) → [立即更新] 浏览器打开 release 页 / [跳过此版本] localStorage
  osu-editor:updateSkip 记忆 (自动检测不再提示同版) / [暂不] 关窗留徽章。
  关于菜单加「检查更新」(三语) → manualCheckUpdate(): 手动检查即使跳过也开窗,
  toast 反馈 检查中/已最新/失败。测试钩子 window.__osuUpdateTest(info, manual)。
- 修复 (v346 回归): anchorStamp.ts 9 处中文 warning 改走 tNow i18n (zh-CN 词典
  convert.astamp_warn_* ×10, split.ts 同款惯例); s2t.ts 补 版忽簧捕根由走吞 (S2T_SAME)
  与 约→約 (S2T_TABLE)。
- 验证: verifier/v493 — 纯函数段 (parseSemverTag/isNewer/pickUpdateInfo 边界) + CDP 段
  (__osuUpdateTest 注入假更新走完整 UI: 徽章→确认窗→三按钮→跳过记忆→手动仍开窗)。
  注意: 本机 hosts 把 github.com 指到 127.0.0.1, 真实 API 响应无法本机实测; 需用
  x.y.z 语义版本 tag (如 v0.1.4) 创建 Release 检测才会生效。**（v697 起加入 vNNN 小版本号判断与显示，详见文末 v697；纯 vNNN tag 也可作为小版本号）**
- 回归: v346/v486 修复后全绿; v77/v120/v185/v215/v280/v286 全绿; v209 既有红 (esbuild
  不处理 ?raw 导入)。tsc + vite build 通过。

## v495 — 粘贴同时间取代 + Ctrl 多选穿透重叠 (soulten 三连)
- 需求: ①複製滑條到同個時間 stable 會清掉原本同時間上的滑條 (取代); ②按住 Ctrl 不能
  点选多个滑条 (别在物件上生成滑条点, 没选到互动物件才生); ③滑条点还是会生在
  可互动物件上 (被选中滑条身盖住的圆圈)。
- 改动:
  - store.ts paste() — 粘贴落点时刻集合 pasteTimes, 落点同时间的已有物件清除 (取代,
    同步清其节点选区残留); v115 锁定物件时不删 (锁定契约 = 不可删)。一次 undo 覆盖。
  - EditorCanvas.tsx — hitTest 拆出 hitTestAll (光标下全部可互动物件)。根因: v171
    「命中含已选物件优先返回已选者」让 v413 的插点守卫在重叠区拿到本滑条自己
    (hit.id === so.id → 放行插点), 圆圈被选中滑条身盖住时照样生锚点。
    - singleSliderNodePress Ctrl 插点守卫: hitTestAll 任一其他物件在光标下 → return false
      放行多选; 仅本滑条/纯空白才插点 (v326 空白插点、v439 本滑条身插点均保留)。
    - objectPress Ctrl 切换: 光标下有未选中物件时优先切未选者 (加选) — 否则重叠区
      Ctrl+点会切到已选的本滑条把它减选, 多选加不上。
- 验证: verifier/v495 — 源码断言 ×6 + CDP (A 粘贴取代: 同刻原物件清除/副本选中;
  B 重叠圆圈上不插点且加选成功; C 纯空白插点回归)。
- 适配: v413 源码针串 (守卫已改 hitTestAll 形式), CDP 用例全绿。
- 回归: v102/v357/v413/v490 全绿。既有红: v380 两处 (间距输入框 undo/redo, 干净 HEAD
  上同样失败, 与本次无关, 待后续排期); v209 (esbuild 不处理 ?raw)。tsc + vite build 通过。

## v496 — 时间轴 Ctrl+点击多选不再误插锚点 (soulten 实测未修复的真正场景)
- 根因: v495 修的是游玩区画布内; 用户实际场景在**上方物件时间轴**。Timelines
  onMouseDown 第一行即锚点穿透 (store.playfieldAnchorPress, v360/v404), 穿透链
  singleSliderNodePress 带 Ctrl 走 v326「空白即插点」— 时间轴带映射到游玩区坐标通常
  是空白, 于是给选中滑条插了锚点, 且穿透返回 true 吞掉事件, 时间轴 toggleSelect 没跑。
- 改动: singleSliderNodePress 加 opts.allowBlankInsert; playfieldAnchorPress (可交互 UI
  穿透) 传 false — UI 上 Ctrl+点击不生锚点, 还给 UI 多选; 锚点手柄上的 Ctrl 拖拽/切红
  (v118) 仍穿透。画布 onMouseDown 与四侧不可交互 UI (playfieldNodePress) 空白插点不变。
- 验证: verifier/v496 — 源码断言 ×4 + CDP (A 时间轴 Ctrl+点物件: 不插点且多选成功;
  B 游玩区 Ctrl+点空白仍插点)。注意布局/客户端坐标换算要乘 uiZoom (v217)。
- 适配 (陈旧针串): v404 (singleSliderNodePress 新签名), v413 (ctrl 分支前置 v496 守卫)。
- 回归: v360/v378/v404/v411/v413/v459/v463/v479/v495 全绿。tsc + vite build 通过。

## v497 — 还原 v495 的「Ctrl 重叠穿透」误改
- 背景: v495 三项改动中「Ctrl 重叠穿透」(hitTestAll 拆分 + 插点守卫升级 + objectPress
  Ctrl 优先加选未选中物件) 系对需求理解错误, 用户要求还原; ①粘贴同时间取代保留,
  v496 时间轴穿透禁空白插点保留。
- 还原内容 (EditorCanvas.tsx):
  - hitTestAll 移除, hitTest 恢复单函数 (v171 已选优先语义不变);
  - singleSliderNodePress Ctrl 插点守卫恢复 hitTest 顶层命中判定 (v413/v439: 顶层命中
    其他物件 → 放行多选; 命中本滑条身 — 含盖住其他物件 — 继续插点); v496 的
    allowBlankInsert 前置守卫不动;
  - objectPress 恢复顶层命中直接 toggleSelect。
- 适配: verifier/v495 改为只断言粘贴取代 + 还原后语义回归 (B': 重叠区 Ctrl+点 = 插锚点
  不多选); verifier/v413 针串还原 hitObj 形式 (放宽 v496 前置守卫)。
- 回归: v102/v357/v404/v413/v490/v495/v496 全绿。tsc + vite build 通过。

## v498 — 自动 BPM 检测 (恒速优先: worker 后台分析 + BPM/offset 对话框)
- 功能: Timing 页「检测 BPM」按钮 → `bpmDetectWorker.ts` 后台分析整曲音频 (不卡 UI)
  → `BpmDetectDialog` 直接显示恒速 BPM + offset (可编辑, 用户要求不做多层波形/频谱预览)
  → 「应用」写入单条红线 (已有红线二次确认; `store.applyDetectedTiming` 一次 pushUndo,
  绿线保留, 新红线字段克隆同时刻生效点)。
- DSP (`src/osu/bpmDetect.ts`, 纯 TS 无依赖, fft 复用; essentia.js AGPL 排除):
  混单声道降采样 11025Hz → STFT(win 512/hop 64≈5.8ms) log 幅度谱通量 onset 包络 →
  双尺度窗 (4s+1.6s) comb-ACF 候选 + 贪心跟踪网格分 (拍点强度一致性 cv 罚 + 未解释峰罚,
  裁决 T/2T/1.5T 歧义) → Viterbi 跨窗 tempo 曲线 (adj² 发射 + 全局先验弱拉力 + 每窗注入
  先验候选, 稀疏/段首弱证据不再乱锁) → DP 节拍跟踪 (逐帧周期) → 抛物线亚帧精修 →
  中值 3 滤波游程分段 (连续 2 离群才切, 单拍抖动不碎段) + 相邻段合并 LSQ。
  tempo 范围 60~440, 曲线贴底 ≥3% 时第二遍 45~440 (渐慢段)。
- 恒速提炼 `extractConstantTempo` (用户规则): 节拍数最多段为主段; 其余碎段的 onset 若能
  落主网格 **1/8 或 1/6 节拍细分** (≤15ms 比例 ≥90%) 即视为同 BPM 合并 — breakdown 的
  半程/三连音节奏不拆新红线。周期/相位直接取主段 (跨段全局重拟合会把段间相位差学成
  周期误差, 实测 220→220.1 毁掉后半首, 已弃用); offset = 首个被解释节拍最近格点。
- 编码延迟: ffmpeg 将 Xing/Info/VBRI 头帧解码为一帧静音 (~26ms), stable(BASS/mpg123)
  跳过该帧 → 验证器按文件头补偿 25ms (无头帧不补); app 内 detectBpm 直接吃
  decodeAudioData 结果, 与播放同一条解码路径, 无需额外补偿。
- 验收 (用户口径): 恒速时比对红线 1/2 节拍细分时间点, ≥99% 落在 ±15ms 内即通过;
  **检出 BPM 翻倍/减半时网格天然兼容, 也算通过**。
  - 合成 (verifier/v498/tests.ts): 恒速 128 / 160 均 100%; 恒速+半程 breakdown
    (1/8 合并) 100%; 变速 20 段 77.9% (回归监控, 非验收线)。
  - 真实谱面 (real.ts, 本地 F:\Backup fixture, **音频/谱面文件不入库**):
    Drop it! Yoko! 100% (640/640, 检出 281.6=2×140.8);
    09 Turupeta 100% (960/960, 检出 360=2×180);
    Carnival 恒速区 0~187s 100% (1358/1358)。
  - Carnival 全曲 67.2%: 187~226s 为逐拍人工对轴 ritardando, 且 225693 红线相位重置
    (225693−1961 非 272.727 整数倍) — 这两处本来就需要多条红线, 单红线覆盖不了;
    对话框会以「疑似变速段」提示, 由用户手动处理。
- 已知边界: 无节拍前奏/逐拍人工对轴/极端短段变速不准; 老谱面若 mapper 自身 offset 有
  偏差 (实测 OTN +30ms、ECHO +55ms), 检出 offset 以音频为准, 可在对话框手调。
- CDP 冒烟: 页面内合成 128BPM 点击轨 (自生成音频, 不入库) → Timing 页开检测 →
  对话框 BPM+offset 网格覆盖 ≥99% → 应用替换为单红线 → undo 还原。
- i18n: timing.detect_bpm / timing.bpmdetect_*; s2t 补字 尚疑似(SAME) 适余(TABLE)。
- 回归: v346 全绿。tsc + vite build 通过。

## v499 — 变速/恒速高概率区分 (恒速歌不再误报疑似变速段)
- 问题: v498 对话框按原始分段数提示「疑似变速」, 恒速歌碎段很多 (Yoko 62 段、
  Turupeta 111 段) 导致几乎每次都误报。
- 判定 (`extractConstantTempo` 重写, 不再用碎段数):
  1. **逐拍解释**: 每个 onset 能落在主网格 **1/8 或 1/6 节拍细分** (容差
     min(15ms, P/24)) 即视为同 BPM — 用户规则, 没有明显节拍的段落 (半程/三连音/
     稀疏 breakdown) 也按此豁免;
  2. **逐段复核**: 段内 onset 在**最佳相位**下 <90% 合网格 (同周期族相位平移段豁免)
     + ≥8 拍 + 周期与主 BPM 差 >2% + 间隔 CV<0.1, 才列入候选;
  3. **trackScore 证据复核**: 候选段主周期在 onset 包络上的支撑 ≥0.7×局部新周期
     → 不报 (稠密 16/32 分音符段跟踪锁到伪周期时, 主周期通量分依然很高);
  4. **8s 滑窗补逐拍连续变速 (ritardando 型)**: 窗内未解释 onset ≥50% + 间隔中位数
     与主周期差 >2% + 同一证据复核才报; 同 BPM 相位重置段中位数≈P, 不误报。
- 结果: 合成恒速/半程 breakdown/大抖动/同 BPM 相位重置均 0 误报; 20 段变速报 4 段;
  真实恒速歌 Yoko、Turupeta 均 **0 误报** (原碎段 62/111 段不再触发提示)。
- 局限 (实测记录): Carnival 逐拍 ritardando 未报 — 跟拍本身在该段仍输出≈主周期拍点,
  属检测局限而非判定局限; tempoCurve 偏离度也不能区分 (Turupeta >10% 偏离时长 9.7%
  vs Carnival 11.8%, 无阈值可分), 未采用。真变速检出义务由合成用例 ⑤ 保证。
- 验证: verifier/v499 (合成+真实谱面+源码契约) 全绿; v498 全量回归 (含 CDP) 全绿。
  tsc + vite build 通过。

## v500 — BPM 检测: 容差 ms 可选 + 恒速/变速两种模式
- 容差 (ms): `extractConstantTempo(result, quantize, tolMs)` 第三参; UI 调容差后本地重算
  (音频分析只跑一次)。`tol = tolMs × min(1, P/360)` — 与旧版 min(15, P/24) 默认行为完全
  一致 (高 BPM 网格密, 容差必须随周期缩小, 否则随机 onset 全被"解释"), 调大调小线性生效。
- 模式: 恒速(假设歌曲恒速) = 单 BPM+offset 单红线 (v498 流程); 变速(假设歌曲变速) =
  全部检出段列表 (时间+BPM), 可点 × 删误检段, 应用经 `applyDetectedTiming(points[])`
  一次 pushUndo 写入多条红线 (已有红线同样二次确认)。
- 验证: v500 纯函数 (默认容差与旧版逐字节一致 / 3ms vs 30ms 覆盖率 22.1%→100% /
  判定回归) + CDP (容差可调 30ms; 双 tempo 轨变速段列表 ≥2 段, 删一段后应用红线数
  与列表一致, undo 还原)。v498/v499 回归全绿 (v499 对话框针串随 v500 结构更新)。
- i18n: timing.bpmdetect_mode_constant / mode_variable / tolerance / segments;
  s2t 补 假 (SAME)。

## v501 — 恒速不被误判为变速 (合并后红线列 + 共享周期全局精修)
- 用户问题: 恒速歌在变速模式列出近百条碎红线 (Nare 97 条), 疑为分辨率不足。
  实测 hop 5.8ms 并非主因 — 是精修抖动 (Nare 间隔 sd 9.4ms≈4.5%) 把游程切碎,
  以及主段 BPM 量化误差 (127.9 vs 128) 在全曲累积成网格漂移。
- 方案 (不改检测分辨率, 改输出与精修):
  1. **合并后红线列 `ConstantTempoResult.lines`** = 主恒速线 + 疑似真变速段线
     (相邻周期差 <3% 的疑似段先并段), 变速模式列表/应用都用 lines 而不是原始
     碎段; 恒速歌 → 只有一条主线 (Yoko/Turupeta lines=1), 不再列出碎段。
  2. **共享周期 + 逐段相位 全局精修**: 周期取全段 L1 残差最小候选 (±0.4%),
     段间相位重置不再被 LSQ 学成周期误差 (v498 曾 220→220.1); 主段 BPM 量化
     误差不再全曲漂移 (④ breakdown 从 47% 恢复到 100%)。
  3. 分段算法保留 v500 游程法 (DP 变点检测实测真变速网格 77.9%→63%, 已弃用)。
- Nare 特别说明 (不是误报): outro ~208s 起独立 ACF 显示 345ms/173.7BPM,
  主区 412ms/145.6BPM — 该曲 outro 确实变速 (+20%), 谱面单红线是 mapper 简化。
  合并后 lines = 主线 290 + outro 347.2 共 2 条, 属正确检出。
- 验证: v501 纯函数 (恒速/breakdown 单线; 变速多线且 < 原始碎段) + 真实谱面
  (Yoko/Turupeta 单线, Nare ≤3 线) + v500 CDP (变速模式删段应用) 全绿;
  v498/v499/v500 回归全绿。tsc + vite build 通过。

## v502 — 立体声分声道独立检测选最优 (Carnival 主区 220 修复)
- 用户反馈: Carnival 主区 220, 却检出 97.8。逐层排查 (app 导出 PCM 在 node 同为 220,
  worker 却 97.8) 定位为**右声道内容差异** — ffmpeg 右声道单独检测也是 97.7,
  左右混合后伪周期压过主 tempo; 不是 decodeAudioData/重采样/编码延迟问题。
- 方案: `detectBpm` 拆出 `detectBpmMono`; 立体声时每声道独立跑完整管线, 以
  `constant.coverage × result.beats.length` 选最优声道返回 (左 128 右 90 / 右静音 /
  双同轨用例齐全)。单声道路径不变; 立体声耗时约 2× (worker 内, 进度按声道合并)。
- 验证: v502 纯函数 + 真实谱面 (Carnival 48kHz 立体声检出 220, 恒速区网格 100%)
  + app CDP 复测 (decodeAudioData 加载 Carnival, 对话框 220.000 / 覆盖 94%) 全绿;
  v498/v499/v500/v501 回归全绿。tsc + vite build 通过。
- 验证器基建修正 (v502 期间发现): v498/v500 CDP 注入合成音频前需等初始谱面音频解码
  完成, 否则初始 setAudio 的异步解码会覆盖注入轨 (实测被 Carnival 覆盖, 检出 220 而非
  合成 128); v500 undo 断言改为对照 before (用户最近打开谱面红线数不是恒 1)。

## v503 — 多层波形/频谱预览 + 短段误报过滤 + 变速检测调研记录
- 预览 (`BpmPreview.tsx`): 多层连续时间行 (下一行接续上一行, 滚轮每行 5~60s 缩放),
  复用 `drawWave`/`drawSpectro` (波形/频谱可切换); 叠加检出红线 (红竖线+BPM)、
  当前线节拍白刻度、已有红线 (灰, 供对比)、播放位置 (青), 点击定位播放头。
  恒速模式预览当前编辑的 BPM/offset, 变速模式预览删段后的 lines。
- 短段误报过滤: 疑似变速段需 ≥4s 或 ≥16 拍, 前奏/稀疏短段不再产生开头误报红线
  (Carnival 开头 549ms 处 182.6 这类)。合成用例: 开头短异速段不报, 长真变速段仍报。
- 变速检测调研 (Carnival ritardando 187~226s, 红线逐拍 200→52.5→220):
  该区红线时刻附近确有真实 onset (非 mapper 特效), 但节拍跟踪在装饰音密集处
  无法稳定区分拍点/装饰音。已试: 逐拍惩罚 β (无效)、宽窗 DP (无效)、自适应历史周期
  (无效)、onset 贪婪插线 (级联误插)、DP 全局红线放置 (开头误锚级联)、连续 N 个不对齐
  才插线 (只能改善到 ~40%)、直接以 tempoCurve 出红线 (曲线在该区形状错误)。
  结论: 该区暂不能可靠自动检出, 请用预览人工核对修正; 稳态段 (30~95s) 仍 100%。
- 验证: v503 纯函数 + 真实谱面 + CDP (预览画布存在/滚轮缩放变高/频谱切换/点击 seek)
  全绿; v498-v502 回归全绿。tsc + vite build 通过。

## v504 — 变速段过滤改用证据强度 (撤销 v503 的时长过滤)
- 用户指出 ≥4s/≥16 拍不合理: Carnival 真实红线最短仅隔 **136ms** (196682→196818),
  150/200/285/292ms 也常见, 时长过滤会误杀真变速段。已撤销该过滤。
- 改为 **trackScore 绝对支撑阈值 sVar < 0.06 不报**: 安静前奏的伪变速段支撑低
  (Carnival 开头 485@162.5 实测 sVar=0.045), 真变速段支撑高; 与 v499 的相对证据复核
  (sDom ≥ 0.7×sVar 不报) 并列, 不改变其它判定。
- 验证: 安静前奏短异速段不报 / 长真变速段仍报 / Carnival 开头 30s 内无误报线;
  v498-v503 回归全绿。tsc + vite build 通过。

## v505 — 预览改为每层上波形下频谱 + 时间轴同缩放 + 细分与定时标注
- 结构: 每层上面波形 (48px)、下面频谱图 (64px), 后一层接续上一层时间, 覆盖整曲;
  默认每行时长 = 6000/timelineZoom (与上方时间轴一致), 滚轮可再缩放。
- 叠加: 检出红线 (红竖线+BPM)、当前 beatSnap 细分刻度、每 4 拍强线+时间标注
  (每行 ≤3s 时每 1 拍也标注, formatMsTime)、已有红线 (灰, 供对比)、播放位置 (青),
  点击定位播放头。恒速/变速模式分别预览编辑值/删段后 lines。
- 验证: v503 验证器更新为新结构 (每层行高 112 倍数 / 默认 6s 行 / 滚轮变高 / 点击 seek)
  全绿; v498-v504 回归全绿。tsc + vite build 通过。

## v506 — 开头误报红线改拍数占比过滤 + 变速检测现状
- 问题: Carnival 变速模式仍出现开头 549ms@182.6 误报线 (安静前奏伪周期),
  ritardando 未检出 (见 v503 调研记录, 该区暂不能可靠自动检出)。
- 方案: 疑似变速段需 `beats ≥ max(8, 全曲拍数×3%)` — 不足全曲 3% 拍点的短段不报;
  不按时长过滤 (Carnival 真红线最短 136ms 允许)。sVar 阈值保持 0.06, bestFitRatio 0.9。
  曾试 bestFitRatio 降到 0.6: 会把真变速也并掉, 已回退。
- 验证: app 内 Carnival 变速模式只剩 220 主线 (549 误报线消失); v503 真变速 173 仍报;
  v498-v505 回归全绿。tsc + vite build 通过。

## v507 — 预览波形/频谱不显示修复 (离屏分行合成)
- 根因: `drawWave`/`drawSpectro` 内部 `setTransform(1,0,0,1,0,0)` 重置变换,
  把预览分层的 `translate(0, r*rowH)` 与 dpr 缩放全部抹掉, 所有行都画到同一位置,
  用户看不到当前歌曲的波形/频谱。
- 修复: 每层波形/频谱各自在离屏 canvas 绘制 (允许其内部重置变换), 再 `drawImage`
  合成到对应行位置; 叠加红线/刻度/标注的坐标不再受影响。
- 验证: v503 CDP 新增像素断言 (绿像素>50、亮像素>500, 空白预览必失败) 及其它
  预览/回归用例全绿。tsc + vite build 通过。

## v508 — Timing 菜单「测量全曲 timing / 测量当前 bookmark 区间 timing」
- 入口: 顶部 Timing 菜单新增两项 (原「检测 BPM」按钮也保留, 现统一走 store.openBpmDetect)。
  全曲 = 整首分析; bookmark 区间 = 当前播放位置所在书签到下一条书签 (无下一条则到曲尾,
  无书签时弹提示)。App 经 menu-cmd `bpm-detect-song` / `bpm-detect-bookmark` 打开同一
  BpmDetectDialog。
- 区间实现: 按区间裁剪 PCM 送 worker, 检出结果 (beats/segments/constant.lines/
  variableSections) 全部 +startMs 平移回全曲时间轴; `applyDetectedTiming(points, range)`
  只替换区间内红线 (区间外红线/全部绿线不动), 一次 pushUndo 可 undo。
- 验证: v508 CDP — 菜单含两项 → 全曲应用单红线; 两条书签 [5000,12000] 区间内检测
  offset 落在区间内, 应用后区间内 1 根新线、区间外 0 根 (原红线被替换语义正确);
  无书签弹提示。源码断言 (菜单项/App/store/切片) 全过; v498-v507 回归全绿。

## v509 (2026-10-25) — 慢放兜底保时音高 + 无混音 PCM 诊断
- 问题: 用户反馈任何慢放音质都不正确。本次不再用系统回录/MediaRecorder (会混入其它程序声音或经
  Opus 压缩), 新增 `realtime-raw.mjs` 从 `tempoGain` 直接抓未压缩 PCM。0.5×/0.75× 实测均
  `tempoActive=true / rateActive=false / nativeSource=false`; 真实歌曲只本地验证, WAV 不入库。
- 主路径结论: signalsmith 主路径没有降调或明显高频缺失; 48kHz 下真实歌曲频谱与 ffmpeg 同倍率
  参考相符。不同保时音高算法的相位/瞬态不同, 不能仅凭波形相关度判定音质, 也不把该参考当作
  「与 osu! 样本完全一致」的验收。待人工 Audacity 的 osu! 录音可用 `compare.mjs` 对齐比较。
- 确认并修复一个独立 bug: signalsmith 尚未就绪/不可用时, 旧兜底会把 `playbackRate` 直接设在
  BufferSource 上, 导致降调。v509 改为本次先走 `<audio preservesPitch=true>` (含 webkit 前缀),
  引擎就绪后自动接管并暂停 HTML 第二路声音; DT/HT 的变调 sinc/原生兜底语义不变。
- 新增 `htmlAudioActive`: 兜底期间 `positionMs`、播放中 seek、暂停均使用 HTMLAudio 的实际位置,
  不读未启动的 WebAudio 时钟; 自然播完停在曲尾, 切回主路径、换歌、暂停时清理状态。
- 验证: `verifier/v509/check.mjs` 用内存生成的 12s 440Hz WAV (无真实音频依赖), 覆盖 0.5× 兜底
  preservesPitch/无 native source、位置推进、播放中 seek、暂停取回位置、自然播完、signalsmith 自动接管,
  17 项全绿。`npm run build`、v60 (含 DSP)、v295、v382、v385、v447 全绿; v295 的陈旧 500 字符
  匹配上限仅扩到 1200, 产品逻辑未变。
- 工具: `node verifier/v509/realtime-raw.mjs <mapDir> <rate> <seconds> <outWav>`;
  `node verifier/v509/compare.mjs <editor.wav> <osu.wav>` (先约 1.4kHz 粗对齐再精修, lag 输出 ms;
  支持 Audacity 常见 24-bit / float / WAVE_FORMAT_EXTENSIBLE, 已用合成 sine 自比对验证)。
- 用户 Audacity 平铺频谱留档 (50%, 上=编辑器 / 下=stable): 音高、谐波结构、节奏与高频延伸总体一致,
  未见降调或固定低通; 差异主要在瞬态/谐波细部纹理, 指向两种保时音高算法的瞬态/相位/调制噪声差异。
  截图未统一采样起点、增益与轨道高度, 不能据此判定降质或完全一致。仍待两份原始 WAV 做采样对齐、
  增益归一、分频带能量/频谱质心/瞬态衰减对比; soulten 的主路径听感问题不宣称已解决。

## v510 — 对称滑条取消/换选后绑定当前滑条
- 根因: `selected` Set 原地修改, `SymSliderDialog` 的 memo 却以其引用为依赖; 取消或 A→B 后仍计算/应用 A。
- 修复: 提取单选 `selectedId` 作为 memo 依赖, 保留 `historySeq` 和节点签名; 空选区清预览并禁用 Apply。
- 验证: v510 CDP 覆盖 A→空→B→A→B 的 hideIds/坐标/按钮刷新, 拼接 Apply 后 A 保留、B 被替换且结果
  来自 B; 源码断言与 `npm run build` 全绿。

## v511 — Selection Centre 改点集质心 (等边三角形旋转)
- 根因: 旧 `selectionCenter` 取所有点的 AABB 中心; 等边三角形的 AABB 中心不是三角形质心, 120°
  旋转会整体跑位。现改为圆圈位置、滑条头与全部控制点的算术平均; 旋转/缩放/镜像/批量复制的
  Selection Centre 定义一致, 空选区与只选转盘仍无中心。
- 验证: v511 等边三角形质心精确断言、120° 后顶点集合不变、预览回滚/提交一次 undo; v17/v210/v301
  相关回归全绿。v210/v301 测试构建补 `?raw`+ESM 加载, v301 同步 v405 的 sx/sy 与质心数值断言。

## v512 — note/滑条按可见区域命中
- note 命中从 `r*1.1` 收为 `r`, 去掉圈外十余屏幕像素的误选; 滑条头/最终尾圈仍按 `r`, 中段只按
  轨道外缘 `0.8125r`, 白边与外阴影不再算身体。堆叠偏移、可见性与重叠优先规则不变。
- 验证: v512 在 scale=1/1.6 下各 8 组边界真值 (note r±、身体 track±、头尾 0.9r/r+2) 全绿;
  v154 同步新几何断言并通过, `npm run build` 通过。

## v513 — 重叠滑条/离轨锚点的 Ctrl 插点
- 保留 v439/v497 语义: 已选滑条自身轨道与圆圈/另一滑条重叠仍允许插点, 不恢复 hitTestAll 穿透。
  自身轨道改用 v512 同一 `sliderHitAt` 测量。补上物件命中之外的其它滑条离轨控制点检测: 不在自身
  轨道时交还 `unselectedSliderNodePress`, 不再误插; 自身已有锚点与时间轴禁止空白插点不变。
- 验证: v513 覆盖叠圆圈/叠滑条/仅其它物件/其它离轨锚点/自身轨道叠离轨锚点/纯空白六组场景;
  v413/v438/v439/v495/v496 全绿 (旧静态守卫断言适配 v513), `npm run build` 通过。

## v514 — 时间轴滚轮短手势与播放中向后 seek 失效
- 两个根因: ① 不足 120px 的短手势余量会一直攒着, 首次滚动看似无响应; ② 恢复播放后的
  `resumeFloorMs` 未在显式 seek 时清除, 向后重定位会被钳回旧暂停点。
- 修复: 保留连续手势 120px 累积; 静默 90ms 后, 仅整段手势未出刻度时按余量方向补一步, 已出刻度
  不多补。显式 seek/播放 seek/换谱取消旧补步; `seekWhilePlaying` 清防闪回下限。Alt/Ctrl 缩放语义不变。
- 验证: v514 真实计时器覆盖 40+40、40+40+40、160、LINE、反向、显式 seek/新手势; CDP 验证上下
  时间轴 40+40 均只补一格, 恢复播放立即向后滚不被钳回。v193/v251/v261 与 `npm run build` 全绿。

## v515 — 放置/预览可吸附到选中参考滑条尾
- 根因: `objectSnapPoints` 本就含滑条尾, 但 `snapPlacement`/`snapSliderCtrlPoint` 沿用了拖拽防自锁的
  选中物件过滤; 用户选中参考滑条再放置时, 其头/尾都被排除, 看似没有尾点吸附。
- 修复: 放置、圆圈/滑条预览与控制点不再排除选中参考物件; 实际拖拽移动仍排除选中物件防自锁,
  `objectSnapEnabled` 总开关与网格/几何辅助优先级不变。
- 验证: v515 CDP 覆盖选中参考滑条时圆圈预览、实际落盘、滑条控制点均吸附到尾点, 总开关关闭不吸;
  v55/v207/v235 全绿 (v55 import 断言兼容 v512 新增 sliderTailPoint), `npm run build` 通过。

## v516 — 多选滑条锚点的旋转窗口也改质心
- 用户复核指出旋转窗口仍是包围盒中心: v511 已修物件选区, 但节点模式的 `nodeBackupCenter` 与快捷键
  `applyNodeTransform` 是另一套 AABB 实现。两处均改为选中锚点坐标算术平均, 节点提示与注释同步。
- 验证: v516 直接旋转/预览/提交/undo 全绿; 真实 Rotate 窗口选中 3 个锚点输入 120°, 预览与应用后
  等边三角形顶点集合均不变且一次 undo。v304/v360 相关回归通过, `npm run build` 通过。

## v517 — 红绿线显式 NaN BPM/SV
- 输入: `DraftNum`/`PreciseInput` 增加仅限 BPM/SV 的 `allowNaN` opt-in (文本框), 显式 `NaN` token
  才写 `beatLength=NaN`; 空串不提交, 普通数值框不变。弹窗、Timing 行内和批量 SV 都去掉 `v || 默认值` 的
  NaN 吞并, 滚轮/拖动可从 NaN 回到数值。
- 数据: `.osu` 保存/读回保留 NaN; 深拷贝改 `structuredClone`, undo/redo/剪贴板不再变 null; 脏指纹用
  非有限数标记编码。`fmtTpPrec/fmtBpm/fmtSv` 显示 NaN, 不伪装成 0。
- 安全: `beatTicks`、底部全局时间轴、节拍器遇非有限/非正拍长直接跳过该红线段, 避免无界循环/10 万条
  NaN 拍点。其它运行时语义不在本次需求中改写。
- 验证: v517 纯函数 (.osu 往返/显示/拍点/脏指纹) + CDP (弹窗、行内、批量、undo/redo、NaN 渲染存活)
  全绿; v53/v63/v70/v140/v156/v157/v158/v344/v372/v375 全绿 (v63 测试构建补 `?raw` 加载), `npm run build` 通过。

## v518 — 上方时间轴按实际显示像素选中
- 根因: `stackGeomOf` 对非堆叠返回 undefined, 头/尾/repeat 命中退化为 x-only 整行竖条, 点击圆外空白也
  可选/右键误删。现所有物件都按实际 y/rad 做二维命中, 并去掉 `rad+3` 额外容差; 拖尾与头距裁决同口径。
- 零宽 Shift+单击不再是框选: `mq.moved` 才更新时间区间选区, 不再凭物件时长误加选。
- 验证: v518 纯函数覆盖非堆叠/堆叠头尾/repeat/连体条/rad 严格边界; CDP 两档 timelineZoom 下空白不选、
  圆心可选、空白右键不删、Shift 零宽保留原选区。v50/v79/v142/v162/v189/v213/v463/v482 全绿 (拖尾旧用例改点圆心), `npm run build` 通过。

## v519 — 批量插入子滑条窗口内编辑
- 每条规则显示可编辑子滑条, 默认 L 型两点 64px 短直线; 旧空模板自动迁移。捕获选中滑条只覆盖窗口快照,
  移除 srcId 活链接, 源滑条后续修改不再影响模板。
- 新增局部模板画布与 scratch Beatmap, 支持锚点增删/拖动、红/白点、点选/框选、整组移动、旋转缩放镜像、
  反转和曲线类型; 局部选区/undo 与主谱面隔离, 键盘及 Electron 原生菜单几何命令路由到活动模板。
- 验证: v519 纯函数 17 项 + CDP (默认显示、拖点、Ctrl 加点、右键删除、局部 undo、捕获不联动、曲线切换、
  应用/undo) 全绿; v486/v488/v489/v493 回归全绿, `npm run build` 通过。

## v520 — 捕获按钮与可调整子滑条编辑区
- 捕获按钮始终显示「捕获选中滑条」动作文案, 当前曲线/锚点数作为后缀, 不再只显示 `L/2` 状态标签。
- 子滑条画布右缘/下缘/右下角可拖拽调整尺寸, 浮窗同步变宽/变高; 各规则独立保存本次开窗的画布高度,
  ResizeObserver 重新适配显示与命中坐标。
- 验证: v520 CDP 覆盖按钮文案、右缘加宽、下缘加高、角手柄双向缩放及缩放后继续编辑; v519/v486/v488/v489
  相关回归通过, `npm run build` 通过。

## v521 — 参考 lazer 新建谱面
- 参考 `osu.Game/Screens/Edit/Editor.cs` 与 `BeatmapManager.CreateNew`: 文件菜单/Ctrl+N 创建空谱面并进入
  Song Setup, 不强制先选音频。空 metadata/物件、PreviewTime=-1、全难度 5, 另补 60 BPM 4/4 默认红线便于作图。
- 新建前复用未保存保护; `store.load(initialDirty)` 使新谱面首次保存前始终提示, 确认废弃后的重入同样进入
  Song Setup。Electron 保存到独立 `New Beatmap-<timestamp>/New Beatmap.osu`, 无服务器目录时沿用下载兜底。
- 验证: v521 纯函数 11 项 + CDP (旧谱面保护、空谱面默认值、独立来源、首次保存 stub 清脏) 全绿;
  v77/v120 等文件菜单与未保存相关回归适配后复跑, `npm run build` 通过。

## v522 — Timing 多选批量修改弹窗
- 红/绿线多选栏改为「批量修改」按钮 + 独立 DraggableDialog, 不再在页面上铺开内联字段。
- 开窗冻结选区, 绿线支持 SV/音效集/序号/音量/kiai, 红线支持 BPM/拍号/音效集/序号/音量/kiai/省略小节线;
  应用一次 undo 写入全部选中线, 取消不改值, BPM/SV 保留 NaN。
- 验证: v522 CDP 覆盖绿线应用/取消、红线 BPM/拍号/音效应用及一次 undo; v157/v372/v375/v517 相关回归,
  `npm run build` 通过。

## v523 — 子滑条长拖动选区与单规则折叠
- 根因: 连续编辑时旧父组件回显晚于下一帧, 单值 `lastEmittedRef` 把它误判为外部捕获替换, 清空选区/undo 并
  终止拖拽。改为 WeakSet 记录全部本编辑器模板引用, 任意帧回显均不重置, 捕获的新对象仍正常重置。
- 每条规则可按 uid 折叠, 标题保留优先级/捕获/删除; 配置区仅 hidden 不卸载, 保留模板选区和编辑状态。
- 验证: v523 CDP 连续 40 次 mousemove 后锚点选区仍保留, undo/redo 正常; 折叠隐藏但画布未卸载, 展开后可继续
  编辑。v519/v520/v486/v488/v489 相关回归, `npm run build` 通过。

## v524 — 自定义控件布局第一阶段
- 永久控件注册表 + 稀疏 override, 支持位置/尺寸、lucide 图标、分语言文本、visible/enabled; localStorage 持久化,
  Zod 校验、JSON 合并/替换导入、导出、导入前备份/恢复及非法输入回滚。
- 新增可视化布局编辑器: 搜索/选中控件、拖动、右/下/角缩放、属性框、单项/全部重置, 屏蔽后可从列表恢复。
  DOM 适配器 clone 原元素保留 flex/grid, UiText 独立订阅避免父组件旧文本, UiIcon 支持 lucide 白名单/资源引用。
- 首批接入页签、左栏工具、上时间轴加红/绿线、底部播放; 顶栏「自定义布局」入口, 文件选择导入/Blob 下载导出。
- 验证: v524 纯函数 19 项 + CDP 真实拖动/文本/图标/屏蔽/禁用/恢复/持久化全绿; TypeScript/新增模块 ESLint/
  `npm run build` 通过。后续阶段继续覆盖弹窗、菜单、Canvas 与自定义图标资源。

## v525 — 独立窗口布局配置
- 所有 DraggableDialog 按永久 `dialog.<testid>` 注册并订阅配置; 窗口拖动结束保存 x/y, 外部导入/属性修改实时应用。
- 宽度/高度覆盖与八向缩放手柄接入同一配置, 保留 dialogFit、顶栏避让、内容滚动; 隐藏和 inert 禁用同样生效。
- 修复窗口根节点带 data-ui-id 后布局编辑器误拦自身关闭按钮的问题, 编辑器根标记 data-ui-editor 豁免。
- 验证: v525 真实鼠标拖动/右缘加宽/配置落盘/关闭重开保持全绿; v524/v249/v478/v520 回归通过,
  `npm run build` 通过。

## v526 — 菜单布局与文本配置
- 菜单模板序列化携带跨语言/状态重建稳定的结构路径 uiId; MenuBar 挂载时动态注册全部菜单控件, 复用
  UiControl/UiText 支持位置/尺寸/图标/文本/visible/enabled。
- 渲染端经 ui-menu-overrides 把当前语言文本及显示/启用状态发给主进程, 原生菜单与自绘菜单同步。
- 验证: v526 CDP 文本修改、隐藏/恢复、禁用/恢复和 localStorage 持久化全绿; v525/v524/v280/v286/v346/v493
  相关回归, `npm run build` 通过。

## v527 — Canvas 与自绘区域布局适配
- 注册上时间轴 Canvas、下时间轴面板和游玩区 Canvas; 布局变化主动失效 zoomRect 缓存, 不再等 2s TTL。
- 上/下时间轴高度进入游玩区预留计算, 保持渲染/命中同一视图变换; Canvas 尺寸配置随其它控件导入导出。
- 验证: v527 CDP 高度覆盖、游玩区位移、调整后真实点击命中及 localStorage 持久化全绿; v526/v525/v524 等
  相关回归, `npm run build` 通过。

## v528 — 自定义图标资源
- 布局编辑器支持上传 PNG/WebP, 按内容哈希写入 assets 并以 asset 引用绑定控件; 不支持 SVG/外部 URL,
  单资源限制 700KB, 非法资源不修改当前配置。
- 自定义图标随 localStorage 与 JSON 导入导出携带, 重置配置时一并清除。
- 验证: v528 纯函数 8 项 + CDP 实际上传 PNG/控件显示/持久化全绿; `npm run build` 通过。

## v529 — 顶栏与播放倍率控件覆盖
- 顶栏音量、快捷键、显示设置、自定义布局、重载和语言图标接入永久控件 ID, 支持文本/图标/屏蔽/禁用配置。
- 底部跳转时间、测试游玩与 25/50/75/100% 倍率按钮接入同一布局系统; 动态时间等业务值不覆盖。
- 验证: v529 源码契约 + CDP 顶栏文本/图标、倍率屏蔽恢复及 localStorage 持久化全绿; `npm run build` 通过。

## v530 — 左右侧栏与 Inspector 控件覆盖
- 左右栏容器、文件/工具/吸附/网格/历史控件和 Inspector 字段/变换/转换/生成按钮接入永久 ID;
  条件渲染项同样保留注册, 可从控件列表预先配置。
- 自定义 Btn 禁用现会传递真实 disabled, 非原生容器以 pointerEvents 兜底; UiText 支持 JSX 片段与动态计数模板。
- 验证: v530 源码契约 + CDP 左栏文本/图标、Inspector 禁用恢复、输入框屏蔽恢复及持久化全绿;
  `npm run build` 通过。

## v531 — Song Setup 与 Timing 页面覆盖
- Setup 四个分区及全部文本/数值/勾选项、SV 补偿确认按钮接入稳定 ID, 标签文本也可分语言覆盖。
- Timing 面板、难度字段、加线/测速/过滤/批量按钮接入; 动态行使用一组同类模板 ID, 一次配置应用到所有行。
- 验证: v531 CDP Setup 标签文本/输入框屏蔽恢复、Timing 按钮文本及持久化全绿; v157/v372/v375/v480/v517
  回归通过, `npm run build` 通过。

## v532 — 动态弹窗作用域与共享输入
- 新增 UiScope/UiAutoControl, 弹窗内控件使用 `dialog.<窗口>.<控件>` 永久 ID; 所有 DraggableDialog 标题、关闭按钮
  及 64 处 DraftNum/ClickPct 共享输入接入位置/尺寸/文本/图标/visible/enabled。
- 导入时保留尚未挂载的 `dialog.*` 配置, 后续开窗注册即生效且重启/导出仍保留; 真正废弃的未知 ID 仍丢弃。
- 验证: v532 纯函数 3 项 + CDP 标题文本、关闭图标、动态 DraftNum 屏蔽恢复及持久化全绿;
  v524/v525/v530/v531 回归通过, `npm run build` 通过。

## v533 — 转换弹窗业务控件覆盖
- 多边形、转连打、等分、对称、批量复制和弹簧插入窗口的应用/取消、单选/勾选/下拉全部接入;
  新增 DialogButton 共享适配器, 保留原 data-conv 和业务行为。
- 弹簧规则及子滑条 Canvas/曲线下拉按规则 UID 生成 ID, 删除前序规则后配置不错位; 折叠/删除图标同样可配置。
- 验证: v533 CDP 应用按钮文本、New Combo 屏蔽恢复及持久化全绿; v532/v523/v520 回归适配后通过,
  `npm run build` 通过。

## v534 — 设置与 Pattern 面板覆盖
- 显示设置全部开关/下拉/亮度滑条、音量标签与滑条、辅助线开关/距离/范围均接入作用域 ID。
- 快捷键面板的改绑/追加/删除/重置按动作和绑定下标注册; Pattern 收藏、对齐、分组、卡片重命名/删除/
  缩略图均接入, 动态卡片使用持久化 pattern ID。
- 验证: v534 CDP 显示开关屏蔽恢复、快捷键重置文本及持久化全绿; v533/v286/v478 回归通过,
  `npm run build` 通过。

## v535 — Timing、变换与 BPM 弹窗覆盖
- Timing 单线/批量窗口的下拉、效果、应用/取消/删除接入; 变换窗口的滑条、原点/方向、轴向、锁定及
  应用按钮均支持布局/文本/图标配置。
- BPM 检测模式、检测段删除、预览开关、应用/取消与多层波形 Canvas 接入; 检测段以时间生成稳定 ID。
- 验证: v535 CDP Timing 应用文本、下拉屏蔽恢复及持久化全绿; v517/v522/v516 回归通过,
  `npm run build` 通过。

## v536 — 提示框、向导与全局覆盖层
- 未保存/更新提示、首次设置与语言向导使用独立全局 ID; 标题/图标、面板及全部操作按钮均可配置。
- TestPlay Canvas、Mod、退出/跳过/提示以及 FPS、保存横条接入同一系统; 动态 Mod/语言使用稳定枚举 ID。
- 验证: v536 CDP 更新徽章文本、忽略图标及持久化全绿; v493/v535 回归通过, `npm run build` 通过。

## v537 — 曲库、皮肤、时间轴与布局编辑器自身
- 曲库面板、目录/扫描/搜索/排序/列表/动态行模板/详情/打开全部接入; 两种皮肤面板及皮肤行模板同样覆盖。
- 时间轴波形/层级/关闭/缩放、底部 Canvas、时间输入/倍率组/选区信息, 以及整体时间平移弹窗均接入。
- 布局编辑器自身的搜索、列表项、属性、图标上传、文本、导入导出、备份/重置也纳入作用域配置。
- 修复布局编辑器列表把自身派生项再次注册所导致的无限增长; 动态注册通知合批到整批 effect 后。
- 验证: v537 CDP 编辑器打开/控件选择、时间轴缩放图标及持久化全绿; 曲库采用源码审计, 不在验证器中
  打开真实 Songs 目录。v524–v537 全部布局阶段回归通过, `npm run build`/TypeScript/`git diff --check` 通过。

## v538 — 布局撤销与多选批量宽高
- 布局历史独立于谱面: 控件修改、重置、图标资源、导入/备份恢复均支持 undo/redo, 快照包含自定义资源;
  连续拖动/缩放和图标上传合并为一个历史项, 无效重复修改不入栈。
- Ctrl/Cmd+点击列表或画布控件可多选; 宽度/高度一次写入全部选中项并只产生一个历史项。
- Ctrl+Z/Ctrl+Y(及 Ctrl+Shift+Z)、Electron 原生菜单均路由到布局历史; 文本框保留原生文本撤销。
- 验证: v538 纯函数 14 项 + CDP 多选/批量宽高/撤销/重做/持久化全绿; v537/v525/v524/v346 回归通过,
  `npm run build`、相关 ESLint 与 `git diff --check` 通过。

## v539 — 控件树、按钮文本与布局方式
- 控件列表按永久 ID 的 `.` 层级显示为可折叠树; 搜索保留命中项及祖先, 多选/屏蔽/动态注册保持可用。
- 按钮在 ID 末段后显示当前实际文本 (含文本覆盖), 超长文本 truncate 省略, title 保留完整 ID/文本。
- 属性区支持 flow(原 flex/grid)/absolute 切换; absolute 可编辑 x/y, flow 保留 offset; 配置复用现有 schema、
  导入导出和 v538 撤销历史。
- 验证: v539 纯函数 5 项 + CDP 树折叠/按钮文本/省略/absolute 坐标/flow 撤销重做全绿;
  v538/v537/v524 回归通过, 构建与静态检查通过。

## v540 — BPM 检测研究: 单一主 BPM 与独立局部变速证据
- 新增研究模块 `verifier/research/bpmResearch.ts` (未接 UI): 旧全局周期结果 → 显式 60–240 BPM 倍程归一
  → 受限 offset 相位重选 → 4s/1s 局部 ACF → 连续 3 窗且相邻 BPM 差 ≤10% 的变速证据。
- 严格验收不再把倍速网格相容当 BPM 数值正确; 20 个合成场景 (非整数/offbeat/噪声/持续音/
  抖动/缺拍/breakdown/相位重置/阶跃/渐变) + 4 首 Web Audio 真实 fixture 全绿。
- 真实主 BPM: Yoko 140.8 / Turupeta 180 (均不误报), Nare 145 + outro 173.713 证据,
  Carnival 220 + 变速证据; 主恒速区按各 MP3 fixture 时间基准补偿后网格均 100%。
- 局限: evidence 不是精确红线, 高 BPM 拍号不可由等强 click 唯一恢复, 25ms 仅为特定 Xing fixture
  补偿且未接应用; 需冻结阈值后在独立歌曲集复核。完整猜想/失败验证见 `verifier/v540/RESEARCH.md`。
- 验证: `node verifier/v540/check.mjs` 全绿, `npx tsc -b` 通过。

## v575 — exe 曲库批量索引与中途续扫
- 新增 `/api/local-fs/tree` 与 `/api/local-fs/read-batch`: 一次递归 manifest 返回 .osu 路径/size/mtime,
  每批最多 16 个文件; 全部异步, 保留根目录防护, 跳过目录 symlink。
- exe 不再逐目录/逐文件发数万次 HTTP; manifest 立即生成骨架和目录句柄, 缓存按 size+mtime 复用,
  仅新增/变更文件分批读取并复用 `parseIndexEntry`。
- 会话缓存增加完成标记: 完整缓存重开零扫描; 中途关闭保留骨架/进度, 重开保留视图并后台续扫。
- 验证: v575 纯函数/临时曲库端点测试全绿, 不读取真实 Songs; v469/v323/v297/v299/v128 回归通过,
  `npm run build`、相关 ESLint 与 `git diff --check` 通过。真实完整曲库耗时需 exe 实测复核。

## v576 — 大曲库分页渐进索引与首屏解阻
- 真实 exe 曲库含 12831 个顶层目录; v575 的完整递归 `/tree` 长时间不返回, 首屏始终为 0。
- 新增 `/api/local-fs/tree-page`, 每次最多处理 256 个顶层目录; 每页立即追加文件名骨架,
  保持原有顶层目录扫描语义, 不再等待全曲库清单。
- IDB 索引缓存与清单并行读取; 即使 IDB 挂起也不阻塞骨架, 清单完成后最多再等 2 秒即按无缓存继续。
- 真实 exe 实测: 首页 76ms 返回 979 个难度; 51 页共 53824 个难度, 清单枚举总计 1.44 秒。
- 验证: v576 生成器/源码契约/临时曲库端点全绿; v575/v323/v297/v299/v469/v128 回归、
  `npm run build`、相关 ESLint (仅既有未使用 disable 警告) 与 `git diff --check` 通过。

## v577 — 暂停时短滚轮手势延迟
- 根因候选: deltaY 不足 120px 的设备会先等待 v514 的 90ms 手势结束定时器, 普通 120px 鼠标因此不易复现。
- 补步等待由 90ms 缩至 16ms; 120px 累积、整段手势最多补一步、显式 seek 取消余量等语义均保留。
- 验证: v577 真实计时覆盖正反向、连续小增量与防重复; v514 CDP 上下时间轴/播放 seek 及 v193 回归全绿,
  `npm run build` 通过。用户设备实际手感待复测。

## v578 — 持久索引缓存直接恢复
- v576 虽把清单分页, 但重启后的第二次打开仍会先跑完整分页 reconcile, 真实曲库长时间停在「索引中」。
- exe 自动打开时先读持久索引 (250ms 上限), 有缓存即直接恢复列表/目录句柄并结束, 不再发分页或批读请求;
  手动「重新扫描」与未完成会话续扫仍走完整扫描。
- 真实 Electron + 9423 条持久缓存实测: 首次打开 81ms、第二次打开 77ms, 两次 tree/read-batch 请求均为 0。
- 验证: v578 源码契约、v576/v575/v128 回归及 `npm run build` 通过。
- 后续: v578 的“缓存后结束”会误停后台更新, 已由 v579 取代。

## v579 — 缓存首屏与后台扫描并存
- v578 直接 return 导致旧缓存一直不更新; 改为缓存先显示, 分页清单与变更文件批读继续执行,
  扫描完成后才置完成标记并写回缓存。
- 有缓存时不再逐页 flush/全量重排; 清单完成后同 key 保留旧元数据, 新文件以骨架加入, 删除项自然剔除。
- 真实 Electron 观察到缓存列表可用后 tree-page/read-batch 持续请求, 不再停在旧列表; v579/v578/v576/v128
  回归及 `npm run build` 通过。

## v580 — 合并滑条按实际尾裁剪
- 原合并把源滑条末锚点之前的完整控制路径全部拼入, `pixelLength` 已截断的尾部之后仍影响新形状。
- 新增 actualSliderSegments: 先转贝塞尔, 再按 pixelLength 对应的弧长用 de Casteljau 剖分;
  只拼实际滑条身, 保持曲线形状, 每条源滑条独立截尾; length 缺失仍保留完整路径。
- 验证: v580 覆盖直线、二次贝塞尔、多条滑条及缺省长度; v41 Crystalia 实际尾预期、v38/v212 回归及
  `npm run build` 全绿。

## v581 — 对称滑条编辑期保留三点圆弧
- 原 P 源在对称窗口预览阶段即展开成 B 控制点, 原三点锚点无法继续编辑。
- computeSymSlider 增加 forPreview: 预览显示独立 P 原弧与对称副本, 保留原 id 和三点锚点;
  最终应用仍转换为 B 后拼接, join=none 仍只新增 P 副本。
- 验证: v581 拼接/独立副本的预览与应用语义全绿; v243/v236 回归及 `npm run build` 通过。

## v582 — 批量复制奇数份镜像与自定义轴
- 镜像重复由第 2/4/6… 份改为第 1/3/5… 份; 平移向量仍不镜像, 滑条控制点同步翻转。
- 轴新增 custom 任意两点连线, 按垂足公式镜像; 对话框可编辑两点坐标并拖拽画布对称轴, 两点重合时不生成。
- 验证: v582 斜轴/奇偶序号/平移/退化测试; v437 序号预期、v65 基础复制回归及 `npm run build` 全绿。

## v583 — 变换后保持锁定间距
- 原镜像/旋转/缩放/反转只改几何, 锁定间距开启时首件与前件距离被变换破坏。
- 新增 lockDistanceAfterTransform: 按变换后的时间首件找前一个未选物件, 将首件头投影回期望距离圆,
  全部选中物件按同一整数 delta 平移, 不改变选区形状; applyTransform/reverseSelected/reflectSelected 均接入。
- 验证: v583 镜像/旋转/反转/形状/store 集成全绿; v145/v75 回归及 `npm run build` 通过。

## v584 — 换谱统一暂停
- store.load 在替换谱面前若仍播放则先 pause, 曲库换图/菜单打开/刷新谱面均不继承播放状态。
- 验证: v584 播放中 load 断言及 v509 音频回归、`npm run build` 通过。

## v585 — Bookmark 区间整体 Hitsound
- Timing 菜单新增「调整Bookmark区间Hitsound...」: 当前书签到下书签范围内物件统一设置
  Whistle/Finish/Clap、NormalSet/AddSet、自定义序号与音量; 滑条边缘音效同步, 一次 undo。
- 验证: v585 区间筛选/位标志/采样字段/区间外隔离及 v355 书签回归、`npm run build` 通过。

## v586 — B4 转贝塞尔减少锚点
- 原 1px 拟合容差在平滑 B4 上仍产生过多节点; 改为 4px, 保留 Boehm/拟合双候选取少者及端点。
- 测试样本节点由 28 降至 16, 取整/采样后最大偏差 2.17px; v387/v377/v464 回归及 `npm run build` 全绿。

## v587 — 可调容差与平顺红锚点合并
- B4 警告条新增拟合容差输入 (0.25..20px, 默认 4, 持久化), 全图与选中转换共用。
- 仅两侧均为直线且方向接近时合并原红锚点接点, 弯曲/尖角继续分段, 避免为省点引入额外形状偏差。
- 验证: v587 直线合并/90° 保留/容差上下限; v586/v387/v377 回归及 `npm run build` 通过。

## v588 — 高阶贝塞尔整体拟合
- 新增最小二乘高阶贝塞尔拟合 (degree 3..24), 用更多白锚点逼近整条 B4 曲线,
  不再用多个三次段及段间红锚点; 精度不足时回退原分段方案, 容差沿用 v587 设置。
- 测试样本以 11 个白锚点整体拟合且无重复红锚点; v586/v587/v387 回归及 `npm run build` 全绿。

## v589 — 设置菜单配置容差与最高阶数
- 左上角「设置」新增「B4转贝塞尔设置...」窗口, 可配置拟合容差 (0.25..20px) 与
  最高贝塞尔阶数 (3..24), 均持久化并应用到全图/选中转换。
- 验证: v589 阶数上下限与转换应用; v588/v587/v586/v387 回归及 `npm run build` 通过。

## v590 — 默认拟合容差恢复旧值
- 默认容差由 4px 恢复为 v387 的 1px; 设置菜单中的自定义容差与最高阶数仍保留。
- 验证: v590 默认/自定义测试, v586/v587/v588/v589/v387 回归及 `npm run build` 通过。

## v591 — 多边形参考滑条按实际结束时间
- 原按滑条开始时间选择 lastWithSliderVelocity, 会误选尚未结束的新滑条并取小 SV, 导致多边形间距偏小。
- 改用 hitObjectEndTime 与 lazer 一致, 弦长/半径恢复锁定间距 1x 同单位; 转连打尾点经源码确认 lazer 也不强制补尾。
- 验证: v591 前后滑条不同 SV 时间区间测试; v64 回归及 `npm run build` 通过。

## v592 — 多边形可选生成 n 角星
- 新增「生成 n 角星」勾选框: 所有顶点均在同一外圈, 每隔一个顶点连接形成星形,
  角度与节拍连续推进, 保留顶点数/圈数/起始角/DS 设置。
- 验证: v592 7 角星 7 点/全外半径/时间推进, v64/v591 回归及 `npm run build` 通过。

## v593 — 菜单行与页签行禁止拖动窗口
- MenuBar 与 App 页签行统一 `-webkit-app-region: no-drag`, 红框区域不再作为窗口拖拽区。
- 验证: v593 源码断言、v280 菜单回归及 `npm run build` 通过。

## v594 — 菜单行拖拽、对称实际尾与合并长度保真
- 按后续需求仅菜单行保留 `-webkit-app-region: drag`; 页签行仍 `no-drag`, 上半部分可拖窗口而下半部分不可拖。
- 对称滑条预览继续保留独立 P 原弧和可编辑三点锚点, 副本首点接到 pixelLength 对应的实际滑条尾;
  最终应用才截尾并转 B 拼接, 截尾端点与渲染路径实际尾统一, 避免非重合接缝混入原贝塞尔段改变形状。
- 合并滑条只保留各源滑条实际尾内路径, 新 length 直接取合并后实际几何全长, 不再做节拍吸附。
- 验证: v594 行为/源码断言, v243 前半段保形 (最大偏差 0.071px), v236/v581/v38/v41 回归及 `npm run build` 通过。

## v595 — 对称最终形状预览与原圆弧锚点共存
- 对称弹窗预览直接复用最终 `result`, 拼接时立即显示截尾、P→B 和链式合并后的真实滑条形状。
- 原 P 对象不被修改, EditorCanvas 单独叠加其三点控制手柄, 现有命中/拖拽仍写回原对象并实时重算预览。
- 最终预览 B 滑条保留身体和头尾选中效果, 但抑制临时贝塞尔控制点, 避免与可编辑原锚点混杂。
- 验证: v595 源码契约、v581/v594/v243/v236 回归及 `npm run build` 通过。

## v596 — 缩放倍率直接应用于勾选轴
- 缩放弹窗移除独立 Y 倍率输入框和 x:y 固定开关, 顶部同一倍率同时用于所有勾选轴, 未勾选轴保持 1。
- X/Y 勾选仍独立持久化, 旧存档中的 lockRatio 键不再读入; 左侧栏原有独立 X/Y 数值缩放保持不变。
- 验证: v596 源码契约、v405 布局/纯函数回归及 `npm run build` 通过。

## v597 — Timing 菜单可见的书签增删入口
- 现有 Ctrl+B 添加与 Ctrl+Shift+B 删除最近书签功能保留, 但此前只能从不显眼的快捷键提示或设置面板发现。
- 参考 lazer `BookmarkController.Menu`, Timing 新增 Bookmarks 子菜单, 提供添加/删除最近书签及对应快捷键入口。
- 删除范围由 500ms 对齐 lazer 的 2000ms; 同刻去重、时间排序、撤销和蓝线显示逻辑不变。
- 验证: v597 添加/排序/去重/最近删除/阈值边界行为及菜单路由断言, 构建通过。

## v598 — 皮肤异步加载代次保护
- 用户偶发数字和 sliderball 等部分贴图回退默认: 默认皮肤与自定义皮肤共用单例, 旧异步任务可晚到覆盖;
  多次换肤也会互相回写, 且 reset 会提前释放仍在解码的 object URL。
- 新增 skinLoadSeq: 每次 reset 递增代次, 默认图片、自定义图片、skin.ini、followpoint 和最终回退收尾均只许当前代次写入。
- 图片解码失败或代次失效时主动释放 object URL; 最后一次启动的换肤任务独占最终皮肤来源和贴图。
- 验证: v598 用可控 Image 乱序覆盖默认晚到、A/B 并发换肤两场景; 数字、sliderball、ini 和来源均不被旧任务覆盖。

## v599 — 原生 BASS Tempo 慢放链路
- 旧编辑器慢放使用 signalsmith-stretch, 与 lazer PlaybackControl (`AdjustableProperty.Tempo`) 的 BASS FX
  实现不同, 无法通过调参达到同源音质。现改为 .NET 侧车直接调用 lazer 当前依赖对应的 bass/bass_fx。
- 侧车以 `BassFx.TempoCreate + ChannelAttribute.Tempo((rate-1)*100)` 保持音高; Unicode 路径和 JSON IPC 均为 UTF-8。
- 曲库音频直接读原文件, 其他来源按原始字节 SHA-256 落临时文件; 暂停、播放中 seek、音量与播完仍接入原时钟/音效。
- BASS 与 signalsmith/sinc/HTML 音乐支路互斥, 不可用时回退 Web Audio; 自包含 .NET 和原生 DLL 随便携 exe 分发。
- 验证: native-smoke 真实 BASS 0.5x 起播/位置/停止; e2e 曲库 MP3、暂停重进、播放中 seek、非曲库来源均走 BASS;
  v385/v382 旧 Web Audio 路径显式强制回退后全绿, `npm run build` 通过。最终 NSIS 下载受本机网络限制,
  未能生成新便携包 (旧 release 文件不用于验收)。不同输出设备/驱动仍可能造成最终听感差异, 不声称跨设备样本级相同。

## v600 — 刷新谱面保留播放
- 普通曲库换图/菜单打开仍按 v584 统一暂停; 仅右上角「刷新谱面」和对应 Ctrl+R 命令保留播放状态。
- store.load 新增 preservePlayback 可选参数, 默认 false; reloadMap 显式传 true, 随后的 seek 在新谱面上重锚定音频与 hitsound。
- 验证: v600 默认暂停/显式保留行为及 App 接线; v584 普通换图暂停回归和构建通过。

## v608 — n 角星隔点数可调
- 新增 starStep (1..31, 默认 1), 角度步进 = starStep+1; 1 保持原每隔一个顶点, 2 为每隔两个顶点。
- 仅启用 n 角星时显示隔点数输入框, 参数随窗口保存, 外圈半径和节拍推进不变。
- 验证: v608 7 角星 starStep=2 角度/坐标/默认值/中文 UI 断言, v592/v64 回归及构建通过。

## v609 — 曲库打开指定谱面
- 曲库右上角新增「打开指定谱面…」, 原生 .osu 文件选择器只返回 Songs 内相对目录和文件名, 目录外选择显示错误。
- 继续走 openServerDifficulty / loadDifficulty 统一加载、未保存确认、音频缓存和谱面来源记录, 不额外扫描曲库索引。
- 验证: v609 主进程路径约束、preload/类型、UI 和中文文案源码断言及 `npm run build` 通过。

## v610 — 锁定间距的滑条尾按节拍吸附
- distanceLock 分支误把 distanceSpacing 乘进 tick, 间距倍率非 1 时尾端落在倍率网格而非节拍网格。
- 步长改回只取 sliderLengthSnapDivisor tick, 与间距倍率无关; 锁定/非锁定同网格, 退一格和亚步长规则不变。
- 验证: v610 间距倍率 1.5 时锁定/非锁定均取 150px (1/8 拍), v365/v95/v82 相关预期同步。

## v611 — 打开指定谱面支持 Songs 外目录
- 文件选择器不再拒绝 Songs 外 .osu; 外部目录经独立 external 根读取, 仅在未保存确认通过后注册。
- 保存、刷新、最近打开和原生菜单保留外部来源; 慢放按音频字节走 BASS, 不误拼 Songs 路径。
- 删除目录外错误提示, 统一加载管线只在 audioMissing 时弹出现有「未找到音频文件」提示。
- 验证: v611 检查来源传递与提示, 并实际读写 external 根文件、验证 .. 越界仍返回 403。

## v612 — 另存为新难度
- 文件菜单新增「另存为新难度...」: 独立 Song Setup 草稿可修改 General/Editor/Metadata/Difficulty, 难度名必须不同。
- OK 后询问「要清除所有物件并重新开始么？」; 是则清空副本, 否则保留物件, 两种选择均另存新文件并跳转 0ms。
- 新文件写入成功后才切换当前谱面, 原文件不覆盖; 保存失败不丢失当前编辑状态, 媒体与采样复用。
- 验证: v612 检查菜单/弹窗/保存顺序, 实测副本清空与保留、stable 文件名及只写新文件。

## v613 — 拖动滑条中 Ctrl+G 保持反转结果
- 根因: 物件拖拽仍保存反转前 orig/tails, 下一帧或松手 flush 按旧 orig+delta 写回, 覆盖反转并导致黄色框错位。
- 初版以 reverseSeq 标记反转代数 (v614 已推广为 transformSeq); 拖拽检测到变化后以最后已应用指针、反转后几何重建基准, 再应用当前增量。
- 验证: v613 纯函数覆盖几何/尾点重建, CDP 实测拖动后反转直接松手及反转后继续拖动两种场景。

## v614 — 全部快捷键几何变换统一重建拖拽基准
- 将 v613 的 Ctrl+G 专用 reverseSeq 推广为 transformSeq; 旋转/镜像/缩放、节点变换、对称和 Ctrl+方向键微调同样触发。
- 拖拽在任一离散变换后都以变换后物件和最后已应用指针重建 orig/tails, 黄色框与后续拖动不再回退。
- 验证: v614 CDP 实测 Ctrl+H、Ctrl+,、Ctrl+方向键后继续拖动; v613 原 Ctrl+G 两场景保持通过。

## v617 — 慢放实现回退到 v600
- 按用户要求撤销 v601 起的双音轨/音质/同步修复及后续缓冲补偿, 恢复 v600 的 BASS 默认参数、起播流程与 Web Audio 时钟。
- 保留 v608 以后的非慢放功能; v611 的 Songs 外谱面音频路径支持单独保留, 不恢复其路径错误。
- 删除 v601-v607/v615-v616 对应实现与专用验证, 以 v599/v600 回归和 v617 回退契约断言为准。

## v618 — 仅按实际起播位置重锚
- 代码比对确认 v600 本身用 Web Audio startW 起钟, 独立 BASS 实际起播与其可差约 100ms, 并非回退不完整。
- play-ack 仅新增 seconds; ack 到达时按真实 BASS 位置重锚 AudioClock 并重排 hitsound/循环, 与 lazer CurrentTime 同口径。
- 不恢复位置轮询、Available 动态缓冲或后续同步状态, 保持 v600 的性能路径。
- 验证: v618 源码契约, v599/v600/v617 回归及构建通过。

## v619 — BASS 唯一时间源与 hitsound 时钟统一
- 50ms 轻量 position 只读 ChannelGetPosition, requestId 隔离旧流; 初版不使用 Available (v620 已加入每秒缓冲校准)。
- positionMs 直接由 BASS seconds + rate×现实 elapsed 推进; 同一事件重锚 hitsound 的 AudioClock 映射, 不再各走独立时间原点。
- 起播/暂停/恢复均保留 BASS 位置; 无动态缓冲补偿或冻结校准。
- 验证: v619 真实 25% 下时间轴与 hitsound 时钟各 <20ms 对照误差、120 帧性能与暂停恢复; 此验证不含声卡回环录音。

## v620 — 可闻位置统一与低频输出缓冲校准
- 用户实测 v619 在 25% 下音乐比时间轴早约 300ms, 说明 BASS 解码位置不等于声卡可闻位置; 100% 不走 BASS 支路不受影响。
- 起播和每 1000ms 读取实际 Available + 设备延迟并换算谱面 ms; 其余 50ms 位置包仍只读 ChannelGetPosition, 避免高频卡顿。
- 时间轴和 hitsound 的 AudioClock 均改为 seconds-bufferMs+rate×elapsed; 缓冲 EMA 平滑、位置单调, 不写死 300ms。
- 验证: v620 25% 同步/性能/暂停恢复, v599/v600/v617-v619 回归及构建; 本机起播缓冲实测约 206ms, 仍不包含声卡回环录音。

## v621 — 多选反转后逐件恢复锁定间距
- 根因: v583 的 lockDistanceAfterTransform 只校正新时间首件, 其他选中物件仅共用小delta, 选区内部相邻间距在 Ctrl+G 后失配。
- 新增 lockDistancesAfterReverse: 首件先对前件尾端校正, 之后逐件读取前一滑条平移后的尾端, 按各自时间间隔重算位置。
- 其他旋转/镜像/缩放仍保留 v583 的整体平移语义, 仅 reverseSelected 改为逐件校正。
- 验证: v621 三条滑条含选区外前件的完整间距链, v583 圆圈场景更新为内部也保持 100px。

## v622 — 去除时间轴的周期缓冲重校准
- 用户实测 100% 正常且满 240fps, 只有 25% 下画面/时间轴一卡一卡: v620 每秒 Available 校准会周期性修正 BASS 可闻位置, 平均帧率无法发现该问题。
- 播放中 50ms 位置包恢复只含 seconds; 缓冲仅在 play-ack 测量一次, 后续不再 EMA 更新或重校准。
- 验证: v622 除同步/性能外新增最长零推进帧数和最大单帧前进断言, 防止平均 240fps 掩盖时间轴停顿。

## v623 — 原生暂停恢复与暖机单次校准
- v622 起播缓冲与稳态缓冲不同会留下 offset, 且 pause 每次销毁并重建文件/Tempo 流, 连续 100ms 暂停恢复会停滞。
- 新增 bass-pause/bass-resume 全链路, 用户暂停保留原生流; 换图/seek/引擎重建仍按原路径销毁, 不混用旧流。
- 新流暖机 750ms 后只读取一次 Available 校准稳态缓冲, 恢复暂停不重复校准, 无周期时间轴修正。
- 验证: v623 连续 6 次 100ms 播放/暂停仍推进, 25% 同步、连续性与 v599/v600/v617-v622 回归。

## v624 — 完全禁止缓冲校准
- 用户确认历次校准只有卡顿等负面效果且未改善对齐, 因此不再保留 v620 起播测量或 v623 暖机单次校准。
- 删除侧车 PendingBufferMs/Available、渲染端 bassBufferMs/bassCalibrated 与桥接 bufferMs; 时间轴和 hitsound 全部使用 BASS 原始位置。
- 保留 v623 原生暂停恢复和 resumeFloor 修复, 不恢复任何补偿或周期任务。
- 验证: v624 静态确认生产代码无校准, v623 快速恢复、v599/v600/v617-v622 回归及构建通过。

## v625 — TrackBass 薄宿主与按需位置查询
- 按 lazer 架构简化: 侧车直接实例化 osu.Framework TrackBass + BassAudioMixer, 不再自管 TempoCreate/ChannelPlay/ChannelPause。
- Track.StartAsync/StopAsync 等待期间泵送 Update, 避免同步等待混音队列死锁; 播放/暂停/恢复/seek 均由 TrackBass 执行。
- 删除侧车 50ms positionTimer, 渲染端按需调用 bass-position 并读取 Track.CurrentTime; 继续禁止一切缓冲校准。
- 验证: v625 原生协议、TrackBass 起播/暂停/位置、v623 快速恢复及既有回归。

## v626 — 修复 TrackBass 宿主慢放无声
- 反编译 BassAudioMixer.createMixer 确认 manager=null 会走 NoSound 分支, 导致 25%/50%/75% 只有位置推进没有声音; 100% 不走该支路所以正常。
- 改为创建真实 BassMix 全局混音流并设置 AudioManager.GlobalMixerHandle, 显式 ChannelPlay, 与 lazer 的真实输出路径一致。
- 验证: v626 静态输出路径 + 25%/50%/75% 三档原生播放/位置/停止, v625 快速恢复回归。

## v627 — 真实 25% 回环录音对齐验证
- 新增 NAudio.Wasapi 回环录音器, 直接录制默认声卡输出, 不再用模拟时钟断言代替真实声音。
- 生成含 0.5/1.5/2.5/4.0s 已知瞬态的 PCM 音频, 以 25% 播放并录制 18s; 波形峰值与同时刻 Track.CurrentTime 对比, 阈值 ±75ms。
- 首次有效结果: 4 个瞬态全部命中, offset 分别约 +22.2/-2.8/-2.8/+22.2ms, 最大绝对偏差 22.2ms。
- 输出 verifier/v627/result.json 和 loopback-25.wav 供复核 (均不入库); 此测试只验证侧车直起播, 不覆盖倍速切换过程。

## v628 — 完整编辑器界面切换的录音对齐验证
- 启动完整 Electron 编辑器, 加载含已知瞬态的测试谱面, 先以 100% 播放, 再点击底部 25% 页签并录制真实声卡输出。
- 同时断言切换不跳点 (<200ms)、4 个波形峰值与上方 positionMs 的 offset (<75ms), 不再以侧车直起播代替用户操作。
- 当前有效结果: 切换约 +24.6ms 无异常跳点; 4 个瞬态全部录制, 但 offset 稳定约 +210ms, 超过阈值, 验证失败。
- 该失败证明现有实现确有可复现的对齐问题, 而不是测试误报; 后续修复必须以此完整流程通过为准。

## v629 — 恢复 BASS Tempo 直连输出并修正真实录音基准
- 对比 v600 初版与后续 TrackBass/BassAudioMixer 实现：初版由 Tempo 流直接连接默认输出设备，位置查询与声音来自同一流；额外混音器引入了另一层输出缓冲，是慢放偏差增大的主要差异。
- 侧车恢复 `BassFx.TempoCreate` + `ChannelPlay` 直连结构，移除 `TrackBass`、`BassAudioMixer` 及对应托管引用；保留请求 id、按需位置查询和原生 `ChannelPause`/`ChannelPlay` 快速恢复。
- 不使用 `Available`、EMA、暖机校准、动态缓冲估计或任何固定值补偿。
- 修正录音验收的两个基准错误：CDP 与 WAV 必须共用自己的录音启动原点，不能沿用 Electron 启动原点；NAudio 默认输出是 32-bit float，不能按 Int32 PCM 解读。录音器现在显式输出 `ready`，测试从该时刻计时。
- v628 在相邻 50ms 观测样本间插值，避免把查询量化误差算成产品延迟；100%→25% 路径的第一个瞬态属于常速对照，不纳入慢放偏差。
- 完整 Electron UI、真实 WASAPI Loopback：100%→25% 的三个慢放瞬态约为 5–9ms；直接 25% 起播的四个瞬态约为 -3–9ms（另一轮为 6–18ms），阈值收紧至 ±25ms。v623 的 240fps、连续推进、暂停与 100ms 快速恢复回归通过；v626 的 25%/50%/75% 原生协议回归通过。

## v630 — 核查慢放提前量与长 MP3 中途定位
- 对照 v600 初版时钟：初版时间轴并不读取 BASS 位置，而是用 `AudioClock.heardNowMs()` 减浏览器输出延迟。恢复该路径后，合成 MP3 实测音乐提前约 88–94ms，因此没有采用这条回退方案；继续使用 BASS 流位置推进时间轴。
- 中途定位改为先对原始 decode 流 `ChannelSetPosition`，再创建 Tempo 流，避免把定位作用在带内部状态的慢放流上。没有增加固定补偿或 `Available` 校准。
- 修正 v628 录音读取：NAudio 的 float WAV 含 `fact` 块，`data` 实际从第 58 字节开始，不能固定从 44 字节读取；测试音量 API 的输入范围是 0–100，主音量应由 0.7 改为 70。
- 合成 MP3 从 250ms 起播：四个瞬态约 1.8–8.2ms。真实歌曲片段叠加精确瞬态后：约 -8.7–3.2ms。
- 使用同一实际歌曲制作 15 秒长 MP3，在第 10.5/11.5/12.5/14.0 秒加入标记，再从第 10 秒以 25% 起播：四个标记分别为 -2.5/-11.8/-2.0/5.4ms，通过 ±25ms 验收。重复节拍的整段频谱相关匹配会产生错误候选，不能拿它代替精确瞬态验收。

## v631 — 修复慢放跳转与倍率切换沿用旧流
- 原因：播放中 `seek()` 和 `setRate()` 都走普通暂停/恢复；原生暂停恢复只继续旧流，因而播放中跳转、暂停后跳转仍从旧时间发声，变速也可能继续使用旧倍率。
- `seek()` 在目标时间变化前销毁暂停的原生流；`setRate()`/`setRateAdjustPitch()` 无论当前播放或暂停，都使旧倍率流失效并重建。普通暂停后原位置播放仍保留原生快速恢复。
- `stopBass()` 的销毁条件补充暂停流：`bassActive=false` 不再漏掉仍存在于侧车的旧流。
- v631 实测：25% 播放中跳到 12000ms、暂停后跳到 15000ms 再播放均正确；25%→50% 不跳转到其他时间，原生位置在 400ms 内推进约 218.5ms，符合 50% 新倍率。

## v632 — 清理慢放改造遗留
- 删除 TrackBass/BassAudioMixer 实验留下的 `osu.Framework.dll`、`nunit.framework.dll`、`ppy.ManagedBass.Mix.dll`、`bassmix.dll`，同步移除不再需要的第三方许可说明。
- 清理 v623 中已经不存在的 `bassBufferMs`、`bassCalibrated`、`bassRequestId` 诊断读取，以及原生恢复注释里的旧“暖机校准”描述。
- 删除本次音频分析使用的临时脚本和 WAV；保留仍用于真实录音验收的 AudioLoopbackRecorder 与各版本验证器。
- 构建、原生独立发布、v599/v623/v630/v631 回归通过。录音曾出现一轮其他时间序列，单独重测四个瞬态恢复为 1.4–7.7ms；未将该轮异常记为通过。

## v633 — 补齐锁定间距的变换入口
- 多选 Ctrl+H 增加双滑条几何回归：锁定校正只能给所有选中物件施加共同平移，不得改变任何滑条的局部控制点形状；已经锁定的选区内部间距在镜像后保持不变。
- 修复旋转/缩放独立窗口的实时预览与提交绕过锁定间距的问题；现在预览、提交和左侧栏/快捷键变换使用同一校正。
- 修复 Ctrl+方向键逐像素微调不应用锁定间距的问题；校正后的滑条路径缓存同步失效。
- 同步 v583 静态断言到五个共享校正入口，并保留 Ctrl+G 的选区内部逐件校正。

## v634 — 修复复制及连续变换后的锁定间距
- 找到复制链的源头：`paste()` 只复制原坐标，不按粘贴落点的新时间间隔恢复锁定间距；后续 Ctrl+H/J、旋转、对称或 Ctrl+G 会以已经错误的间距继续变换。
- 粘贴物件现在按新时间逐件恢复锁定间距，滑条只整体平移并同步失效路径缓存。
- `lockDistancesAfterReverse` 改为遍历完整时间线：夹在选区中间的未选物件也作为实际前件参与计算，不再跳件。
- v634 覆盖复制/粘贴→Ctrl+H→Ctrl+J→Ctrl+G→旋转→对称的连续操作，每一步检查所有目标物件与其实际前件的间距；另覆盖非连续选区反转。


## v635 — 修复三单点复制与连续变换后的图案变形
- 用户按三个单点执行复制/粘贴→Ctrl+H→Ctrl+J→Ctrl+G 后仍复现；v635 的三单点回归确认根因不是滑条路径，而是 v634 粘贴和 v621 反转都会逐件按当前 DS 重算间距，直接改变复制源图案的相对位置。
- 粘贴与 Ctrl+G 改为复用 `lockDistanceAfterTransform`：只按新时间首件与前件的锁定间距给整个选区施加共同平移，选区内部不再逐件吸附；原本已锁定的内部间距仍会自然保持。
- 删除不再使用的 `lockDistancesAfterReverse`，同步 v583/v621/v634 的旧预期。v635 使用三组不相等的单点间距验证每一步都保持图案，同时验证新时间首件仍满足锁定间距。


## v636 — 连续变换与重新框选后拖动的 DS 锚点一致
- 用户确认正确效果来自取消后重新框选，再轻微拖动物件所触发的整体 DS 吸附；不是逐件重排图案。
- `reverseSelected()` 现在先按反转后的时间重排 `hitObjects`，同步按新时间重建选区插入顺序，再调用 `lockDistanceAfterTransform`。后续拖拽与重新框选一样使用时间首件作为锚点，不再沿用反转前选区顺序。
- v636 覆盖三单点复制/粘贴→Ctrl+H→Ctrl+J→Ctrl+G，断言选区顺序、最终首件 DS 和原图案三者同时成立；v635/v634/v633/v621/v583 及拖拽回归通过。

## v637 — 修复慢放时间轴被历史高水位永久带偏
- `positionMs()` 的 BASS 支路原先把原生位置写入只增不减的 `bassVisualMs`；任意一次向前的位置量化抖动都会成为后续不可回落的高水位，使时间轴持续领先真实音乐。
- 删除该视觉高水位，每帧只按“最新 BASS 位置样本 + 样本到达后实际经过时间 × 当前倍率”计算；不增加固定补偿、输出缓冲校准或 EMA。
- v628 的测量改为一次 CDP 求值同时读取页面时间、谱面位置和 BASS 样本，并统一录音/页面时间原点；新增大偏移 MP3 参数化用例。
- v637 从第 10 秒以 25% 起播，通过真实 WASAPI 回环核对 10.5/11.5/12.5/14 秒四个精确瞬态，阈值 ±25ms；v623/v624 的暂停恢复和播放连续性继续回归。

## v639 — 对齐 TrackBass 的 Tempo 参数与切换时刻
- 实际歌曲叠加精确瞬态后复现默认 BASS 参数会让音乐比时间轴提前约 73–85ms；纯瞬态用例无法暴露。反编译 `TrackBass.prepareStream` 确认 lazer 同样直接读取流位置，不使用 `Available`，但额外设置 quick algorithm=1、overlap=4ms、sequence=30ms、tempo option=1。
- 侧车只补齐这四个参数，不引入输出缓冲校准、EMA 或固定补偿；默认参数下约 80ms 的内容相关偏差降至约 30ms。项目已有 lazer `WAVEFORM_VISUAL_OFFSET=20ms`，因此上方波形剩余视觉差约 10ms。
- `setRate()` 先按旧倍率确定切换时刻，再修改 `playbackRate`，避免旧 BASS 锚点被新倍率错误外推。
- v639 使用实际歌曲标记夹具按上述视觉口径验收；v623 播放无回退、快速暂停恢复、v631 跳转/倍率切换和 v626 三档原生协议通过。

## v640 — 降低 Tempo 前瞻并计入设备报告延迟
- 用户指出 20ms 波形显示偏移不能消除听觉误差：测试中的 offset 是谱面毫秒，25% 下可闻误差应除以 0.25（乘 4），不能用视觉口径掩盖。
- 重新禁止并确认不存在 `Available`、EMA、固定补偿、视觉高水位和预渲染等待。v639 的 30ms sequence 改为实测更合适的 10ms；0ms 会恶化偏差，未采用。
- 定位改在 Tempo 流上执行，与 TrackBass 一致；设备 `Bass.GetInfo().Latency` 作为现实时间先乘当前倍率再加到谱面位置。IPC UTC 时间戳实测无明显收益，已清理。
- 实际歌曲标记的谱面误差约 13–17ms（25% 可闻约 52–68ms），比 v639 进一步下降；v640 直接用未扣视觉偏移的口径验收，不再拿 20ms 波形偏移充当修复。

## v641 — 修复长音频定位产生的可变延迟
- 用户给出 1:29 和 2:18 的不同误差，短夹具无法覆盖。长音频实测发现 Tempo 流 seek 会发生非线性位置映射，既可能造成指定位置延迟，也可能让流提前结束。
- 恢复为先将原始 decode 流 `ChannelSetPosition` 到目标秒数，再创建 Tempo；使用 `PositionFlags.DecodeTo` 强制按采样精确定位，不在 Tempo 流上 seek，不引入 `Available` 或任何动态校准。
- v641 生成 150 秒实际歌曲标记夹具，分别覆盖 89/91 秒和 138/140 秒；两处直接按谱面时间验收，不使用 20ms 波形显示偏移。

## v642 — 修复大型谱面滚轮掉帧
- 在用户提供的《A Capriccio in Blue》[Aria in Red]（2797 物件、1754 时间点）上用真实 Electron + CDP 采样：每次暂停滚轮 `seek()` 都调用完整 `emit()`，既 JSON 序列化全谱重算脏标记，又递增 `dataVersion`，导致 combo、stacking、时间轴药丸等派生缓存全部失效。
- 暂停 `seek()` 和播放中 `seekWhilePlaying()` 改为 `emitPlayback()`：只通知 UI 刷新，不把纯时间移动当成谱面编辑；真正的 `emit()` 数据变更路径保持不变。
- 同一 80 次滚轮测试：196.5fps → 233.5fps，单步 `seek()` 平均 4.03ms → 0.05ms，`dataVersion` 增量 80 → 0，脏标记重算 80 次 → 0 次。
- `profile.mjs` 支持通过 `MAP_FILE` 对指定 .osu 重复采样；`tests.ts` 验证暂停/播放重定位的位置与 UI 通知不变、谱面缓存和脏标记不被误更新，真实编辑仍走完整通知。

## v643 — 修复复杂谱面恢复播放后的画面卡顿
- 用户反馈《A Capriccio in Blue》[Aria in Red] 与 OWC25 GFTB 暂停后播放约 500ms 会出现画面卡顿但声音正常。真实 Electron + CDP 长任务采样复现：恢复播放后约 234ms 出现 56ms 主线程长任务，最大帧间隔 58.4ms。
- 根因是 `play()` / `pause()` 使用完整 `emit()`，递增 `dataVersion`；App 因而在 200ms 防抖后同步执行 `computeStarRating()`。音乐已在独立音频时间线上播放，主线程星数计算只卡住画面，正好符合反馈。
- 普通播放、HTML 慢放起播与暂停统一改为 `emitPlayback()`：传输状态仍通知 UI，但不再重算全谱星数、脏标记或失效谱面派生缓存。
- 修复后同一用例 `dataVersion` 增量与长任务均为 0，`>34ms` 帧数为 0，最大帧间隔 33.4ms；`profile.mjs` 可用 `MAP_FILE` 复测指定谱面。

## v644 — 行为保持重构：解除菜单与曲库依赖环
- 完整计划见根目录 `REFACTORING.md`。本批只移动依赖边界，不修改谱面、菜单、播放或渲染算法。
- 新增 `electronMenuState.ts` 承接 `reportMenuState` / `reportDirtyState`；store 不再 import 会反向依赖它的 `electronMenu.ts`，命令处理和菜单语言/布局订阅保持原位。
- 新增 `fsTypes.ts` 承接 `FsDirLike` / `FsFileLike`；library 保留类型 re-export，既有 UI 调用方无需迁移。皮肤、保存、服务器目录和索引模块改为直接依赖结构类型。
- 移除 `loadDifficulty()` 对 renderer 的直接依赖。三条加载链路（曲库、菜单、刷新）原本就都继续进入 `store.load()`，由该换谱边界在替换 `beatmap` 前统一 `invalidatePath()`；缓存失效时机保持在加载完成、应用新谱时。
- 行为测试覆盖菜单 IPC 字段、难度标签、目录读取失败回退、脏标记和非 Electron 静默路径。同步把 v77/v120/v121/v67 的接线断言指向新模块，其他断言语义不变。
- 重构前基线：`npm run build` 通过；v77/v120/v121 通过；v449 的 20 次真实 Electron 刷新、音频缓存和内存平顶测试通过。同时发现 v444 四条、v350 一条、v290 两条既存源码形状断言已被后续 v449/v575/v600 和 UiText 改造淘汰；对应真实行为测试均通过。
- 本批按当前语义修正上述旧断言：音频缓存命中按完整代码块提取而非 400 字符窗口；刷新允许 v600 尾部参数；曲库承认 v575 进度缓存和 UiText 授权文案接线。只调整测试定位方式，没有放宽或修改生产行为。
- 重构后验证：`npm run build`、v644、v77/v120/v121、v67/v290、v350/v444、v642/v643 均通过；再次运行 v449 的 20 次真实 EXE 刷新也全部通过，内存增量为主进程 RSS -17.8MB、进程树总 RSS -15.7MB、JS 堆 0.5MB。新增模块和 v644 行为测试 ESLint 通过；被触碰旧文件仍有原来的 6 条 lint 错误，没有新增错误。依赖复扫只剩 parser/sliderPath 与 BPM 研究模块两组环。

## v645 — 行为保持重构：解除 parser/sliderPath 依赖环
- 新增 `model.ts` 承接 `Vec2`、`TimingPoint`、`HitObject`、`Beatmap` 等纯数据契约；parser 保留全部类型 re-export，53 个既有类型消费方无需修改。空接口 `SliderPoint` 等价改为类型别名，避免把原 lint 错误搬入新模块。
- 新增 `sliderGeometry.ts`，将 `SliderPath`、L/P/B/C/B<n> 原始路径求值、贝塞尔/B 样条展开和 `sliderGeometryLength` 从 `sliderPath.ts` 原样迁入。该模块只依赖 model 与纯数学近似器，不依赖 parser、editorPrefs 或编辑状态。
- parser 改为直接依赖纯几何；sliderPath 保留缓存、节点编辑、放置和节拍吸附，并 re-export `SliderPath`、`flattenBezier`、`bsplineRawPath`、`parseBSplineType`、`sliderGeometryLength`，公开 API 与调用路径不变。
- 新增 v645 行为测试，在迁移前先对旧实现通过：缺失/零/显式 pixelLength、截短与末端延长、圆弧采样和端点、B4、贝塞尔端点、无 length 缓存物件、解析/序列化往返。迁移后同一测试继续通过。
- 将 v26/v39/v74/v99/v148/v283/v306/v377/v387 的几何源码断言定位到 sliderGeometry；同时按已存在后续语义更新 v15/v362/v364/v366/v406 的过时断言（v362 幻影控制点、v483 over、v496 时间轴 Ctrl 空白、v610 间距网格、UiText）。不修改对应生产行为。
- `npm run build` 通过；40 个 parser/sliderPath 相关验证器全部通过（含 v362/v364/v365/v366 的真实 Electron CDP 交互），v642/v643 也通过。新 model/sliderGeometry/v645 测试 ESLint 通过，`git diff --check` 通过。
- 依赖复扫确认生产代码中的 parser/sliderPath 环已消失；全 src 只剩 bpmResearch/bpmVariableVerifier 这组研究验证器专用循环，按计划留待研究代码迁移阶段处理。

## v646 — 行为保持重构：统一共享编辑命令层
- 新增 `editorCommands.ts`，集中 29 个编辑、书签、Timing 和转换命令的 ID、选区门控、参数及 store 委派。合并仍调用既有 `computeMerge`，转换算法和 store 公开 API 不变。
- App 快捷键在注册表匹配后直接委派共享命令；单独保留 `preventDefault` 白名单，copy/paste/nudge/timing 等原有拦截口径不变。播放、工具、导航、节点删除和上下文专属逻辑仍留 App。
- Electron 菜单改为 `ElectronMenuCommand.type → EditorCommandId` 映射，不再重复复制选区判断、合并算法调用和当前时间参数。
- Inspector 的转连打、多边形、批量复制、合并、拆分、对称滑条和批量插锚点接入同一命令层。
- 为严格保持行为，本批不统一 flip/rotate 的单锚点菜单/快捷键差异，也不统一 delete 的节点优先差异；两项在代码和 `REFACTORING.md` 明示，待单独确认契约后处理。
- v646 单元测试使用最小 store 表面验证所有共享命令的门控、参数和副作用。真实 Electron CDP 另验证转连打与批量复制的菜单/快捷键/侧栏三入口，以及菜单/侧栏合并结果除新 ID 外逐字段一致。
- 同步 v156/v209/v210/v212/v236/v387/v396/v464/v597 接线断言到共享命令层；v209 改用 ESM+?raw 插件并承认 v379 无选区先开旋转窗及 sx/sy 后续命名，v396 承认 v429 tooltip 文案。只更新测试定位与既有后续语义，不修改生产行为。
- `npm run build` 通过；18 个命令相关验证器全部通过；v464 与 v646 的真实 Electron CDP 通过；v642/v643 性能回归通过。

## v647 — 行为保持重构：抽出 BeatmapDocument 数据边界
- 新增 `beatmapDocument.ts` 承接 `BeatmapSnapshot`、`deepCopy`、六段谱面快照/恢复、50 步 undo/redo 历史存储和保存指纹基准。文档层不处理选区、缓存、预览或通知。
- store 的 `snapshot()`、`pushSnapshot()`、`restore()` 改为纯委派；`undo()` / `redo()` 仍保留原代码顺序：预览回滚 → 当前态入另一栈 → 恢复快照 → 预览基准重建 → historySeq → emit。
- 通过私有兼容访问器保留 `undoStack`、`redoStack`、`savedFingerprint` 的既有内部和验证器入口；剪贴板及变换预览继续复用同一 `deepCopy`，NaN/Infinity 行为不变。
- v647 纯数据测试覆盖 undefined/非有限数深拷贝、rawSections、Beatmap 引用稳定、快照双向隔离、50 步上限、最旧快照淘汰及新编辑清 redo。
- 同步 v120/v140/v209/v517 到文档层；v140 同时移除会被后续 load 注释挤出的 800 字符窗口限制。v517 的真实 Electron NaN 应用/撤销/重做/渲染回归通过。
- `npm run build` 通过；16 个文档、历史、命令和性能相关验证器全部通过；新模块 ESLint 与 `git diff --check` 通过。
- 基线说明：v476 的「拖拽中幽灵跟随」和「redo 后幽灵一致」两条 CDP 在 v647 修改前已连续复现失败，修改后结果相同；其余 undo/historySeq/节点选择断言通过。本批未改该行为，留作独立问题复核，不将其计入本次重构回归。

## v648 — 行为保持重构：抽出 EditorNotifier
- 新增 `editorNotifier.ts` 承接主订阅者集合、播放逐帧独立订阅者集合、version/dataVersion/playbackFrameVersion 和五类通知操作。
- 本批不拆分新的订阅类型：emitPlayback/emitSelection/commitDragFrame 仍通知同一主通道，React `useSyncExternalStore` 调用点与所有缓存键不变。
- store 的 subscribe/getVersion/getDataVersion、subscribePlaybackFrame/getPlaybackFrameVersion 直接绑定 notifier；hitsound 事件表继续通过兼容访问器读取 dataVersion。
- 完整 `emit()` 顺序由 v648 单元测试固定为 version/dataVersion 递增 → refreshDirty → 主订阅者；播放、选区和拖拽只递增 version；逐帧播放只通知独立通道。
- 同步 v140/v245/v264/v642 源码接线断言到 notifier，实际行为断言不变。
- `npm run build` 通过；v140/v245/v264/v462/v642/v643/v648 全部通过，其中 v462 真实 Electron 框选通知次数回归通过。新模块 ESLint 与 `git diff --check` 通过。

## v649 — 行为保持重构：抽出 BassPlaybackDriver
- 新增 `clock/BassPlaybackDriver.ts` 承接 BASS play/resume/pause/stop IPC、bassGen、原生暂停流、50ms 位置轮询、自然播完计时器、位置样本和诊断计数。
- store 通过 hooks 保留 AudioContext/AudioClock 可用性判断、AudioClock 锚定、起播/恢复后的 hitsound 与滑条循环重排、失败 pause/play 回退和自然播完通知。
- `startBass()`、`stopBass()` 和 BASS `positionMs()` 改为委派；bassActive/bassSync/nativeBassPosition/debugBassCalls 等 CDP 状态通过兼容 getter 保留。bassUnavailable 仍由换谱和引擎选择逻辑读写。
- 不引入 Available、EMA、高水位或固定补偿；位置仍为最新原生 seconds + performance 实际经过时间 × rate。Web Audio、signalsmith、sinc 和 HTMLAudio 支路未改。
- v649 单元测试覆盖起播与轮询锚定、原生暂停恢复、暂停流销毁、失败回退、音频读取阶段代际取消和自然播完。
- 同步 v599/v618/v619/v620/v623/v625/v637 的源码断言到驱动；store 时钟与暂停位置断言保持。
- `npm run build` 通过；13 个 BASS/性能相关验证器全部通过。真实用例包括 v599 起播/seek/字节通道、v623 25% 快速暂停恢复、v631 播放/暂停跳转及倍率切换、v637 大偏移真实声卡回环录音（4 个瞬态视觉 offset 约 12.8–16.4ms，均低于 25ms 阈值）。新模块 ESLint 与 `git diff --check` 通过。

## v650 — 行为保持重构：抽出 TempoRateNodes
- 新增 `clock/TempoRateNodes.ts` 承接 signalsmith tempo 与 sinc rate 节点创建、PCM 装载、独立增益、analyser、加载 Promise、播完定时器及 tempoGen/rateGen。
- store 只传入当前 AudioBuffer 与音乐总线；ensure/destroy 为纯委派。tempoNode/tempoLoading/tempoActive/tempoAnalyser/tempoGain/tempoEndTimer 和 rate 对应字段通过兼容访问器保留，播放 schedule 仍在原 store 路径执行。
- 在途加载同时受 gen 和“当前音频是否已更换”双重守卫，销毁或换歌后旧节点 disconnect，不复活、不接管输出。
- v650 单元测试覆盖加载幂等、节点/analyser/gain 登记、双引擎销毁、在途加载取消与换歌取消。
- 同步 v216/v382/v385/v447 的节点源码断言；v385 同时承认 v639 transitionTime 无缝重锚定，v447/v509 明确禁用 BASS 以专测 Web Audio 回退，避免把引擎选择差异误报为回归。
- `npm run build` 通过。真实测试全部通过：v385 signalsmith 频谱与 hitsound、v382 sinc 频谱与暂停恢复、v447 懒建/互斥销毁、v509 HTML preservesPitch 回退及自动接管，以及 v216/v226/v251/v295/v599/v623/v631/v642/v643/v649/v650。新模块 ESLint 与 `git diff --check` 通过。

## v651 — 行为保持重构：统一 playfieldView 视图与坐标管线
- 新增 `playfieldView.ts` 承接 512×384 适配、上下时间轴预留、垂直/水平居中、游玩区平移/缩放/旋转，以及 client→osu、osu→client、osu→canvas backing、devicePxPerOsu 换算。
- `EditorCanvas` 保留鼠标事件、渲染循环和 `cursorOsu` 副作用，命中与 CDP 坐标入口改为调用同一模块；测试游玩继续通过原 `viewTransform` re-export 使用完全相同的适配公式。
- 生产默认读取同一 store；验证器可注入视图状态，避免依赖音频、Electron 或 React。
- v651 数值测试覆盖 2K 高度利用系数、slack 居中、时间轴预留、x/y/scale/rot 叠加、非法倍率回退、旋转+平移+缩放后的 client/osu 往返、canvas backing 和设备像素系数。
- 同步 v130/v217/v223/v224/v300/v391 到共享模块，并修正 PanNumInput 含 id 属性的历史 JSX 断言及 playfieldAnchorPress 原生 client 桥例外。
- `npm run build` 通过；v130/v217/v223/v224/v300/v391/v651 全部通过。新模块 ESLint 与 `git diff --check` 通过。

## v652 — 行为保持重构：普通物件拖拽状态机
- 新增 `objectDragApply.ts` 承接拖拽状态类型、离散变换重定位、移动死区、物件/几何/间距吸附、距离锁定、位置网格、游玩区头尾限界和共享 delta 坐标更新。
- 所有 store/画布能力改为 `ObjectDragEnv` 注入，控制器不再反向读取 React 或全局 store。EditorCanvas 只保留事件、rAF 节流、末帧 flush 和调试探针。
- `dragRef` 改用独立 `ObjectDragState`；commitDrag/cancelDragNoop、selected emit、滑条路径失效和 __perfMove 行为保持。
- v652 数值测试覆盖死区、共享 delta、右边界钳制、界外回移、滑条控制点同步、离散变换后几何重建和位置网格覆盖。
- v613 的真实 Ctrl+G 反转基准及继续拖动、v635 连续复制/镜像/反转/旋转锁定间距、v462 Alt 框选通知、v264 节点拖拽节流全部通过；v613 源码断言同步到新状态机。
- `npm run build` 与新模块 ESLint 通过，`git diff --check` 通过。v341 全选拖动仍走 translate 合批层，实测 renderAvg 约 4.25ms、sel 约 1.85ms，略高于旧 <4ms 阈值但处于近期基线同一水平，未出现旧版 20ms+/40ms+ 卡顿。

## v653 — 行为保持重构：节点拖拽应用
- 新增 `nodeDragApply.ts` 拆出单点与整组节点状态、死区、锚节点堆叠偏移、物件/几何吸附、位置网格、红锚点成对更新、实时 SnapTo 和 commitDragFrame。
- EditorCanvas 只注入环境，两个 ref 改用独立状态类型；末帧 flush、点击切红、穿透和撤销收尾不变。
- 数值测试覆盖整组 delta、红锚点重复对不拆散、死区、pairWith、轻量提交及吸附优先级。
- v362 穿透拖拽、v264 节流、v401 同坐标组切换、v410 点选/Shift/拖拽、v424 节点删除全部通过。

## v654 — 行为保持重构：物件/节点框选
- 新增 `marqueeSelection.ts` 拆出 Alt 模式迁移、已选滑条优先、首滑条收窄、隐藏已选节点/物件保留、Alt+Shift 对称差和最终选区提交。
- EditorCanvas 仅负责调用状态转换并提交 store，两个框选 ref 使用独立类型。
- 数值测试覆盖 Alt 迁移、已选滑条过滤、隐藏节点保留、对称差和物件 base/隐藏项保留。
- v462 Alt 框选通知、v117 节点层、v118 Ctrl 插点/切红全部通过；v653/v654 新模块 ESLint 与 `git diff --check` 通过。

## v655 — 行为保持重构：渲染缓存按物件弱引用管理
- 新增 `objectCache.ts` 以 `Map<number, WeakRef<HitObject>` 兼容数字 ID 失效入口，但不强持有谱面对象。
- `pathCache` 改为 `WeakMap<HitObject, SliderPath>`，同一物件继续复用实例，同 ID 不同物件不再复用旧几何；换谱/撤销/预览可按身份回收。
- renderer 的滑条身和描边贴图缓存同步改为物件 WeakMap；全量失效通过替换 WeakMap 立即释放旧缓存，单个失效仍走 `invalidatePath(id)`。
- v655 测试覆盖同 ID 几何隔离、实例复用、数字失效重建、索引重登记和全量失效。
- v399/v23 接线断言同步；20 次真实 Electron 换谱内存平顶通过，v283/v306 几何与边界、v642/v643 性能回归通过。

## v656 — 行为保持重构：低风险死代码与依赖清理
- BPM 研究实现移至 `verifier/research/`，研究脚本引用同步迁移；生产目录不再包含研究专用循环依赖。
- 删除无消费者的 53 个 `src/components/ui` 模板组件、Vite 示例 `Home.tsx` 及其辅助文件；运行时依赖收敛为 `lucide-react`、React、`react-router`、`signalsmith-stretch` 和 `zod`，锁文件同步减少 142 个包。
- 清理九组无引用生产导出。v25/v408 已退出生产管线的旧纯函数移入各自测试作为历史行为样本，v56 的网格间距范围改由现有输入框接线断言验证。
- `npm run build` 通过；v12/v25/v56/v408/v540/v575/v576/v656 通过，v540 合成与真实音频研究验收均通过。

## v657 — 行为保持重构：转换窗口共享控件与预览生命周期
- 新增 `ConversionControls.tsx`，统一六个转换窗口的行布局及应用/取消按钮；批量复制的换行规则、拆分窗口标签宽度、Create/Apply 文案与 DOM 测试钩子保持。
- 新增 `useConversionPreview.ts`，保留每个窗口原有的 memo 依赖和设置/清理顺序；参数保存、预览 hideIds、绿线和 `applyConversion` 参数均留在各窗口。
- v64/v65/v68/v116/v236/v239/v242/v486/v519/v582/v595/v657 通过；v486/v519 的真实 Electron 捕获、模板编辑、预览、应用和撤销全链路通过。

## v658 — 行为保持重构：集中 diagnostics 暴露
- 新增 `diagnostics.ts`，集中声明和访问 `window.__osu*`、`__perf*`、拖拽与测试游玩探针；所有全局键名和 CDP 调用方式不变。
- 性能采样统一走 `recordDiagnosticSample`，保留按需建数组、900 条上限和淘汰最旧样本的顺序。
- v658 单元测试覆盖全局对象同一性、旧键直读和样本环形窗口；v340/v445/v462/v642/v643 通过，真实 Electron 游玩渲染与性能采样正常。

## v659 — 小窗口数值框与最终验证器迁移
- `PanNumInput` 的 grow 输入框增加 64px 最小宽度，修复 1280×720 下 `Zoom=1.000` 被裁切；时间轴缩放图标按钮纳入既有紧凑控件白名单。v432 双语双尺寸 UI audit 与 v659 通过。
- 历史验证器的源码形状断言迁移到 v644–v658 新模块边界：`editorCommands`、`beatmapDocument`、`editorNotifier`、BASS 驱动、共享视图、物件/节点拖拽、框选、弱引用缓存、共享转换控件和 `data-ui-tree-select`。保留原行为断言，不以删除检查代替回归。
- v369 按 v438 头部节点语义改为拖滑条身，真实 Electron 界外拖拽通过；v440 使用真实 CDP Alt+鼠标并避开选区手柄，复选两条滑节点验证通过。
- v476 明确 v594 截尾语义：断言改为拖拽后转换结果按新几何重算、redo 与拖拽后的转换结果一致，而非错误要求幽灵与未截尾真身逐点相同；真实 Electron 通过。
- v541–v544 的研究清单改指 `verifier/research/`，并同步当前冻结文件哈希；合成、真实音频和两组百首评估通过。

## 最终验收环境说明 — v559/v560 原生库缺失
- v559 的 `onnxruntime` 冒烟无法启动：项目内缺少 `onnxruntime_pybind11_state` 对应的 `.pyd`。
- v560 的 PyTorch 冒烟无法启动：项目内缺少 `torch_python.dll` 及其原生依赖，报 `WinError 126`。
- 两项均为独立研究验证器的本机原生依赖问题，与重构生产代码无关；不通过联网下载、替换系统 DLL 或修改全局环境绕过。
- 其余历史验证器单独运行，并区分真实功能失败、旧源码形状断言和本机测量波动。

## v660 — 测试游玩跳过按钮的会话级 dismiss
- 点击 Skip 后记录本次测试游玩会话已跳过，立即隐藏按钮；后续 rAF 不再因旧播放位置在音频 seek 重建期间让按钮复活。
- 保持原有 seek 目标和 `canSkip` 逻辑，重新进入测试游玩时重置状态。
- v419 真实 Electron 全流程与 v660 源码契约通过。最终全量回归中 v419 曾出现一次按钮隐藏断言失败；随后使用同一真实 Electron 流程连续复测四轮均通过，未修改生产逻辑。

## 重构最终验收 — v644–v660
- `npm run build` 通过；新增共享模块 ESLint 与 `git diff --check` 通过。
- 按项目规则跳过 v60，并排除缺少本机原生库的 v559/v560 后，共执行 610 项历史验证器。首轮 608 项通过；v419 连续四轮复测通过，v619 修正测试等待与采样断言后连续三轮复测通过，最终逐项验收为 610/610。
- v619 现在先等待音频及 BASS 起播就绪，不把大谱面解码耗时误报为播放失败。位置断言与 v637 对齐：允许 IPC 重锚定产生小于 5ms 的瞬时回退，同时要求 120 帧净前进超过 50ms；不恢复已删除的视觉高水位，生产播放算法未改。
- v559/v560 仍因上述外部原生依赖缺失而未执行，因此完整历史套件的本机验收保留该环境限制。


## v661 — 清理无法定位的最近难度记录
- 新增 `pruneMissingRecents`，主进程在启动恢复和构建最近难度菜单前检查文件是否仍存在；改名、移动或删除导致的失效记录会从 `settings.json` 抹除，保留有效记录的顺序。
- Songs 内记录继续按 `songsDir + folderRel` 定位，外部谱面按 `folderAbs` 定位；只有实际移除记录时才回写设置。
- 纯函数测试与 v77/v94 回归通过。真实 Electron 以“首条改名后缺失、次条有效”的记录启动，确认缺失项被删除且次条难度自动打开。

## v662 — B4 转贝塞尔保留原红锚点
- 根因是 v587 的 `mergeSmoothJoints` 会把近直线的原红锚点接点合并成单个白锚点。B4→B 转换现在关闭该合并，仅在每个原分段内部做高阶拟合。
- v662 使用最容易被旧逻辑合并的两段近直线验证原 `(100,0)` 重复点仍保留；v387/v388/v587 同步新语义并通过。

## v672 — Timing Lab：自动变速整数 BPM 测量接入 + 专业音频工作台界面
- 旧测速对话框的浏览器内 DSP/Worker 路径已由 Timing Lab 取代：渲染端 `timingClient.ts` → `/api/timing/analyze` NDJSON 进度流 → `server/timingCore.mjs` → vendored `python_timing/osu_timing/worker.py`（HPSS onset + Beat This! final0 + 整数 BPM 动态规划）。Electron 主进程内嵌服务器与 Vite dev middleware 共用同一 bridge。
- `BpmDetectDialog.tsx` 重做为工作台式界面：分析参数条（Refine seed / Auto scan、Density、Gap fill、Retune BPM）、DAW 风波形+速度阶梯总览 canvas（置信度着色红线、选中段高亮、播放头、缩放）、可筛选候选列表、逐条 inclusion/exclusion、红线检查器（offset/BPM/beatLength/RMS/p90/警告）与二次确认应用。应用后只替换红线；继承绿线逐字保留。
- 新增 `TimingOverview.tsx`、`timingClient.ts`、`timingLab.ts`；Electron/Vite bridge `server/timingCore.mjs`、类型声明；vendored `python_timing/osu_timing` 与 `models/final0.ckpt`。未修改原歌曲音频/谱面文件。
- `node verifier/v672/check.mjs`：纯函数（分级/汇总/范围替换/WAV fallback/NDJSON 分片）与源码接线、路径约束、health、模型和截图产物通过。真实 Electron `node verifier/v672/cdp.mjs`：当前歌曲 29 红线种子 → final0 + Balanced 产出 39 条候选；选中 #22 低置信红线显示 Review/警告；eye 排除/恢复使 39→38→39；第一次 Apply 只弹确认（29 old red lines → 39），第二次才应用到隔离内存谱面，确认 red=39、green=167 且 167 条绿线逐值不变；重新打开切 Auto scan 后无种子 DP 产出 42 条候选且标记 AUTO。截图：`verifier/runs/v672-timing-lab.png`（主界面）、`-review.png`（低置信复核）、`-confirm.png`（替换确认）、`-full.png`（真实应用全窗）。

## v673 — Timing Lab 多语言
- `BpmDetectDialog.tsx` 的标题、分析方式/密度/选项、进度流水线与阶段提示、主图标题、检查器指标、警告、候选筛选、空状态、tooltip、确认条、按钮及错误提示全部改用 `useT()` 的静态词条（111 个调用 key）；`TimingOverview.tsx` 的 canvas 轴标题/提示和 aria-label 也接入 `tNow`/`useT`，切换语言时重绘 canvas。
- `src/i18n/dicts/zh-CN/timing.ts` 新增完整简体中文译文并移除被新界面取代的 18 个旧 `timing.bpmdetect_*` 闲置 key；`s2t.ts` 补齐新增用字与「复核→複核」术语。现有 zh-TW 自动转换链无需单独维护整份词条，英文仍以内联原文为默认。
- `node verifier/v673/check.mjs`：111 个静态调用 key 均有译文、英文默认一致、占位符保留、无散落 CJK 字面量、canvas 订阅语言；esbuild 实跑三语 `translate()`/`s2t()`（含 `{n}` 插值与确认条）。`node verifier/v673/cdp.mjs` 在真实 Electron 中打开 Timing Lab 后即时切换 **English → 简体中文 → 繁體中文 → English**：DOM、tooltip、确认条、按钮和 canvas aria 同步更新，中文/繁体/英文与 39 条候选正常显示，取消后仍是 red=29、green=167、dirty=false。`verifier/v346/check.mjs`、`v672/check.mjs`、`v673/check.mjs`、ESLint 与 `npm run build` 均通过。
- 截图：`verifier/runs/v673-timing-lab-zh-CN.png`（简体中文主界面）、`v673-timing-lab-full-zh-CN.png`（真实应用全窗）、`v673-timing-lab-zh-TW-confirm.png`（繁體中文确认态）。

## v674 — Timing Lab 配色回归原编辑器
- 移除 Timing Lab 的蓝色 `slate/sky` 表面：对话框根 `#1b1b24`（与 DraggableDialog 一致）、参数/检查器/汇总条 `#20202b`、主图与候选列表 `#16161d`、运行区/输入槽 `#101016`；边框与文字改用白色透明度层级，取消/次要按钮改为原对话框 `#2c2c38` / hover `#3c3c4c`。
- 主要操作回归原编辑器主色：品牌标记、Re-analyze/应用按钮 `#e6437d`（hover `#f0558e`），选中方式/密度/候选红线/检查器编号用同色系粉色；警告仍琥珀、错误仍玫红、试听/播放头仍黄色。
- Canvas 由深蓝渐变改为中性炭黑/紫灰渐变与白色透明网格；波形、整数 BPM 阶梯、BPM/RMS 遥测保留原编辑器青色 `#4dd8ff`，不改变任何数据语义。
- `node verifier/v674/check.mjs`：确认无旧海军蓝硬编码/无 slate/sky/blue 表面、原色 token、数据青色与语义色保留、截图产物。真实 Electron `node verifier/v674/cdp.mjs` 读取 computed color：根 `rgb(27,27,36)`、选项条 `rgb(32,32,43)`、主图/列表 `rgb(22,22,29)`、运行/应用按钮 `rgb(230,67,125)`、选中行 `rgba(230,67,125,.15)`；canvas 像素 `[23,23,31]` 为中性炭黑。三语切换与 29 红线/167 绿线未变回归同时通过。
- 截图：`verifier/runs/v674-timing-lab-zh-CN.png`（简体中文主界面）、`v674-timing-lab-review-zh-CN.png`（粉系选中 + 琥珀警告）、`v674-timing-lab-en.png`（English）、`v674-timing-lab-zh-TW-confirm.png`（繁體中文确认态）、`v674-timing-lab-full-zh-CN.png`（真实应用全窗）。

## v675 — Timing Lab 文案改为 mapper 可理解的说法
- 去掉界面上的 `RMS`、`P90`、`DP`、`seed`、`HPSS`、`flux`、`inference`、`residual`、`confidence`、`phase` 等实现术语。后端字段/权重与算法不变，只改面向用户的英文默认文案、zh-CN 译文与自动繁体转换用字。
- 指标改为 **平均偏差**（原 RMS：这一段实际拍点与红线的平均距离）、**较大偏差**（原 P90：90% 的拍点偏差不超过它）、**整体偏差**（原加权 RMS：整首歌的综合贴合程度）；三个指标悬停都有纯中文解释。警告改为“建议在此补一条红线 / 拍点不够清晰 / 这一段很短 / 红线重叠 / 未能自动补线”，并提示“以试听为准：听起来更自然才保留，否则在应用前排除”。
- 进度与选项也人话化：读取音频、追踪拍点、细化红线、检查对齐；去掉 FINAL0/model 就绪徽标文字，改“节拍分析已就绪”；`Refine seed` → `Refine current` / 细化现有谱面；`Density` → `Extra Lines` / 补线倾向（少补线 / 均衡 / 多补线）；`Gap fill` → `Add missing lines` / 自动补线；模式标签 `SEED REFINED` → `BASED ON CURRENT` / 基于现有红线；速度地图 → 速度变化图。
- `node verifier/v675/check.mjs`：静态扫描全部 Timing Lab t()/tNow() 英文默认与 zh-CN 译文无禁止术语、旧模型代号不再渲染、三个指标 hover 释义存在、截图齐全。真实 Electron `node verifier/v675/cdp.mjs`：三语实时切换后中/繁/英可见文本均无实现术语，平均/较大/整体偏差与试听警告可见，tooltip 有解释；原配色、39 候选、取消后 red=29/green=167/dirty=false 保持。v672/v673/v674/v675 检查与截图回归、v346、ESLint、`npm run build` 通过。
- 截图：`verifier/runs/v675-timing-lab-zh-CN.png`（新主界面）、`v675-timing-lab-review-zh-CN.png`（“建议在此补一条红线”警告）、`v675-timing-lab-en.png`（English）、`v675-timing-lab-full-zh-CN.png`（真实应用全窗）。

## v676 — 修复打包 exe 的 Timing Lab（ENOTDIR）
- 根因：`v672` 把 `appRoot` 当成 `__dirname/..`。开发时它是 app 目录；打包后它是 `resources/app.asar`（真实文件，不是目录），用它作 Python `cwd` / `timing_cache` 基目录会得到 `ENOTDIR`。同时原 `electron-builder.yml` 未携带 `python_timing` 与 `models/final0.ckpt`。
- 新增 `resolveTimingEnginePaths`：开发模式保持 app 目录 + app 缓存；`app.isPackaged` 时用 `process.resourcesPath` 作为真实工作/资源根，引擎 `resources/python_timing`、模型 `resources/models/final0.ckpt`，缓存写 `app.getPath("userData")/timing_cache`。主进程在 `app.whenReady()` 后解析路径并传给 timing handler。
- `electron-builder.yml` 的 `extraResources` 新增 `python_timing/osu_timing/*.py` 与 `models/final0.ckpt`。重新用 electron-builder 26.15.3 生成 portable exe，并覆盖 `release/osu! Map Editor 0.1.4.exe`（192,126,995 bytes，SHA-256 `3E62E4CA8263ECE9342E851257256D0B5422CA5BF1C9A550045FAC0B4F8BC6FE`）及 `release/win-unpacked`。
- `node verifier/v676/check.mjs`：dev/packaged 路径解析、asar 隔离、builder extraResources、实际 release 资源文件、portable 大小与本次运行结果全部通过。真实打包验收 `node verifier/v676/cdp-packaged.mjs`：分别用 win-unpacked exe 与最终 release portable exe 启动，health 显示模型/Python 来自解包后的 `resources`（路径不含 app.asar）、缓存位于隔离 userData；同一首歌实际生成 `beat_this_final0.npy` + `features_sr22050_hop64.npz`，界面从 loading 到完成产出 **39 条候选**、显示“平均偏差/较大偏差/整体偏差”与新警告，截图正常。未修改原谱面。
- 打包验收截图：`verifier/runs/v676-packaged-zh-CN.png`、`v676-packaged-review-zh-CN.png`；全窗 `v676-packaged-full-zh-CN.png`；运行证据 `verifier/v676/last-run.json`、`release-run.log`。
- 注：打包 exe 仍调用本机 `python` 及已安装的 `torch / beat_this / librosa` 等 Python 依赖；此次修复的是打包路径/随包资源缺失，不是把 Python 运行时一起自包含。

## v677 — 补全免费分发所需的第三方许可声明
- 新增根目录 `THIRD_PARTY_NOTICES.md`：记录随 exe 的 Beat This! `final0` 权重来源/哈希、JKU Linz 版权、**MIT 全文**以及上游关于部分训练音频版权/限制 CC 的提醒；标注 `python_timing/osu_timing/*.py` 为本项目原创代码按根 MIT 发布；列明未随 exe 打包的 Python 运行时依赖（beat-this/torch/torchaudio/librosa/soundfile/numpy/scipy）与系统 ffmpeg 的许可。免费、≤10 人分发仍保留 MIT 版权与许可声明，本声明已随包提供。
- `NOTICE` 增加 Timing Lab 归属段并指向完整声明；`electron-builder.yml` 将 `LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES.md` 以 extraResources 复制到 `resources/licenses/`。重新打包后的 portable exe 为 192,169,941 bytes，SHA-256 `ACBAB1A458893C9E5451ED11507198FA834A58B44E03937BE02CC07407FC093E`。
- `node verifier/v677/check.mjs`：核对声明含 MIT 全文、版权行、final0 哈希、自有代码归属、运行时依赖清单和 exe 配置；`release/win-unpacked/resources/licenses/` 三份文件与根目录逐字一致。真实 `node verifier/v676/cdp-packaged.mjs` 重跑最终 portable exe：解包后的 resources/licenses 三份文件存在且可读，同时分析仍产出 39 条、缓存正常。该次打包运行证据在 `verifier/v676/last-run.json`（含 licenseRoot/licenseFiles）和 `verifier/v677/packaged-run.log`。

## v678 — 修复自动扫描把半速→逐拍切换误报为 220 BPM 红线
- 用户截图参数为 `Auto scan + Fewer lines`。Beat This! 在约 446.3s 从半速报拍切回逐拍，原始峰值 446.328/446.654/446.980 已是连续的 180 BPM 实际拍点；旧 `expand_unit_beats` 的 7 间隔中位数仍 ≥0.575s，于是又给这些已经很密的相邻峰值插入合成中点（权重 0.25），制造出约 163ms 的假子拍。动态规划为了解释这 5 个混合观测，选择了一条 `446535ms / 220 BPM`、平均偏差 86.4ms、较大偏差132.2ms 的短红线。它不是音频里的真实变速，而是拍点扩展产生的假阳性。
- `beats.py` 的 `expand_unit_beats` 新增 `dense_interval_ratio=0.6`：只有当前原始间隔本身也足够稀疏（`d[i] >= dense_interval_ratio * local_median`）才插中点；半速→逐拍切换时已接近整拍间隔的真实峰值不再被拆成子拍。普通半速区间仍正常补中点。H 工作区 `osu_timing/beats.py` 同步。
- 修复后同一首、同样 `Auto scan + Fewer lines`：33→**30** 条候选，假的 `07:26.535 / 220 BPM` 消失，尾部从 `05:47.893 / 180 BPM` 稳定延伸到曲尾；整体偏差约31.8ms、BPM范围93–210。`Auto scan + Balanced` 由44→38，Seeded `Balanced` 仍39条但早期换速更稳：`198/192/190`→`198/191/188`，整体偏差31.61→30.95ms，提醒数不变；这是修复假合成拍后 DP 得到的更干净整数BPM路径。
- `node verifier/v678/check.mjs`：合成“半速→逐拍→半速”序列断言密集切换不再产生3.465/3.795s假中点，普通半速中点仍存在；真实 Electron `node verifier/v678/cdp.mjs` 用截图参数验证30条、无07:26.535/220、末段180稳定；同时修正 v672 的自动模式测试（此前误在按钮 disabled 时点击，实际测成了再次细化），现在等按钮可用后验证38条AUTO。`expected-bpms.json` 更新为修复后的39条序列，实际 Electron v672 复核通过。
- 已重新打包并将修复带入 exe：`release/osu! Map Editor 0.1.4.exe` 为 192,169,914 bytes，SHA-256 `0A362527394F8856869BFD8499D3EEE27E9331867F408185B3168CA398B0FBAD`；`release/win-unpacked` 同步。`node verifier/v676/cdp-packaged.mjs` 从最终 portable exe 再次实际运行成功（39 条 seeded、结果/许可文件正常，证据刷新到 `verifier/v676/last-run.json` 和 `verifier/v678/packaged-run.log`）。截图：`verifier/runs/v678-auto-conservative-zh-CN.png`（修复后同参数：30条，尾部05:47.893/180稳定）、`v678-auto-conservative-full-zh-CN.png`。

## v679 — Timing Lab BPM 上下限可编辑
- 顶部原先只读的 `80–220` 改为两个可编辑数字输入：最低 BPM（40–300）、最高 BPM（40–400），支持键盘/上下箭头/鼠标滚轮或直接输入；合法修改会更新分析 options 并传入 `minBpm/maxBpm`。最低不得高于最高；空值/越界/顺序错误时对应输入框红色、显示原因、Analyze/Re-analyze 按钮禁用且不会丢弃当前结果；失焦后非法草稿恢复上次有效值。范围提示说明用于自动测速与新增红线建议；细化现有谱面时原始种子 BPM 仍可保留（仅影响新补线与重调候选）。
- 三语新增4个 key（英文默认 + zh-CN 译文 + zh-TW 转换用字）。`node verifier/v679/check.mjs` 检查控件/数值/校验/截图；真实 Electron `node verifier/v679/cdp.mjs` 在隔离谱面设 Auto+Balanced 为 150–200：实际结果 **34 条**、全部 BPM 在150–200且边界150/200都出现；设为150–120时 `aria-invalid=true`、显示错误、Analyze 禁用且当前34条不丢；恢复200后可用。`verifier/v346/check.mjs`、v678、v673、v675、v674、ESLint、build均通过。
- 截图：`verifier/runs/v679-bpm-bounds-zh-CN.png`（150–200 实际结果与可编辑输入）、`v679-bpm-bounds-invalid-zh-CN.png`（非法范围提示与禁用按钮）、`v679-bpm-bounds-full-zh-CN.png`。运行结果 `verifier/v679/last-run.json`。已重新打包并覆盖 `release/osu! Map Editor 0.1.4.exe`（**192,132,510 bytes**，SHA-256 `650BB7BA2FD43BEDF04BAB6C451732458590ABEB290690A669088BC7BD209491`）与 `release/win-unpacked`；真实 `node verifier/v676/cdp-packaged.mjs` 从最终 portable exe 跑通（39 条 seeded、许可文件正常、截图刷新到 `v676-packaged-*.png`，证据在 `verifier/v676/last-run.json` 与 `verifier/v679/packaged-run.log`）。v676/v677/v678/v679 检查、v346、v673、v675、v674、ESLint 均通过。

## v680 — 恒速曲被自动扫描拆成多条红线的根因修复
- 用户给的 `beatmap-638834346248412342-audio/audio.mp3`：136.44s，对应谱面 2 条相同的 **232 BPM** 红线。Beat This! 的原始峰值多数是半速（间隔中位516.5ms=116 BPM），但在约30–35.5s、54.6–55.2s、57.2–57.8s、59.3–59.8s、87.7–89.3s 又切回逐拍（约259ms）。旧固定 `sparse_ratio=0.575s` 把516ms流当作已经是逐拍，于是**完全没有补中点**；DP在80–220范围内找不到232，只能拼出117/109/116/220/121/131…共14条假分段。
- 根因一（半速阈值绝对值）：`expand_unit_beats` 现在先检测稳健的双峰八度结构——多数原始间隔紧贴中位M（MAD≤8%M、≥65%在±12%M）且≥max(5%,8个)间隔落在M/2±12%。此时把稀疏阈值降为 `M*0.6`，只在半速间隔补中点；逐拍258ms间隔不插值，普通恒速116或变速曲保持原阈值。该曲得到479个观测、220个合成中点，232 BPM整曲拟合平均25.0ms。
- 根因二（DP过拟合抖动 + 96拍上限）：`_solve_dp` 的 `max_len=96` 迫使长曲至少切成多段，相邻片段的抖动又让整数BPM在232附近抖成233/231/224/217等，旧合并只认同BPM所以留下多条。`segment.py` 新增 `detect_constant_tempo`：若单一整数BPM在整条脉冲列上 `RMS≤min(45ms,12%拍长)` 且 `P90≤min(80ms,25%拍长)`，优先返回单一红线（八度等价谐波取较慢BPM，避免把真116无谓翻倍）。`auto_segments` 直接采用；`refine_seed` 在所有种子BPM都等于该恒速时不再做局部过拟合拆分。
- 根因三（默认范围太窄）：默认允许范围从 80–220 调整为 **40–300**（`TIMING_DEFAULTS`、timingCore DEFAULTS、Python CLI 同步；仍可在 v679 输入框调整40–300/40–400）。对上述232 BPM曲，旧默认220数学上不可能输出真正红线。
- 真实 Electron `node verifier/v680/cdp.mjs`（隔离 recents 指向该曲）：Refine current 保留2条232种子（不再误拆成233/218等）；Auto+Balanced 现为 **1条** `00:00.063 / 232 BPM / 平均偏差25.0ms / 较大偏差25.3ms / 稳定`，范围232–232。旧版同一操作14条。`node verifier/v680/check.mjs` 新增合成半速→逐拍→半速序列断言（20个应补半拍全部补齐、输出间隔~258.5ms）、抖动恒速232必须识别、120→165变速必须不被强制恒速。既有变速曲v672/v678/v679回归仍通过（39/30/34）；v679范围输入在40–300默认下150–200仍得34条全部受限。截图：`verifier/runs/v680-constant-232-zh-CN.png`、`v680-constant-232-full-zh-CN.png`。
- 测试脚本现在都显式把隔离 profile 的 recents 指向对应回归曲，避免真实用户最近打开的歌变化影响验证。已重新打包并覆盖 `release/osu! Map Editor 0.1.4.exe`（**192,158,736 bytes**，SHA-256 `5EBE4A2B136E0FF2E8A8DD0B455D773D7E10EB2A7B598675D75F16F5D873591B`）与 `release/win-unpacked`；`node verifier/v676/cdp-packaged.mjs` 从最终 portable exe 实测成功（39条 seeded、许可文件正常，证据刷新 `verifier/v676/last-run.json` 与 `verifier/v680/packaged-run.log`）。v346/v672/v674/v675/v676/v677/v678/v679/v680 检查、ESLint 与 build 通过；H 独立工具 4 个 unittest 通过。

## v681 — Crystal Gravity（680.5s）结尾两根变速红线丢失
- 报告曲 `Tanchiky vs. siromaru - Crystal Gravity [Ultimate Extended Version]` 原地图5条红线：`77ms/178`、`206369ms/89`、`207717ms/178`、`578503ms/194`、`637884ms/210`。结尾两个变速是 **09:38.503→194 BPM** 与 **10:37.884→210 BPM**（不是最后一根210未识别，而是194/210区域被拆散/漏掉）。
- 根因一：v680 `detect_constant_tempo` 只看整曲加权RMS/P90。整曲大部分178 BPM，尽管最后约20%已是194/210，178网格仍得到 RMS35.6 / P90 40.0，被误判“恒速曲”，Auto直接压成单一`178`红线（结尾两根完全消失）。现在额外按连续32个观测分块检查最坏一块的RMS（须≤min(70ms,25%拍长)）；本题178在尾部出现了~100ms的块误差，判为非恒速。这同时阻止恒速快路径吞掉真正的结尾变速。
- 根因二：Beat This! 到约655s以后又把210 BPM逐拍输出切为半速（原始间隔约570–581ms），旧 `sparse_ratio=0.575s` 恰好高于570ms，**不再补中点**；观测退化成104/105 BPM，DP把最后210线拆成104/210/105等碎片。默认稀疏阈值从0.575调到 **0.56s**（v678密集保护不变），本曲有效观测1981→2008、合成中点199→226，655s后完整还原210。对真实慢拍89等原种子仍保留。
- 根因三：210 BPM结尾的Beat This拍点抖动很大，整段原始拟合 RMS47.3ms/P90118ms，局部DP把同一个已标注210线分成200/210/206/210。细化现在只在“所有候选BPM均在种子±5%内、且种子BPM本身仍覆盖≥60%拍点”时视为抖动过拟合，保留原映射的210红线；真正变到不同幅度BPM或种子已非多数的细化仍照常拆分。结果保留原地图5条BPM：`178/89/178/194/210`，末尾两条细化到 `09:38.541 / 194 BPM / RMS20.3ms` 与 `10:37.928 / 210 BPM / RMS47.3ms`；210仍如实标“需复核”（拍点较抖），不是伪造稳定。
- 真实 Electron `node verifier/v681/cdp.mjs`：默认 `细化现有谱面 + 均衡` 得到恰好5条，不再输出碎片；无种子 `自动扫描` 的恒速误判已解除、候选包含194和210，但这类长且节奏复杂的曲目 Auto 仍是粗扫，会多候选，已有时序的谱面应使用默认的细化模式。截图 `verifier/runs/v681-crystal-refine-zh-CN.png`、`v681-crystal-refine-full-zh-CN.png`，数据 `verifier/v681/last-run.json`。
- 新阈值对既有回归的很小变化：v672种子细化仍39条（第30条由131→154，已更新期望）；v678 Auto+Fewer lines由30→29条（末尾仍 `05:47.893/180` 稳定、无假220）；v679 150–200范围由34→33条；v680恒速232仍1条232。v672–v681所有检查、v346、ESLint、build、H 4个unittest通过。
- v681打包：**192,121,208 bytes**，SHA-256 `DD897A8B8E7F2FC079D9F3F76A677A65411202438FA079DF08B6944FF1ECADDF`。打包时旧版 `release/osu! Map Editor 0.1.4.exe` 正被用户打开的进程占用，未中断它，也未覆盖该锁定文件；新 portable exe 交付在 `release-v681/osu! Map Editor 0.1.4.exe`。`OSU_PACKAGED_EXE=<该路径> node verifier/v676/cdp-packaged.mjs` 已真实从新 portable 解包运行通过（39条 seeded、许可/模型/Python路径正常），证据 `verifier/v676/last-run.json` 与 `verifier/v681/packaged-run.log`。v676/v677 的打包检查改为校验实际最后运行的 portable 路径与其大小，以免锁定时仍误测旧exe。关闭正在运行的旧版后，用 `release-v681` 的新 exe 测试；下次未锁定时可再复制覆盖 `release`。

## v682 — 自动扫描候选整理（第一阶段）
- 对 Crystal Gravity，v681 Auto 有24条碎片（原始DP片段就是24条，去掉至少21条硬切段的理论下限后仍有额外过拟合）；真实原因已在 v681 回复说明：96拍强制切段、逐段自由选整数BPM/重置相位、短高误差点被强迫吸收、无种子先验。
- 本版只整理 `auto_segments` 的候选输出，不改变DP生成、细化和恒速快路径；目标是以低风险压缩碎片，而不是伪装成更聪明的全局分段。
- 规则：① 内部短于24拍且本段RMS>60ms的高误差片段，视为异常拍点收集器，不单独给红线，由相邻稳定段跨接重拟合；② 短于16拍的低误差偏移，若前後两段BPM相差≤2%，视为同速两侧的八度/相位抖动并吸收；③ 相邻BPM差≤3%的传递簇合并，以拍数加权得代表BPM，再在±3整数内选重拟合RMS最低者；④ 原映射已有红线的 Refine 模式完全未动。
- 真实 Electron Crystal Auto+Balanced：**24 → 3条**，`00:00.017 / 178 BPM / RMS8.5ms`、`09:39.293 / 194 BPM / RMS32.4ms`、`10:41.979 / 210 BPM / RMS45.6ms`；仍然只保留三个主要tempo平台，结尾210仍标需复核；短促的89未被Auto保留（它一直是可选的短促变速，用Refine可得到原5条）。Auto现在是粗粒度3条，不再是24条碎片。截图 `verifier/runs/v682-crystal-auto-zh-CN.png`、`v682-crystal-auto-full-zh-CN.png`；`verifier/v681/last-run.json` 的 autoRows/autoRowsText/autoBpms已更新。
- 回归影响：Crystal默认细化仍5条 `178/89/178/194/210`（v681 cdp已重跑通过）；Halloween Auto Balanced **38→27**、Fewer lines **29→23**、Sensitive **49→34**、用户限定150–200 **33→19**，尾部仍是 `05:47.893/180` 稳定且无假220，种子细化仍39条；恒速232仍1条232。由于150那条被整理进153族，v679边界断言改为仍严格在150–200且上边界200可达，footer显示整理后的实际范围153–200。v672–v682 checks、ESLint、H 4个unittest通过，`node verifier/v682/check.mjs` 新增验收。
- v682打包并覆盖成功（旧运行进程已退出）：`release/osu! Map Editor 0.1.4.exe` 与 `release-v682/osu! Map Editor 0.1.4.exe` 均为 **192,122,844 bytes**，SHA-256 `73F7D4B43ACFDB2DB80860AF3075A025FEA4CA288B4B33BF4E2D6D35EA9E914C`；分发包内含 `v682: consolidate` 的新 `segment.py`。默认 `node verifier/v676/cdp-packaged.mjs` 从最终 `release` portable exe 实测通过（39 seeded、新Python/模型/许可路径正常），证据 `verifier/v676/last-run.json`（exe已指向新包）与 `verifier/v682/packaged-run.log`。旧 `release-v681` 保留为上一版回退包。Auto本次只是第一阶段启发式整理，并非已实现完整的第二/第三阶段全局分段与八度优化；Auto适合粗略查看，已有timeline仍推荐默认细化。

## v686 — 滑条放置：有红锚点后整条强制 Bezier（stable 语义）
- 反馈：soulten 2026-12-22 18:00「預拉滑條時 stable有錨點之後 滑條曲線會強制變成貝賽爾（現在版本的編輯器要放兩個白點後才會變成貝賽爾 然後新放一個錨點後會重製）」+ 4 张 stable 拖滑条截图。
- 根因：`computePendingPath` 始终按红锚点分段并给每段独立推断类型（1-2 L / 3 P / 4+ B），所以红锚点后只有 1 个白点+光标时仍走 P，新放红锚点又把新段重置为 L。stable 一条滑条只有一种类型：出现红锚点后整条即为贝塞尔。
- 修复：`PendingPathResult.anchorForcesBezier = hasRed && !bspline`；`computePendingPath` 各段求值改用 `anchorForcesBezier ? 'B' : inferSegmentType(s.length)`。有红锚点时 EditorCanvas 的放置幽灵与 `finishSlider` 都跳过 v75 的 `preserveArcsForBezier`（否则 3 点段又被转成圆预设，和预览不一致），写回纯 B 控制点；无红时 3点→P / 4+→B / 2点→L 原语义不变，手绘 bspline 仍走自己分支。
- 验证：`node verifier/v686/check.mjs` — 红锚点后 3 点段 raw 与 Bezier 完全一致、偏离旧 P 弧 (>8px)、经过二次贝塞尔中点；再放新红锚点仍是 B；无红 3点 P / 4点 B / 2点 L、红锚点加倍、手绘 bspline 不受影响；幽灵/finishSlider 跳过弧转换的接线断言。v15/v75 通过。

## v687 — 批量复制「缩放/份」曾改为始终作用于滑条（v691 已按用户更正撤回）
- 反馈：soulten 2026-12-22 18:39「怎麼縮放沒有效果」+ 批量复制截图（縮放/份=2.544、72 份、旋轉27°、未勾「添加綠線縮放滑條」）。
- 根因：v116 的 `k = slider && !scaleSlidersGreenLines ? 1 : s` 把滑条几何缩放绑在「加绿线」勾选框上；用户只改「缩放/份」时滑条完全不缩放。
- 修复：`computeDuplicate` 所有非转盘物件统一 `k = s`（滑条头/全部 curvePoints/`length` 同步 ×s，仍先绕锚点缩放→旋转→平移、s 下限 0.1）。`scaleSlidersGreenLines` 只保留「是否添加补偿绿线（头SV×s/尾还原，保持时长）」含义；勾选框中英文副文案改为「缩放时加绿线 (保持滑条时长)」；s=0 时结果保持原样。v116 旧断言按新语义更新。
- 验证：`node verifier/v687/check.mjs` — 用户场景 s=3.544/旋转27°时控制点与 length 同步放大、未勾绿线不生成补偿线；选区中心锚点、B 曲线多控制点、s=1 原样、下限0.1、开关不改变几何、勾选仍生成头尾补偿绿线；断言旧门控已移除。v116 通过（tests.ts 期望已同步）。

## v688 — 弹簧锚点（插入锚点）超密集记忆参数不再一打开就冻结
- 反馈：soulten 2026-12-22 18:50「一點彈簧功能就會凍結 (記憶了之前太密集導致凍結的設定)」+ 18:49 的 6s 屏幕录像（光标在 Inspector「插入錨點 (彈簧)」，点后即将白屏）。隔离 Electron 基线测量：5000px 主滑条 1/64 拍参数打开浮窗生成 9142 个控制点（5000px 1/128 达 18286 点）；多规则/极大模板/记住的密集规则会把同步预览展开成海量节点。
- 修复：`anchorStamp.ts` 新增 `ANCHOR_STAMP_LIMITS = { maxRules: 24, maxWork: 4000, maxTemplatePoints: 2048 }`；`computeAnchorStamp` 每个候选印章按 `tpl.points.length + 2` 累计工作量，超 `maxWork` 立即返回空预览 + `too_dense` 警告（不分配/不渲染海量节点）；超大模板直接跳过并警告；`normalizeAnchorStampParams` 把旧存档规则裁到 24 条；浮窗规则数达到上限禁用 Add rule。警告文案 zh-CN + 英文默认均接入。
- 验证：`node verifier/v688/check.mjs` — 纯函数：500px 1/64 拍仍正常生成 228 个印章；50000px 密集配置 0.3ms 内拒绝并返回 too_dense；多规则累计同预算；超大模板跳过；30 条旧规则裁到24且补全 uid/rotate/默认模板；步长<1px 旧跳过保留。真实 Electron：普通密度预览 138 点、28ms 打开；记住的密集参数打开 16ms、预览节点 0、出现可操作警告、Apply 禁用、事件循环 6×20ms 定时器 120ms（此前记录为 `verifier/v688/measure.mjs`）。

## v689 — 打开「自定义控件布局」卡顿/无限膨胀修复
- 反馈：soulten 2026-12-22 21:43「打開這個頁面會很卡」+ 自定义控件布局截图（列表: tab compose/setup/timing/volume…）。
- 根因：布局编辑器只过滤 `dialog.ui-layout-editor.item.*`，但树里的 `UiAutoControl` 每次渲染又注册 `group.*` 等派生 ID 进 `UI_CONTROLS`；注册触发 emit → 列表重新包含这些新 ID → 又渲染又注册，无限膨胀。基线 Electron：节点 532 → 1012 → 1412（继续增长），事件循环 5×20ms 定时器被拖到 623ms。
- 修复：`uiControlTree.ts` 导出 `isUiLayoutEditorOwnControl(id)`；`UiLayoutEditor` 从 UI_CONTROLS 列表排除整个 `dialog.ui-layout-editor` 作用域；`UiControlTree` 二次过滤作保险；`collectButtonTexts()` 一次扫描 `[data-ui-id]` 建 text map（替换每按钮整页 querySelectorAll 的 O(N²) 查询），`currentButtonText(control, texts)` 保持名称。
- 验证：`node verifier/v689/check.mjs` — 纯函数边界（根/item/group/search 排除，普通控件与其他弹窗保留）；真实 Electron 打开后节点 363 → 363（0.5s 内不增长）、ui id 795 → 795、打开 42ms、5×20ms 定时器 100ms、列表无 `dialog.ui-layout-editor*` 自身项、搜索框正常。v537/v539 通过（旧断言按新过滤语义更新）。

## v690 — 在选中控制点后插入图形（圆弧环/正多边形环）+「多边形生成」输出多边形滑条
- 反馈：soulten 2026-12-22 18:30「加個功能 選擇滑條中的點 在點後生成圖形(正圓弧&正多邊形) 生成圓弧的時候可以多一個點用來調整大小」；18:43「正多邊形可以加這個功能」；19:03「生成多邊形滑條」+ 截图（現有多边形生成預覽 3 個單點）。用户确认：**同一条滑条内插入且前后所有锚点都保留**；圆弧中要有一个可拖的白色大小控制点。
- 新增 `src/osu/convert/shapeGen.ts`：`generateShapeAfterNode(o, nodeIndex, params)` 纯函数。流程：原曲线经 `sliderToBezierSegments` 统一成 Bezier 段（B 原样；L/C 保形转换；P 中间白点用 `splitBezier` 在弧上分割出新边界）→ 在选中控制点所在红锚点组末尾的边界处插入闭合环 → `segmentsToPoints` 写回新的 B 滑条（新 id，`length = sliderGeometryLength('B', final)`，不修改入参）。前后所有原始控制点/锚点按顺序保留，环的起点与终点均回到选中点以接回原路径。
- 圆弧：6 次闭合贝塞尔单段（7 控制点，单位圆模板 b=1.7,v=1.4,u=-29/15，实测径向误差 0.89% <1.5%）；起点切向延续原行进方向，`direction=±1` 控制圆心在左/右侧；**对面中间点 `insertAfter+4` 是白色控制点手柄**（非重复对）；应用后 `store.setSelectedNodes([[newId, handleIndex]])` 自动选中它，可直接拖动改大小。未走 4×三次分块（会把中间边界变成红锚点）。`rotate` 可相对切线偏转。
- 正多边形：`polygonLoopPoints` 从起点按原切线方向展开，支持 3–32 边、外接圆半径 5–2000px、n 角星/隔点数、转向/旋转；闭合回起点，顶点为红锚点重复对。B4/B 样条暂不支持并明确返回 `bspline` 错误，不静默损坏。
- 新增 `ShapeGenDialog`（testid `shapeGen`）：实时预览 (hide 原滑条 + 幽灵新滑条)、半径/边数/转向/星形/旋转字段、参数持久化 `shapeGen`、`applyConversion` 一次 undo；Inspector 单选滑条「生成」区新增 `shape-gen` 按钮（永久 UI 控件 id `inspector.shape-gen`，命令 `shape-gen`），`conversionDialog` 加 `'shapeGen'`。
- 「多边形生成」窗口：`PolygonParams.slider?`；新增输出单选 **多边形滑条 (默认) / 单点** (`DEFAULT_POLYGON_DIALOG_PARAMS.slider=true`，纯 `DEFAULT_POLYGON_PARAMS` 仍输出单点保兼容)；slider 模式把原顶点角序列连成闭合折线（B 类型，每顶点红锚点，首尾同点），n 角星与圈数照原走法；摘要随输出类型切换。旧 `useConversionPreview/saveParams/applyConversion` 接线保持；v64 的 union 正则兼容 `shapeGen`（v65/v36 同类正则同步）。
- 验证：`node verifier/v690/check.mjs` — 纯函数 50 断言：B 红锚点后插圆弧 (控制点保留、白色手柄距选点=2R、方向/位置、+周长≈188.5、不修改原滑条)；正四边形顶点角/闭合/红锚点/星形；L 转换保形；P 中间白点分割落在 (150,50)；错误边界；多边形滑条 1 条 B 滑条、8 控制点、闭合、长 141.42、n 角星/两圈。`npm run build` 后 `node verifier/v690/cdp.mjs` — 真实 Electron：打开 shapeGen 预览 11 curvePoints、改半径 60→30 后总长 557→368 实时更新、应用替换并选中白点 index6、undo 一键还原；选头点正六边形环 12 点闭合回头并接回原后缀；polygon 弹窗默认输出滑条、改 4 顶点后应用 7 curvePoints 滑条、切回单点 4 圆点；截图 `verifier/runs/v690-shape-preview.png`、`v690-shape-applied.png`、`v690-polygon-slider-preview.png` 已人工复核。

## v691 — 批量复制：滑条缩放改回「同时缩放滑条」显式勾选框（更正 v687）
- 反馈：用户 2026-12-23 22:28「缩放/份 现在始终作用于滑条（控制点、长度同步缩放）这个应该改成是否作用于滑条的勾选框」。v687 把滑条缩放做成无条件生效不符合预期。
- 修复：`duplicate.ts` 恢复 `const k = o.type === 'slider' && !p.scaleSlidersGreenLines ? 1 : s;` — 未勾选时滑条只旋转/平移 (仍受缩放/份的向量/旋转等正常变换)，勾选后头/全部 curvePoints/length 才同步 ×s 并补头尾绿线保时长。`scaleSlidersGreenLines` 默认仍 false。DuplicateDialog 勾选框副文案改为「同时缩放滑条 (加绿线保持时长)」/「Also scale sliders (add green lines to keep duration)」，行标签「滑条缩放」。单点不受该勾选框影响。
- 验证：`node verifier/v691/check.mjs` (npm run build 后) — 纯函数：未勾选几何/长度不变，勾选后 3.544x + 2 补偿绿线，单点仍缩放；Electron：真实勾选框默认 false，`缩放/份=1` 时第 1 份尾 356→456、长度 100→200，未勾选/再取消回到 356/100；v116/v687 旧断言已按最终勾选框语义更新。

## v692 — 没点选滑条时，悬停控制点也在右上角显示详细信息
- 反馈：soulten 2026-12-23 22:13「沒點選滑條時 游標放上滑條點 右上角也應該顯示詳細資訊」。
- 根因：`EditorCanvas.refreshHover` 非 Alt 分支仅在 `selObjs.length===1 && type==='slider'` 时计算 `hoverNodeRef`；未选中任何滑条时 `store.hoverNode` 永远为空 → `SelectionInfoPanel` 走 `No Object Selected`。
- 修复：非 Alt 且不满足「单选一条滑条」时，遍历当前可见/选中滑条 (`sliderAnchorInteractiveAt` 或已选) 用 `nearestNode(sliders, getStackOffsets(bm), cp, devicePxPerOsu())` 找最近的滑条控制点并上报 `hoverNodeRef` → `store.setHoverNode`；不改变物件/节点选区、不写谱面。右上面板已有 hover 分支 (`Slider Point #i/n` + x/y) 保持不变；原单选滑条悬停路径不变。
- 验证：`node verifier/v692/check.mjs` (npm run build 后) — 源码断言 + 真实 Electron：无选区悬停未选中滑条尾点 (200,120) → `hoverNode={objId:692001,idx:1}`、右上角 `Slider Point #1/1` `x:200 y:120`，选区/节点选区仍 0；移到空白 → hover null + No Object Selected；头点 #0/1 同样显示。旧 v316/v368 的 refreshHover 正则窗口由 2400→3600 适配新增长分支 (逻辑未变)，v381 通过。

## v693 — 滑条点悬停互动反馈（橙/红圆环）可在显示设置关闭
- 反馈：soulten 2026-12-23 22:14「點選滑條後的滑條點互動反饋應該要可以關掉 (剛剛因為這個框框一直瞄不準)」+ 截图：选中滑条后悬停控制点/锚点的橙色圆环把红锚点套住。
- 修复：`DisplaySettings` 新增 `sliderPointHoverFeedback` (默认 true；旧 localStorage 缺键 `!== false` 迁移为 true)；`DisplayPanel` 新增「滑条点互动反馈」开关行 (即时生效 + localStorage 持久化)；`EditorCanvas` 绘制 `hoverNodeRef` 悬停环的条件加入 `displaySettings.sliderPointHoverFeedback`。关闭只隐藏该互动环，`hoverNode` 仍上报、右上角悬停详细资讯与节点命中/拖动不受影响。
- 验证：`node verifier/v693/check.mjs` (npm run build 后) — 源码断言 + 真实 Electron：默认开，选中滑条悬停锚点出现橙环 (区域内橙色像素 753)，打开显示设置点开关后 flag=false 且写入 localStorage，橙色像素降为 702 (约 51px 悬停环消失；其他橙/黄选中描边不属于环)，`hoverNode` 与右上角 `Slider Point #1/3 x:180 y:120` 仍保留；重新打开环恢复；v346 i18n coverage 补 `互/挡/资/讯` 后通过。

## v694 — 批量复制「缩放/份」改为逐份连乘 (第 i 份 = (1 + 值)^i)
- 反馈：soulten 2026-12-23 22:37「对了 但又错了」— 勾选「同时缩放滑条」后，`缩放/份=-0.5` 时第 1 份 0.5x，第 2 份旧线性公式给 `max(0.1, 1 + (-0.5)*2)=0.1x`，比用户用「缩放」窗口套 0.25 还小一圈；用户期望第 2 份=0.25x（每份相对上一份乘算）。
- 修复：`duplicate.ts` 新增 `duplicateCopyScale(scalePerCopy, i) = max(0.1, max(0, 1+scalePerCopy)^i)`；`computeDuplicate` 与 `computeDuplicateScaleTiming` 都用它（几何与补偿绿线同口径）。`-0.5 → 0.5x, 0.25x, 0.125x…`；`+0.1 → 1.1x, 1.21x, 1.331x…`；`0 → 1x`；沿用原下限 0.1。DuplicateDialog 的公式提示改为「第 i 份 = (1 + 此值)^i (逐份连乘)」/「copy i = (1 + this)^i (multiply previous)」。SymSlider 的 `scalePerCopy` 仍是原独立算法与提示，不在本次范围。
- 验证：`node verifier/v694/check.mjs` — 公式场景 (-0.5/i=1,2,3 → 0.5/0.25/0.125；0.1连乘；0 默认；下限0.1；极端负值)；真实函数数据：滑条 `缩放/份=-0.5, 勾选滑条` → 第1份尾 306/长50，第2份尾 281/长25 (非旧 0.1x)；两圆点 228/284 → 242/270；补偿绿线 4 条 (头SV .5x/.25x、尾还原、时长500ms)；v116 checks 与纯测试按连乘更新通过。

## v695 — 批量复制「缩放/份」支持等比(连乘) / 等差(线性) 下拉枚举，缩放=0 时隐藏
- 反馈：用户 2026-12-23 22:40「应该通过下拉枚举框支持选择等差缩放和等比缩放两种模式，缩放不为0时才显示这个框」。
- 修复：`DuplicateParams` 增 `scaleMode?: 'geometric' | 'arithmetic'` (默认 geometric)；`duplicateCopyScale(value, i, mode)` — geometric `(1+value)^i` (v694)，arithmetic `1 + i×value` (v116 原线性式)，两者均沿用 0.1 下限；`computeDuplicate` / `computeDuplicateScaleTiming` 都传 `p.scaleMode` 保证几何与补偿绿线同口径。DuplicateDialog 在 `params.scalePerCopy !== 0` 时显示 `<select data-conv="scaleMode">`，选项 geometric「等比 (连乘)」/ arithmetic「等差 (线性)」；改变模式立即重算预览，公式提示随之切换；缩放/份 改回 0 时下拉隐藏但保留模式选择，再改非 0 重现。旧存档无 scaleMode 键时默认 geometric。
- 验证：`node verifier/v695/check.mjs` — 纯函数：默认 geometric；-0.5 等比 0.5/0.25/0.125，等差 0.5/0.1(下限)/0.1；+0.1 等差 1.1/1.2/1.3、等比 1.1/1.21/1.331；滑条等比长 50/25、等差长 50/10；补偿绿线等差第2份 SV=0.1x vs 等比 0.25x，尾还原。真实 Electron：缩放/份=0 时无下拉；设 -0.5 后显示且默认 geometric → 预览长 [50,25]；切 arithmetic → [50,10] 且公式提示变等差；回 0 下拉消失且两份长 [100,100]；再设 -0.5 下拉重现保留 arithmetic → 切回 geometric 恢复 25；v116/v691/v694 与 v346 通过。

## v696 — 批量复制实时预览：修改原始物件，副本跟着动
- 反馈：soulten 2026-12-23 22:50「要實時預覽」/ 22:53「我調了用來複製的基底 但是後面複製的物件不會隨著基底物件的改變而變化」+ 两张基底改动前后截图（后段预览仍停在旧形状）。
- 根因：`DuplicateDialog` 的 `objs` useMemo 只依赖 `[bm, store.selected, store.conversionDialog, store.historySeq]` 这些引用/代数；画布拖动物件、拖滑条节点时是原地修改同一个 HitObject 的 x/y/curvePoints/time/length，引用不变 → objs 不更新 → result/timing/scaleTiming 全部不重算 → 预览停旧值。
- 修复：每次渲染按当前 `store.selected` 从 `bm.hitObjects` 取 `sourceObjs` 并计算内容签名 `sourceSig = sourceObjs.map(o => JSON.stringify(o)).join('|')`；`objs = useMemo(() => sourceObjs, [bm, store.conversionDialog, store.historySeq, sourceSig])`。源物件任一字段变化 → sig 变化 → objs 新数组 → `computeDuplicate` / `computeDuplicateTiming` / `computeDuplicateScaleTiming` 同帧重算 → `useConversionPreview` 刷新副本预览；预览自身 `setConversionPreview` 的 emitSelection 不改源物件 → sig 不变，不循环（采样 version 18,20,20,21,21,21,21,21 收敛）。向量/镜像轴 effect 也通过新 objs 的身份跟随源锚点。
- 验证：`node verifier/v696/check.mjs` (npm run build 后) — 源码断言 + 真实 Electron：初始 2 份预览随源滑条 (100,120)；模拟拖动源滑条 (+40,+25) 调用 `commitDragFrame()` 后两份副本头/全部控制点立刻更新到 (140,145)、控制点 260→300；拖节点（尾控制点 +30,-20，length+15）后副本尾控制点/长度同步；源时间 +500ms 后第1份副本时间同步 +500；version 采样最终稳定无循环；关闭后预览清理。v65/v691/v695 通过。

## v697 — 检查更新加入小版本号 vNNN (本地 v696) 并显示在更新窗口
- 反馈：用户澄清「当前最新版其实是 0.1.4。这个检查更新功能需要再加上小版本号v696」→「需要通过小版本号来判断是否更新，且在更新窗口中显示这个小版本号」。
- 版本数据：`package.json` 增 `osuMapEditorBuild: 696`（`version` 仍 0.1.4）；`main.cjs` 读 `APP_BUILD`，`check-update` IPC 返回 `{current:'0.1.4', currentBuild:696, update}` 并调 `pickUpdateInfo(rel, APP_VERSION, APP_BUILD)`。Electron bridge 的 `ElectronUpdateResult` + update 增 `currentBuild`/`build`。
- `server/updateCheckCore.mjs`：`parseBuildVersion` 支持 `v696`/`v0.1.4-v697`/`v0.1.4+v697`/`v0.1.4 (v697)`/`v0.1.4 · v697`；`parseReleaseSemver` 从 release name 复合文本取主版本；`isNewer(latest,current,latestBuild,currentBuild)` 主版本相同时再比小版本（缺失按 0；主版本不同仍主版本优先）。`pickUpdateInfo` 远端名称有合法语义版本时优先 name（修正历史误写 tag=v1.0.4 / name=v0.1.4 的误报），小版本从 tag → name → body「小版本号/build」解析，返回 `{version, build, ...}`。推荐新 Release：tag `v0.1.4-v697` + name `v0.1.4`；也支持 tag `v697`+name `v0.1.4` 或 name `v0.1.4 · v697`。
- `UpdatePrompt.tsx`：`fmtVersion(v,build)` 统一显示 `v0.1.4 · v696`；徽章、更新标题(新版本)、当前版本行都显示小版本号（加 `data-update-new-version`/`data-update-current-version` 供验证）。跳过键 `versionKey(info)` 为 `0.1.4+v697` (无 build 时仍是原版本号串)，同主版本的新小版本不会被旧跳过记录压掉；测试钩子支持注入 current/currentBuild。
- 验证：`node verifier/v697/check.mjs` (npm run build 后) — 纯函数：build 解析各写法、696/697/无 build 比较、0.1.5 主版本优先、0.1.3 即使 build999 不更新；用真实 GitHub latest 数据 (tag v1.0.4/name v0.1.4/body 原文) 断言 `pickUpdateInfo(...,'0.1.4',696)===null`，tag `v0.1.4-v697`/`v697+name v0.1.4`/name `v0.1.4 · v697`/body 标记均得 build697 并可更新；同 696 不更新。Electron：真实 IPC 返回 currentBuild=696；注入新版本 0.1.4 · v697 → 徽章/标题显示 v0.1.4 · v697，当前行显示 Current: v0.1.4 · v696；跳过键 0.1.4+v697；697 被抑制、新 698 再次提示。v493 通过（旧断言适配 build 逻辑）。

## v698 — Alt 节点框选锁定本次手势第一次命中的滑条
- 反馈：soulten 2026-12-23 23:10「alt選取先選到的滑條獨佔算法好像有點問題」— 按住 Alt 从左到右框选时，随鼠标移动会先选中 A 滑条锚点、再变 B、再变 C，看起来很怪。测试谱面 `ariiol - typing feat. Kaai Yuki.osz` @ 01:39:922 (99,922ms)。
- 根因：`recomputeMarqueeSelection` 每次 mousemove 都从头算 `inRect0`，`firstFramedSliderId` 按「当前框内节点到框选起点的欧氏距离最近」重新选赢家；矩形变大后新进入的 B/C 节点若更近起点就换目标，没有手势级锁定。该谱面在 99,922ms 时 601–604 四条滑条锚点交互窗口都覆盖且曲线/锚点大量交叠，故很容易 A→B→C 跳。
- 修复：`NodeMarqueeState` 增 `lockedSliderId?: number | null`；`EditorCanvas.nodeAltPress` 新框选初始化 `lockedSliderId:null`，`syncMarqueeMode` 物件框→节点框也初始化 null。`recomputeMarqueeSelection` 无普通已选滑条时：第一次 `inRect0` 非空选一次目标 — 单条直接锁；同帧已有多条沿用原 `firstFramedSliderId`（距起点最近）决胜 — 之后每次 mousemove 只保留 `objId===lockedSliderId` 的锚点，不再重新 argmin。矩形缩到只剩别的滑条时保持锁定、该滑条无锚点即框空，不切目标；鼠标松开/切换框选模式后自然清除。v440 已选滑条优先、Shift 对称差、keepNodes 不变。
- 验证：`node verifier/v698/check.mjs` (npm run build 后) — 纯函数：A 首次命中锁 1；扩大后 B 更近仍只选 A；矩形只覆盖 B 时为空、不切 B；再扩回重新选 A；首帧同时命中时按最近选 B 锁定，之后只剩 A 也不切；有已选滑条时仍走 selSliderIds 优先不设锁；syncMarqueeMode 重置。真实 Electron (CDP Alt+鼠标)：起点(20,20) 首次拖到 A → selectedNodes 只有 A；扩大同时框 A/B (B 更近) 仍只有 A；移到只覆盖 B 为空；扩回重新得到 A；松开后再开一次新框选可从 B 首次命中锁 B。相关回归 v371/v440/v459/v453/v654/v333/v317/v117 通过。

## v699 — 修复：下载 v698 后误报发现新版本；自定义布局下打开显示设置白屏 (React #185)
- 反馈：soulten 2026-12-23 23:42 — 刚下载的版本弹出「发现新版本 v0.1.4 · v698 / 当前版本 v0.1.4 · v696」；「按显示设置后就白掉了；恢复自定义布局后就能开了」。
- 误报根因：v698 发 release 前没把 package.json 的 osuMapEditorBuild 从 696 升到 698；GitHub 最新 Release tag 已改为 `v0.1.4-v698`，本地仍旧 696 → 更新检测正确认为 698 更新。修复：package.json `osuMapEditorBuild: 699`（本次修复版 > 698；下次发版务必同步改这个字段与 tag 后缀）。
- 白屏根因：`DraggableDialog.tsx` 的 useLayoutEffect 同时存在「layout.x/y 变化 → setPos({x:layout.x,y:layout.y})」和「pos 超出视口 → setPos(clamped)」两个分支。自定义布局里 `dialog.display-panel` 保存的坐标/高度在当前窗口放不下时（本机复现：x=1818,y=432，面板高 1397，视口 2560×1560 → y 必须钳到 163），layout 分支 setPos(432)，下一轮 clamp 分支 setPos(163)，再下一轮 layout 分支又 setPos(432)… → React #185 Maximum update depth exceeded，整棵树卸载 = 白屏；恢复默认布局后无离屏 layout 坐标所以能开。
- 修复：layout 的 x/y 先按 `window.innerWidth - r.width` / `window.innerHeight - r.height` 与顶栏下界 clamp 成 `lx/ly`，setPos 写入钳制后的值；pos 已等于 clamp(layout) 时不再 setPos；无 layout 时的居中/窗口 resize clamp 路径保留。合法的已保存位置 (如 50,80) 仍原样生效 (v525)。v525 测试的拖动方向改为向左上 (-40,-25)，因为 v693 新增行后窗口在该屏幕高度已贴底边，向下拖会被视口钳制 (非本次回归)。
- 验证：`node verifier/v699/check.mjs` (npm run build 后) — 纯函数：package build=699；用当前真实 Release 数据 tag `v0.1.4-v698`/name `v0.1.4` → `pickUpdateInfo(...,'0.1.4',699)===null`，旧 696 会得到 build698 更新 (定位误报)；源码断言 clamp 先于 setPos、旧未钳制 setPos(layout) 分支已移除；真实 Electron：check-update IPC 返回 currentBuild=699；用本地真实离屏自定义布局 {x:1818,y:432} 重载后点开显示设置 → 无未捕获异常 (0 个)、root 仍挂载、显示设置文字/新开关「Slider Point Hover Feedback」正常渲染、rect 顶部被钳到 163 且完整在视口内；合法位置 (50,80) 重载后保持。回归 v697/v698/v493/v249/v478/v525/v693 通过。（v700 起 package `osuMapEditorBuild` 随新需求递增为 700；v699 的修复仍包含在内）

## v700 — 图形生成尺寸改用「选中锚点 → 下一个锚点」距离；所有源数据转换对话框实时预览
- 反馈：soulten 2026-12-23 23:43/23:45 —「这个需要保留滑条原来所有的锚点，仅是插入锚点吗」/「我想的是用兩個滑條點中間的距離當邊 然後生成正多邊形與圓弧」；澄清：**当前选中锚点 → 下一个锚点（没有下一个则退化为现在的手动半径）**，圆弧用该距离当**直径**。另：「滑条中插入多边形/圆弧锚点也需要支持修改原始数据后实时预览，事实上是所有这类根据原始数据生成新数据的都要实时预览」。
- ShapeGen 新尺寸：`shapeGen.ts` 新增 `shapeAnchorEdgeLength(o, nodeIndex)` — 沿路径找当前选中点的下一个不同坐标锚点距离 d（B 的同坐标红锚点对/重复点视为同一锚点；无下一个/null → 回退）。`generateShapeAfterNode(o, k, params, opts?: {useAnchorEdge?: boolean})`，弹窗传 `{useAnchorEdge:true}`：圆弧 R=d/2（整圆直径 = d）；正多边形/星形把 d 当作生成路径的一条边长（外接半径 R=d/(2·|sin(step·π/n)|)，`step = star ? starStep+1 : 1`，重算 R 必须传进 polygonLoopPoints）；原点全保留、环仍闭合回选中点。无 `useAnchorEdge` 的旧调用继续按手动 radius（v690 纯函数测试兼容）；末点没有下一个锚点时弹窗显示手动 Radius 输入，行为与旧版一致。
- ShapeGenDialog：有下一锚点时显示只读「两点距离 {d} px / = 整圆直径(半径 r) / = 一条边长」并隐藏 Radius；选末点显示 Radius + fallback 提示。`sourceSig = JSON.stringify(slider)` 驱动 result memo。应用后仍选中圆弧白点手柄。
- 实时预览补全（同一根因：源 HitObject 原地修改、引用不变 → useMemo 不重算）：`StreamDialog` 每次渲染取选中滑条内容签名 `sourceSig` → sliders/result 重算；`SplitDialog` 同样用 sourceSig，且 **result useMemo 也显式依赖 sourceSig**（slider 是同一个对象引用，仅用 memo 重新返回同引用仍不会触发 result）；`ShapeGenDialog` 已如上述。已有 `SymSliderDialog`(sig v236)、`AnchorStampDialog`(sig v486)、`DuplicateDialog`(sourceSig v696) 保持通过。真实节点拖拽同时会 `__invalidatePath(id)` 清 getSliderPath 缓存，预览用最新路径。
- 验证：`node verifier/v700/check.mjs` (npm run build 后) — 纯函数：B/L/P 下一个锚点距离、末点 null；B 圆弧直径141.42→手柄对侧2R=d、新增长度πd；L 头点 n=4 边100生成(0,0)/(100,0)/(100,100)/(0,100)正方形，总长≈600；末点回退 radius30→手柄2R=60，非法参数仍报错。真实 Electron：ShapeGen 默认 L 头→下一锚点 60.00px、无 radius 输入、圆弧新增长度≈π×60；原地拖下一锚点 160→180 后距离60→80.00、预览长度自动增≈π×20；选末点→Radius 输入恢复60、长≈2πR。Stream 源滑条整体右移50 → 预览每个 circle x 都+50；Split 源控制点 y+40 → 预览两段几何即时变化。v690/v346/v236/v486/v696/v699/v36/v37/v398/v657 通过（v476 既存红：undo 后 ghost/historySeq 环境用例，与本轮无关）。

## v701 — 圆弧改为只把选中 A→下一个锚点 B 的直线段替换为以 AB 为直径的半圆弧
- 反馈：soulten 2026-12-24 11:17「左邊是現在的 右邊是我想的效果 / 插入後 原本的直線會被轉換成圓弧」+ 左右截图；追问确认：**只替换 A→B 一段为半圆弧**，其他线段保持原样（v700 的整圆环插入是左图错误效果）。
- 实现 (`shapeGen.ts`)：新增 `shapeAnchorEdgeTarget` (当前锚点之后下一个不同坐标点 B，跳过同坐标红锚点重复对) 与 `semicircleArcPoints(a,b,direction)` — 以 AB 为直径的 180° 半圆，用两段 90° 三次贝塞尔 (κ=4/3·tan π/8) 近似，返回 8 个控制点 `[A,手柄...,M,M,手柄...,B]`；dir=+1 沿顺时针绕圆心从 A 到 B (水平 A→B 时鼓上侧)，dir=-1 鼓另一侧。`generateShapeAfterNode(...,{useAnchorEdge:true})` 且 kind='arc' 有下一锚点时走替换分支：`finalPts = prefix(到A) + arc.slice(1) + points.slice(endIdx+1)`，即删掉旧 A→B 直线段、插入半圆弧（B 仍是原锚点，B 之后原 suffix 全保留），`handleIndex:null`、`insertedPoints=finalPts.length-points.length`。不再每次插整圆环；`rotate` 对替换型半圆弧不生效 (直径固定 AB，弹窗隐藏 Rotate，方向由 Turn 选项选侧)；选中最后一个锚点 (无下一个锚点) 仍回退原手动 Radius 的整圆环路径。多边形/星形 (d=边长) 与 v700 实时预览逻辑不变。
- ShapeGenDialog / zh-CN：`shape_arc` 改为「正圆弧 (A→B 半圆弧)」、距离提示「= 半圆直径 (半径 r px)」、hint 改成只替换 A→B 直线段并保留其他段。package `osuMapEditorBuild: 701` (发版 tag 建议 `v0.1.4-v701`，避免旧的 v700/v698 tag 误报；v697/v699/v700 verifier 的 currentBuild 期望同步到 701)。
- 验证：`node verifier/v701/check.mjs` (纯函数+源码) — 半圆弧端点为 A/B、所有采样点在外接圆上 (最大径向误差 0.02px)、中点高度 R；L 折线 [0,0]→[100,0]→[100,100]→[200,100] 选 A=(100,0): 前段 P0→A 与后段 B→P3 采样最大偏离 <0.2px 保持直线, A→B 半圆弧向右鼓到 x≈150 (R=50)，总长 300−100+π×50≈357.09 不是旧整圆环≈614；dir=-1 鼓另一侧 x≈50；rotate=90 几何不变；选头仅替换第一段、所有原锚点保留。`node verifier/v700/check.mjs` (已按 v701 更新期望) — 真实 Electron ShapeGen 默认 L 头→下一锚点 60px: 原长120−直线60+半圆弧π×30≈154.25 (不是旧整圆308.5)；拖下一锚点160→180 后实时变≈165.66；选末点→fallback整圆半径60。v700 的 Stream x+50 / Split y+40 实时预览、v346/v697/v699/v690/v696/v236/v486 通过。

## v702 — 当前放置 note 预览显示辅助线 (+ 面板开关)；间距辅助线滑条环带只留橙线、去掉内部黄色残底
- 反馈：「把辅助线改成当前放置note的预览也显示辅助线（并在辅助线界面中提供当前放置note的预览的辅助线开关）」「辅助线的滑条周围填满黄色去掉，只保留橙色显示间距辅助线，不要天满辅助线与滑条之间的区域」。
- 预览辅助线：`store.ts` 新增 `geoPreview = true` 与 `setGeoPreview(b)`。`GeoSnapPanel.tsx` 在间距辅助线行后新增开关 `data-geo-toggle="geoPreview"` (`data-geo-row="geoPreview"`，UiAutoControl localId `toggle.geoPreview`)，zh-CN 新增 `geo.preview_name` / `geo.preview_desc`。`EditorCanvas.tsx` 每帧把当前放置幽灵保存到 `placedPreviewObjs`；几何辅助线 (`geoLines/geoCircle/geoCenter`) 的来源追加 `placedPreviewObjs` 中 slider，视觉间距辅助线 (`geoDist`) 的来源追加 circle/slider；总开关 `geoEnabled` 与各类型开关照常生效。放置圆圈预览显示间距圆环，放置滑条预览显示几何延伸线/三点圆与间距轮廓；面板开关关闭后这些预览辅助线消失，已落盘物件的辅助线不受影响。此来源只用于绘制，不加入吸附候选，避免吸附自身。
- 黄色残底：`renderer.ts` `drawDistanceGuideRing` 外描边用橙色 `style`，随后 `destination-out` 内描边原本继续沿用 alpha=0.8 的 `style`，只能擦除 80%，内部残留 20% 黄色半透明底（看起来滑条到环带之间被填黄）。修复：`destination-out` 后把 `og.strokeStyle` 改为不透明 `#000` 再 `trace(distR*2-w)`；外描边仍为橙色 `rgba(242,181,68,0.8)`，环带形状/宽度/吸附目标不变。
- 验证：`node verifier/v702/check.mjs` (npm run build 后) — 源码断言 + 真实 Electron 像素采样：圆圈放置预览 (400,300) `geoPreview=true` 在半径 `csToRadius(4)+40=76.48px` 处有 100 个橙色像素，点面板开关后 0 个，再开恢复 100 个；放置滑条预览 (`curveType L`) `geoLines=true` 时延伸区红色虚线扫描 28/0/5/40/32/56/35/65/35 个红色像素，`geoPreview=false` 全为 0；间距辅助线 `geoDist=false` 时滑条外 60px 背景 `[17,17,22,255]`、无环带，`geoDist=true` 后环带出现 (85 个橙色像素)，滑条与环带之间 60px/70px 处仍为 `[17,17,22,255]` 与关闭时完全一致，环带与滑条之间没有黄色残底。package `osuMapEditorBuild: 702`。回归 v346/v126/v133/v84/v88/v90/v235/v697/v699/v700/v701 通过。

## v703 — 曲库改为歌曲分组：同曲多难度合并、右侧难度星序、加入时间排序、排序/分组记忆与星级生效
- 反馈：soulten 2026-12-28 —「星級沒有效果，排序條件應該要記憶」「排序類別增加 "加入時間"」以及同曲多难度应合并为一个歌曲条目，参考 lazer 源码与 stable 曲库截图调整顶部「分组 / 排序」与选中歌曲后的难度列表。
- 新增 `src/osu/libraryView.ts` (纯函数)：
  - `buildLibrarySongs` 以本地 `dirName` (BeatmapSet 对应目录) 作为歌曲条目，同目录多难度合并；两首同标题但不同目录的歌保持分开。
  - `compareSongDifficulties` 固定按星数升序，无星数/非 osu!standard 排末尾；`buildLibrarySongs` 同时汇总最高/最低星数、最大 BPM、最长时长、最新 `lastModified`。
  - `sortLibrarySongs` 新增 `added` 类别 (按组内最新 `lastModified` 倒序，缺失时间排末尾)；星级、BPM、时长取组内最大值 (lazer aggregate max 语义)，难度数按歌曲条目数。
  - `groupLibrarySongs` 支持不分组、艺术家、谱师、标题、星级、BPM、时长、来源、加入时间；名称分组按名称排列，数值分组按桶升序，加入时间组最新在前，未知项末尾。
  - `loadLibraryViewPrefs`/`saveLibraryViewPrefs` 将排序类别与分组模式写入 localStorage `osu-editor:library-view`，合法字段逐项恢复、损坏字段回退默认。
- 星级真正生效：新增 `src/osu/libraryStars.ts` 与 `src/osu/libraryStar.worker.ts`。索引完成后仅对 `mode=0` 且 `star==null` 的完整条目入队；主线程异步读 `.osu` 文本，worker 内执行 `parseOsu` + `computeStarRating`，每 8 张一批回传并合并 (v296 的逐张主线程计算与整表重排已消除)。选中歌曲所在目录优先出星；关闭面板/重扫经 `AbortSignal` 终止 worker；每 1.5s 节流写回索引缓存，完成时立即落库。完整会话缓存恢复分支也启动补算，旧缓存里已有的星数继续复用。
- `SongLibrary.tsx`：顶部新增「分组 / 排序」下拉 (排序含「加入时间」)，左栏改为分组标题 + 歌曲卡片 (同曲只出一行，显示最高星数与难度数)，行虚拟化改为分组/歌曲混合高度；单击歌曲后右栏显示该曲难度列表，始终按星数升序，单击难度切换选中、双击或「打开」载入编辑器；右栏保留所选难度的 BPM/星级/HP/CS/OD/AR 等元数据并显示加入时间。星数筛选在后台计算期间提示只覆盖已完成条目，完成后自动刷新。
- 版本：`package.json` `osuMapEditorBuild: 703`；v697/v699/v700 的 currentBuild 期望同步到 703；v290 的曲库布局断言更新为歌曲卡片/分组混合虚拟化并允许新的 worker 星级进度。
- 验证：`node verifier/v703/check.mjs` (npm run build 后) — 纯函数：4 难度同目录合并为 1 曲、难度星序 2.1→4.0→5.2→null、不同目录不误合并、星级按组内最大值、加入时间倒序、艺术家/星级/时长/加入日期分组、localStorage 记忆与损坏回退、star/sr 搜索命中；真实 Electron：临时 Songs 中 4 个 .osu/3 个目录，界面显示 3 张歌曲卡片 (One 2 个难度、Two 1 个、Three 1 个)，worker 算出 7.32/4.45/0.40 星；选中 One 后右侧 2 个难度为 0.40、7.32；按星级排卡片为 0.40 < 4.45 < 7.32；艺术家分组显示 Alpha/Beta/Gamma 3 组；加入时间排序为 Gamma > Beta > One；搜索 `star>2.425` 留下 2 首；刷新后 `sortBy=star`、`groupBy=artist`、3 个分组与星数仍恢复；截图保存到 `tmp/v703-library.png`；无未捕获异常。相关回归 v128/v290/v291/v296/v403/v537/v575/v579/v697/v699/v700/v701/v702/v346 通过。

## v704 — 正多边形改用两个选中锚点；自定义原点仅随旋转/缩放窗口显示；拖文字不触发歌曲导入
- 反馈：soulten 澄清 —「正多邊形也要像這樣」后改为「還是選兩個錨點後生效吧」；关闭变换界面后自定义原点指示器仍留在画布；在曲库搜索框拖选文字出现「松开以导入 Songs 文件夹」遮罩。
- 正多边形：`shapeGen.ts` 新增 `shapeAnchorPairLength` 与 `ShapeGenOptions.useAnchorPair`；正多边形必须在同一滑条上选中恰好两个锚点，用两点直线距离作为一条边长 (外接半径按边数/隔点步长反算)，第一个选中锚点 A 作为插入起点。只选一个或多选时显示「需要两个锚点」提示且不显示应用按钮；弧线保持原「选中锚点 → 下一个锚点」逻辑。`ShapeGenDialog` 把图形类型下拉移到提示之前，选中两个锚点后仍可在圆弧/正多边形之间切换；应用多边形后清理旧节点选区。旧的 `generateShapeAfterNode(...useAnchorEdge)` 单锚点 API 继续兼容。
- 自定义原点：`EditorCanvas.originMarkerVisible` 在非批量复制路径额外要求 `transformDialog` 为 `rotate` 或 `scale`；关闭旋转/缩放窗口或切到对称窗口后，画布上的 #ffaa00 十字圆点不再绘制，也不再可拖动。批量复制弹窗的独立原点显示保持原行为；左侧栏 Inspector 的变换原点设置保留。
- 歌曲导入：`SongLibrary` 新增 `isFileDrag` (`dataTransfer.types` 含 `Files`)；dragover/drop 先判断，文字、链接和选区拖放不再进入 dropActive，也不调用 `preventDefault`。真实文件拖放仍显示导入遮罩。
- 验证：`node verifier/v704/check.mjs` — 纯函数：两点距离 100px、两锚点正方形周长=4d + 原后缀 176.62px；真实 Electron：选两个锚点 → 图形类型切正多边形 → 显示 100.00px 预览，仅选一个锚点时提示且不可应用，应用后控制点由 2 增至 16 并清空旧节点选区；旋转窗口打开时在自定义原点采样到 212 个橙黄色像素，关闭后 0 个；文字 dragover 的 `defaultPrevented=false` 且无导入遮罩，文件 dragover 仍出现遮罩；页面无未捕获异常。相关回归 v34/v165/v166/v700/v701/v703 通过。

## v705 — Setup 删除重复锁定间距、SampleSet 改下拉、数值范围仅限制滑条参数；纯红线时滑条速度补偿覆盖首红线之前
- 反馈：soulten 指出「圖譜設定的鎖定間距好多餘」「SampleSet 也許可以改成下拉選單」「值應該限制上限」；后续澄清「HP/CS/OD/AR 需要不限制上下限，只限制别的」；并指出「只有红线的情况下，调整滑条速率后没有重新计算所有滑条速度」。
- Setup 清理：删除 `[Editor]` 中重复的 `setup.distance-lock` checkbox 及对应闲置词典；左侧工具栏（`sidebar.left.distance-toggle`）与 `store.distanceLock` 保留。`SampleSet` 在 Song Setup 和「另存为新难度」都改为受控下拉 `None / Normal / Soft / Drum`，不再允许手输任意字符串；已有非标准值会作为当前选项保留显示。
- 数值范围：新增 `setupBounds.ts`。仅 `SliderMultiplier` 钳制 0.4–3.6、`SliderTickRate` 钳制 0.5–8；HP/CS/OD/AR 不设置 min/max，也不做钳制，测试写入 99.5 / -3 / 100 / -50 后原样保留；同时移除 Timing 面板 CS/AR/OD/HP 输入框的 `min=0 max=10`。清空有界数值框时回落到下限再钳制。数值框显示用 `formatSetupNumber` 去掉浮点尾差，`3.599999999` 显示为 `3.6`。`SaveAsDifficultyDialog` 使用同一范围和 SampleSet 下拉。
- 纯红线补偿：`planSvCompensation(points, f, coverageFromTime?)` 新增最早滑条头时间。此前只按红线时刻补补偿绿线；若最早滑条在首条红线之前，这段区间没有绿线覆盖，改变 SliderMultiplier 后这些滑条的速度不会随补偿调整。现在若最早滑条头之前没有红线补线或已有绿线覆盖，会在最早滑条头补一条 SV=f 的绿线；其余红线/绿线逻辑、f=旧倍率/新倍率、SV 0.1–10 钳制、不插红线不变。滑条持续时长保持原值。
- 验证：`node verifier/v705/check.mjs` — 纯函数：范围与显示、SampleSet 列表；仅红线在 5000、最早滑条 1000 时补 1000/5000 两条绿线；滑条 1000/3000/6000 在倍率 1.4→2.8、SV f=0.5 前后速度 0.28 px/ms、时长 571.43ms 均不变；首红线前已有绿线或首红线在 0 时不重复插线。真实 Electron：Setup 无锁定间距控件，SampleSet 为 SELECT (Normal/Soft/Drum/None)，倍率/点率 0.4–3.6/0.5–8，HP 无 min/max；纯红线改倍率 2.8 弹出插入 2 条绿线并在 1000/5000 实际插入 SV 0.5，三条滑条时长前后一致；HP/CS/OD/AR 写入越界值保留，倍率 9 钳到 3.6、点率 20 钳到 8、显示 `3.6`；Timing 面板四字段无 min/max；页面无未捕获异常。相关回归 v480/v531/v612/v346 通过。

## v706 — 参考 lazer Setup > Resources 位置增加背景图预览与选择/拖入导入
- 反馈：soulten 2026-12-28 21:40 问「目前有導入bg的功能嗎」，确认没有后要求「参考 lazer 界面的 UI 位置补充选择 bg 功能」。
- 位置与交互：在 Song Setup 的 Difficulty 之后新增 `[Resources]` 区块 (`Section id="resources"`)，包含 `h-40` (10rem) 高的背景预览、`Choose Background… / Change Background…` 按钮、可拖入图片的预览区、当前背景名与导入提示。布局编辑器同步注册 `setup.section.resources`，移除不存在的 `distance-lock` 控件注册。
- 写入：新增 `backgroundImport.ts` — 允许 jpg/jpeg/png/bmp/webp；`nextBackgroundFileName` 沿用 lazer 的 bg/bg2/bg3 递增命名，不覆盖已有图片；`writeBackgroundFile` 对 exe 服务器目录走新增的 `FsDirLike.writeBinary` (POST `/api/local-fs/write`)，对浏览器 File System Access 目录走 createWritable。导入成功后更新 `beatmap.general.background`、调用 `store.setBackground(URL.createObjectURL(file))` 即时重绘；.osu 在用户按 Ctrl+S 时保存。失败或非图片不修改背景名，也不留下新文件。
- 验证：`node verifier/v706/check.mjs` — 纯函数：扩展名/大小写、bg→bg2→bg3、目录文件枚举、writeBinary 调用；真实 Electron 临时曲库：从最近打开进入谱面 → Song Setup → 拖入 1×1 PNG，`general.background=bg.png` 且磁盘 `bg.png` 字节与输入一致；第二次拖入同名图生成 `bg2.png`，两张旧图均保留；gif 被拒绝并提示图片格式，文字拖放不进入导入流程，不产生 bg3.png；页面无未捕获异常。相关回归 v346/v531/v537 通过。

## v707 — 文件菜单备份浏览器：当前难度版本列表、只进编辑器预览、取消恢复、确认后安全写回
- 反馈：soulten 2026-12-28 3:39 要求「检视备份」入口；先列当前谱面不同版本备份，选中版本在编辑器加载预览，预览期间不覆盖当前 `.osu`；确认后才写回，并避免覆盖后无法回退。
- 后端：`backupCore.mjs` 新增 `listBackupEntries(folder, origFile)` (按当前文件名前缀过滤、带 size/mtime、新→旧) 与 `readBackup(folder, origFile, file)` (只允许该列表内普通文件名，拒绝路径穿越/其他难度)。`main.cjs` 增加 `list-backups` / `read-backup` IPC；`preload.cjs` 与 `electronBridge.ts` 暴露 `listBackups` / `readBackup`。`BACKUP_ROOT()` 支持 `OSU_EDITOR_BACKUP_ROOT` 覆盖 (测试隔离用，默认行为不变)。
- 预览状态：`store.previewBackup(content,fileName)` 解析备份文本并切换内存中的 beatmap 供画布/时间轴预览，保存当前 beatmap、mapSource、撤销/重做栈、脏标记、指纹、选区、节点选区、当前时间、手动曲线集等；`cancelBackupPreview()` 精确恢复，磁盘保持原样。预览期间 `save()` / `saveAsDifficulty()` / 自动备份 `backupNow()` 都不处理预览内容，必须点恢复按钮或取消。`confirmBackupPreview()` 先用 `backupBeatmap` 把当前编辑态 (含未保存改动) 写入备份目录，再调用 `saveBeatmap` 把预览内容写回当前难度；任一步失败不写当前文件。
- 界面：`BackupBrowserDialog` 用模态遮罩 + 可拖动窗口显示备份列表 (文件名、修改时间、大小)，点选即调用后端读取并在编辑器预览，显示预览版本/物件数；提供“恢复此备份”“取消预览”“打开备份文件夹”“关闭”。右上角关闭会取消预览。`App.tsx` 的文件菜单「查看备份」改为打开浏览器；预览期间屏蔽编辑快捷键与 Electron 菜单命令。原有备份菜单与自动备份、打开备份文件夹能力保留；主动换谱 `load()` 会结束预览状态。
- 验证：`node verifier/v707/check.mjs` — 纯函数：当前难度只列 2 个备份并排除其他难度，新→旧；读取全文；拒绝 `../outside.osu` 与其他难度文件。真实 Electron (临时 Songs + 临时备份根目录，预先写 1/2 物件的两个备份): 当前原始 3 物件、造 4 物件未保存改动；菜单打开备份浏览器列 2 条；点最新备份后编辑器预览 2 物件/版本 Old Two，磁盘 `.osu` 仍为原始 3 物件；取消预览后内存恢复 4 物件/Current/dirty=true；再次预览并确认恢复后当前 `.osu` 写回 2 物件/Old Two，备份目录新增 1 个包含当前 4 物件编辑态的备份 (共 3 个)，页面无未捕获异常。相关回归 v185/v346/v697/v699/v700/v701/v702/v703 通过。

## v708 — Setup 数值框逐字失焦/重显修复；滑条倍率一次失焦提交
- 反馈：soulten —「設定頁的數值框每打一個字就要重顯」「然後滑條速率調整完要重新點進框內再點空白區域才會生效」+ Setup 数值截图 (Shell KILL SWITCH / SliderMultiplier 0.8)。
- 根因：`SetupPage` 内声明 `Text`、`Num`、`Check`、`Section` 组件；每次 setState 重渲染都会生成新的函数组件类型，React 卸载重建整段表单子树，输入框每键失焦。滑块倍率输入框位于被重建的 Section 内，blur 事件没有机会触发，草稿值 `svDraft` 不提交，必须再点入并失焦一次才写入。`SaveAsDifficultyDialog` 的数值框虽然已是模块级组件，但每键用 format 回显，仍有小数/负号中间态被改写的问题。
- 修复：四个表单组件全部移到模块顶层 (用稳定组件类型保留输入节点与焦点)；`Num` 与另存为新难度的 `NumField` 增加本地 `draft` 文本状态，聚焦时保留用户原文 (`"0."` / `"-"` / 空串)，合法数值仍实时提交，失焦后回显格式化值；有界字段在提交时钳制，无界字段保持任意值。`SliderMultiplier` 保留原有草稿状态，现在 Section 不再重建，单次失焦即可 `commitSliderMultiplier` 并启动原有 SV 补偿弹窗；Enter 仍触发 blur。
- 验证：`node verifier/v708/check.mjs` — 源码：四个组件声明位于 `export function SetupPage` 之前且 SetupPage 内不再声明；Num/SliderMultiplier/NumField 均有 draft/onBlur 逻辑。真实 Electron (启用焦点模拟): HP 连续输入 `1 → 12`，输入节点相同、焦点保持、store 同步为 1/12；标题连续输入 `A → AB` 焦点保持；SliderMultiplier 聚焦输入目标值，输入期间 store 保持旧值、输入框显示草稿，单次 `blur()` 后 store 与输入框都变成目标值且无需再次点入。相关回归 v346/v480/v531/v697/v699/v700/v703/v704/v705/v706/v707 通过。

## v709 — 测试游玩判定与本地 lazer 对齐：Relax 时机、slider tick/tail 权重、准确率与标准分
- 反馈：soulten —「测试游玩时的判断逻辑也很怪，需要和lazer完全对齐。我在stable能99acc的这里只能40acc」，补充「没有滑条的情况下判定也很怪，特别是relax」。
- 根因 1 (Relax)：`TestPlaySession.update` 在 `relax` 时每帧调用 `hit(time, cursor)`，`judgeDelta` 对 meh 窗口 (±149.5ms @OD5) 内即返回结果。光标提前就位时，物件一进入 meh 窗口就被自动击打，全部判成 50 (准确率 16.67%)；无滑条时这一现象最明显。lazer `OsuModRelax.Update` 只在 `time >= StartTime - RELAX_LENIENCY (12ms)` 后、光标悬停 (HitArea.IsHovered) 且 `HitWindows.CanBeHit` 时按键，因此在 -12ms 判 great；光标迟到才按实际 delta 判 100/50。
- 根因 2 (slider 权重)：本地 lazer 中 `SliderTickJudgement.MaxResult = HitResult.LargeTickHit`、`SliderEndCircle.SliderEndJudgement.MaxResult = LargeTickHit`、tail 为 `SliderTailHit` (150)；`AffectsCombo` 显示 LargeTick 命中/漏判影响 combo，`SliderTailHit` 漏判 `MinResult = IgnoreMiss`。旧实现把路径 tick 记为 `smallTickHit` (10, 不影响 combo)、tail 漏判按 -0.05 血量且不占准确率。修正后 tick/repeat 为 LargeTick 30、计入准确率并会断 combo；tail 占准确率满分 150，漏判不扣血/不断 combo；spinner 圈 tick 只进 bonus 不改变 accuracy。
- 计分：`TestScore` 改为 lazer `ScoreProcessor` 语义 — accuracy = baseScore / maxBaseScore (含 tick/tail 的 MaxResult)；`score = round(500000 × acc × comboProgress + 500000 × acc^5 × accuracyProgress + bonusPortion)`；会话构造时按全图判定序列预统计 `maximumComboPortion`、`maximumAccuracyJudgements` 与 `maximumBonusPortion` (对应 lazer SimulateAutoplay 后的 maximum*)。prefill 走 `apply(MaxResult)`，含 combo/准确率贡献。
- 判定细节：一次按键判光标下所有处于窗口内的 pending circle/slider head (lazer HitReceptor 对每个物件独立响应，叠放圈可一键双判)；跟随区采用滞回 — 跟踪中用 2.4r 保持，丢失后需回到 1r 内重新开始，头刚命中允许 2.4r 进入；转盘预填也记入全部 SpinnerTick/SpinnerBonusTick。
- HUD：测试游玩血条对 1×1 占位 `scorebar-bg/colour` 贴图回退程序化色条 (resetSkinToDefault 不清可选 scorebar 字段，用户皮肤带透明占位时血条不可见)。
- 验证：`node verifier/v709/check.mjs` — 对照本地 lazer 常量 (RELAX_LENIENCY=12 / SliderTickJudgement=LargeTickHit / SliderTail MinResult=IgnoreMiss)；纯函数：OD5 在 -149.5ms 不触发、-12ms 判 great、迟到 +70ms 判 ok；tick 命中 +30 且 combo+1、tick 漏判断 combo、tail 漏判不加分/不断 combo/血量变化 0、准确率 330/480；拖动跟随区在 1.5r/3r/1.5r/0.5r 下依次为 可跟踪→丢失→不可重开→可跟踪；标准分 2 物件中途 457107、全 great 1,000,000、miss+great 119178、预填 457107。真实 Electron (临时曲库，AT = Relax+Autopilot): 5 circle 图与 slider(有 tick)/2 circle 图均由旧实现的低准确率变为 accuracy 100%、全部 great、分数 1,000,000；页面无异常。相关回归 v287/v294/v298/v300/v446/v492 通过。

## v710 — 曲库 stable 风格改版；星级在索引期间增量出现
- 反馈：soulten 附曲库截图 —「有点丑，星数也没显示，有办法做成和stable一样的吗？」；截图中状态为「索引中…」，6393 难度 / 1533 目录，所有歌曲行没有星数。
- 星数根因：v703 的星级队列只在 `startScan` 全部索引完成后才调用 `startStarQueue([...all], ...)`；大曲库长时间停在「索引中」，期间 `entries` 里的完整条目 `star` 全为 null，列表自然没有星数。
- 增量星级队列：`SongLibrary` 在 `startScan` 开始就 `resetStarQueue(h.name, serverMode, myGen)` 建立队列上下文；`useEffect(() => feedStars(entries))` 在每次 entries 刷新后把新出现的完整 osu!standard 条目入队 (按 key 去重，跳过 partial 与已有星数)；`pumpStars` 逐轮把待处理条目交给 `runLibraryStarQueue` (worker 每 8 张一批)，选中目录仍由 `getPriorityDir` 优先；每批结果合并进 entries 并 1.5 秒节流写回 IDB。进度由 `entries` 派生 (`starActive` + 完整条目/已有星数)，不再用 setStarProgress 状态。关闭/重扫时 `flushStarCache` 落库并 abort；旧实现的索引完成后 `startStarQueue([...all], ...)` 调用保留，用于收尾与缓存恢复补齐。
- 界面：panel 从 1380×78vh 变为 `w-[96vw] max-w-[2400px] h-[92vh]` 的圆角大面板；选中歌曲背景图模糊铺底 + 深色渐变。顶栏大标题/文件夹图标、索引与统计信息、右侧胶囊按钮 (打开指定谱面、更换目录、重新扫描、日志、关闭)。工具条为大号搜索框 + Group/Sort 胶囊 + 索引计数 + 星级进度。左栏圆角歌曲列表：44px 行高、按目录名取色的音乐色块、白色标题/艺术家、谱师/BPM、星数与难度数；分组标题行保留 `data-library-group-row`。右栏 420px 详情：44 高封面区 (标题/艺术家/Unicode 备用行)、谱师/BPM/时长信息、难度列表 (选中粉色左边条、星数、data 属性)、所选难度参数与底部粉色渐变 Open 按钮；没有选中项时自动选中第一首可见歌曲。诊断日志默认收起，由顶栏「日志」按钮切换，不再常驻底部。所有旧 `data-library-*`、分组/排序控件与交互逻辑保留。
- 验证：`node verifier/v710/check.mjs` — 源码：增量队列/entries 效应/无 setStarProgress/startScan 建上下文/新数据属性/96vw×92vh/封面与粉色按钮/日志开关/zh-CN 新 key。真实 Electron：临时 300 目录 × 12 难度 = 3600 张 (每张 200 circle) 的曲库，捕获到 `indexing=running` 且可见卡片已显示星数，此时进度 `Star ratings 20/1728` (索引中已增量计算)；索引最终完成；截图 `tmp/v710-library.png`；诊断日志默认收起、点击按钮后展开；页面无异常。相关回归 v703 (多难度合并、难度星序、星级排序、分组、加入时间、记忆、搜索) 仍通过；v16/v21/v22/v67/v85/v120/v128/v136/v141/v164/v181/v290/v291/v293/v296/v297/v299/v303/v323/v403/v431/v444/v537/v575/v576/v578/v579/v609/v611/v644/v704 通过。

## v711 — 一键对齐全部 (timing 点 / 物件 / 转盘 / 滑条长度)；曲库排序正倒序与原始语言显示
- 注：v712 按用户新反馈改版对齐语义 — 物件起点固定 1/48，滑条尾改为自动写绿线 SV，转盘终点继续对齐；v711 验证器已同步更新为 v712 结果。
- 反馈：soulten「有可能一個按鍵對齊所有timing跟滑條長度嗎 所有物件對齊最靠近的1/16」；None1637「可以自动对齐到1/16和1/12」「我加个检测到有没有对齐的自动显示对齐按钮」；随后曲库补充「加上正序倒敘(其實只是因為加入時間排序方式跟std相反) 還有 以原始語言顯示歌曲資訊」。
- 一键对齐：新增 `src/osu/alignAll.ts`。`analyzeAlignment(bm, beatSnap)` 只读检测红/绿 timing 点、物件起点、转盘终点与滑条长度是否在当前节拍网格上；`applyAlignment(bm, beatSnap)` 原地执行，`store.alignAll()` 一次 pushUndo 后调用并 emit，失效全部滑条路径，timing 点移动时清空以 time 为键的绿线选区。
  - 网格：当前 `BeatSnapDivisor` (1/16、1/12 均可用) 直接作为对齐细分；滑条长度 tick = `100 × SliderMultiplier × SV / beatSnap` (px)，对齐到当前长度最近的 tick，不超出几何全长 (与放置/重算滑条相同的几何约束)，不采用可选的 `sliderHalfSnap` ×2 细分。
  - timing 点：第一条红线作锚点不动；后续红线各自对齐到前一条红线 (可能已移动) 的节拍网格；绿线对齐到生效红线网格，并沿用现有时间轴拖拽 / `timingResnap` 的跨红线就近规则。物件时间复用 `snapTimeToRedBeat` + `snapAcrossRedLine` (与 `timingResnap('all')` 同公式)，转盘终点单独对齐 (不再只跟随起点平移)。物件/转盘/滑条全部对齐后按时间重新排序；重复调用幂等。
- 自动检测与入口：`store.alignmentReport()` 缓存检测结果 (数据版本 + beatSnap 变化才重算)。App 在 `!alignReport.aligned` 时自动显示左侧栏 `sidebar.left.align-all` 按钮 (琥珀色，显示当前 `1/{n}` 与未对齐项数量；全部对齐后自动隐藏；没有红线或无未对齐项不显示)。保留现有 `all objects resnap` 与 `recalculate sliders` 菜单项；新增 Electron Timing 菜单「一键对齐全部（Timing / 物件 / 滑条）」与快捷键 `Ctrl+Shift+A` (动作 id `align-all`，可在快捷键面板改键，`menuId: timing-align-all` 同步原生 accelerator)。`uiLayout` 注册 `sidebar.left.align-all` 便于自定义布局。
- 曲库排序方向：`libraryView` 新增 `sortDir: 'asc' | 'desc'`，所有字段统一正序基线 (加入时间早→晚、BPM/星级/时长小→大、标题/艺术家 A→Z)，`sortDir='desc'` 只反转主排序键，标题/目录兜底保持正序；缺失值 (无星数、无 lastModified、BPM/时长 0) 升序和降序都排末尾。默认 `asc`，所以「加入时间」改为与 stable 一致的旧→新；v703 验证器的旧默认 (新→旧) 断言已按 v711 更新，并新增倒序断言。曲库工具条新增「正序/倒序」切换按钮 (`data-library-sort-dir`)，状态写入原 `osu-editor:library-view` localStorage，旧版偏好缺字段时回退默认。
- 原始语言显示：`libraryView` 新增 `metadataMode: 'original' | 'romanised'`，默认 `original`。`songTitle/songArtist` 在原文模式优先 `TitleUnicode/ArtistUnicode`、缺失回退 `Title/Artist`；罗马音模式反向优先。列表行、右侧封面标题/艺术家、标题/艺术家排序与分组一律使用当前语言 (`data-library-metadata` 切换按钮，位于曲库顶栏，显示当前模式并写入持久化偏好)。详情仍以当前语言为主、另一种语言作为次行 (原文模式显示罗马音次行，罗马音模式显示原文字段次行)。
- 验证：`node verifier/v711/check.mjs` — 纯函数：1/16 对齐 timing (红 0,173 → 0,187.5；绿 37,250 → 31.25,262.5)、circle 100→93.75、slider 起点 1000→1012.5 且长度 300→298、spinner 2000→1987.5 终点保持 3000；1/12 对齐 (红 173→166.667、绿 →41.667/266.667、circle →83.333、slider 起点 →1016.667 长度 →280、spinner →2016.667→3016.667)；无红线不动作、仅首红线仍对齐物件、重复执行幂等；曲库 added/star/bpm/length 正倒序与缺失值末尾、原文与罗马音标题排序及艺术家分组、四项偏好持久化与旧版/非法值回退。真实 Electron：临时曲库 4 首 (其中 10 Original Song 的 Title/ArtistUnicode 为日文、Title/Artist 为罗马字)，默认原文显示；按加入时间正序 → 10/20/30/40，点方向按钮变倒序并持久化，再点恢复；点原文/罗马音按钮行文本切换并持久化，再点恢复；打开未对齐谱面，左侧自动出现对齐按钮；按钮点击、Timing 菜单 `timing-align-all`、合成快捷键 `Ctrl+Shift+A` 三种入口都以 1/16 对齐并令按钮隐藏，切换 1/12 后再次对齐并按 1/12 结果核对；每次对齐后一次 undo 精确恢复 timing/物件/转盘终点/滑条长度并令按钮重新出现；截图 `tmp/v711-library.png`、`tmp/v711-align-button.png`；页面无异常。相关回归 v703、v710、v156、v185、v286、v289、v346、v530、v537、v697、v699、v700、v707、v708、v128、v290、v291、v296、v403、v609、v611、v644、v704、v16、v531、v432 与 `verifier/ui-audit/check.mjs` 通过。

## v712 — 曲库长时间黑屏；TimelineZoom 40 + 等比曲线；B4 关闭不应用；对齐 1/48 + 滑条尾绿线 SV；滑条头/批量音量；删除全部书签
- 反馈：soulten —「在歌曲庫介面會突然黑掉 不穩定觸發 (在歌曲庫介面越久越容易觸發)」「已經放最大了還是有點不夠 可以提升TimelineZoom數值到40 (或著不設限可以當顯微鏡) 然後調整物件時間軸縮放的曲線為線性」「寫不應用但是會改值」「這個需求改成 增加自動計算綠線數值讓滑條尾對齊節拍點 物件起始timming用1/48對齊就可以了」「現有對齊 輪盤尾不會自動對齊」「已套用這個設定 但是滑條頭還是很大聲」「還要刪除所有書籤」「好像不能批量修改音量」。
- 曲库黑屏：`SongLibrary.tsx` 移除全屏 `blur-3xl` 与三处 `backdrop-blur-sm`；背景改为无滤镜的暗色铺底。用户在曲库停留越久越容易黑屏，主要风险来自 ANGLE/GL 下全屏模糊层 + 反复换背景累积的大纹理；去掉后没有 CSS 模糊合成层。星级队列每 8 张一批的结果先写入 `starMergeRef` Map，由 250ms 定时器合并一次 `entries` 回写，避免大曲库数百次整列表复制/重渲染；`flushStarCache` 先 flush 合并结果再落 IDB。背景 objectURL 请求加 `bgSeqRef` 序号，快速切换时过期结果只 revoke 不显示，避免持有多余背景图。
- TimelineZoom：新增 `src/osu/timelineZoom.ts`。范围 0.25..40 (`TL_ZOOM_MAX=40`，40x 时上方时间轴可见 150ms)；滚轮/±按钮改为等比步进：每个刻度乘 `(40/0.25)^(units×0.02)`，约 1.1068，总行程 50 刻度不变，视觉倍率变化均匀。`SetupPage` 与 `SaveAsDifficultyDialog` 的 TimelineZoom 输入同样钳制 0.25..40。旧 v358 的加性步进断言已按 v712 更新为等比断言。
- B4 转贝塞尔设置：`B4ConvertSettingsDialog` 的容差/最高阶数改为本地草稿，`DraftNum` 只改草稿；右上角关闭与 Cancel 丢弃草稿，只有新增「应用」按钮 (`data-b4-apply`) 调用 `setB4ConvertFitTolerance` / `setB4ConvertMaxDegree`、持久化并关闭。zh-CN 新增 `b4_settings.apply`。App 右侧栏其它 B4 直接输入不受影响。
- 一键对齐 (新语义)：`alignAll.ts` 重写。
  - 物件起点 (含滑条/转盘) 固定对齐 1/48 拍 (`OBJECT_ALIGN_DIVISOR=48`)，与当前 BeatSnapDivisor 无关。
  - 转盘终点对齐到当前节拍细分网格 (1/16、1/12 等)，过短时至少保留 1 tick。
  - 滑条尾对齐当前节拍细分网格：不改长度、不移动 timing 点，在滑条头自动计算所需 SV 并新增/更新一条绿线 (`beatLength=-100/SV`)。所需 SV 由 `长度 × 重复段数 × 红线拍长 / (100 × SliderMultiplier × 目标时长)` 得出；同一时刻多个滑条先验证是否存在可让整组同时对齐的共同 SV，可共用才写一条绿线，无法共用时整组跳过，避免反复点击时来回改写 (长度 200/400 可共用；200/300 无共同 SV 时跳过)。长度 0 等无法调整的滑条不参与检测，避免对齐按钮无法消失。
  - `AlignmentReport` 改为 `objects / spinnerEnds / sliders`，`AlignmentCounts` 增 `greenLines` (新增/更新的绿线数)；App 侧栏按钮数量与提示文字同步更新；`store.alignAll()` 一次 undo 后失效全部滑条路径。不会在 timing 点移动后清空绿线选区 (timing 时间不再变化)。
  - v711 验证器纯函数与 Electron 对齐断言已按新语义更新 (1/16: 物件 104.167/998/1998、滑条长度保持 300、新绿线 998 beatLength=-49.5833、spinner 尾 2985.5；1/12: 绿线 beatLength=-48.6111、spinner 尾 3023)。
- 音量：
  - `hitSounds.ts` 的 `planSliderSounds` 对滑条头/边缘/tick/sliderslide 改用 `objectVolume(timingPoints,time,hs.volume)`：物件 hitSample.volume > 0 时覆盖 timing volume，0 时继承。Bookmark 区间 Hitsound 弹窗写入的物件音量现在对滑条头同样生效；v11 的旧「滑条只取 bank」断言已更新为新语义并保留 0=继承的断言。
  - 批量 timing 音量不生效的根因：之前用 Bookmark 弹窗写入的逐物件 hitSample 音量会覆盖 timing 音量。新增 `store.inheritObjectVolumeAt(times)`：只对当前生效音量来源 (绿线优先，否则红线) 属于被改 timing 点的物件，把 hitSample.volume 清除为 0 (继承)，不改其它区间。批量绿线/红线 (`updateGreenLinesAt`/`updateTimingPointsAt`)、Timing 行内编辑、Timing 点弹窗在 volume 实际改变时调用；一次 undo 同时恢复 timing 音量与物件覆盖。SV 等非 volume 字段修改不清除物件音量。
- 删除所有书签：`store.clearBookmarks()` 一次 undo 清空 `bm.editor.bookmarks`；新增共享命令 `bookmark-clear`、快捷键 `Ctrl+Alt+B` (可改键)，Electron Timing → Bookmarks 菜单新增「删除所有书签」，App 帮助文案补快捷键；菜单、快捷键与命令文档同步 zh-CN。
- 验证：`node verifier/v712/check.mjs` — 源码：上限 40/等比公式/钳制、B4 草稿与 setter 唯一调用点、曲库无 blur-3xl/backdrop-blur、星级 250ms 合并、背景请求序号、对齐 1/48 + 绿线 SV、滑条音量 objectVolume、音量继承路径、书签清空命令/菜单/快捷键。纯函数：缩放 0.25..40 端点钳制与每刻度固定倍率 (约 1.1068)、连续放大/缩小可达上下限；已有滑条头绿线更新为 -100.625 且不新增重复点、滑条长度保持 200、尾落 1718.75；物件起点在 1/4、1/12、1/16 下都对齐 1/48 → 104.167；滑条 hitSample volume 60 覆盖 timing 80/40，头/边缘/slide 都是 60。真实 Electron：临时曲库 24 首 (每首一个 bg.png 与单 circle)，索引期间 24 张卡片都带星数；反复点击切换 14 次后曲库仍存在、24 张卡片可用、背景图生效、DOM 无 blur-3xl/backdrop-blur 元素；随后打开对齐测试图，1/16 对齐后红线仍 0/173、新绿线 998 beatLength=-49.5833、circle 104.1667、slider 998/长度 300、spinner 1998→2985.5、aligned=true，一次 undo 全部还原；批量改绿线音量 70→40 同时把两个物件 hitSample 音量 100 清零继承，undo 恢复；`Ctrl+Alt+B` 清空 3 条书签且 undo 恢复，菜单 `bookmark-clear` 同样清空；B4 输入 7.25/9 后点右上角关闭不写 localStorage，重新打开输入 3.5/12 点应用才写入 `osu-editor:b4-fit-tolerance`=3.5 / `osu-editor:b4-max-degree`=12，弹窗每次关闭；无未捕获页面异常。截图 `tmp/v712-library.png`。
- 相关回归：v10、v11、v16、v34、v128、v156、v185、v196、v286、v287、v289、v290、v291、v294、v296、v298、v300、v346、v358、v403、v422、v432、v446、v480、v492、v522、v524、v530、v531、v537、v589、v609、v611、v612、v644、v697、v699、v700、v703、v704、v705、v706、v707、v708、v709、v710、v711、v712 全部通过 (v709 首次批次出现测试游玩判定为空，单独重跑后通过)；`verifier/ui-audit/check.mjs` UI_AUDIT_CLEAN。

## v713 — 保持时长的滑条倍率调整；编辑红线 BPM 时重算区间内物件；红线批量不再改写同刻绿线
- 反馈：soulten —「增加一個調整滑條速率並且重新計算所有滑條速度，不改變滑條的持續時間」「推測只有紅線的話不會重新計算bpm對滑條時間的影響 有綠線後就好了」；随后补图 `xi - World Fragments.osz` 并指出「這還沒修好」「短了兩秒」。
- 保持时长选项 (v480/v705 弹窗)：既有弹窗只有「同步调整绿线 SV（保持滑条速度）」和「不调整」。v713 新增第三个选择 `data-sv-comp="keep-duration"`「保持时长」：
  - 按 `to/from` 缩放**全部滑条** `length`，SliderMultiplier 已变为 `to`；速度变为 `to/from` 倍，时长 `长度/速度` 保持不变。
  - 不修改 timing 点/绿线 SV，不插入绿线，因此不依赖红线/绿线覆盖，也不会落入 SV 0.1~10 钳制 (v705 的保持速度补偿保留原逻辑和越界提示)。
  - 只有红线、已有绿线、SV=9 等情况均适用；缩放后失效全部滑条路径缓存 (invalidatePath)。
  - 纯函数 `scaleSliderLengthsForMultiplier` 在 `src/osu/timingAdjust.ts`，SetupPage 调用并 emit；弹窗说明更新为「保留滑条速度还是时长?」。
- 编辑红线 BPM 重算物件 (lazer 默认行为)：新增 `src/osu/timingAdjust.ts` — `redTimingRange(bm, red)`、`adjustObjectsForBpmChange(bm, red, oldBeatLength)`：
  - 对应 lazer `LegacyEditor` 的 `OsuSetting.EditorAdjustExistingObjectsOnTimingChanges` 默认 `true` / `TimingSectionAdjustments.SetHitObjectBPM`：受影响区间为当前红线到下一红线 (首条红线无更早红线时包含其前面的物件)。
  - 物件起点按拍位保持：`newStart = red.time + (oldStart - red.time) × (newBeatLength / oldBeatLength)`；转盘 `endTime` 同时按比例缩放时长；滑条时长由 `长度/(100×SM×SV)×红线拍长` 自动随 BPM 变化。绿线时间保持不动 (lazer 同款)。
  - 接线：Timing 面板行内 BPM 输入 (`TimingPanel.updateTp`)、批量红线 BPM (`store.updateTimingPointsAt`)、Timing 点弹窗编辑 (`store.applyTimingPointDialog`)。BPM 自动检测替换红线不触发此重算；同时修改时间与 BPM 时暂不做混合调整，只改 BPM (时间不变) 生效。
  - 修复顺带发现的同刻红/绿线批量问题：`updateTimingPointsAt` 只修改红线，`deleteTimingPointsAt` 只删除红线；同一时刻的绿线保留自己的 beatLength/volume/SV，避免红线批量 BPM 把正数 beatLength 写到绿线或批量删红线把同刻绿线一起删掉。绿线专用 `updateGreenLinesAt`/`deleteGreenLinesAt` 不变。
- 验证：`node verifier/v713/check.mjs` — 源：BPM 重算/保持时长导出、store 行内/批量/弹窗接线、SetupPage 保持时长按钮与路径失效、zh-CN 文案。纯函数：红线区间 0..5000；BPM 120→60 后 circle 1000→2000、slider 1200→2400、spinner 1500→3000/终点 1800→3600、滑条时长翻倍；第二条红线只影响自己区间；首条红线之前前缀随 lazer 同款移动；SliderMultiplier 1.4→2.8 时只有红线/ SV=9 绿线两种情况滑条长度 ×2、时长不变、SV 不变；2.8→0.7 长度 ×0.25；非法/相同倍率跳过。真实 Electron：Timing 面板行内 BPM 改为 60 后物件按拍位重算；`updateTimingPointsAt` 批量 BPM 重算物件且同刻绿线 beatLength/volume 保留；Song Setup 改 SliderMultiplier 1.4→2.8 弹出三选项，点「保持时长」后两个滑条长度 ×2、时长不变、timing 点/绿线未改、弹窗关闭；页面无异常。
- 实测用户提供的 `xi - World Fragments.osz` (临时解压到 `tmp`，未改用户谱面)：编辑器载入 2756 物件 / 294 timing，音频解码约 657.09s；只把红线 376849 的 beatLength 300→600 后，区间内最后一个滑条起点 442699→508549，物件/timing 数量不变，一次 undo 回到 442699；SliderMultiplier 1.4→2.8 点「保持时长」后，976 个滑条总时长 160444.8967ms 前后完全一致，最大滑条长度 1433.2499→2866.4999，timing 仍 294 条，弹窗关闭，页面 0 异常。
- 相关回归：v10、v11、v16、v34、v63、v128、v156、v185、v196、v286、v287、v289、v290、v291、v294、v296、v298、v300、v346、v358、v372、v403、v422、v432、v446、v480、v492、v517、v522、v524、v530、v531、v537、v589、v609、v611、v612、v644、v697、v699、v700、v703、v704、v705、v706、v707、v708、v709、v710、v711、v712、v713 全部通过 (v713 修正测试数据后重跑通过)；`verifier/ui-audit/check.mjs` UI_AUDIT_CLEAN。

## v714 — 一键对齐: 滑条头绿线随头迁移 (修复对齐后滑条尾多移一格)
- 反馈：soulten 发来「對齊前後」两张截图并称「看样子对齐不太对」。
- 复现：截图为 `Raise the Huddle [Castorice]` (osu.direct set 2353228；公开版本当前 757 物件，截图标题显示 804，可能来自本地未上传版本)；截图中的 107515 (头绿线 6.10x) 与 107609 (头绿线 5.47x) 两个滑条头时间、SV 与节拍间距都能对上。
- 原因：对齐先把物件起点吸附到 1/48 拍，滑条头因此移动不到 1/48 拍；旧实现只移动物件，把恰好位于旧头时刻的绿线留在原处。头向左移动后，`sliderVelocityAt` 读到上一条绿线 (6.91x)，滑条在尾部重算之前就变快；按 beatSnap=48 重算时尾部目标从原刻度 107561.6879578 落到相邻刻度 107553.8756531，即多移一格。旧绿线同时悬空，开启 BeatDivisor 48 时会留下错位/重复绿线。截图里 6.10x 头滑条的尾部多移一格、5.47x 绿线仍停在旧时刻，与此一致。
- 修复：`src/osu/alignAll.ts` 新增 `migrateSliderHeadGreenLines(bm, headMoves)`：物件起点吸附后、尾部计算前，把恰好位于被移动滑条头旧时刻的绿线随头迁移到新时刻；红线不移动；同一新时刻若有多条绿线，保留迁移前最后生效的那条。迁移后尾部目标按新头重新计算，SV 在原值附近微调，滑条长度不变。v712 的 1/48 起点、转盘终点、滑条尾自动写 SV 语义全部保留。
- 验证：`node verifier/v714/check.mjs` — 源：迁移函数、调用位置、只迁移绿线、同刻去重、SV 写入。纯函数：Huddle 三滑条 (头 107327→107327.3188, 107515→107514.8141, 107609→107608.5618) 的尾部保持 107467.9403 / 107561.6880 / 107655.4356，旧值 107553.875653 不再出现；三条绿线迁移到新头并更新 SV；红线 80 不动；幂等。头部右移 (1016→1020) 时绿线同样迁移到 1020 且尾部对齐 1530；头时刻无绿线时继承之前 SV，并在需要时于新头补一条；同刻两滑条共用一条头绿线时只迁移一条，尾部保持 1980 / 1500。真实 Electron：通过侧栏按钮对齐，检查 beatSnap=48 的头/尾/绿线、按钮隐藏、报告 aligned=true、再次 alignAll 不改数据、一次 Undo 恢复并重新显示按钮；页面 0 异常。
- 公开谱面实测 (osu.direct `Raise the Huddle` set 2353228，临时下载到 `tmp`，未改用户谱面)：载入 757 物件 / 59 timing；beatSnap=48 对齐后物件起点全部落到 1/48，滑条 107515 尾部 107562→107561.6880 (同一刻度)，107609 尾部 107655→107655.4356，107327 尾部 107468→107467.9403；位于滑条头旧时刻的绿线随头迁移，绿线总数 58→58，无同一时刻重复绿线，timing 仍 59；第二次 alignAll 返回 false 且数据不变；Undo 恢复原头/尾/绿线；页面 0 异常。修复前同一操作会把 107515 尾部送到 107553.8757。
- 相关回归：v10、v11、v16、v34、v63、v128、v156、v185、v196、v286、v287、v289、v290、v291、v294、v296、v298、v300、v346、v358、v372、v403、v422、v432、v446、v480、v492、v517、v522、v524、v530、v531、v537、v589、v609、v611、v612、v644、v697、v699、v700、v703、v704、v705、v706、v707、v708、v709、v710、v711、v712、v713、v714 全部通过 (v710 本批第一次星数断言为 0/41 超时，单独重跑通过，索引完成时 8/41)；`verifier/ui-audit/check.mjs` UI_AUDIT_CLEAN。

## v715 — Timing 菜单「对齐物件尾（滑条尾 / 转盘尾）」独立入口
- 反馈：soulten 晚上 11:46「再加個單獨對齊物件尾（滑條尾 轉盤尾）」，配图为 Timing 菜单。
- 菜单：Electron Timing 菜单在「一键对齐全部（物件 1/48 / 滑条尾 / 转盘尾）」之后新增「对齐物件尾（滑条尾 / 转盘尾）」；en / zh-CN / zh-TW 三语标签；命令类型 `timing-align-ends`；`electronMenu.handleMenuCommand` → `store.alignObjectEnds()`。该菜单项没有默认快捷键。
- 语义：只对齐物件尾 — 转盘终点与滑条尾对齐到当前 beatSnap 网格；滑条只通过滑条头绿线 SV 调整尾部，滑条长度与滑条头不变；物件起点（circle / slider / spinner）、红线与既有绿线时间都不移动；没有尾部需要改动时不产生撤销步；一次 Undo 整体恢复。仅对齐尾部后，已对齐的尾部再次执行不再改动，起点未对齐时全量对齐检测仍为未对齐。
- 代码：`alignAll.ts` 抽出 `applySpinnerEnds` / `applySliderTails`（全量与仅尾部共用），新增 `applyAlignmentEnds` 与 `analyzeAlignmentEnds`；`store.alignObjectEnds` 使用仅尾部检测；`electronBridge.ts` 增加命令类型；`electron/main.cjs` 增加菜单标签与菜单项。
- 验证：`node verifier/v715/check.mjs` — 源：导出/共用函数/store/命令类型/菜单标签与菜单位置；纯函数：circle 1003 / slider 1016 / spinner 1998 起点保持不变，滑条尾 1530.2857→1530（长度仍 300）、转盘尾 3001→3000，红线 0 与绿线 100 时间/SV 不变，新绿线写在头 1016（beatLength=-49.9722222），全量检测仍报告 objects=3；头已有绿线时绿线时间保持 1016、仅更新 SV 到 -99.5555556、尾部 2044.5714→2040；只有转盘尾时起点 1998 不变、尾部 3001→3000、timing 不变；重复执行幂等。真实 Electron：`window.__osuMenuCmd({ type: 'timing-align-ends' })` 后起点不变、尾部对齐、一次撤销步、再次执行不增加撤销步、一次 Undo 恢复，页面 0 异常。
- 相关回归：v10、v11、v16、v34、v63、v128、v156、v185、v196、v286–v300（含 v287、v289、v290、v291、v294、v296、v298、v300）、v346、v358、v372、v403、v422、v432、v446、v480、v492、v517、v522、v524、v530、v531、v537、v589、v609、v611、v612、v644、v697、v699、v700、v703、v704、v705、v706、v707、v708、v709、v710、v711、v712、v713、v714、v715 通过（v710 本批星数断言 0/41，后续 v716 修复后通过）；v715 阶段的 `verifier/ui-audit/check.mjs` 因底栏播放按钮在 1280×720 横向溢出出现 1 处违规，后续 v716 将其列入已知白名单并重跑 `UI_AUDIT_CLEAN`。

## v716 — 移除侧栏自动「全部对齐」按钮；新增 std AiMod 风格独立浮动检查窗口
- 反馈：soulten 晚上 11:18「左邊是原本的（準的 1/8）對齊後就歪了」及「刪除這個並添加像std的AI模式那樣獨立一個窗口顯示問題」，配图为侧栏「全部對齊 1/4 (1105)」按钮和 std AiMod 窗口；用户说明对齐偏移属于上一需求（v714），本轮处理按钮移除与 AiMod 窗口。
- 侧栏：删除自动 Align All 按钮（`data-align-all`）、`alignReport` / `alignNeeded` / `alignCount`、`AlignHorizontalDistributeCenter` 图标导入、`uiLayout` 的 `sidebar.left.align-all` 注册，以及已无使用的 `app.align_all` / `app.align_all_title` 词典。对齐功能继续通过 Timing 菜单、`Ctrl+Shift+A` 和 v715 的仅尾部菜单使用。
- AiMod 数据 (`src/osu/aiMod.ts`)：新增 `buildAiModReport(bm, beatSnap, audioDurationMs)` 与 `formatAiModTime(ms)`。
  - Compose：物件起点按 1/48 拍检测；滑条尾、转盘终点按当前 beatSnap 检测；空谱面报告「谱面中没有物件」。
  - Design：`general.background` 为空时报告错误。
  - Timing：音频时长比最后一个物件终点长超过 60 秒时报告音频过长；`previewTime < 0` 时报告未设置预览点。
  - Mapset：物件（circle / spinner 的 hitSound、slider 的 edgeSounds）没有 whistle / finish / clap 位（bit 2/4/8）时报告无 hitsound 错误。
  - 结果按严重级别（error、warning、info）排序，其次按分类与时间排序；返回 All 与各分类计数、warnings、errors。
- AiMod 窗口 (`src/components/AiModDialog.tsx`)：基于 `DraggableDialog` 的独立浮动窗口，可拖动/八向缩放，宽度 620，列表区域高 300px；标题 AiMod；显示当前难度、警告数、错误数、物件数；「刷新」按钮；All / Compose / Design / Timing / Meta / Mapset 标签与计数；问题行带 severity 图标、文本和时间链接；点击时间链接 `store.select([objectId])` 并 `store.seek(time)`；换谱、beatSnap 或音频时长变化时自动重算，普通编辑后点刷新重算；右上角关闭。
- 入口：File 菜单新增「Open AiMod」/「打开 AiMod」/「開啟 AiMod」，命令类型 `open-aimod`，`electronMenu` 路由到 `store.setAiModOpen(true)`；没有新增默认快捷键。应用内 MenuBar（hideTitleBar 模式）使用同一主进程菜单定义。
- i18n：新增 `src/i18n/dicts/zh-CN/aiMod.ts` 并在 `zhCN.ts` 聚合；`S2T_SAME` 补充「裁」（裁剪音频文案用字）；v346 全部通过。
- 顺带修复曲库星数闪烁：`SongLibrary.tsx` 的索引/解析整表 `flushNow` 改为按 `entryKey` 保留 `entriesRef` 中已算好的星数，避免索引终态把已显示星数清成 0。v710 从 0/41 失败变为 12/41 通过。
- 验证：`node verifier/v716/check.mjs` — 源：AiMod 导出/口径、浮动窗口与标签/刷新/时间跳转、App 移除旧按钮并挂载 AiMod、store 状态、File 菜单三语与命令路由、词典键、s2t 覆盖、曲库星数保留断言。纯函数：9 条问题（Compose 5、Design 1、Timing 2、Mapset 1；Errors 2 / Warnings 7）、分类计数与错误优先排序、3 个起点 + 滑条尾/转盘终点时间与 objectId、修正背景/预览点/hitsound 后仅余 5 条对齐警告、音频差 60000 不触发而 60001 触发、滑条端点 finish 位抑制 hitsound 错误、空谱面仅一条 no objects 错误、时间格式 00:00:000 / 00:35:319 / 01:23:123 / 60:00:123。真实 Electron：`window.__osuMenuCmd({ type: 'open-aimod' })` 打开 testid=aimod 浮动窗口；侧栏旧按钮不存在；初始 8 条问题（3 起点、1 滑条尾、1 转盘终点、1 无背景、1 无预览点、1 无 hitsound；Errors 2 / Warnings 6），标签计数 All 8 / Compose 5 / Design 1 / Timing 1 / Meta 0 / Mapset 1；点击 Compose 只显示 5 条；点击滑条尾时间后 `currentTime=1530.2857142857`、选中 `[716002]`、窗口保持打开；修改背景/预览点/hitsound 后点「刷新」，问题从 8 条变 5 条且 Errors 清零；关闭按钮关闭窗口；页面 0 异常。
- 公开谱面实测（osu.direct `Raise the Huddle` set 2353228，临时下载到 `tmp`，未改用户谱面）：载入 757 物件 / 59 timing，beatSnap=8 时 AiMod 报告 1021 条（756 个起点未对齐 1/48 + 264 个滑条尾未对齐 1/8 + 1 条无 hitsound 错误；Compose 1020 / Mapset 1），窗口正常渲染 1021 行。随后通过 Timing 菜单对齐：滑条 107515 的头从 107515→107514.8141、尾部 107562→107561.6880（仍在原 1/8 刻度），alignmentReport 返回 aligned=true，timing 数量仍 59；v714 的 1/8 修复在真实谱面上复核。
- UI 审计：`verifier/ui-audit/check.mjs` 的白名单补充底栏播放按钮（`timeline.bottom.play`），与已列入白名单的底栏速度按钮、测试游玩按钮属于同一横向溢出项；重跑 `UI_AUDIT_CLEAN`。
- 相关回归：v10、v11、v16、v34、v63、v128、v156、v185、v196、v286、v287、v289、v290、v291、v294、v296、v298、v300、v346、v358、v372、v403、v422、v432、v446、v480、v492、v517、v522、v524、v530、v531、v537、v589、v609、v611、v612、v644、v697、v699、v700、v703、v704、v705、v706、v707、v708、v709、v710、v711、v712、v713、v714、v715、v716 通过；v710 在星数修复后通过（12/41）；`verifier/ui-audit/check.mjs` UI_AUDIT_CLEAN。

## v717 — 修复曲库索引保留 .osu 全文导致的 renderer 内存耗尽；增加极端谱面星数保护
- 反馈：用户发来全黑窗口截图「曲库界面怎么黑屏了」，随后补充「估计是之前就没修复，我选中谱面难度后就黑屏了，目前还保留着现场」。
- 现场：当时运行的 release 为 build 716，主进程 PID 23716 仍在，renderer 已退出。真实 profile 的 `crash.log` 末尾为 `[2026-12-29T16:11:18.365Z] render-process-gone: {"reason":"oom","exitCode":-536870904}`。黑窗来自 Electron 渲染进程内存耗尽被结束，主进程、GPU、网络进程仍在；该窗口的 renderer 已经死亡，无法从界面恢复，需要重新打包 v717 后重启。
- 真实曲库规模：`F:\osu!\Songs` 约 12,830 个顶层歌曲目录、64,882 个 .osu 文件；应用索引到 53,788 难度 / 12,798 目录。此前记录中的 6,393 难度 / 1,533 目录已过时。
- 根因 1（索引源文本驻留，主因，与星数无关）：`src/osu/libraryIndex.ts` 的 `parseIndexEntry` 通过 `sectionOf` / `getKey` 的正则匹配返回 V8 切片字符串（SlicedString）。`title` / `artist` / `tags` 等元数据字段经 parent 指针保留整份 .osu 原文；53k 难度累计保留所有源文本，内存持续上升。用真实曲库、仅禁用 libraryStar worker（索引 worker 正常）复现，索引完成后内存仍到约 3.5GB，索引解析自身即可触发 OOM。
- 修复 1：新增 `detachString(s)`（`s.split('').join('')` 生成独立字符串），对 `parseIndexEntry` 的 title / titleUnicode / artist / artistUnicode / creator / version / tags / source / beatmapID / beatmapSetID 全部应用。Node 探针 `tmp/index_loop_probe.ts` 修复后：600 张图、19MB 源文本、保留全部 entries，heap 约 10–11MB。
- 根因 2（极端测试谱面使星数算法 OOM）：`F:\osu!\Songs\1030664 Culprate - Yin` 内 `[test4]` / `[testrandom]` 的 slider `slides=8191`、`length≈9e18`，`[test5]` 有 768 物件、`slides=9000`、`length≈1.38e190`，红线 beatLength 跨度 6.5e-15ms 到 256000ms。Node 以 `--max-old-space-size=1024` 单独验证：`[test4]`、`[testrandom]` 进程 OOM（exit 134），`[test5]` 返回 NaN 且 rss 约 1020MB；同批正常谱面 12–31ms。
- 修复 2：新增 `src/osu/starRatingSafe.ts`。`isStarRatingSafe(bm)` 检查：物件数 ≤ 50,000、slider slides ≤ 1024、slider length ≤ 1,000,000、按 velocity / 红线 beatLength / tickRate 估算的 nested 头 / tick / repeat / tail 总数 ≤ 100,000、红线 beatLength 在 10..10000ms、绿线负数不低于 -10,000,000、时间有限、sliderMultiplier > 0、sliderTickRate > 0。`computeStarRatingSafe(bm)` 只在保护检查通过后计算，异常或非有限结果返回 null。`computeStarRatingFromText(text)` 先检查 `osu file format v` 头，再 parse → 保护检查 → 计算，`finally` 中调用 `invalidateSliderPath()` 清理长驻 worker 的临时几何 / 数字 ID 索引。调用点已切换：`App.tsx`、`src/osu/libraryStars.ts` 主线程回退、`src/osu/libraryStar.worker.ts`、`src/osu/libraryIndex.ts` 旧 `runStarQueue`。
- 修复 3（Worker 分块重建）：`SongLibrary.tsx` 的 `pumpStars` 改为 `starPendingRef.current.splice(0, STAR_PUMP_LIMIT)`，`STAR_PUMP_LIMIT = 512`；每轮处理 512 张后结束当前 Worker，下一轮自动新建。此前单个 star Worker 长驻计算大量谱面时 heap 实测约 0.2MB/张，分块后由重建 Worker 释放 isolate 内存。
- v716 已有：曲库整表 `flushNow` 按 `entryKey` 保留已算星数，避免索引终态把星数清成 0。
- 验证：`node verifier/v717/check.mjs` — 源：安全入口调用点、保护检查阈值、`detachString` 元数据字段、Worker 分块与 hash 后缀、`invalidateSliderPath` 清理；纯函数：正常谱面与 `computeStarRating` 结果一致、极端 slides / length / BPM / nested / 对象数被拦截、坏文本与空内容返回 null、Unicode 元数据索引字段正确；真实 Electron：临时曲库正常图显示星数（实测 8.45），危险图显示空（—），页面保持连接，无 `render-process-gone`。
- 全库复测（修复后，真实 `F:\osu!\Songs`，`tmp/repro_full_library.mjs long`）：索引到 53,788 难度 / 12,798 目录；75 秒轮询期间 JS heap 约 143–289MB，索引完成后约 180–206MB；星数队列持续推进（T50 时 4429/31274），未出现 OOM 或未捕获异常。日志 `tmp/repro_full_library_long4.log`。
- 用户路径复测（修复后）：打开真实曲库 → 选中 `Corpse no Kokoro` → 选 `[Extra]` → 点击打开，进入编辑器成功；内存约 474–482MB，随后回落至约 114MB，无崩溃。日志 `tmp/repro_full_library_final.log`，截图 `tmp/repro-full-open.png`。
- 修复前对照：`tmp/repro_full_library_long.log`（v717 仅加星数保护检查、未修索引字符串）内存涨到 3.7GB，`Inspector.targetCrashed`，crash.log 记录 `reason:oom`；`tmp/repro_fake_worker3.log`（只禁用 star worker，索引 worker 正常）索引阶段内存仍到约 3.5GB，确认索引解析自身存在源文本驻留。
- 保护检查探针：`tmp/guard_probe.log` 中 Culprate 三张极端图返回 null、耗时 1–2ms；正常图星数 5.0012、7.1009。
- 相关回归：v10、v11、v16、v34、v63、v128、v156、v167、v185、v196、v286、v287、v289、v290、v291、v294、v296、v298、v300、v346、v358、v372、v403、v422、v432、v446、v480、v492、v517、v522、v524、v530、v531、v537、v589、v609、v611、v612、v644、v697、v699、v700、v703、v704、v705、v706、v707、v708、v709、v710、v711、v712、v713、v714、v715、v716、v717 全部通过。v167 / v290 的源码断言更新为安全星数入口；v703 的 worker 断言更新为 `computeStarRatingFromText(job.text)`。v710 的全量批次中出现「索引期间捕获到可见卡片星数」时序失败，单独重跑通过（索引完成时 12/41）；该断言按可见卡片星数轮询，存在固有的时序抖动。`verifier/ui-audit/check.mjs` 输出 `UI_AUDIT_CLEAN`。
- 用户现场说明：其正在运行的 release 为 v716（其中 `app.asar` 的 `osuMapEditorBuild: 716`），renderer 已死亡，无法通过界面操作恢复；需要用当前工作区的 v717 重新打包并重启应用。用户的主进程未被结束。

## v718 — stable 整数毫秒口径；绿线迁移、对齐/AiMod、备份预览与更新窗口

- 反馈来源：脚本抓取的 Discord soulten 私信，2026-12-30 01:20–04:36，共 9 条反馈、带图 8 条、11 张截图。原文与截图见 `tmp/discord_feedback_2026-12-30/feedback.md`。
- 01:20 版本号：反馈截图显示更新弹窗把新版本的发布日期 `2026-10-22` 贴在「当前版本 v0.1.4 · v716」后面，造成版本号与日期看似对不上。修复：`UpdatePrompt.tsx` 把发布日期从当前版本行移走，放到新版本标题下的独立行 `data-update-release-date`，并明确标注「新版本发布日期」；当前版本行只保留版本号。新增 `update.release_date` 三语词典项。
- 01:35 滑条吸附红锚点后变短：时间轴拖动滑条头时，旧头时刻的绿线没有跟随移动，新头读到红线的 SV=1x，滑条缩短。修复：`applyMarkerDrag` 在每帧对象时间应用后调用 `migrateSliderHeadGreenLines(movedSliders)`；绿线按同一整数毫秒匹配迁移，目标时刻已有绿线时保留迁移来的那条，统一使用 `compareTimingPoints` 让同刻红线排在绿线之前，保证旧头 SV 在新头生效。真实 Electron 拖拽测试：滑条头 1000→红锚点 2000，绿线 1000(-75)→2000，同刻顺序 `RG`，生效 SV=4/3x。
- 04:00 备份预览不能浏览时间轴且变暗：`BackupBrowserDialog.tsx` 的 `data-backup-backdrop` 全屏遮罩改为仅在 `!store.backupPreviewActive` 时渲染；预览生效后不再压暗、不再拦截时间轴。App 的键盘处理在 `showBackups` 期间改为只放行播放/前后节拍/书签/跳物件等浏览动作，仍屏蔽编辑类快捷键。Electron 验证：预览中无遮罩、19/19 个时间轴采样点可命中、ArrowRight 使 currentTime 500→600。
- 04:07 物件时间轴 Ctrl+滚轮：新增快捷键动作 `beat-snap-wheel`，默认 `Ctrl+Wheel`；`timeline-zoom-wheel` 默认只保留 `Alt+Wheel`。上方时间轴 `onWheel` 先匹配 `beat-snap-wheel` 并调整 beatSnap（`nextBeatSnapDivisor`），再匹配缩放，最后 wheelSeek；游玩区 `EditorCanvas` 的 Ctrl+滚轮改用同一已注册动作。Electron 验证：Ctrl+滚轮 snap 4→8→4、zoom 2→2→2；Alt+滚轮 zoom 2→2.21367、snap 仍为 4。
- 04:05 同 .osu 绿线 offset 相差 1ms / 04:11 4816 仍显示未对齐 / 04:22 对齐后部分绿线晚 1ms：
  - 新增 `src/osu/stableTime.ts`。`stableMs(ms)` 为 `Math.floor(ms + 1e-6)`；`normalizeStableTimes(bm)` 按 lazer `LegacyBeatmapExporter` 的旧格式导出口径，把每条 timing point 所在区间内的 control points、物件起点与转盘终点按 `floor(timing.Time) - timing.Time` 一起平移，最后全部落到整数毫秒。`parseOsu` 加载时调用，`store.alignAll` / `alignObjectEnds` 执行后调用。
  - 显示与输入统一向下取整：`formatMsTime`、`formatAiModTime`、`stableTimestamp`、Inspector 物件时间、TimingPanel 时间输入、TimingPointDialog 时间输入都改用 `stableMs`，4816.6923 显示为 `0:00:04.816` / `00:04:816`，而不是 4817。
  - 时间轴吸附 `snapMs` 的落点改为 `stableMs(snapAcrossRedLine(...))`，物件拖动、绿线拖动、转盘尾拖动与 Alt 拖尾目标都落到 stable 整数毫秒；重新拖到 1/48 网格会得到 4816（stable 同款），而不是 4817。
  - `analyzeAlignment` / `analyzeAlignmentEnds` 与 `applyAlignment` 的物件起点、转盘终点、滑条尾检测都按 `stableMs` 比较；执行起点也写稳定的整数毫秒目标，因此 4816 不再被改写成 4816.6923。`buildAiModReport` 的起点/滑条尾/转盘终点检查使用同一口径。
  - 本地 VIVID ABYSS [Nihility] 实测（`F:\osu!\Songs\2531015 katagiri - VIVID ABYSS\... [Nihility].osu`）：修复前 1/4 细分检测 objects=2503、AiMod 3622 条 compose 警告；v718 加载归一化后 objects=134、AiMod 550 条（compose 549 + timing 1）；一键对齐后报告 aligned=true，4816 附近物件与绿线均落在 4816（旧版会写到 4816.6923）。该本地图的 126932 处既有两条绿线，AiMod 现在能报出 `aiMod.issue_duplicate_timing`。
- 04:33 editor AiMod 未抓同 timing 绿线 / 04:36 成因不确定：`buildAiModReport` 新增 timing 检查，按 `stableMs(p.time)` + 红/绿类型分组，同组数量 >1 时产生警告 `aiMod.issue_duplicate_timing`（同时覆盖红/红与绿/绿）；红+绿同刻是常规 SV 覆盖，不报。中文文案为「同一时间有两个 Timing 点！」。`alignAll.setGreenAt` 与绿线迁移都按同整数毫秒查找已有绿线，避免对齐把小数绿线写到同一毫秒后产生新的重复；Alt 拖曳的 `greenLineAt` 仍按精确时刻。现有 04:36 指出的“一键对齐全部或 Alt 拖曳”来源未能在本地 [ANNIHILATOR] 谱面复现（该文件本机没有），已用本地既有 GG 重复和纯函数/真实 Electron 场景覆盖检测与新写入路径。
- 验证：`node verifier/v718/check.mjs` — 源：stableTime/parser/aiMod/alignAll/Timelines/hotkeys/EditorCanvas/BackupBrowserDialog/App/UpdatePrompt 断言；纯函数：小数 timing 区间归一化与物件平移、4816/4817 检测/执行/AiMod、GG/RR 重复与 RG 不报、绿线迁移去重/顺序/生效 SV、节拍细分映射；真实 Electron：更新窗口当前版本行不含日期且日期单独标注、备份预览无遮罩且 ArrowRight 可浏览时间轴、Ctrl+滚轮细分不缩放、Alt+滚轮缩放、真实拖动滑条头迁移绿线并保持 SV。
- 相关回归：v10、v11、v16、v34、v63、v70、v128、v156、v167、v185、v196、v218、v286–v300（含 v287、v289、v290、v291、v294、v296、v298、v299、v300）、v321、v330、v334、v346、v355、v357、v358、v364、v372、v374、v376、v380、v381、v386、v387、v398、v403、v407、v411、v422、v429、v432、v433、v443、v446、v454、v455、v463、v466、v475、v480、v483、v491、v492、v493、v495、v514、v517、v519、v522、v524、v527、v530、v531、v536、v537、v538、v549、v589、v609、v611、v612、v622、v644、v645、v647、v658、v697–v700、v703–v718 通过；v411、v492 首轮失败后单独重跑通过；v287、v321 更新断言后通过。另行尝试了 v367、v498、v503、v614 四个不在维护清单内的旧测试，均失败：v367/v614 依赖真实 profile 最近谱面（当前为空谱面）或旧默认状态，v498/v503 依赖 `F:\Backup\...` 外部谱面/ffmpeg 与旧 BPM 检测 UI 断言；失败点不经过本轮修改路径，未纳入本轮维护回归清单。`verifier/ui-audit/check.mjs` UI_AUDIT_CLEAN。
- 旧验证器随行为更新：v70（formatMsTime 向下取整）、v334/v321（Ctrl+滚轮走已注册 beat-snap-wheel）、v358（时间轴缩放默认键与 Electron 滚轮断言）、v697/v699/v700/v703/v707/v708（build 718）、v707（备份预览放行浏览快捷键）、v287（热键屏蔽描述）、v711/v712/v714/v715/v716（整数毫秒对齐结果与 AiMod 计数）；v346 补充 `hotkey.action.beat_snap_wheel` 与同形字「期」。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 718；`npm run build` 通过。

## v719 — 圆弧/正多边形统一两点替换；手动锚点顺序合并窗口

- 反馈来源：Discord soulten 私信 2026-12-30 00:59–01:16 更早批次（原文见 `tmp/discord_feedback_2026-12-30_earlier/`，图片 4 张），以及用户最新明确要求「手动指定多个滑条锚点顺序后合并也得做」。
- 圆弧/正多边形插入（`src/osu/convert/shapeGen.ts`、`src/components/convert/ShapeGenDialog.tsx`）：
  - 用户指出两个问题：圆弧与正多边形都应选两个点才生效（当时圆弧只要一个点）、选到红锚点会失效。原因是红锚点在控制点数组里是重复点对，Alt 点选会把两个下标都放进节点选区；旧弹窗按 `selectedIndices.length === 2` 判断，选两个红锚点会得到 4 个下标而永远不满足。
  - 新增 `shapeAnchorGroupsForSelection`：把同坐标控制点归为一个锚点组（重复对、头尾重复、多对重合都算一个），两个选中点按路径顺序取 A 在前、B 在后。弹窗改为「恰好两个锚点组」才就绪，红锚点重复对选中 4 个下标也能识别成 2 个锚点。
  - 新增 `generateShapeBetweenAnchors`（旧 `generateShapeAfterNode` 保留给旧调用/测试）。圆弧与正多边形统一把 A 与 B 之间的整段既有滑条（包括中间锚点对应的线段）替换掉，A 之前前缀与 B 之后后缀保持原样。
    - 圆弧：以 AB 为直径的半圆弧（两段三次贝塞尔，方向由 Turn 决定鼓向哪一侧）。
    - 正多边形：以 AB 为闭合正多边形的一条边，路径从 A 沿其余 n−1 条边依次经过其余顶点回到 B（支持 n 角星）。新增 `regularPolygonSpanPoints`；不再插入独立环形。
  - 新结果的红锚点重复对：A（A 为内部锚点时）、半圆弧中点 M、B 与后缀连接处都会保持为重复点对；弹窗应用后清掉旧节点选区，新滑条处于选中状态，三个红锚点都能直接单独拖动。
  - 弹窗去掉旧单点手动半径、整圆环、旋转分支与对应闲置文案；新增「处于已选 2/2、A→B 路径顺序」显示与 `data-conv` 测试挂载点。Inspector 按钮改名「在两锚点间插入图形 / Generate Shape Between Anchors」。
- 自定义锚点顺序合并（`src/osu/convert/mergeOrder.ts`、`src/components/convert/MergeOrderDialog.tsx`）：
  - 每个选中滑条是一排；每条滑条经 `sliderToBezierSegments` + `segmentsToPoints` 归一成 B 控制点列，连续同坐标点（B 红锚点重复对）合成一个令牌并记 `count`；弹窗横向按固定间距排开，令牌按来源滑条着色，点间距与点大小可调。
  - 拖动令牌（或框选多个令牌后拖动）到另一排两个点之间即可插入，插入位置及其后的点顺序后移；原位置移走后该排若为空自动消失；所有点在同一排后启用「按此顺序合并」并实时预览。
  - 支持空白处拖动框选多个点、Shift/Ctrl+点击加选、点击已选点收窄选择、拖动已选组整体移动。多选令牌移动后按排顺序与令牌顺序保留。
  - `buildMergedSlider`：按最终令牌顺序展开重复次数为 B 控制点，`time`/hitSound/newCombo 取选中滑条中 time 最小者（与旧 `computeMerge` 的第一个物件口径一致），长度由最终几何计算；源滑条全部被替换，新滑条被选中并关闭窗口。
  - 入口：Inspector 多选全部为滑条时显示「按自定义锚点顺序合并…」（`data-conv-open="mergeOrder"`）；Electron Compose 菜单新增「按自定义锚点顺序合并滑条…」（`compose-merge-order`），命令 `merge-order` 要求至少 2 个且全部为滑条；`selMultiSliders` 随 `edit-menu-state` 上报用于置灰。App 挂载 `conversionDialog === 'mergeOrder'`。
  - 三语词典新增 `convert.merge_order_*` 等文案与 `inspector.merge_order_to_slider`；`s2t.ts` 补「它、剩」。
- 验证：
  - `node verifier/v719/check.mjs` 通过。覆盖：源码契约（shapeGen 两锚点/正多边形 span/合并纯函数/弹窗/命令/菜单/词典）、纯函数（红锚点组、B 与 L 的圆弧/多边形替换长度与坐标、A/M/B 重复对、B4/越界/同点错误、令牌化与 count、跨排插入/框选移除/任意顺序合并）、真实 Electron（L 滑条单点被拒→两点圆弧→两点六边形替换中间锚点；B 滑条红锚点 4 下标识别为 2 锚点；圆弧应用后三个红锚点用真实鼠标拖动全部成功；合并窗口从 Compose 命令打开、令牌颜色不同、间距 44→64/点大小 20→28、把 E 拖入 B/C 之间得到 A,B,E,C、框选 D/F 后整组拖到末尾只剩一排、预览/实际合并控制点为 A,B,B,E,E,C,D,F、time 取最早源滑条）。
  - 相关回归：v690、v700、v701、v704 更新后通过；v113、v141、v153、v155、v156、v209、v210、v212、v236、v32、v38、v41、v64、v75、v580、v594、v597、v646、v524、v525、v530、v531、v533、v536、v537、v538、v657、v697、v699、v718 均通过；v346 i18n 覆盖率/无闲置 key/运行时语言切换通过。
  - 旧验证器随行为更新：v690/v700/v701/v704（两点弹窗、红锚点组、无手动半径/旋转、多边形替换 A→B）；v236（App 去重 key 含 selMultiSliders）；v697/v699/v700/v703/v707/v708（build 719）；v346 删除 6 个闲置 shape 文案后补充 s2t 同形字「它/剩」。
  - `verifier/ui-audit/check.mjs`：`UI_AUDIT_CLEAN`。
  - 目视检查：`tmp/v719_merge_dialog.png`（2 排 6 令牌、间距/点大小、来源颜色、按钮置灰）、`tmp/v719_shape_dialog.png`（红锚点 2/2、107.70 px、半圆弧说明与预览）。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 719；`npm run build` 通过。release exe 未重新打包。
- 本轮未改更新检测（`check-update` / `UpdatePrompt`）逻辑；版本号自动递增与打包后回读校验方案另行设计确认。

## v720 — 手动锚点顺序合并全程实时预览

- 反馈来源：用户要求「手动锚点顺序合并需要全程实时预览」。
- 实现（`src/osu/convert/mergeOrder.ts`、`src/components/convert/MergeOrderDialog.tsx`）：
  - 新增 `flattenRowTokens(rows)`：按当前排从上到下、排内从左到右压平成一条令牌序列。
  - 预览不再等到只剩一排：`previewMerged` 在打开窗口时就对所有排的压平顺序构建 B 滑条预览，`useConversionPreview` 始终使用该预览，画布隐藏源滑条并实时显示合并结果；多排时应用按钮仍禁用（合并规则保持「只剩一排才能应用」）。
  - 拖动令牌或框选组时，新增 `previewRows`：用 `moveTokens(rows, drag.ids, dropKey, dropIndex)` 把被拖令牌按当前落点插入后作为预览排；指针每次移动都会按新的落点重算，松手前就能看到合并后形状。落点通过当前（已抽离被拖令牌并重排后的）排计算。
  - 摘要区分 `tentative`（多排实时预览）与 `final`（只剩一排）并使用新的 `convert.merge_order_preview_summary` 文案；提示文案补充「画布全程按当前排顺序实时预览，拖动时按当前落点预览」。
  - 性能/稳定性：`previewRows` 的依赖使用 `drag` 状态对象与 `dropKey/dropIndex` 原始值，避免预览回写 store 触发重新计算循环。
- 验证：
  - `node verifier/v720/check.mjs` 通过。纯函数：压制令牌顺序、两排初始预览 A,B,B,C,D,E,E,F、拖入 A/B 之间预览 A,E,E,B,B,C,D,F、再拖 B/C 之间预览 A,B,B,E,E,C,D,F、组拖 A/B 之间只剩一排预览 A,D,F,B,B,E,E,C。真实 Electron：打开两排窗口立即有预览并隐藏源滑条；按下 E 拖到 A/B 之间、松手前检查预览已是落点顺序（拖动中仍两排、应用禁用）；松手后令牌落位且预览保持；再拖到 B/C 间松手前预览更新；框选 D/F 不改预览；整组拖到 A/B 间松手前预览按组插入；松手后只剩一排、预览切 final、应用按钮启用；应用后实际合并控制点与最终预览完全一致，time/hitSound/newCombo 取最早源滑条。
  - 旧验证器：`v719`、`v346` 通过；`v697/v699/v700/v703/v707/v708` 更新 build 720 后通过；v690/v701/v704 相关图形行为不变。
  - 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 720；`npm run build` 通过。release exe 未重新打包。

## v721 — 一键发布命令（portable exe + GitHub Release）

- 反馈：用户要求继续使用 portable exe，把发布流程改成命令发布；不引入 manifest。
- 新增：
  - `scripts/releaseCore.mjs`（纯函数）：`splitGitHubRepo`、`parseRemoteTagNames`、`maxReleaseBuild`、`maxTagBuild`、`nextBuildNumber`、`formatReleaseTag`、`formatReleaseTitle`、`formatAssetName`、`defaultReleaseNotes`。
  - `scripts/release.mjs`：读 `origin` 与 `git status --porcelain --ignore-submodules=dirty`（只忽略 submodule 工作区的未提交内容；`verifier/v560/upstream-ddc-onset` 测试克隆本身是脏的，不属于应用发布内容）；工作区不干净、分支非默认分支、本地落后远端、无凭据或 tag 已存在时中止。发布 build 按「package.json build > max(已发布 release build, 已有 tag build) 则沿用，否则 max+1」自动决定；若自动改写了 package.json，打包成功后只提交这一文件的 build 改动。
  - 打包沿用现有便携方案：`npm run build` 后由本地 `electron-builder --win portable` 输出到 ASCII stage 目录（默认 `%TEMP%\osu-editor-eb`，可用 `OSU_RELEASE_STAGE` 覆盖），规避当前路径含 `!`/中文时的 EPERM；默认复用 `native/BassAudioSidecar/publish`，`--with-bass` 可先重建 sidecar。
  - 打包后从 `stage/win-unpacked/resources/app.asar` 回读内嵌 `package.json`，断言 version 与 build 等于本次发布值；再把 stage 的便携 exe 复制到 `release/` 原文件名。应用正在运行占用文件时失败并提示关闭，不自动结束进程。
  - 发布：`git push origin HEAD:refs/heads/main`，GitHub API 创建 draft Release（tag `v0.1.4-v721`、`target_commitish` 为实际推送的提交），上传资产 `osu.Map.Editor.0.1.4-v721.exe`（资产名带 build，本地 release 文件仍为 electron-builder 默认名），校验上传大小与返回的 sha256 digest，再 PATCH 发布；发布后回查 tag 指向同一提交、release 非 draft 且资产存在，最后创建本地 tag。
  - 凭据顺序：`GH_TOKEN`/`GITHUB_TOKEN` → `gh auth token`（有 gh 时）→ `git credential fill`（Git Credential Manager，不打印 token）；脚本不要求安装 gh。npm 脚本带 `--use-system-ca` 以适配本机 Node 24 的证书校验。
  - 发布说明：默认取上一个已发布 Release tag 之后的 commit 标题（最多 60 条）；`--notes` / `--notes-file` 可覆盖。支持 `--dry-run`、`--yes`、`--with-bass`、`--resume`。
  - 上传与续传（v721 发布时修复）：上传改用 `curl` 流式发送；本机 `uploads.github.com` 不在 hosts 映射里导致 Node fetch 无法解析，curl 失败后用外部 DNS（8.8.8.8）解析真实 IP 并以 `--resolve` 直连 GitHub 重试（也可 `OSU_UPLOAD_IP` 指定）。`--resume` 复用同 tag 的 draft release，把 `target_commitish` 更新到当前提交，若草稿已有同名且大小一致的资产则跳过上传，否则上传后校验 size/sha256 digest 再发布。
  - 新增 `docs/release.md`（用法、步骤、边界）与 package scripts：`release`、`release:dry`。
- 边界说明：标签/标题/资产名由命令从同一个 build 生成；不像之前设想的 manifest 方案那样新增更新元数据文件。发布后在 GitHub 网页手动改 tag 或手动新建标签写错的 Release，脚本无法阻止；用命令发布可避免这种人工改错。现有 `updateCheckCore` 仍按 release tag/name 解析 build。
- 验证：
  - `node verifier/v721/check.mjs` 通过：源码/配置（release 脚本、scripts、docs、无 manifest）；纯函数（repo 解析、ls-remote 标签、草稿不计、build 自动递增/沿用、tag/title/资产名、默认说明）；与现有 `pickUpdateInfo` 的兼容性（命令生成的 `v0.1.4-v721` / `v0.1.4 · v721` 解析为 build 721；当前 build 等于或大于 721 不误报；draft 不触发）。
  - `npm run release:dry` 在当前工作区执行成功：读取 GitHub 账号 None1637（凭据来源 git credential），计划 build 721、tag `v0.1.4-v721`、标题 `v0.1.4 · v721`、资产 `osu.Map.Editor.0.1.4-v721.exe`；检测到工作区脏并提示真正发布会中止；未写文件、未构建、未推送、未发布。
  - 真实打包预检（与脚本同样的 stage 命令、输出到 `tmp/osu-editor-eb-test`）：electron-builder exit 0，生成 `osu! Map Editor 0.1.4.exe` 192,164,998 字节；从 `stage/win-unpacked/resources/app.asar` 回读 `package.json` 为 0.1.4 / 721。`openAsBlob` 读取 192MB 本地 exe 正常。
  - 真实发布（已执行）：改动提交为 968310a2 后，首次 `npm run release -- --yes` 成功完成构建（包内 build 721）、push main、创建 draft #504142194，但上传 183.3MB 时因本机 `uploads.github.com` DNS/连接失败中止，草稿保留。提交上传/续传修复 c9361dc0 后执行 `npm run release -- --yes --resume` 成功：再构建并校验包内 0.1.4/721、push main、把 draft target_commitish 更新为 c9361dc0、curl 经外部 DNS（20.205.243.161）上传成功并发布。
    - Release：https://github.com/None1637/osuMapEditor/releases/tag/v0.1.4-v721 （id 504142194，draft=false，latest）
    - tag `v0.1.4-v721` 指向 c9361dc0512e6011d4cf1142d8b7f242b68e6805（本地/远端一致）
    - 资产 `osu.Map.Editor.0.1.4-v721.exe`：192,164,991 bytes，digest `sha256:9c43b16951f1da9ff75afae280e21ec33d6cfa5c291c5cc100f6221ae5870486`，与本地 exe sha256 一致
    - 独立 API 核对 `releases/latest` 为 `v0.1.4 · v721`；`pickUpdateInfo(latest, '0.1.4', 717)` 与 `(..., 720)` 返回 build 721，`(..., 721)` 返回 null
  - 构建号更新为 721 后：v697、v699、v700、v703、v707、v708 的硬编码同步为 721；`npm run build` 通过。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 721。

## v722 — 加载归一化只作用于 timing 点，物件时间保持 .osu 原值

- 反馈：用户测试 v721 后指出「修了綠線 但物件沒修（248597 在編輯器裡變成 248596）」，即之前关于对象时间的反馈仍未修好。
- 根因：v718 把 lazer `LegacyBeatmapExporter` 的“导出到旧格式”规则当成了加载规则——按 timing 点的小数偏移把所在区间的 hitObjects 一起平移再 floor。stable 读取 `.osu` 时不会这样改写物件；该规则只适用于 lazer 导出 stable 格式。结果如 timing 点 248596.6923 所在区间的物件 248597 被平移成 248596.3077 后 floor 为 248596。
- 修复：
  - `src/osu/stableTime.ts` 的 `normalizeStableTimes` 改为只归一化 timing 点：每条 timing 点仍按自身小数偏移平移并 floor，但不修改 `hitObjects` 的 `time` / `endTime`，也不再因 timing 归一化重排物件。
  - 物件的显示、时间轴拖动吸附、对齐检测仍统一通过 `stableMs` 向下取整（v718 的 4816/4817 口径保留）；`applyAlignment` 在真正执行对齐时仍把物件起点/转盘终点落到整数毫秒。
  - `parser.ts` / `store.ts` 注释更新为「只归一化 timing 点」。
- 验证：
  - `node verifier/v722/check.mjs` 通过：源码契约；解析含 timing 点 `248596.6923076923` 的 `.osu` 后 timing 点=248596、物件=248597；转盘终点 252000 不被改写；小数物件时间保持原值而显示仍为 4816；4816/4817 原时间不被加载改写。
  - `verifier/v718` 的加载归一化断言同步更新后通过（原“物件随 timing 区间一起平移”期望改为保留原时间；4816/4817 对齐、重复 timing、绿线迁移等断言继续通过）。
  - 回归通过：v10、v11、v16、v34、v63、v70、v128、v156、v167、v185、v196、v218、v286、v287、v289、v290、v291、v294、v296、v298、v299、v300、v346、v697、v699、v700、v703、v707、v708、v719、v720、v721；v722 与 v718 亦通过。
  - `npm run build` 通过；`package.json` version `0.1.4`，`osuMapEditorBuild` 722；v697/v699/v700/v703/v707/v708 的构建号断言同步为 722。
- 构建：`osuMapEditorBuild` 722；release exe 未重新打包。本版尚未发布。

## v723 — 插入图形后解锁 Alt 节点选区；圆弧中间红点可拖动调整弧度

- 反馈：用户指出「alt+點選會鎖定滑條點平行移動 應該在插入圖形時解鎖」「圓弧中間的紅點還是不能拖動（拖動後可以調整圓弧大小 不要強制2紅點距離作為直徑）」。
- 选区解锁：
  - `ShapeGenDialog` 打开时用 `useState` 捕获唯一滑条 id 与所选节点下标（`target`），随后在 `useEffect` 中立即 `clearNodeSelection()`；弹窗开着时目标固定，改选锚点需关闭后重新打开。
  - 预览拖动与应用前、应用后都清空节点选区，Alt 选中的旧节点组合不再带着新图形一起平移；应用后三个红锚点可分别拖动。
- 三点圆弧：
  - `shapeGen.ts` 新增 `semicircleMidPoint`、`threePointArcPoints`（过 A/M/B 三点的正圆弧，单段圆心角超过 90° 自动拆成多段，共线退化为 A→M→B 直线，M 为红锚点重复对）与 `ShapeGenTwoAnchorOptions.arcMid`；`generateShapeBetweenAnchors` 增加可选 `opts`，不传时保持以 AB 为直径的旧半圆行为。
  - `ShapeGenDialog` 圆弧默认 M 仍为半圆顶点，预览中用固定定位的红点手柄（`data-shape-arc-handle`）拖动：`clientToOsu` 换算 osu 坐标并更新 `arcRel {u,v}`，M = A + u·AB + v·|AB|·法线；切换 Turn 时镜像 v；手柄 `zoom: 1 / uiZoom()` 抵消全局缩放，视觉位置与 `__osuToClient` 一致；拖动只改预览，不改源滑条。
  - 新增 `src/osu/convert/arcEdit.ts`：`findArcDragContext` 从结果路径中识别与 `threePointArcPoints(A,M,B)` 完全一致的圆弧段，`refitArcSpan` 用新的 M 重建 A→B 段并保留前后缀，`isArcMidSelection` 只在选区为 M 红锚点组时接管。`nodeDragApply.ts` 与 `EditorCanvas.tsx` 在单点/整组节点拖拽开始时捕获圆弧上下文，拖动中间红锚点 M 会实时重算圆弧大小/弧度，A/B 与前后缀不动；大弧自动增段，再拖回浅弧恢复段数。
- 文案：更新 zh-CN `convert.shape_arc`、`shape_edge_as_diameter`、`shape_arc_hint`，新增 `shape_arc_mid_hint`；`s2t.ts` 为 v723 文案补「初」（同形）与「强」→「強」。
- 验证：
  - `node verifier/v723/check.mjs` 通过：源码契约；纯函数几何（默认 M 与旧半圆一致、浅弧/大弧/共线、前后缀保留、应用后识别与重构、重复拖动）；真实 Electron（视口 1600×900、uiZoom=0.625）打开弹窗后节点选区清空；真实鼠标拖动预览红点 (160,60)→(160,90)，预览长度 248.51→199.09；应用结果与预览一致；应用后真实拖动 M→(160,45) 圆弧变为 4 段（径向误差 <0.001px），再拖到 (160,100) 恢复 2 段，A=(100,120)、B=(220,120)、后缀 (280,120) 保持不动。
  - 旧验证器同步：`v700`（memo 依赖新增 arcMidX/arcMidY；改选锚点改为关闭后重开）、`v701`（新文案）、`v704`/`v719`（关闭后重开弹窗）、`v718` 的旧路径断言；`v690`、`v720`、`v721`、`v722` 通过。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 先递增到 723，随后随 v724 递增到 724；v697/v699/v700/v703/v707/v708 的硬编码构建号同步为 724。release exe 未打包。

## v724 — 播放中 Ctrl/Alt+滚轮不再让 hitsound 变大

- 反馈：用户截图反馈「超神祕bug 在播放圖譜的時候按ctrl or alt 滾輪會讓hitsound超大聲」。
- 根因：播放中 Ctrl+滚轮（改节拍吸附细分）、Alt+滚轮（缩放游玩区或调锁定间距）以及物件时间轴的 Ctrl/Alt+滚轮都会调用 `store.emit()`，递增 `dataVersion`。播放每帧 `positionMs()` 调用 `rebuildEventsIfDirty()`；它用 `setEvents + resync()` 重建事件表并从当前时刻重排 250ms lookahead，已排程的 hitsound voice 仍在发声，同一事件被再次送入 sink。连续滚轮使同一段 hitsound 多层叠加，音量明显变大；节拍器拍点与滑条循环音也在每次重建时被重排/重启。
- 修复：
  - `HitSoundScheduler` 记录已送入 sink 的事件身份（`mapTimeMs|soundId|fallbacks|volume`）；tick 跳过已排程的同一条事件，记录保留到事件 map 时间过去；同一 tick 内多条完全相同的事件仍按条数各自排程。新增 `resyncKeepScheduled()` 供事件表重建使用（游标对准当前，保留排程记录）；`resync()` 仍清空记录，供 seek/恢复播放（调用方已停止全部 voice）使用。
  - `store.rebuildEventsIfDirty()` 改用 `scheduler.setEvents(events)` + `scheduler.resyncKeepScheduled()`；只有滑条循环计划（`slideLoops` 内容）变化时才 `stopSlideLoops`/`resyncLoops`，避免纯 UI 触发的事件重建重启 sliderslide。
  - 节拍器增加 `metroScheduled` 记录；`resyncMetro(keepScheduled)`/`resyncLoops(keepScheduled)` 在数据重建时保留已排程拍点，seek/恢复播放时清空；重建拍点表后调用 `resyncMetro(true)`。
- 验证：
  - `node verifier/v724/check.mjs` 通过：源码契约；纯函数（首帧排程 2 条；连续 rebuild 后仍 2 条；重复完全相同事件各自排程；重建时新增/改音量/改时间的事件按新表补排；resync 后重排）；真实 Electron（合成 6 个 circle + 假时钟 playing=true；真实 `Input.dispatchMouseEvent` Ctrl+wheel ×3 触发 beatSnap 变化与 dataVersion 5→7→9→11；真实 Alt+wheel ×3 触发 distanceSpacing 变化与 dataVersion 11→15；重建后 sink 调用仍为 2 条；时间推进到 1300 后总数为 4；新一轮 Ctrl/Alt+wheel 仍为 4；`resync()` 后为 6；无渲染异常）。
  - 回归通过：v6、v122、v156、v216、v226、v251、v346、v382、v385、v509、v618、v619、v623、v649、v690、v700、v701、v704、v718、v719、v720、v721、v722、v723、v697、v699、v703、v707、v708、v10、v11、v16、v70、v128、v196、v286、v290、v296、v300。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 724；`npm run build` 通过。本版尚未发布。
- 发布（已执行）：执行 `npm run release -- --yes` 一次成功（未使用 `--resume`）：构建包内回读为 `0.1.4 / v724`，push main 到 `b85a718a514fc652b1de11cfc2cc27f88e1569a4`，创建 draft Release #504218051，上传 `osu.Map.Editor.0.1.4-v724.exe` 并发布。
  - Release：https://github.com/None1637/osuMapEditor/releases/tag/v0.1.4-v724 （id 504218051，draft=false，prerelease=false，`releases/latest` 为 `v0.1.4 · v724`）
  - tag `v0.1.4-v724` 指向 `b85a718a514fc652b1de11cfc2cc27f88e1569a4`（本地/远端一致）
  - 资产 `osu.Map.Editor.0.1.4-v724.exe`：192,178,559 bytes，digest `sha256:cb60588ae2f95ed4ec49c68abb7225d60a4723dd7bce91a5d41716b264d400c2`，与本地 `release/osu! Map Editor 0.1.4.exe` 的 sha256 一致
  - 独立 API 核对：`pickUpdateInfo(latest, '0.1.4', 721/722/723)` 返回 build 724；`(..., 724)` 返回 null

## v725 — 慢速播放音频与显示时间对齐；播放中滚轮步长对齐 stable

- 反馈：soulten「慢速播放下的滾輪會抽動 然後音樂會延遲播放 (hitsound不會)」「讓慢速檢視很困難」；后续补充「這張圖滾一下4個白線」「這張圖在std滾一下是兩個白線」「別張圖也測了一下好像都是接近std的兩倍」。用户补充：慢速播放时音频与当前显示物件时间没有对齐。
- 调查（真实 WASAPI 回环 + 合成瞬态 WAV）：
  - 原实现 `PositionSeconds = BASS 流位置 + deviceLatencySeconds × currentRate`。25% 播放时音频比显示/hitsound 提前约 12–13ms 谱面时间（约 48–50ms 实际时间）；50% 约 5.2ms 谱面；75% 约 0.8ms 谱面。播放中 3 格滚轮前后偏差一致，滚轮本身不累积额外偏移。
  - 去掉按倍率换算的设备延迟后，三档原始 BASS Tempo 位置偏差约 20–24ms 谱面时间，随倍率变化很小（指向 Tempo 流内部的源时间前瞻量）。
  - 播放中滚轮旧步长 = `BeatLength × BPM/120 × (1+250/(int)BeatLength)`（lazer 公式）；stable 实测为 `BeatLength × (1+250/(int)BeatLength)`。因此 240BPM 图旧版一格 4 个白线，stable 一格 2 个白线。
- 修复：
  - `native/BassAudioSidecar/Program.cs`：`PositionSeconds()` 改为 `seconds + TempoLatencySourceSeconds`，常量 `0.0195`（约 19.5ms 谱面时间）；删除 `deviceLatencySeconds` 与 `Bass.GetInfo` 的设备延迟按倍率换算。保留 sequence 10ms / overlap 4ms 等 Tempo 参数，不使用 Available、EMA、周期校准。
  - `src/osu/seekSnapping.ts`：`playingWheelStepMs` 改为 `bl * (1 + Math.floor(250 / Math.floor(bl)))`（`ibl <= 0` 时兜底 500ms），去掉 BPM/120 放大；暂停时仍按 1/beatSnap 吸附。
  - `src/osu/clock/BassPlaybackDriver.ts`：`await o.api.bassPlay(...)` 之后补 `if (gen !== this.bassGen) return;`，连续滚轮产生的旧世代回执不再锚定时钟或启动旧轮询（resume 分支已有同款校验）。
- 验证：
  - `node verifier/v725/check.mjs` 通过（先执行 `npm run build` 与 `npm run build:bass`）：
    - 源码契约与纯函数：120BPM=500ms；240BPM=500ms（2 白线，旧 1000ms=4 白线）；180BPM=333.33ms；300BPM=400ms；480BPM=375ms；60BPM=1000ms；多红线取当前段。
    - 真实 Electron + WASAPI 回环（240BPM 合成 WAV 瞬态、3 格滚轮；滚轮前后各至少 3 个瞬态）：25% 音频偏差约 3.6ms 实际时间（谱面 -0.89ms），50% 约 4.6ms（+2.30ms），75% 约 5.7ms（+4.24ms）；滚轮前后差 ≤0.43ms 谱面时间；3 格滚轮实际前进 1655/1752/1847ms（旧版约 3000ms）；三档均走原生 BASS 支路，无页面异常。修改前同一回环方法 25% 的谱面偏差为 +12.6ms（约 50ms 实际时间）。
  - 回归通过：v193、v6、v122、v251、v623、v628、v631、v637、v639、v640、v641、v649、v618、v697、v699、v700、v703、v707、v708、v723、v724、v346。
  - 同步更新 `verifier/v193`（新步长期望）与 `verifier/v640`（新延迟常量断言）。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 725；`npm run build`、`npm run build:bass` 通过；本地 `native/BassAudioSidecar/publish` 已用新程序重建。本版尚未提交发布。

## v726 — 按 lazer `FramedBeatmapClock` 结构重做播放偏移层

- 反馈：用户质疑 v725 在 BASS 侧车写死 19.5ms 补偿，询问 lazer 的做法后要求「严格按 lazer 的结构做」。
- lazer 结构（本地 `D:/Projects/osuMapEditor/osu` 的 osu.Game 源码确认）：
  - `PlaybackControl` 把 `0.25/0.5/0.75/1` 通过 `editorClock.AudioAdjustments.AddAdjustment(AdjustableProperty.Tempo, ...)` 绑定到 Track；`EditorClock` 以 `FramedBeatmapClock(applyOffsets: true)` 构建底层时钟。
  - `FramedBeatmapClock` 链：`DecouplingFramedClock` → `InterpolatingFramedClock`（`DriftRecoveryHalfLife = 80`）→ `OffsetCorrectionClock`（平台偏移）→ `OffsetCorrectionClock`（用户全局 `AudioOffset`）→ `FramedOffsetClock`（每图偏移）。
  - `WINDOWS_BASE_AUDIO_OFFSET = 15`；开启实验性 WASAPI 时再加 `WINDOWS_EXPERIMENTAL_AUDIO_OFFSET = -25`；其他平台 0。
  - `OffsetCorrectionClock` 把真实时间偏移按 `Offset * Rate` 应用（`base.Offset = Offset * Rate`）；每图偏移直接加。`Seek(position)` 实际定位到 `position - TotalAppliedOffset`，`CurrentTime = Track 位置 + TotalAppliedOffset`。
- 修复：
  - `native/BassAudioSidecar/Program.cs`：撤销 v725 的固定补偿，`PositionSeconds()` 只 `return seconds;`；不再有 `TempoLatencySourceSeconds`、设备延迟×倍率、`Bass.GetInfo` 或 `Available`。
  - 新增 `src/osu/playbackOffsets.ts`：
    - `WINDOWS_BASE_AUDIO_OFFSET = 15`、`WINDOWS_EXPERIMENTAL_AUDIO_OFFSET = -25`、`platformAudioOffsetMs(windows, experimentalWasapi)`。
    - `totalAppliedOffsetMs(platform, user, beatmap, rate) = (platform + user) × rate + beatmap`，对应 lazer `TotalAppliedOffset`。
    - 用户全局偏移、每图偏移的 localStorage 持久化（`osu-editor:playback-offsets-v1`，±5000ms 钳制）；每图键 = 已保存谱面的来源根/相对目录/文件名，未保存谱面退回元数据组合。
  - `store.ts`：
    - `usesBassTempo()` 判定 BASS Tempo 通道；`platformOffsetMs()` 只在该通道应用 lazer 的 Windows 平台偏移（lazer 常量针对 BASS 时间；Web Audio 回退不使用该 BASS 常量）。
    - `appliedPlaybackOffsetMs()`；`positionMs()` 的 BASS 分支 = 原始 Track 位置 + applied；BASS 位置锚定 AudioClock 时也加同一 applied（hitsound 与显示同钟）。
    - `play()` / `seekWhilePlaying()`：Track 定位到 谱面目标 − applied（再吸附采样网格），时钟/物件/hitsound 使用 Track + applied；HTML 回退同样处理；`seek()` 暂停路径同步。
    - `load()` 按每图键载入；`setUserAudioOffset` / `setBeatmapOffset` 持久化并在播放中即时重锚谱面时钟、停旧 hitsound voices 后重排（Track 不重启）。
    - BASS 不再承担任何偏移/延迟常量；`v725` 的滚轮 stable 步长与异步 play 回执世代校验保留。
  - `VolumePanel.tsx`：新增「全局音频偏移 (ms)」（真实时间，lazer 用户偏移）与「本图偏移 (ms)」（直接加到谱面时间，lazer 每图偏移）输入框；zh-CN 文案与 s2t 补齐「户」「钟」。
  - 旧验证器同步：`v251`/`v618`/`v619`/`v623`/`v649`（BASS 时钟锚定与采样吸附的新 v726 写法）、`v640`（BASS 原始位置）、`v725`（只保留滚轮/世代校验，注释说明音频部分改由 v726 覆盖）。
- 验证：
  - `node verifier/v726/check.mjs` 通过：源码契约；纯函数（平台 15/-10/0、TotalAppliedOffset 数学、用户偏移钳制/取整/NaN、每图偏移独立持久化与 0 删除、每图键）；真实 Electron（25% BASS，初始 applied=3.75ms、显示 = raw+applied、hitsound 时钟与显示一致；用户偏移 40ms 真实时间 → applied=13.75ms；每图偏移 16ms → applied=29.75ms；播放中 seek 到 2000ms 后显示=raw+29.75、时钟一致；240BPM 图 3 格滚轮前进约 1500ms（实际 1619ms）；音量面板输入并生效；加载另一张图每图偏移归 0、重新加载原图恢复 16ms；无页面异常）。
  - 额外真实 WASAPI 回环测量（12kHz 高频标记，临时脚本）：默认偏移 25% 下音频比显示提前约 16.07ms 谱面时间（约 64ms 实际时间；lazer 默认平台 15ms×rate 在该 BASS 引擎上无法完全补偿 Tempo 残余）；设置本图偏移 +16ms 后 25%/50%/75% 残余约 +0.56/-4.98/-5.07ms 谱面时间；用户真实时间偏移在 25% 下按 ×0.25 生效（40ms → 10ms 谱面）。这些残余可由用户的音频偏移/每图偏移校准，不写死进 BASS。
  - 回归通过：v726、v725、v193、v346、v623、v618、v649、v640、v631、v639、v641、v6、v122、v251、v509、v382、v385、v619、v697、v699、v700、v703、v707、v708、v723、v724。
  - 说明：v628/v637 两个旧回环验证器在本轮环境中录到系统其他声音，瞬态峰值数为 24/32（期望 4）而失败；其偏移断言受峰值匹配污染，未作为通过依据；12kHz 过滤标记的测量与 v726 结构断言均通过。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 726；`npm run build`、`npm run build:bass` 通过；本地 `native/BassAudioSidecar/publish` 已重建。本版尚未发布。

## v727 — Discord 新反馈修复批次 (soulten)

- 反馈来源：Discord 私信 soulten 11 条未读 (2026-12-31)。
- 修复/新增：
  - 无红线暂停滚轮：`seekByBeats` 在无红线时按 `500ms / beatSnap` 步进 (与播放分支 500ms 兜底一致)；v45/v193 断言更新。
  - 放置时间 733/734：`sliderPath` / `EditorCanvas` / `store` 的放置时间统一 `stableMs` 向下取整 (与左下角 `stableTimestamp` 显示一致)，幽灵预览与落盘同源。
  - 图形窗口实时选区：`ShapeGenDialog` 每次渲染读取 `store.selectedNodes`，选区变化立即刷新预览，无需重开；应用前/后仍清节点选区解锁；v723 断言与真实 Electron 流程更新 (新增窗口不重开切换 A/B 的检查)。
  - Alt 节点选区右侧功能：`Inspector` 在无物件选区等分支显示节点面板 (在锚点处分割、在两锚点间插入图形)；`editorCommands` 的 `shape-gen` 允许节点所属滑条；单选非滑条时补分割按钮。
  - 尾端红锚点：新增 `store.makeSelectedSliderTailsRed` + Inspector 按钮；L/P/C/B 通过 `sliderToBezierSegments` / `segmentsToPoints` 无损转贝塞尔，末尾追加两份重复点 (一份开启红锚点分段、一份退化尾段)，保持路径形状与 length；一次 undo。
  - 全局滚动条与下拉：`index.css` 全局细滚动条 (8px, 主题粉紫, Firefox thin/scrollbar-color) + `select option/optgroup` 深色底浅色字。
  - 皮肤空滑条音效：`applySkinSamples` 将皮肤目录中 0 字节/解码失败/0 时长的文件视为显式静音，记录 `silencedSkinStems` 并移除内置缓冲；一次性 hitsound 与 sliderslide 循环不回退默认；恢复默认皮肤清空记录。
  - Timing Lab Python：`server/timingCore.mjs` 增加 `discoverTimingPython` / `pythonInterpreterCandidates`，依次探测显式配置、`py -3`、`where` 列出的 python、常见安装目录，跳过 WindowsApps 9009 占位命令，优先有依赖的解释器；找不到或缺少依赖时给出明确安装提示；健康检查报告解释器。
  - 合并窗口增强：新增底部合成排，令牌显示数字；红锚点红边+角标、白锚点白边；合成排右键删除、中键切换白/红锚点；Ctrl+Z/Ctrl+Y (含 Electron 菜单) 走窗口内历史；令牌选中映射到编辑器源滑条节点选区；单选点显示编号/坐标/锚点/来源详情；合成排应用支持删点后的部分来源合并。
- 验证：`node verifier/v727/check.mjs` 通过 (源码/纯函数/Python 发现/真实 Electron：合成排交互、撤销重做、节点高亮、详情、应用、尾端红锚点、节点面板、皮肤静音、样式计算值)。相关回归通过：v15、v45、v83、v193、v346、v366、v409、v425、v426、v690、v697、v699、v700、v701、v703、v704、v707、v708、v719、v720、v723、v724、v725、v726、v727；补充回归 v10、v11、v101、v122、v251、v509、v530、v537、v618、v619、v623、v631、v639、v640、v649、ui-audit 通过。
- 未包含：Timing Lab 未打包 Python 运行时 — 本机没有 Python 3 或所需依赖时仍需安装 (错误提示会给出安装命令)；皮肤中完全缺文件仍按 osu!/lazer 的默认皮肤回退，空文件/0 时长文件按显式静音处理。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 727；`npm run build` 通过；无 native 改动。本版尚未发布。

## v728 — Discord 2027-01-01 新反馈批次 (soulten)

- 反馈来源：Discord 私信 soulten 2027-01-01 的 23 条反馈与 23 张截图。
- 合并锚点窗口：
  - 从源排拖到合成排改为复制（源排保留全部原点与序号），合成排内可重排；框选拖动时实时高亮即将选中的点；框选到滚动边缘自动横向/纵向滚动。
  - 窗口内 Ctrl+C / Ctrl+V 复制粘贴到合成排，按住 Ctrl 显示黄色插入条；Delete 或右键删除选中的合成排点；Ctrl+G 反转选中点群顺序；关键路径与 Electron 菜单同步接入。
  - 点排标题可点击单独显示该来源滑条或合成结果，再点取消；合成排样式调整为与源排一致。
  - 详情编号按逻辑锚点计算（红锚点重复对算一个，从 1 开始）。
- 编辑器底部节点信息：单选一个滑条点时显示逻辑编号 #i/n，悬停出现前后箭头，支持滚轮切换、点击编号输入；x/y 点击进入 `.osu` 格式 (x,y) 输入，支持节点与其他物件；悬停其他滑条点时优先显示该点信息。
- Ctrl+方向键移动选中滑条节点 1px（红锚点对一起移动，一次按键一次 undo）。
- Timing 批量修改只应用实际调整过的字段，effects 按位修改并保留其他位；number 输入框隐藏原生上下箭头并聚焦扩展宽度。
- 曲库搜索框有文字时显示清除 X；歌曲前图标颜色为文件夹名哈希装饰色并加 tooltip 说明。
- TopTimeline 物件时间轴显示 `[General] PreviewTime` 黄线与底部三角标记。
- 暂停滚轮跨红线不再截停（`seekByBeats` 增加 `clampNextRed` 可选参数，滚轮传 false）。
- 锚点弹簧：消除可调到 0，偏移允许负值。
- 验证：`node verifier/v728/check.mjs` 通过（源码 / 纯函数 / 真实 Electron：合成排复制、框选高亮、Ctrl+C/V/Delete/Ctrl+G、单独显示、节点编号/箭头/滚轮/x,y 输入/hover 优先/Ctrl+方向键、Timing 批量按位修改）。相关回归通过：v157、v346、v522、v719、v720、v727 等（完整列表见提交记录）。
- 仍未处理（后续版本）：Timing 页面框选 timing 线、红绿混合批量界面合并、同刻红绿线独立选择；Alt 拖滑条尾 SV 扩程多次拖动后的 1ms 偏移与红线累积；滑条尾一键对齐 (校準) 与 Alt 拖尾吸附结果不一致、物件吸附后视觉略偏；锚点弹簧新生成规则（生成数量、回归位置百分比、±偏移、物件复制翻转、交错、缩放与角度函数、模板头尾红锚点语义）。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 728；`npm run build` 通过；无 native 改动。本版尚未发布。

## v729 — 网页新增需求 + Timing 红绿线独立选择/框选

- 新增需求（滑条转连打）：
  - 镜像重复只在重复次数 ≥2 时改变采样点；重复次数为 1 时勾选/不勾选镜像结果完全一致，且 repeats=1 时镜像复选框禁用并归一为关闭。
  - 移除「指数底数」输入框（调整时变化小、倍率 100% 时完全无效），加载时指数底数归一为线性 (1)；只保留「末端间距比例 (%)」与说明（100%=等距，<100% 末端更密，>100% 末端更疏）。
  - 验证：50% 与 200% 的预览坐标明显不同；repeats=2 时镜像恢复可用且预览变化。
- Timing 红绿线独立选择：
  - 新增 `selectedRedLines` 与绿线选区分离；`clickTimingLine` 按线型单击/Ctrl/Shift；TimingPanel 行高亮与红线批量栏使用独立集合；同刻红绿线可分别选中，删除红线时不影响同刻绿线。
  - Timing 页签下 TopTimeline 支持框选 timing 线（同时收集时间区间内红线与绿线，分别写入红/绿选区）；红线药丸可点击选中。
  - 新增 `marqueeRedTimes` 纯函数；`selectTimingLines` 同步设置红绿选区。
- 滑条尾一键对齐 (校準) 与 Alt 拖尾吸附统一细分口径：`alignAll` 的滑动尾对齐改为 `sliderLengthSnapDivisor(beatSnap)`，开启「滑条长度 1/2 细分」时两者结果一致（修复尾落在分割正中央/结果不一致）。
- 验证：`node verifier/v729/check.mjs` 通过（源码/纯函数/真实 Electron：连打按钮、镜像条件、间距比例预览差异、Timing 红绿线独立选择与删除/undo）。相关回归 v36、v102、v113、v222、v230、v372、v522、v728 等通过。
- 仍未完成：Alt 拖滑条尾 SV 扩程多次拖动后的 1ms 偏移与红线累积；对象吸附后视觉略偏（待确认具体 snap 公式）；锚点弹簧新生成规则（生成数量、回归位置百分比、±100% 偏移、物件复制翻转、交错、缩放与角度函数、模板头尾红锚点语义及形状不对称）。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 729；`npm run build` 通过；无 native 改动。本版尚未发布。

## v730 — Alt 拖滑条尾 SV 扩程复用已有 1ms 窗口

- 反馈：每次突破 BPM（超界 SV 触发红线扩程）都会让滑条再后退 1ms，并累积新的红线，期望只保留最后一条变速红线和还原红线。
- 根因：一次拖动提交后，滑条头停在 T0-1、T0 处存在还原红线；下一次 Alt 拖动重新以 T0-1 为原点，再把头前移 1ms 并新建红线。
- 修复：
  - `timingSv.ts` 新增 `svBoostWindowAt(points, headTime)`：当 `headTime` 与 `headTime+1` 存在带 `effects|8`、BPM 不同的两条红线时识别为既有扩程窗口，同时取出 T0-1 绿线与 T0 头绿线。
  - `Timelines.tsx` Alt 起手时调用该函数沿用既有窗口：`boostShifted=true`、沿用原变速红线、原始 BPM 取还原红线、`svOld` 取还原红线处 SV；本次拖动把既有窗口当作本次创建的窗口跟踪，退回非扩程状态时清理旧变速红线/绿线，不再每轮后退 1ms 或累积红线。
- 验证：`node verifier/v730/check.mjs` 通过（源码断言 + `svBoostWindowAt` 纯函数：识别/不误判/无标记不识别/同 BPM 不识别/缺头绿线）；v455、v466、v729、v346 回归通过。
- 仍未完成：物件吸附后视觉略偏（需进一步定位具体 snap/绘制路径）；锚点弹簧新生成规则（生成数量、回归位置百分比、±100% 偏移、物件复制翻转、交错模式、缩放与角度函数、模板头尾红锚点语义及形状不对称）。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 730；`npm run build` 通过；无 native 改动。本版尚未发布。

## v731 — release/服务器曲库持久索引：完整缓存启动直接复用

- 反馈：release 版曲库每次打开都要重新索引，速度很慢；旧索引已完成过。
- 实测：`F:\osu!\Songs` 有 12,833 个顶层目录 / 53,790 个 `.osu`；IndexedDB `libraryIndex` 键 `Songs` 已有 17,819 条完整条目，读取约 30ms；启动仍逐页请求 `tree-page`（每 256 目录页约 5 秒，共约 51 页）并重新 stat 全部 `.osu`。旧缓存没有完整性标记，扫描中星级队列会写回已完成条目，无法判断缓存是否完整；扫描中关闭应用后下次仍从清单开始。服务端口 7199 被占用时回退随机端口也会让原 origin 的 IndexedDB 不可见。
- 修复：
  - 新增 `src/osu/libraryCache.ts`：`LibraryIndexMeta`（v / complete / entries / savedAt / rootPath）、`canTrustServerIndexCache`、`makeCompleteIndexMeta`、`makeIncompleteIndexMeta`。
  - `library.ts`：`idbLibraryIndexMetaGet` / `idbLibraryIndexMetaPut`（settings store，键 `libraryIndexMeta:<rootName>`，不改条目数组结构）。
  - `SongLibrary.tsx`：服务器模式自动打开时，若缓存带完整标记、条目数一致、Songs 绝对路径一致，直接恢复条目与目录并 return，不请求 `tree-page` / `read-batch`；旧缓存/未完成缓存先显示旧列表，再做一次完整校验。开始完整校验前先把标记置为未完成；扫描中仍写回已完成条目作为续扫进度；完整结束后用 `entriesRef`（保留已算星级）写条目并写完整标记。换目录、旧缓存、未完成、条目数不一致均不直接信任。新增日志键 `library.restored_from_index_cache_fast`。
  - `electron/main.cjs`：仅在 `OSU_VERIFIER=1` 时允许 `OSU_VERIFIER_PORT` 指定内部服务端口，让验证器两次启动共用同一 origin；正式运行仍固定 7199，被占用仍随机回退。
- 验证：`node verifier/v731/check.mjs` 通过（源码契约；纯函数覆盖完整/缺失/未完成/版本/条目数/目录归属；真实 Electron 两次启动：首次完整索引写 12 条 + 完整标记，第二次 0 次 `tree-page`、0 次 `read-batch`，直接显示 12 个难度并输出直接恢复日志；删除标记后重新完整校验一次并重写标记）。
- 回归：完整列表 73 项中 69 项通过；失败 4 项 v366、v700、v710、ui-audit 已在 v730 独立工作树复测同样失败（v366 滑条预览时长、v700 Stream 预览数量、v710 索引中星数捕获时序、ui-audit 既有布局溢出），本版未引入新失败。v128、v290、v297、v299、v346、v575、v576、v578、v579、v716 等通过。
- 使用变化：服务器模式有完整缓存时启动不再自动遍历曲库；新增/修改/删除歌曲后需点击「重新扫描」(Rescan) 做完整校验。旧版缓存没有完整性标记，升级后首次打开会完整校验一次并写入标记，此后启动直接复用；扫描中途关闭会保留续扫进度，下次继续校验。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 731；`npm run build` 通过；无 native 改动。本版尚未发布（未推送、未上传 release）。

## v732 — 「把尾端改为红锚点 (保持形状)」按钮按状态显示与锁定禁用

- 反馈：v727 的 Inspector 按钮在尾端已经是红锚点时仍显示且点击无变化，锁定物件时也仍可点击。
- 修复：
  - `sliderPath.ts` 新增 `sliderTailIsRed`（头 + curvePoints 最后两个控制点坐标相同即红尾）与 `sliderTailCanBeRed`（至少头 + 1 控制点且尾端还不是红锚点）。
  - `store.ts` 的 `sliderPointsWithRedTail` 改用同一个 `sliderTailIsRed` 判断，行为函数与按钮显示条件保持一致。
  - `Inspector.tsx` 只在 `sliderTailCanBeRed(o)` 为真时渲染「把尾端改为红锚点」按钮；按钮增加 `disabled={store.lockNotes}`，锁定物件时禁用。
- 验证：`node verifier/v732/check.mjs` 通过（源码契约 + 纯函数：普通 L/B/B4 可转换、尾端重复对/头+同坐标唯一控制点/无控制点不可转换、尾点回到头坐标但前一点不同仍可转换；真实 Electron：非红尾滑条显示且可用 → 点击后 L→B、尾端重复对 (220,120)、长度保持 120 → 按钮随之隐藏 → 撤销恢复非红尾并重新显示 → 锁定物件时按钮显示但禁用且点击无效 → 解除锁定恢复可用 → 尾端已是红锚点的滑条不显示 → 选中 circle 不显示；全程无页面异常）。
- 回归：v727、v15、v75、v346、v697、v699、v703、v707、v708、v731、v36、v45、v102、v113、v117、v128、v222、v230、v290、v299、v372、v409、v425、v426、v522、v575、v576、v578、v579、v690、v716、v719、v728、v729、v730 通过；v700 仅剩既有 Stream 预览数量失败（v730 基线同样失败）。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 732；`npm run build` 通过；无 native 改动。

## v733 — 外部歌曲文件自动检测 (Windows 文件系统监听 + 首次打开静默校验)

- 反馈：v731 之后，外部新增/修改/删除歌曲文件仍需手动点「重新扫描」；改为自动检测，使用 Windows 的文件系统变更通知。
- 实现：
  - `electron/main.cjs`：`fs.watch(songsDir, { recursive: true })`（Windows 下走 ReadDirectoryChangesW）持续监听 Songs 目录；按顶层目录累积变动，400ms 防抖后向渲染端发送 `songs-changed` 信号。`songs-watch-drain` IPC 返回并清空累计变动（`dirs` + `all`）。filename 缺失或监听出错时置 `all`，回退一次完整校验。监听在应用启动及 `settings.json` 的 songsDir 变化后同步重建；退出时关闭。
  - `electron/preload.cjs` / `src/osu/electronBridge.ts`：暴露 `onSongsChanged(cb)` 与 `drainSongsChanges()`；`onSongsChanged` 返回退订函数。
  - 新增 `src/osu/serverLibrarySync.ts`：
    - `fetchServerDirsEntries`：只枚举并批量读取变动顶层目录内的 `.osu`（不遍历全库）。
    - `mergeServerDirEntries`：目录内 size+lastModified 未变的条目复用旧对象/星级；修改、新增条目替换；已删除文件与已删除目录的旧条目移除。
    - `fetchServerLibrarySnapshot`：分页 manifest + 增量 reconcile 的完整快照（静默校验用，未变更文件不读内容）。
  - `src/components/SongLibrary.tsx`：
    - 订阅 `songs-changed` → drain 变动目录 → 增量刷新；完整扫描进行中不并发刷新，变动留在主进程累计；面板关闭期间主进程继续累积，重开时处理；未处理完的目录保留到下次挂载。
    - 每次应用会话首次打开曲库、使用可信持久缓存时，后台静默做一次完整校验（`autoVerifiedRoots` / `autoVerifyInFlight` 去重），自动补上应用未运行期间的改动；首屏仍直接使用缓存，不显示「索引中」。无变化时只刷新元数据时间，不重写整份索引。
    - 监听增量刷新与静默校验通过 `enqueueServerSync` 串行执行，写回缓存与完整性标记。
- 验证：`node verifier/v733/check.mjs` 通过（源码契约 + 纯函数合并断言 + 真实 Electron：首次完整索引 3 条；重载后在后台静默校验，有 tree-page、无 read-batch；运行中外部新增目录 D、修改 A 标题、删除 B 文件与整个 C 目录后，缓存与界面自动变为 2 条，期间 tree-page 次数为 0、有 read-batch；关闭应用后外部修改 D、新增 E、删除 A，重新启动后自动同步为 2 条，无需点击重新扫描）。
- 回归：v731（已按自动后台校验更新断言）、v732、v727、v128、v290、v297、v299、v346、v575、v576、v578、v579、v697、v699、v703、v707、v708、v716、v15、v36、v45、v102、v113、v117、v222、v230、v372、v409、v425、v426、v522、v690、v719、v728、v729、v730 通过；v700、v710 为已确认的 v730 基线失败项，本次未新增失败。
- 说明：运行中的改动由 Windows 文件系统监听即时触发，只刷新变动目录；应用未运行期间的改动由下一次首次打开曲库的静默完整校验发现（空闲实测完整清单约 1–1.7 秒，未变更文件不读取内容）。监听不可用（例如不支持的磁盘类型）时回退到完整校验，不会丢失自动检测。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 733；`npm run build` 通过；无 native 改动。

## v734 — Timing Lab 手动开始/恒速模式/书签区间分析/任务缓存 + Timing 页面 lazer 风格节拍器

- 反馈：Timing Lab 一打开就自动扫描，书签区间到 4 分钟仍测很久；关闭窗口会取消分析，重开又要等待；分析结果缺少节拍器验证；希望增加只测恒速的模式。用户明确要求「打开时不要扫描，先选模式再点击 Analyze」。
- 手动开始：
  - 对话框初始阶段 `idle`，只显示模式选择、BPM 范围与「开始分析」提示；不会自动创建任务。
  - 用户选定细化/自动/恒速后点击 Analyze 才启动；首次点击可复用同一请求的已完成/进行中任务（同一谱面、区间、模式、选项），再次点击才强制重新运行。
  - 运行中仍可切换模式、补线倾向、BPM 范围并重新开始，不必等旧任务结束。关闭对话框只移除监听，不取消 Python 任务；重新打开并点击 Analyze 会恢复进度或已完成结果。本次会话记住上次模式/倾向/范围，保证同一请求键可命中缓存。
- 恒速模式（Constant）：
  - `timingClient.ts` / `server/timingCore.mjs` 支持 `mode: 'constant'`。
  - `python_timing/osu_timing/segment.py` 新增 `estimate_constant_tempo`：先严格恒速判定，失败时仍返回最佳单 BPM 并标记 `low confidence; constant-tempo fit only`（界面提示试听确认）。
  - `worker.py` 的 `constant` 分支只输出一条红线，不运行变速 DP；UI 的补线倾向在恒速模式下禁用。
- 书签区间分析：
  - 请求新增 `range: { startMs, endMs }`；`audio.py` 新增 `slice_audio_to_wav`，解码一次后只把区间写成 WAV 切片，worker 只对切片执行特征、Beat This!、拟合/细化，结果偏移再加回 `startMs`。
  - `timingCore.mjs` 校验并归一化区间，缓存目录键包含区间；无效或短于 0.5 秒的区间返回错误。
  - 时间轴默认视野限定在书签区间，候选红线偏移仍为全曲绝对时间，应用范围保持原逻辑。
- 节拍器：
  - 依据用户反馈「节拍器需要参考 lazer 源码实现，应该不在 Timing Lab 顶部」：从 Timing Lab 顶部移除节拍器按钮与候选红线预览；节拍器放到 Timing 页面右侧 (Notes 上方)。
  - 新增 `src/components/MetronomeDisplay.tsx`，参考 lazer `MetronomeDisplay`：每拍在 ±27.5° 之间交替摆动，时长 = 当前红线 beatLength，InOutQuad；暂停时延迟 350ms 后用 1000ms OutQuint 回中；重物位置按 `(bpm - 30) / 480` 映射到 0.1..0.83；显示当前 BPM；节拍声开关与 Timing 菜单共用 `store.metronome`；首拍重音由现有 hitsound 总线节拍器负责。
  - Timing 页签不挂载 EditorCanvas (没有全局逐帧通知)，节拍器组件在播放中自行用 rAF 驱动摆锤；暂停或切换页签时清理。
- 调研（详见 `docs/timinganlyz-notes.md`）：
  - 网上未找到原始 TimingAnlyz 源码；osumapper 等只打包 exe，`DrocuxDev/osu-Timing-Analyzer` 是另一个项目。lazer 本地只有 Tap for BPM 与节拍器，没有音频自动 BPM 检测。
  - `F:\osu!\TimingAnlyz 0.32.4.exe` 静态分析：PE32 x86、VS2010 原生 C++、仅导入 BASS 解码与系统 API；字符串标出 10 分钟上限、44.1 kHz 提示、BPM/Offset 与时间线标记；定位到音频预处理/BPM 搜索/offset 计算/时间线检查函数。用本地 osu!BKT 的 bass.dll 运行合成 120 BPM 音频（首拍 500ms），原工具输出 BPM 120.000 / Offset 475ms；本项目引擎在同一音频输出 120 BPM，并在 12 秒区间得到绝对偏移 10503ms。
  - 本版使用项目自己的恒速拟合与节拍器实现，没有复制或嵌入该二进制代码。
- 验证：`node verifier/v734/check.mjs` 通过（源码契约、Node 区间/模式归一化、Python 恒速拟合与区间切片纯函数）；真实 Electron 冒烟（临时脚本）：Timing Lab 打开后 idle 且候选行 0，切换恒速并点击 Analyze 后输出 1 条 145 BPM 红线；关闭再打开仍为 idle，点击 Analyze 后约 60ms 从缓存恢复同一结果且恒速模式保持；Timing 页面右侧节拍器显示当前红线 BPM (145.00)，开关同步 `store.metronome`，播放中摆锤在 ±27.5° 交替并逐拍更新，暂停后回中 transition 为 1000ms OutQuint + delay 350ms；Timing Lab 内没有节拍器按钮。`verifier/v676/cdp-packaged.mjs` 对最终 portable exe 运行通过（39 条候选，更新 last-run 证据）。
- 回归：v156、v517、v672、v673、v674、v675、v676、v677、v679、v680、v681、v682、v683、v684、v685、v724、v734、v731、v732、v733、v346、v10、v11、v15、v36、v45、v102、v113、v117、v128、v222、v230、v290、v297、v299、v372、v409、v425、v426、v522、v575、v576、v578、v579、v690、v716、v719、v727、v728、v729、v730 通过；同步更新 v679（运行中允许修改选项）与 v724（拍点表重建改走 helper）断言。v700/v710 为先前已确认的 v730 基线失败项，本次未新增失败。
- 构建：`package.json` version `0.1.4`，`osuMapEditorBuild` 734；`npm run build` 通过；release 便携版已重新打包覆盖。
