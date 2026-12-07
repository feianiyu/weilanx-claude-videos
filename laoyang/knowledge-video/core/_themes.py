#!/usr/bin/env python3
"""老杨魔方 · Editorial Track v4.2 视觉引擎（core/_themes.py）。

严格像素级对标国际顶级编辑风（@宏观棱镜实测基准：BG mean RGB≈(38,36,33), p90≤55, 橘黄 #F4A024, 纯白 #F5F4F1）：
- 绝不使用 grayscale 洗成纯灰！保留「钛金魔方 cube_lib」品牌底图原本的微暖金属色相与空间质感。
- 通过「低饱和度（saturate 0.45）+ 低对比度（contrast 0.72）+ 压柔高光（brightness 0.76）」降低明暗反差与饱和度反差，
  使品牌底图柔和退后、绝不发亮抢字，同时保持正片与封面 100% 统一。
- 全局统一高纯度实心橘黄 #F4A024（与对标 #E89B2C/#F4A521 零色差），搭配纯白 #F5F4F1 与拉丝钛银/雾钢蓝辅色。
"""

SMOKY_EDITORIAL = {
    "id": "smoky_editorial",
    "name": "低反差暖炭",
    "bg": "#1F1E1C",
    "bg_deep": "#161513",
    "accent": "#8FA8BC",
    "accent_bright": "#C8D0D8",
    "accent_rgb": "143,168,188",
    "aura": "radial-gradient(ellipse 80% 58% at 50% 46%, rgba(235,224,205,0.05) 0%, rgba(180,170,155,0.02) 48%, rgba(31,30,28,0) 80%)",
    "shade": "linear-gradient(180deg, rgba(22,21,19,0.78) 0px, rgba(30,29,26,0.52) 360px, rgba(34,33,30,0.46) 900px, rgba(32,31,28,0.50) 1280px, rgba(24,23,20,0.70) 1560px, rgba(16,15,13,0.84) 1920px)",
    "cover_shade": "linear-gradient(180deg, #161513 0%, rgba(24,23,20,0.78) 20%, rgba(34,32,29,0.48) 38%, rgba(30,29,26,0.16) 54%, rgba(30,29,26,0.06) 64%, rgba(24,23,20,0.38) 74%, rgba(18,17,15,0.80) 84%, #141311 94%)",
    "card_bg": "linear-gradient(155deg, rgba(46,44,41,0.78), rgba(28,27,25,0.88))",
    "bg_filter": "saturate(0.45) contrast(0.72) brightness(0.78)",
    "cover_filter": "saturate(0.55) contrast(0.80) brightness(0.88)",
    "mist_color": "#C8D0D8",
    "seedance_cue": "low-saturation low-contrast warm charcoal editorial atmosphere with soft diffused lighting, subtle antique bronze and brushed titanium textures, vivid tangerine orange focal highlights",
    "ffmpeg_tint": "eq=contrast=0.78:brightness=-0.04:saturation=0.45",
}

THEMES = [SMOKY_EDITORIAL]

# 全局统一高饱和纯正橘黄色（像素对标 @宏观棱镜 #E89B2C / #F4A521，全片一致）
TITLE_ORANGE = "#F4A024"
TITLE_ORANGE_BRIGHT = "#F4A024"
TITLE_ORANGE_DEEP = "#E08812"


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
