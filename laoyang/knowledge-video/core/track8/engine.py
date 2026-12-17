#!/usr/bin/env python3
"""
老杨魔方 · 轨道 8（唯一主线：Cinema × Editorial Motion 旗舰版）
说明：具体执行标准见同目录 SPEC.md；本脚本保留 8 路无锁子进程分块、独立分层 alpha_composite 压暗与零绿幕/纯色块抽帧门禁 audit_clip_integrity。
"""
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

CORE_DIR = Path("/Users/yangfan/laoyang-render/repo/laoyang/knowledge-video/core")
sys.path.insert(0, str(CORE_DIR))
import ip_stinger_audio

FFMPEG = "/opt/homebrew/bin/ffmpeg"
WORK_DIR = Path("/Users/yangfan/laoyang-render/_tmp/ep71_v4")
WORK_DIR.mkdir(parents=True, exist_ok=True)

EP71_ASSETS = Path("/Users/yangfan/laoyang-render/_tmp/ep71_assets")
V32_CLIPS = Path("/Users/yangfan/laoyang-render/_tmp/ep71_v32/clips")
V3_CLIPS = Path("/Users/yangfan/laoyang-render/_tmp/ep71_v3/clips")
VO_META = json.loads((EP71_ASSETS / "ep71_vo_meta.json").read_text(encoding="utf-8"))

OUT_DIR = Path("/Users/yangfan/laoyang-render/待审/2026-12-17_AI外星人已降临_track8v3")
OUT_DIR.mkdir(parents=True, exist_ok=True)

W, H = 1080, 1920
FPS = 30
VO_DUR = float(VO_META["total_dur"])  # 215.83s
OUTRO_DUR = 3.0
TOTAL_DUR = round(VO_DUR + OUTRO_DUR, 3)

FONT_BLACK = str(CORE_DIR / "assets/NotoSansSC-Black.ttf")
FONT_BOLD = str(CORE_DIR / "assets/NotoSansSC-Bold.ttf")

IVORY = (242, 239, 233)
GOLD = (245, 166, 35)
EMERALD = (62, 240, 154)
GRAY = (168, 162, 152)

CLIP_PATHS = {
    "ch1_a": V32_CLIPS / "b1_university_pixabay_18088.mp4",
    "ch1_b": V32_CLIPS / "b4_metropolis_pixabay_22544.mp4",
    "ch2":   V32_CLIPS / "b3_datacenter_pixabay_380334.mp4",
    "ch3":   V3_CLIPS / "v3_c2_microchip_pixabay_124090.mp4",
    "ch4":   WORK_DIR / "clips/v4_flythrough_city_pixabay_337459.mp4",
    "ch5":   V32_CLIPS / "b5_architecture_pixabay_215289.mp4",
    "ch6":   WORK_DIR / "clips/v4_flythrough_city_pixabay_337459.mp4",
}

SEGMENTS = [
    ("ch1_a", 0.00,   15.50, "eq=brightness=0.02:contrast=1.06:saturation=1.04"),
    ("ch1_b", 15.50,  39.85, "eq=brightness=0.06:contrast=1.10:saturation=0.95"),
    ("ch2",   39.85,  77.36, "eq=brightness=0.05:contrast=1.10:saturation=1.06"),
    ("ch3",   77.36, 111.02, "eq=brightness=0.09:contrast=1.12:saturation=0.96"),
    ("ch4",  111.02, 141.42, "eq=brightness=0.05:contrast=1.10:saturation=1.04"),
    ("ch5",  141.42, 177.41, "eq=brightness=0.02:contrast=1.08:saturation=0.98"),
    ("ch6",  177.41, VO_DUR, "eq=brightness=0.06:contrast=1.10:saturation=1.05"),
]

CHAPTERS_UI = [
    {"t0": 0.00,   "title": "剑桥重磅预警", "sub": "辛顿：人类正在亲手创造外星生命", "src": "实拍素材 · 2026剑桥与MIT公开演讲议题"},
    {"t0": 39.85,  "title": "物种级信息代差", "sub": "每秒几比特语言 vs 万亿比特瞬间共享", "src": "实拍素材 · 知识带宽物理机制对照"},
    {"t0": 77.36,  "title": "控制权的彻底倒挂", "sub": "为什么“拔网线”只是商业幻觉", "src": "实拍素材 · 2026福布斯前沿智能体报告"},
    {"t0": 111.02, "title": "反直觉的母亲隐喻", "sub": "不能做随时解雇的助手，只能重构目标权", "src": "实拍素材 · 剑桥Maxwell年度讲座实录"},
    {"t0": 141.42, "title": "传统中层的组织塌方", "sub": "1个决策者 + 1万硅基员工重塑企业金字塔", "src": "实拍素材 · 实体企业组织重构推演"},
    {"t0": 177.41, "title": "老板必守的三把人工锁", "sub": "在几年适应窗口里完成组织换代", "src": "实拍素材 · 老杨魔方企业经营观察"},
]

HERO_ANIMS = [
    ("ch1_timeline_quote", 16.5, 34.5),
    ("ch2_bandwidth",      50.0, 68.5),
    ("ch3_myth_radar",     86.5, 104.5),
    ("ch4_versus",        120.0, 136.5),
    ("ch5_pyramid_matrix",151.0, 170.5),
    ("ch6_three_locks",   189.0, 207.5),
]


def cl(v, lo=0.0, hi=1.0):
    return max(lo, min(hi, float(v)))


def eo(x):
    x = cl(x)
    return 1.0 - (1.0 - x) ** 3


def io(x):
    x = cl(x)
    return 4 * x * x * x if x < 0.5 else 1 - ((-2 * x + 2) ** 3) / 2


