# 《老杨魔方》Track 8 OS 全量动画脚本库目录（唯一真相源）

> **核心哲学（2026-12-25 定调）—— 锁死美学标准，组件随选题自动生长**：
> 本库不是“死菜单”。对齐顶级账号的是**统一的美学协议**（纯黑/暖黑底 + ≥55% 留白 + 暖金/象牙白/铂银三色静奢 + 零廉价圆角框 + 单屏 ≤25 字只做物理/几何隐喻 + 2.5D 等距黑金微缩实体）。
> **每期做新选题时**：先推演核心商业逻辑最贴切的物理隐喻——库里有最契合的直接复用；若没有，**当期即按统一美学协议现场编写 1–3 个新双画幅原生组件（同步写入 `track8_v6.html` & `track8_v6_16x9.html`）并生成对应 2.5D 微缩实体沉淀回本库**，让轨道随每期内容持续自我生长，严禁拿不贴切的旧组件硬套或用纯文字卡偷懒。

> **适用引擎**：`core/track8/templates/track8_v6.html`（9:16 竖版）与 `track8_v6_16x9.html`（16:9 YouTube 横版），**36 个动画组件 100% 双画幅同源同步**。
> **铁律**：制作任何一期视频时，**严禁手写静态 PNG 知识卡片替代动画**；所有中段与开场必须优先从本库调用原生动态组件，且**相邻两幕禁止重复同一 `kind`，单期须组合 ≥6 种不同动画家族**。

---

## 一、开场冲击与纪实浮层（直叠 4K 实拍，绝不干晾纯视频）
| 组件 `kind` | 动态表现 | 适用场景 | 核心 `data` 字段 |
| :--- | :--- | :--- | :--- |
| `cinemag_mask` | 翠绿徽章 + 108px 电影巨字 + 琥珀大数字三拍弹出 | 0.6s–15s 开场亮牌、热点破冰 | `badge`, `mask_title`, `big_num`, `big_label`, `hook_line` |
| `hud_callouts` | 暗玻毛玻璃 HUD 卡片 + 呼吸发光锚点 + 折线工程引线 | 实拍画面上叠加 2–3 组实时遥测指标 | `tag`, `cards[{kicker, num, desc, x, y, w, ax, ay, accent}]` |
| `cinema_clean` | 纯净 4K 实拍直出（仅上下保护暗角） | 3.0–5.0s 呼吸推进窗、人文收口 | `{}` |

## 二、多线传导、网络裂变与立体动效（创意视觉王牌）
| 组件 `kind` | 动态表现 | 适用场景 | 核心 `data` 字段 |
| :--- | :--- | :--- | :--- |
| `fan_divergence` | 左侧核心原点 → 扇面发散至具名下游节点 | 大企业倒下传导、政策辐射多行业 | `src_label`, `src_sub`, `branches[]`, `verdict` |
| `fractal_tree` | **1 → 4 → 16 分形裂变传导树**，三级金线逐层生长 + 发光节点 | 产业链逐级传导、债务链条裂变 | `root_label`, `l1_labels[4]`, `l2_label`, `verdict` |
| `tri_converge` | 上方三要素 → 弧线金流汇聚至底部脉冲锚点 | 多重原因汇聚引爆单点危机 | `items[3]`, `target` |
| `network_evolution` | 三阶段节点网络从稀疏 → 密集演化 + 箭头推进 | 行业格局演变、生态重构三阶段 | `labels[3]`, `verdict` |
| `metal_cross_ribbon` | **立体金银金属丝带交叉换道**（带投影与箭头） | 新旧周期反转、单价跌 vs 账期涨双向交叉 | `top_time`, `bottom_time`, `left_label`, `right_label`, `left_bottom`, `right_bottom` |
| `compound_curves` | 金/银双线复利剪刀差动态生长 + 错峰呼吸节点 | 长期复利分化、头尾企业拉开断层 | `start_note`, `gold_label`, `silver_label` |

## 三、咨询精算数据图表（8C 王牌，建议 `spotlight_alpha: 0.92–0.94`）
| 组件 `kind` | 动态表现 | 适用场景 | 核心 `data` 字段 |
| :--- | :--- | :--- | :--- |
| `sankey` | 左右色块 + 动态贝塞尔资金分流带 | 化债资金顺位、央地财权、利润分配 | `left[]`, `right[]`, `links[]`, `verdict` |
| `waterfall` | 麦肯锡逐柱生长/下坠瀑布桥 + 虚线连接 + 最终净值柱 | 清算残值拆解、自由现金流桥 | `items[{label, v, text, kind}]`, `verdict` |
| `nyt_chart` | 顶部滚动大数计数器 + 动态生长折线 + 区间带 + 发光终点 | 宏观预测、收益率走势 | `series[]`, `series_b[]`, `x_labels[]`, `highlight_idx`, `counter`, `verdict` |
| `balance_sheet` | 咨询级分组发光进度条对标面板 | 营收 vs 净利、资产 vs 负债 | `left_title`, `right_title`, `left_items[]`, `right_items[]`, `gap_text` |
| `quadrant` | BCG 四象限呼吸气泡矩阵 + 重点象限高亮 | 赛道分化定位、企业生存象限 | `quads[4]`, `items[{label, x, y, r, hot}]`, `x_axis`, `y_axis` |
| `tilemap` | 中国 34 省方块热力地图逐省点亮 | 区域财政/化债/固投/岗位分化 | `hot[]`, `pos[]`, `neg[]`, `verdict` |

