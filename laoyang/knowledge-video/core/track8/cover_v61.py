#!/usr/bin/env python3
"""
老杨魔方 · Track 8 v6.1 / v7.5 唯一官方封面生成器（支持 9:16 竖版与 16:9 YouTube 横版）
"""
import argparse
import subprocess
from pathlib import Path
from typing import Sequence

import numpy as np
from PIL import Image, ImageDraw, ImageFont

CORE_DIR = Path("/Users/yangfan/laoyang-render/repo/laoyang/knowledge-video/core")
FFMPEG = "/opt/homebrew/bin/ffmpeg"
FONT_BLACK = str(CORE_DIR / "assets/NotoSansSC-Black.ttf")
FONT_BOLD = str(CORE_DIR / "assets/NotoSansSC-Bold.ttf")

W, H = 1080, 1920
SAFE_Y_MIN = 240
SAFE_Y_MAX = 1680
LEFT_X = 88
MAX_RIGHT_X = 992

W16, H16 = 1280, 720
LEFT_X_16 = 72
MAX_RIGHT_X_16 = 940


def draw_official_cube(draw: ImageDraw.ImageDraw, cx: int, cy: int, size: int, alpha: float = 1.0):
    s = size / 112.0
    col = (62, 240, 154, int(255 * alpha))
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


def _fit_cover(im: Image.Image, target_w: int, target_h: int) -> Image.Image:
    iw, ih = im.size
    if iw == target_w and ih == target_h:
        return im
    scale = max(target_w / float(iw), target_h / float(ih))
    nw = max(target_w, int(round(iw * scale)))
    nh = max(target_h, int(round(ih * scale)))
    resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
    x0 = (nw - target_w) // 2
    y0 = (nh - target_h) // 2
    return resized.crop((x0, y0, x0 + target_w, y0 + target_h))


