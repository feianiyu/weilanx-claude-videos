#!/usr/bin/env python3
"""老杨魔方 · 统一低饱和浅烟灰视觉引擎（core/_themes.py · Editorial v3.3）。

被 core/cover.py、core/build.py 与 core/gen_vid_flowith.py 共用：
- 全局统一底图处理（对齐对标视频 @宏观棱镜）：去色系、零 hue-rotate、低饱和浅烟灰
  （grayscale(0.78) + brightness(1.32) + 中性浅烟灰遮罩，目标中段饱和度 ≤18%、明度 ~24%）。
- 跨期差异完全通过轮换系列底图画面本身（cube_lib / 专属实景图）体现，正片与封面视觉处理 100% 一致。
- 固定品牌锚点：主标题/封面标题/核心强调锁定纯正橘黄（#F59B23）；
  全局辅助色统一为拉丝钛银灰（#C8D0D8）+ 极克制雾钢蓝（#8FA8BC）；
  品牌魔方 Logo 保持标志性霓虹绿 #3EF09A。
"""

SMOKY_EDITORIAL = {
    "id": "smoky_editorial",
    "name": "浅烟雾灰",
    "bg": "#222427",
    "bg_deep": "#181A1D",
    "accent": "#8FA8BC",
    "accent_bright": "#C8D0D8",
    "accent_rgb": "143,168,188",
    "aura": "radial-gradient(ellipse 85% 65% at 50% 45%, rgba(232,235,240,0.09) 0%, rgba(180,186,194,0.03) 50%, rgba(34,36,39,0) 82%)",
    "shade": "linear-gradient(180deg, rgba(24,25,27,0.72) 0px, rgba(34,35,38,0.44) 360px, rgba(42,43,46,0.34) 900px, rgba(38,39,42,0.38) 1280px, rgba(26,27,30,0.62) 1560px, rgba(20,21,24,0.78) 1920px)",
    "cover_shade": "linear-gradient(180deg, #18191C 0%, rgba(28,30,33,0.74) 20%, rgba(38,40,43,0.44) 38%, rgba(34,36,39,0.12) 54%, rgba(34,36,39,0) 64%, rgba(28,30,33,0.30) 74%, rgba(22,23,26,0.76) 84%, #16171A 94%)",
    "card_bg": "linear-gradient(155deg, rgba(52,54,58,0.78), rgba(30,32,35,0.86))",
    "bg_filter": "grayscale(0.78) saturate(0.24) brightness(1.32) contrast(0.92)",
    "cover_filter": "grayscale(0.75) saturate(0.28) brightness(1.26) contrast(0.94)",
    "mist_color": "#C8D0D8",
    "seedance_cue": "muted smoky slate-gray editorial atmosphere with ultra-low saturation, soft architectural daylight haze, brushed titanium silver and subtle tangerine orange focal highlights",
    "ffmpeg_tint": "eq=contrast=0.96:brightness=0.04:saturation=0.22",
}

THEMES = [SMOKY_EDITORIAL]

# 全局统一高吸睛纯正橘黄色标题色系（信息流辨识锚点，严禁浅黄/深橘双色分裂）
TITLE_ORANGE = "#F59B23"
TITLE_ORANGE_BRIGHT = "#F59B23"
TITLE_ORANGE_DEEP = "#E0820D"


def by_id(theme_id: str):
    if not theme_id:
        return None
    for t in THEMES:
        if t["id"] == theme_id:
            return dict(t)
    return None


def pick_theme(ep_dir: str, n_avoid: int = 3, override_id: str | None = None) -> dict:
    """全管线统一返回低饱和浅烟灰编辑主题（保持与历史调用签名 100% 兼容）。"""
    chosen = dict(SMOKY_EDITORIAL)
    chosen["title_orange"] = TITLE_ORANGE
    chosen["title_orange_bright"] = TITLE_ORANGE_BRIGHT
    chosen["title_orange_deep"] = TITLE_ORANGE_DEEP
    return chosen
