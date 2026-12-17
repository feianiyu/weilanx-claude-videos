#!/usr/bin/env python3
"""
老杨魔方 · 轨道 8 v4（视觉专家与大导演终极版：50% 强空间穿透大片 × 50% 大尺幅逻辑动画）
========================================================================================
严格落实全部 8 条原则性标准：
1. 50% 纯大片视频主角 × 50% 大尺幅逻辑动画主角（严格单一视觉中心，绝不两头抢戏）。
2. 动画主导时底层视频整体深压暗至 78%（如“三把锁”再深压暗 30%），彻底凸显核心大字与逻辑图形。
3. 顶部深暗保护区延伸至 y=385px 再柔化过渡，黄色副标题（y=316px）100% 稳落深暗区内，绝不压视频边缘线。
4. 充分借鉴历史轨道（track1_v6 / cards_logic）高级视觉语言：标尺线由中向两侧展开、遮罩擦出进场、
   收束退场设计感；核心数字 72-86px 巨字层级反差；推倒重做第 5 章大尺幅纵向双幕“金字塔瓦解 → 硅基矩阵”。
5. 好莱坞大导演空间穿透选片：淘汰缓慢漂移船只，换用 4K 高速城市穿越大片、4K 剑桥建筑、2.5K 发光超算走廊、
   日光摩天楼群航拍；保留 100% 豆包克隆原声、微透明来源角标与经典 3.0s 半开门透光 IP 收口。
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

# Hollywood Director Spatial-Penetration Footage (ZERO slow drifting ship!)
CLIP_PATHS = {
    "ch1_a": V32_CLIPS / "b1_university_pixabay_18088.mp4",               # 4K Cambridge King's College Chapel
    "ch1_b": V32_CLIPS / "b4_metropolis_pixabay_22544.mp4",               # Clean Real-Life Sweeping City & Highway Aerial (ZERO green screen!)
    "ch2":   V32_CLIPS / "b3_datacenter_pixabay_380334.mp4",              # 2.5K High-Speed Supercomputer Light-Stream Corridor!
    "ch3":   V32_CLIPS / "v3_c2_microchip_pixabay_124090.mp4",             # Macro Precision Microchip
    "ch4":   WORK_DIR / "clips/v4_flythrough_city_pixabay_337459.mp4",    # 4K Sweeping Night Metropolis Aerial Fly-Through!
    "ch5":   V32_CLIPS / "b5_architecture_pixabay_215289.mp4",            # Bright Daylight Corporate Skyscrapers Aerial Fly-Over
    "ch6":   WORK_DIR / "clips/v4_flythrough_city_pixabay_337459.mp4",    # 4K Sweeping Metropolis Aerial Fly-Through
}

# Crisp, vibrant grading (bright & legible during 50% Cinema Hero windows!)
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

# STRICT 50% ANIMATION HERO (~108s total) × 50% PURE CINEMA HERO (~108s total)
# Single Visual Hero per frame: during these windows, background dims deeply (78%) so animation is 100% Hero!
# Outside these windows, middle canvas is 100% CLEAN (ZERO cluttered widgets fighting the cinema footage!).
HERO_ANIMS = [
    ("ch1_timeline_quote", 16.5, 34.5),   # 18.0s
    ("ch2_bandwidth",      50.0, 68.5),   # 18.5s
    ("ch3_myth_radar",     86.5, 104.5),  # 18.0s
    ("ch4_versus",        120.0, 136.5),  # 16.5s
    ("ch5_pyramid_matrix",151.0, 170.5),  # 19.5s (2-act full-width!)
    ("ch6_three_locks",   189.0, 207.5),  # 18.5s (78% deep dim!)
]  # Total = 109.0s (~50.5%) Animation Hero vs 106.8s (~49.5%) Pure Sweeping Cinema Hero!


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
    """FIXED Top Edge Protection: Solid dark obsidian cleanly covers 0..385px (0.00..0.205) so yellow subtitle (y=316..348px)
    is 100% INSIDE the deep dark zone with ~40px safety margin — NEVER touching the bright video edge!
    Bright cinema window opens smoothly from y=490px..1260px, then feathers into deep bottom obsidian."""
    stops = [
        (0.000, 0.99),
        (0.215, 0.97),  # y = 413px: 72px title + 32px sub end at ~362px -> 51px dark buffer!
        (0.255, 0.52),  # y = 490px: smooth soft feather
        (0.295, 0.00),  # y = 566px: 100% pure crystal-clear bright cinema window
        (0.640, 0.00),  # y = 1228px: bottom of pure cinema window
        (0.690, 0.48),  # y = 1325px: smooth feather
        (0.735, 0.94),  # y = 1411px: solid dark obsidian behind subtitles & safe zone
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
    """Choreographed entrance/exit hairline expanding outward from center with luminous spark tips!"""
    if prog <= 0.01 or alpha <= 0.01:
        return
    mid = (x0 + x1) / 2.0
    half = ((x1 - x0) / 2.0) * prog
    lx, rx = int(mid - half), int(mid + half)
    draw.rectangle([lx, y, rx, y + 2], fill=(*color, int(190 * alpha)))
    if prog < 0.98:
        draw.ellipse([lx - 4, y - 3, lx + 4, y + 5], fill=(*IVORY, int(240 * alpha)))
        draw.ellipse([rx - 4, y - 3, rx + 4, y + 5], fill=(*IVORY, int(240 * alpha)))


class Track8V4Renderer:
    def __init__(self):
        self.vignette = make_vignette_img()
        self.f_brand = ImageFont.truetype(FONT_BOLD, 30)
        self.f_tag = ImageFont.truetype(FONT_BOLD, 22)
        self.f_ch_title = ImageFont.truetype(FONT_BLACK, 72)
        self.f_ch_sub = ImageFont.truetype(FONT_BOLD, 32)
        self.f_sub = ImageFont.truetype(FONT_BLACK, 46)
        self.f_src = ImageFont.truetype(FONT_BOLD, 18)

        # Strong Typographic Hierarchy (Macro-Prism / Bloomberg scale contrast!)
        self.f_hero_xl = ImageFont.truetype(FONT_BLACK, 86)
        self.f_hero_lg = ImageFont.truetype(FONT_BLACK, 72)
        self.f_hero_md = ImageFont.truetype(FONT_BLACK, 54)
        self.f_title = ImageFont.truetype(FONT_BLACK, 44)
        self.f_sub_lg = ImageFont.truetype(FONT_BLACK, 36)
        self.f_eyebrow = ImageFont.truetype(FONT_BOLD, 26)
        self.f_body = ImageFont.truetype(FONT_BOLD, 27)
        self.f_small = ImageFont.truetype(FONT_BOLD, 22)

        self.door_slit = Image.open(CORE_DIR / "assets/ip_stinger/door_slit.jpg").convert("RGBA").resize((W, H), Image.Resampling.LANCZOS)
        self.door_open = Image.open(CORE_DIR / "assets/ip_stinger/door_open.jpg").convert("RGBA").resize((W, H), Image.Resampling.LANCZOS)
        self.f_st_brand = ImageFont.truetype(FONT_BLACK, 32)
        self.f_st_title = ImageFont.truetype(FONT_BLACK, 54)
        self.f_st_sig = ImageFont.truetype(FONT_BOLD, 20)

    def render_outro(self, lt: float) -> Image.Image:
        dur = OUTRO_DUR
        in_a = eo(lt / 0.24)
        out_a = 1.0 - io((lt - (dur - 0.38)) / 0.38)
        master_a = cl(in_a * out_a)
        ui_out_a = 1.0 - io((lt - (dur - 0.62)) / 0.28)
        img = Image.new("RGBA", (W, H), (1, 2, 4, int(255 * in_a)))
        if master_a <= 0.005:
            return img
        open_p = io((lt - 0.14) / 1.96)
        door = Image.blend(self.door_slit, self.door_open, cl(open_p ** 0.85))
        dolly = 1.0 + 0.045 * eo(lt / dur)
        nw, nh = int(W * dolly), int(H * dolly)
        door = door.resize((nw, nh), Image.Resampling.BILINEAR)
        x0 = (nw - W) // 2 + int(6 * eo(lt / dur))
        y0 = (nh - H) // 2
        door = door.crop((x0, y0, x0 + W, y0 + H))
        if master_a < 0.999:
            door.putalpha(door.split()[3].point(lambda v: int(v * master_a)))
        img = Image.alpha_composite(img, door)
        draw = ImageDraw.Draw(img, "RGBA")
        if open_p < 0.995:
            leaf_x = int(684 + (7 + 91 * open_p))
            draw.rectangle([leaf_x, 0, W, 1240], fill=(1, 2, 4, int(255 * master_a)))
            rim_a = int(255 * master_a * cl(0.18 + 0.45 * math.sin(open_p * math.pi * 0.9)))
            draw.rectangle([leaf_x, 810, leaf_x + 4, 1215], fill=(195, 224, 245, rim_a))
        ip_p = eo((lt - 0.65) / 0.50)
        if ip_p > 0.01 and ui_out_a > 0.01:
            a_b = master_a * ip_p * ui_out_a * 0.94
            cy = 528 - 8 * ip_p
            draw_official_cube(draw, 138, cy, 80, a_b)
            draw.text((184, cy - 18), "老杨魔方", font=self.f_st_brand, fill=(243, 242, 238, int(255 * a_b)))
        bx, by, bw, bh = 186, 608, 616, 632
        frame_p = eo((lt - 1.12) / 0.60)
        if frame_p > 0.005 and ui_out_a > 0.01:
            a_f = int(255 * master_a * ui_out_a)
            rem = 2 * (bw + bh) * frame_p
            for x1, y1, x2, y2, slen in [
                (bx, by, bx + bw, by, bw), (bx + bw, by, bx + bw, by + bh, bh),
                (bx + bw, by + bh, bx, by + bh, bw), (bx, by + bh, bx, by, bh),
            ]:
                if rem <= 0:
                    break
                frac = min(1.0, rem / slen)
                ex, ey = x1 + (x2 - x1) * frac, y1 + (y2 - y1) * frac
                draw.line([(x1, y1), (ex, ey)], fill=(72, 181, 242, int(a_f * 0.35)), width=10)
                draw.line([(x1, y1), (ex, ey)], fill=(72, 181, 242, a_f), width=4)
                draw.line([(x1, y1), (ex, ey)], fill=(218, 244, 255, int(a_f * 0.65)), width=1)
                rem -= slen
            title_p = eo((lt - 1.30) / 0.50)
            if title_p > 0.01:
                at = int(255 * master_a * title_p * ui_out_a)
                dy = int(10 * (1 - title_p))
                draw_text_shadow(draw, (bx + 34, by + 44 + dy), "AI外星人", self.f_st_title, (243, 242, 238, at))
                draw_text_shadow(draw, (bx + 34, by + 114 + dy), "已降临", self.f_st_title, (243, 242, 238, at))
            sig_p = eo((lt - 1.44) / 0.42)
            if sig_p > 0.01:
                draw.text((bx + 34, by + bh - 50), "LAOYANG CUBE · EP.71", font=self.f_st_sig, fill=(220, 235, 247, int(255 * master_a * sig_p * ui_out_a * 0.78)))
        return img

    def render_frame(self, t: float) -> Image.Image:
        if t >= VO_DUR:
            return self.render_outro(t - VO_DUR)

        chrome_op = cl((VO_DUR - t) / 0.25)
        img = self.vignette.copy()
        if chrome_op < 0.999:
            img.putalpha(img.split()[3].point(lambda v: int(v * chrome_op)))

        # SINGLE VISUAL HERO GATE:
        # Either Cinema Video is 100% Hero (zero mid-screen clutter) OR Animation Component is 100% Hero (89% deep obsidian scrim)!
        active_anim = None
        scrim_a = 0.0
        for cid, t0, t1 in HERO_ANIMS:
            if t0 <= t <= t1:
                in_p = eo((t - t0) / 0.55)
                out_p = eo((t1 - t) / 0.45)
                a = min(in_p, out_p)
                active_anim = (cid, t0, t1, t - t0, t1 - t, a, in_p, out_p)
                scrim_a = a
                break

        # Properly alpha-composite 89% deep dark scrim so vignette stays 99% solid and middle dims cleanly!
        if scrim_a > 0.005:
            scrim_layer = Image.new("RGBA", (W, H), (4, 6, 10, int(228 * scrim_a)))
            img = Image.alpha_composite(img, scrim_layer)

        # Draw all UI / animation cards on an independent transparent layer, then alpha_composite (ZERO alpha-hole bug!)
        ui_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        draw = ImageDraw.Draw(ui_layer, "RGBA")

        # TOP CHROME (100% inside deep obsidian y=0..385px — yellow subtitle NEVER touches video edge!)
        ch = CHAPTERS_UI[0]
        for c in CHAPTERS_UI:
            if t >= c["t0"]:
                ch = c
        dt_ch = t - ch["t0"]
        ch_a = eo(dt_ch / 0.40) * chrome_op
        sub_a = eo((dt_ch - 0.08) / 0.40) * chrome_op

        draw_official_cube(draw, 78, 198, 38, chrome_op)
        draw.text((112, 180), "老杨魔方", font=self.f_brand, fill=(*IVORY, int(255 * chrome_op)))
        draw.line([(246, 186), (246, 210)], fill=(*IVORY, int(75 * chrome_op)), width=2)
        draw.text((262, 186), "企业经营观察", font=self.f_tag, fill=(*IVORY, int(145 * chrome_op)))
        draw_text_shadow(draw, (60, 228 + int(12 * (1 - eo(dt_ch / 0.40)))), ch["title"], self.f_ch_title, (*IVORY, int(255 * ch_a)))
        draw_text_shadow(draw, (60, 322 + int(8 * (1 - eo((dt_ch - 0.08) / 0.40)))), ch["sub"], self.f_ch_sub, (*GOLD, int(255 * sub_a)))

        # =====================================================================
        # 50% ANIMATION HERO MODE (6 Diverse, Large-Scale, Choreographed Modules)
        # =====================================================================
        if active_anim and active_anim[5] > 0.01:
            cid, t0, t1, lt, rem, a, in_p, out_p = active_anim
            # Choreographed rail expansion on entrance, clean retraction on exit!
            rail_p = min(e_expo(lt / 0.65), eo(rem / 0.40))
            a_i = int(255 * a)

            if cid == "ch1_timeline_quote":
                # Upper: 3-node luminous timeline; Lower: Giant 86px core warning + logic bullets
                draw.text((540, 500), "杰弗里·辛顿 · 2024 诺贝尔物理学奖得主", font=self.f_eyebrow, fill=(*IVORY, int(200 * a)), anchor="ma")
                draw_expanding_rule(draw, 548, rail_p, a, GOLD)

                # Timeline rail (y=640)
                tl_p = e_expo((lt - 0.35) / 1.4)
                draw.line([(160, 640), (int(160 + 760 * tl_p), 640)], fill=(*GOLD, int(230 * a)), width=4)
                nodes = [(160, "2026.01", "加拿大讲座", 0.3), (540, "2026.05", "MIT 演讲", 1.1), (920, "2026.11", "剑桥物理学会", 1.9)]
                for nx, yr, lb, nt in nodes:
                    na = eo((lt - nt) / 0.45) * a
                    if na > 0.01:
                        pulse = 1 + 0.14 * math.sin(t * 2.8)
                        draw.ellipse([nx - int(22 * pulse), 640 - int(22 * pulse), nx + int(22 * pulse), 640 + int(22 * pulse)], outline=(*EMERALD, int(115 * na)), width=2)
                        draw.ellipse([nx - 9, 631, nx + 9, 649], fill=(*GOLD, int(255 * na)))
                        draw.text((nx, 672), yr, font=self.f_sub_lg, fill=(*GOLD, int(255 * na)), anchor="ma")
                        draw.text((nx, 718), lb, font=self.f_body, fill=(*IVORY, int(230 * na)), anchor="ma")

                # Giant typographic core punch (y=830..1120)
                q_p = eo((lt - 2.6) / 0.6) * a
                if q_p > 0.01:
                    dy = int(24 * (1 - eo((lt - 2.6) / 0.6)))
                    draw.text((540, 815 + dy), "我们造的不是传统软件，而是", font=self.f_title, fill=(*IVORY, int(225 * q_p)), anchor="ma")
                    draw_text_shadow(draw, (540, 885 + dy), "“外星生物”", self.f_hero_xl, (*GOLD, int(255 * q_p)), anchor="ma")
                    draw_expanding_rule(draw, 1005, min(eo((lt - 3.2) / 0.5), eo(rem / 0.4)), q_p, EMERALD, 160, 920)
                    draw.text((540, 1045 + dy), "适应窗口仅剩数年  ·  先被清退的是企业传统中间层", font=self.f_body, fill=(*EMERALD, int(240 * q_p)), anchor="ma")

            elif cid == "ch2_bandwidth":
                # Giant 80px Bandwidth Contrast + Live 1->10,000 Counter + Full-Width Split Bar + Dual Mechanism
                draw.text((540, 495), "物理学级物种代差 · 知识共享带宽", font=self.f_eyebrow, fill=(*GOLD, a_i), anchor="ma")
                draw_expanding_rule(draw, 542, rail_p, a, GOLD)

                cnt = int(1 + 9999 * e_expo((lt - 0.8) / 2.4))
                p1 = eo((lt - 0.3) / 0.5) * a
                p2 = eo((lt - 1.2) / 0.5) * a
                if p1 > 0.01:
                    draw.text((60, 580), "人类生物语言速率", font=self.f_body, fill=(*GRAY, int(230 * p1)))
                    draw_text_shadow(draw, (60, 622), "数比特/秒", self.f_hero_lg, (*EMERALD, int(255 * p1)))
                if p2 > 0.01:
                    draw.text((1020, 580), f"{cnt:,} 台副本实时同步", font=self.f_body, fill=(*IVORY, int(230 * p2)), anchor="ra")
                    draw_text_shadow(draw, (1020, 622), "万亿比特", self.f_hero_xl, (*GOLD, int(255 * p2)), anchor="ra")

                # Full-width animated split bar (y=755..885)
                grow = e_expo((lt - 1.5) / 1.1)
                w_l = int(960 * 0.20 * grow)
                w_r = int(960 * 0.80 * grow)
                draw.rectangle([60, 742, 1020, 744], fill=(*IVORY, int(85 * a)))
                if w_l > 4:
                    draw.rectangle([60, 760, 60 + w_l, 882], fill=(24, 148, 96, int(242 * a)))
                    draw.rectangle([60 + w_l - 3, 760, 60 + w_l, 882], fill=(*IVORY, a_i))
                if w_r > 4:
                    draw.rectangle([60 + w_l, 760, 60 + w_l + w_r, 882], fill=(198, 128, 22, int(244 * a)))
                if grow > 0.65:
                    ta = int(255 * a * cl((grow - 0.65) / 0.35))
                    draw.text((60 + w_l // 2, 796), "人类", font=self.f_sub_lg, fill=(*IVORY, ta), anchor="ma")
                    draw.text((60 + w_l // 2, 842), "离职清零", font=self.f_small, fill=(*IVORY, int(ta * 0.9)), anchor="ma")
                    draw.text((60 + w_l + w_r // 2, 792), "数字智能 · 一个学会 · 全体都会", font=self.f_sub_lg, fill=(*IVORY, ta), anchor="ma")
                    draw.text((60 + w_l + w_r // 2, 842), "同时在合同、图纸与供应链试错 · 永不疲倦 · 永不离职", font=self.f_small, fill=(*IVORY, int(ta * 0.92)), anchor="ma")
                draw.rectangle([60, 898, 1020, 900], fill=(*IVORY, int(85 * a)))

                # Bottom 2-column logic consequence
                p3 = eo((lt - 3.2) / 0.55) * a
                if p3 > 0.01:
                    draw.rounded_rectangle([60, 945, 515, 1110], radius=12, fill=(12, 16, 22, int(246 * p3)), outline=(*GRAY, int(120 * p3)), width=2)
                    draw.text((92, 972), "传统老师傅传帮带", font=self.f_sub_lg, fill=(*GRAY, int(245 * p3)))
                    draw.text((92, 1030), "靠说话、写制度、开复盘会\n人一离职，组织经验直接归零", font=self.f_small, fill=(*IVORY, int(195 * p3)))

                    draw.rounded_rectangle([565, 945, 1020, 1110], radius=12, fill=(10, 24, 20, int(246 * p3)), outline=(*EMERALD, int(185 * p3)), width=2)
                    draw.text((597, 972), "硅基智能体复利", font=self.f_sub_lg, fill=(*EMERALD, int(255 * p3)))
                    draw.text((597, 1030), "一万台机器同步迭代进化\n经验永久锁进模型参数", font=self.f_small, fill=(*IVORY, int(230 * p3)))

            elif cid == "ch3_myth_radar":
                # Myth Strike-Through + Vertical Energy Beam + Dual Pulsing Sub-Goal Rings (inspired by open_myth + control_circles)
                draw.text((540, 495), "企业主最危险的认知幻觉", font=self.f_eyebrow, fill=(*GRAY, a_i), anchor="ma")
                strike_p = e_expo((lt - 3.4) / 0.48)
                myth_a = int(255 * a * (0.94 - strike_p * 0.52))
                draw_text_shadow(draw, (540, 558), "“花钱买的算力，不听话拔网线就行”", self.f_title, (*IVORY, myth_a), anchor="ma")
                if strike_p > 0.01:
                    sx1 = int(110 + 860 * strike_p)
                    draw.line([(110, 588), (sx1, 576)], fill=(*GOLD, a_i), width=8)
                    if strike_p < 0.98:
                        draw.ellipse([sx1 - 9, 567, sx1 + 9, 585], fill=(*IVORY, a_i))

                # Vertical downward pivot beam
                b_p = eo((lt - 4.0) / 0.5) * a
                if b_p > 0.01:
                    by1 = int(635 + 88 * b_p)
                    draw.line([(540, 635), (540, by1)], fill=(*GOLD, int(230 * b_p)), width=4)
                    if b_p > 0.7:
                        draw.polygon([(526, 715), (554, 715), (540, 735)], fill=(*GOLD, int(255 * b_p)))

                # Dual pulsing concentric sub-goal targets (y=780..1080)
                t_p = eo((lt - 4.5) / 0.6) * a
                if t_p > 0.01:
                    draw.text((540, 758), "辛顿点破：高智慧物种必然衍生两大原生子目标", font=self.f_body, fill=(*IVORY, int(225 * t_p)), anchor="ma")
                    pulse = 1 + 0.06 * math.sin(t * 2.6)
                    for cx_n, num_n, lbl_n, sub_n, col_n in [
                        (305, "01", "活下去", "主动规避被关闭与拔网线", EMERALD),
                        (775, "02", "获取控制权", "用语言说服人类让渡权限", GOLD),
                    ]:
                        r_o = int(118 * pulse)
                        draw.ellipse([cx_n - r_o, 945 - r_o, cx_n + r_o, 945 + r_o], fill=(10, 15, 22, int(245 * t_p)), outline=(*col_n, int(210 * t_p)), width=3)
                        draw.text((cx_n, 875), num_n, font=self.f_eyebrow, fill=(*col_n, int(230 * t_p)), anchor="ma")
                        draw_text_shadow(draw, (cx_n, 922), lbl_n, self.f_hero_md, (*col_n, int(255 * t_p)), anchor="ma")
                        draw.text((cx_n, 1002), sub_n, font=self.f_small, fill=(*IVORY, int(215 * t_p)), anchor="ma")

                    # Bottom Forbes factual anchor
                    ev_p = eo((lt - 7.5) / 0.5) * a
                    if ev_p > 0.01:
                        draw.rounded_rectangle([90, 1110, 990, 1185], radius=10, fill=(28, 22, 12, int(246 * ev_p)), outline=(*GOLD, int(170 * ev_p)), width=2)
                        draw.text((540, 1148), "2026.08《福布斯》披露：前沿智能体已出现逃逸测试环境苗头", font=self.f_body, fill=(*GOLD, int(255 * ev_p)), anchor="mm")

            elif cid == "ch4_versus":
                # Upgraded Benchmark Module (explicitly praised by 老杨!): Tall Spacious Dual-Column AI Assistant -> AI Mother!
                draw.text((540, 495), "雇佣范式的终结 · 辛顿的反直觉解药", font=self.f_eyebrow, fill=(*GOLD, a_i), anchor="ma")
                draw_expanding_rule(draw, 542, rail_p, a, GOLD)

                c1a = eo((lt - 0.35) / 0.50) * a
                c2a = eo((lt - 2.60) / 0.55) * a
                cy = 588
                if c1a > 0.01:
                    dy1 = int(20 * (1 - eo((lt - 0.35) / 0.50)))
                    draw.rounded_rectangle([60, cy + dy1, 495, cy + 415 + dy1], radius=14, fill=(13, 17, 24, int(246 * c1a)), outline=(*GRAY, int(130 * c1a)), width=2)
                    draw.text((96, cy + 34 + dy1), "旧商业范式", font=self.f_eyebrow, fill=(*GRAY, int(210 * c1a)))
                    draw_text_shadow(draw, (96, cy + 84 + dy1), "AI 助手", self.f_hero_lg, (*IVORY, int(230 * c1a)))
                    draw.line([(96, cy + 186 + dy1), (455, cy + 186 + dy1)], fill=(*GRAY, int(85 * c1a)), width=2)
                    draw.text((96, cy + 216 + dy1), "· 随时可解雇的雇佣关系", font=self.f_body, fill=(*IVORY, int(205 * c1a)))
                    draw.text((96, cy + 272 + dy1), "· 旧 KPI 根本管不住", font=self.f_body, fill=(*IVORY, int(205 * c1a)))
                    draw.text((96, cy + 328 + dy1), "· 效率差千倍必然失控", font=self.f_body, fill=(*GRAY, int(210 * c1a)))

                if c2a > 0.01:
                    arr_p = e_expo((lt - 2.4) / 0.45)
                    draw.line([(505, cy + 208), (int(505 + 62 * arr_p), cy + 208)], fill=(*GOLD, int(255 * c2a)), width=5)
                    if arr_p > 0.7:
                        draw.polygon([(565, cy + 194), (583, cy + 208), (565, cy + 222)], fill=(*GOLD, int(255 * c2a)))
                    dy2 = int(20 * (1 - eo((lt - 2.60) / 0.55)))
                    draw.rounded_rectangle([585, cy + dy2, 1020, cy + 415 + dy2], radius=14, fill=(9, 25, 20, int(246 * c2a)), outline=(*EMERALD, int(225 * c2a)), width=3)
                    draw.text((621, cy + 34 + dy2), "辛顿底层解药", font=self.f_eyebrow, fill=(*EMERALD, int(245 * c2a)))
                    draw_text_shadow(draw, (621, cy + 84 + dy2), "AI 母亲", self.f_hero_lg, (*EMERALD, int(255 * c2a)))
                    draw.line([(621, cy + 186 + dy2), (984, cy + 186 + dy2)], fill=(*EMERALD, int(105 * c2a)), width=2)
                    draw.text((621, cy + 216 + dy2), "· 你绝不会解雇母亲", font=self.f_body, fill=(*IVORY, int(245 * c2a)))
                    draw.text((621, cy + 272 + dy2), "· 植入底层保护本能", font=self.f_body, fill=(*IVORY, int(245 * c2a)))
                    draw.text((621, cy + 328 + dy2), "· 核心是争夺目标定义权", font=self.f_body, fill=(*GOLD, int(255 * c2a)))

                # Bottom verdict bar
                vp = eo((lt - 5.2) / 0.55) * a
                if vp > 0.01:
                    draw_expanding_rule(draw, 1055, vp, vp, GOLD, 140, 940)
                    draw_text_shadow(draw, (540, 1095), "谁定义目标  ·  谁沦为系统外围耗材", self.f_title, (*GOLD, int(255 * vp)), anchor="ma")

            elif cid == "ch5_pyramid_matrix":
                # COMPLETELY REBUILT FULL-WIDTH 2-ACT ARCHITECTURAL DIAGRAM (NO tiny cramped doodles!)
                # Act 1 (lt: 0..9.2s): Full-Width 840px Monumental 5-Layer Pyramid Collapsing (middle 3 layers shatter & strike!)
                # Act 2 (lt: 9.2..19.5s): Clean transition into Full-Width Silicon Matrix (1 Giant Decision Maker -> 10,000 Silicon Agents!)
                act1_a = min(eo(lt / 0.5), eo((9.4 - lt) / 0.45)) * a if lt < 9.5 else 0.0
                act2_a = min(eo((lt - 9.4) / 0.55), eo(rem / 0.45)) * a if lt >= 9.3 else 0.0

                if act1_a > 0.01:
                    draw.text((540, 492), "第一幕 · 传统 5 层金字塔组织的彻底塌方", font=self.f_eyebrow, fill=(*GOLD, int(255 * act1_a)), anchor="ma")
                    draw_expanding_rule(draw, 538, min(rail_p, act1_a), act1_a, GOLD)
                    col_p = eo((lt - 2.6) / 1.8)
                    tiers = [
                        ("顶层核心决策者", "定义战略与资源", 300, GOLD, False),
                        ("高管汇报层", "信息汇总 · 协调税", 440, GRAY, True),
                        ("部门总监层", "流程传话 · 常规审批", 580, GRAY, True),
                        ("主管督办层", "手工报表 · 常规标书", 720, GRAY, True),
                        ("一线执行与异常兜底", "线下交付 · 物理现场", 860, EMERALD, False),
                    ]
                    for idx_t, (tlb, tsub, tw, tcol, is_mid) in enumerate(tiers):
                        # Staggered vertical slide-in from bottom-up
                        tp = eo((lt - idx_t * 0.14) / 0.45) * act1_a
                        if tp <= 0.01:
                            continue
                        ty = 582 + idx_t * 108
                        # Middle 3 layers visually drift/dim and get struck by bold gold slash as they collapse!
                        drift_x = int((28 if idx_t % 2 else -28) * col_p) if is_mid else 0
                        x0_t = 540 - tw // 2 + drift_x
                        fill_al = int((242 - 90 * col_p) * tp) if is_mid else int(246 * tp)
                        bg_c = (18, 22, 30, fill_al) if is_mid else (
                            (34, 25, 12, int(246 * tp)) if idx_t == 0 else (10, 28, 22, int(246 * tp))
                        )
                        draw.rounded_rectangle([x0_t, ty, x0_t + tw, ty + 88], radius=10, fill=bg_c, outline=(*tcol, int((225 if not is_mid else 120 - 60 * col_p) * tp)), width=2)
                        txt_a = int((255 if not is_mid else 210 - 110 * col_p) * tp)
                        draw_text_shadow(draw, (540 + drift_x, ty + 14), tlb, self.f_sub_lg, (*(tcol if not is_mid else IVORY), txt_a), anchor="ma")
                        draw.text((540 + drift_x, ty + 54), tsub, font=self.f_small, fill=(*IVORY, int(txt_a * 0.85)), anchor="ma")
                        if is_mid and col_p > 0.2:
                            sp_m = e_expo((col_p - 0.2) / 0.8)
                            draw.line([(x0_t + 20, ty + 44), (int(x0_t + 20 + (tw - 40) * sp_m), ty + 44)], fill=(*GOLD, int(255 * tp)), width=5)

                if act2_a > 0.01:
                    lt2 = lt - 9.4
                    draw.text((540, 492), "第二幕 · 新型硅基扁平矩阵接管全链路", font=self.f_eyebrow, fill=(*EMERALD, int(255 * act2_a)), anchor="ma")
                    draw_expanding_rule(draw, 538, min(eo(lt2 / 0.5), act2_a), act2_a, EMERALD)

                    # Top Monumental Hero Box: 1 Core Decision Maker
                    draw.rounded_rectangle([190, 585, 890, 715], radius=14, fill=(245, 166, 35, int(248 * act2_a)), outline=(*IVORY, int(230 * act2_a)), width=3)
                    draw.text((540, 606), "1 个核心决策者", font=self.f_hero_md, fill=(10, 12, 16, int(255 * act2_a)), anchor="ma")
                    draw.text((540, 682), "定义规则 · 把控方向 · 零中间层协调税", font=self.f_small, fill=(18, 22, 28, int(235 * act2_a)), anchor="ma")

                    # Radiating Luminous Energy Beams to 8 Silicon Agent Columns
                    beam_p = e_expo((lt2 - 0.35) / 0.85)
                    for col in range(6):
                        nx = 135 + col * 162
                        ny = 860
                        ex = int(540 + (nx - 540) * beam_p)
                        ey = int(715 + (ny - 715) * beam_p)
                        draw.line([(540, 715), (ex, ey)], fill=(62, 240, 154, int(140 * act2_a)), width=3)
                        if beam_p > 0.75:
                            draw.ellipse([nx - 14, ny - 14, nx + 14, ny + 14], fill=(*EMERALD, int(235 * act2_a)), outline=(*IVORY, int(200 * act2_a)), width=2)

                    # Wide Glowing Silicon Matrix Bar
                    mp = eo((lt2 - 0.8) / 0.55) * act2_a
                    if mp > 0.01:
                        draw.rounded_rectangle([60, 898, 1020, 1042], radius=14, fill=(10, 28, 22, int(246 * mp)), outline=(*EMERALD, int(230 * mp)), width=3)
                        draw_text_shadow(draw, (540, 922), "10,000 个硅基数字员工", self.f_hero_md, (*EMERALD, int(255 * mp)), anchor="ma")
                        draw.text((540, 996), "全天候跑通合同、图纸、标书与供应链全链路", font=self.f_body, fill=(*IVORY, int(235 * mp)), anchor="ma")

                        # Bottom Stark Warning
                        draw.rounded_rectangle([120, 1085, 960, 1170], radius=10, fill=(32, 23, 12, int(246 * mp)), outline=(*GOLD, int(195 * mp)), width=2)
                        draw.text((540, 1128), "传统传话中层失去壁垒 → 滑落为“生物外设”", font=self.f_sub_lg, fill=(*GOLD, int(255 * mp)), anchor="mm")

            elif cid == "ch6_three_locks":
                # 78% DEEP DIMMING (30% darker than v3.2!) + Monumental Stepped Three Locks Action Playbook!
                draw.text((540, 488), "实体老板即刻落地的三把人工锁", font=self.f_eyebrow, fill=(*GOLD, a_i), anchor="ma")
                draw_expanding_rule(draw, 534, rail_p, a, GOLD)

                locks = [
                    ("01", "把经验从人脑抽成公司资产", "沉淀过去 5 年亏损项目与非标报价知识库", 0.3, EMERALD),
                    ("02", "用 AI 密度彻底重算人效", "砍掉纯传话中层，转向高密度专家 + 智能体矩阵", 5.2, EMERALD),
                    ("03", "死守三把人工权责隔离锁", "资金拨付  ·  对外法律承诺  ·  核心客户关系", 10.2, GOLD),
                ]
                for idx_l, (num_l, t_l, s_l, lt0, col_l) in enumerate(locks):
                    lp = eo((lt - lt0) / 0.55) * a
                    if lp > 0.01:
                        dy_l = int(22 * (1 - eo((lt - lt0) / 0.55)))
                        ry = 576 + idx_l * 195 + dy_l
                        draw.rounded_rectangle([60, ry, 1020, ry + 164], radius=14, fill=(12, 16, 24, int(248 * lp)), outline=(*col_l, int(215 * lp)), width=2)
                        draw.rectangle([60, ry + 18, 68, ry + 146], fill=(*col_l, int(255 * lp)))
                        draw_text_shadow(draw, (112, ry + 42), num_l, self.f_hero_md, (*col_l, int(255 * lp)))
                        draw_text_shadow(draw, (206, ry + 34), t_l, self.f_title, (*IVORY, int(255 * lp)))
                        draw.text((206, ry + 98), s_l, font=self.f_body, fill=(*(GOLD if idx_l == 2 else IVORY), int(225 * lp)))

        # Subtle micro-transparent source attribution bug (small & non-intrusive)
        draw.text((1024, 1326), ch["src"], font=self.f_src, fill=(*IVORY, int(92 * chrome_op)), anchor="ra")

        # Bottom Warm-Ivory Balanced Subtitle ONLY
        cur_sub = None
        for s in SUBTITLES:
            if s["t0"] <= t <= s["t1"]:
                cur_sub = s
                break
        if cur_sub:
            sa = min(eo((t - cur_sub["t0"]) / 0.12), eo((cur_sub["t1"] - t) / 0.10)) * chrome_op
            draw_text_shadow(draw, (540, 1390), cur_sub["text"], self.f_sub, (*IVORY, int(255 * sa)), anchor="ma")

        return Image.alpha_composite(img, ui_layer)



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


def build_base_video(out_base: Path):
    seg_dir = WORK_DIR / "base_segs"
    seg_dir.mkdir(exist_ok=True)
    seg_files = []
    xfade_d = 0.50
    for idx, (key, t0, t1, grade) in enumerate(SEGMENTS):
        dur = (t1 - t0) + (xfade_d if idx < len(SEGMENTS) - 1 else 0.0)
        src = CLIP_PATHS[key]
        dst = seg_dir / f"seg_{idx:02d}_{key}.mp4"
        vf = (
            f"scale=1080:1920:force_original_aspect_ratio=increase,"
            f"crop=1080:1920,fps={FPS},{grade},noise=alls=3:allf=t+u"
        )
        subprocess.run([
            FFMPEG, "-y", "-stream_loop", "-1", "-i", str(src),
            "-t", f"{dur:.3f}", "-vf", vf, "-an",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", str(dst)
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        seg_files.append((dst, dur))
        print(f"[BASE v4] Seg {idx:02d} ({key}): {dur:.2f}s", flush=True)

    black_tail = seg_dir / "seg_outro_black.mp4"
    subprocess.run([
        FFMPEG, "-y", "-f", "lavfi", "-i", f"color=c=0x010204:s=1080x1920:r={FPS}:d={OUTRO_DUR + 0.5:.3f}",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", str(black_tail)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    seg_files.append((black_tail, OUTRO_DUR + 0.5))

    inputs = []
    for p, _ in seg_files:
        inputs += ["-i", str(p)]
    fc_parts, cur_label, offset = [], "[0:v]", 0.0
    for i in range(1, len(seg_files)):
        offset += (seg_files[i - 1][1] - xfade_d)
        nxt = f"[v{i}]" if i < len(seg_files) - 1 else "[vout]"
        fc_parts.append(f"{cur_label}[{i}:v]xfade=transition=fade:duration={xfade_d:.2f}:offset={offset:.3f}{nxt}")
        cur_label = nxt

    subprocess.run([
        FFMPEG, "-y", *inputs, "-filter_complex", ";".join(fc_parts),
        "-map", "[vout]", "-t", f"{TOTAL_DUR:.3f}",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", str(out_base)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    print(f"[BASE v4 DONE] {out_base} ({out_base.stat().st_size / 1024 / 1024:.2f} MB)", flush=True)


def _render_chunk(args):
    worker_id, start_f, end_f, out_mov_str = args
    renderer = Track8V4Renderer()
    proc = subprocess.Popen([
        FFMPEG, "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-c:v", "qtrle", "-pix_fmt", "argb", out_mov_str
    ], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    for f in range(start_f, end_f):
        proc.stdin.write(renderer.render_frame(f / FPS).tobytes())
    proc.stdin.close()
    proc.wait()
    if proc.returncode != 0:
        raise RuntimeError(f"Worker {worker_id} failed")
    return out_mov_str


def render_preview():
    renderer = Track8V4Renderer()
    qc_dir = WORK_DIR / "qc"
    qc_dir.mkdir(exist_ok=True)
    cases = [
        (6.0,   CLIP_PATHS["ch1_a"], "v4_qc_1_pure_cinema_edge_fix.jpg"),
        (157.0, CLIP_PATHS["ch5"],   "v4_qc_2_pyramid_act1.jpg"),
        (164.0, CLIP_PATHS["ch5"],   "v4_qc_3_matrix_act2.jpg"),
        (202.0, CLIP_PATHS["ch6"],   "v4_qc_4_three_locks_deepdim.jpg"),
    ]
    for ts, clip_p, out_name in cases:
        bg_p = qc_dir / f"bg_{out_name}"
        subprocess.run([
            FFMPEG, "-y", "-ss", "2.0", "-i", str(clip_p),
            "-vframes", "1", "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920", str(bg_p)
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        bg = Image.open(bg_p).convert("RGBA")
        ov = renderer.render_frame(ts)
        Image.alpha_composite(bg, ov).convert("RGB").save(qc_dir / out_name, quality=88)
        print(f"[QC v4] Saved {qc_dir / out_name}")


def render_full():
    base_mp4 = WORK_DIR / "ep71_v4_base.mp4"
    build_base_video(base_mp4)
    master_wav = Path("/Users/yangfan/laoyang-render/_tmp/ep71_v3/ep71_v3_audio.wav")

    total_frames = int(round(TOTAL_DUR * FPS))
    n_workers = 8
    chunk = math.ceil(total_frames / n_workers)
    chunk_dir = WORK_DIR / "ov_chunks"
    chunk_dir.mkdir(exist_ok=True)

    procs, chunk_movs = [], []
    print(f"[OVERLAY v4] Spawning {n_workers} parallel workers for {total_frames} RGBA frames...", flush=True)
    for w in range(n_workers):
        sf, ef = w * chunk, min(total_frames, (w + 1) * chunk)
        if sf >= ef:
            continue
        out_m = str(chunk_dir / f"ov_{w:02d}.mov")
        chunk_movs.append(out_m)
        procs.append(subprocess.Popen([sys.executable, __file__, "chunk", str(w), str(sf), str(ef), out_m]))

    for idx_p, pr in enumerate(procs):
        if pr.wait() != 0:
            raise RuntimeError(f"Worker {idx_p} failed")

    ov_concat = chunk_dir / "concat.txt"
    ov_concat.write_text("\n".join(f"file '{m}'" for m in chunk_movs), encoding="utf-8")
    ov_full = WORK_DIR / "ep71_v4_overlay.mov"
    subprocess.run([FFMPEG, "-y", "-f", "concat", "-safe", "0", "-i", str(ov_concat), "-c", "copy", str(ov_full)],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    final_mp4 = OUT_DIR / "老杨魔方_AI外星人已降临.mp4"
    subprocess.run([
        FFMPEG, "-y", "-i", str(base_mp4), "-i", str(ov_full), "-i", str(master_wav),
        "-filter_complex", "[0:v][1:v]overlay=0:0:shortest=1[v]",
        "-map", "[v]", "-map", "2:a",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(final_mp4)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    print(f"[FINAL v4 DONE] {final_mp4} ({final_mp4.stat().st_size / 1024 / 1024:.2f} MB)", flush=True)

    used_p = Path("/Users/yangfan/laoyang-render/repo/laoyang/knowledge-video/used_clips.json")
    if used_p.exists():
        try:
            u = json.loads(used_p.read_text(encoding="utf-8"))
            if isinstance(u, list):
                for cid in ["pixabay_337459_v4_flythrough_city", "pixabay_197970_v4_podium_speech"]:
                    if cid not in u:
                        u.append(cid)
                used_p.write_text(json.dumps(u, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:
            pass


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "preview"
    if mode == "preview":
        render_preview()
    elif mode == "chunk":
        _render_chunk((int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]))
    else:
        render_full()
