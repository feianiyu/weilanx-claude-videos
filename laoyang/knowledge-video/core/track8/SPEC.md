# 轨道 8 导演与工程规范（Track 8 OS v8.1 · 一个底座 × 8A–8D 四套轮换视觉模式）

> 适用频道：《老杨魔方》双画幅同源（9:16 1080×1920 + 16:9 1920×1080 @ 30fps）  
> 核心渲染模板与引擎：`core/track8/templates/track8_v6.html` + `core/track8/templates/track8_v6_16x9.html` + `core/track8/render_v6_overlay.py`  
> 音频引擎：`core/track8/audio_engine.py`（v1.3 防 BGM 压人声硬锁：Lyria `-13.5/-12.5 dB`，上限 `-12.0 dB`，侧链 `threshold=0.04:ratio=3.5:release=650ms`，`alimiter level=false`）

---

## 一、Track 8 OS 公共母座宪法（8A–8D 全线锁死不变）

1. **全模式真实实拍混排 + 去框极简细线开场**：0.0s 零延迟开口，4K/1080p 稳镜实拍与动态组件交替，纯实拍窗单段 ≥8.0s 不片内重复。
2. **安全区与标题锁死**：
   - 竖版 9:16：`x ∈ [88, 992]`（内容宽 `904px`），顶部 `#3EF09A` 镂空绿魔方 + `68px NotoSansSC-Black` 固定主标题（暗底 `#E8962E` / 8B `#C2621A`），底部安全高位字幕 `y=1395px`（单行 ≤15 字）。
   - 横版 16:9：`x ∈ [110, 1810]`（内容宽 `1700px`），左上极简绿魔方 + 右上动态章节胶囊 `#chapterPill`，底部轻量硬字幕 `y=945px`（`40px`，单行 20–24 字），片尾 8–10s End Screen 槽位。
3. **v8.1 高密度动势与防死停门禁**：
   - 长视频硬门禁 `≥4.0 幕/分钟`、单幕 `≤18.5s`、纯文字占比 `≤40%`、3D 物件插槽 `≥2` 幕、组件种类 `≥6` 种、相邻两幕严禁重复 `kind`。
   - 强制 `cues` 语音踩点、`focus_steps` 聚光灯焦点切换与 `eDamp` 精密金属阻尼动势。
4. **音频 v1.3 防压人声硬锁**：
   - 100% 豆包克隆原声（`S_dWvqQMUi2`）；Lyria BGM 默认 `-13.5 / -12.5 dB`（硬封顶 `-12.0 dB`）；人声中频深度 EQ 让位（`highpass=85Hz`, `900Hz -2.5dB`, `2.2kHz -4.5dB`）；广播级侧链 `threshold=0.04:ratio=3.5:attack=15:release=650`；`alimiter=limit=0.84:attack=3:release=40:level=false`，确保人声下 BGM 稳压在 `-34 ~ -37 LUFS`，综合响度 `-14 LUFS`，True Peak `≤ -1.4 dBFS`。
5. **四套轮换模式**：`8A` 黑金哲学主轨｜`8B` 静奢实证原件轨（洞石金立方底）｜`8C` 墨玉青咨询精算轨（默认 `#081716`）｜`8D` 纪实画报特辑。相邻两期不重复。
6. **三大代码级硬门禁**：`cover_v61.py`（9:16 + 16:9 封面唯一入口）、`preflight_v61.py`（时间轴 + AV 耦合 + v8.1 多样性密度预检）、`postflight_qa.py`（五关自动终检）+ `sync_gdrive.py`（Drive 强制同步，严禁自动发布）。
