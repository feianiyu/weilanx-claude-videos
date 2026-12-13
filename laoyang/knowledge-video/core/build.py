#!/usr/bin/env python3
"""老杨魔方 · 知识分享版（有旁白）构建：时间轴、词级锚点、字幕、混音 → <期>/build/index.html + preview.html
定稿基准：《规划院转型》V2.3（2026-10-21）
Usage: python3 core/build.py episodes/<期目录>"""
import hashlib, json, re, subprocess, base64, os, wave, shutil, sys
import numpy as np

CORE = os.path.dirname(os.path.abspath(__file__))
EP = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else sys.exit("usage: build.py episodes/<期目录>")
os.chdir(EP)
MISSING = []
REGRESS = os.environ.get("LY_REGRESS") == "1"   # 回归测试：占位底图 + 全部静音，保证任何机器上画面一致
SR = 48000
LEAD, TAIL = 0.4, 2.6          # v2.2：结尾停 2.6s（logo 描线收尾）
D = json.load(open("lines.json"))
L = D["lines"]; CUT = set(D.get("cut", []))
GAP = D.get("gapSec", 0.22); SECGAP = D.get("secGap", 0.45)
keys = [k for k in L if k not in CUT]
BGM = D["bgm"].get("file") if isinstance(D.get("bgm"), dict) else D.get("bgm")
V2 = int(D.get("v", 1)) >= 2   # 深度 v2（STANDARD_DEEP_V2.md）：开场钩子体检 + 决策桥接 + 默认语速 +5%
if V2:
    sys.path.insert(0, CORE); import lint_opening
    _e, _w = lint_opening.lint(L, keys, D)
    for _x in _w: print("提示：", _x)
    if _e: sys.exit("深度 v2 稿子体检未通过：\n  " + "\n  ".join(_e))
    if int(D.get("v", 1)) >= 3 and not REGRESS:   # 留存六拍（STANDARD_RETENTION_SCRIPT.md）：只提示，不拦出片
        import lint_retention
        for _x in lint_retention.lint(L, keys, D): print("留存提示：", _x)
if not REGRESS and os.path.isdir("vo"):   # 句尾体检：切好的配音句尾还有声音 = 尾字被切（EP.15/16 事故）
    sys.path.insert(0, CORE); import check_vo_tail
    _bad = check_vo_tail.check(os.getcwd(), quiet=True)
    if _bad: sys.exit("配音句尾体检未通过（尾字被切）：" + "，".join(f"{k}({v})" for k, v in _bad) + "。重配这些句子：python3 core/gen_vo_volc.py . " + " ".join(k for k, _ in _bad))
