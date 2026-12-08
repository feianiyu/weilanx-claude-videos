#!/usr/bin/env python3
"""Dossier Track v2 · 五大三维题材套件（配色 × 动态底纹 × 程序化音色）与近 N 期防撞肤路由。"""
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
    surface: str,
    surface2: str,
    ink: str,
    ink2: str,
    muted: str,
    accent: str,
    accent2: str,
    amber: str,
    pattern: str,
    audio_style: str,
    sub_bg: str,
    border: str,
    bar_bg: str,
    paper: str = "#F3EEE4",
    paper_ink: str = "#18191D",
) -> dict[str, Any]:
    return {
        "id": pid,
        "name": name,
        "light": light,
        "bg": bg,
        "surface": surface,
        "surface2": surface2,
        "ink": ink,
        "ink2": ink2,
        "muted": muted,
        "accent": accent,
        "accent2": accent2,
        "amber": amber,
        "pattern": pattern,
        "audio_style": audio_style,
        "sub_bg": sub_bg,
        "border": border,
        "bar_bg": bar_bg,
        "paper": paper,
        "paper_ink": paper_ink,
        "bg_rgb": _hex_to_rgb_str(bg),
        "surface_rgb": _hex_to_rgb_str(surface),
        "ink_rgb": _hex_to_rgb_str(ink),
        "accent_rgb": _hex_to_rgb_str(accent),
        "accent2_rgb": _hex_to_rgb_str(accent2),
        "amber_rgb": _hex_to_rgb_str(amber),
    }


PRESETS: dict[str, dict[str, Any]] = {
    "seismic_alert": _make_preset(
        pid="seismic_alert",
        name="危机预警 · 熔岩炭黑",
        light=False,
        bg="#0E0F12",
        surface="#16181F",
        surface2="#1D202A",
        ink="#F2EFE9",
        ink2="#CFCBC2",
        muted="#8E94A3",
        accent="#E0532C",
        accent2="#4A8FE7",
        amber="#F2A83B",
        pattern="seismic_grid",
        audio_style="dark-tension",
        sub_bg="rgba(14,15,18,0.92)",
        border="rgba(242,239,233,0.14)",
        bar_bg="rgba(14,15,18,0.78)",
    ),
    "policy_brief": _make_preset(
        pid="policy_brief",
        name="政策研报 · 深海蓝图",
        light=False,
        bg="#091322",
        surface="#101F36",
        surface2="#162B4A",
        ink="#EEF4FC",
        ink2="#C2D2E8",
        muted="#829AB8",
        accent="#F5A623",
        accent2="#5BB5F5",
        amber="#F5A623",
        pattern="blueprint_grid",
        audio_style="analytical-pulse",
        sub_bg="rgba(9,19,34,0.93)",
        border="rgba(238,244,252,0.15)",
        bar_bg="rgba(9,19,34,0.80)",
    ),
    "capital_grid": _make_preset(
        pid="capital_grid",
        name="产业资本 · 墨玉雷达",
        light=False,
        bg="#081716",
        surface="#0F2523",
        surface2="#163431",
        ink="#ECF7F5",
        ink2="#BAD6D1",
        muted="#7A9F99",
        accent="#2ED99B",
        accent2="#F07C3E",
        amber="#F07C3E",
        pattern="radar_rings",
        audio_style="stealth-radar",
        sub_bg="rgba(8,23,22,0.93)",
        border="rgba(236,247,245,0.15)",
        bar_bg="rgba(8,23,22,0.80)",
    ),
    "macro_chronicle": _make_preset(
        pid="macro_chronicle",
        name="历史周期 · 暗古铜胶片",
        light=False,
        bg="#13100E",
        surface="#1E1916",
        surface2="#2A221D",
        ink="#F4EFE8",
        ink2="#D5C8B9",
        muted="#9B8C7D",
        accent="#D89C4A",
        accent2="#C9533C",
        amber="#E5B263",
        pattern="film_grain_beams",
        audio_style="cinematic-drift",
        sub_bg="rgba(19,16,14,0.93)",
        border="rgba(244,239,232,0.15)",
        bar_bg="rgba(19,16,14,0.80)",
    ),
    "paper_special": _make_preset(
        pid="paper_special",
        name="智库特刊 · 印刷米纸",
        light=True,
        bg="#F4EFE6",
        surface="#EBE4D6",
        surface2="#E1D8C6",
        ink="#1A1815",
        ink2="#4C473F",
        muted="#6E675C",
        accent="#C7411A",
        accent2="#2F5F9E",
        amber="#B46A10",
        pattern="paper_lines",
        audio_style="editorial-minimal",
        sub_bg="rgba(244,239,230,0.96)",
        border="rgba(26,24,21,0.16)",
        bar_bg="rgba(244,239,230,0.88)",
        paper="#FAF7F0",
        paper_ink="#1A1815",
    ),
}

