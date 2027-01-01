# TimingAnlyz 0.32.4 / BPM 检测调研（v734）

## 结论

- 原始 TimingAnlyz 没有找到公开源码。它是 statementreply（OliBomby，osu! 用户 126198）发布的闭源 Windows 小工具，论坛教程与 osu-wiki 只提供下载包；osumapper v7.0 等第三方工具把 `TimingAnlyz.exe` 直接打包在自己的发布目录里。`DrocuxDev/osu-Timing-Analyzer` 是另一个开源项目，名称相近，并非原始 TimingAnlyz 的源码。
- lazer 本地源码没有从音频自动测 BPM 的实现。Timing 界面提供 Tap for BPM（`TapTimingControl.cs` / `TapButton.cs`，绑定 `GlobalAction.EditorTapForBPM`）和节拍器（`MetronomeDisplay.cs` / `MetronomeTick`）；BPM 由红线 `beatLength` 反算（`TimingControlPoint.BPM = 60000 / BeatLength`）。
- v734 使用项目自己的恒速拟合，以及放在 Timing 页面右侧的 lazer 风格摆动节拍器，没有复制或嵌入 TimingAnlyz 的二进制代码。

## 网络来源

- 作者页面：<https://osu.ppy.sh/users/126198>
- osu-wiki 测 timing 指南：<https://github.com/ppy/osu-wiki/blob/5f86069613faea39af3cd3de5a304b6d93bddf2b/wiki/Guides/How_to_time_songs/zh.md>
- osumapper v7.0（发布目录含 `TimingAnlyz.exe`，没有源代码）：<https://github.com/kotritrona/osumapper/tree/17fefa871dc5ae062feb93bbe6fd084a2db3489a/v7.0>
- 名称相近的另一开源项目：<https://github.com/DrocuxDev/osu-Timing-Analyzer>
- osu! 作图教程帖（提供 TimingAnlyz 下载）：<https://osu.ppy.sh/community/forums/topics/240130?n=12>

## 本地二进制静态分析

目标文件：`F:\osu!\TimingAnlyz 0.32.4.exe`（161,792 字节）。

- PE32（x86，Visual Studio 2010 编译），调试路径为 `D:\Documents\Visual Studio 2010\Projects\Timing Analyzer\Release\TimingAnlyz.pdb`；原生 C++，没有 .NET / CLR 头。
- 导入函数：`BASS.dll` 的 `BASS_StreamCreateFile`、`BASS_StreamFree`、`BASS_ChannelGetData`、`BASS_ChannelGetInfo`、`BASS_ChannelGetLength`、`BASS_Init`、`BASS_Free`；`COMDLG32.dll` 的 `GetOpenFileNameW`；其余为 KERNEL32 的 CRT 启动与文件 I/O。没有外部 FFT/DSP 库，算法在可执行文件内部。
- 内嵌字符串说明了工具行为：`USAGE: TimingAnlyz Filename BPM Offset`、`Input BPM (Empty for auto detection)`、`ERROR: Cannot process songs longer than 10 minutes.`、`WARNING: Sample rates other than 44100 Hz are not fully supported.`、`Approximate BPM: %8.1f`、`BPM:    %8.3f`、`Offset: %8.0f`，以及按时间段标记 `#`（可能需要额外 timing section）、`+`/`-`（偏移略有差异）、`.`（BPM 漂移或偏移抖动）的说明。
- 静态反汇编中识别到的主要函数入口（部分地址，用于说明处理流程，未生成完整 C++ 源码）：
  - `0x401c60`：读音频并调用 BASS 解码。
  - `0x401e80`：PCM 预处理，对采样平方并分块做能量/平滑处理。
  - `0x402280`：BPM 搜索。
  - `0x402c70`：给定 BPM 后的 offset 计算。
  - `0x402fc0`：最终拟合与时间线质量检查。
- 运行对照：把该 exe 与本地 `F:\osu!\osu!BKT b20161211\osu!BKT b20161211\bass.dll` 复制到 `tmp/timinganlyz_ref/`，输入 30 秒合成 click 音频（120 BPM，第一下在 500 ms）。原工具输出 `BPM: 120.000`、`Offset: 475`。本项目 Python 引擎在同一音频上得到 `120 BPM`；按 15 秒 / 12 秒书签区间分析时只输出一条 120 BPM 红线，区间偏移为绝对时间（例：10000–22000 ms 区间输出 10503 ms）。
- 原工具最多处理 10 分钟、对 44.1 kHz 以外的采样率只提供警告；其 offset 与音乐起点的对应口径和本项目不同（合成例相差 25 ms），因此不能直接把它的 offset 数值当作本项目红线的 offset。

## lazer 本地参考

- `osu/osu.Game/Screens/Edit/Timing/MetronomeDisplay.cs`：节拍器摆锤与节拍点击，`BeatSyncedContainer` 驱动，`MetronomeTick` 负责发声，支持 `EnableClicking`；节拍细分由 `beatDivisor` 推导。
- `osu/osu.Game/Screens/Edit/Timing/TapTimingControl.cs`、`TapButton.cs`：Tap for BPM，按拍键计算平均拍间隔；不分析音频。
- `osu/osu.Game/Beatmaps/ControlPoints/TimingControlPoint.cs`：`BPM => 60000 / BeatLength`。
- 结论：lazer 可参考的是节拍器摆锤/重音与 Tap 测量交互，没有可作为音频自动 BPM 检测的现成实现。

## v734 本项目实现

- 恒速模式：`python_timing/osu_timing/segment.py` 的 `estimate_constant_tempo` 先调用严格恒速判定，失败时仍返回最佳单 BPM 并标记需要复核；`worker.py` 的 `mode="constant"` 只执行这一条路径，不运行变速 DP。
- 书签区间：`audio.py` 的 `slice_audio_to_wav` 解码一次后截取 `[startMs, endMs)` 写入单声道 WAV；worker 只对切片运行特征、Beat This! 和拟合，结果偏移再加回 `startMs`；`timingCore.mjs` 的缓存键包含区间。
- 节拍器：参考 lazer `MetronomeDisplay.cs` 在 Timing 页面右侧 (Notes 上方) 实现摆动节拍器，不放在 Timing Lab 顶部。每拍在 ±27.5° 之间摆动 (InOutQuad，时长 = 当前红线 beatLength)，暂停时延迟 350ms 后用 1000ms OutQuint 回中；重物位置按 `(bpm - 30) / 480` 映射至 0.1..0.83；显示当前 BPM；节拍声开关与 Timing 菜单共用 store.metronome，首拍重音由现有 hitsound 总线节拍器负责；Timing 页签下自行用 rAF 在播放中驱动摆锤。
- 手动开始与分析任务缓存：Timing Lab 打开后只显示模式选择和「开始分析」入口，不会自动扫描。用户选定细化/自动/恒速并点击 Analyze 后才创建任务；同一谱面/区间/参数的任务在对话框关闭后继续运行，重新打开并点击 Analyze 可恢复进度或已完成结果。运行过程中可切换模式并重新开始，无需等待旧任务结束。
