# 老杨魔方 · 轨道 C：Seedance AI 电影镜头 × 知识卡片穿插混排规范（`v12_clip`）

> 核心定位：**30% Seedance 电影级实景/隐喻镜头抓眼球 + 70% v12.3 黑金知识卡片讲透逻辑**。
> 统一外框：100% 沿用「知识卡片版（v12.3 定稿）」的 4.1s 魔方片头、绿色 Logo、顶部标题栏、底部逐词金字幕、14 张钛金魔方底图与封面、0 转场、0 背景音乐、火山引擎老杨原声复刻 2.0（`rate=5` 零后期变速）以及黑曜石×拉丝钛银×香槟金视觉体系。

---

## 1. 穿插式结构铁律（严禁全片 AI 空镜水时长）
1. **视频镜头占比红线**：每期安排 **3–5 条 5 秒竖屏（9:16）Seedance 电影镜头**，总时长控制在全片的 **20%–35%**（严禁超过 35%）。
2. **黄金穿插落点**：
   - **开场钩子（0–5s）**：1 条 5 秒强视觉抓眼的电影级镜头（如集装箱港口航拍、芯片光刻晶圆、金融交易大厅暗景），迅速拉升前 3 秒留存；
   - **案例/行业实景/情绪转折（正文中段 2–3 条，每条 5s）**：遇到具象商业场景或核心反转时，干脆直切全屏 Seedance 镜头（仅保留顶部标题栏 + 底部逐词金字幕，不叠加繁杂卡片）；
   - **数据、账单、因果拆解、对比与金句收尾（占 65%–80%）**：切回 **v12.3 黑金知识卡片**（柱状图、对比表、天平、链路、金句卡），保持高信息密度。

---

## 2. Seedance 提示词与品牌调色红线（零割裂感）
每条 `clip` 镜头在 `lines.json` 中必须遵循以下规则（`gen_vid_flowith.py` 也会自动补全前缀约束）：
- **构图与比例**：严格 **9:16 竖屏**（`ratio: "9:16"`，`duration: 5`）。
- **色调与材质**：统一锁定 **黑曜石深暗背景、拉丝钛银冷光、香槟金微弱高光、低饱和电影纪录片质感**（避免刺眼大红大绿或廉价霓虹）。
- **运镜与主体**：**电影级缓慢推镜 / 航拍微移 / 微距特写**，聚焦单义物理主体（港口、工厂、芯片、服务器、天平、城市天际线），避免复杂多人物正面特写以防 AI 畸变。
- **画面绝对纯净**：**严禁出现任何文字、字幕、Logo、水印**（文字全部交由老杨魔方统一外框与逐词金字幕承载）。
- **后期统一**：`gen_vid_flowith.py` 下载后会自动通过 FFmpeg 裁切缩放至 `1080×1920`、移除原音轨、并叠加统一暗角与黑金微调色，保证与 14 张钛金魔方底图无缝衔接。

---

## 3. `lines.json` 标准写法（轨道 C 卡片示例）
在 `layout: "v12"` 的单集 `lines.json` 中，直接穿插 `type: "clip"` 卡片：

```json
{
  "id": "c01_hook_vid",
  "type": "clip",
  "rel": "实景钩子",
  "at": "v01",
  "steps": [],
  "data": {
    "title": "全球集装箱港口夜航",
    "gen": {
      "engine": "flowith",
      "model": "auto-seedance",
      "prompt": "9:16 vertical cinematic aerial slow push-in over a massive modern container port at dusk, obsidian dark water, brushed titanium cranes with subtle champagne gold warm dock lights, ultra crisp documentary film look, no text, no watermark",
      "duration": 5,
      "ratio": "9:16"
    }
  }
}
```

- `model: "auto-seedance"` 时，`gen_vid_flowith.py` 会自动查询 `flowith models video` 并选用账号下最新的 Seedance 模型；也可显式指定精确模型 ID。

---

## 4. 掉线 / 失败兜底铁律（策略 A：绝不静默降级）
- `gen_vid_flowith.py` 走本机 `~/.local/bin/flowith` 消费老杨的 Flowith 会员额度（自动触发 Mac 系统默认浏览器 Chrome/Safari 保活）。
- **策略 A（已锁定）**：一旦遇到 `NOT_LOGGED_IN`（浏览器未登录 Flowith）、额度不足或视频生成超时，**立刻暂停该期渲染并明确报错提醒补登 Flowith，绝不静默降级为纯知识卡片出片**。


## 视觉主题与橘黄标题规范（2026-12-03 视觉升级）
- **品牌吸睛橘黄锁定**：封面主标题、封面药丸、正片顶部主标题与字幕情绪词统一锁定高饱和橘黄（`#FF8C1A`，渐变 `#FFE28A → #FFA62B → #FF7A00 → #E65C00`），绿色魔方 Logo `#3EF09A` 不变。
- **每期差异化视觉主题（`core/_themes.py`）**：内置 6 套暗调氛围主题（`obsidian_amber` 黑曜熔金 / `abyss_cobalt` 深海钴蓝 / `emerald_slate` 墨玉深青 / `crimson_bronze` 玄绯暗红 / `indigo_velvet` 星夜靛紫 / `graphite_teal` 钛灰烟蓝），按期目录名确定性轮换并自动避开前 3 期，联动封面底色、正片背景、环境光晕、v10 永动微光尘、进度条与辅色；如需手动指定可在 `lines.json` 写 `"theme": "<id>"`。