DARK_PRESET_IDS = ("seismic_alert", "policy_brief", "capital_grid", "macro_chronicle")
ALL_PRESET_IDS = DARK_PRESET_IDS + ("paper_special",)

PAPER_TRIGGER_KEYWORDS = ("特刊", "原文复盘", "白皮书", "报告复盘", "原文精读")

PRESET_KEYWORDS: dict[str, tuple[str, ...]] = {
    "seismic_alert": (
        "危机", "债务", "地方债", "塌陷", "预警", "违约", "城投", "赤字",
        "崩盘", "爆雷", "暴雷", "风险", "冲击", "化债", "硬账本", "悬崖",
        "警报", "断裂", "惠誉", "imf", "评级", "腰斩",
    ),
    "policy_brief": (
        "财税", "政策", "研报", "税改", "央地", "预算", "财政", "法规",
        "制度", "改革", "方案", "税收", "转移支付", "补贴", "社保", "央行",
        "货币政策", "智库", "磋商", "条例",
    ),
    "capital_grid": (
        "产业", "资本", "金融", "博弈", "银行", "息差", "供应链", "出海",
        "绿电", "算力", "token", "股市", "投资", "融资", "估值", "芯片",
        "巨头", "商业", "生意", "钱流向", "外资", "并购", "盈利",
    ),
    "macro_chronicle": (
        "历史", "周期", "长线", "推演", "人口", "结构", "十年", "百年",
        "时代", "变迁", "复盘", "兴衰", "康波", "转型", "趋势", "未来",
        "预测", "2027", "2030", "长周期", "代际",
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
    for k in ("preset", "dossierPreset"):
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


def _rank_dark_presets(text: str, seed_key: str) -> list[str]:
    h = int(hashlib.sha1(seed_key.encode("utf-8", "ignore")).hexdigest()[:8], 16)
    scored: list[tuple[int, int, str]] = []
    for idx, pid in enumerate(DARK_PRESET_IDS):
        score = sum(1 for kw in PRESET_KEYWORDS[pid] if kw in text)
        # 确定性次级排序：同分时按目录名哈希分散，避免永远落到第一个
        tie = -((h + idx * 7) % 13)
        scored.append((score, tie, pid))
    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return [pid for _, _, pid in scored]


def _recent_dossier_presets(ep_dir: str, n_avoid: int = 3) -> list[str]:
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
        if not isinstance(data, dict) or data.get("layout") != "dossier_v1":
            continue
        candidates.append((mtime, dpath, data))

    candidates.sort(key=lambda x: x[0], reverse=True)
    recent: list[str] = []
    for _, dpath, data in candidates[:n_avoid]:
        exp = _extract_explicit_id(data)
        if exp:
            recent.append(exp)
            continue
        # 若该期已构建，优先读取 build/meta.json 记录的实际套件 ID，避免连续同题材自动顺延撞肤
        meta_pid = None
        mpath = os.path.join(dpath, "build", "meta.json")
        if os.path.isfile(mpath):
            try:
                mdata = json.load(open(mpath, "r", encoding="utf-8"))
                if isinstance(mdata, dict):
                    mp = str(mdata.get("dossier_preset") or "").strip()
                    if mp in PRESETS:
                        meta_pid = mp
            except (OSError, ValueError, TypeError):
                pass
        if meta_pid:
            recent.append(meta_pid)
        else:
            txt = _collect_topic_text(data)
            if any(kw in txt for kw in PAPER_TRIGGER_KEYWORDS):
                recent.append("paper_special")
            else:
                recent.append(_rank_dark_presets(txt, os.path.basename(dpath))[0])
    return recent


def pick_dossier_preset(
    ep_dir: str,
    lines_data: dict[str, Any] | None,
    n_avoid: int = 3,
) -> dict[str, Any]:
    """智能选择 Dossier Track v2 题材套件：
    1) lines_data 显式指定 preset / dossierPreset 且有效 → 直接采用；
    2) 命中“特刊/原文复盘/白皮书” → 触发 paper_special；
    3) 否则对 4 套暗调套件打分，并避开同级目录最近 n_avoid 期 Dossier 已用皮肤。
    """
    explicit = _extract_explicit_id(lines_data)
    if explicit:
        return dict(PRESETS[explicit])

    txt = _collect_topic_text(lines_data)
    if any(kw in txt for kw in PAPER_TRIGGER_KEYWORDS):
        return dict(PRESETS["paper_special"])

    seed_key = os.path.basename(os.path.abspath(ep_dir)) if ep_dir else (txt or "dossier")
    ranked = _rank_dark_presets(txt, seed_key)
    recent = _recent_dossier_presets(ep_dir, n_avoid=n_avoid)

    for pid in ranked:
        if pid not in recent:
            return dict(PRESETS[pid])

    # 若全部 4 套都在最近列表中，按首次出现去重后选最久未用的那套
    dedup_recent: list[str] = []
    for pid in recent:
        if pid in PRESETS and pid in DARK_PRESET_IDS and pid not in dedup_recent:
            dedup_recent.append(pid)
    if dedup_recent:
        return dict(PRESETS[dedup_recent[-1]])
    return dict(PRESETS[ranked[0]])


def build_preset_css(preset: dict[str, Any]) -> str:
    """生成注入 shell_dossier.html（/*@DOSSIER_PRESET_CSS*/）的 CSS 变量块。"""
    p = preset if isinstance(preset, dict) and "bg" in preset else PRESETS["seismic_alert"]
    bg_rgb = p.get("bg_rgb") or _hex_to_rgb_str(p["bg"])
    ink_rgb = p.get("ink_rgb") or _hex_to_rgb_str(p["ink"])
    acc_rgb = p.get("accent_rgb") or _hex_to_rgb_str(p["accent"])
    acc2_rgb = p.get("accent2_rgb") or _hex_to_rgb_str(p["accent2"])
    amb_rgb = p.get("amber_rgb") or _hex_to_rgb_str(p["amber"])
    surf_rgb = p.get("surface_rgb") or _hex_to_rgb_str(p["surface"])

    return (
        ":root{\n"
        f"  --ds-bg:{p['bg']};\n"
        f"  --ds-surface:{p['surface']};\n"
        f"  --ds-surface2:{p['surface2']};\n"
        f"  --ds-ink:{p['ink']};\n"
        f"  --ds-ink2:{p['ink2']};\n"
        f"  --ds-muted:{p['muted']};\n"
        f"  --ds-accent:{p['accent']};\n"
        f"  --ds-accent2:{p['accent2']};\n"
        f"  --ds-amber:{p['amber']};\n"
        f"  --ds-sub-bg:{p['sub_bg']};\n"
        f"  --ds-border:{p['border']};\n"
        f"  --ds-bar-bg:{p['bar_bg']};\n"
        f"  --ds-paper:{p.get('paper', '#F3EEE4')};\n"
        f"  --ds-paper-ink:{p.get('paper_ink', '#18191D')};\n"
        f"  --ds-bg-rgb:{bg_rgb};\n"
        f"  --ds-surface-rgb:{surf_rgb};\n"
        f"  --ds-ink-rgb:{ink_rgb};\n"
        f"  --ds-accent-rgb:{acc_rgb};\n"
        f"  --ds-accent2-rgb:{acc2_rgb};\n"
        f"  --ds-amber-rgb:{amb_rgb};\n"
        "  --bg:var(--ds-bg);\n"
        "  --surface:var(--ds-surface);\n"
        "  --surface2:var(--ds-surface2);\n"
        "  --red:var(--ds-accent);\n"
        "  --blue:var(--ds-accent2);\n"
        "  --amber:var(--ds-amber);\n"
        "  --ink:var(--ds-ink);\n"
        "  --ink2:var(--ds-ink2);\n"
        "  --muted:var(--ds-muted);\n"
        "  --line:var(--ds-border);\n"
        "}\n"
    )
