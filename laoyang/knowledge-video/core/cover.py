#!/usr/bin/env python3
"""封面：python3 core/cover.py <期> → out/封面.png（文字取 lines.json→cover；底图同正片）。
封面模板 v3（2026-11-06，老杨给样板）：超大橙色粗体主标题（左对齐，最多 3 行）压在压暗的实景底图上 → 英文副标 → 一句话摘要（≤2 行）→ 橙色药丸标签 → 底部品牌条。
内容全部放在 3:4 裁切安全区（y240–1680）内，视频号 / 抖音竖封面裁成 3:4 也不丢字。
封面规则 v2 继续有效（2026-11-04）：主标题必须直接点出「这期讨论什么」——标题里要含 cover.topic；悬念、反问、数字钩子放摘要。
机械魔方封面（2026-11-28 起深度版默认）：底图从统一钛金魔方图库 assets/cube_lib/ 挑（manifest.json 登记，与正片底图共用 _cube_lib 挑图逻辑），
按期目录名确定性打散排序、避开前 3 期用过的图；cover.look = "classic" 用回老模板，cover.bg = "A"…"N" 指定某张图。
字段：title（必填，≤3 行，用 <br> 分行）、topic（深度版必填）、en（英文副标，可选）、sub（摘要，可选，≤2 行）、tag（药丸大字，默认取 frame.ep）、tag2（药丸小字，默认「深度拆解」）。
标题 / 英文 / 摘要字号自动缩小到放得下（标题最小 110px），仍放不下报错，不截断。"""
import asyncio, os, sys, json, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _browser import launch_args
from playwright.async_api import async_playwright
CORE = os.path.dirname(os.path.abspath(__file__)); EP = os.path.abspath(sys.argv[1]); os.chdir(EP)
D = json.load(open("lines.json", encoding="utf-8")); C = D["cover"]; os.makedirs("out", exist_ok=True); os.makedirs("build", exist_ok=True)
plain = lambda x: re.sub(r"<br\s*/?>", "", x or "")
nl = lambda x: len((x or "").split("<br>"))
topic = C.get("topic", "")
if topic and topic not in plain(C["title"]):
    sys.exit(f"封面标题必须直接点出主题：title 里要含 topic「{topic}」（现在是：{plain(C['title'])}）。悬念放到 sub。")
if D.get("style") == "deep" and not topic:
    sys.exit("深度版封面必须写 cover.topic（这期讨论的主题词），标题里要含它。")
if nl(C["title"]) > 3: sys.exit("封面主标题最多三行（用 <br> 分行）")
if nl(C.get("sub", "")) > 2: sys.exit("封面摘要最多两行（用 <br> 分行）")
ep = (D.get("frame") or {}).get("ep", "")
tag, tag2 = C.get("tag", ep), C.get("tag2", "深度拆解" if D.get("style") == "deep" else "")
CUBE = D.get("style") == "deep" and C.get("look", "cube") == "cube"
from _cube_lib import pick_cover as cube_pick, item_path as cube_path
from _themes import pick_theme

DOSSIER = D.get("layout") == "dossier_v1"
OBSERVATORY = D.get("layout") == "observatory_v1" or C.get("look") == "observatory"
COLLAGE = D.get("layout") == "collage_v1" or C.get("look") == "collage"
DP = None
CP = None
if DOSSIER:
    import dossier_presets as _dp
    _cover_override = dict(D, preset=C["preset"]) if C.get("preset") else D
    DP = _dp.pick_dossier_preset(EP, _cover_override, n_avoid=3)
    print(f"封面档案套件：{DP['id']}（{DP['name']} · 背景 {DP['bg']} · 主色 {DP['accent']} · 辅色 {DP['accent2']} · {'浅纸印刷风' if DP.get('light') else '暗调'}）")