## 四、8B 实证原件、对照矩阵与透明抠图
| 组件 `kind` | 动态表现 | 适用场景 | 核心 `data` 字段 |
| :--- | :--- | :--- | :--- |
| `doc_zoom` | 两段式一手原件推镜 + 荧光高光笔刷动态扫过关键词 | 政策文件、法院裁定书、研报原文拆解 | `file_no`, `badge_type`, `doc_title`, `focus_tag`, `focus_clause`, `highlights[]`, `callouts[]` |
| `doc_contrast` | 上下双证据卡片 + 中间 VS 胶囊 + 底部差距结论 | 前后口径对照、重整 vs 清算证据对比 | `top_tag`, `top_val`, `top_desc`, `vs_label`, `bottom_tag`, `bottom_val`, `bottom_desc`, `gap_note` |
| `hairline_matrix` | 极简发丝线无框双栏表逐行滑入 | 制度/商业模式对照 | `col_a`, `col_b`, `rows[{dim, a, b}]` |
| `cutout_diagram` | 居中孤立透明抠图 + 外边距细引线动态生长 | 实物/设备/结构解剖 | `img_url`, `labels[]` |

## 五、3D 精雕母体物件插槽
- `vertical_spine_3`｜`star_hub_ring`｜`slot_concentric_rings`｜`slot_dual_flow`｜`slot_object_split`
- 支持 `3d:shield_gold`, `3d:vault_cube`, `3d:pillar_tower`, `3d:chain_lock`, `3d:hourglass_metal`, `3d:scale_balance`, `3d:warning_prism`, `3d:coin_stack`, `3d:iso_court_gavel`, `3d:iso_empty_vault`, `3d:iso_cargo_truck`, `3d:iso_jewelry_vault`, `3d:iso_luxury_car`, `3d:iso_factory_base`, `3d:iso_retail_hub`。

## 六、Track 8 OS v8.0 / v8.1 自生长组件档案（双画幅同源）
| 组件 `kind` | 动态表现 | 适用场景 | 核心 `data` 字段 |
| :--- | :--- | :--- | :--- |
| `asset_cliff_drop` | 巍峨金柱 → 悬崖虚线弧 → 贴地极细金条 + 比例标尺 | 资产大幅折价、估值落差对照 | `left_label`, `left_val`, `left_v`, `right_label`, `right_val`, `right_v`, `ratio_badge`, `verdict` |
| `passthrough_pipe` | 双道炽金流光管道穿透镂空虚线账户直出 + 余额归零 `¥ 0` | 过路资金、母子公司往来款传导 | `inflows[]`, `outflows[]`, `hub_label`, `hub_balance`, `verdict` |
| `tilt_beam_scale` | 精密铂银支点 + `eDamp` 阻尼倾斜金梁 + 物理双悬盘 | 制度不对称、区域偿债压力失衡 | `left_title`, `left_sub`, `right_title`, `right_sub`, `tilt_deg`, `verdict` |
| `stat_timeline_strip` | 3–4 节点语音踩点步进时间轴 | 多节点政策死线、房企/行业出清实证 | `nodes[{tag, val, title, sub, hot}]`, `cues[]`, `focus_steps[]`, `verdict` |
| `margin_squeeze_bar` | 旧拆价模式 vs 价外费用全额入税基毛利挤压对照条 | 渠道毛利挤压、税基扩张测算 | `old_title`, `new_title`, `cut_val`, `old_tax_pct`, `new_tax_pct`, `verdict` |
| `tax_shift_relay` | 工业基地 → 消费大市双 3D 光流接力迁移管 | 税源迁移、生产端向消费端换轨 | `left_img`, `right_img`, `flow_tag`, `left_title`, `right_title`, `verdict` |
| `convergence_decay_curve` | 省际人均 GDP β-趋同三阶段衰减柱线联动图 | 世行/IMF 跨期收敛回归实证（-3.27→-0.53→-0.13） | `stages[{period, val, disp, stat, tag, hot}]`, `cues[]`, `verdict` |
| `income_driver_shift` | 跨期收入趋同引擎切换双轨对比条 | 工资性收入（57%→10%）vs 转移净收入（11%→37%） | `p1_title`, `p1_wage`, `p1_trans`, `p2_title`, `p2_wage`, `p2_trans`, `verdict` |
