# 老杨魔方 · 知识动画版（`anim_v1`）技术与视觉标准（2026-11-28）

> 双轨分工：
> - **知识卡片版（`layout: "v12"`，锁定 v12.3 定稿）**：丰富逻辑/数据/具象卡片舞台。
> - **知识动画版（`layout: "anim_v1"`）**：**100% 沿用**知识卡片版的品牌外框、绿色魔方 Logo、顶部标题、逐词字幕、14 张钛金魔方图库（封面+底图同源）、4.1s 电影开场片头、0 转场、0 背景音乐、火山引擎老杨原声复刻 2.0（`rate=5` 零后期变速）与黑曜石×拉丝钛银×香槟金配色（除 Logo 绿外零红零绿）；但中段舞台彻底摆脱文字卡片，改为 **Vibe-Coding 定制编写的 2.5D/3D 具象物理与立体动画**。

## 1. 一键启用
在期目录 `lines.json` 中写：
```json
{
  "style": "deep",
  "v": 3,
  "layout": "anim_v1",
  "intro": true,
  "chapterTrans": false,
  "morph": false,
  "pace": false,
  "bgm": null,
  "cubeBg": true,
  "voice": {"engine": "volc", "v": 3, "rate": 5, "takes": 2}
}
```
并在同目录放置该期专属的 **`scenes.js`**（`build.py` 自动内联注入）。

## 2. 85/15 信息密度铁律
- **85% 纯动态模型与物理演化**：用 2.5D 矢量粒子、流体管道、波形、力学结构与 3D 立体模型（芯片晶圆、资金水库、齿轮、建筑穹顶、网络拓扑）直接演示底层逻辑。
- **15% 极简标尺标注**：画面中仅允许给关键构件挂 **2–4 字短标签**与 **1 个核心大数字**（如 `86%`、`2027 拐点`），禁止堆砌整段文字；完整论述全部交给老杨口播与底部逐词字幕。

## 3. `scenes.js` 编写接口（`core/anim_stage.js` 提供）
在期目录 `scenes.js` 中注册 `window.ANIM_SCENES = { k01(ctx) { ... }, k02(ctx) { ... } }`：
- 舞台逻辑尺寸：`ctx.W = 900`, `ctx.H = 1000`（物理 2× Retina `1800×2000`，居中位于 `x: 90–990, y: 380–1380` 视频号安全区内）。
- 时间与口播同步：`ctx.t`（全片秒数）、`ctx.localT`（本幕秒数）、`ctx.age`（0..1 幕内进度）、`ctx.step`（当前步序号，精确卡在 `cards[].steps` 关键词）、`ctx.stepAge`（0..1 步内缓动）、`ctx.lv`（0..1 实时人声能量）。
- 内置工具包：
  - `ctx.pal`：`gold / goldBright / titanium / slate / bronze / obsidian / ivory`（严禁使用红/绿）。
  - `ctx.hud`：`glow / badge / label / metric / flowLine`。
  - `ctx.g3d`：`box / disc / grid / rotPt / proj`（内置零依赖 3D 透视金属渲染器，支持任意 3D 旋转、拆解与高光）。
- **确定性要求**：所有动画必须完全由 `ctx.t` / `ctx.age` / `ctx.step` / `ctx.lv` 纯函数算出，禁止使用 `Math.random()` 或 `Date.now()`，保证 `render.py --jobs 8` 多进程并发逐帧渲染 100% 严丝合缝。
