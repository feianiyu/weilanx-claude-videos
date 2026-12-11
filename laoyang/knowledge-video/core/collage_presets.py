#!/usr/bin/env python3
"""Collage Track v1 · 四大财经杂志纸艺拼贴色温套件与近 N 期防撞肤路由。"""
from __future__ import annotations

import hashlib
import json
import os
from typing import Any


def _hex_to_rgb_str(h: str) -> str:
    s = h.strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    r, g, b = int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)
    return f"{r},{g},{b}"


def _make_preset(
    *,
    pid: str,
    name: str,
    light: bool,
    bg: str,
    paper: str,
    paper2: str,
    kraft: str,
    ink: str,
    ink2: str,
    muted: str,
    accent: str,
    accent2: str,
    highlight: str,
    tape: str,
    audio_style: str,
    sub_bg: str,
    border: str,
    paper_ink: str = "#1B1917",
) -> dict[str, Any]:
    return {
        "id": pid,
        "name": name,
        "light": light,
        "bg": bg,
        "paper": paper,
        "paper2": paper2,
        "kraft": kraft,
        "ink": ink,
        "ink2": ink2,
        "muted": muted,
        "accent": accent,
        "accent2": accent2,
        "highlight": highlight,
        "tape": tape,
        "audio_style": audio_style,
        "sub_bg": sub_bg,
        "border": border,
        "paper_ink": paper_ink,
        "bg_rgb": _hex_to_rgb_str(bg),
        "paper_rgb": _hex_to_rgb_str(paper),
        "kraft_rgb": _hex_to_rgb_str(kraft),
        "ink_rgb": _hex_to_rgb_str(ink),
        "accent_rgb": _hex_to_rgb_str(accent),
        "accent2_rgb": _hex_to_rgb_str(accent2),
        "highlight_rgb": _hex_to_rgb_str(highlight),
    }


PRESETS: dict[str, dict[str, Any]] = {
    "newsprint_red": _make_preset(
        pid="newsprint_red",
        name="财经报刊 · 暖米新闻纸×朱砂红",
        light=True,
        bg="#F3EDE2",
        paper="#FAF6EE",
        paper2="#EAE1D1",
        kraft="#DFD2BC",
        ink="#1B1917",
        ink2="#4A453E",
        muted="#7A7267",
        accent="#D13B24",
        accent2="#245580",
        highlight="#F7D959",
        tape="rgba(235,222,192,0.74)",
        audio_style="newsprint-crisp",
        sub_bg="rgba(250,246,238,0.95)",
        border="rgba(27,25,23,0.16)",
        paper_ink="#1B1917",
    ),
    "kraft_cobalt": _make_preset(
        pid="kraft_cobalt",
        name="档案卷宗 · 牛皮纸×普鲁士蓝",
        light=True,
        bg="#E6D8C1",
        paper="#F6EFE2",
        paper2="#D9C7AA",
        kraft="#CCB38E",
        ink="#1C1A17",
        ink2="#463F36",
        muted="#706557",
        accent="#1B4F8A",
        accent2="#C94A28",
        highlight="#F2C94C",
        tape="rgba(246,238,220,0.72)",
        audio_style="kraft-warm",
        sub_bg="rgba(246,239,226,0.95)",
        border="rgba(28,26,23,0.18)",
        paper_ink="#1C1A17",
    ),
    "charcoal_amber": _make_preset(
        pid="charcoal_amber",
        name="夜幕特刊 · 深炭卡纸×荧光橘",
        light=False,
        bg="#191817",
        paper="#F2ECE1",
        paper2="#272523",
        kraft="#35312C",
        ink="#F4EFE6",
        ink2="#CFC8BC",
        muted="#958E83",
        accent="#FF6A2B",
        accent2="#46B3E6",
        highlight="#FFD23F",
        tape="rgba(232,218,188,0.58)",
        audio_style="charcoal-lofi",
        sub_bg="rgba(28,26,24,0.94)",
        border="rgba(244,239,230,0.16)",
        paper_ink="#191817",
    ),
    "cotton_emerald": _make_preset(
        pid="cotton_emerald",
        name="智库棉纸 · 冷灰棉纸×墨绿",
        light=True,
        bg="#E9ECE9",
        paper="#F8FAF8",
        paper2="#DCE1DC",
        kraft="#CDD5CC",
        ink="#171D19",
        ink2="#404C44",
        muted="#6B786F",
        accent="#186A4B",
        accent2="#D4522A",
        highlight="#E8E35A",
        tape="rgba(240,237,224,0.75)",
        audio_style="cotton-acoustic",
        sub_bg="rgba(248,250,248,0.95)",
        border="rgba(23,29,25,0.16)",
        paper_ink="#171D19",
    ),
}

