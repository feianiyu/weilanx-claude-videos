#!/usr/bin/env python3
"""
老杨魔方 · Track 8 OS v7.0 / v8.1 节奏、双态切换、AV 耦合与视觉多样性硬预检门禁（Preflight Gate）
"""
import argparse
from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union
from urllib.parse import unquote

AnimTuple = Tuple[str, float, float, float]

MODE_ALPHA_BOUNDS = {
    "8A": (0.75, 0.85),
    "8B": (0.88, 0.95),
    "8C": (0.75, 0.85),
    "8C_jade": (0.75, 0.85),
    "8D": (0.00, 0.35),
}

MODE_ALIASES = {
    "8A": "8A", "black_gold": "8A",
    "8B": "8B", "paper_dossier": "8B", "paper": "8B",
    "8C": "8C", "policy_blue": "8C", "blue": "8C",
    "8C_jade": "8C_jade", "capital_jade": "8C_jade", "jade": "8C_jade",
    "8D": "8D", "cinematic_hud": "8D", "hud": "8D",
}


def normalize_mode(mode: str) -> str:
    key = MODE_ALIASES.get(str(mode or "8A").strip())
    if not key:
        raise ValueError(f"PREFLIGHT_FAIL: 未知 Track 8 OS 模式 '{mode}'（支持 8A/8B/8C/8C_jade/8D）")
    return key


def validate_timeline(
    hero_anims: Sequence[AnimTuple],
    vo_dur: float,
    min_open_sec: float = 11.5,
    min_cinema_sec: float = 8.0,
    min_scene_sec: float = 6.0,
    max_scene_sec: float = 20.5,
    mode: str = "8A",
) -> dict:
    if not hero_anims:
        raise ValueError("PREFLIGHT_FAIL: HERO_ANIMS 为空")

    norm_mode = normalize_mode(mode)
    a_min, a_max = MODE_ALPHA_BOUNDS[norm_mode]
    errors: List[str] = []
    cinema_windows: List[Tuple[float, float, float]] = []

    first_id, first_t0, _, _ = hero_anims[0]
    if first_t0 < min_open_sec:
        errors.append(f"开场实拍窗过短：{first_id} 在 {first_t0:.2f}s 入场（要求 >= {min_open_sec:.1f}s）")
    else:
        cinema_windows.append((0.0, first_t0, round(first_t0, 2)))

    total_anim_dur = 0.0
    for idx, (cid, t0, t1, alpha) in enumerate(hero_anims):
        dur = t1 - t0
        total_anim_dur += max(0.0, dur)
        if dur < min_scene_sec:
            errors.append(f"单幕过短：{cid} 时长 {dur:.2f}s < {min_scene_sec:.1f}s")
        if dur > max_scene_sec:
            errors.append(f"单幕过长防死停：{cid} 时长 {dur:.2f}s > {max_scene_sec:.1f}s，请拆幕或分段递进")
        if not (a_min <= alpha <= a_max):
            errors.append(f"{norm_mode} 舞台压暗越界：{cid} alpha={alpha:.2f}（要求 {a_min:.2f}–{a_max:.2f}）")
        if t1 > vo_dur + 0.2:
            errors.append(f"越界：{cid} 结束时间 {t1:.2f}s 超过口播总长 {vo_dur:.2f}s")

        if idx > 0:
            prev_id, _, prev_t1, _ = hero_anims[idx - 1]
            gap = t0 - prev_t1
            if gap < -0.02:
                errors.append(f"时间重叠：{prev_id}({prev_t1:.2f}s) 与 {cid}({t0:.2f}s) 重叠 {-gap:.2f}s")
            elif 0.05 < gap < min_cinema_sec:
                errors.append(
                    f"突兀实拍短闪：{prev_id}({prev_t1:.2f}s) -> {cid}({t0:.2f}s) 间隔仅 {gap:.2f}s"
                    f"（必须 <=0.05s 无缝连续，或 >= {min_cinema_sec:.1f}s 完整实拍窗）"
                )
            elif gap >= min_cinema_sec:
                cinema_windows.append((prev_t1, t0, round(gap, 2)))

    if errors:
        msg = f"PREFLIGHT_GATE_REJECTED（Track 8 OS {norm_mode} 节奏红线未通过）：\n" + "\n".join(f"  - {e}" for e in errors)
        raise ValueError(msg)

    groups = merge_dof_intervals(hero_anims)
    clean_ratio = max(0.0, 1.0 - total_anim_dur / max(1.0, vo_dur))
    return {
        "mode": norm_mode,
        "scenes": len(hero_anims),
        "seamless_groups": len(groups),
        "cinema_windows": cinema_windows,
        "min_cinema_window": min(w[2] for w in cinema_windows) if cinema_windows else 0.0,
        "clean_cinema_ratio": round(clean_ratio, 3),
    }


