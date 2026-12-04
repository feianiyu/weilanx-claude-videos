#!/usr/bin/env python3
"""老杨魔方 · 跨期差异化视觉主题引擎（core/_themes.py）。

被 core/cover.py、core/build.py 与 core/gen_vid_flowith.py 共用：
- 固定品牌锚点：主标题/封面标题/情绪词锁定高吸睛「橘黄色」（#FF8C1A / #FFD26A → #FF5E00），
  品牌魔方 Logo 保持标志性霓虹绿 #3EF09A。
- 6 套编辑级暗调氛围主题，按期目录名确定性挑选并自动避开前 n_avoid 期（默认 3 期），
  保证相邻 4 期背景色、环境光晕、光尘与辅色绝不撞样，同一期重出完全一致。
- 支持在 lines.json 中写 `"theme": "<id>"` 显式指定主题。
"""
import hashlib
import os

THEMES = [
    {
        "id": "obsidian_amber",
        "name": "黑曜熔金",
        "bg": "#0C0D10",
        "bg_deep": "#060709",
        "accent": "#FFB347",
        "accent_bright": "#FFE08A",
        "accent_rgb": "255,179,71",
        "aura": "radial-gradient(ellipse 84% 62% at 50% 45%, rgba(255,155,35,0.16) 0%, rgba(255,179,71,0.05) 48%, rgba(12,13,16,0) 80%)",
        "shade": "linear-gradient(180deg, rgba(8,9,12,0.84) 0px, rgba(10,11,14,0.56) 360px, rgba(12,12,14,0.44) 900px, rgba(10,11,14,0.48) 1280px, rgba(8,9,12,0.74) 1560px, rgba(6,7,9,0.88) 1920px)",
        "cover_shade": "linear-gradient(180deg, #06070A 0%, rgba(8,9,12,0.82) 20%, rgba(12,10,8,0.52) 38%, rgba(8,9,12,0.12) 54%, rgba(8,9,12,0) 64%, rgba(8,9,12,0.34) 74%, rgba(6,7,10,0.84) 84%, #040507 94%)",
        "card_bg": "linear-gradient(155deg, rgba(36,34,32,0.84), rgba(14,15,18,0.90))",
        "bg_filter": "saturate(0.32) contrast(1.06) brightness(1.08)",
        "cover_filter": "saturate(0.85) contrast(1.06) brightness(1.02)",
        "mist_color": "#FFB347",
        "seedance_cue": "obsidian dark charcoal background with warm amber and champagne gold rim lighting",
        "ffmpeg_tint": "eq=contrast=1.06:brightness=-0.04:saturation=0.92",
    },
    {
        "id": "abyss_cobalt",
        "name": "深海钴蓝",
        "bg": "#091528",
        "bg_deep": "#050C18",
        "accent": "#4DA8FF",
        "accent_bright": "#9DD0FF",
        "accent_rgb": "77,168,255",
        "aura": "radial-gradient(ellipse 84% 62% at 50% 45%, rgba(44,136,245,0.22) 0%, rgba(18,74,160,0.09) 48%, rgba(9,21,40,0) 80%)",
        "shade": "linear-gradient(180deg, rgba(6,14,28,0.84) 0px, rgba(9,21,40,0.56) 360px, rgba(12,28,54,0.44) 900px, rgba(9,22,44,0.48) 1280px, rgba(6,15,30,0.74) 1560px, rgba(4,10,20,0.88) 1920px)",
        "cover_shade": "linear-gradient(180deg, #040A16 0%, rgba(6,16,32,0.82) 20%, rgba(10,26,52,0.52) 38%, rgba(6,16,32,0.12) 54%, rgba(6,16,32,0) 64%, rgba(6,16,32,0.34) 74%, rgba(4,10,22,0.84) 84%, #030914 94%)",
        "card_bg": "linear-gradient(155deg, rgba(18,34,58,0.84), rgba(8,16,30,0.90))",
        "bg_filter": "hue-rotate(175deg) saturate(0.36) contrast(1.06) brightness(1.08)",
        "cover_filter": "hue-rotate(175deg) saturate(0.95) contrast(1.08) brightness(1.02)",
        "mist_color": "#4DA8FF",
        "seedance_cue": "deep midnight cobalt blue cinematic atmosphere with cool glacial blue rim lights and warm orange accent sparks",
        "ffmpeg_tint": "colorbalance=bs=0.10:bm=0.06:rs=-0.04,eq=contrast=1.06:brightness=-0.04:saturation=0.95",
    },
    {
        "id": "emerald_slate",
        "name": "墨玉深青",
        "bg": "#081C1A",
        "bg_deep": "#041110",
        "accent": "#3FD4B2",
        "accent_bright": "#93F0D9",
        "accent_rgb": "63,212,178",
        "aura": "radial-gradient(ellipse 84% 62% at 50% 45%, rgba(36,184,152,0.20) 0%, rgba(14,94,82,0.09) 48%, rgba(8,28,26,0) 80%)",
        "shade": "linear-gradient(180deg, rgba(5,18,17,0.84) 0px, rgba(8,28,26,0.56) 360px, rgba(10,36,33,0.44) 900px, rgba(8,30,27,0.48) 1280px, rgba(5,20,18,0.74) 1560px, rgba(4,13,12,0.88) 1920px)",
        "cover_shade": "linear-gradient(180deg, #040F0E 0%, rgba(6,22,20,0.82) 20%, rgba(9,32,29,0.52) 38%, rgba(6,22,20,0.12) 54%, rgba(6,22,20,0) 64%, rgba(6,22,20,0.34) 74%, rgba(4,15,14,0.84) 84%, #030D0C 94%)",
        "card_bg": "linear-gradient(155deg, rgba(16,44,40,0.84), rgba(7,20,18,0.90))",
        "bg_filter": "hue-rotate(128deg) saturate(0.34) contrast(1.06) brightness(1.08)",
        "cover_filter": "hue-rotate(128deg) saturate(0.92) contrast(1.06) brightness(1.02)",
        "mist_color": "#3FD4B2",
        "seedance_cue": "deep emerald slate and dark jade atmosphere with brushed teal metal reflections and warm orange focal highlights",
        "ffmpeg_tint": "colorbalance=gs=0.08:bs=0.05:rs=-0.04,eq=contrast=1.06:brightness=-0.04:saturation=0.92",
    },
    {
        "id": "crimson_bronze",
        "name": "玄绯暗红",
        "bg": "#1E0D12",
        "bg_deep": "#120609",
        "accent": "#F07A62",
        "accent_bright": "#FFB4A2",
        "accent_rgb": "240,122,98",
        "aura": "radial-gradient(ellipse 84% 62% at 50% 45%, rgba(212,68,58,0.20) 0%, rgba(120,34,40,0.09) 48%, rgba(30,13,18,0) 80%)",
        "shade": "linear-gradient(180deg, rgba(20,8,12,0.84) 0px, rgba(30,13,18,0.56) 360px, rgba(38,16,22,0.44) 900px, rgba(32,14,19,0.48) 1280px, rgba(22,9,13,0.74) 1560px, rgba(14,6,8,0.88) 1920px)",
        "cover_shade": "linear-gradient(180deg, #100609 0%, rgba(24,9,13,0.82) 20%, rgba(36,13,18,0.52) 38%, rgba(24,9,13,0.12) 54%, rgba(24,9,13,0) 64%, rgba(24,9,13,0.34) 74%, rgba(16,6,9,0.84) 84%, #0E0407 94%)",
        "card_bg": "linear-gradient(155deg, rgba(50,22,28,0.84), rgba(22,9,13,0.90))",
        "bg_filter": "hue-rotate(-28deg) saturate(0.36) contrast(1.06) brightness(1.08)",
        "cover_filter": "hue-rotate(-28deg) saturate(0.95) contrast(1.08) brightness(1.02)",
        "mist_color": "#F07A62",
        "seedance_cue": "deep obsidian crimson and dark burgundy architectural mood with antique bronze and warm tangerine highlights",
        "ffmpeg_tint": "colorbalance=rs=0.08:rm=0.04:bs=-0.03,eq=contrast=1.07:brightness=-0.04:saturation=0.92",
    },
    {
        "id": "indigo_velvet",
        "name": "星夜靛紫",
        "bg": "#120F28",
        "bg_deep": "#090717",
        "accent": "#A18BFF",
        "accent_bright": "#D0C4FF",
        "accent_rgb": "161,139,255",
        "aura": "radial-gradient(ellipse 84% 62% at 50% 45%, rgba(132,96,246,0.22) 0%, rgba(66,44,148,0.09) 48%, rgba(18,15,40,0) 80%)",
        "shade": "linear-gradient(180deg, rgba(12,9,28,0.84) 0px, rgba(18,15,40,0.56) 360px, rgba(24,20,52,0.44) 900px, rgba(20,16,44,0.48) 1280px, rgba(13,10,30,0.74) 1560px, rgba(8,6,20,0.88) 1920px)",
        "cover_shade": "linear-gradient(180deg, #090716 0%, rgba(14,11,32,0.82) 20%, rgba(22,17,50,0.52) 38%, rgba(14,11,32,0.12) 54%, rgba(14,11,32,0) 64%, rgba(14,11,32,0.34) 74%, rgba(9,7,22,0.84) 84%, #070513 94%)",
        "card_bg": "linear-gradient(155deg, rgba(34,26,64,0.84), rgba(14,10,30,0.90))",
        "bg_filter": "hue-rotate(225deg) saturate(0.36) contrast(1.06) brightness(1.08)",
        "cover_filter": "hue-rotate(225deg) saturate(0.95) contrast(1.08) brightness(1.02)",
        "mist_color": "#A18BFF",
        "seedance_cue": "deep starlight indigo velvet shadows with subtle violet-silver metallic reflections and vivid orange accent lighting",
        "ffmpeg_tint": "colorbalance=bs=0.08:rs=0.04:gs=-0.03,eq=contrast=1.06:brightness=-0.04:saturation=0.94",
    },
    {
        "id": "graphite_teal",
        "name": "钛灰烟蓝",
        "bg": "#121C24",
        "bg_deep": "#0A1016",
        "accent": "#6CCAD8",
        "accent_bright": "#B6EBF2",
        "accent_rgb": "108,202,216",
        "aura": "radial-gradient(ellipse 84% 62% at 50% 45%, rgba(86,182,204,0.20) 0%, rgba(42,96,112,0.09) 48%, rgba(18,28,36,0) 80%)",
        "shade": "linear-gradient(180deg, rgba(11,18,24,0.84) 0px, rgba(18,28,36,0.56) 360px, rgba(22,36,46,0.44) 900px, rgba(18,30,38,0.48) 1280px, rgba(12,20,27,0.74) 1560px, rgba(8,13,18,0.88) 1920px)",
        "cover_shade": "linear-gradient(180deg, #080E12 0%, rgba(13,21,27,0.82) 20%, rgba(20,33,42,0.52) 38%, rgba(13,21,27,0.12) 54%, rgba(13,21,27,0) 64%, rgba(13,21,27,0.34) 74%, rgba(8,14,18,0.84) 84%, #070C10 94%)",
        "card_bg": "linear-gradient(155deg, rgba(28,42,52,0.84), rgba(12,20,26,0.90))",
        "bg_filter": "hue-rotate(155deg) saturate(0.30) contrast(1.06) brightness(1.10)",
        "cover_filter": "hue-rotate(155deg) saturate(0.88) contrast(1.08) brightness(1.04)",
        "mist_color": "#6CCAD8",
        "seedance_cue": "cool graphite steel and smoky slate-teal industrial cinema lighting with warm tangerine accent highlights",
        "ffmpeg_tint": "colorbalance=bs=0.05:gs=0.04:rs=-0.02,eq=contrast=1.06:brightness=-0.03:saturation=0.88",
    },
]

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


