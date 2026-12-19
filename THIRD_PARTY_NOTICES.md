# Third-Party Notices / 第三方声明

本文件随 **osu! Map Editor** 的源代码及打包产物一并提供，补充根目录 `NOTICE` 中的第三方组件说明。本软件免费分发给少量用户；以下声明用于保留上游版权和许可信息，不改变各组件原有的许可条件。

## 1. 随应用分发的组件

### 1.1 Beat This! — `final0` 模型权重

- 项目：Beat This! Accurate Beat Tracking Without DBN Postprocessing
- 作者：Francesco Foscarin, Jan Schlüter, Gerhard Widmer
- 机构：Institute of Computational Perception, JKU Linz, Austria
- 上游仓库：https://github.com/CPJKU/beat_this
- 模型说明：https://github.com/CPJKU/beat_this#available-models
- 随包文件：`models/final0.ckpt`（exe 内为 `resources/models/final0.ckpt`）
- 文件大小：81,058,141 bytes
- SHA-256：`8C328B45F59D8DD3DFF219253FF6A8D6482BE57D0133A29140E2FEBBF8EB8331`
- 版权：Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria
- 许可：MIT License

上游 README 的 License 段说明：代码和已发布的模型权重均以 MIT 许可发布。同时上游提醒，部分训练音频受到完整版权保护或仅采用限制较多的 Creative Commons 许可，使用者需要自行评估其使用场景是否受影响。本应用仅调用上游发布的 `final0` 权重进行本地节拍分析，未修改权重文件。

#### Beat This! 上游 MIT 许可全文

```text
MIT License

Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### 1.2 `python_timing/osu_timing` 测量引擎代码

- 随包文件：`python_timing/osu_timing/*.py`（exe 内为 `resources/python_timing/osu_timing/`）
- 来源：本项目为 Timing Lab 编写的原始测量工作流代码，不是从 Beat This! 仓库复制的源码。
- 许可：项目根目录 `LICENSE` 的 MIT License，Copyright (c) 2026 osu! Map Editor contributors。
- 说明：该代码在运行时导入并调用本机安装的 `beat_this`、`librosa` 等第三方包，但打包产物本身只携带上述项目自有 `.py` 文件和 `final0.ckpt`；没有把 Beat This! 的源码或 Python 运行时打进 exe。
- 本机额外参考的通用算法思想（例如 HPSS、谱通量、峰值插值、动态规划）属于公开方法；具体实现为本项目代码。

## 2. 运行时依赖（不随 exe 打包）

当前便携版调用本机 Python 环境中已安装的第三方包，未把这些包及其二进制文件复制进 exe。它们各自遵循上游许可，不能因为本项目采用 MIT 就视为改为 MIT。以下为本次核对的开发环境版本及其安装元数据中的许可标识，供使用者查阅；实际版本可能随本机环境不同。

| 组件 | 在 Timing Lab 中的用途 | 安装元数据中的许可 |
|---|---|---|
| `beat-this` 1.1.0 | Beat This! 模型推理入口 | MIT（Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria） |
| `torch` 2.13.0+cu130 | 神经网络推理后端 | Apache-2.0、Apache-2.0 WITH LLVM-exception、BSD-2-Clause、BSD-3-Clause、BSL-1.0、MIT 等组合，详见其发行包 |
| `torchaudio` 2.11.0+cu130 | Beat This! 音频读取依赖 | BSD 系（以安装包许可文件为准） |
| `librosa` 1.1.0 | HPSS、起音强度与频谱特征 | ISC |
| `soundfile` 0.14.0 | 音频读写依赖 | BSD-3-Clause |
| `numpy` 2.5.2 | 数组与数值计算 | BSD-3-Clause，分发包另含 0BSD、MIT、Zlib、CC0-1.0 等组件 |
| `scipy` 1.17.1 | 峰值检测等数值算法 | BSD-3-Clause（SciPy Developers） |
| `ffmpeg`（系统可执行文件） | 将音频解码为单声道 PCM | 取决于本机构建；常见为 LGPL-2.1-or-later 或 GPL，详见 https://ffmpeg.org/legal.html |

这些运行时依赖的许可证全文随各自发行包提供。例如 Beat This! 的许可证位于安装的 `beat_this-*.dist-info/licenses/LICENSE`。如果以后把 Python 运行时、CUDA 运行库或 ffmpeg 一并打进 exe，需要把相应依赖的完整版权与许可文本也收集到本文件或随包的 `licenses/` 目录中。

## 3. 项目自身许可

osu! Map Editor 自身代码和文档采用根目录 `LICENSE` 中的 MIT License。其余既有第三方组件（osu!lazer 参考算法、osu!framework、npm 依赖、内置皮肤与 hitsound 资源等）见根目录 `NOTICE` 及各自发行包中的 LICENSE 文件。

## 4. 上游许可链接

- Beat This! LICENSE：https://github.com/CPJKU/beat_this/blob/main/LICENSE
- Beat This! README / Model / License：https://github.com/CPJKU/beat_this#license
- PyTorch：https://github.com/pytorch/pytorch/blob/main/LICENSE
- torchaudio：https://github.com/pytorch/audio/blob/main/LICENSE
- librosa：https://github.com/librosa/librosa/blob/main/LICENSE.md
- python-soundfile：https://github.com/bastibe/python-soundfile/blob/master/LICENSE
- NumPy：https://github.com/numpy/numpy/blob/main/LICENSE.txt
- SciPy：https://github.com/scipy/scipy/blob/main/LICENSE.txt
- FFmpeg legal：https://ffmpeg.org/legal.html

本文件仅为第三方组件归属与许可信息的整理，不构成法律意见。上游项目可能更新其许可或声明，再分发时请以对应版本的官方许可文件为准。