ALL_PRESET_IDS = ("newsprint_red", "kraft_cobalt", "charcoal_amber", "cotton_emerald")

PRESET_KEYWORDS: dict[str, tuple[str, ...]] = {
    "newsprint_red": (
        "顺差", "出口", "外贸", "汇率", "美元", "结汇", "关税", "贸易",
        "通胀", "物价", "消费", "社零", "市场", "财经", "新闻", "热议",
    ),
    "kraft_cobalt": (
        "财税", "财政", "税改", "央地", "转移支付", "预算", "制度", "政策",
        "研报", "白皮书", "社保", "补贴", "法案", "合规", "税务", "清欠",
    ),
    "charcoal_amber": (
        "危机", "债务", "地方债", "违约", "城投", "赤字", "风险", "预警",
        "暴雷", "爆雷", "崩盘", "塌陷", "悬崖", "冲击", "警示", "硬账本",
    ),
    "cotton_emerald": (
        "产业", "制造", "出海", "绿电", "能源", "银行", "息差", "供应链",
        "资本", "投资", "企业", "民企", "老板", "现金流", "利润", "升级",
    ),
}


def get_preset(preset_id: str | None) -> dict[str, Any] | None:
    if not preset_id:
        return None
    key = str(preset_id).strip()
    if key in PRESETS:
        return dict(PRESETS[key])
    return None


def _extract_explicit_id(lines_data: dict[str, Any] | None) -> str | None:
    if not isinstance(lines_data, dict):
        return None
    for k in ("preset", "collagePreset"):
        v = lines_data.get(k)
        if isinstance(v, str) and v.strip() in PRESETS:
            return v.strip()
        if isinstance(v, dict):
            vid = str(v.get("id", "")).strip()
            if vid in PRESETS:
                return vid
    return None


def _collect_topic_text(lines_data: dict[str, Any] | None) -> str:
    if not isinstance(lines_data, dict):
        return ""
    ser = lines_data.get("series")
    if not isinstance(ser, dict):
        ser = {}
    fr = lines_data.get("frame")
    if not isinstance(fr, dict):
        fr = {}
    parts = [
        str(ser.get("title") or ""),
        str(ser.get("sub") or ""),
        str(fr.get("column") or ""),
    ]
    return " ".join(parts).lower()


def _rank_presets(text: str, seed_key: str) -> list[str]:
    h = int(hashlib.sha1(seed_key.encode("utf-8", "ignore")).hexdigest()[:8], 16)
    scored: list[tuple[int, int, str]] = []
    for idx, pid in enumerate(ALL_PRESET_IDS):
        score = sum(1 for kw in PRESET_KEYWORDS[pid] if kw in text)
        tie = -((h + idx * 7) % 13)
        scored.append((score, tie, pid))
    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return [pid for _, _, pid in scored]


def _recent_collage_presets(ep_dir: str, n_avoid: int = 3) -> list[str]:
    if n_avoid <= 0 or not ep_dir:
        return []
    abs_ep = os.path.abspath(ep_dir)
    parent = os.path.dirname(abs_ep)
    if not parent or not os.path.isdir(parent):
        return []

    candidates: list[tuple[float, str, dict[str, Any]]] = []
    try:
        entries = os.listdir(parent)
    except OSError:
        return []

    for name in entries:
        dpath = os.path.join(parent, name)
        if not os.path.isdir(dpath) or os.path.abspath(dpath) == abs_ep:
            continue
        lpath = os.path.join(dpath, "lines.json")
        if not os.path.isfile(lpath):
            continue
        try:
            mtime = os.path.getmtime(lpath)
            with open(lpath, "r", encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, ValueError, TypeError):
            continue
        if not isinstance(data, dict) or data.get("layout") != "collage_v1":
            continue
        candidates.append((mtime, dpath, data))

    candidates.sort(key=lambda x: x[0], reverse=True)
    recent: list[str] = []
    for _, dpath, data in candidates[:n_avoid]:
        exp = _extract_explicit_id(data)
        if exp:
            recent.append(exp)
            continue
        meta_pid = None
        mpath = os.path.join(dpath, "build", "meta.json")
        if os.path.isfile(mpath):
            try:
                mdata = json.load(open(mpath, "r", encoding="utf-8"))
                if isinstance(mdata, dict):
                    mp = str(mdata.get("collage_preset") or "").strip()
                    if mp in PRESETS:
                        meta_pid = mp
            except (OSError, ValueError, TypeError):
                pass
        if meta_pid:
            recent.append(meta_pid)
        else:
            txt = _collect_topic_text(data)
            recent.append(_rank_presets(txt, os.path.basename(dpath))[0])
    return recent


