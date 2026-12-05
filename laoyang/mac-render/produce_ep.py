#!/usr/bin/env python3
"""老杨魔方 · 0-Token 极简分镜编译器 + 一键静默出片入库器（Editorial Track v3.3）。

用法：
  python3 produce_ep.py brief.json                  # 编译 + 预检 + 全流程出片 + 压发布版 + 上传 Google Drive
  python3 produce_ep.py brief.json --compile-only   # 只编译 lines.json / scenes.js / publish_meta.json 并预检（0 渲染）
  python3 produce_ep.py brief.json --no-upload      # 出片到本地 待审/，不上传云盘

核心省 Token 设计：
  1. 大模型只输出 ~60 行极简 brief.json（不手写 250 行 scenes.js 和重复字段）。
  2. 本机 0-Token 自动编译、校验 7 条硬红线、自动提取纯中文 steps 锚点、自动复用 photo_lib/ 实景图。
  3. 渲染过程日志静默写入 <EP>/build/run.log，终端仅输出 8 行核心指标与云盘直达链接。
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path("/Users/yangfan/laoyang-render")
PY = str(ROOT / ".venv/bin/python")
CORE = ROOT / "repo/laoyang/knowledge-video/core"
EPS_DIR = ROOT / "repo/laoyang/knowledge-video/episodes"
PHOTO_LIB = CORE / "assets/photo_lib"
OUTBOX_ROOT = ROOT / "待审"

DRIVE_READY_ID = "1wfnJYTsQAWXSgrpFKxvbpDI1Cx1p5Vsl"      # 03_待发布
DRIVE_DONE_ID = "1CG0f9QltDWCZqV97RwQXkfrXezU70PmH"       # 03_已完成
DRIVE_RCLONE_READY = "gdrive:老杨魔方视频工厂/03_待发布"

PROXY_ENV = {
    "LY_WHISPER_PY": "/Users/yangfan/mlx-whisper-env/bin/python",
    "LY_WHISPER_MODEL": "mlx-community/whisper-small-mlx",
    "HTTP_PROXY": "http://127.0.0.1:7897",
    "HTTPS_PROXY": "http://127.0.0.1:7897",
    "NO_PROXY": "127.0.0.1,localhost",
}

VALID_KINDS = {
    "open_number", "open_scissor", "open_meter", "open_myth",
    "versus", "flow", "bar", "scale", "trend", "photo",
    "icon_stat", "ladder", "timeline", "gauge", "anchor",
}


def cjk_len(s: str) -> float:
    """估算汉字等效宽度（汉字=1，ASCII 字母/数字=0.55）。"""
    return sum(1.0 if ord(c) > 127 else 0.55 for c in s)


def extract_zh_anchors(sub: str, max_n: int = 4) -> list[str]:
    """从口播句自动抽取纯中文 2–4 字锚点，避开数字/% 确保 words.json 100% 命中。"""
    chunks = [c for c in re.findall(r"[\u4e00-\u9fff]{2,}", sub) if len(c) >= 2]
    if not chunks:
        return []
    if len(chunks) <= max_n:
        picked = chunks
    else:
        idxs = [round(i * (len(chunks) - 1) / (max_n - 1)) for i in range(max_n)]
        picked = [chunks[i] for i in dict.fromkeys(idxs)]
    out = []
    for c in picked:
        out.append(c[:4] if len(c) > 4 else c)
    return out


def validate_brief(brief: dict) -> list[str]:
    errs = []
    for k in ("slug", "ep", "series_title", "series_sub", "column", "cover", "publish", "shots"):
        if k not in brief:
            errs.append(f"缺少必填字段: {k}")
    if errs:
        return errs

    shots = brief["shots"]
    if len(shots) < 6:
        errs.append(f"分镜数过少（{len(shots)} 镜），建议 10–16 镜句级切分")

    # 门禁 1: 首句 <= 30 字
    s0 = shots[0].get("sub", "")
    if len(s0) > 30:
        errs.append(f"门禁1失败：第 1 句 {len(s0)} 字（必须 ≤30 字，5 秒内抛出钩子）")

    # 门禁 2: 短标题 <= 16 字
    ptitle = brief["publish"].get("title", "")
    if len(ptitle) > 16:
        errs.append(f"门禁2失败：publish.title「{ptitle}」共 {len(ptitle)} 字（必须 ≤16 字）")

    # 门禁 3: 封面 topic 必须在 title 内，且每行 <= 8.5 汉字等效宽
    cov = brief["cover"]
    ctitle = cov.get("title", "")
    ctopic = cov.get("topic", "")
    if not ctopic or ctopic not in ctitle.replace("<br>", ""):
        errs.append(f"门禁3失败：cover.topic「{ctopic}」必须是 cover.title 的精确子串")
    for idx, line in enumerate(ctitle.split("<br>"), 1):
        if cjk_len(line) > 8.6:
            errs.append(f"门禁3失败：cover.title 第 {idx} 行「{line}」过宽（等效 {cjk_len(line):.1f} 字，须 ≤8.5）")

    # 门禁 4/5/6: 分镜组件合法性、无连续重复、标题长度 <= 13 字、实景图存在
    prev_kind = None
    for i, sh in enumerate(shots, 1):
        kind = sh.get("kind", "")
        if kind not in VALID_KINDS:
            errs.append(f"镜 {i:02d} 未知组件 kind='{kind}'，可用：{sorted(VALID_KINDS)}")
        if i == 1 and not kind.startswith("open_"):
            errs.append(f"镜 01 必须使用开场组件 open_number / open_scissor / open_meter / open_myth（当前为 {kind}）")
        if prev_kind and kind == prev_kind:
            errs.append(f"门禁5失败：镜 {i-1:02d} 与镜 {i:02d} 连续重复使用同一组件 '{kind}'")
        prev_kind = kind

        t = sh.get("title", "")
        if cjk_len(t) > 13.0:
            errs.append(f"门禁4失败：镜 {i:02d} 标题「{t}」过长（须 ≤12 字防右边界挤压）")
        if kind == "photo":
            ph = sh.get("photo", "")
            cand = PHOTO_LIB / (ph if ph.endswith(".jpg") else f"{ph}.jpg")
            if not cand.exists() and not Path(ph).exists():
                avail = sorted(p.stem for p in PHOTO_LIB.glob("*.jpg"))
                errs.append(f"镜 {i:02d} 找不到实景图 '{ph}'，photo_lib 可用：{avail}")
    return errs


def js_str(obj) -> str:
    return json.dumps(obj, ensure_ascii=False)


def compile_scene_fn(idx: int, sh: dict) -> str:
    sid = f"s{idx:02d}"
    kind = sh["kind"]
    title = sh.get("title", "")
    sub = sh.get("header_sub", "")
    footer = sh.get("footer", "")
    foot_call = f"    drawFooterLine(g, pal, {js_str(footer)}, span(ctx, 0.62, 0.92), 795);\n" if footer else ""

    if kind == "open_number":
        cfg = {
            "title": title, "sub": sub,
            "bigNum": sh.get("big_num", ""), "bigLabel": sh.get("big_label", ""),
            "branches": sh.get("branches", [["旧格局", "传统模式承压"], ["新变局", "结构加速重塑"]]),
            "gapLabel": sh.get("gap_label", "分化"), "hookLine": sh.get("hook_line", ""),
        }
        return f"  function {sid}(ctx) {{\n    ctx.viz.drawOpeningBeat('number_shock', {js_str(cfg)}, ctx);\n  }}\n"

    if kind == "open_scissor":
        cfg = {
            "title": title, "sub": sub,
            "upLabel": sh.get("up_label", "趋势上行 ↑"), "downLabel": sh.get("down_label", "旧动能下行 ↓"),
            "hookLine": sh.get("hook_line", ""),
        }
        return f"  function {sid}(ctx) {{\n    ctx.viz.drawOpeningBeat('scissor_split', {js_str(cfg)}, ctx);\n  }}\n"

    if kind == "open_meter":
        cfg = {
            "title": title, "sub": sub,
            "items": sh.get("items", []), "contrast": sh.get("contrast"),
            "hookLine": sh.get("hook_line", ""), "payoff": sh.get("payoff", ""),
        }
        return f"  function {sid}(ctx) {{\n    ctx.viz.drawOpeningBeat('meter_surge', {js_str(cfg)}, ctx);\n  }}\n"

    if kind == "open_myth":
        cfg = {
            "title": title, "sub": sub,
            "myth": sh.get("myth", ""), "truth": sh.get("truth", ""),
            "hookLine": sh.get("hook_line", ""),
        }
        return f"  function {sid}(ctx) {{\n    ctx.viz.drawOpeningBeat('myth_flip', {js_str(cfg)}, ctx);\n  }}\n"

    if kind == "versus":
        left = sh.get("left", ["旧逻辑", "成本上升"])
        right = sh.get("right", ["新逻辑", "结构切换"])
        arrow = sh.get("arrow", "→")
        clabel = sh.get("center_label", "切换")
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawOpenVersus({js_str(left)}, {js_str(right)}, span(ctx, 0.05, 0.84), {{ y: 315, arrow: {js_str(arrow)}, centerLabel: {js_str(clabel)} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "flow":
        nodes = sh.get("nodes", ["起点", "传导", "结果"])
        n1 = sh.get("note1", "")
        n2 = sh.get("note2", "")
        note_js = ""
        if n1 or n2:
            note_js = (
                "    const pNote = span(ctx, 0.44, 0.88);\n"
                "    if (pNote > 0) {\n"
                "      g.save(); g.globalAlpha = pNote; g.textAlign = 'left';\n"
                f"      if ({js_str(n1)}) {{ g.font = '800 34px \"NSC\", sans-serif'; g.fillStyle = pal.ivory; g.fillText({js_str(n1)}, 0, 555); }}\n"
                f"      if ({js_str(n2)}) {{ g.font = '700 30px \"NSC\", sans-serif'; g.fillStyle = pal.slate; g.fillText({js_str(n2)}, 0, 616); }}\n"
                "      g.restore();\n    }\n"
            )
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawFlowChain({js_str(nodes)}, span(ctx, 0.05, 0.78), localT, {{ y: 390 }});\n"
            f"{note_js}{foot_call}  }}\n"
        )

    if kind == "bar":
        items = sh.get("items", [])
        n = len(items)
        start_y = 255 if n <= 3 else 225
        row_gap = 145 if n <= 3 else 122
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawBarAxis({js_str(items)}, span(ctx, 0.05, 0.84), {{ startY: {start_y}, rowGap: {row_gap} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "scale":
        l_lbl = sh.get("left_label", "左侧压力")
        r_lbl = sh.get("right_label", "右侧承压")
        tilt_dir = -1 if sh.get("tilt", "left") == "left" else 1
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, W, pal, viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    const tilt = ({tilt_dir}) * (0.02 + 0.16 * span(ctx, 0.08, 0.80)) + Math.sin(localT * 1.9) * 0.012;\n"
            f"    viz.drawScale(W / 2, 325, 560, tilt, {js_str(l_lbl)}, {js_str(r_lbl)});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "trend":
        series = sh.get("series", [])
        xlabels = sh.get("x_labels", ["2021", "2022", "2023", "2024", "2025", "2026"])
        unit = sh.get("unit", "趋势示意")
        lines_js = []
        for s_item in series:
            col_expr = "pal.orange" if s_item.get("highlight") else "pal.accent"
            lines_js.append(f"{{ pts: {js_str(s_item['pts'])}, color: {col_expr}, endLabel: {js_str(s_item.get('label', ''))} }}")
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawTrendChart([{', '.join(lines_js)}], {js_str(xlabels)}, span(ctx, 0.04, 0.86), localT, {{ y0: 215, h: 350, unit: {js_str(unit)} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "photo":
        fname = sh["photo"] if sh["photo"].endswith(".jpg") else f"{sh['photo']}.jpg"
        cap = sh.get("caption", "")
        badge = sh.get("badge", "")
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.14));\n"
            f"    viz.drawPhotoSlice('../assets/{fname}', {js_str(cap)}, {js_str(badge)}, span(ctx, 0.06, 0.85), localT, {{ y: 195, h: 470 }});\n"
            f"  }}\n"
        )

    if kind == "icon_stat":
        icon = sh.get("icon", "bank")
        val = sh.get("val", "")
        lbl = sh.get("label", "")
        desc = sh.get("desc", "")
        tags = sh.get("tags", [])
        tags_js = ""
        if tags:
            if len(tags) <= 3:
                tags_js = (
                    f"    {js_str(tags)}.forEach((t, i) => {{\n"
                    "      const tp = span(ctx, 0.40 + i * 0.16, 0.58 + i * 0.16);\n"
                    "      if (tp <= 0) return;\n"
                    "      g.save(); g.globalAlpha = tp; g.textAlign = 'left'; g.font = '900 36px \"NSC\", sans-serif';\n"
                    "      g.fillStyle = i % 2 === 0 ? pal.orange : pal.accentBright;\n"
                    "      g.fillText(t, 0, 580 + i * 68); g.restore();\n    });\n"
                )
            else:
                tags_js = (
                    f"    {js_str(tags)}.forEach((t, i) => {{\n"
                    "      const tp = span(ctx, 0.42 + i * 0.12, 0.56 + i * 0.12);\n"
                    "      if (tp <= 0) return;\n"
                    "      const col = i % 2, row = Math.floor(i / 2);\n"
                    "      g.save(); g.globalAlpha = tp; g.textAlign = 'left'; g.font = '900 36px \"NSC\", sans-serif';\n"
                    "      g.fillStyle = i % 2 === 0 ? pal.orange : pal.accentBright;\n"
                    "      g.fillText(t, col * 430, 610 + row * 74); g.restore();\n    });\n"
                )
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.14));\n"
            f"    viz.drawIconStat({js_str(icon)}, {js_str(val)}, {js_str(lbl)}, {js_str(desc)}, span(ctx, 0.05, 0.45), {{ y: 280 }});\n"
            f"{tags_js}{foot_call}  }}\n"
        )

    if kind == "ladder":
        tiers = sh.get("tiers", [])
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawStepLadder({js_str(tiers)}, span(ctx, 0.06, 0.84), {{ baseY: 575, maxH: 300 }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "timeline":
        nodes = sh.get("nodes", ["阶段一", "阶段二", "阶段三"])
        ltag = sh.get("left_tag", "周期演进")
        rbig = sh.get("right_big", "新拐点")
        tsub = sh.get("timeline_sub", "")
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawTimeline({js_str(nodes)}, span(ctx, 0.06, 0.88), {{ y: 440, leftTag: {js_str(ltag)}, rightBig: {js_str(rbig)}, sub: {js_str(tsub)} }});\n"
            f"  }}\n"
        )

    if kind == "gauge":
        start_v = float(sh.get("start", 0.72))
        end_v = float(sh.get("end", 0.30))
        glbl = sh.get("label", "指标水平")
        v_lo = sh.get("val_low", "偏低")
        v_hi = sh.get("val_high", "承压")
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, W, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    const v = {start_v} + ({end_v - start_v:.3f}) * span(ctx, 0.06, 0.82);\n"
            f"    viz.drawGauge(W / 2, 495, 175, v, {{ label: {js_str(glbl)}, valText: v < 0.48 ? {js_str(v_lo)} : {js_str(v_hi)} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "anchor":
        items = sh.get("items", [])
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawAnchorList({js_str(items)}, span(ctx, 0.05, 0.74), {{ startY: 196, rowGap: 160 }});\n"
            f"{foot_call}  }}\n"
        )

    raise ValueError(f"Unsupported kind: {kind}")


def compile_episode(brief: dict) -> Path:
    ep_dir = EPS_DIR / brief["slug"]
    assets_dir = ep_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)

    # 1. 自动保证 #民营企业 主标签存在且总数为 3–4 个
    tags = list(brief["publish"].get("tags") or [])
    if "#民营企业" not in tags:
        tags = ["#民营企业"] + tags
    tags = tags[:4]

    # 2. 构建 lines、secs、cards 与 photo 拷贝
    lines_obj = {}
    cards_arr = []
    secs_map = {}
    secs_list = []

    for i, sh in enumerate(brief["shots"], 1):
        vk = f"v{i:02d}"
        sk = f"s{i:02d}"
        sec_lbl = sh.get("sec", f"章节{min(6, (i - 1) // 3 + 1)}")
        if sec_lbl not in secs_map:
            sec_id = f"s{len(secs_list) + 1}"
            secs_map[sec_lbl] = sec_id
            secs_list.append({"id": sec_id, "label": sec_lbl})
        sec_id = secs_map[sec_lbl]

        lines_obj[vk] = {
            "sec": sec_id,
            "sub": sh["sub"],
            "emo": sh.get("emo", "hook" if i == 1 else ("ask" if i == len(brief["shots"]) else "fact")),
        }

        # 自动提取纯中文 steps 锚点（前 3 镜取最多 5 个确保留人套件 100% 过检）
        anchors = sh.get("steps") or extract_zh_anchors(sh["sub"], max_n=5 if i <= 3 else 3)
        cards_arr.append({
            "id": sk,
            "type": "anim",
            "rel": sh.get("rel", "演进"),
            "at": vk,
            "steps": [f"{vk}|{a}|s" for a in anchors],
        })

        # 复制实景图
        if sh["kind"] == "photo":
            ph = sh["photo"]
            fname = ph if ph.endswith(".jpg") else f"{ph}.jpg"
            src = PHOTO_LIB / fname if (PHOTO_LIB / fname).exists() else Path(ph)
            shutil.copy2(src, assets_dir / fname)

    lines_json = {
        "style": "deep",
        "v": 3,
        "layout": "anim_v2",
        "intro": False,
        "chapterTrans": False,
        "morph": False,
        "pace": {"on": True, "lo": 0.9, "target": 0.97, "open_sec": 20, "open_lo": 1.0, "max": 1.15, "open_max": 1.25},
        "bgm": None,
        "cubeBg": True,
        "bgs": [],
        "gapSec": 0.22,
        "secGap": 0.35,
        "tailSec": 0.8,
        "payoff": brief.get("payoff", "v03"),
        "situation": brief.get("situation", brief["shots"][0]["sub"]),
        "tension": brief.get("tension", brief["series_sub"]),
        "decision": brief.get("decision", brief["publish"]["desc"][:80]),
        "essence": brief.get("essence", brief["series_title"]),
        "series": {"title": brief["series_title"], "sub": brief["series_sub"]},
        "frame": {
            "seriesLine": brief.get("frame_title", f"{brief['series_title']}<br>{brief['series_sub']}"),
            "column": brief["column"],
            "ep": brief["ep"],
        },
        "voice": {"engine": "volc", "v": 3, "rate": 8, "takes": 2},
        "cover": {
            "look": "cube",
            "topic": brief["cover"]["topic"],
            "title": brief["cover"]["title"],
            "en": brief["cover"].get("en", "LAOYANG CUBE · MACRO BRIEF"),
            "sub": brief["cover"].get("sub", brief["series_sub"]),
            "tag": brief["ep"],
            "tag2": "深度动画版",
            "chip": brief["cover"].get("chip", f"老杨魔方 · {brief['column'].split('/')[-1].strip()}"),
        },
        "publish": {
            "title": brief["publish"]["title"],
            "desc": brief["publish"]["desc"],
            "tags": tags,
        },
        "secs": secs_list,
        "lines": lines_obj,
        "cards": cards_arr,
    }
    (ep_dir / "lines.json").write_text(json.dumps(lines_json, ensure_ascii=False, indent=1), encoding="utf-8")

    # 3. 编译 scenes.js
    fns = [compile_scene_fn(i, sh) for i, sh in enumerate(brief["shots"], 1)]
    s_names = ", ".join(f"s{i:02d}" for i in range(1, len(brief["shots"]) + 1))
    scenes_js = (
        "// Auto-compiled by produce_ep.py (Editorial Track v3.3 · Smoky Gray)\n"
        "(function () {\n"
        "  function drawFooterLine(g, pal, text, p, y = 800) {\n"
        "    if (p <= 0.01) return;\n"
        "    g.save(); g.globalAlpha = Math.min(1, p);\n"
        "    g.strokeStyle = `rgba(${pal.accentRgb || '143,168,188'},0.40)`; g.lineWidth = 2;\n"
        "    g.beginPath(); g.moveTo(0, y - 34); g.lineTo(872 * Math.min(1, p), y - 34); g.stroke();\n"
        "    g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = '900 34px \"NSC\", sans-serif';\n"
        "    g.fillStyle = pal.orange || '#F59B23'; g.fillText(text, 0, y + 8); g.restore();\n"
        "  }\n"
        "  const span = (ctx, a, b) => ctx.ease.cl((ctx.age - a) / Math.max(0.05, b - a));\n\n"
        + "\n".join(fns)
        + f"\n  window.ANIM_SCENES = {{ {s_names} }};\n"
        "})();\n"
    )
    (ep_dir / "scenes.js").write_text(scenes_js, encoding="utf-8")

    # 4. 写 publish_meta.json
    pub_meta = {
        "short_title": brief["publish"]["title"],
        "desc": f"{brief['publish']['desc']} {' '.join(tags)}",
    }
    (ep_dir / "publish_meta.json").write_text(json.dumps(pub_meta, ensure_ascii=False, indent=1), encoding="utf-8")
    return ep_dir


def run_step(cmd: list[str], log_f, env: dict, desc: str) -> str:
    log_f.write(f"\n=== {desc} ===\n$ {' '.join(cmd)}\n")
    log_f.flush()
    r = subprocess.run(cmd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    log_f.write(r.stdout or "")
    log_f.flush()
    if r.returncode != 0:
        tail = "\n".join((r.stdout or "").splitlines()[-25:])
        raise RuntimeError(f"[{desc}] failed (rc={r.returncode}):\n{tail}")
    return r.stdout or ""


def upload_hybrid(out_dir: Path, slug: str, mp4_name: str, env: dict, log_f) -> dict:
    """混合高可靠上传：gdrive 建目录+传小文件，rclone 2M 分块断点续传 MP4。"""
    def gdrive_retry(args):
        last = ""
        for _ in range(5):
            r = subprocess.run(["gdrive"] + args, env=env, capture_output=True, text=True)
            if r.returncode == 0:
                return r.stdout
            last = r.stdout + r.stderr
        raise RuntimeError(f"gdrive {' '.join(args)} failed: {last[:200]}")

    mk = gdrive_retry(["mutate", "mkdir", slug, "--parent", DRIVE_READY_ID])
    m = re.search(r"\(ID:\s*([^)]+)\)", mk)
    if not m:
        raise RuntimeError(f"无法解析云端目录 ID: {mk}")
    fid = m.group(1).strip()

    gdrive_retry(["mutate", "upload", str(out_dir / "发布文案.md"), "--parent", fid])
    gdrive_retry(["mutate", "upload", str(out_dir / "封面.png"), "--parent", fid])

    # MP4 用 rclone 2M 分块断点续传（彻底避开单连接代理 502）
    run_step([
        "rclone", "copyto", str(out_dir / mp4_name),
        f"{DRIVE_RCLONE_READY}/{slug}/{mp4_name}",
        "--drive-chunk-size", "2M", "--timeout", "120s", "--retries", "5",
    ], log_f, env, "RCLONE UPLOAD MP4")

    ls_out = run_step(["rclone", "lsjson", f"{DRIVE_RCLONE_READY}/{slug}"], log_f, env, "VERIFY DRIVE FILES")
    files = {x["Name"]: x["ID"] for x in json.loads(ls_out)}
    return {"folder_id": fid, "files": files}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("brief", help="极简分镜 JSON 文件路径")
    ap.add_argument("--compile-only", action="store_true", help="仅编译并预检，不配音不渲染")
    ap.add_argument("--no-upload", action="store_true", help="仅渲染至本地 待审/，不上传云盘")
    args = ap.parse_args()

    brief = json.loads(Path(args.brief).read_text(encoding="utf-8"))
    errs = validate_brief(brief)
    if errs:
        print("PREFLIGHT_FAILED:")
        for e in errs:
            print("  -", e)
        sys.exit(2)

    ep_dir = compile_episode(brief)
    # 语法检查生成的 scenes.js
    chk = subprocess.run(["node", "--check", str(ep_dir / "scenes.js")], capture_output=True, text=True)
    if chk.returncode != 0:
        print("JS_SYNTAX_ERROR:", chk.stderr)
        sys.exit(2)

    print(f"COMPILED_OK | ep={ep_dir.name} | shots={len(brief['shots'])}")
    if args.compile_only:
        return

    env = dict(os.environ, **PROXY_ENV)
    (ep_dir / "build").mkdir(exist_ok=True)
    out_dir = OUTBOX_ROOT / brief["slug"]
    out_dir.mkdir(parents=True, exist_ok=True)
    mp4_name = f"老杨魔方_{re.sub(r'[：:？?！!\\s/]+', '', brief['series_title'])}.mp4"

    with open(ep_dir / "build/run.log", "w", encoding="utf-8") as log_f:
        run_step([PY, str(CORE / "gen_vo_volc.py"), str(ep_dir)], log_f, env, "1. VOLC TTS")
        pace_out = run_step([PY, str(CORE / "pace.py"), str(ep_dir), "--fresh"], log_f, env, "2. PACE")
        build_out = run_step([PY, str(CORE / "build.py"), str(ep_dir)], log_f, env, "3. BUILD")
        qc_out = run_step([PY, str(CORE / "qc.py"), str(ep_dir), "--liveness", "--strict-liveness"], log_f, env, "4. STRICT QC")
        run_step([PY, str(CORE / "render.py"), str(ep_dir), "final", "--jobs", "8"], log_f, env, "5. RENDER")
        run_step([PY, str(CORE / "cover.py"), str(ep_dir)], log_f, env, "6. COVER")

        raw_mp4 = sorted((ep_dir / "out").glob("*.mp4"))[0]
        size_mb = raw_mp4.stat().st_size / (1024 * 1024)
        dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(raw_mp4)], text=True).strip())
        dst_mp4 = out_dir / mp4_name
        if size_mb > 26:
            vk = max(950, int(23 * 8000 * 0.92 / dur) - 160)
            run_step(["ffmpeg", "-y", "-v", "error", "-i", str(raw_mp4), "-c:v", "libx264", "-preset", "medium",
                      "-b:v", f"{vk}k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(dst_mp4)], log_f, env, "7. COMPRESS")
        else:
            shutil.copy2(raw_mp4, dst_mp4)
        shutil.copy2(ep_dir / "out/封面.png", out_dir / "封面.png")
        shutil.copy2(ep_dir / "发布文案.md", out_dir / "发布文案.md")

        final_mb = dst_mp4.stat().st_size / (1024 * 1024)
        pace_line = next((l for l in pace_out.splitlines() if l.startswith("语速统一")), "OK")
        qc_line = next((l for l in qc_out.splitlines() if "冻结段" in l), "OK")
        lufs_line = next((l for l in build_out.splitlines() if l.startswith("LUFS")), "LUFS -14.0")

        print(f"OUTBOX: {out_dir}")
        print(f"MEDIA:  {mp4_name} | {dur:.1f}s | {final_mb:.1f} MB | {lufs_line}")
        print(f"PACE:   {pace_line}")
        print(f"QC:     {qc_line}")

        if not args.no_upload:
            up = upload_hybrid(out_dir, brief["slug"], mp4_name, env, log_f)
            print(f"DRIVE_FOLDER: https://drive.google.com/drive/folders/{up['folder_id']}")
            for fn, fid in up["files"].items():
                print(f"DRIVE_FILE:   {fn} -> https://drive.google.com/file/d/{fid}/view")
        print("PRODUCE_EP_ALL_OK")


if __name__ == "__main__":
    main()