def _rank(ep_name: str):
    return sorted(
        THEMES,
        key=lambda t: hashlib.sha1(f"theme:{ep_name}:{t['id']}".encode("utf-8")).hexdigest(),
    )


def _resolve_history(ep_dir: str, n_avoid: int = 3):
    ep_dir = os.path.abspath(ep_dir).rstrip(os.sep)
    name = os.path.basename(ep_dir)
    parent = os.path.dirname(ep_dir)
    siblings = []
    if parent and os.path.isdir(parent):
        siblings = sorted(
            x
            for x in os.listdir(parent)
            if x < name
            and not x.startswith(("_", "."))
            and os.path.isdir(os.path.join(parent, x))
        )
    recent_ids = []
    for sib in siblings:
        ranked = _rank(sib)
        avoid = set(recent_ids[-n_avoid:]) if n_avoid > 0 else set()
        chosen = next((t for t in ranked if t["id"] not in avoid), ranked[0])
        recent_ids.append(chosen["id"])
    return name, (recent_ids[-n_avoid:] if n_avoid > 0 else [])


def pick_theme(ep_dir: str, n_avoid: int = 3, override_id: str | None = None) -> dict:
    """为当前期挑选视觉主题（支持 lines.json -> theme 显式指定；否则确定性避重轮换）。"""
    hit = by_id(override_id) if override_id else None
    if hit:
        chosen = hit
    else:
        name, avoid_list = _resolve_history(ep_dir, n_avoid=n_avoid)
        avoid = set(avoid_list)
        ranked = _rank(name)
        chosen = dict(next((t for t in ranked if t["id"] not in avoid), ranked[0]))
    chosen["title_orange"] = TITLE_ORANGE
    chosen["title_orange_bright"] = TITLE_ORANGE_BRIGHT
    chosen["title_orange_deep"] = TITLE_ORANGE_DEEP
    return chosen
