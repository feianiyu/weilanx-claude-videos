# 老杨魔方 · 视频轨道编号速查表（所有 AI 统一调用规范）

> 本表为 **老杨魔方（`laoyang/knowledge-video/`）** 各视频轨道的唯一权威编号与别名映射。无论使用 Claude Code、Codex、Gemini 或其他 AI 助手，当老杨下达「用 1号 / 2号 / 3号 / 4号 / 5号 / 6号」或「咨询轨 / 档案轨 / 拼贴轨 / 影图轨 / 实证轨 / 空间轨」指令时，均严格按此表路由。

## 现役轨道分级（2 主力 + 1 专题 + 2 备用）

| 编号 / 简称 | 状态（配比） | 视觉特征 | 最适用选题 | `brief.json` (`track`) | `lines.json` (`layout`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **2号 / 档案轨** | **日常主力 A（~50%）** | 深蓝底 · 机构调查简报（5 套色温 + 专属配乐） | 政策文件、财税化债、宏观与区域多账本流转 | `"2号"` / `"档案轨"` / `"dossier"` | `dossier_v1` |
| **5号 / 实证轨** | **日常主力 B（~35%）** | 黑金/浅色档案纸双模式 · 一手原件两段式「提前一秒发现」推镜 + 来源/口径角标 + 0.0s 直入 + `review_cut` 自动质检归档 | 一手财报/公告/法规/智库原件实证拆解、反常识商业调查短片 | `"5号"` / `"实证轨"` / `"truestory"` | `truestory_v1` |
| **4号 / 影图轨** | **重磅专题（~15%）** | 黑金底 · 高清摄影/AI 图 × 电影运镜 × 代码标注 | 产业现场、商业史长片（公司化转译）、地标纪实、重磅叙事 | `"4号"` / `"影图轨"` / `"cinemag"` | `cinemag_v1` |
| **6号 / 空间轨** | **新增（3D/2D混合）** | 科技奢华黑金 3D 物理剖面 × 2D 去方框化数据雕塑 · 视频号安全区版式 | 工程建筑/工地现场、厂房算力设施、物理空间网络（抽象逻辑自动切 2D） | `"6号"` / `"空间轨"` / `"cine3d_v2"` | `cine3d_v2` |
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
   - 说「**你选轨**」或未指定 → 默认优先在 **2号档案轨 / 5号实证轨** 之间交替（重磅专题用 4号，物理结构拆解用 6号），保持账号视觉心智统一，相邻两期错开。
2. **全线 0.0 秒直入 + 片尾 3.0 秒半开门收口 IP（v3.3 修订）**：
   - **1号–6号全线默认开启片尾 3.0s 半开门 IP 过门（`"ipStinger": {"pos": "outro"}`）**：开场 0.0s 直入第一组硬数据/原件（守住前 10 秒完播生死线），全片说完后在末尾追加 3.0s 半开门光影 + 蓝框标题 +「老杨魔方」印记作为统一收口 IP，最后淡入纯黑不闪回底层卡片。
   - 如需关闭可在 `brief.json` 写 `"ip_stinger": false`；如需兼容旧版片头插入可显式写 `"ip_stinger": {"pos": "intro"}`。
   - 高密度数据卡优先在底部保留可截图发群的“一句话结论条”，`qc.py` 防静止冻结阈值同步放宽至 **6.0s**，避免误杀正常图表阅读窗口。
3. **本机编译器**：
   - `~/.agents/skills/laoyang-video-factory/scripts/produce_ep.py`（镜像：`laoyang/mac-render/produce_ep.py`）已原生支持 `"track"` 填写 `"1号"` / `"2号"` / `"3号"` / `"4号"` / `"5号"` / `"6号"` / `"咨询轨"` / `"档案轨"` / `"拼贴轨"` / `"影图轨"` / `"实证轨"` / `"空间轨"` / `"truestory"` / `"cine3d_v2"`。
4. **NYT 动态数据图融合组件（黑金风格内置，不改整体视觉）**：
   - 借鉴 `nexu-io/html-video`（`frame-data-chart-nyt`）交互动画能力，已原生融合进 **1号 / 咨询轨**（`kind: "nyt_chart"`，`anim_stage.js` 的 `viz.drawNytChart`）与 **2号 / 档案轨**（`kind: "dossier_nyt_chart"`，`dossier_stage.js` 的 `mountNytChart`）。
   - 支持三种图表模式：`chart_type: "line"`（单/双折线渐进绘制 + 大号滚动计数器）、`"bar"`（错峰柱状图 + 数值标签 + 拐点标注）、`"band"`（多序列/区间带填充）；均内置相邻标注自动防碰撞排布与 `source` 脚注。
   - **视觉铁律**：始终继承老杨魔方原生黑金/深色配色（严禁切浅色报刊底色覆盖原轨道风格）。
5. **4号 / 影图轨（`cinemag_v1`）6 大图×代码混合原语**：
   - `cinemag_mask`（镜 01 必选：电影文字遮罩透图开场）｜`cinemag_spotlight`（镜头推拉聚光聚焦 + 工程标注引线）｜`cinemag_parallax`（2.5D 前后景分层视差推进 + 要点列）｜`cinemag_flash`（节奏频闪多裁切微镜头）｜`cinemag_split`（双图上下/左右对照撕裂）｜`cinemag_quote`（暗幕摄影金句收口 + 评论区提问）。
6. **5号 / 实证轨（`truestory_v1`）4 大实证原语 + 代码化质检归档**：
   - 原语：`truestory_doc_zoom`（一手原件「提前一秒发现」全景→焦点推镜高亮 + 来源/口径角标）｜`truestory_callout`（证据原件/数据卡 + 核心大数 + 错峰批注卡）｜`truestory_contrast`（双证据对照 + 结论条 + 来源/口径角标）｜`truestory_close`（克制实证收口 + 3 条事实结论/判断 + 提问），并完全兼容全部 `cinemag_*` 原语。
   - 双主题：默认黑金暗调（`#090B10`），支持顶层或单镜 `"paper_mode": true` 切换浅色档案纸（`#F3EFE6`）。
   - 自动质检与归档：`produce_ep.py` 在渲染后自动执行 `core/review_cut.py`（其他轨道可加 `--review-cut` 开启），校验全片解码、1080×1920、时长、音轨响度（防 `-91 dB` 静音/爆音）、字幕越界与重叠、违禁词告警，输出 `out/review/` 4 张核验抽帧与含 `master_sha256` 的 `out/edit-pack.json`。

## 已雪藏轨道（禁止主动选用）

| 底层 `layout` | 原名 | 雪藏原因 |
| :--- | :--- | :--- |
| `observatory_v1` | 极地光学观测轨 | `observatory_stage.js` 存在旧期写死兜底文案导致跨期串台，且切卡文字偶发重影，修复前停用 |
| `cine3d_v1` | Cine-Brief 3D 轨 | 未接入 `produce_ep.py` 与 `cover.py`，零实战成片，性价比低 |

6. **6号 / 空间轨（`cine3d_v2`）3D 边界铁律与 6 大原语**：
   - **3D 启用边界**：仅当口播拆解**真实物理实体、建筑结构或空间现场**（楼宇剖面、工厂/机房设施、物理空间网络）时使用 3D 原语；**严禁**为抽象概念、政策条文或纯财务/法律逻辑硬套 3D 立方体或深渊隐喻，同类镜头必须在同一期内切换为 2D 原语。
   - **3D 物理剖面原语**：`space_cutaway`（24° 长焦 L 型建筑剖面 + GLSL 激光切片 + LiDAR 极坐标环 + 选择性 HDR Bloom）｜`space_facility`（工业厂房/机房机柜空间阵列）｜`space_network`（地理/基建物理空间节点网络）。
   - **2D 逻辑编辑原语**：`space_chain_2d`（多级转包/权责链分层卡）｜`space_number_2d`（单焦点大数字/剪刀差卡）｜`space_quote_2d`（暗调实景金句与行动锚点收口）。
   - **微信视频号安全区版式**：顶部品牌与 2 行金色主题（`top: 72px`）、大白标题（`top: 316px`）、中心 750px 视觉主舞台（`380–1130px`）、6 段章节条（`top: 1208px`）、28 柱金色声波（`top: 1288px`）、双行字幕（`1422–1542px`，严格避开视频号底部 UI）。