def _extract_bg_image(bg_source: Path, ss: float = 3.0, target_w: int = W, target_h: int = H) -> Image.Image:
    suffix = bg_source.suffix.lower()
    if suffix in {".mp4", ".mov", ".mkv"}:
        tmp_jpg = bg_source.parent / f"_cover_frame_{bg_source.stem}_{target_w}x{target_h}.jpg"
        subprocess.run(
            [
                FFMPEG, "-y", "-ss", f"{ss:.2f}", "-i", str(bg_source), "-vframes", "1",
                "-vf", f"scale={target_w}:{target_h}:force_original_aspect_ratio=increase,crop={target_w}:{target_h},eq=contrast=1.22:brightness=-0.06:saturation=0.85",
                "-q:v", "2", str(tmp_jpg),
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        im = Image.open(tmp_jpg).convert("RGBA")
        tmp_jpg.unlink(missing_ok=True)
        return im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    im = Image.open(bg_source).convert("RGBA")
    if (target_w, target_h) == (W, H):
        return im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    return _fit_cover(im, target_w, target_h)


def _load_editorial_serif(size: int) -> ImageFont.FreeTypeFont:
    for p in (
        "/System/Library/Fonts/Supplemental/Baskerville.ttc",
        "/System/Library/Fonts/Supplemental/Georgia.ttf",
        "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
    ):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.truetype(FONT_BOLD, size)


def generate_cover(
    bg_source: Path,
    out_path: Path,
    title_lines: Sequence[str],
    sub_lines: Sequence[str],
    ep_badge: str,
    column: str = "宏观深度",
    brand_tagline: str = "宏观金融与商业周期",
    ss: float = 3.0,
    en_lines: Sequence[str] | None = None,
) -> Path:
    editorial_mode = bool(en_lines)
    if editorial_mode:
        if not (2 <= len(title_lines) <= 3):
            raise ValueError(f"双语深度封面主标题须为 2–3 行（当前 {len(title_lines)} 行）：{title_lines}")
    else:
        if len(title_lines) != 3:
            raise ValueError(f"封面主标题必须严格为 3 行（当前 {len(title_lines)} 行）：{title_lines}")
    if sub_lines and not (1 <= len(sub_lines) <= 2):
        raise ValueError(f"封面副标摘要必须为 1–2 行（当前 {len(sub_lines)} 行）")

    bg = _extract_bg_image(Path(bg_source), ss=ss)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    yn = yy / float(H)
    xn = xx / float(W)
    if editorial_mode:
        alpha_v = np.interp(yn, [0.0, 0.28, 0.52, 0.82, 1.0], [0.78, 0.34, 0.44, 0.72, 0.90])
        alpha_x = np.interp(xn, [0.0, 0.45, 0.78, 1.0], [0.58, 0.36, 0.08, 0.0])
    else:
        alpha_v = np.interp(yn, [0.0, 0.34, 0.56, 0.80, 1.0], [0.92, 0.84, 0.36, 0.32, 0.78])
        alpha_x = np.interp(xn, [0.0, 0.55, 1.0], [0.16, 0.04, 0.0])
    grad = np.zeros((H, W, 4), dtype=np.uint8)
    grad[:, :, 0], grad[:, :, 1], grad[:, :, 2] = 6, 11, 15
    grad[:, :, 3] = (np.clip(alpha_v + alpha_x, 0, 0.94) * 255).astype(np.uint8)
    comp = Image.alpha_composite(bg, Image.fromarray(grad, mode="RGBA"))
    draw = ImageDraw.Draw(comp, "RGBA")

    top_y = 272
    assert top_y >= SAFE_Y_MIN
    draw.rectangle([LEFT_X, top_y, LEFT_X + 8, top_y + 44], fill=(62, 240, 154, 255))
    f_chip = ImageFont.truetype(FONT_BLACK, 35)
    draw.text((LEFT_X + 24, top_y - 1), f"老杨魔方 · {column}", font=f_chip, fill=(244, 241, 234, 250))

    colors = (
        [(245, 166, 35, 255), (255, 255, 255, 255), (255, 255, 255, 255)]
        if editorial_mode
        else [(248, 201, 87, 255), (245, 155, 35, 255), (255, 255, 255, 255)]
    )
    t_size = 156
    max_w = 0
    while t_size >= 116:
        ft = ImageFont.truetype(FONT_BLACK, t_size)
        max_w = max(draw.textbbox((0, 0), txt, font=ft)[2] for txt in title_lines)
        if LEFT_X + max_w <= MAX_RIGHT_X:
            break
        t_size -= 2
    if LEFT_X + max_w > MAX_RIGHT_X:
        raise ValueError(f"封面主标题过宽（即使缩到 {t_size}px 仍达 {LEFT_X + max_w}px > {MAX_RIGHT_X}px）")

    f_t = ImageFont.truetype(FONT_BLACK, t_size)
    line_step = int(round(t_size * (1.14 if editorial_mode else 1.24)))
    y0 = 560 if editorial_mode and len(title_lines) == 2 else 468
    last_bottom = 0
    for i, (txt, fill) in enumerate(zip(title_lines, colors)):
        yy_l = y0 + i * line_step
        draw.text((LEFT_X, yy_l + 6), txt, font=f_t, fill=(0, 0, 0, 165 if editorial_mode else 195))
        draw.text((LEFT_X, yy_l), txt, font=f_t, fill=fill)
        last_bottom = draw.textbbox((LEFT_X, yy_l), txt, font=f_t)[3]

    if editorial_mode and en_lines:
        en_upper = [s.upper() for s in en_lines]
        e_size = int(round(t_size * 0.56))
        while e_size >= 48:
            fe = _load_editorial_serif(e_size)
            ew = max(draw.textbbox((0, 0), ln, font=fe)[2] for ln in en_upper)
            if LEFT_X + ew <= MAX_RIGHT_X:
                break
            e_size -= 2
        fe = _load_editorial_serif(e_size)
        ey0 = last_bottom + 18
        e_step = int(round(e_size * 1.15))
        for i, ln in enumerate(en_upper):
            ey = ey0 + i * e_step
            draw.text((LEFT_X, ey + 3), ln, font=fe, fill=(0, 0, 0, 120))
            draw.text((LEFT_X, ey), ln, font=fe, fill=(181, 122, 50, 255))
            last_bottom = draw.textbbox((LEFT_X, ey), ln, font=fe)[3]

    y_bar = last_bottom + 28
    draw.rectangle([LEFT_X, y_bar, LEFT_X + 520, y_bar + 9], fill=(62, 240, 154, 255))

    y_after_sub = y_bar + 34
    if sub_lines:
        s_size = 46
        while s_size >= 34:
            fs = ImageFont.truetype(FONT_BLACK, s_size)
            sw = max(draw.textbbox((0, 0), ln, font=fs)[2] for ln in sub_lines)
            if LEFT_X + sw <= MAX_RIGHT_X:
                break
            s_size -= 2
        f_sub = ImageFont.truetype(FONT_BLACK, s_size)
        y_sub = y_bar + 42
        for i, ln in enumerate(sub_lines):
            sy = y_sub + i * int(s_size * 1.56)
            draw.text((LEFT_X, sy + 3), ln, font=f_sub, fill=(0, 0, 0, 200))
            draw.text((LEFT_X, sy), ln, font=f_sub, fill=(244, 241, 234, 252))
        y_after_sub = y_sub + len(sub_lines) * int(s_size * 1.56) + 22

    y_pill = y_after_sub
    draw.rounded_rectangle([LEFT_X, y_pill, LEFT_X + 178, y_pill + 66], radius=33, fill=(245, 166, 35, 255))
    f_pill = ImageFont.truetype(FONT_BLACK, 34)
    draw.text((LEFT_X + 89, y_pill + 33), ep_badge, font=f_pill, fill=(14, 15, 18, 255), anchor="mm")

    brand_cy = 1594
    assert brand_cy + 36 <= SAFE_Y_MAX
    draw_official_cube(draw, LEFT_X + 36, brand_cy, 68, 1.0)
    f_bn = ImageFont.truetype(FONT_BLACK, 40)
    f_bs = ImageFont.truetype(FONT_BOLD, 30)
    draw.text((LEFT_X + 88, brand_cy - 22), "老杨魔方", font=f_bn, fill=(255, 255, 255, 248))
    draw.text((LEFT_X + 272, brand_cy - 15), brand_tagline, font=f_bs, fill=(224, 228, 232, 235))

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    comp.convert("RGB").save(out_path, "JPEG", quality=95)
    mode_tag = "EDITORIAL-EN" if editorial_mode else "CLASSIC-3L"
    print(f"[COVER v6.2 {mode_tag} OK] {out_path} | title={t_size}px (right={LEFT_X + max_w}px) | safe_3x4=PASS", flush=True)
    return out_path


def generate_cover_16x9(
    bg_source: Path,
    out_path: Path,
    title_lines: Sequence[str],
    sub_line: str | Sequence[str] = "",
    ep_badge: str = "",
    column: str = "宏观深度",
    brand_tagline: str = "宏观金融与商业周期",
    ss: float = 3.0,
    en_line: str | Sequence[str] | None = None,
) -> Path:
    clean_titles = [str(x).strip() for x in title_lines if str(x).strip()]
    if not (1 <= len(clean_titles) <= 2):
        raise ValueError(f"16:9 横版封面主标题须为 1–2 行（当前 {len(clean_titles)} 行）：{title_lines}")

    if isinstance(sub_line, str):
        sub_text = sub_line.strip()
    else:
        subs = [str(x).strip() for x in sub_line if str(x).strip()]
        if len(subs) > 1:
            raise ValueError(f"16:9 横版封面中文副标最多 1 行（当前 {len(subs)} 行）")
        sub_text = subs[0] if subs else ""

    if en_line is None:
        en_text = ""
    elif isinstance(en_line, str):
        en_text = en_line.strip().upper()
    else:
        en_parts = [str(x).strip() for x in en_line if str(x).strip()]
        en_text = " ".join(en_parts).upper()

    bg = _extract_bg_image(Path(bg_source), ss=ss, target_w=W16, target_h=H16)
    yy, xx = np.mgrid[0:H16, 0:W16].astype(np.float32)
    yn = yy / float(H16)
    xn = xx / float(W16)

    alpha_x = np.interp(xn, [0.0, 0.38, 0.64, 0.84, 1.0], [0.84, 0.72, 0.42, 0.14, 0.06])
    alpha_v = np.interp(yn, [0.0, 0.18, 0.58, 0.84, 1.0], [0.36, 0.08, 0.06, 0.34, 0.72])
    grad = np.zeros((H16, W16, 4), dtype=np.uint8)
    grad[:, :, 0], grad[:, :, 1], grad[:, :, 2] = 6, 10, 14
    grad[:, :, 3] = (np.clip(alpha_x + alpha_v * (1.0 - alpha_x * 0.45), 0.0, 0.92) * 255).astype(np.uint8)
    comp = Image.alpha_composite(bg, Image.fromarray(grad, mode="RGBA"))
    draw = ImageDraw.Draw(comp, "RGBA")

    top_y = 50
    draw.rectangle([LEFT_X_16, top_y, LEFT_X_16 + 6, top_y + 34], fill=(62, 240, 154, 255))
    f_chip = ImageFont.truetype(FONT_BLACK, 27)
    draw.text((LEFT_X_16 + 18, top_y + 1), f"老杨魔方 · {column}", font=f_chip, fill=(244, 241, 234, 246))

    colors = (
        [(248, 198, 84, 255)]
        if len(clean_titles) == 1
        else [(245, 166, 35, 255), (255, 255, 255, 255)]
    )
    t_size = 122 if len(clean_titles) == 2 else 132
    max_w = 0
    while t_size >= 74:
        ft = ImageFont.truetype(FONT_BLACK, t_size)
        max_w = max(draw.textbbox((0, 0), txt, font=ft)[2] for txt in clean_titles)
        if LEFT_X_16 + max_w <= MAX_RIGHT_X_16:
            break
        t_size -= 2
    if LEFT_X_16 + max_w > MAX_RIGHT_X_16:
        raise ValueError(f"16:9 封面主标题过宽（缩至 {t_size}px 仍达 {LEFT_X_16 + max_w}px > {MAX_RIGHT_X_16}px）")

    f_t = ImageFont.truetype(FONT_BLACK, t_size)
    line_step = int(round(t_size * 1.18))
    if len(clean_titles) == 1:
        y0 = 218 if not (en_text or sub_text) else 186
    else:
        y0 = 148 if (en_text and sub_text) else (164 if (en_text or sub_text) else 190)

    last_bottom = y0
    for i, (txt, fill) in enumerate(zip(clean_titles, colors)):
        yy_l = y0 + i * line_step
        draw.text((LEFT_X_16, yy_l + 6), txt, font=f_t, fill=(0, 0, 0, 185))
        draw.text((LEFT_X_16, yy_l), txt, font=f_t, fill=fill)
        last_bottom = draw.textbbox((LEFT_X_16, yy_l), txt, font=f_t)[3]

    if en_text:
        e_size = max(28, min(44, int(round(t_size * 0.38))))
        while e_size >= 24:
            fe = _load_editorial_serif(e_size)
            ew = draw.textbbox((0, 0), en_text, font=fe)[2]
            if LEFT_X_16 + ew <= MAX_RIGHT_X_16:
                break
            e_size -= 2
        fe = _load_editorial_serif(e_size)
        ey = last_bottom + 18
        draw.text((LEFT_X_16, ey + 2), en_text, font=fe, fill=(0, 0, 0, 130))
        draw.text((LEFT_X_16, ey), en_text, font=fe, fill=(202, 146, 68, 248))
        last_bottom = draw.textbbox((LEFT_X_16, ey), en_text, font=fe)[3]

    y_bar = last_bottom + 24
    draw.rectangle([LEFT_X_16, y_bar, LEFT_X_16 + 320, y_bar + 6], fill=(62, 240, 154, 255))

    if sub_text:
        s_size = 34
        while s_size >= 24:
            fs = ImageFont.truetype(FONT_BOLD, s_size)
            sw = draw.textbbox((0, 0), sub_text, font=fs)[2]
            if LEFT_X_16 + sw <= MAX_RIGHT_X_16:
                break
            s_size -= 2
        f_sub = ImageFont.truetype(FONT_BOLD, s_size)
        sy = y_bar + 22
        draw.text((LEFT_X_16, sy + 3), sub_text, font=f_sub, fill=(0, 0, 0, 180))
        draw.text((LEFT_X_16, sy), sub_text, font=f_sub, fill=(244, 241, 234, 245))

    brand_cy = 642
    draw_official_cube(draw, LEFT_X_16 + 24, brand_cy, 46, 1.0)
    f_bn = ImageFont.truetype(FONT_BLACK, 30)
    f_bs = ImageFont.truetype(FONT_BOLD, 21)
    bn_x = LEFT_X_16 + 60
    draw.text((bn_x, brand_cy - 17), "老杨魔方", font=f_bn, fill=(255, 255, 255, 248))
    cur_x = draw.textbbox((bn_x, brand_cy - 17), "老杨魔方", font=f_bn)[2] + 18
    if brand_tagline:
        draw.text((cur_x, brand_cy - 11), brand_tagline, font=f_bs, fill=(214, 218, 224, 220))
        cur_x = draw.textbbox((cur_x, brand_cy - 11), brand_tagline, font=f_bs)[2] + 24
    if ep_badge:
        f_pill = ImageFont.truetype(FONT_BLACK, 24)
        pw = max(116, draw.textbbox((0, 0), ep_badge, font=f_pill)[2] + 34)
        ph = 42
        py = brand_cy - ph // 2
        draw.rounded_rectangle([cur_x, py, cur_x + pw, py + ph], radius=21, fill=(245, 166, 35, 255))
        draw.text((cur_x + pw / 2, brand_cy), ep_badge, font=f_pill, fill=(14, 15, 18, 255), anchor="mm")

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    comp.convert("RGB").save(out_path, "JPEG", quality=95)
    mode_tag = "16x9-EN" if en_text else "16x9"
    print(f"[COVER v7.5 {mode_tag} OK] {out_path} | 1280x720 | title={t_size}px (right={LEFT_X_16 + max_w}px)", flush=True)
    return out_path


def main():
    ap = argparse.ArgumentParser(description="Track 8 官方统一封面生成器（支持 9x16 竖版与 16x9 YouTube 横版）")
    ap.add_argument("--aspect", choices=["9x16", "16x9"], default="9x16")
    ap.add_argument("--bg", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--title", nargs="+", required=True)
    ap.add_argument("--sub", nargs="*", default=[])
    ap.add_argument("--en", nargs="*", default=None)
    ap.add_argument("--ep", required=True)
    ap.add_argument("--column", default="宏观深度")
    ap.add_argument("--tagline", default="宏观金融与商业周期")
    ap.add_argument("--ss", type=float, default=3.0)
    args = ap.parse_args()
    if args.aspect == "16x9":
        en_line = " ".join(args.en) if args.en else None
        generate_cover_16x9(
            Path(args.bg), Path(args.out), args.title,
            sub_line=args.sub, ep_badge=args.ep, column=args.column,
            brand_tagline=args.tagline, ss=args.ss, en_line=en_line,
        )
    else:
        generate_cover(Path(args.bg), Path(args.out), args.title, args.sub, args.ep, args.column, args.tagline, args.ss, args.en)


if __name__ == "__main__":
    main()
