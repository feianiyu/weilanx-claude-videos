# 老杨魔方 · 视频轨道编号速查表（所有 AI 统一调用规范）

> 本表为 **老杨魔方（`laoyang/knowledge-video/`）** 各视频轨道的唯一权威编号与别名映射。无论使用 Claude Code、Codex、Gemini 或其他 AI 助手，当老杨下达「用 1号 / 2号 / 3号 / 4号 / 5号 / 6号 / 7号」或「咨询轨 / 档案轨 / 拼贴轨 / 影图轨 / 实证轨 / 空间轨 / 隐喻轨」指令时，均严格按此表路由。

## 现役轨道分级（2 主力 + 2 专题 + 3 按需）

| 编号 / 简称 | 状态（配比） | 视觉特征 | 最适用选题 | `brief.json` (`track`) | `lines.json` (`layout`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **2号 / 档案轨** | **日常主力 A（~40%）** | 深蓝底 · 机构调查简报（5 套色温 + 专属配乐） | 政策文件、财税化债、宏观与区域多账本流转 | `"2号"` / `"档案轨"` / `"dossier"` | `dossier_v1` |
| **5号 / 实证轨** | **日常主力 B（~30%）** | 黑金/浅色档案纸双模式 · 一手原件两段式「提前一秒发现」推镜 + 来源/口径角标 + 0.0s 直入 + `review_cut` 自动质检归档 | 一手财报/公告/法规/智库原件实证拆解、反常识商业调查短片 | `"5号"` / `"实证轨"` / `"truestory"` | `truestory_v1` |
| **7号 / 隐喻轨** | **新增（思辨精品）** | **1号轨原版黑金外框 × 每镜独立去色压暗实景底图 × 彻底去方框化几何/曲线视觉隐喻 × 粒子转场**（严禁大框套小框、严禁浅蓝/红杂色） | 企业家认知、心境定力、周期思辨、商业底层规律与高转发深度长片 | `"7号"` / `"隐喻轨"` / `"思辨轨"` / `"metaphor_v1"` | `metaphor_v1` |
| **6号 / 空间轨** | **重磅专题（3D/2D混合）** | 科技奢华黑金 3D 物理剖面 × 2D 去方框化数据雕塑 · 视频号安全区版式 | 工程建筑/工地现场、厂房算力设施、物理空间网络（抽象逻辑自动切 2D） | `"6号"` / `"空间轨"` / `"cine3d_v2"` | `cine3d_v2` |
| **4号 / 影图轨** | **重磅专题（~10%）** | 黑金底 · 高清摄影/AI 图 × 电影运镜 × 代码标注 | 产业现场、商业史长片（公司化转译）、地标纪实、重磅叙事 | `"4号"` / `"影图轨"` / `"cinemag"` | `cinemag_v1` |
| **1号 / 咨询轨** | **按需备用** | 黑底橙字 · 麦肯锡/高盛图表（58+ 组件） | 纯麦肯锡/高盛商业框架与企业经营模型拆解（注意与黑橙同类号区隔） | `"1号"` / `"咨询轨"` / 省略 | `anim_v2` |
| **3号 / 拼贴轨** | **按需备用** | 浅纸底 · 财经报纸剪贴（4 套纸艺 + 翻纸拟音） | 极少数外贸/消费反差轻快快评 | `"3号"` / `"拼贴轨"` / `"collage"` | `collage_v1` |

## 统一调用约定

1. **老杨口令路由**：
   - 说「**1号**」/「**咨询轨**」→ `layout: "anim_v2"`（`shell_deep.html` + `anim_stage.js`）
   - 说「**2号**」/「**档案轨**」→ `layout: "dossier_v1"`（`shell_dossier.html` + `dossier_stage.js` + `dossier_audio.py`）
   - 说「**3号**」/「**拼贴轨**」→ `layout: "collage_v1"`（`shell_collage.html` + `collage_stage.js` + `collage_audio.py`）
   - 说「**4号**」/「**影图轨**」→ `layout: "cinemag_v1"`（`shell_cinemag.html` + `cinemag_stage.js` + `dossier_audio.py`）
   - 说「**5号**」/「**实证轨**」→ `layout: "truestory_v1"`（`shell_cinemag.html` + `cinemag_stage.js` + `dossier_audio.py` + `review_cut.py`）
   - 说「**6号**」/「**空间轨**」→ `layout: "cine3d_v2"`（`shell_cine3d_v2.html` + `vendor/cine3d_engine.bundle.js` + `cine3d_v2_stage.js`）
   - 说「**7号**」/「**隐喻轨**」/「**思辨轨**」→ `layout: "metaphor_v1"`（`shell.html` 1号轨原版外框 + `metaphor_stage.js` 去方框化视觉隐喻引擎 + 每镜独立暗化实景底图 + 粒子转场）
   - 说「**你选轨**」或未指定 → 默认优先在 **2号档案轨 / 5号实证轨** 之间交替（企业家思辨/认知深度片用 **7号隐喻轨**，物理结构拆解用 **6号空间轨**，商业史长片用 **4号影图轨**）。
2. **全线 0.0 秒直入 + 片尾 3.0 秒半开门收口 IP（v3.3 修订）**：
   - **1号–7号全线默认开启片尾 3.0s 半开门 IP 过门（`"ipStinger": {"pos": "outro"}`）**：开场 0.0s 直入第一组硬数据/原件/核心隐喻（守住前 10 秒完播生死线），全片说完后在末尾追加 3.0s 半开门光影 +「老杨魔方」印记作为统一收口 IP，最后淡入纯黑不闪回底层卡片。
   - 如需关闭可在 `brief.json` 写 `"ip_stinger": false`；如需兼容旧版片头插入可显式写 `"ip_stinger": {"pos": "intro"}`。
   - 高密度数据卡优先在底部保留可截图发群的“一句话结论条”，`qc.py` 防静止冻结阈值同步放宽至 **6.0s**，避免误杀正常图表阅读窗口。
3. **本机编译器**：
   - `~/.agents/skills/laoyang-video-factory/scripts/produce_ep.py`（镜像：`laoyang/mac-render/produce_ep.py`）支持 `"track"` 填写 `"1号"` 至 `"7号"` 及其简称。
4. **NYT 动态数据图融合组件（黑金风格内置，不改整体视觉）**：
   - 借鉴 `nexu-io/html-video`（`frame-data-chart-nyt`）交互动画能力，已原生融合进 **1号 / 咨询轨**（`kind: "nyt_chart"`，`anim_stage.js` 的 `viz.drawNytChart`）与 **2号 / 档案轨**（`kind: "dossier_nyt_chart"`，`dossier_stage.js` 的 `mountNytChart`）。
   - 支持三种图表模式：`chart_type: "line"`、`"bar"`、`"band"`；均内置相邻标注自动防碰撞排布与 `source` 脚注。
5. **4号 / 影图轨（`cinemag_v1`）6 大图×代码混合原语**：
   - `cinemag_mask`｜`cinemag_spotlight`｜`cinemag_parallax`｜`cinemag_flash`｜`cinemag_split`｜`cinemag_quote`。
6. **5号 / 实证轨（`truestory_v1`）实证原语 + 实拍切片 + 代码化质检归档**：
   - 原语：`truestory_doc_zoom`｜`truestory_callout`｜`truestory_contrast`｜`truestory_close`｜`video_split`｜`video_broll`，并完全兼容全部 `cinemag_*` 原语。
   - 自动质检与归档：`core/review_cut.py`。

## 已雪藏轨道（禁止主动选用）

| 底层 `layout` | 原名 | 雪藏原因 |
| :--- | :--- | :--- |
| `observatory_v1` | 极地光学观测轨 | `observatory_stage.js` 存在旧期写死兜底文案导致跨期串台，且切卡文字偶发重影，修复前停用 |
| `cine3d_v1` | Cine-Brief 3D 轨 | 未接入 `produce_ep.py` 与 `cover.py`，零实战成片，性价比低 |

## 7. 6号 / 空间轨（`cine3d_v2`）电影级规范、3D 边界与数据驱动引擎

- **3D 启用边界（铁律）**：仅当口播拆解**真实物理实体、建筑结构或空间现场**（楼宇剖面、工厂/机房设施、物理空间网络）时使用 3D 原语；**严禁**为抽象概念、政策条文或纯财务/法律逻辑硬套 3D 立方体或深渊隐喻，同类镜头必须在同一期内切换为 2D 原语或改走 **7号隐喻轨**。
- **6 大原语**：3D 物理剖面（`space_cutaway`｜`space_facility`｜`space_network`）+ 2D 去方框化数据雕塑（`space_number_2d`｜`space_chain_2d`｜`space_quote_2d`）。
- **动效宪法（Calm + Sharp）**：`baseUnit = 0.4s`，5 种物理隐喻动作（`shrink_split` / `replace_fade` / `siphon_hollow` / `blockage_pulse` / `peel_reveal`），4 种相机导演配方（`orbit_drift` / `dolly_lock` / `exploded_pullback` / `ortho_snap`），零硬编码动态 3D 引线（`data.callouts`）。

## 8. 7号 / 隐喻轨（`metaphor_v1`）去方框化实景隐喻 × 1号轨外框 × 粒子转场规范

> 完整导演规范见 [`STANDARD_METAPHOR_V1.md`](./STANDARD_METAPHOR_V1.md)，Canvas 2D 舞台引擎见 [`core/metaphor_stage.js`](./core/metaphor_stage.js)，标准样板见 [`starter/brief_metaphor_v1_example.json`](./starter/brief_metaphor_v1_example.json)。

- **视觉铁律（零方框 · 纯正黑金橙白）**：
  1. **严禁大框套小框**：彻底取消 `#panel` 外框与一切矩形文字卡片，所有几何图形、曲线、排印与数字直接悬浮于去色压暗的实景摄影底图之上。
  2. **100% 校准 1 号轨原版外框**：左上角 `#logo`（`y=156`）与最底部居中 `#sig`（`y=1652`）严格锁定标志性绿色魔方图标（`#3EF09A`）+ 纯白「老杨魔方」；右上角灰色期名；顶中 `#F5A623` 品牌橘黄主标题 + 圆点连线进度条；底部居中 `y=1404` 18 根橘黄对称声波 + `y=1462` 居中逐词金橙高亮卡拉 OK 字幕。
  3. **严禁杂色**：全片除魔方 Logo 绿（`#3EF09A`）外，只允许纯黑炭底、品牌橘黄（`#F5A623` / `#FFD68A`）、纯白与中性灰（`#9AA3AB`）；严禁引入浅蓝、青色、红底等割裂配色。
  4. **每镜独立定制压暗实景底图**：每镜支持独立 `bg_photo`（三降一护：`saturate 0.12–0.18`、`brightness 0.44–0.54`、`contrast 0.86` + 上下暗部渐变遮罩），镜间 `0.35s` 平滑交叉淡入。
- **9 大去方框化视觉隐喻原语（`core/metaphor_stage.js`）**：
  - `shift_arc`（跨越弧线：灰暗实体块 → 金色抛物弧 → 发光同心核心）
  - `iceberg_geo`（几何冰山：虚线水面之上 10% 尖顶 vs 水下 90% 半透明棱面金体）
  - `amplifier_wave`（情绪/杠杆放大波：平缓灰波穿过中央棱镜炸开剧烈金波 + 巨数）
  - `editorial_quote`（电影杂志纯排印：巨幅引号 + 单根金色竖线 + 大字层级留白）
  - `cycle_mirror`（周期镜像曲线：正弦周期曲线从峰值陡落 + 拐点标注）
  - `scissors_diverge`（发散剪刀差：同一起点劈出上扬金线与下坠灰虚线 + 半透明金差值区）
  - `optical_filter`（光学定力滤镜：左侧混沌噪点穿过金色竖直焦平面分束为三条清晰矢量）
  - `ascending_orbit`（斜向跃迁光轨：4 节点沿左下至右上递进点亮因果链）
  - `control_circles`（控制同心圆：外层灰虚线不可控环 + 内层发光金圆可控核心）
- **5 种金色粒子转场（`particle_transition`）**：`disperse_gold`（粒子瓦解四散）｜`sparks_stream`（流动光粒束）｜`smoke_dissolve`（暗金微粒烟雾散场）｜`sweep_gold`（斜向金色光幕扫过）｜`impact_ring`（双层冲击波 + 粒子向心聚合）。


## 当前生产编译器接入状态（以 main 分支代码为准）

> 轨道视觉规范、单独舞台文件与可生产调用是三件不同的事。此表只认 `laoyang/mac-render/produce_ep.py` 的实际编译分支，不以文档声明代替代码验证。

| 底层 layout | 规范 / 原型 | 当前生产编译器 | 结论 |
| :--- | :--- | :--- | :--- |
| `anim_v2`（1号） | 已有 | 已接入 | 可编译 |
| `dossier_v1`（2号） | 已有 | 已接入 | 可编译 |
| `collage_v1`（3号） | 已有 | 已接入 | 可编译 |
| `cinemag_v1`（4号） | 已定义 | 未接入 | 不可生产调用 |
| `truestory_v1`（5号） | 已定义 | 未接入 | 不可生产调用 |
| `cine3d_v2`（6号） | 已定义；仓库存在旧版 `cine3d_stage.js` | 未接入 | 不可生产调用 |
| `metaphor_v1`（7号） | 已定义；仓库存在 `metaphor_stage.js` | 未接入 | 视觉原型，不可生产调用 |
| `observatory_v1` | 历史轨道 | 有兼容编译分支，但规范已雪藏 | 禁止新项目选用 |

**生产安全规则：** `brief.track` 一旦明确指定，必须精确解析到登记轨道；轨道尚未接入时，编译器必须报错退出，禁止静默回退到 1 号咨询轨。旧 brief 中 `layout: "v3"/"v8"/"v10"` 仍按历史视觉规范版本兼容，默认使用 1 号轨。