def pick_collage_preset(
    ep_dir: str,
    lines_data: dict[str, Any] | None,
    n_avoid: int = 3,
) -> dict[str, Any]:
    """智能选择 Collage Track v1 纸艺色温套件：
    1) lines_data 显式指定 preset / collagePreset 且有效 → 直接采用；
    2) 否则按选题关键词打分，并避开同级目录最近 n_avoid 期 Collage 已用色温。
    """
    explicit = _extract_explicit_id(lines_data)
    if explicit:
        return dict(PRESETS[explicit])

    txt = _collect_topic_text(lines_data)
    seed_key = os.path.basename(os.path.abspath(ep_dir)) if ep_dir else (txt or "collage")
    ranked = _rank_presets(txt, seed_key)
    recent = _recent_collage_presets(ep_dir, n_avoid=n_avoid)

    for pid in ranked:
        if pid not in recent:
            return dict(PRESETS[pid])

    dedup_recent: list[str] = []
    for pid in recent:
        if pid in PRESETS and pid not in dedup_recent:
            dedup_recent.append(pid)
    if dedup_recent:
        return dict(PRESETS[dedup_recent[-1]])
    return dict(PRESETS[ranked[0]])


def build_preset_css(preset: dict[str, Any]) -> str:
    """生成注入 shell_collage.html（/*@COLLAGE_PRESET_CSS*/）的 CSS 变量块。"""
    p = preset if isinstance(preset, dict) and "bg" in preset else PRESETS["newsprint_red"]
    bg_rgb = p.get("bg_rgb") or _hex_to_rgb_str(p["bg"])
    paper_rgb = p.get("paper_rgb") or _hex_to_rgb_str(p["paper"])
    kraft_rgb = p.get("kraft_rgb") or _hex_to_rgb_str(p["kraft"])
    ink_rgb = p.get("ink_rgb") or _hex_to_rgb_str(p["ink"])
    acc_rgb = p.get("accent_rgb") or _hex_to_rgb_str(p["accent"])
    acc2_rgb = p.get("accent2_rgb") or _hex_to_rgb_str(p["accent2"])
    hi_rgb = p.get("highlight_rgb") or _hex_to_rgb_str(p["highlight"])

    return (
        ":root{\n"
        f"  --col-bg:{p['bg']};\n"
        f"  --col-paper:{p['paper']};\n"
        f"  --col-paper2:{p['paper2']};\n"
        f"  --col-kraft:{p['kraft']};\n"
        f"  --col-ink:{p['ink']};\n"
        f"  --col-ink2:{p['ink2']};\n"
        f"  --col-muted:{p['muted']};\n"
        f"  --col-accent:{p['accent']};\n"
        f"  --col-accent2:{p['accent2']};\n"
        f"  --col-highlight:{p['highlight']};\n"
        f"  --col-tape:{p['tape']};\n"
        f"  --col-sub-bg:{p['sub_bg']};\n"
        f"  --col-border:{p['border']};\n"
        f"  --col-paper-ink:{p.get('paper_ink', '#1B1917')};\n"
        f"  --col-bg-rgb:{bg_rgb};\n"
        f"  --col-paper-rgb:{paper_rgb};\n"
        f"  --col-kraft-rgb:{kraft_rgb};\n"
        f"  --col-ink-rgb:{ink_rgb};\n"
        f"  --col-accent-rgb:{acc_rgb};\n"
        f"  --col-accent2-rgb:{acc2_rgb};\n"
        f"  --col-highlight-rgb:{hi_rgb};\n"
        "}\n"
    )