elif COLLAGE:
    import collage_presets as _cp
    _cover_override = dict(D, preset=C["preset"]) if C.get("preset") else D
    CP = _cp.pick_collage_preset(EP, _cover_override, n_avoid=3)
    print(f"封面纸艺套件：{CP['id']}（{CP['name']} · 背景 {CP['bg']} · 主色 {CP['accent']} · 辅色 {CP['accent2']}）")

TH = pick_theme(EP, n_avoid=3, override_id=C.get("theme") or D.get("theme"))
if OBSERVATORY:
    print("封面模式：Observatory Track v1（暖黑金光学点阵 · 宏观棱镜金 × 暖橘）")
elif COLLAGE:
    print("封面模式：Collage Track v1（财经杂志纸艺拼贴 · 撕边多层卡纸 × 美纹纸胶带）")
elif not DOSSIER:
    print(f"封面主题：{TH['id']}（{TH['name']}，背景 {TH['bg']} · 辅色 {TH['accent']} · 标题橘黄 {TH['title_orange']}）")

if OBSERVATORY:
    _obs_lines = re.split(r"<br\s*/?>", C["title"])
    _obs_cls = ["obs-l1", "obs-l2", "obs-l3"]
    _obs_tt_html = "<br>".join(f'<span class="{_obs_cls[min(i, 2)]}">{ln}</span>' for i, ln in enumerate(_obs_lines))
    h = f"""<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:NSC;src:url(file://{CORE}/assets/NotoSansSC.ttf) format("truetype");font-weight:100 900}}
:root{{--tfs:176px;--efs:40px;--sfs:36px;--o:#E8A63C;--cyan:#E8A63C;--coral:#ED9E2B;--ink:#fff}}
*{{margin:0;padding:0;box-sizing:border-box}}
body{{width:1080px;height:1920px;overflow:hidden;position:relative;background:#131210;font-family:NSC,sans-serif;color:#fff}}
.bg-rad{{position:absolute;inset:0;background:radial-gradient(ellipse 92% 72% at 50% 56%,#1A1712 0%,#131210 58%,#0C0B0A 100%)}}
#obs-cov{{position:absolute;inset:0;width:1080px;height:1920px;display:block}}
.hud{{position:absolute;left:60px;right:60px;top:292px;display:flex;align-items:center;justify-content:space-between;font-size:28px;font-weight:800;letter-spacing:3px;z-index:10}}
.chip{{display:flex;align-items:center;gap:16px;color:rgba(255,255,255,.94)}}
.chip i{{width:5px;height:28px;background:var(--o);box-shadow:0 0 12px rgba(232,166,60,.65)}}
.ep{{display:flex;align-items:center;gap:14px;color:var(--cyan);font-family:"SF Mono","Menlo",monospace}}
.ep i{{width:72px;height:2px;background:linear-gradient(90deg,transparent,var(--cyan))}}
.col{{position:absolute;left:60px;right:60px;top:376px;display:flex;flex-direction:column;align-items:flex-start;gap:24px;z-index:10}}
.t{{font-size:var(--tfs);font-weight:900;line-height:1.08;white-space:nowrap;color:#E8A63C;text-shadow:0 8px 26px rgba(0,0,0,.78),0 0 28px rgba(232,166,60,.28)}}
.obs-l1,.obs-l2,.obs-l3{{color:#E8A63C}}
.en{{font-size:var(--efs);font-weight:800;color:rgba(243,242,238,.94);letter-spacing:2px;white-space:nowrap;text-shadow:0 3px 12px rgba(0,0,0,.88)}}
.low{{position:absolute;left:60px;right:60px;top:1372px;display:flex;flex-direction:column-reverse;align-items:flex-start;gap:18px;z-index:10}}
.s{{font-size:var(--sfs);font-weight:900;color:#fff;line-height:1.55;letter-spacing:1px;white-space:nowrap;text-shadow:0 3px 16px rgba(0,0,0,.95),0 0 30px rgba(0,0,0,.8)}}
.pill{{display:inline-flex;align-items:baseline;gap:16px;white-space:nowrap;flex-shrink:0;background:#E8A63C;color:#140B03;border-radius:60px;padding:16px 40px 16px 38px;box-shadow:0 0 28px rgba(232,166,60,.38)}}
.pill b{{font-size:44px;font-weight:900}}.pill span{{font-size:30px;font-weight:900;letter-spacing:2px}}
.lock{{position:absolute;left:0;right:0;top:1566px;display:flex;justify-content:center;align-items:center;gap:20px;z-index:10}}
.lock .bar{{width:4px;height:48px;background:var(--o)}}.lock .nm{{font-size:40px;font-weight:900;letter-spacing:6px;color:#fff}}
.lock .sb{{font-size:24px;font-weight:700;color:rgba(255,255,255,.74);letter-spacing:4px}}
</style></head><body>
<div class="bg-rad"></div>
<canvas id="obs-cov" width="1080" height="1920"></canvas>
<div class="hud"><div class="chip"><i></i>{C.get("chip", "老杨魔方 · 老杨读研报")}</div><div class="ep"><i></i>LAOYANG RESEARCH</div></div>
<div class="col"><div class="t" id="tt">{_obs_tt_html}</div><div class="en" id="en">{C.get("en", "")}</div></div>
<div class="low"><div class="s" id="ss">{C.get("sub", "")}</div><div class="pill" id="pill"><b>{tag}</b><span>{tag2}</span></div></div>
<div class="lock"><svg width="76" height="76" viewBox="-56 -56 112 112"><g fill="none" stroke="#3EF09A" stroke-width="11.5"><polyline points="-29,-33 0,-50 29,-33"/><polyline points="-45,-24 0,2 45,-24"/><polyline points="-41,-8 -41,24 -12,41"/><polyline points="41,-8 41,24 12,41"/></g><polygon points="-5.75,2 5.75,2 5.75,46.7 0,50 -5.75,46.7" fill="#3EF09A"/></svg><span class="bar"></span><span class="nm">老杨魔方</span><span class="sb">企业经营观察</span></div>
<script>
(function(){{
  const c = document.getElementById('obs-cov'), g = c.getContext('2d');
  const cx = 560, cy = 1135, yaw = 0.62, pitch = 0.44;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw), cosP = Math.cos(pitch), sinP = Math.sin(pitch);
  function proj(gx, gy, gz) {{
    const s = 92;
    const x1 = gx*s*cosY - gz*s*sinY, z1 = gx*s*sinY + gz*s*cosY;
    const y2 = gy*s*cosP - z1*sinP, z2 = gy*s*sinP + z1*cosP;
    const k = 1080 / (1080 + z2);
    return {{ x: cx + x1*k, y: cy + y2*k, z: z2, k }};
  }}
  // 极淡深渊星尘粒子
  let sd = 42019;
  const rnd = () => {{ sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; }};
  for (let i = 0; i < 120; i++) {{
    const px = rnd() * 1080, py = rnd() * 1920, r = 1 + rnd() * 2.4;
    const isCoral = rnd() < 0.18;
    g.fillStyle = isCoral ? `rgba(237,158,43,${{(0.16 + rnd()*0.35).toFixed(2)}})` : `rgba(232,166,60,${{(0.15 + rnd()*0.38).toFixed(2)}})`;
    g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
  }}
  // 3D 光学传感器竖向丝线
  g.strokeStyle = 'rgba(232,166,60,0.16)'; g.lineWidth = 1.3;
  for (let gx = -2; gx <= 2; gx++) for (let gz = -2; gz <= 2; gz++) {{
    const a = proj(gx, -2, gz), b = proj(gx, 2, gz);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
  }}
  // 珊瑚橙 + 冰蓝体积辉光
  const sh1 = proj(-0.6, -0.2, 0.4), sh2 = proj(0.9, 0.5, -0.4);
  [[sh1, '237,158,43', 240, 0.34], [sh2, '232,166,60', 220, 0.26]].forEach(([p, rgb, rad, a]) => {{
    const gr = g.createRadialGradient(p.x, p.y, 8, p.x, p.y, rad);
    gr.addColorStop(0, `rgba(${{rgb}},${{a}})`); gr.addColorStop(1, `rgba(${{rgb}},0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, rad, 0, Math.PI * 2); g.fill();
  }});
  // 125 颗 3D 发光点阵
  const pts = [];
  for (let gx = -2; gx <= 2; gx++) for (let gy = -2; gy <= 2; gy++) for (let gz = -2; gz <= 2; gz++) {{
    const p = proj(gx, gy, gz);
    const d1 = Math.hypot(gx + 0.6, gy + 0.2, gz - 0.4);
    const d2 = Math.hypot(gx - 0.9, gy - 0.5, gz + 0.4);
    pts.push({{ ...p, e1: Math.exp(-d1*d1/1.8), e2: Math.exp(-d2*d2/2.0) }});
  }}
  pts.sort((a, b) => b.z - a.z);
  for (const pt of pts) {{
    if (pt.e1 > 0.22) {{
      const gr = g.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, 26 * pt.k);
      gr.addColorStop(0, `rgba(237,158,43,${{(0.95*pt.e1).toFixed(2)}})`);
      gr.addColorStop(0.4, `rgba(255,209,102,${{(0.45*pt.e1).toFixed(2)}})`);
      gr.addColorStop(1, 'rgba(237,158,43,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(pt.x, pt.y, 26 * pt.k, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#FFF5EE'; g.beginPath(); g.arc(pt.x, pt.y, 3.8 * pt.k, 0, Math.PI * 2); g.fill();
    }} else if (pt.e2 > 0.25) {{
      const gr = g.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, 22 * pt.k);
      gr.addColorStop(0, `rgba(232,166,60,${{(0.90*pt.e2).toFixed(2)}})`);
      gr.addColorStop(1, 'rgba(232,166,60,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(pt.x, pt.y, 22 * pt.k, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#F0F6FA'; g.beginPath(); g.arc(pt.x, pt.y, 3.2 * pt.k, 0, Math.PI * 2); g.fill();
    }} else {{
      g.fillStyle = 'rgba(232,166,60,0.52)';
      g.beginPath(); g.arc(pt.x, pt.y, 2.8 * pt.k, 0, Math.PI * 2); g.fill();
    }}
  }}
  // 细线靶心环
  g.strokeStyle = 'rgba(237,158,43,0.48)'; g.lineWidth = 2;
  g.beginPath(); g.arc(sh1.x, sh1.y, 88, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(232,166,60,0.28)'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(sh1.x, sh1.y, 148, 0, Math.PI * 2); g.stroke();
}})();
</script></body></html>"""
elif COLLAGE and CP:
    _col_light = bool(CP.get("light", True))
    _col_ink = CP["ink"]
    _col_ink2 = CP["ink2"]
    _col_paper_ink = CP.get("paper_ink", "#1B1917")
    h = f"""<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:NSC;src:url(file://{CORE}/assets/NotoSansSC.ttf) format("truetype");font-weight:100 900}}
:root{{--tfs:174px;--efs:38px;--sfs:35px;--bg:{CP['bg']};--paper:{CP['paper']};--kraft:{CP['kraft']};--acc:{CP['accent']};--acc2:{CP['accent2']};--hi:{CP['highlight']};--ink:{_col_ink};--ink2:{_col_ink2};--pink:{_col_paper_ink}}}
*{{margin:0;padding:0;box-sizing:border-box}}
body{{width:1080px;height:1920px;overflow:hidden;position:relative;background:var(--bg);font-family:NSC,sans-serif;color:var(--ink)}}
#col-cov{{position:absolute;inset:0;width:1080px;height:1920px;display:block}}
.hud{{position:absolute;left:60px;right:60px;top:290px;display:flex;align-items:center;justify-content:space-between;font-size:27px;font-weight:900;letter-spacing:2px;z-index:10}}
.chip{{display:flex;align-items:center;gap:14px;color:var(--pink)}}
.chip i{{width:14px;height:14px;background:var(--acc);transform:rotate(12deg);box-shadow:2px 3px 0 rgba(0,0,0,.18)}}
.ep{{display:flex;align-items:center;gap:12px;color:var(--acc2);font-family:"SF Mono","Menlo",monospace}}
.ep i{{width:56px;height:3px;background:var(--acc2)}}
.col{{position:absolute;left:60px;right:60px;top:376px;display:flex;flex-direction:column;align-items:flex-start;gap:24px;z-index:10}}
.t{{font-size:var(--tfs);font-weight:900;line-height:1.10;white-space:nowrap;color:var(--acc);text-shadow:4px 6px 0 rgba(27,25,23,0.14)}}
.en{{font-size:var(--efs);font-weight:800;color:var(--pink);letter-spacing:2px;white-space:nowrap;background:var(--hi);padding:6px 18px;box-shadow:4px 5px 0 rgba(0,0,0,0.14)}}
.low{{position:absolute;left:60px;right:60px;top:1352px;display:flex;flex-direction:column-reverse;align-items:flex-start;gap:20px;z-index:10}}
.s{{font-size:var(--sfs);font-weight:900;color:var(--pink);line-height:1.5;letter-spacing:1px;white-space:nowrap;background:var(--paper);padding:10px 22px;border:2px solid rgba(27,25,23,0.18);box-shadow:5px 7px 0 rgba(0,0,0,0.16)}}
.pill{{display:inline-flex;align-items:baseline;gap:16px;white-space:nowrap;flex-shrink:0;background:var(--acc);color:#FAF6EE;border-radius:8px;padding:16px 38px;box-shadow:6px 8px 0 rgba(0,0,0,0.22);transform:rotate(-1.2deg)}}
.pill b{{font-size:44px;font-weight:900}}.pill span{{font-size:30px;font-weight:900;letter-spacing:2px}}
.lock{{position:absolute;left:0;right:0;top:1566px;display:flex;justify-content:center;align-items:center;gap:20px;z-index:10}}
.lock .bar{{width:4px;height:46px;background:var(--acc)}}.lock .nm{{font-size:40px;font-weight:900;letter-spacing:6px;color:var(--ink)}}
.lock .sb{{font-size:24px;font-weight:800;color:var(--ink2);letter-spacing:4px}}
</style></head><body>
<canvas id="col-cov" width="1080" height="1920"></canvas>
<div class="hud"><div class="chip"><i></i>{C.get("chip", "老杨魔方 · 纸艺财经简报")}</div><div class="ep"><i></i>COLLAGE BRIEF</div></div>
<div class="col"><div class="t" id="tt">{C["title"]}</div><div class="en" id="en">{C.get("en", "")}</div></div>
<div class="low"><div class="s" id="ss">{C.get("sub", "")}</div><div class="pill" id="pill"><b>{tag}</b><span>{tag2}</span></div></div>
<div class="lock"><svg width="72" height="72" viewBox="-56 -56 112 112"><g fill="none" stroke="{CP['accent']}" stroke-width="11.5"><polyline points="-29,-33 0,-50 29,-33"/><polyline points="-45,-24 0,2 45,-24"/><polyline points="-41,-8 -41,24 -12,41"/><polyline points="41,-8 41,24 12,41"/></g><polygon points="-5.75,2 5.75,2 5.75,46.7 0,50 -5.75,46.7" fill="{CP['accent']}"/></svg><span class="bar"></span><span class="nm">老杨魔方</span><span class="sb">企业经营观察</span></div>
<script>
(function(){{
  const c = document.getElementById('col-cov'), g = c.getContext('2d');
  let sd = 20261209;
  const rnd = () => {{ sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; }};
  // 纸面底色与平光纤维
  g.fillStyle = '{CP["bg"]}'; g.fillRect(0, 0, 1080, 1920);
  for (let i = 0; i < 260; i++) {{
    const x = rnd() * 1080, y = rnd() * 1920, len = 10 + rnd() * 26, a = rnd() * Math.PI;
    g.strokeStyle = {'"rgba(70,56,40,0.08)"' if _col_light else '"rgba(244,239,230,0.07)"'};
    g.lineWidth = 0.7 + rnd() * 1.1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a)*len, y + Math.sin(a)*len); g.stroke();
  }}
  function tornRect(x, y, w, h, fill, rot, shBlur) {{
    g.save();
    g.translate(x + w/2, y + h/2); g.rotate(rot); g.translate(-w/2, -h/2);
    g.shadowColor = 'rgba(20,16,12,0.22)'; g.shadowBlur = shBlur || 26; g.shadowOffsetX = 8; g.shadowOffsetY = 12;
    g.beginPath(); g.moveTo(0, 0);
    for (let px = 16; px < w; px += 16) g.lineTo(px, (rnd()-0.5)*7);
    g.lineTo(w, 0);
    for (let py = 16; py < h; py += 16) g.lineTo(w + (rnd()-0.5)*7, py);
    g.lineTo(w, h);
    for (let px = w-16; px > 0; px -= 16) g.lineTo(px, h + (rnd()-0.5)*7);
    g.lineTo(0, h);
    for (let py = h-16; py > 0; py -= 16) g.lineTo((rnd()-0.5)*7, py);
    g.closePath();
    g.fillStyle = fill; g.fill();
    g.restore();
  }}
  function tape(cx, cy, w, h, rot) {{
    g.save(); g.translate(cx, cy); g.rotate(rot);
    g.fillStyle = '{CP["tape"]}'; g.shadowColor = 'rgba(0,0,0,0.12)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
    g.fillRect(-w/2, -h/2, w, h); g.restore();
  }}
  // 主拼贴撕纸底板（位于 3:4 安全区内）
  tornRect(44, 252, 992, 1278, '{CP["kraft"]}', -0.018, 30);
  tornRect(52, 266, 976, 1246, '{CP["paper"]}', 0.008, 28);
  // 中部纸艺装饰剪贴块
  tornRect(640, 960, 340, 260, '{CP["accent2"]}', 0.06, 20);
  tornRect(120, 1020, 480, 220, '{CP["kraft"]}', -0.035, 22);
  // 半调点阵装饰
  g.fillStyle = 'rgba(27,25,23,0.10)';
  for (let gx = 670; gx < 960; gx += 18) for (let gy = 990; gy < 1190; gy += 18) {{
    g.beginPath(); g.arc(gx, gy, 2.6, 0, Math.PI*2); g.fill();
  }}
  // 四角美纹纸胶带 + 图钉
  tape(180, 264, 190, 44, -0.22);
  tape(900, 272, 190, 44, 0.18);
  tape(820, 960, 150, 36, -0.14);
  g.save(); g.fillStyle = '{CP["accent"]}'; g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 8; g.shadowOffsetY = 5;
  g.beginPath(); g.arc(935, 340, 15, 0, Math.PI*2); g.fill(); g.restore();
}})();
</script></body></html>"""
elif CUBE:
    it = cube_pick(EP, n_avoid=3, override_id=C.get("bg"))
    print(f"封面底图：钛金魔方 {it['id']}（{it['desc']}）")
    h = (open(f"{CORE}/cover_cube.html", encoding="utf-8").read().replace("__BG__", "file://" + cube_path(it))
         .replace("__DY__", str(it.get("dy", 0))).replace("__SC__", str(it.get("sc", 1))).replace("__FULL__", "full" if it.get("sc", 1) >= 1 and not it.get("dy") else ""))