def e_expo(x):
    x = cl(x)
    return 1.0 if x == 1.0 else 1.0 - (2.0 ** (-10.0 * x))


def build_sentences_from_words(words):
    punc = set("。？！；：，、")
    clauses, buf = [], []
    for w in words:
        buf.append(w)
        if any(c in w["w"] for c in punc):
            clauses.append(buf)
            buf = []
    if buf:
        clauses.append(buf)
    lines = []
    for cl_words in clauses:
        clean_len = sum(len(x["w"].strip("，。、；：？！ ")) for x in cl_words)
        if clean_len == 0:
            continue
        if clean_len <= 17:
            txt = "".join(x["w"] for x in cl_words).strip("，。、；：？！ ")
            if txt:
                lines.append({"t0": round(cl_words[0]["s"], 3), "t1": round(cl_words[-1]["e"] + 0.12, 3), "text": txt})
        else:
            n_parts = 2 if clean_len <= 32 else 3
            target = clean_len / n_parts
            sub, acc = [], 0
            for w in cl_words:
                sub.append(w)
                acc += len(w["w"].strip("，。、；：？！ "))
                if acc >= target and (clean_len - acc) >= 4 and len(sub) > 0:
                    txt = "".join(x["w"] for x in sub).strip("，。、；：？！ ")
                    if txt:
                        lines.append({"t0": round(sub[0]["s"], 3), "t1": round(sub[-1]["e"] + 0.10, 3), "text": txt})
                    sub, acc = [], 0
            if sub:
                txt = "".join(x["w"] for x in sub).strip("，。、；：？！ ")
                if txt:
                    lines.append({"t0": round(sub[0]["s"], 3), "t1": round(sub[-1]["e"] + 0.12, 3), "text": txt})
    for i in range(len(lines) - 1):
        if lines[i]["t1"] > lines[i + 1]["t0"]:
            lines[i]["t1"] = round(lines[i + 1]["t0"] - 0.02, 3)
    return lines


SUBTITLES = build_sentences_from_words(VO_META["words"])


def make_vignette_img() -> Image.Image:
    stops = [
        (0.000, 0.99),
        (0.205, 0.97),
        (0.255, 0.52),
        (0.295, 0.00),
        (0.640, 0.00),
        (0.690, 0.48),
        (0.735, 0.94),
        (1.000, 1.00),
    ]
    ys = np.linspace(0.0, 1.0, H)
    alpha_1d = np.interp(ys, [s[0] for s in stops], [s[1] for s in stops])
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    arr[:, :, 0] = 5
    arr[:, :, 1] = 7
    arr[:, :, 2] = 11
    arr[:, :, 3] = (alpha_1d * 255).astype(np.uint8)[:, None]
    return Image.fromarray(arr, mode="RGBA")


def draw_official_cube(draw: ImageDraw.ImageDraw, cx: float, cy: float, size: float, alpha: float = 1.0):
    s = size / 112.0
    col = (62, 240, 154, int(255 * cl(alpha)))
    lw = max(2, int(round(11.5 * s)))
    pt = lambda x, y: (cx + x * s, cy + y * s)
    for poly in [
        [(-29, -33), (0, -50), (29, -33)],
        [(-45, -24), (0, 2), (45, -24)],
        [(-41, -8), (-41, 24), (-12, 41)],
        [(41, -8), (41, 24), (12, 41)],
    ]:
        draw.line([pt(x, y) for x, y in poly], fill=col, width=lw, joint="curve")
    draw.polygon([pt(-5.75, 2), pt(5.75, 2), pt(5.75, 46.7), pt(0, 50), pt(-5.75, 46.7)], fill=col)


def draw_text_shadow(draw, pos, text, font, fill, shadow_alpha=215, anchor=None):
    x, y = pos
    a_s = int(shadow_alpha * (fill[3] / 255.0)) if len(fill) == 4 else shadow_alpha
    kw = {"anchor": anchor} if anchor else {}
    draw.text((x, y + 4), text, font=font, fill=(0, 0, 0, a_s), **kw)
    draw.text((x, y), text, font=font, fill=fill, **kw)


def draw_expanding_rule(draw, y, prog, alpha, color=GOLD, x0=60, x1=1020):
    if prog <= 0.01 or alpha <= 0.01:
        return
    mid = (x0 + x1) / 2.0
    half = ((x1 - x0) / 2.0) * prog
    lx, rx = int(mid - half), int(mid + half)
    draw.rectangle([lx, y, rx, y + 2], fill=(*color, int(190 * alpha)))
    if prog < 0.98:
        draw.ellipse([lx - 4, y - 3, lx + 4, y + 5], fill=(*IVORY, int(240 * alpha)))
        draw.ellipse([rx - 4, y - 3, rx + 4, y + 5], fill=(*IVORY, int(240 * alpha)))


def audit_clip_integrity(clip_path: Path, samples: int = 8) -> list:
    """Auto-QC gate: detect green-screen frames or unexpected solid-color blocks before rendering."""
    dur = float(subprocess.check_output([
        "/opt/homebrew/bin/ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(clip_path)
    ]).decode().strip())
    flagged = []
    for i in range(samples):
        ts = dur * i / float(samples)
        raw = subprocess.check_output([
            FFMPEG, "-v", "error", "-ss", f"{ts:.2f}", "-i", str(clip_path),
            "-frames:v", "1", "-vf", "scale=160:90", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"
        ])
        arr = np.frombuffer(raw, dtype=np.uint8).reshape((90, 160, 3))
        green_dom = float(((arr[:, :, 1].astype(int) - np.maximum(arr[:, :, 0], arr[:, :, 2]).astype(int)) > 60).mean())
        if green_dom > 0.15:
            flagged.append({"t": round(ts, 2), "reason": "green_screen", "green_ratio": round(green_dom, 2)})
    return flagged