def merge_dof_intervals(hero_anims: Sequence[AnimTuple]) -> List[Tuple[float, float]]:
    merged: List[Tuple[float, float]] = []
    for _, t0, t1, _ in hero_anims:
        if merged and abs(t0 - merged[-1][1]) <= 0.06:
            merged[-1] = (merged[-1][0], t1)
        else:
            merged.append((t0, t1))
    return merged


def build_dof_enable_expr(hero_anims: Sequence[AnimTuple], mode: str = "8A") -> str:
    norm_mode = normalize_mode(mode)
    if norm_mode == "8D":
        return "0"
    groups = merge_dof_intervals(hero_anims)
    return "+".join(f"between(t,{g0:.2f},{g1:.2f})" for g0, g1 in groups)


DEFAULT_USED_OPENINGS_PATH = Path(__file__).resolve().parent / "used_openings.json"
VALID_VOICE_STYLES = ("hook", "tricolon", "breath", "verdict")
VALID_VISUAL_TYPES = ("live_video", "portrait_color", "landmark_color", "doc_zoom", "ai_hero", "hero_bilingual_verdict")
PORTRAIT_LANDMARK_TYPES = ("portrait_color", "landmark_color")
OPENING_PERSON_LANDMARK_TYPES = ("portrait_color", "landmark_color", "live_video")
FORBIDDEN_AESTHETIC_TAGS = ("couple_collage", "pure_bw_portrait")
AESTHETIC_REDLINE_TIP = "统一深岩灰 #13161B 渐变 × 自然彩色高清实拍"
EARLY_DOC_KEYWORDS = ("公告期满", "视为合法送达", "《关于", "不是处罚决定", "特此公告", "送达公告", "免责声明", "谨此声明", "现予公告", "法律免责", "不构成投资建议")
PUBLISH_DATE_PREFIX_RE = re.compile(r"^(?:[【\[「（(]\s*)?[2２][0０]\d{2}年\d+月\d+日")

MAX_PORTRAIT_LANDMARK_HOLD_SEC = 6.5
MAX_AI_HERO_HOLD_SEC = 14.0
HOLD_FLOAT_EPS = 1e-9
MIN_MOBILE_FONT_PX = 38
EARLY_WINDOW_SEC = 25.0
HERO_SUBJECT_WINDOW_SEC = 6.0
RECENT_OPENING_DEDUP_COUNT = 3
MIN_OUTRO_SFX_COUNT = 3
MIN_HOOKS_COUNT = 5

VALID_CUTAWAY_ENTITY_TYPES = ("city", "person", "event", "country")
VALID_CUTAWAY_SOURCE_TYPES = ("real", "ai")
VALID_CUTAWAY_CAPTION_POS = ("bottom_right", "top_left")
CUTAWAY_HARD_MIN_SEC = 0.6
CUTAWAY_HARD_MAX_SEC = 3.5
CUTAWAY_REG_MIN_SEC = 1.0
CUTAWAY_REG_MAX_SEC = 3.0
CUTAWAY_BURST_MIN_SEC = 0.7
CUTAWAY_BURST_MAX_SEC = 1.5
CUTAWAY_HERO_EDGE_MARGIN_SEC = 0.3
CUTAWAY_MIN_SHORT_SIDE_PX = 720
FFPROBE_BIN = "/opt/homebrew/bin/ffprobe"