else:
    bgf = D.get("bg") or (D["bgs"][0]["file"] if D.get("bgs") else "assets/bg.jpg")
    h = open(f"{CORE}/cover.html", encoding="utf-8").read().replace("__BG__", "file://" + os.path.abspath(bgf))
if not OBSERVATORY and not COLLAGE:
    h = (h.replace("__BG_COLOR__", DP["bg"] if DP else TH["bg"])
          .replace("__ACCENT__", DP["accent2"] if DP else TH["accent"])
          .replace("__ACCENT_RGB__", DP["accent2_rgb"] if DP else TH["accent_rgb"])
          .replace("__AURA__", TH["aura"]).replace("__COVER_SHADE__", TH["cover_shade"]).replace("__COVER_FILTER__", TH["cover_filter"]))
    h = h.replace("__FONT__", f"file://{CORE}/assets/NotoSansSC.ttf")
    h = (h.replace("__CHIP__", C.get("chip", "老杨魔方 · 企业经营观察")).replace("__TT__", C["title"]).replace("__EN__", C.get("en", ""))
         .replace("__SS__", C.get("sub", "")).replace("__TAG__", tag).replace("__TAG2__", tag2))

if DP:
    if DP.get("light"):
        _ds_cover_css = f"""<style>
:root{{--o:{DP['accent']};--g:{DP['accent']};--bg:{DP['bg']};--accent:{DP['accent2']};--accent-rgb:{DP['accent2_rgb']}}}
body{{background:{DP['bg']}!important;color:{DP['ink']}!important}}
.bg{{opacity:.14!important;filter:sepia(.32) contrast(.86) brightness(1.12)!important}}
.aura{{background:radial-gradient(ellipse 80% 56% at 24% 28%,rgba({DP['accent_rgb']},.11),transparent 62%),radial-gradient(ellipse 76% 56% at 80% 76%,rgba({DP['accent2_rgb']},.10),transparent 62%)!important;mix-blend-mode:multiply!important}}
.sh{{background:linear-gradient(180deg,rgba({DP['bg_rgb']},.88) 0%,rgba({DP['bg_rgb']},.58) 44%,rgba({DP['bg_rgb']},.82) 78%,{DP['bg']} 96%)!important}}
.grain{{opacity:.045!important;mix-blend-mode:multiply!important}}
.fr{{border-color:rgba({DP['accent_rgb']},.68)!important}}
.chip{{color:{DP['ink']}!important}}.chip i{{background:{DP['accent']}!important;box-shadow:none!important}}
.ep{{color:{DP['accent2']}!important}}.ep i{{background:linear-gradient(90deg,transparent,{DP['accent2']})!important}}
.t{{color:{DP['accent']}!important;text-shadow:0 2px 0 rgba(255,255,255,.72)!important}}
.en{{color:{DP['accent2']}!important;text-shadow:none!important}}
.s{{color:{DP['ink']}!important;text-shadow:0 1px 0 rgba(255,255,255,.75)!important}}
.pill{{background:{DP['accent']}!important;color:#FAF7F0!important;box-shadow:0 8px 24px rgba({DP['accent_rgb']},.28)!important}}
.lock .bar{{background:{DP['accent']}!important}}.lock .nm{{color:{DP['ink']}!important}}.lock .sb{{color:{DP['ink2']}!important}}
</style>"""
    else:
        _ds_cover_css = f"""<style>
:root{{--o:{DP['accent']};--g:{DP['accent']};--bg:{DP['bg']};--accent:{DP['accent2']};--accent-rgb:{DP['accent2_rgb']}}}
body{{background:{DP['bg']}!important;color:{DP['ink']}!important}}
.aura{{background:radial-gradient(ellipse 82% 58% at 50% 42%,rgba({DP['accent_rgb']},.16) 0%,rgba({DP['accent2_rgb']},.09) 52%,transparent 82%)!important;mix-blend-mode:screen!important}}
.sh{{background:linear-gradient(180deg,{DP['bg']} 0%,rgba({DP['bg_rgb']},.78) 20%,rgba({DP['bg_rgb']},.46) 40%,rgba({DP['bg_rgb']},.18) 56%,rgba({DP['bg_rgb']},.42) 74%,rgba({DP['bg_rgb']},.84) 86%,{DP['bg']} 96%)!important}}
.fr{{border-color:rgba({DP['accent2_rgb']},.82)!important}}
.chip{{color:{DP['ink']}!important}}.chip i{{background:{DP['accent']}!important;box-shadow:0 0 12px rgba({DP['accent_rgb']},.65)!important}}
.ep{{color:{DP['accent2']}!important}}.ep i{{background:linear-gradient(90deg,transparent,{DP['accent2']})!important}}
.t{{color:{DP['accent']}!important;text-shadow:0 8px 26px rgba(0,0,0,.78),0 0 28px rgba({DP['accent_rgb']},.30)!important}}
.en{{color:{DP['ink2']}!important}}
.s{{color:{DP['ink']}!important}}
.pill{{background:{DP['accent']}!important;color:#0E0F12!important;box-shadow:0 0 28px rgba({DP['accent_rgb']},.38)!important}}
.lock .bar{{background:{DP['accent']}!important}}
</style>"""
    h = h.replace("</head>", _ds_cover_css + "</head>")
