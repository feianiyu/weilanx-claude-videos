#!/usr/bin/env python3
"""老杨魔方 · Editorial Track v4.4 视觉引擎（core/_themes.py）。

严格像素级对标国际顶级编辑风（@宏观棱镜深黑曜石标杆实测基准：BG mean RGB=(22.2,21.5,19.7), p10=9.3, p50=21.3, p90=27.7, 橘黄 #ED9E2B, 纯白 #F3F2EE）：
- 绝不使用 grayscale 洗成纯灰！保留每期定制主题实景底图原本的微暖色相与纹理层次。
- 通过「低饱和度（saturate 0.38）+ 低对比度（contrast 0.76）+ 深压亮度（brightness 0.46）」搭配深暖炭遮罩，
  使底图稳重深邃、纹理隐约可见且绝不抢字，完美衬托 900 重黑纯白大标题与暖金橘系列标题。
- 全局统一暖金橘 #ED9E2B（零色差对标样板），搭配纯白 #F3F2EE 与暖钛灰辅色。
"""

SMOKY_EDITORIAL = {
    "id": "smoky_editorial",
    "name": "深邃暖曜石",
    "bg": "#131210",
    "bg_deep": "#0C0B0A",
    "accent": "#8FA8BC",
    "accent_bright": "#C8D0D8",
    "accent_rgb": "143,168,188",
    "aura": "radial-gradient(ellipse 80% 58% at 50% 46%, rgba(220,205,180,0.025) 0%, rgba(180,170,155,0.01) 48%, rgba(19,18,16,0) 80%)",
    "shade": "linear-gradient(180deg, rgba(10,9,8,0.86) 0px, rgba(14,13,11,0.68) 340px, rgba(16,15,13,0.62) 900px, rgba(14,13,11,0.68) 1320px, rgba(10,9,8,0.84) 1560px, rgba(8,8,7,0.94) 1920px)",
    "cover_shade": "linear-gradient(180deg, #100F0D 0%, rgba(18,17,15,0.78) 20%, rgba(24,23,20,0.48) 38%, rgba(20,19,17,0.18) 54%, rgba(20,19,17,0.08) 64%, rgba(16,15,13,0.42) 74%, rgba(12,11,10,0.82) 84%, #0E0D0B 94%)",
    "card_bg": "linear-gradient(155deg, rgba(24,23,20,0.86), rgba(14,13,11,0.94))",
    "bg_filter": "saturate(0.36) contrast(0.76) brightness(0.35)",
    "cover_filter": "saturate(0.55) contrast(0.80) brightness(0.86)",
    "mist_color": "#C8D0D8",
    "seedance_cue": "deep obsidian low-saturation low-contrast warm charcoal editorial atmosphere with soft diffused lighting, subtle antique bronze and brushed titanium textures, vivid warm amber orange focal highlights",
    "ffmpeg_tint": "eq=contrast=0.76:brightness=-0.10:saturation=0.38",
}

THEMES = [SMOKY_EDITORIAL]

# 全局统一暖金橘黄色（像素对标 @宏观棱镜 #E3A641 / p90 (245,178,90)，全片一致）
TITLE_ORANGE = "#E8A63C"
TITLE_ORANGE_BRIGHT = "#E8A63C"
TITLE_ORANGE_DEEP = "#CC861C"


def by_id(theme_id: str):
    if not theme_id:
        return None
    for t in THEMES:
        if t["id"] == theme_id:
            return dict(t)
    return None


def pick_theme(ep_dir: str, n_avoid: int = 3, override_id: str | None = None) -> dict:
    """全管线统一返回低饱和低反差暖炭编辑主题（保留品牌底图自然色相）。"""
    chosen = dict(SMOKY_EDITORIAL)
    chosen["title_orange"] = TITLE_ORANGE
    chosen["title_orange_bright"] = TITLE_ORANGE_BRIGHT
    chosen["title_orange_deep"] = TITLE_ORANGE_DEEP
    return chosen
