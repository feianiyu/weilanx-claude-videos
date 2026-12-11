#!/usr/bin/env python3
"""老杨魔方 · Editorial Consulting Track v5.0 视觉引擎（core/_themes.py）。

国际顶级咨询公司（麦肯锡 / 高盛精算派 × 《经济学人》视觉锚点）光学分区透光标准：
- 绝不使用 grayscale 洗成纯灰！保留每期定制主题实景底图原本的微暖低饱和质感。
- 分区透光（Zoned Visibility）：
  * 顶部标题区（0–360px）与底部字幕区（1420–1920px）保持深暗渐变护字；
  * 中段主舞台（420–1260px）大幅放开底图透光（中段 shade 仅 0.24–0.30，bg_filter brightness 0.66），
    目标实测中段 BG mean RGB ≈ 36–46，让主题实景建筑/场景纹理清晰可辨、具备电影空间纵深。
- 全局统一暖金橘 #E8A63C + 纯白 #F3F2EE + 拉丝钛蓝 #8FA8BC。
"""

SMOKY_EDITORIAL = {
    "id": "smoky_editorial",
    "name": "咨询分区透光炭",
    "bg": "#151412",
    "bg_deep": "#0D0C0B",
    "accent": "#8FA8BC",
    "accent_bright": "#C8D0D8",
    "accent_rgb": "143,168,188",
    "aura": "radial-gradient(ellipse 76% 52% at 50% 48%, rgba(232,166,60,0.035) 0%, rgba(143,168,188,0.015) 48%, rgba(21,20,18,0) 78%)",
    "shade": "linear-gradient(180deg, rgba(12,11,10,0.84) 0px, rgba(14,13,11,0.58) 340px, rgba(16,15,13,0.26) 560px, rgba(16,15,13,0.24) 960px, rgba(16,15,13,0.30) 1260px, rgba(12,11,10,0.70) 1500px, rgba(10,9,8,0.90) 1920px)",
    "cover_shade": "linear-gradient(180deg, #100F0D 0%, rgba(18,17,15,0.78) 20%, rgba(24,23,20,0.48) 38%, rgba(20,19,17,0.18) 54%, rgba(20,19,17,0.08) 64%, rgba(16,15,13,0.42) 74%, rgba(12,11,10,0.82) 84%, #0E0D0B 94%)",
    "card_bg": "linear-gradient(155deg, rgba(22,21,19,0.76), rgba(14,13,11,0.88))",
    "bg_filter": "saturate(0.46) contrast(0.84) brightness(0.58)",
    "cover_filter": "saturate(0.55) contrast(0.80) brightness(0.86)",
    "mist_color": "#C8D0D8",
    "seedance_cue": "McKinsey and Economist editorial dark obsidian atmosphere with clear low-saturation architectural depth, brushed titanium and warm amber gold focal highlights",
    "ffmpeg_tint": "eq=contrast=0.86:brightness=-0.04:saturation=0.48",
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