open("build/cover.html", "w", encoding="utf-8").write(h)
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(**launch_args()); pg = await br.new_page(viewport={"width": 1080, "height": 1920})
        await pg.goto("file://" + os.path.abspath("build/cover.html")); await pg.evaluate("document.fonts.ready"); await pg.wait_for_timeout(300)
        if not C.get("en"): await pg.evaluate("document.getElementById('en').style.display='none'")
        if not C.get("sub"): await pg.evaluate("document.getElementById('ss').style.display='none'")
        if not (tag or tag2): await pg.evaluate("document.getElementById('pill').style.display='none'")
        # 自动缩字号：最宽一行放进 x60–1020；标题整体高度 ≤ 760px；最小字号见下
        fit = """(([id,v,max,min,maxh])=>{const e=document.getElementById(id);let f=max;
          const box=()=>{const r=document.createRange();r.selectNodeContents(e);const b=r.getBoundingClientRect();return [b.left,b.right,b.height]};
          const set=()=>document.body.style.setProperty(v,f+'px');set();
          while(f>min){const [l,r,h]=box();if(l>=60&&r<=1020&&(!maxh||h<=maxh))break;f-=2;set()}
          const [l,r,h]=box();return [f,Math.round(l),Math.round(r),Math.round(h)]})"""
        # 机械魔方版：标题压在上方暗部（≤600px 高），摘要和期号药丸并排在魔方下方，摘要右边界让出药丸（按药丸宽度算，不按它当前位置——长摘要会把药丸挤出画面）
        # 机械魔方版：期号药丸在上、摘要在下，摘要可用满宽（并排时长摘要会把药丸挤出画面）
        for args in ((["tt", "--tfs", 176, 110, 600], ["en", "--efs", 40, 26, 0], ["ss", "--sfs", 36, 26, 0]) if (CUBE or OBSERVATORY or COLLAGE) else
                     (["tt", "--tfs", 210, 110, 760], ["en", "--efs", 44, 28, 0], ["ss", "--sfs", 42, 32, 0])):
            if args[0] == "en" and not C.get("en"): continue
            if args[0] == "ss" and not C.get("sub"): continue
            f, l, r, hh = await pg.evaluate(fit + "(" + json.dumps(args) + ")")
            print(f"{args[0]} 字号 {f}px，宽 {l}–{r}，高 {hh}")
            if l < 59 or r > 1021 or (args[4] and hh > args[4] + 1): sys.exit(f"!! 封面文字放不下（{args[0]} {l}–{r}，高 {hh}），再缩短文字")
        await pg.screenshot(path="out/封面.png"); await br.close(); print("封面：", os.path.join(EP, "out/封面.png"))
asyncio.run(main())