if D.get("publish"):   # §2.6：lines.json → publish 生成 发布文案.md（给人看）+ publish_meta.json（发布台 meta.json 格式，出片机交付时拼成 发布_视频号/）
    _P = D["publish"]; _tags = " ".join(_P.get("tags", []))
    _meta = {"short_title": _P.get("title", ""), "desc": (_P.get("desc", "").strip() + " " + _tags).strip()}
    for _k in ("dy_title", "dy_desc"):
        if _P.get(_k): _meta[_k] = _P[_k]
    json.dump(_meta, open("publish_meta.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    open("发布文案.md", "w", encoding="utf-8").write(
        "# 发布文案（由 lines.json → publish 自动生成，改这里没用，改 lines.json）\n\n"
        f"## 短标题\n{_meta['short_title']}\n\n## 描述（含话题）\n{_meta['desc']}\n"
        + (f"\n## 置顶评论\n{_P['pin']}\n" if _P.get("pin") else ""))
DOSSIER = D.get("layout") == "dossier_v1"   # Dossier Track v1（机构档案/调查报告独立竖版轨）：shell_dossier.html + dossier_stage.js + dossier_audio.py
OBSERVATORY = D.get("layout") == "observatory_v1"   # Observatory Track v1（极地光学观测轨）：shell_observatory.html + observatory_stage.js + observatory_audio.py
CINE3D = D.get("layout") == "cine3d_v1"   # Cine-Brief 3D 旗舰轨道：shell_cine3d.html + vendor/three.min.js + cine3d_stage.js + dossier_audio.py
COLLAGE = D.get("layout") == "collage_v1"   # Collage Track v1（财经杂志纸艺拼贴轨）：shell_collage.html + collage_stage.js + collage_audio.py
CINEMAG = D.get("layout") == "cinemag_v1"   # Cinemag Track v1（4号/影图轨 · 实景图片×代码电影级叙事）：shell_cinemag.html + cinemag_stage.js + dossier_audio.py
TRUESTORY = D.get("layout") == "truestory_v1"   # TrueStory Track v1（5号/实证轨 · 一手原件两段式推镜×代码化质检归档）：shell_cinemag.html + cinemag_stage.js + dossier_audio.py
CINE3D_V2 = D.get("layout") == "cine3d_v2"   # Cine3D Track v2（6号/空间轨 · 科技奢华 3D 物理剖面 × 2D 逻辑分层）：shell_cine3d_v2.html + cine3d_engine.bundle.js + cine3d_v2_stage.js + dossier_audio.py
CINEMAG_ENGINE = CINEMAG or TRUESTORY
DEEP = D.get("style") == "deep" or DOSSIER or OBSERVATORY or CINE3D or COLLAGE or CINEMAG_ENGINE or CINE3D_V2   # 深度拆解版（STANDARD_DEEP.md）：shell_deep.html + cards.js，卡片写在 lines.json → cards
_STINGER_DEFAULT = D.get("layout") in ("anim_v2", "dossier_v1", "observatory_v1", "collage_v1", "cine3d_v1", "cinemag_v1", "truestory_v1", "cine3d_v2")
_RAW_STINGER = D.get("ipStinger", _STINGER_DEFAULT)
IP_STINGER = bool(DEEP and _RAW_STINGER)
STINGER_CFG = _RAW_STINGER if isinstance(_RAW_STINGER, dict) else {}
STINGER_DUR = float(STINGER_CFG.get("dur", 3.0))
_DEFAULT_STINGER_POS = "intro" if ("after" in STINGER_CFG and STINGER_CFG.get("after") != "end") else "outro"
STINGER_POS = str(STINGER_CFG.get("pos", _DEFAULT_STINGER_POS)).strip().lower()
if STINGER_CFG.get("after") == "end":
    STINGER_POS = "outro"
STINGER_AFTER = STINGER_CFG.get("after", keys[0] if keys else None)
STINGER_T0 = None; STINGER_T1 = None
if DEEP and int(D.get("v", 1)) >= 3 and D.get("fx") is None:
    D["fx"] = {"mist": 0}   # 深度 v3 默认只带文字出场；暖色烟带默认关（老杨 11-11：不要黄色颗粒，保留照片清晰度）。要烟带写 "fx": {"mist": 0.8}

# ---------- timeline（v2.1：章节首句起点吸附到 BGM 拍点；restBefore 句前多留一拍静止） ----------
BEAT = D.get("beat"); REST = D.get("restBefore")
def snap(t, lo):
    if not BEAT: return t
    p, b0 = BEAT["period"], BEAT["t0"]
    n = round((t - b0) / p); c = b0 + n * p
    while c < lo: c += p
    return c
t = LEAD; tl = {}; prev = None
for k in keys:
    if prev:
        if IP_STINGER and STINGER_POS != "outro" and prev == STINGER_AFTER and STINGER_T0 is None:
            STINGER_T0 = round(tl[prev][1] + 0.12, 3)
            STINGER_T1 = round(STINGER_T0 + STINGER_DUR, 3)
            t = STINGER_T1 + 0.15
        else:
            if L[prev]["sec"] != L[k]["sec"]:
                lo = t + 0.12; t = snap(t + SECGAP, lo)
                if k == REST: t = snap(t + BEAT["period"], t + BEAT["period"] - 0.01)
            else: t += GAP
            # 配音 v3：同一气口组里的句子是一次合成后切开的，停顿已经在音频里，时间轴上紧接上一句（vo/<句>.meta.json → gap）
            _mj = f"vo/{k}.meta.json"
            if os.path.exists(_mj):
                _g = json.load(open(_mj)).get("gap")
                if _g is not None: t = tl[prev][1] + float(_g)
            if OBSERVATORY and L[prev]["sec"] != L[k]["sec"]:
                t = max(t, tl[prev][1] + float(D.get("secGap", 0.30)))
    elif BEAT: t = snap(t, t)
    tl[k] = (round(t, 3), round(t + L[k]["dur"], 3)); t += L[k]["dur"]; prev = k
TAIL = float(D.get("tailSec", TAIL))   # 留存 v1.3：新期写 "tailSec": 0.8，最后一句说完不留空尾巴（Jenny Hoyos：最后 1 秒空白让留存从 70% 掉到 45%）
if IP_STINGER and STINGER_POS == "outro" and STINGER_T0 is None:
    STINGER_T0 = round(t + 0.25, 3)
    STINGER_T1 = round(STINGER_T0 + STINGER_DUR, 3)
    DUR = round(STINGER_T1 + 0.15, 3)
else:
    DUR = round(t + TAIL, 3)
# v2.2：BGM 从曲中某处起播，使 restBefore 句起点正好落在曲子的乐句线（高潮段）上
BGM_OFF = 0.0
if BEAT and D.get("bgmSection") is not None and REST:
    BGM_OFF = round(D["bgmSection"] - tl[REST][0], 4)
    BEAT = dict(BEAT, t0=round(tl[REST][0] % BEAT["period"], 4), bgmOffset=BGM_OFF)

words = {k: json.load(open(f"vo/{k}.words.json")) for k in keys}
PUNCT = re.compile(r"[，。、？！：；“”‘’（）·,.?!:;\"'\s]")

def anchor(spec):
    parts = spec.split("|"); k, w = parts[0], PUNCT.sub("", parts[1])
    edge, off = "s", 0.0
    for x in parts[2:]:
        if x[:1] in "+-": off = float(x)
        else: edge = x
    ws = words[k]; cat = ""; spans = []
    for i, x in enumerate(ws):
        if x["w"] and PUNCT.sub("", x["w"]) == "" : continue
        txt = PUNCT.sub("", x["w"]); spans.append((len(cat), len(cat) + len(txt), i)); cat += txt
    idx = cat.find(w)
    if idx < 0:
        raise SystemExit(f"anchor not found: {spec} in '{cat}'")
    ci = idx if edge == "s" else idx + len(w) - 1
    for a, b, i in spans:
        if a <= ci < b:
            return round(tl[k][0] + (ws[i]["s"] if edge == "s" else ws[i]["e"]) + off, 3)
    raise SystemExit("span " + spec)

CUBE = ('<g fill="none" stroke="#3EF09A" stroke-width="11.5"><polyline points="-29,-33 0,-50 29,-33"/><polyline points="-45,-24 0,2 45,-24"/>'
        '<polyline points="-41,-8 -41,24 -12,41"/><polyline points="41,-8 41,24 12,41"/></g><polygon points="-5.75,2 5.75,2 5.75,46.7 0,50 -5.75,46.7" fill="#3EF09A"/>')
shell = open(f"{CORE}/shell.html", encoding="utf-8").read()
# 片尾预告（可选，系列片用）：lines.json "endNext": "下期讲：怎么去" → 冒号前灰、冒号后橙
_en = D.get("endNext", "")
ENDNEXT_HTML = (_en.split("：", 1)[0] + "：<span style=\"color:var(--o)\">" + _en.split("：", 1)[1] + "</span>") if "：" in _en else _en
ep_css = open("scenes.css", encoding="utf-8").read() if os.path.exists("scenes.css") else ""
last_sec = L[keys[-1]]["sec"]
_DOSSIER_PRESET = None
_CINE3D_PRESET = None
_COLLAGE_PRESET = None
_CINE3D_PRESET_AUDIO = {
    "deep_blueprint": "analytical-pulse",
    "obsidian_gold": "cinematic-drift",
    "crimson_alert": "dark-tension",
}
if DEEP and DOSSIER:
    FR = D.get("frame", {})
    ep_html = ""; ep_js = open("scenes.js", encoding="utf-8").read() if os.path.exists("scenes.js") else ""
    TH = None
    sys.path.insert(0, CORE); import dossier_presets as _dossier_presets
    _DOSSIER_PRESET = _dossier_presets.pick_dossier_preset(EP, D, n_avoid=3)
    print(f"正片档案套件：{_DOSSIER_PRESET['id']}（{_DOSSIER_PRESET['name']} · 底纹 {_DOSSIER_PRESET['pattern']} · 音色 {_DOSSIER_PRESET['audio_style']} · {'浅纸' if _DOSSIER_PRESET.get('light') else '暗调'}）")
    _dp_css = _dossier_presets.build_preset_css(_DOSSIER_PRESET)
    _body_cls = ' class="ds-light"' if _DOSSIER_PRESET.get("light") else ""
    tpl = (open(f"{CORE}/shell_dossier.html", encoding="utf-8").read()
           .replace("/*@DOSSIER_PRESET_CSS*/", _dp_css)
           .replace("__BODY_CLASS__", _body_cls)
           .replace("//@DOSSIER_STAGE", open(f"{CORE}/dossier_stage.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/ip_stinger.js", encoding="utf-8").read() + ("\n" + ep_js if ep_js.strip() else ""))
           .replace("/*@EP_CSS*/", ep_css)
           .replace("__T1__", D["series"]["title"])
           .replace("__COLUMN__", FR.get("column", "LAOYANG DOSSIER"))
           .replace("__EPNO__", FR.get("ep", ""))
           .replace("__CUBE64__", f'<svg width="64" height="64" viewBox="-56 -56 112 112">{CUBE}</svg>')
           .replace("__CUBE58__", f'<svg width="58" height="58" viewBox="-56 -56 112 112">{CUBE}</svg>'))
elif DEEP and OBSERVATORY:
    FR = D.get("frame", {})
    ep_html = ""; ep_js = open("scenes.js", encoding="utf-8").read() if os.path.exists("scenes.js") else ""
    TH = None
    tpl = (open(f"{CORE}/shell_observatory.html", encoding="utf-8").read()
           .replace("//@OBSERVATORY_STAGE", open(f"{CORE}/observatory_stage.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/ip_stinger.js", encoding="utf-8").read() + ("\n" + ep_js if ep_js.strip() else ""))
           .replace("/*@EP_CSS*/", ep_css)
           .replace("__T1__", D["series"]["title"])
           .replace("__COLUMN__", FR.get("column", "LAOYANG OBSERVATORY"))
           .replace("__EPNO__", FR.get("ep", ""))
           .replace("__CUBE64__", f'<svg width="64" height="64" viewBox="-56 -56 112 112">{CUBE}</svg>')
           .replace("__CUBE58__", f'<svg width="58" height="58" viewBox="-56 -56 112 112">{CUBE}</svg>'))
elif DEEP and CINE3D:
    FR = D.get("frame", {})
    ep_html = ""; ep_js = open("scenes.js", encoding="utf-8").read() if os.path.exists("scenes.js") else ""
    TH = None
    _raw_p = str(D.get("cine3dPreset") or D.get("preset") or "deep_blueprint").strip().lower()
    _CINE3D_PRESET = _raw_p if _raw_p in _CINE3D_PRESET_AUDIO else "deep_blueprint"
    print(f"Cine-Brief 3D 灯光预设：{_CINE3D_PRESET}（音色 {_CINE3D_PRESET_AUDIO[_CINE3D_PRESET]}）")
    _three_src = open(f"{CORE}/vendor/three.min.js", encoding="utf-8").read()
    _cine_src = open(f"{CORE}/cine3d_stage.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/ip_stinger.js", encoding="utf-8").read() + ("\n" + ep_js if ep_js.strip() else "")
    tpl = (open(f"{CORE}/shell_cine3d.html", encoding="utf-8").read()
           .replace("//@THREE_JS", _three_src)
           .replace("//@CINE3D_STAGE", _cine_src)
           .replace("/*@EP_CSS*/", ep_css)
           .replace("__T1__", D["series"]["title"])
           .replace("__COLUMN__", FR.get("column", "LAOYANG CUBE"))
           .replace("__EPNO__", FR.get("ep", "CINE-BRIEF 3D")))
elif DEEP and COLLAGE:
    FR = D.get("frame", {})
    ep_html = ""; ep_js = open("scenes.js", encoding="utf-8").read() if os.path.exists("scenes.js") else ""
    TH = None
    sys.path.insert(0, CORE); import collage_presets as _collage_presets
    _COLLAGE_PRESET = _collage_presets.pick_collage_preset(EP, D, n_avoid=3)
    print(f"正片纸艺套件：{_COLLAGE_PRESET['id']}（{_COLLAGE_PRESET['name']} · 音色 {_COLLAGE_PRESET['audio_style']} · {'浅纸' if _COLLAGE_PRESET.get('light') else '深炭'}）")
    _cp_css = _collage_presets.build_preset_css(_COLLAGE_PRESET)
    _col_body_cls = "" if _COLLAGE_PRESET.get("light") else ' class="col-dark"'
    tpl = (open(f"{CORE}/shell_collage.html", encoding="utf-8").read()
           .replace("/*@COLLAGE_PRESET_CSS*/", _cp_css)
           .replace("__BODY_CLASS__", _col_body_cls)
           .replace("//@COLLAGE_STAGE", open(f"{CORE}/collage_stage.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/ip_stinger.js", encoding="utf-8").read() + ("\n" + ep_js if ep_js.strip() else ""))
           .replace("/*@EP_CSS*/", ep_css)
           .replace("__T1__", D["series"]["title"])
           .replace("__COLUMN__", FR.get("column", "LAOYANG COLLAGE"))
           .replace("__EPNO__", FR.get("ep", "")))
elif DEEP and CINEMAG_ENGINE:
    FR = D.get("frame", {})
    ep_html = ""; ep_js = open("scenes.js", encoding="utf-8").read() if os.path.exists("scenes.js") else ""
    TH = None
    tpl = (open(f"{CORE}/shell_cinemag.html", encoding="utf-8").read()
           .replace("//@CINEMAG_STAGE", open(f"{CORE}/cinemag_stage.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/ip_stinger.js", encoding="utf-8").read() + ("\n" + ep_js if ep_js.strip() else ""))
           .replace("/*@EP_CSS*/", ep_css)
           .replace("__T1__", D["series"]["title"])
           .replace("__COLUMN__", FR.get("column", "LAOYANG TRUESTORY" if TRUESTORY else "LAOYANG CINEMAG"))
           .replace("__EPNO__", FR.get("ep", "")))
elif DEEP and CINE3D_V2:
    FR = D.get("frame", {})
    ep_html = ""; ep_js = open("scenes.js", encoding="utf-8").read() if os.path.exists("scenes.js") else ""
    TH = None
    _c3_js = (
        open(f"{CORE}/vendor/cine3d_engine.bundle.js", encoding="utf-8").read() + "\n" +
        open(f"{CORE}/cine3d_v2_stage.js", encoding="utf-8").read() + "\n" +
        open(f"{CORE}/ip_stinger.js", encoding="utf-8").read() +
        ("\n" + ep_js if ep_js.strip() else "")
    )
    tpl = (open(f"{CORE}/shell_cine3d_v2.html", encoding="utf-8").read()
           .replace("//@CINE3D_V2_STAGE", _c3_js)
           .replace("/*@EP_CSS*/", ep_css)
           .replace("__T1__", D["series"]["title"])
           .replace("__COLUMN__", FR.get("column", "LAOYANG SPACE"))
           .replace("__EPNO__", FR.get("ep", ""))
           .replace("__CUBE64__", f'<svg width="64" height="64" viewBox="-56 -56 112 112">{CUBE}</svg>')
           .replace("__CUBE58__", f'<svg width="58" height="58" viewBox="-56 -56 112 112">{CUBE}</svg>'))
elif DEEP:
    FR = D.get("frame", {})
    def svg_cube(px): return f'<svg width="{px}" height="{px}" viewBox="-56 -56 112 112">{CUBE}</svg>'
    ep_html = ""; ep_js = open("scenes.js", encoding="utf-8").read() if os.path.exists("scenes.js") else ""
    FXLIB = ""
    _IS_ANIM = D.get("layout") in ("anim_v1", "anim_v2")
    _USE_THEME = (D.get("layout") in ("v12", "anim_v1", "anim_v2") or bool(D.get("theme"))) and D.get("theme") is not False
    TH = None
    THEME_CSS = ""
    if _USE_THEME:
        sys.path.insert(0, CORE); from _themes import pick_theme
        TH = pick_theme(EP, n_avoid=3, override_id=D.get("theme") if isinstance(D.get("theme"), str) else None)
        print(f"正片视觉主题：{TH['id']}（{TH['name']} · 背景 {TH['bg']} · 辅色 {TH['accent']} · 橘黄标题 {TH['title_orange']}）")
        THEME_CSS = (
            f":root{{--o:{TH['title_orange']};--o2:{TH['title_orange']};--bg:{TH['bg']};--accent:{TH['accent']};--accent2:{TH['accent_bright']};--accent-rgb:{TH['accent_rgb']};--cy:{TH['accent']}}}\n"
            f"#v{{background:{TH['bg']}!important}}\n"
            f".bgl{{filter:{TH['bg_filter']}!important}}\n"
            f"#aura{{opacity:1!important;background:{TH['aura']};mix-blend-mode:screen}}\n"
            f"#shade,.look-muted #shade,.look-mono #shade{{background:{TH['shade']}!important}}\n"
            f"#brand{{left:104px!important;top:128px!important}}\n"
            f"#series{{left:104px!important;width:872px!important;top:214px!important;text-align:left!important;font-weight:900!important;letter-spacing:1.2px!important;color:{TH['title_orange']}!important;-webkit-text-fill-color:{TH['title_orange']}!important;background:none!important;line-height:1.18!important;padding-bottom:18px;border-bottom:1px solid rgba(255,255,255,.14);text-shadow:0 4px 16px rgba(0,0,0,.85)!important;filter:none!important}}\n"
            f".card{{left:104px!important;width:872px!important;top:392px!important}}\n"
            f".ti{{font-size:62px!important;font-weight:900!important;color:#F3F2EE!important;line-height:1.22!important;letter-spacing:0.5px!important;text-shadow:0 4px 16px rgba(0,0,0,.82)!important}}\n"
            f".fc-sub,.sh-note{{color:#C8C6C0!important}}\n"
            f"#wave i{{background:{TH['title_orange']}!important}}\n"
            f"#pgf{{background:linear-gradient(90deg,{TH['accent']},{TH['title_orange']})!important}}\n"
            f"#foot{{left:104px!important;width:872px!important;border-top-color:rgba({TH['accent_rgb']},.35)!important}}\n"
            f".v12 .big,.v12 .dn{{color:{TH['title_orange']}!important;-webkit-text-fill-color:{TH['title_orange']}!important;background:none!important;text-shadow:0 4px 20px rgba(0,0,0,.65)!important}}\n"
            f".v12 .ac-p.ac-r,.v12 .node.on,.v12 .sm.hot{{border-top-color:{TH['accent']}!important;background:linear-gradient(180deg,rgba({TH['accent_rgb']},.18),rgba(12,14,20,.30))!important}}\n"
            f".fc-box,.q-box,.sh-box{{background:{TH['card_bg']}!important;border-color:rgba({TH['accent_rgb']},.48)!important}}\n"
            f".sw.fw,em.fw{{color:{TH['title_orange']}!important;text-shadow:0 2px 12px rgba(0,0,0,.82)!important}}\n"
        )
    _THREE_JS = (open(f"{CORE}/vendor/three.min.js", encoding="utf-8").read() + "\n") if (_IS_ANIM and os.path.exists(f"{CORE}/vendor/three.min.js")) else ""
    if D.get("fx") or (D.get("layout") in ("v10", "v12", "anim_v1", "anim_v2") and D.get("fx") is not False):   # 深度 v2.3 融合层；v10/v12/anim 默认开主题色永动光尘，消除背景死寂
        _fx_o = TH["mist_color"] if TH else "#DFB668"
        _fx_au = TH["accent_bright"] if TH else "#F5DFAA"
        FXLIB = (f"const X=$('fxo').getContext('2d'),O='{_fx_o}',AU='{_fx_au}',G='#D8E0EB',IV='#F4F1EA',GR='#9B978E',RD='#C08253',lerp=(a,b,p)=>a+(b-a)*p,"
                 "rgba=(h,a)=>{const n=parseInt(h.slice(1),16);return `rgba(${n>>16},${(n>>8)&255},${n&255},${Math.max(0,a)})`;};\n"
                 + "\n".join(open(f"{CORE}/{f}", encoding="utf-8").read() for f in ("fx.js", "fx_particles.js", "fx_text.js", "fx_mist.js"))
                 + "\n$('mist').style.display='block';$('fxo').style.display='block';\n")
    tpl = (open(f"{CORE}/shell_deep.html", encoding="utf-8").read().replace("/*@THEME_CSS*/", THEME_CSS).replace("//@CARDS", _THREE_JS + FXLIB + open(f"{CORE}/cards_map.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/cards_logic.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/cards_data.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/cards_vivid.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/morph.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/layers.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/media.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/canvas_v12.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/anim_stage.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/ip_stinger.js", encoding="utf-8").read() + "\n" + open(f"{CORE}/cards.js", encoding="utf-8").read() + "\n" + ep_js)
           .replace("/*@EP_CSS*/", ep_css).replace("__CUBE64__", svg_cube(64)).replace("__CUBE58__", svg_cube(58))
           .replace("__T1__", D["series"]["title"]).replace("__SERIES__", FR.get("seriesLine", D["series"]["title"]))
           .replace("__COLUMN__", FR.get("column", "LAOYANG CUBE")).replace("__EPNO__", FR.get("ep", ""))
           .replace("__CUBE64__", f'<svg width="64" height="64" viewBox="-56 -56 112 112">{CUBE}</svg>')
           .replace("__CUBE58__", f'<svg width="58" height="58" viewBox="-56 -56 112 112">{CUBE}</svg>'))
else:
  fx = open(f"{CORE}/fx.js", encoding="utf-8").read()
  fxp = open(f"{CORE}/fx_particles.js", encoding="utf-8").read()
  fxt = open(f"{CORE}/fx_text.js", encoding="utf-8").read()
  ep_html = open("scenes.html", encoding="utf-8").read(); ep_js = open("scenes.js", encoding="utf-8").read()
  tpl = (shell.replace("<!--@SCENES_HTML-->", ep_html).replace("//@PARTICLES", fxp).replace("//@TEXTFX", fxt).replace("//@FX", fx).replace("//@SCENES_JS", ep_js).replace("/*@EP_CSS*/", ep_css)
       .replace("__CUBE56__", f'<svg width="56" height="56" viewBox="-56 -56 112 112">{CUBE}</svg>').replace("__CUBE40__", f'<svg width="40" height="40" viewBox="-56 -56 112 112">{CUBE}</svg>').replace("__CUBEPATH__", CUBE)
       .replace("__ENDSEC__", last_sec).replace("__ENDNEXT__", ENDNEXT_HTML).replace("__T1__", D["series"]["title"]).replace("__T2__", D["series"]["sub"]))
SFXLIST = D.get("sfx", [])
# 锚点：scenes.js 里任何写成 'v07|词|s' 的字符串都算（包括写在数组里的），加上 scenes.html 的 data-at 和音效表
specs = set(re.findall(r"""['"](v\d{2,3}\|[^'"|]+\|[se](?:\|[+-][\d.]+)?)['"]""", ep_js)) | set(re.findall(r'data-(?:at|kf)="(v[^"]+)"', ep_html)) | {x[0] for x in SFXLIST} | {h[0] for h in D.get("heads", []) if h[0].startswith("v")}
CARDS = D.get("cards", []) if DEEP else []
_DICT_LEAK_RE = re.compile(r"""\{\s*['"](?:label|desc|color|text|title|name|t|k|v)['"]\s*:|\[object Object\]""")
_STRICT_STR_KEYS = {"title", "eyebrow", "kicker", "t", "text", "label", "desc", "wl", "bl", "name", "val", "k", "n", "tag", "src"}
def _validate_card_texts(cards):
    errs = []
    def _walk(obj, path):
        if isinstance(obj, str):
            if _DICT_LEAK_RE.search(obj):
                errs.append(f"{path}: 检测到疑似对象/字典源码泄露 -> {obj[:60]!r}")
        elif isinstance(obj, dict):
            for kk, vv in obj.items():
                p2 = f"{path}.{kk}"
                if kk in _STRICT_STR_KEYS and isinstance(vv, (dict, list)):
                    errs.append(f"{p2}: 文本字段必须为字符串，实际为 {type(vv).__name__} -> {str(vv)[:60]}")
                else:
                    _walk(vv, p2)
        elif isinstance(obj, list):
            for idx, item in enumerate(obj):
                _walk(item, f"{path}[{idx}]")
    for c in cards:
        cid = c.get("id", "?")
        _walk(c.get("data") or {}, f"cards[{cid}].data")
    if errs:
        print("卡片文本校验未通过（禁止渲染对象/字典源码）：")
        for e in errs: print("  " + e)
        sys.exit(1)
if CARDS:
    _validate_card_texts(CARDS)
# 电影片头（brand_intro/，render.py final 接到每期开头，3.6s 起 0.5s 溶进第 1 张卡）：深度版每期默认开（不论 layout），"intro": false 关。
# 片头开着时，第 1 张卡的 2.8s 程序化魔方（bleed.brand）和它那组拧动音效就不要了，免得魔方出两遍。
INTRO = bool(DEEP and D.get("intro", False))
if INTRO and CARDS and ((CARDS[0].get("data") or {}).get("bleed") or {}).get("brand"):
    del CARDS[0]["data"]["bleed"]; print("电影片头已开：去掉第 1 张卡的程序化魔方开场")
for c in CARDS:
    for x in [c["at"]] + list(c.get("steps", [])):
        if "|" in x: specs.add(x)
for x in (D.get("fx") or {}).get("hits", []) if DEEP and isinstance(D.get("fx"), dict) else []:
    specs.add(x)
A = {s: anchor(s) for s in sorted(specs)}

# sections (cards)
secs = []; order = []
for k in keys:
    if L[k]["sec"] not in order: order.append(L[k]["sec"])
for i, s in enumerate(order):
    first = next(k for k in keys if L[k]["sec"] == s)
    secs.append({"id": s, "start": 0.0 if i == 0 else tl[first][0]})
for i, s in enumerate(secs):
    s["end"] = secs[i + 1]["start"] if i + 1 < len(secs) else DUR
    s["last"] = i + 1 == len(secs)

def cw(x): return sum(0.55 if c.isascii() else 1 for c in x)
PU = "，、：；？！。"
def wbounds(k, txt):
    """词边界（在 txt 中的字符下标）+ 每个边界对应的词起始时间（相对句首）"""
    out = {}; pos = 0
    for x in words[k]:
        w = PUNCT.sub("", x["w"])
        if not w: continue
        while pos < len(txt) and PUNCT.match(txt[pos]): pos += 1
        if txt[pos:pos + len(w)] != w: break
        out[pos] = x["s"]; pos += len(w)
    return out
def split2(txt, wb):
    if cw(txt) <= 16: return [txt]
    best = None
    for i in range(1, len(txt)):
        a, b2 = txt[:i], txt[i:]
        if b2[0] in PU: continue
        if txt[i - 1] in PU: cost = 0
        elif i in wb and txt[i - 1] not in PU: cost = 6
        else: continue
        m = max(cw(a), cw(b2)); c = m + cost
        if best is None or c < best[0]: best = (c, i)
    if best is None:
        h = (len(txt) + 1) // 2; return [txt[:h], txt[h:]]
    return [txt[:best[1]], txt[best[1]:]]
subs = []
for k in keys:
    full = L[k]["sub"].rstrip("。"); wb = wbounds(k, full)
    import difflib
    tts_full = L[k].get("tts", full); ws_k = words[k]
    def stime(i):   # 字幕下标 → tts 字 → 词级时间（difflib 对齐，数字读法也能对上）
        a_ = PUNCT.sub("", full[:i]); A_ = PUNCT.sub("", full); B_ = "".join(PUNCT.sub("", x["w"]) for x in ws_k)
        sm = difflib.SequenceMatcher(None, A_, B_, autojunk=False); j = None
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if i1 <= len(a_) < i2 or (i1 == i2 == len(a_)):
                j = j1 + (len(a_) - i1 if tag == "equal" else 0); break
        if j is None: j = len(B_)
        # v2.2：edge-tts 的词是多字的，按字展开（字在词内按时长均分）
        ct = []
        for x in ws_k:
            w_ = PUNCT.sub("", x["w"])
            for m_ in range(len(w_)): ct.append(x["s"] + (x["e"] - x["s"]) * m_ / max(1, len(w_)))
        j = min(j, len(ct) - 1); return round(tl[k][0] + ct[j], 3)
    scr = L[k].get("screens")
    _obs_hi_words = [str(w) for w in (L[k].get("hi") or []) if w]
    if scr:   # 手动分屏：["行1|行2", ...]，拼起来必须等于字幕原文（去掉句末句号）
        assert "".join(x.replace("|", "") for x in scr).rstrip("。") == full, (k, scr)
        cuts = []; pos = 0
        for x in scr[:-1]: pos += len(x.replace("|", "")); cuts.append(pos)
    elif OBSERVATORY or COLLAGE or CINEMAG_ENGINE:
        # Observatory Track v1：4~8 字意群拆分（标点优先 + 语音气口 + 保护词/数字不腰斩）
        _obs_pauses = {}
        _ppos = 0; _prev_e = None
        for _wx in ws_k:
            _ww = PUNCT.sub("", _wx["w"])
            if not _ww: continue
            while _ppos < len(full) and PUNCT.match(full[_ppos]): _ppos += 1
            if full[_ppos:_ppos + len(_ww)] != _ww: break
            if _prev_e is not None and (_wx["s"] - _prev_e) >= 0.020:
                _obs_pauses[_ppos] = _wx["s"] - _prev_e
            _prev_e = _wx["e"]; _ppos += len(_ww)
        _obs_no_cut = set()
        for _hw in _obs_hi_words:
            _st = 0
            while True:
                _ix = full.find(_hw, _st)
                if _ix < 0: break
                for _ci in range(_ix + 1, _ix + len(_hw)): _obs_no_cut.add(_ci)
                _st = _ix + 1
        _obs_num_re = re.compile(r"(?:[<>≤≥+-]?\d+(?:\.\d+)?(?:万亿|亿|万|%|倍|年|成|个)?|[零一二两三四五六七八九十百千万亿点]{2,}(?:万亿|亿|万|年|成|个|倍|组)?)")
        for _nm in _obs_num_re.finditer(full):
            for _ci in range(_nm.start() + 1, _nm.end()): _obs_no_cut.add(_ci)
        _obs_cw_re = re.compile(
            r"(?:倒查税|出让金|一层层|现金流|评论区|严征管|加起来|另一边|多收|真能|补上|大坑|高盛|团队|拆解|税收|社保|补缴|正好|时间|拉回|土地|大幅|缩水|广义|财政|缺口|已经|超过|卖地|收入|地方|支出|刚性|基层|压力|只能|顺着|征管|链条|往下|传导|尖锐|警告|这里|凭空|出来|脉冲|直接|抽走|实体|企业|一边|账面|短期|民企|信心|投资|意愿|收缩|测算|经济|增长|边际|拖累|甚至|地产|下行|这份|报告|核心|数字|一起|逻辑|非常|清楚|不到|代价|放大|存量|挖潜|考验|长期|税基|经营|预期|这轮|税费|合规|收紧|所在|行业|体感|如何|选项|聊聊|国家|政策|市场|风险|成本|利润|资金|现金|债务|银行|利率|汇率|出口|消费|通胀|就业|改革|机制|结构|周期|数据|指标|规模|比例|增速|趋势|冲击|影响|机会|格局|变局|破局|中国|全球|美国|欧洲|日本|政府|公司|老板|员工|工资)"
        )
        for _cm in _obs_cw_re.finditer(full):
            for _ci in range(_cm.start() + 1, _cm.end()): _obs_no_cut.add(_ci)
        _obs_no_start = set("的了着过吗呢吧啊呀们个亿万元年月日率性度化感力账坑区者人上下内外里")
        _obs_pref_start = set("但可而却就也都把被给对从向往为跟和与或再还又才并正已在是")
        cuts = []
        def rec_obs(a, b):
            seg = full[a:b]
            clean = seg.strip(PU + " ")
            if cw(clean) <= 8.5: return
            cand = [a + j + 1 for j, ch in enumerate(seg[:-1]) if ch in PU and a + j + 1 < b]
            if cand:
                mid = a + len(seg) / 2
                i = min(cand, key=lambda j: abs(j - mid))
                cuts.append(i); rec_obs(a, i); rec_obs(i, b); return
            mid = a + len(seg) / 2
            best = None
            for i in range(a + 2, b - 1):
                l_s, r_s = full[a:i].strip(PU + " "), full[i:b].strip(PU + " ")
                if cw(l_s) < 2.0 or cw(r_s) < 2.0: continue
                if i in _obs_no_cut or full[i] in _obs_no_start: continue
                sc = abs(cw(l_s) - cw(r_s)) * 1.2 + abs(i - mid) * 0.4
                if i in _obs_pauses: sc -= min(4.0, _obs_pauses[i] * 40.0)
                if full[i] in _obs_pref_start: sc -= 1.5
                if full[i - 1] in ("的", "了", "着", "过"): sc -= 1.2
                if best is None or sc < best[0]: best = (sc, i)
            if best is not None:
                i = best[1]
                cuts.append(i); rec_obs(a, i); rec_obs(i, b); return
            if cw(clean) <= 10.5: return
            m_i = a + len(seg) // 2
            if a < m_i < b:
                cuts.append(m_i); rec_obs(a, m_i); rec_obs(m_i, b)
        rec_obs(0, len(full)); cuts = sorted(set(cuts))
    else:
        cuts = []
        def rec(a, b):
            seg = full[a:b]
            if cw(seg) <= 30 and not (L[k].get("split2") and a == 0 and b == len(full)): return
            cand = [a + j + 1 for j, ch in enumerate(seg[:-1]) if ch in PU]
            if not cand: return
            mid = a + len(seg) / 2; i = min(cand, key=lambda j: abs(j - mid)); cuts.append(i); rec(a, i); rec(i, b)
        rec(0, len(full)); cuts.sort()
    bnd = [0] + cuts + [len(full)]; ts = [tl[k][0]] + [stime(i) for i in cuts] + [tl[k][1]]
    chunks = [(full[bnd[j]:bnd[j+1]], bnd[j], ts[j], (ts[j+1] - 0.1) if j + 1 < len(bnd) - 1 else ts[j+1]) for j in range(len(bnd) - 1)]
    manual = [x.rstrip("。") for x in scr] if scr else None
    for txt, off, s, e in chunks:
        if OBSERVATORY or COLLAGE or CINEMAG_ENGINE:
            clean_txt = txt.strip("，、：；？！。 ")
            if not clean_txt: continue
            ln = [clean_txt]
            w = max(1.0, cw(clean_txt))
            item = {"s": s, "e": e, "lines": ln, "fs": min(52, int(860 / w))}
            # 标记 1-2 个核心关键词（优先显式 hi，其次数字/百分比/单位，再其次核心财经词）
            hi_mask = [False] * len(clean_txt)
            hi_hits = 0
            for hw in _obs_hi_words:
                idx_h = clean_txt.find(hw)
                if idx_h >= 0 and hi_hits < 2:
                    for c_i in range(idx_h, idx_h + len(hw)): hi_mask[c_i] = True
                    hi_hits += 1
            if hi_hits < 2:
                for m_num in re.finditer(r"(?:[<>≤≥+-]?\d+(?:\.\d+)?(?:万亿|亿|万|%|倍|年|成|个)?)", clean_txt):
                    if hi_hits >= 2: break
                    if not any(hi_mask[m_num.start():m_num.end()]):
                        for c_i in range(m_num.start(), m_num.end()): hi_mask[c_i] = True
                        hi_hits += 1
            if hi_hits == 0:
                _auto_kw = re.search(r"(高盛|财政|缺口|倒查税|查税|社保|税收|民企|现金流|信心|地产|拖累|土地|国库|成本|预期|破局)", clean_txt)
                if _auto_kw:
                    for c_i in range(_auto_kw.start(), _auto_kw.end()): hi_mask[c_i] = True
            lead_trim = txt.find(clean_txt)
            base_off = off + (lead_trim if lead_trim >= 0 else 0)
            row = []
            # 按 hi_mask 边界先分段，再在同色段内分词，彻底杜绝高亮溢出到非关键词字符
            _ri = 0
            while _ri < len(clean_txt):
                _flag = hi_mask[_ri]
                _rj = _ri + 1
                while _rj < len(clean_txt) and hi_mask[_rj] == _flag:
                    _rj += 1
                _sub_run = clean_txt[_ri:_rj]
                _is_kw = 1 if _flag else 0
                for m_ in re.finditer(r"[A-Za-z0-9.%+-]+|[一-龥]{1,2}|[^A-Za-z0-9一-龥]", _sub_run):
                    _a0 = _ri + m_.start(); _a1 = _ri + m_.end()
                    ts0 = max(s, min(e - 0.04, stime(base_off + _a0)))
                    ts1 = max(ts0 + 0.06, min(e, stime(base_off + _a1)))
                    row.append([m_.group(0), round(ts0, 3), round(ts1, 3), _is_kw])
                _ri = _rj
            item["wl"] = [row]
            subs.append(item)
            continue
        wb2 = {p - off: v for p, v in wb.items() if p - off > 0}
        br = L[k].get("br")   # 可选：手动指定字幕换行处（只影响显示，不改文字）
        if manual: ln = [x for x in manual[[c[1] for c in chunks].index(off)].split("|") if x]
        else: ln = [txt[:txt.index(br) + len(br)], txt[txt.index(br) + len(br):]] if br and br in txt else split2(txt, wb2)
        w = max(cw(x) for x in ln)
        item = {"s": s, "e": e, "lines": ln, "fs": min(52, int(840 / w))}
        if D.get("karaoke") or D.get("layout") in ("v9", "v10", "v12", "anim_v1", "anim_v2", "dossier_v1", "cine3d_v1", "collage_v1", "cinemag_v1", "truestory_v1", "cine3d_v2"):
            wl = []; cur_p = off
            for line_s in ln:
                row = []
                for m_ in re.finditer(r"[A-Za-z0-9.%+-]+|[一-龥]{1,2}|[^A-Za-z0-9一-龥]", line_s):
                    ts0 = max(s, min(e - 0.04, stime(cur_p + m_.start())))
                    ts1 = max(ts0 + 0.06, min(e, stime(cur_p + m_.end())))
                    row.append([m_.group(0), round(ts0, 3), round(ts1, 3)])
                wl.append(row); cur_p += len(line_s)
            item["wl"] = wl
        subs.append(item)
for s in subs: print("SUB", s["fs"], " / ".join(s["lines"]))

# ---------- sfx（v2.2：采样音效库 + 自合成；v9：autoSfx 按卡片和动效锚点自动排点） ----------
V9 = D.get("layout") in ("v9", "v10", "v12", "anim_v1", "anim_v2")
AUTO_SFX = bool(D.get("autoSfx", V9)) and not DOSSIER and not OBSERVATORY and not CINE3D and not COLLAGE and not CINEMAG_ENGINE
SFXLIB = D.get("sfxlib", {})
# 真实金属音效（2026-11-28）：深度版自动音效默认用 Flowith 镜头原声里剪的金属声，替换程序合成的那几种；lines.json 的 sfxlib 同名项优先
if DEEP and AUTO_SFX and D.get("metalSfx", True):
    _mm = json.load(open(os.path.join(CORE, "assets", "sfx_metal", "manifest.json"), encoding="utf-8"))["items"]
    SFXLIB = {**{k: dict(v, file=os.path.join(CORE, "assets", "sfx_metal", v["file"])) for k, v in _mm.items()}, **SFXLIB}
sfx = [{"t": round(A[at] + float(off), 3), "kind": kind} for at, kind, off in SFXLIST]
if DEEP and AUTO_SFX and not REGRESS:
    _prio = {"thud": 5, "stamp": 4, "chime": 3, "riser": 2, "swoosh": 1}
    _auto = []
    for _i, _c in enumerate(CARDS):
        _at = _c["at"]; _t0 = 0.0 if _i == 0 else (A[_at] - 0.15 if "|" in _at else tl[_at][0] - 0.3)
        _ct = _c["type"]; _cd = _c.get("data", {})
        if _ct in ("hook", "punch", "myth"):
            _auto.append({"t": round(max(0.02, _t0 + 0.03), 3), "kind": "thud"})
        elif _ct == "fxtext":
            if _t0 > 0.45: _auto.append({"t": round(_t0 - 0.42, 3), "kind": "riser"})
            _auto.append({"t": round(_t0 + 0.04, 3), "kind": "thud"})
        elif _ct in ("bignum", "duo", "social"):
            _auto.append({"t": round(max(0.02, _t0 + 0.05), 3), "kind": "chime"})
        elif _ct in ("ticker", "metaphor", "actors"):
            _auto.append({"t": round(max(0.02, _t0 - 0.04), 3), "kind": "swoosh"})
            _sts_v = [round(A[x] - 0.1, 3) for x in _c.get("steps", [])]
            for _j, _st in enumerate(_sts_v[:3]):
                _auto.append({"t": round(_st + 0.04, 3), "kind": "thud" if (_ct == "ticker" and _j == 0) else "chime"})
        elif _i > 0:
            _auto.append({"t": round(max(0.02, _t0 - 0.04), 3), "kind": "swoosh"})
        _sts = [round(A[x] - 0.1, 3) for x in _c.get("steps", [])]
        if _ct == "check":
            for _st in _sts: _auto.append({"t": round(_st + 0.06, 3), "kind": "chime"})
        elif _ct == "hook":
            for _st in _sts[:2]: _auto.append({"t": round(_st + 0.02, 3), "kind": "thud"})
        elif (_cd.get("stamp") or _cd.get("sticker")) and _sts:
            _auto.append({"t": round(_sts[-1] + 0.04, 3), "kind": "stamp"})
    _auto.sort(key=lambda x: (x["t"], -_prio.get(x["kind"], 0)))
    _kept = list(sfx)
    # 专属 3D 魔方片头（brand）自带 2.8s 节奏音效组（不受 0.40s 节流限制，精准卡在聚拢锁死 + 三连快拧 + 粒子散开）
    if CARDS and (CARDS[0].get("data") or {}).get("bleed", {}).get("brand"):
        _kept += [
            {"t": 0.02, "kind": "riser_fast"},
            {"t": 0.45, "kind": "cube_lock"},
            {"t": 0.62, "kind": "cube_click1"},
            {"t": 1.02, "kind": "cube_click2"},
            {"t": 1.42, "kind": "cube_click3"},
            {"t": 2.00, "kind": "spark_out"},
        ]
    for _e in _auto:
        if all(abs(_e["t"] - _k["t"]) >= 0.40 for _k in _kept):
            _kept.append(_e)
    sfx = _kept
elif DOSSIER and D.get("autoSfx", True) and not REGRESS:
    _dauto = []
    for _i, _c in enumerate(CARDS):
        _at = _c["at"]; _t0 = 0.0 if _i == 0 else (A[_at] - 0.15 if "|" in _at else tl[_at][0] - 0.3)
        _ct = _c["type"]; _sts = [round(A[x] - 0.1, 3) for x in _c.get("steps", [])]
        if _ct == "dossier_cover":
            _dauto.append({"t": round(max(0.04, _t0 + 0.05), 3), "kind": "camera_push"})
        elif _ct == "dossier_doc":
            _dauto.append({"t": round(_sts[0] if _sts else _t0 + 1.0, 3), "kind": "doc_slide"})
        elif _ct == "dossier_ruler":
            if _sts: _dauto.append({"t": round(_sts[0], 3), "kind": "ruler_tick"})
            if len(_sts) >= 2: _dauto.append({"t": round(_sts[1], 3), "kind": "ruler_tick"})
            if len(_sts) >= 3: _dauto.append({"t": round(_sts[2], 3), "kind": "rumble"})
        elif _ct == "dossier_profile":
            _dauto.append({"t": round(_t0 + 0.15, 3), "kind": "curve_draw"})
            _dauto.append({"t": round(_sts[0] if _sts else _t0 + 1.4, 3), "kind": "sub_drop"})
        elif _ct == "dossier_footage":
            _dauto.append({"t": round(max(0.05, _t0 + 0.04), 3), "kind": "camera_push"})
        elif _ct == "dossier_ledger":
            pass   # 统计数字幕（break）主动留白，不加音效
        elif _ct == "dossier_close":
            _dauto.append({"t": round(_t0 + 0.18, 3), "kind": "ruler_tick"})
            if _sts: _dauto.append({"t": round(_sts[-1], 3), "kind": "sub_drop"})
        elif _ct == "dossier_sankey":
            _dauto.append({"t": round(_t0 + 0.15, 3), "kind": "curve_draw"})
            if _sts: _dauto.append({"t": round(_sts[0], 3), "kind": "ruler_tick"})
        elif _ct == "dossier_tilemap":
            _dauto.append({"t": round(_sts[0] if _sts else _t0 + 0.35, 3), "kind": "ruler_tick"})
        elif _ct == "dossier_iceberg":
            _dauto.append({"t": round(_t0 + 0.15, 3), "kind": "curve_draw"})
            if _sts: _dauto.append({"t": round(_sts[0], 3), "kind": "sub_drop"})
        elif _ct == "dossier_actors":
            _dauto.append({"t": round(_sts[0] if _sts else _t0 + 0.25, 3), "kind": "ruler_tick"})
            if len(_sts) >= 2: _dauto.append({"t": round(_sts[1], 3), "kind": "curve_draw"})
    _dauto.sort(key=lambda x: x["t"])
    _kept = list(sfx)
    for _e in _dauto:
        if all(abs(_e["t"] - _k["t"]) >= 0.45 for _k in _kept):
            _kept.append(_e)
    sfx = _kept
elif OBSERVATORY and D.get("autoSfx", True) and not REGRESS:
    _oauto = []
    for _i, _c in enumerate(CARDS):
        _at = _c["at"]; _t0 = 0.0 if _i == 0 else (A[_at] - 0.15 if "|" in _at else tl[_at][0] - 0.3)
        _ct = _c["type"]; _sts = [round(A[x] - 0.1, 3) for x in _c.get("steps", [])]
        if _ct == "obs_stream":
            _oauto.append({"t": round(max(0.04, _t0 + 0.05), 3), "kind": "particle_whoosh"})
        elif _ct == "obs_curve":
            _oauto.append({"t": round(_t0 + 0.12, 3), "kind": "polar_swell"})
            if _sts: _oauto.append({"t": round(_sts[-1], 3), "kind": "optical_ping"})
        elif _ct == "obs_array":
            _oauto.append({"t": round(_t0 + 0.18, 3), "kind": "optical_ping"})
            if len(_sts) >= 2: _oauto.append({"t": round(_sts[1], 3), "kind": "optical_ping"})
        elif _ct == "obs_wireframe":
            _oauto.append({"t": round(_sts[0] if _sts else _t0 + 0.35, 3), "kind": "data_tick"})
        elif _ct == "obs_split":
            _oauto.append({"t": round(_t0 + 0.15, 3), "kind": "polar_swell"})
        elif _ct == "obs_cascade":
            for _st in _sts[:3]:
                _oauto.append({"t": round(_st, 3), "kind": "data_tick"})
        elif _ct == "obs_ledger":
            pass   # 关键数据矩阵主动静音留白，不加音效
        elif _ct == "obs_close":
            _oauto.append({"t": round(_t0 + 0.15, 3), "kind": "polar_swell"})
    _oauto.sort(key=lambda x: x["t"])
    _kept = list(sfx)
    for _e in _oauto:
        if all(abs(_e["t"] - _k["t"]) >= 0.45 for _k in _kept):
            _kept.append(_e)
    sfx = _kept
elif CINE3D and D.get("autoSfx", True) and not REGRESS:
    _cauto = []
    for _i, _c in enumerate(CARDS):
        _at = _c["at"]; _t0 = 0.0 if _i == 0 else (A[_at] - 0.15 if "|" in _at else tl[_at][0] - 0.3)
        _ct = _c["type"]; _sts = [round(A[x] - 0.1, 3) for x in _c.get("steps", [])]
        if _ct == "cine3d_swiss_hook":
            _cauto.append({"t": round(max(0.04, _t0 + 0.06), 3), "kind": "grain_gather"})
            _sl_t = _sts[0] if _sts else round(_t0 + 0.90, 3)
            _cauto.append({"t": round(_sl_t, 3), "kind": "metal_slash"})
            _cauto.append({"t": round(_sl_t + 0.10, 3), "kind": "sub_drop"})
        elif _ct == "cine3d_explode":
            if _sts:
                for _st in _sts[:4]:
                    _cauto.append({"t": round(_st, 3), "kind": "mech_lift"})
            else:
                _cauto.append({"t": round(_t0 + 0.30, 3), "kind": "mech_lift"})
        elif _ct == "cine3d_glass_bars":
            _cauto.append({"t": round(_t0 + 0.24, 3), "kind": "bar_step"})
            _cauto.append({"t": round(_t0 + 0.52, 3), "kind": "bar_step"})
            _cauto.append({"t": round(_t0 + 0.80, 3), "kind": "bar_step"})
            _cauto.append({"t": round(_sts[-1] if _sts else _t0 + 1.45, 3), "kind": "glass_ping"})
        elif _ct == "cine3d_evidence_bay":
            _cauto.append({"t": round(_t0 + 0.14, 3), "kind": "glass_ping"})
            if _sts:
                _cauto.append({"t": round(_sts[0], 3), "kind": "doc_slide"})
        elif _ct == "cine3d_orbit_nodes":
            _cauto.append({"t": round(_sts[0] if _sts else _t0 + 0.22, 3), "kind": "glass_ping"})
            if len(_sts) >= 2:
                _cauto.append({"t": round(_sts[1], 3), "kind": "bar_step"})
        elif _ct == "cine3d_finale":
            _cauto.append({"t": round(_t0 + 0.10, 3), "kind": "sub_drop"})
    _cauto.sort(key=lambda x: x["t"])
    _kept = list(sfx)
    for _e in _cauto:
        if all(abs(_e["t"] - _k["t"]) >= 0.22 or _e["kind"] != _k["kind"] for _k in _kept):
            _kept.append(_e)
    sfx = _kept
elif COLLAGE and D.get("autoSfx", True) and not REGRESS:
    _col_auto = []
    for _i, _c in enumerate(CARDS):
        _at = _c["at"]; _t0 = 0.0 if _i == 0 else (A[_at] - 0.15 if "|" in _at else tl[_at][0] - 0.3)
        _ct = _c["type"]; _sts = [round(A[x] - 0.1, 3) for x in _c.get("steps", [])]
        if _ct == "collage_cover":
            _col_auto.append({"t": round(max(0.04, _t0 + 0.04), 3), "kind": "paper_tear"})
            _col_auto.append({"t": round(max(0.28, _t0 + 0.30), 3), "kind": "stamp_thump"})
        elif _ct == "collage_clipping":
            _col_auto.append({"t": round(_t0 + 0.08, 3), "kind": "paper_flip"})
            _col_auto.append({"t": round(_sts[0] if _sts else _t0 + 0.65, 3), "kind": "marker_stroke"})
        elif _ct == "collage_steps":
            _col_auto.append({"t": round(_t0 + 0.06, 3), "kind": "note_pop"})
            for _st in _sts[:2]:
                _col_auto.append({"t": round(_st, 3), "kind": "note_pop"})
        elif _ct == "collage_split":
            _col_auto.append({"t": round(_t0 + 0.08, 3), "kind": "paper_tear"})
            if _sts: _col_auto.append({"t": round(_sts[0], 3), "kind": "marker_stroke"})
        elif _ct == "collage_chart":
            _col_auto.append({"t": round(_t0 + 0.08, 3), "kind": "tape_stick"})
            if _sts: _col_auto.append({"t": round(_sts[0], 3), "kind": "marker_stroke"})
        elif _ct == "collage_cutout":
            _col_auto.append({"t": round(_t0 + 0.08, 3), "kind": "tape_stick"})
            if _sts: _col_auto.append({"t": round(_sts[0], 3), "kind": "note_pop"})
        elif _ct == "collage_ledger":
            pass   # 账本矩阵（break）主动静音留白，不加音效
        elif _ct == "collage_close":
            _col_auto.append({"t": round(_t0 + 0.10, 3), "kind": "paper_flip"})
            if _sts: _col_auto.append({"t": round(_sts[-1], 3), "kind": "stamp_thump"})
        elif _ct in ("collage_sankey", "collage_tilemap", "collage_iceberg"):
            _col_auto.append({"t": round(_t0 + 0.08, 3), "kind": "paper_flip"})
            if _sts: _col_auto.append({"t": round(_sts[0], 3), "kind": "tape_stick"})
    _col_auto.sort(key=lambda x: x["t"])
    _kept = list(sfx)
    for _e in _col_auto:
        if all(abs(_e["t"] - _k["t"]) >= 0.40 for _k in _kept):
            _kept.append(_e)
    sfx = _kept
elif CINEMAG_ENGINE and D.get("autoSfx", True) and not REGRESS:
    _cm_auto = []
    for _i, _c in enumerate(CARDS):
        _at = _c["at"]; _t0 = 0.0 if _i == 0 else (A[_at] - 0.15 if "|" in _at else tl[_at][0] - 0.3)
        _ct = _c["type"]; _sts = [round(A[x] - 0.1, 3) for x in _c.get("steps", [])]
        if _ct == "cinemag_mask":
            _cm_auto.append({"t": round(max(0.04, _t0 + 0.05), 3), "kind": "camera_push"})
            if _sts: _cm_auto.append({"t": round(_sts[0], 3), "kind": "sub_drop"})
        elif _ct == "cinemag_spotlight":
            _cm_auto.append({"t": round(_t0 + 0.08, 3), "kind": "camera_push"})
            if _sts: _cm_auto.append({"t": round(_sts[0], 3), "kind": "glass_ping"})
        elif _ct == "cinemag_parallax":
            _cm_auto.append({"t": round(_t0 + 0.08, 3), "kind": "doc_slide"})
            if _sts: _cm_auto.append({"t": round(_sts[0], 3), "kind": "ruler_tick"})
        elif _ct == "cinemag_flash":
            _cm_auto.append({"t": round(_t0 + 0.05, 3), "kind": "ruler_tick"})
            for _st in _sts[:2]:
                _cm_auto.append({"t": round(_st, 3), "kind": "ruler_tick"})
            if len(_sts) >= 2: _cm_auto.append({"t": round(_sts[-1] + 0.12, 3), "kind": "sub_drop"})
        elif _ct == "cinemag_split":
            _cm_auto.append({"t": round(_t0 + 0.08, 3), "kind": "doc_slide"})
            if _sts: _cm_auto.append({"t": round(_sts[0], 3), "kind": "glass_ping"})
        elif _ct == "cinemag_quote":
            _cm_auto.append({"t": round(_t0 + 0.10, 3), "kind": "camera_push"})
            if _sts: _cm_auto.append({"t": round(_sts[-1], 3), "kind": "sub_drop"})
        elif _ct == "truestory_doc_zoom":
            _rdelay = float((_c.get("data") or {}).get("reveal_delay", 0.8))
            _cm_auto.append({"t": round(max(0.04, _t0 + 0.05), 3), "kind": "doc_slide"})
            _cm_auto.append({"t": round(_t0 + max(0.25, _rdelay), 3), "kind": "camera_push"})
            if _sts: _cm_auto.append({"t": round(_sts[-1], 3), "kind": "glass_ping"})
        elif _ct == "truestory_callout":
            _cm_auto.append({"t": round(_t0 + 0.08, 3), "kind": "doc_slide"})
            if _sts: _cm_auto.append({"t": round(_sts[0], 3), "kind": "ruler_tick"})
        elif _ct == "truestory_contrast":
            _cm_auto.append({"t": round(_t0 + 0.08, 3), "kind": "doc_slide"})
            if _sts: _cm_auto.append({"t": round(_sts[0], 3), "kind": "glass_ping"})
        elif _ct == "truestory_close":
            _cm_auto.append({"t": round(_t0 + 0.10, 3), "kind": "camera_push"})
            if _sts: _cm_auto.append({"t": round(_sts[-1], 3), "kind": "sub_drop"})
    _cm_auto.sort(key=lambda x: x["t"])
    _kept = list(sfx)
    for _e in _cm_auto:
        if all(abs(_e["t"] - _k["t"]) >= 0.40 for _k in _kept):
            _kept.append(_e)
    sfx = _kept
sfx.sort(key=lambda x: x["t"])
# 章节转场（v12.3 起默认关闭，只保留 4.1s 电影开场片头；需要时在 lines.json 显式写 "chapterTrans": true 开启）
TRANS = []
if DEEP and D.get("chapterTrans", False):
    _tlib = json.load(open(os.path.join(CORE, "assets", "trans", "manifest.json"), encoding="utf-8"))["items"]
    _h = int(hashlib.sha1(os.path.basename(os.getcwd()).encode()).hexdigest(), 16)
    _bs = []   # 章节交界；两次转场至少隔 25s（短片不至于每段都转），最多 5 处
    for s_ in secs[1:]:
        if 8 < s_["start"] < DUR - 5 and (not _bs or s_["start"] - _bs[-1] >= 25) and len(_bs) < 5: _bs.append(s_["start"])
    for _i, _t in enumerate(_bs):
        _it = _tlib[(_h + _i) % len(_tlib)]
        TRANS.append({"t": round(_t, 3), "id": _it["id"], "peak": _it["peak"], "len": _it["len"], "lvl": _it.get("lvl", -3)})
    sfx = [e for e in sfx if all(abs(e["t"] - tr["t"]) > 0.6 for tr in TRANS)]
if not AUTO_SFX and not DOSSIER and not OBSERVATORY and not CINE3D and not COLLAGE and not CINEMAG_ENGINE:
    assert len(sfx) <= 20, (len(sfx), sfx)
# ---------- audio ----------
os.makedirs("build", exist_ok=True)
def load(path, sec=4.0):
    if REGRESS:
        return np.zeros(int(sec * SR), np.float32)
    if not path or not os.path.exists(path):
        if path: MISSING.append(path); print("!! 缺音频，用静音占位：", path); return np.zeros(int(sec * SR), np.float32)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()
N = int(DUR * SR)
vo = np.zeros(N, np.float32)
for k in keys:
    a = load(f"vo/{k}.mp3", L[k]["dur"]); i = int(tl[k][0] * SR); vo[i:i + len(a)] += a[:N - i]

# 人声后期（深度 v3，voice.v>=3 或 lines.json "voPolish": true）：贴近「近讲口播」的听感——
# 切掉轰隆的低频、压一点浑浊的中低频、提亮齿音以下的清晰度、轻压缩让轻声字不丢，最后去一点齿音。只动人声，不动配乐。
if not REGRESS and D.get("voPolish", int((D.get("voice") or {}).get("v", 0)) >= 3) and np.abs(vo).max() > 0:
    _raw = (np.clip(vo, -1, 1)).astype(np.float32).tobytes()
    _af = ("highpass=f=80,equalizer=f=250:t=q:w=1.0:g=-2,equalizer=f=3600:t=q:w=1.1:g=2.5,equalizer=f=9000:t=q:w=0.9:g=1.5,"
           "acompressor=threshold=-24dB:ratio=3:attack=6:release=130:makeup=2.5,deesser=i=0.35")
    _p = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", _af, "-f", "f32le", "-"], input=_raw, capture_output=True)
    if _p.returncode == 0 and len(_p.stdout) >= len(_raw) - 4 * SR:
        _y = np.frombuffer(_p.stdout, np.float32); vo = np.zeros(N, np.float32); vo[:min(N, len(_y))] = _y[:N]
    else: print("提示： 人声后期没做成，用原始人声：", (_p.stderr or b"")[-200:].decode("utf-8", "ignore"))

def pad(sec):
    """深度版默认配乐：程序合成的低调和声垫底（无旋律起伏、不卡拍），确定性、无版权问题。lines.json "bgm": {"synth": "pad"}"""
    n = int(sec * SR); tt = np.arange(n, dtype=np.float64) / SR; out = np.zeros(n)
    prog = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [55, 59, 62, 67]]   # Am F C G，每个 8 秒
    seg = 8.0
    for i in range(int(sec // seg) + 1):
        a0 = int(i * seg * SR); a1 = min(n, int((i + 1) * seg * SR + 2.5 * SR))
        if a0 >= n: break
        t_ = tt[a0:a1] - i * seg; env = np.clip(t_ / 2.5, 0, 1) * np.clip((seg + 2.5 - t_) / 2.5, 0, 1)
        for m in prog[i % 4]:
            f = 440 * 2 ** ((m - 69 - 12) / 12)
            for det in (-0.12, 0.0, 0.11):
                out[a0:a1] += np.sin(2 * np.pi * (f + det) * t_ + m) * env * 0.08
    k = int(SR * 0.004); out = np.convolve(out, np.ones(k) / k, "same")   # 柔化
    return out.astype(np.float32)
def pulse(sec):
    """深度 v9 律动配乐：在温暖 Am-F-C-G 和声垫底上加入克制的 100 BPM 低频脉冲 + 三段能量包络，确定性、无版权。"""
    base = pad(sec).astype(np.float64)
    n = len(base); tt = np.arange(n, dtype=np.float64) / SR
    bpm = 100.0; beat = 60.0 / bpm
    roots = [45, 41, 36, 43]  # A2, F2, C2, G2 (低音根音，避开人声核心中频)
    sub = np.zeros(n, dtype=np.float64)
    nb = int(sec // beat) + 1
    for i in range(nb):
        t0 = i * beat; a0 = int(t0 * SR); a1 = min(n, int((t0 + beat * 0.85) * SR))
        if a1 <= a0: break
        t_ = np.arange(a1 - a0, dtype=np.float64) / SR
        midi = roots[int(t0 // 8.0) % 4]
        f = 440.0 * 2 ** ((midi - 69) / 12)
        accent = 1.0 if i % 4 == 0 else (0.68 if i % 2 == 0 else 0.42)
        env = (1 - np.exp(-t_ * 55)) * np.exp(-t_ * 6.5) * accent
        sub[a0:a1] += (np.sin(2 * np.pi * f * t_) * 0.78 + np.sin(2 * np.pi * f * 2 * t_) * 0.14) * env * 0.20
    # 能量包络：前 8 秒开场提气，中段略收，后 20% 微推
    env_sec = np.where(tt < 8.0, 1.18 - 0.18 * (tt / 8.0), np.where(tt > sec * 0.78, 1.0 + 0.18 * ((tt - sec * 0.78) / max(1.0, sec * 0.22)), 0.96))
    return ((base * 0.82 + sub) * env_sec).astype(np.float32)
_bgm_cfg = D.get("bgm")
voiced = np.abs(vo) > 1e-4
speech = np.convolve(voiced.astype(np.float32), np.ones(int(.2 * SR)) / (.2 * SR), "same") > .05
def wrms(x, mask):
    w = int(.1 * SR); n = len(x) // w
    xs = x[:n * w].reshape(n, w); ms = mask[:n * w].reshape(n, w).mean(1) > .5
    return 20 * np.log10(np.sqrt((xs[ms] ** 2).mean()) + 1e-9)

_dossier_aud = None
_obs_aud = None
_collage_aud = None
if DOSSIER:
    sys.path.insert(0, CORE); import dossier_audio as _dossier_aud
    if REGRESS or _bgm_cfg is False or (isinstance(_bgm_cfg, dict) and _bgm_cfg.get("synth") in ("none", "", False)):
        bg = np.zeros(N, np.float32); g = 0.0
    else:
        _dcfg = _bgm_cfg if isinstance(_bgm_cfg, dict) else {}
        _card_timings = [{"t0": 0.0 if _i == 0 else (A[_c["at"]] - 0.15 if "|" in _c["at"] else tl[_c["at"]][0] - 0.3), "type": _c["type"]} for _i, _c in enumerate(CARDS)]
        _dsecs = _dcfg.get("sections") or _dossier_aud.build_sections_from_cards(_card_timings, DUR)
        _preset_style = (_DOSSIER_PRESET or {}).get("audio_style", "dark-tension")
        _explicit_synth = _dcfg.get("synth")
        _aud_style = _explicit_synth if (isinstance(_explicit_synth, str) and _explicit_synth.strip() and _explicit_synth.strip() not in ("auto", "preset")) else _preset_style
        _bed = _dossier_aud.compose_dossier_bed(DUR, _dsecs, style=_aud_style, sr=SR, seed=int(_dcfg.get("seed", 1)))
        _, bg = _dossier_aud.duck_and_mix_bed(_bed, vo, speech, sr=SR, depth_db=float(_dcfg.get("depth_db", 12.0)), target_gap_db=float(_dcfg.get("target_gap_db", 15.0)))
        g = 1.0
elif OBSERVATORY:
    sys.path.insert(0, CORE); import observatory_audio as _obs_aud
    if REGRESS or _bgm_cfg is False or (isinstance(_bgm_cfg, dict) and _bgm_cfg.get("synth") in ("none", "", False)):
        bg = np.zeros(N, np.float32); g = 0.0
    else:
        _ocfg = _bgm_cfg if isinstance(_bgm_cfg, dict) else {}
        _card_timings = [{"t0": 0.0 if _i == 0 else (A[_c["at"]] - 0.15 if "|" in _c["at"] else tl[_c["at"]][0] - 0.3), "type": _c["type"]} for _i, _c in enumerate(CARDS)]
        _osecs = _ocfg.get("sections") or _obs_aud.build_sections_from_cards(_card_timings, DUR)
        _bed = _obs_aud.compose_observatory_bed(DUR, _osecs, sr=SR, seed=int(_ocfg.get("seed", 1)))
        _, bg = _obs_aud.duck_and_mix_bed(_bed, vo, speech, sr=SR, depth_db=float(_ocfg.get("depth_db", 12.0)), target_gap_db=float(_ocfg.get("target_gap_db", 15.0)))
        g = 1.0
elif CINE3D:
    sys.path.insert(0, CORE); import dossier_audio as _dossier_aud
    if REGRESS or _bgm_cfg is False or (isinstance(_bgm_cfg, dict) and _bgm_cfg.get("synth") in ("none", "", False)):
        bg = np.zeros(N, np.float32); g = 0.0
    else:
        _ccfg = _bgm_cfg if isinstance(_bgm_cfg, dict) else {}
        _card_timings = [{"t0": 0.0 if _i == 0 else (A[_c["at"]] - 0.15 if "|" in _c["at"] else tl[_c["at"]][0] - 0.3), "type": _c["type"]} for _i, _c in enumerate(CARDS)]
        _csecs = _ccfg.get("sections") or _dossier_aud.build_sections_from_cards(_card_timings, DUR)
        _preset_style = _CINE3D_PRESET_AUDIO.get(_CINE3D_PRESET or "deep_blueprint", "analytical-pulse")
        _explicit_synth = _ccfg.get("synth")
        _aud_style = _explicit_synth if (isinstance(_explicit_synth, str) and _explicit_synth.strip() and _explicit_synth.strip() not in ("auto", "preset")) else _preset_style
        _bed = _dossier_aud.compose_dossier_bed(DUR, _csecs, style=_aud_style, sr=SR, seed=int(_ccfg.get("seed", 1)))
        _, bg = _dossier_aud.duck_and_mix_bed(_bed, vo, speech, sr=SR, depth_db=float(_ccfg.get("depth_db", 12.0)), target_gap_db=float(_ccfg.get("target_gap_db", 15.0)))
        g = 1.0
elif COLLAGE:
    sys.path.insert(0, CORE); import collage_audio as _collage_aud
    if REGRESS or _bgm_cfg is False or (isinstance(_bgm_cfg, dict) and _bgm_cfg.get("synth") in ("none", "", False)):
        bg = np.zeros(N, np.float32); g = 0.0
    else:
        _kcfg = _bgm_cfg if isinstance(_bgm_cfg, dict) else {}
        _card_timings = [{"t0": 0.0 if _i == 0 else (A[_c["at"]] - 0.15 if "|" in _c["at"] else tl[_c["at"]][0] - 0.3), "type": _c["type"]} for _i, _c in enumerate(CARDS)]
        _ksecs = _kcfg.get("sections") or _collage_aud.build_sections_from_cards(_card_timings, DUR)
        _preset_style = (_COLLAGE_PRESET or {}).get("audio_style", "newsprint-crisp")
        _explicit_synth = _kcfg.get("synth")
        _aud_style = _explicit_synth if (isinstance(_explicit_synth, str) and _explicit_synth.strip() and _explicit_synth.strip() not in ("auto", "preset")) else _preset_style
        _bed = _collage_aud.compose_collage_bed(DUR, _ksecs, style=_aud_style, sr=SR, seed=int(_kcfg.get("seed", 1)))
        _, bg = _collage_aud.duck_and_mix_bed(_bed, vo, speech, sr=SR, depth_db=float(_kcfg.get("depth_db", 12.0)), target_gap_db=float(_kcfg.get("target_gap_db", 15.0)))
        g = 1.0
elif CINEMAG_ENGINE:
    sys.path.insert(0, CORE); import dossier_audio as _dossier_aud
    if REGRESS or _bgm_cfg is False or (isinstance(_bgm_cfg, dict) and _bgm_cfg.get("synth") in ("none", "", False)):
        bg = np.zeros(N, np.float32); g = 0.0
    else:
        _cmcfg = _bgm_cfg if isinstance(_bgm_cfg, dict) else {}
        _card_timings = [{"t0": 0.0 if _i == 0 else (A[_c["at"]] - 0.15 if "|" in _c["at"] else tl[_c["at"]][0] - 0.3), "type": _c["type"]} for _i, _c in enumerate(CARDS)]
        _cmsecs = _cmcfg.get("sections") or _dossier_aud.build_sections_from_cards(_card_timings, DUR)
        _explicit_synth = _cmcfg.get("synth")
        _default_aud_style = "analytical-pulse" if TRUESTORY else "cinematic-drift"
        _aud_style = _explicit_synth if (isinstance(_explicit_synth, str) and _explicit_synth.strip() and _explicit_synth.strip() not in ("auto", "preset")) else _default_aud_style
        _bed = _dossier_aud.compose_dossier_bed(DUR, _cmsecs, style=_aud_style, sr=SR, seed=int(_cmcfg.get("seed", 1)))
        _, bg = _dossier_aud.duck_and_mix_bed(_bed, vo, speech, sr=SR, depth_db=float(_cmcfg.get("depth_db", 12.0)), target_gap_db=float(_cmcfg.get("target_gap_db", 15.0)))
        g = 1.0
else:
    if _bgm_cfg in (None, False) or (isinstance(_bgm_cfg, dict) and _bgm_cfg.get("synth") in ("none", "", False)):
        b = np.zeros(int(DUR * SR), np.float32)
    elif isinstance(_bgm_cfg, dict) and _bgm_cfg.get("synth") in ("pad", "pulse"):
        b = np.zeros(int(DUR * SR), np.float32) if REGRESS else (pulse(DUR + 5) if _bgm_cfg.get("synth") == "pulse" else pad(DUR + 5))
    elif not BGM:
        b = np.zeros(int(DUR * SR), np.float32)
    elif BGM_OFF >= 0:
        b = load(BGM, DUR + BGM_OFF + 5)[int(BGM_OFF * SR):]
    else:   # 片子比曲子的高潮位置还长：曲子从头起播，前面留空（原来负数切片会只剩曲尾几秒）
        b = load(BGM, DUR + 5); b = np.concatenate([np.zeros(int(-BGM_OFF * SR), np.float32), b])
        print(f"注意：bgmSection 早于判断句 {-BGM_OFF:.2f}s，配乐在 {-BGM_OFF:.2f}s 处才进；想要开头就有配乐，换一首更长的曲子或调 bgmSection")
    xf = int(3 * SR)
    while len(b) < N:
        ramp = np.linspace(0, 1, xf, dtype=np.float32)
        b = np.concatenate([b[:-xf], b[-xf:] * (1 - ramp) + b[:xf] * ramp, b[xf:]])
    b = b[:N].copy()
    fi, fo = int(1.5 * SR), int(2.5 * SR)
    b[:fi] *= np.linspace(0, 1, fi); b[-fo:] *= np.linspace(1, 0, fo)
    target = wrms(vo, speech) - float(D.get('bgmUnder', 7.0))
    g = (float(np.clip(10 ** ((target - wrms(b, speech)) / 20), 0.03, 0.8)) if speech.any() else 0.05) if np.abs(b).max() > 0 else 0.0
    bg = b * g
    if REST and BEAT:   # 段落前收一拍：BGM 在 v09 前一拍淡到 0，v09 起点回来
        r1 = tl[REST][0]; r0 = r1 - BEAT["period"]; i0, i1 = int(r0 * SR), int(r1 * SR); fz = int(.06 * SR)
        env = np.ones(N, np.float32); env[i0:i1] = 0.0
        env[i0 - fz:i0] = np.linspace(1, 0, fz); env[i1:i1 + fz] = np.linspace(0, 1, fz); bg = bg * env

def tick():
    n = int(.03 * SR); tt = np.arange(n) / SR
    return (np.sin(2 * np.pi * 2400 * tt) * np.exp(-tt * 220)).astype(np.float32) * 10 ** (-20 / 20)
def softpop():
    n = int(.12 * SR); tt = np.arange(n) / SR
    f = 520 * np.exp(-tt * 9); ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) * np.exp(-tt * 30) * (1 - np.exp(-tt * 900))).astype(np.float32) * 10 ** (-16 / 20)
def whoosh():   # 滤波噪声扫频 0.55s，-22dB
    n = int(.55 * SR); tt = np.arange(n) / SR; rng = np.random.default_rng(7)
    x = rng.standard_normal(n).astype(np.float32); env = np.sin(np.pi * np.clip(tt / .55, 0, 1)) ** 2
    fc = 300 + 3500 * (tt / .55) ** 1.5; y = np.zeros(n, np.float32); a = 0.0
    for i in range(n):
        k2 = 2 * np.pi * fc[i] / SR; a += k2 / (1 + k2) * (x[i] - a); y[i] = a
    y = y - np.convolve(y, np.ones(24) / 24, "same")
    return (y / (np.abs(y).max() + 1e-9) * env).astype(np.float32) * 10 ** (-22 / 20)
def glitch():  # 方波碎片 + 比特噪声 0.22s，-24dB
    n = int(.22 * SR); tt = np.arange(n) / SR; rng = np.random.default_rng(3)
    seg = (tt * 40).astype(int); f = np.array([180, 900, 420, 1600, 260, 1200, 600, 2000, 340])[seg % 9]
    sq = np.sign(np.sin(2 * np.pi * f * tt)) * (rng.random(n) > 0.15)
    nz = np.repeat(rng.standard_normal(n // 64 + 1), 64)[:n] * 0.6
    env = np.exp(-tt * 9) * (1 - np.exp(-tt * 800))
    return ((0.6 * sq + nz) * env).astype(np.float32) * 10 ** (-24 / 20)
def thud():   # 低频重击 0.22s，用于 hook/punch/slam
    n = int(.22 * SR); tt = np.arange(n) / SR
    f = 115 * np.exp(-tt * 14) + 38; ph = 2 * np.pi * np.cumsum(f) / SR
    env = (1 - np.exp(-tt * 600)) * np.exp(-tt * 16)
    return (np.sin(ph) * env).astype(np.float32) * 10 ** (-14 / 20)
def stamp():  # 盖章/贴纸厚实脆响 0.15s
    n = int(.15 * SR); tt = np.arange(n) / SR; rng = np.random.default_rng(11)
    body = np.sin(2 * np.pi * 160 * tt * np.exp(-tt * 8)) * np.exp(-tt * 28)
    click = rng.standard_normal(n).astype(np.float32) * np.exp(-tt * 95) * 0.45
    return ((body + click) * (1 - np.exp(-tt * 900))).astype(np.float32) * 10 ** (-15 / 20)
def chime():  # 温暖短促泛音 0.18s，用于 tick/bignum
    n = int(.18 * SR); tt = np.arange(n) / SR
    env = (1 - np.exp(-tt * 500)) * np.exp(-tt * 22)
    y = np.sin(2 * np.pi * 880 * tt) * 0.65 + np.sin(2 * np.pi * 1320 * tt) * 0.35
    return (y * env).astype(np.float32) * 10 ** (-19 / 20)
def swoosh(): # 轻柔换卡扫风 0.28s，不抢人声
    n = int(.28 * SR); tt = np.arange(n) / SR; rng = np.random.default_rng(17)
    x = rng.standard_normal(n).astype(np.float32); env = np.sin(np.pi * np.clip(tt / .28, 0, 1)) ** 2
    fc = 420 + 2200 * (tt / .28) ** 1.4; y = np.zeros(n, np.float32); a = 0.0
    for i in range(n):
        k2 = 2 * np.pi * fc[i] / SR; a += k2 / (1 + k2) * (x[i] - a); y[i] = a
    y = y - np.convolve(y, np.ones(20) / 20, "same")
    return (y / (np.abs(y).max() + 1e-9) * env).astype(np.float32) * 10 ** (-23 / 20)
def riser():  # 章节/高潮前轻柔抬升 0.50s
    n = int(.50 * SR); tt = np.arange(n) / SR; rng = np.random.default_rng(23)
    x = rng.standard_normal(n).astype(np.float32); u = tt / .50
    env = (u ** 2.2) * (1 - np.exp(-(1 - u) * 35))
    tone = np.sin(2 * np.pi * np.cumsum(260 + 520 * u * u) / SR) * 0.35
    return ((x * 0.25 + tone) * env).astype(np.float32) * 10 ** (-22 / 20)
def riser_fast():  # 0.42s 高速磁吸聚拢扫频
    n = int(.42 * SR); tt = np.arange(n) / SR; u = tt / .42; rng = np.random.default_rng(31)
    x = rng.standard_normal(n).astype(np.float32)
    tone = np.sin(2 * np.pi * np.cumsum(180 + 980 * (u ** 2.1)) / SR) * 0.45
    env = (u ** 1.8) * (1 - np.exp(-(1 - u) * 50))
    return ((x * 0.22 + tone) * env).astype(np.float32) * 10 ** (-17 / 20)
def cube_lock():   # 0.28s 魔方合拢重击（深低频 Sub + 金属锁扣声）
    n = int(.28 * SR); tt = np.arange(n) / SR; rng = np.random.default_rng(37)
    sub = np.sin(2 * np.pi * np.cumsum(135 * np.exp(-tt * 15) + 42) / SR) * np.exp(-tt * 12)
    metal = (np.sin(2 * np.pi * 1680 * tt) * 0.45 + np.sin(2 * np.pi * 2520 * tt) * 0.30) * np.exp(-tt * 42)
    snap = rng.standard_normal(n).astype(np.float32) * np.exp(-tt * 110) * 0.4
    return ((sub * 0.85 + metal * 0.45 + snap) * (1 - np.exp(-tt * 900))).astype(np.float32) * 10 ** (-12 / 20)
def cube_click(pitch=1.0):  # 0.14s 清脆机械魔方拧动卡扣声
    n = int(.14 * SR); tt = np.arange(n) / SR; rng = np.random.default_rng(int(41 * pitch))
    c1 = np.sin(2 * np.pi * 920 * pitch * tt) * np.exp(-tt * 55)
    c2 = np.sin(2 * np.pi * 1480 * pitch * tt) * np.exp(-tt * 40) * 0.55
    grit = rng.standard_normal(n).astype(np.float32) * np.exp(-tt * 85) * 0.35
    return ((c1 + c2 + grit) * (1 - np.exp(-tt * 1100))).astype(np.float32) * 10 ** (-15 / 20)
def spark_out():   # 0.48s 能量粒子四散星尘扫风
    n = int(.48 * SR); tt = np.arange(n) / SR; u = tt / .48; rng = np.random.default_rng(47)
    x = rng.standard_normal(n).astype(np.float32)
    shimmer = (np.sin(2 * np.pi * 1760 * tt) * 0.3 + np.sin(2 * np.pi * 2640 * tt) * 0.25) * np.exp(-tt * 6.5)
    env = (1 - np.exp(-tt * 28)) * ((1 - u) ** 1.6)
    return ((x * 0.18 + shimmer) * env).astype(np.float32) * 10 ** (-19 / 20)
SYN = {"tick": tick(), "softpop": softpop(), "whoosh": whoosh(), "glitch": glitch(),
       "thud": thud(), "stamp": stamp(), "chime": chime(), "swoosh": swoosh(), "riser": riser(),
       "riser_fast": riser_fast(), "cube_lock": cube_lock(),
       "cube_click1": cube_click(1.0), "cube_click2": cube_click(1.14), "cube_click3": cube_click(1.30),
       "spark_out": spark_out()}
vo_ref = wrms(vo, speech)
def peakwin(x):   # 50ms 窗最大 RMS（dB）
    w = int(.05 * SR); n = max(1, len(x) // w); xs = x[:n * w].reshape(n, w)
    return 20 * np.log10(np.sqrt((xs ** 2).mean(1)).max() + 1e-9)
SAMP = {}
for kind, cfg in SFXLIB.items():
    a = load(cfg["file"]); a0 = int(cfg.get("from", 0) * SR); a1 = int(cfg.get("to", len(a) / SR) * SR)
    a = a[a0:a1].copy(); fz = min(len(a) // 3, int(.12 * SR)); a[-fz:] *= np.linspace(1, 0, fz) ** 2
    if cfg.get("hp"):   # 一阶高通，去掉过多低频以免糊住人声
        k = np.exp(-2 * np.pi * cfg["hp"] / SR); y = np.zeros_like(a); prev = 0.0; px = 0.0
        for i in range(len(a)): prev = k * (prev + a[i] - px); px = a[i]; y[i] = prev
        a = y
    a = a * 10 ** ((vo_ref + cfg["lvl"] - peakwin(a)) / 20)    # 峰值窗 = 人声 RMS + lvl dB
    SAMP[kind] = (a.astype(np.float32), cfg.get("hit", 0.0) - cfg.get("from", 0))
fx = np.zeros(N, np.float32)
for tr in TRANS:   # 转场镜头自带的金属声：峰值窗对齐到人声 RMS + lvl dB，转场最满的那一刻落在章节交界
    a = load(os.path.join(CORE, "assets", "trans", tr["id"] + ".mp4"), tr["len"])
    if np.abs(a).max() > 0: a = a * 10 ** ((vo_ref + tr["lvl"] - peakwin(a)) / 20)
    i = int((tr["t"] - tr["peak"]) * SR); j0 = max(0, -i); i = max(0, i); seg = a[j0:j0 + N - i]; fx[i:i + len(seg)] += seg
_DSFX_LVL = {
    "sub_drop": -9.0, "rumble": -11.0, "camera_push": -15.0, "doc_slide": -14.0, "curve_draw": -15.0, "ruler_tick": -17.0,
    "grain_gather": -19.0, "metal_slash": -18.5, "mech_lift": -19.5, "bar_step": -20.5, "glass_ping": -20.0,
}
_OSFX_LVL = {"particle_whoosh": -15.0, "optical_ping": -16.0, "data_tick": -18.0, "polar_swell": -14.0}
_CSFX_LVL = {"paper_flip": -15.0, "paper_tear": -14.5, "tape_stick": -15.5, "marker_stroke": -16.0, "stamp_thump": -13.5, "note_pop": -16.5}
for _ei, e in enumerate(sfx):
    if e["kind"] in SAMP: s_, hit = SAMP[e["kind"]]
    elif _dossier_aud is not None and e["kind"] in _dossier_aud.DOSSIER_SFX_KINDS:
        s_ = _dossier_aud.synth_dossier_sfx(e["kind"], sr=SR, seed=1 + _ei)
        if speech.any() and np.abs(s_).max() > 0:
            _sp = s_ if len(s_) >= int(.05 * SR) else np.pad(s_, (0, int(.05 * SR) - len(s_)))
            s_ = s_ * 10 ** ((vo_ref + _DSFX_LVL.get(e["kind"], -14.0) - peakwin(_sp)) / 20)
        hit = 0.0
    elif _obs_aud is not None and e["kind"] in _obs_aud.OBSERVATORY_SFX_KINDS:
        s_ = _obs_aud.synth_observatory_sfx(e["kind"], sr=SR, seed=1 + _ei)
        if speech.any() and np.abs(s_).max() > 0:
            _sp = s_ if len(s_) >= int(.05 * SR) else np.pad(s_, (0, int(.05 * SR) - len(s_)))
            s_ = s_ * 10 ** ((vo_ref + _OSFX_LVL.get(e["kind"], -15.0) - peakwin(_sp)) / 20)
        hit = 0.0
    elif _collage_aud is not None and e["kind"] in _collage_aud.COLLAGE_SFX_KINDS:
        s_ = _collage_aud.synth_collage_sfx(e["kind"], sr=SR, seed=1 + _ei)
        if speech.any() and np.abs(s_).max() > 0:
            _sp = s_ if len(s_) >= int(.05 * SR) else np.pad(s_, (0, int(.05 * SR) - len(s_)))
            s_ = s_ * 10 ** ((vo_ref + _CSFX_LVL.get(e["kind"], -15.0) - peakwin(_sp)) / 20)
        hit = 0.0
    else: s_, hit = SYN[e["kind"]], 0.0
    i = int((e["t"] - hit) * SR); j0 = max(0, -i); i = max(0, i)
    if i < N:
        if IP_STINGER and STINGER_T0 is not None and (STINGER_T0 - 0.15 <= e["t"] <= STINGER_T1 + 0.10):
            continue
        seg = s_[j0:j0 + N - i]; fx[i:i + len(seg)] += seg
if IP_STINGER and STINGER_T0 is not None and not REGRESS:
    sys.path.insert(0, CORE); import ip_stinger_audio as _ip_stinger_aud
    _st_wav = _ip_stinger_aud.synth_ip_stinger(dur=STINGER_DUR, sr=SR, seed=int(STINGER_CFG.get("seed", 1)), tail=0.25)
    _st_body = _st_wav[:int(STINGER_DUR * SR)]
    _st_active = np.abs(_st_body) > 1e-4
    if speech.any() and _st_active.any():
        _st_rms = wrms(_st_body, _st_active)
        _st_target = vo_ref - float(STINGER_CFG.get("underVoDb", 4.5))
        _st_wav = (_st_wav * float(np.clip(10 ** ((_st_target - _st_rms) / 20), 0.12, 1.5))).astype(np.float32)
    _st_pcm = (np.clip(_st_wav, -1, 1) * 32767).astype(np.int16)
    with wave.open("build/ip_stinger.wav", "wb") as _wf:
        _wf.setnchannels(1); _wf.setsampwidth(2); _wf.setframerate(SR); _wf.writeframes(_st_pcm.tobytes())
    _si0, _si1 = int(STINGER_T0 * SR), min(N, int(STINGER_T1 * SR))
    if np.abs(bg).max() > 0 and _si1 > _si0:
        _fz = int(0.18 * SR)
        _env = np.ones(N, np.float32)
        _env[_si0:(N if STINGER_POS == "outro" else _si1)] = 0.0
        if _si0 > _fz: _env[_si0 - _fz:_si0] = np.linspace(1.0, 0.0, _fz)
        if STINGER_POS != "outro" and _si1 + _fz < N: _env[_si1:_si1 + _fz] = np.linspace(0.0, 1.0, _fz)
        bg = bg * _env
    if _si0 < N:
        _seg = _st_wav[:N - _si0]
        fx[_si0:_si0 + len(_seg)] += _seg
    _pos_lbl = "片尾收口" if STINGER_POS == "outro" else "片头过场"
    print(f"IP {_pos_lbl}：{STINGER_T0:.2f}s–{STINGER_T1:.2f}s（{STINGER_DUR:.1f}s，空灵声景已混入并导出 build/ip_stinger.wav）")
mix = vo + bg + fx
def write(path, x):
    x = np.clip(x, -1, 1); pcm = (x * 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
write("build/mix_raw.wav", mix)
def lufs(path):
    out = subprocess.run(["ffmpeg", "-i", path, "-af", "ebur128=framelog=quiet:peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1])
gain_db = -14.0 - lufs("build/mix_raw.wav")
for _ in range(6):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", "build/mix_raw.wav", "-af",
                    f"acompressor=threshold=-22dB:ratio=2.5:attack=5:release=120,volume={gain_db:.2f}dB,alimiter=limit=0.89:level=false",
                    "-ar", "48000", "-ac", "2", "build/mix.wav"], check=True)
    err = -14 - lufs("build/mix.wav")
    if abs(err) < 0.2: break
    gain_db += err * 1.1
LU = lufs("build/mix.wav")
print("LUFS", LU)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", "build/mix.wav", "-b:a", "160k", "build/mix.m4a"], check=True)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", "build/mix.wav", "-b:a", "128k", "build/mix.mp3"], check=True)

# ---------- 声波：按人声逐帧 RMS（30fps） ----------
FPS = 30; hop = SR // FPS; nf = int(DUR * FPS)
lv = []; cur = 0.0
for f in range(nf):
    seg = vo[f * hop:(f + 1) * hop]
    db = 20 * np.log10(np.sqrt((seg ** 2).mean()) + 1e-9) if len(seg) else -90
    x = float(np.clip((db + 50) / 38, 0, 1))
    cur = cur + (x - cur) * (0.6 if x > cur else 0.25)
    lv.append(cur)
ALPH = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
wave_s = "".join(ALPH[int(round(v * 35))] for v in lv)

REST_D = {"sec": L[REST]["sec"], "t": tl[REST][0]} if REST else None
# v2 头条：[[章节id 或 锚点, "文字"]]，"|" 手动换行，*词* 白色强调；字号按最长一行自适应（≤92px，宽 ≤900px，最多 2 行）
def head_html(txt):
    lines_ = txt.split("|") if "|" in txt else [txt]
    if len(lines_) == 1 and cw(txt.replace("*", "")) > 9:
        cut = [i + 1 for i, ch in enumerate(txt[:-1]) if ch in "，、：；？！"]
        if cut:
            m = min(cut, key=lambda i: abs(cw(txt[:i].replace("*", "")) - cw(txt[i:].replace("*", ""))))
            lines_ = [txt[:m], txt[m:]]
    assert len(lines_) <= 2, ("头条最多两行", txt)
    fs = int(min(78, 900 / max(cw(x.replace("*", "")) for x in lines_)))   # v2.1：上限 92 → 78（缩小约 15%）
    esc = lambda x: re.sub(r"\*([^*]+)\*", r"<em>\1</em>", x.replace("&", "&amp;").replace("<", "&lt;"))
    return "<br>".join(esc(x) for x in lines_), fs
HEADS = []
for key, txt in D.get("heads", []):
    t_ = 0.0 if key == secs[0]["id"] else (next(s["start"] for s in secs if s["id"] == key) if not key.startswith("v") else A[key] - 0.15)
    h_, fs_ = head_html(txt); HEADS.append({"t": round(t_, 3), "html": h_, "fs": fs_, "src": txt})
HEADS.sort(key=lambda x: x["t"])
for h in HEADS: print("HEAD", h["t"], h["fs"], h["src"])
if DEEP:
    cdat = []
    for i, c in enumerate(CARDS):
        at = c["at"]; t0 = 0.0 if i == 0 else (A[at] - 0.15 if "|" in at else tl[at][0] - 0.3)
        if IP_STINGER and STINGER_T0 is not None and i > 0 and STINGER_T0 < t0 < STINGER_T1 + 0.15:
            t0 = round(STINGER_T1 - 0.36, 3)
        cdat.append({"id": c.get("id", f"k{i}"), "type": c["type"], "data": c.get("data", {}), "t0": round(t0, 3), "first": i == 0,
                     "st": [round(A[x] - 0.1, 3) for x in c.get("steps", [])], **({"morph": c["morph"]} if "morph" in c else {}), **({"tr": c["tr"]} if "tr" in c else {})})
    for i, c in enumerate(cdat):
        c["t1"] = cdat[i + 1]["t0"] if i + 1 < len(cdat) else DUR; c["last"] = i + 1 == len(cdat)
        assert c["t1"] > c["t0"] + 0.5, ("卡片时间太短或顺序错", c["id"], c["t0"], c["t1"])
        for j, x in enumerate(c["st"]):
            if not (c["t0"] - 0.01 <= x <= c["t1"]): print(f"!! 卡 {c['id']} 第 {j+1} 个 step 在卡片时间外：{x} 不在 {c['t0']}–{c['t1']}")
        print(f"CARD {c['id']:<6} {c['type']:<9} {c['t0']:7.2f}–{c['t1']:7.2f}  {c['t1']-c['t0']:5.1f}s  steps {len(c['st'])}")
    # 深度 v8 媒体层（STANDARD_DEEP_V8.md）：photo / clip 卡、data.bleed 整屏动态底图、play 试玩卡
    sys.path.insert(0, CORE); import media as _media
    HAS_MEDIA, _mw, _mmiss = _media.prep(cdat, D, REGRESS, DUR)
    for _x in _mw: print("媒体提示：", _x)
    if _mmiss: print(f"!! 有 {len(_mmiss)} 个媒体缺失（画面用占位）。Mac 上先跑：python3 core/fetch_assets.py {sys.argv[1]}；素材库关键词的跑 python3 core/stock_media.py {sys.argv[1]}；AI 生成的跑 python3 core/gen_media.py {sys.argv[1]}（出片机会自动跑）")
    if any(c["type"] == "play" for c in cdat):
        import game as _game
        for _p in _game.export(D, EP): print("小游戏：", os.path.relpath(_p, EP))
    sl = D.get("frame", {}).get("seriesLine", D["series"]["title"])
data = {"anchors": A, "secs": secs, "subs": subs, "dur": DUR, "wave": wave_s, "tl": tl, "beat": BEAT, "series": D["series"], "sfx": sfx,
        "progress": D["progress"], "transitions": D.get("transitions", {}), "rest": REST_D, "lastLine": keys[-1], "endNext": D.get("endNext", ""), "heads": HEADS, **({"endFollow": D["endFollow"]} if "endFollow" in D else {})} if not DEEP else \
       {"anchors": A, "subs": subs, "dur": DUR, "wave": wave_s, "tl": tl, "series": D["series"], "cards": cdat, "seriesFs": int(min(45, 700 / max(1, max(cw(line) for line in sl.replace("<br>", "\n").split("\n")))))}
if DEEP and int(D.get("v", 1)) >= 3 and D.get("stage", True):
    data["stage"] = True
if DEEP and D.get("morph"):
    data["morph"] = True   # 深度 v6 粒子接力转场（morph.js）
if DEEP and HAS_MEDIA:
    data["media"] = True   # 深度 v8 媒体层（media.js）
if DEEP and (V9 or D.get("motion")):
    data["motion"] = D.get("motion", "v2")
if DEEP and (D.get("layout") == "v12" or D.get("infiniteCanvas")):
    data["infiniteCanvas"] = True
if DEEP and D.get("layout") in ("anim_v1", "anim_v2"):
    data["animStage"] = True
if DEEP and TH:
    data["theme"] = {
        "id": TH["id"],
        "name": TH["name"],
        "bg": TH["bg"],
        "accent": TH["accent"],
        "accentBright": TH["accent_bright"],
        "accentRgb": TH["accent_rgb"],
        "titleOrange": TH["title_orange"],
        "titleOrangeBright": TH["title_orange_bright"],
    }
if DEEP and (V9 or D.get("karaoke")):
    data["karaoke"] = True
if DEEP and (V9 or D.get("progressBar")):
    _chaps = []
    for _c in cdat:
        if _c["type"] in ("hook", "fxtext", "punch"):
            _nm = ("开场" if _c["type"] == "hook" else ("结论" if _c["type"] == "punch" else (_c["data"].get("eyebrow") or "核心")))
            if isinstance(_nm, str): _nm = _nm.replace("*", "")[:8]
            if not _chaps or _c["t0"] - _chaps[-1]["t"] >= 4.0:
                _chaps.append({"t": _c["t0"], "name": _nm})
    if len(_chaps) < 2 and len(cdat) >= 3:
        _step = max(1, len(cdat) // 3)
        _chaps = [{"t": cdat[j]["t0"], "name": f"0{idx+1}"} for idx, j in enumerate(range(0, len(cdat), _step)[:4])]
    data["progressBar"] = {"chapters": _chaps}
if DEEP and int(D.get("v", 1)) >= 3:
    data["look"] = D.get("look", "muted")   # 底图观感：muted = 彩色照片降饱和、轻压暗（老杨 11-11 定）；mono = 纯黑白；dark = v2 的重压暗
if DEEP and (D.get("fx") or (D.get("layout") in ("v10", "v12", "anim_v1", "anim_v2") and D.get("fx") is not False)):
    _def_mist = 0.42 if D.get("layout") in ("v10", "v12", "anim_v1", "anim_v2") else (0 if int(D.get("v", 1)) >= 3 else 0.8)
    data["fx"] = dict({"mist": _def_mist}, **(D["fx"] if isinstance(D.get("fx"), dict) else {}))
    data["fx"]["hits"] = [round(A[x], 3) for x in data["fx"].get("hits", [])]
if DEEP and int(D.get("v", 1)) >= 3 and D.get("retain") is None:
    D["retain"] = {"maxGap": 7.0}   # 深度 v3 默认带留人套件（第 1 张 hook、前 20% 画面间隔体检）；不要写 "retain": false
RETAIN = D.get("retain") if DEEP else None   # 留人套件（深度 v2.2，STANDARD_DEEP_V2 §2.7）：不写 retain 的期数画面不变
if RETAIN:
    RETAIN = dict({"lift": 3.0, "feel": True, "maxGap": 5.0}, **(RETAIN if isinstance(RETAIN, dict) else {}))
    sys.path.insert(0, CORE); import lint_opening
    data["retain"] = {"lift": RETAIN["lift"]}
    if RETAIN["feel"]: data["subHi"] = lint_opening.FEEL_SUB
STINGER_DATA = None
_STINGER_IMGS = {}
if IP_STINGER and STINGER_T0 is not None:
    _st_title = STINGER_CFG.get("title") or D["series"]["title"]
    STINGER_DATA = {
        "t0": STINGER_T0,
        "t1": STINGER_T1,
        "dur": STINGER_DUR,
        "pos": STINGER_POS,
        "title": _st_title,
        "ep": D.get("frame", {}).get("ep", ""),
        "brand": STINGER_CFG.get("brand", "老杨魔方"),
        "tagline": STINGER_CFG.get("tagline", "企业经营观察"),
        "en": STINGER_CFG.get("en", "LAOYANG CUBE"),
    }
    _st_dir = os.path.join(CORE, "assets", "ip_stinger")
    for _sk, _fn in (("imgSlit", "door_slit.jpg"), ("imgOpen", "door_open.jpg")):
        _src_p = os.path.join(_st_dir, _fn)
        if not REGRESS and os.path.exists(_src_p):
            _dst_n = f"ip_{_fn}"
            shutil.copy(_src_p, "build/" + _dst_n)
            STINGER_DATA[_sk] = _dst_n
            _STINGER_IMGS[_sk] = "build/" + _dst_n
    data["ipStinger"] = STINGER_DATA
meta = {"intro": INTRO, "trans": TRANS, "audio_missing": MISSING, "bgm_offset": BGM_OFF, "dur": DUR, "timeline": tl, "secs": secs, "sfx": sfx, "bgm_gain": g, "lufs": LU,
        "bgm_vs_vo_db": float(round(wrms(bg, speech) - wrms(vo, speech), 2)) if g else None,
        **({"ip_stinger": {"t0": STINGER_T0, "t1": STINGER_T1, "dur": STINGER_DUR, "pos": STINGER_POS, "title": STINGER_DATA["title"]}} if STINGER_DATA else {}),
        **({"dossier_preset": _DOSSIER_PRESET["id"]} if (DOSSIER and _DOSSIER_PRESET) else {}),
        **({"cine3d_preset": _CINE3D_PRESET} if (CINE3D and _CINE3D_PRESET) else {}),
        **({"collage_preset": _COLLAGE_PRESET["id"]} if (COLLAGE and _COLLAGE_PRESET) else {})}
json.dump(meta, open("build/meta.json", "w"), ensure_ascii=False, indent=1)

chars = "".join(sorted(set(re.sub(r"<[^>]+>", "", tpl) + (json.dumps(CARDS, ensure_ascii=False) + "▶→●" if DEEP else "") + (json.dumps(STINGER_DATA, ensure_ascii=False) if STINGER_DATA else "") + json.dumps(D.get("secs", []), ensure_ascii=False) + ep_js + "".join(L[k]["sub"] for k in keys) + "0123456789.%：（）·＋…≠“”《》→—✕▶❚播放暂停" + D["series"]["title"] + D["series"]["sub"])))
open("build/chars.txt", "w").write(chars)
subprocess.run([sys.executable, "-m", "fontTools.subset", f"{CORE}/assets/NotoSansSC-Black.ttf", "--text-file=build/chars.txt",
                "--output-file=build/font.ttf", "--layout-features=*"], check=True)
subprocess.run([sys.executable, "-m", "fontTools.subset", f"{CORE}/assets/NotoSansSC-Bold.ttf", "--text-file=build/chars.txt",
                "--output-file=build/font_b.ttf", "--layout-features=*"], check=True)

dj = json.dumps(data, ensure_ascii=False)
for m in set(re.findall(r"__IMG:([\w.]+)__", tpl)):
    tpl = tpl.replace(f"__IMG:{m}__", "data:image/jpeg;base64," + base64.b64encode(open("assets/" + m, "rb").read()).decode())
BGP = D.get("bg", "assets/bg.jpg")
BGL = []   # 深度版：多张高清底图 [{"file","from","dim","pos"}]，from = 卡片 id（那张卡开始时交叉切换）
_DOSSIER_IMGS = {}
_CINE3D_IMGS = {}
_COLLAGE_IMGS = {}
_CINEMAG_IMGS = {}
if DEEP and DOSSIER:
    for _ci, _c in enumerate(data["cards"]):
        _cd = _c.get("data") or {}
        for _pk in ("photo", "photo2"):
            _pv = _cd.get(_pk)
            if not _pv or not isinstance(_pv, str) or _pv.startswith("data:"): continue
            _cands = [_pv, os.path.join("assets", _pv), os.path.join(CORE, "assets", "photo_lib", _pv), os.path.join(CORE, "assets", "photo_lib", _pv + ".jpg")]
            _src = next((p for p in _cands if os.path.exists(p)), None)
            if _src and not REGRESS:
                _dst = f"ds_{_ci}_{_pk}" + (os.path.splitext(_src)[1].lower() or ".jpg")
                shutil.copy(_src, "build/" + _dst)
                _cd[_pk] = _dst; _DOSSIER_IMGS[_dst] = "build/" + _dst
            else:
                _cd[_pk] = ""
    data["dossier"] = True
    if _DOSSIER_PRESET:
        data["dossierPreset"] = _DOSSIER_PRESET
    dj = json.dumps(data, ensure_ascii=False)
elif DEEP and OBSERVATORY:
    _sec_labels = {s["id"]: s.get("label", s["id"]) for s in (D.get("secs") or []) if isinstance(s, dict)}
    _sec_card_t0 = {}
    for _c, _raw_c in zip(cdat, CARDS):
        _at_k = _raw_c.get("at", "").split("|")[0]
        if _at_k in L:
            _sid = L[_at_k]["sec"]
            if _sid not in _sec_card_t0:
                _sec_card_t0[_sid] = _c["t0"]
    _obs_secs = []
    for _si, _s in enumerate(secs):
        _st = 0.0 if _si == 0 else _sec_card_t0.get(_s["id"], _s["start"])
        _obs_secs.append(dict(_s, start=_st, label=_sec_labels.get(_s["id"], _s["id"])))
    data["secs"] = _obs_secs
    data["observatory"] = True
    dj = json.dumps(data, ensure_ascii=False)
elif DEEP and CINE3D:
    for _ci, _c in enumerate(data["cards"]):
        _cd = _c.get("data") or {}
        for _pk in ("photo", "photo2"):
            _pv = _cd.get(_pk)
            if not _pv or not isinstance(_pv, str) or _pv.startswith("data:"): continue
            _cands = [_pv, os.path.join("assets", _pv), os.path.join(CORE, "assets", "photo_lib", _pv), os.path.join(CORE, "assets", "photo_lib", _pv + ".jpg")]
            _src = next((p for p in _cands if os.path.exists(p)), None)
            if _src and not REGRESS:
                _ext = os.path.splitext(_src)[1].lower() or ".jpg"
                _dst = f"c3_{_ci}_{_pk}" + _ext
                shutil.copy(_src, "build/" + _dst)
                _mime = "data:image/png;base64," if _ext == ".png" else "data:image/jpeg;base64,"
                _cd[_pk] = _mime + base64.b64encode(open("build/" + _dst, "rb").read()).decode()
                _CINE3D_IMGS[_dst] = "build/" + _dst
            else:
                _cd[_pk] = ""
    data["cine3d"] = True
    data["cine3dPreset"] = _CINE3D_PRESET or "deep_blueprint"
    dj = json.dumps(data, ensure_ascii=False)
elif DEEP and COLLAGE:
    for _ci, _c in enumerate(data["cards"]):
        _cd = _c.get("data") or {}
        for _pk in ("photo", "img", "collage_img"):
            _pv = _cd.get(_pk)
            if not _pv or not isinstance(_pv, str) or _pv.startswith("data:"): continue
            _cands = [_pv, os.path.join("assets", _pv), os.path.join(CORE, "assets", "photo_lib", _pv), os.path.join(CORE, "assets", "photo_lib", _pv + ".jpg")]
            _src = next((p for p in _cands if os.path.exists(p)), None)
            if _src and not REGRESS:
                _dst = f"col_{_ci}_{_pk}" + (os.path.splitext(_src)[1].lower() or ".jpg")
                shutil.copy(_src, "build/" + _dst)
                _cd[_pk] = _dst; _COLLAGE_IMGS[_dst] = "build/" + _dst
            else:
                _cd[_pk] = ""
    _sec_labels = {s["id"]: s.get("label", s["id"]) for s in (D.get("secs") or []) if isinstance(s, dict)}
    _sec_card_t0 = {}
    for _c, _raw_c in zip(cdat, CARDS):
        _at_k = _raw_c.get("at", "").split("|")[0]
        if _at_k in L:
            _sid = L[_at_k]["sec"]
            if _sid not in _sec_card_t0:
                _sec_card_t0[_sid] = _c["t0"]
    _col_secs = []
    for _si, _s in enumerate(secs):
        _st = 0.0 if _si == 0 else _sec_card_t0.get(_s["id"], _s["start"])
        _col_secs.append(dict(_s, start=_st, label=_sec_labels.get(_s["id"], _s["id"])))
    data["secs"] = _col_secs
    data["collage"] = True
    if _COLLAGE_PRESET:
        data["collagePreset"] = _COLLAGE_PRESET
    dj = json.dumps(data, ensure_ascii=False)
elif DEEP and (CINEMAG_ENGINE or CINE3D_V2):
    for _ci, _c in enumerate(data["cards"]):
        _cd = _c.get("data") or {}
        for _pk in ("photo", "photo2", "fg_photo", "bg_photo"):
            _pv = _cd.get(_pk)
            if not _pv or not isinstance(_pv, str) or _pv.startswith("data:"): continue
            _cands = [_pv, os.path.join("assets", _pv), os.path.join(CORE, "assets", "photo_lib", _pv), os.path.join(CORE, "assets", "photo_lib", _pv + ".jpg")]
            _src = next((p for p in _cands if os.path.exists(p)), None)
            if _src and not REGRESS:
                _dst = f"cm_{_ci}_{_pk}" + (os.path.splitext(_src)[1].lower() or ".jpg")
                shutil.copy(_src, "build/" + _dst)
                _cd[_pk] = _dst; _CINEMAG_IMGS[_dst] = "build/" + _dst
            else:
                _cd[_pk] = ""
    _sec_labels = {s["id"]: s.get("label", s["id"]) for s in (D.get("secs") or []) if isinstance(s, dict)}
    _sec_card_t0 = {}
    for _c, _raw_c in zip(cdat, CARDS):
        _at_k = _raw_c.get("at", "").split("|")[0]
        if _at_k in L:
            _sid = L[_at_k]["sec"]
            if _sid not in _sec_card_t0:
                _sec_card_t0[_sid] = _c["t0"]
    _cm_secs = []
    for _si, _s in enumerate(secs):
        _st = 0.0 if _si == 0 else _sec_card_t0.get(_s["id"], _s["start"])
        _cm_secs.append(dict(_s, start=_st, label=_sec_labels.get(_s["id"], _s["id"])))
    data["secs"] = _cm_secs
    data["cinemag"] = bool(CINEMAG_ENGINE)
    data["cine3d_v2"] = bool(CINE3D_V2)
    if TRUESTORY:
        data["truestory"] = True
        if D.get("paperMode"):
            data["paperMode"] = True
    dj = json.dumps(data, ensure_ascii=False)
elif DEEP:
    def img_size(f):   # 不依赖 Pillow（出片机 venv 未必装），用 ffprobe 读尺寸
        o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip()
        w, h = o.split(",")[:2]; return int(w), int(h)
    cstart = {c["id"]: c["t0"] for c in data["cards"]}
    _bg_list = list(D.get("bgs") or [{"file": BGP}])
    # 统一钛金魔方图库（core/assets/cube_lib/，14 张，与封面共用 _cube_lib 挑图逻辑）：
    # 深度版默认按期目录名确定性挑选 2 张不重复魔方底图（避开前 3 期），同一期重出结果不变；
    # lines.json 若显式写 "cubeBg": false 或指定了本地自有底图且 cubeBg 未强制开启，则尊重显式配置。
    _use_cube_bg = D.get("cubeBg", D.get("layout") in ("v10", "v12", "anim_v1", "anim_v2") or not D.get("bgs"))
    if not REGRESS and _use_cube_bg:
        sys.path.insert(0, CORE); import _cube_lib
        _explicit_bgs = [b for b in _bg_list if b.get("file") and os.path.exists(b["file"]) and "cube_lib" in os.path.abspath(b["file"])]
        if not _explicit_bgs:
            _picked = _cube_lib.pick_bgs(EP, count=2, n_avoid=3)
            _mid_c = data["cards"][len(data["cards"]) // 2]["id"] if len(data["cards"]) >= 4 else None
            _bg_list = [{"file": _cube_lib.item_path(_picked[0]), "dim": _picked[0].get("bg_dim", 0.90)}]
            if _mid_c and len(_picked) >= 2:
                _bg_list.append({"file": _cube_lib.item_path(_picked[1]), "from": _mid_c, "dim": _picked[1].get("bg_dim", 0.88)})
            print("钛金魔方底图：", ", ".join(f"{it['id']}({it['desc']})" for it in _picked[:len(_bg_list)]))
    for i, b in enumerate(_bg_list):
        dst = f"bg_{i}" + os.path.splitext(b["file"])[1].lower()
        if REGRESS or not os.path.exists(b["file"]):
            if not REGRESS: MISSING.append(b["file"]); print("!! 缺底图，用占位色：", b["file"])
            dst = f"bg_{i}.jpg"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x1a140c:s=1080x1920", "-frames:v", "1", "build/" + dst], check=True)
        else:
            w_, h_ = img_size(b["file"]); need = 1104 / 1962
            vis_h = h_ if w_ / h_ >= need else w_ / need     # cover 裁切后实际用到的原图高度
            if vis_h < 1962: print(f"!! 底图分辨率不够：{b['file']} {w_}×{h_}，竖屏裁切后只有 {int(vis_h)}px 高（要 ≥1962，否则会被放大发糊）——换更大的原图")
            else: print(f"底图 {b['file']} {w_}×{h_} ✓")
            shutil.copy(b["file"], "build/" + dst)   # 原样复制，不再压缩
        BGL.append({"src": dst, "t0": 0.0 if i == 0 else cstart[b["from"]], "dim": b.get("dim", 1), **({"pos": b["pos"]} if b.get("pos") else {})})
    data["bgs"] = BGL; dj = json.dumps(data, ensure_ascii=False)
    if int(D.get("v", 1)) >= 3:   # 画面体检（STANDARD_DEEP_V5 §5）：按内容选卡；layout v5 硬拦，其余只提示
        sys.path.insert(0, CORE); import lint_visual
        _ve, _vw = lint_visual.lint(D, EP)
        for _x in _vw: print("画面体检：", _x)
        if _ve and D.get("layout") in ("v5", "v6", "v7", "v8", "v9", "v10", "v12") and not REGRESS: sys.exit("画面多样性体检未通过：\n  " + "\n  ".join(_ve))
        for _x in _ve: print("画面提示：", _x)
    if RETAIN:   # §2.7 体检：第 1 张是钩子大字卡（anim_v1 除外）；前 20% 画面每 ≤maxGap 秒变一次
        R_err = []
        if D.get("layout") not in ("anim_v1", "anim_v2") and (not cdat or cdat[0]["type"] != "hook"): R_err.append("第 1 张卡必须是 hook（钩子大字卡），0 秒就把开口那句冲突砸在屏上。")
        W = round(0.2 * DUR, 2)
        ev = sorted({0.0, W, *[c["t0"] for c in cdat], *[x for c in cdat for x in c["st"]], *[b["t0"] for b in BGL], *([STINGER_T0, round(STINGER_T0 + STINGER_DUR * 0.5, 3), STINGER_T1] if STINGER_DATA else [])})
        ev = [x for x in ev if x <= W]; gaps = [(round(b - a, 1), round(a, 1)) for a, b in zip(ev, ev[1:])]
        big = [g for g in gaps if g[0] > RETAIN["maxGap"]]
        if big: R_err.append(f"前 20%（0–{W}s）画面有 {len(big)} 段超过 {RETAIN['maxGap']}s 没变化：" + "、".join(f"{a}s 起 {g}s" for g, a in big) + "。加一个 step / 换卡 / 换底图。")
        print(f"留人套件：前 20%（0–{W}s）画面变化 {len(ev) - 1} 次，最长间隔 {max([g for g, _ in gaps] or [0])}s")
        if D.get("layout") in ("v10", "v12"):
            _all_ev = sorted({0.0, DUR, *[c["t0"] for c in cdat], *[x for c in cdat for x in c["st"]]})
            _slow = [(round(b - a, 1), round(a, 1)) for a, b in zip(_all_ev, _all_ev[1:]) if b - a > 3.5]
            if _slow: print(f"v10 节奏提示：全片有 {len(_slow)} 段超过 3.5s 无新要素（最长 {max(g for g,_ in _slow)}s）：" + "、".join(f"{a}s({g}s)" for g, a in _slow[:6]) + "——建议加密 step 或拆卡（引擎已自动叠加永动流光/呼吸）")
        if not any(c["type"] == "punch" and c["t0"] >= 0.6 * DUR for c in cdat): print("提示： 后 40% 没有 punch（金句卡）：结尾那句能截图转发的话，最好单独给一张卡。")
        if R_err: sys.exit("留人套件体检未通过：\n  " + "\n  ".join(R_err))
if DEEP: pass
elif REGRESS or not os.path.exists(BGP):
    if not REGRESS: MISSING.append(BGP); print("!! 缺底图，用占位色：", BGP)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x3a342b:s=1080x1920", "-frames:v", "1", "build/bg.jpg"], check=True)
else:
    shutil.copy(BGP, "build/bg.jpg")
cap = tpl.replace("__BG__", "bg.jpg").replace("__FONT__", "font.ttf").replace("__AUDIO__", "mix.m4a").replace("__DATA__", dj)
open("build/index.html", "w", encoding="utf-8").write(cap)
b64 = lambda p: base64.b64encode(open(p, "rb").read()).decode()
def _inline_stinger_imgs(obj):
    if _STINGER_IMGS and isinstance(obj.get("ipStinger"), dict):
        obj["ipStinger"] = dict(obj["ipStinger"], **{_sk: "data:image/jpeg;base64," + b64(_sp) for _sk, _sp in _STINGER_IMGS.items()})
    return obj
if DEEP and DOSSIER:
    dpre = _inline_stinger_imgs(json.loads(dj))
    for _c in dpre.get("cards", []):
        _cd = _c.get("data") or {}
        for _pk in ("photo", "photo2"):
            _pv = _cd.get(_pk)
            if _pv in _DOSSIER_IMGS:
                _mime = "data:image/png;base64," if _pv.endswith(".png") else "data:image/jpeg;base64,"
                _cd[_pk] = _mime + b64(_DOSSIER_IMGS[_pv])
    djp = json.dumps(dpre, ensure_ascii=False)
elif DEEP and OBSERVATORY:
    djp = json.dumps(_inline_stinger_imgs(json.loads(dj)), ensure_ascii=False) if _STINGER_IMGS else dj
elif DEEP and CINE3D:
    djp = json.dumps(_inline_stinger_imgs(json.loads(dj)), ensure_ascii=False) if _STINGER_IMGS else dj
elif DEEP and COLLAGE:
    cpre = _inline_stinger_imgs(json.loads(dj))
    for _c in cpre.get("cards", []):
        _cd = _c.get("data") or {}
        for _pk in ("photo", "img", "collage_img"):
            _pv = _cd.get(_pk)
            if _pv in _COLLAGE_IMGS:
                _mime = "data:image/png;base64," if _pv.endswith(".png") else "data:image/jpeg;base64,"
                _cd[_pk] = _mime + b64(_COLLAGE_IMGS[_pv])
    djp = json.dumps(cpre, ensure_ascii=False)
elif DEEP and (CINEMAG_ENGINE or CINE3D_V2):
    cmpre = _inline_stinger_imgs(json.loads(dj))
    for _c in cmpre.get("cards", []):
        _cd = _c.get("data") or {}
        for _pk in ("photo", "photo2", "fg_photo", "bg_photo"):
            _pv = _cd.get(_pk)
            if _pv in _CINEMAG_IMGS:
                _mime = "data:image/png;base64," if _pv.endswith(".png") else "data:image/jpeg;base64,"
                _cd[_pk] = _mime + b64(_CINEMAG_IMGS[_pv])
    djp = json.dumps(cmpre, ensure_ascii=False)
elif DEEP:
    dpre = _inline_stinger_imgs(dict(data, bgs=[dict(b, src=("data:image/png;base64," if b["src"].endswith(".png") else "data:image/jpeg;base64,") + b64("build/" + b["src"])) for b in BGL]))
    djp = json.dumps(dpre, ensure_ascii=False)
else: djp = dj
pre = tpl.replace("__BG__", "data:image/jpeg;base64," + b64("build/bg.jpg") if not DEEP else "").replace("__FONT__", "data:font/ttf;base64," + b64("build/font.ttf")) \
         .replace("__AUDIO__", "data:audio/mpeg;base64," + b64("build/mix.mp3")).replace("__DATA__", djp)
open("build/preview.html", "w", encoding="utf-8").write(pre)
print(json.dumps({k: meta[k] for k in ("dur", "bgm_gain", "bgm_vs_vo_db")}), "sfx", [(e["t"], e["kind"]) for e in sfx])
if MISSING: print(f"!! 有 {len(MISSING)} 个音频缺失（静音占位）——只能看画面，不能出成片。先运行 python3 core/fetch_assets.py {sys.argv[1]}")