META_REQUIRED_STR_FIELDS = ("slug", "track_mode", "cover_promise", "publish_first_line", "opening_clip_id", "image_attribution")
SEGMENT_REQUIRED_FIELDS = ("id", "t0", "t1", "voice_style", "text", "visual_type", "asset_path", "max_hold_sec", "min_font_px", "open_loop_note")


def _is_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def _is_nonempty_str(val: Any) -> bool:
    return isinstance(val, str) and bool(val.strip())


def _load_script_payload(script_or_path: Union[Dict[str, Any], str, Path]) -> Dict[str, Any]:
    if isinstance(script_or_path, dict):
        return script_or_path
    if isinstance(script_or_path, (str, Path)):
        p = Path(script_or_path)
        if not p.exists():
            raise ValueError(f"PREFLIGHT_AV_COUPLING_REJECTED: 脚本文件不存在：{p}")
        data = json.loads(p.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError(f"PREFLIGHT_AV_COUPLING_REJECTED: 脚本根节点必须为 JSON 对象（{p}）")
        return data
    raise ValueError("PREFLIGHT_AV_COUPLING_REJECTED: script_or_path 必须为 dict 或 JSON 文件路径")


TEXT_ONLY_KINDS = {
    "text_solo_focus",
    "text_total_dir",
    "text_verdict_slam",
    "text_poll_finale",
    "hairline_matrix",
    "quote_authority",
    "hero_bilingual_verdict",
}
LOGIC_CHART_KINDS = {
    "fan_divergence",
    "fractal_tree",
    "tri_converge",
    "network_evolution",
    "metal_cross_ribbon",
    "compound_curves",
    "sankey",
    "waterfall",
    "nyt_chart",
    "balance_sheet",
    "quadrant",
    "tilemap",
    "doc_zoom",
    "doc_contrast",
    "hud_callouts",
    "asset_cliff_drop",
    "passthrough_pipe",
    "tilt_beam_scale",
    "stat_timeline_strip",
    "margin_squeeze_bar",
    "tax_shift_relay",
    "convergence_decay_curve",
    "income_driver_shift",
}
SLOT_3D_KINDS = {
    "vertical_spine_3",
    "star_hub_ring",
    "slot_concentric_rings",
    "slot_dual_flow",
    "slot_object_split",
}


def validate_manifest_diversity(
    manifest_or_path: Union[Dict[str, Any], str, Path],
    max_text_ratio: float = 0.40,
    min_logic_charts: int = 2,
    min_3d_slots: int = 2,
    min_unique_kinds: int = 6,
    max_beat_sec: float = 18.5,
    min_beats_per_min: float = 4.0,
) -> Dict[str, Any]:
    """在全片渲染前拦截：纯文字卡泛滥、缺 3D 物件、空心无字逻辑图、相邻重复组件、单幕死停超时、长视频卡片密度不足、数字截断字幕。"""
    payload = _load_script_payload(manifest_or_path)
    beats = payload.get("beats") or []
    if not isinstance(beats, list) or not beats:
        raise ValueError("PREFLIGHT_DIVERSITY_REJECTED: manifest.beats 为空")

    errors: List[str] = []
    kinds = [str(b.get("kind", "")).strip() for b in beats if isinstance(b, dict)]
    total = len(kinds)
    text_cnt = sum(1 for k in kinds if k in TEXT_ONLY_KINDS)
    logic_cnt = sum(1 for k in kinds if k in LOGIC_CHART_KINDS)
    slot3d_cnt = sum(1 for k in kinds if k in SLOT_3D_KINDS)
    unique_kinds = set(kinds)
    dur_total = float(payload.get("duration") or 0.0)
    if dur_total <= 0 and beats:
        dur_total = max(float(b.get("t1") or 0.0) for b in beats if isinstance(b, dict))
    beats_per_min = total / max(0.5, dur_total / 60.0) if dur_total > 0 else 0.0

    text_ratio = text_cnt / max(1, total)
    if text_ratio > max_text_ratio + 1e-6:
        errors.append(f"[防纯文字堆砌] 纯文字类组件占 {text_cnt}/{total} ({text_ratio:.0%}) > {max_text_ratio:.0%}")
    if logic_cnt < min_logic_charts:
        errors.append(f"[逻辑与数据图下限] 仅 {logic_cnt} 幕逻辑/数据图 < {min_logic_charts} 幕")
    if slot3d_cnt < min_3d_slots:
        errors.append(f"[3D 图形下限] 仅 {slot3d_cnt} 幕 3D 物件插槽 < {min_3d_slots} 幕")
    if len(unique_kinds) < min_unique_kinds:
        errors.append(f"[动画形态多样性] 全片仅使用 {len(unique_kinds)} 种组件 < {min_unique_kinds} 种")
    if dur_total >= 90.0 and beats_per_min < min_beats_per_min - 1e-6:
        errors.append(f"[长视频视觉密度红线 v8.1] 全片 {dur_total:.0f}s 仅 {total} 幕（{beats_per_min:.2f} 幕/分钟 < {min_beats_per_min:.1f} 幕/分钟）")

    max_seen_dur = 0.0
    for i, b in enumerate(beats):
        if not isinstance(b, dict):
            continue
        bid = str(b.get("id") or f"beat[{i}]")
        k = str(b.get("kind", "")).strip()
        d = b.get("data") if isinstance(b.get("data"), dict) else {}
        bdur = float(b.get("t1") or 0.0) - float(b.get("t0") or 0.0)
        if bdur > max_seen_dur:
            max_seen_dur = bdur
        if bdur > max_beat_sec + 1e-6:
            errors.append(f"[单幕防死停红线 v8.1] {bid} ({k}) 时长 {bdur:.1f}s > {max_beat_sec:.1f}s")
        if i > 0 and k == kinds[i - 1] and k != "cinema_clean":
            errors.append(f"[相邻去重] {bid} 与上一幕重复使用同一组件 '{k}'")
        if k == "fan_divergence":
            branches = d.get("branches")
            if not _is_nonempty_str(d.get("src_label")) or not isinstance(branches, list) or len(branches) < 3:
                errors.append(f"[逻辑图非空心] {bid} (fan_divergence) 必须提供 src_label 与 >=3 个具名 branches 节点")
        if k == "fractal_tree":
            l1 = d.get("l1_labels")
            if not _is_nonempty_str(d.get("root_label")) or not isinstance(l1, list) or len(l1) < 2:
                errors.append(f"[逻辑图非空心] {bid} (fractal_tree) 必须提供 root_label 与 l1_labels 节点文字")

    subs = payload.get("subtitles") or []
    bad_subs = []
    for idx, sub in enumerate(subs):
        txt = str(sub.get("text", "")).strip() if isinstance(sub, dict) else ""
        if txt.startswith(".") or txt.startswith("%"):
            bad_subs.append(f"#{idx}:'{txt}'")
        elif idx > 0 and isinstance(subs[idx - 1], dict):
            prev_t = str(subs[idx - 1].get("text", "")).strip()
            if prev_t and prev_t[-1].isdigit() and txt and (txt[0].isdigit() or txt[0] in ".%"):
                bad_subs.append(f"#{idx-1}/#{idx}:'{prev_t[-4:]}'|'{txt[:4]}'")
    if bad_subs:
        errors.append(f"[字幕断词红线] 发现数字/小数被机械拦腰截断：{', '.join(bad_subs[:5])}")

    if errors:
        raise ValueError("PREFLIGHT_DIVERSITY_REJECTED：\n" + "\n".join(f"  - {e}" for e in errors))

    summary = {
        "status": "PASS",
        "total_beats": total,
        "beats_per_min": round(beats_per_min, 2),
        "max_beat_sec": round(max_seen_dur, 2),
        "text_only_count": text_cnt,
        "text_only_ratio": round(text_ratio, 3),
        "logic_chart_count": logic_cnt,
        "slot_3d_count": slot3d_cnt,
        "unique_kinds": len(unique_kinds),
    }
    print(
        f"[PREFLIGHT DIVERSITY v8.1 PASS] beats={total} ({beats_per_min:.1f}/min, max={max_seen_dur:.1f}s<={max_beat_sec:.1f}s) | "
        f"text={text_cnt}({text_ratio:.0%}<=40%) | logic/chart={logic_cnt} | 3d_slots={slot3d_cnt} | unique_kinds={len(unique_kinds)}",
        flush=True,
    )
    return summary
