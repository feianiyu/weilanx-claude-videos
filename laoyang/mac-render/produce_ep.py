#!/usr/bin/env python3
"""老杨魔方 · Editorial Track v4.0 0-Token 融合编译器 + 一键静默出片入库器。

支持 50+ 统一浅烟雾灰咨询级组件（单期内自由混排 Track B Canvas + Track A SVG/地图/物理隐喻/棋盘博弈）
与 6 套国际咨询题材轨道预设，并支持前景新闻/政策实景证据卡（news_photo，不替代底图）。

用法：
  python3 produce_ep.py brief.json                  # 编译 + 预检 + 全流程出片 + 压发布版 + 上传 Google Drive
  python3 produce_ep.py brief.json --compile-only   # 只编译并预检（0 渲染）
  python3 produce_ep.py brief.json --no-upload      # 出片到本地 待审/，不上传云盘
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

_SCRIPT_DIR = Path(__file__).resolve().parent
_DEFAULT_REPO = (
    _SCRIPT_DIR.parent.parent
    if (_SCRIPT_DIR.parent / "knowledge-video/core").exists()
    else Path("/Users/yangfan/laoyang-render/repo")
)
REPO_ROOT = Path(os.environ.get("LAOYANG_REPO", str(_DEFAULT_REPO))).resolve()
ROOT = Path(
    os.environ.get(
        "LAOYANG_ROOT",
        str(REPO_ROOT.parent if (REPO_ROOT.parent / "待审").exists() else REPO_ROOT),
    )
).resolve()
_MAC_VENV_PY = ROOT / ".venv/bin/python"
PY = os.environ.get("LAOYANG_PYTHON") or (str(_MAC_VENV_PY) if _MAC_VENV_PY.exists() else sys.executable)
CORE = REPO_ROOT / "laoyang/knowledge-video/core"
EPS_DIR = REPO_ROOT / "laoyang/knowledge-video/episodes"
PHOTO_LIB = CORE / "assets/photo_lib"
OUTBOX_ROOT = Path(
    os.environ.get(
        "LAOYANG_OUTBOX",
        str(ROOT / "待审" if (ROOT / "待审").exists() else REPO_ROOT / "outbox"),
    )
).resolve()

DRIVE_READY_ID = "1wfnJYTsQAWXSgrpFKxvbpDI1Cx1p5Vsl"      # 03_待发布
DRIVE_DONE_ID = "1CG0f9QltDWCZqV97RwQXkfrXezU70PmH"       # 03_已完成
DRIVE_RCLONE_READY = "gdrive:老杨魔方视频工厂/03_待发布"


def build_runtime_env() -> dict[str, str]:
    """跨平台环境变量构造：macOS 本机保留代理与 mlx-whisper；Linux/云端容器直连并自动加载 .env/config.env。"""
    env = dict(os.environ)
    for cfg in (REPO_ROOT / ".env", ROOT / "config.env", REPO_ROOT / "config.env"):
        if cfg.exists():
            for line in cfg.read_text(encoding="utf-8").splitlines():
                s = line.strip()
                if not s or s.startswith("#") or "=" not in s:
                    continue
                k, v = s.split("=", 1)
                env.setdefault(k.strip(), v.strip().strip("\"'"))
    tts_env_file = ROOT / "tts.env"
    if tts_env_file.exists():
        env.setdefault("LY_TTS_ENV", str(tts_env_file))
    if sys.platform == "darwin":
        mac_whisper = Path("/Users/yangfan/mlx-whisper-env/bin/python")
        try:
            if mac_whisper.exists():
                env.setdefault("LY_WHISPER_PY", str(mac_whisper))
                env.setdefault("LY_WHISPER_MODEL", "mlx-community/whisper-small-mlx")
        except OSError:
            pass
        env.setdefault("HTTP_PROXY", "http://127.0.0.1:7897")
        env.setdefault("HTTPS_PROXY", "http://127.0.0.1:7897")
        env.setdefault("NO_PROXY", "127.0.0.1,localhost")
    return env

# Track B Canvas 组件（编译进 scenes.js，含 v5.0 麦肯锡/高盛顶级咨询图谱、NYT 动态数据图与 Nano Banana 透视解剖）
CANVAS_KINDS = {
    "open_number", "open_scissor", "open_meter", "open_myth",
    "hero_slam", "report_quote", "news_photo",
    "waterfall", "quadrant", "scissors", "heatmap", "marimekko", "scenario_fan", "balance_sheet", "diorama_reveal",
    "nyt_chart",
    "versus", "flow", "bar", "scale", "trend", "photo",
    "icon_stat", "ladder", "timeline", "gauge", "anchor",
}

# Track A 麦肯锡/BCG SVG 逻辑图、中国/世界地图、2.5D 物理隐喻与棋盘博弈（直通 CARD_RENDER）
CARD_RENDER_KINDS = {
    "sankey", "iceberg", "cycle", "tree", "funnel", "pyramid", "venn", "dots", "forces",
    "tilemap", "flowmap", "bubble", "race", "diverge", "pnbar",
    "metaphor", "actors", "social", "ticker",
}

# Dossier Track v2（机构档案/调查报告三维题材套件竖版口播轨）
DOSSIER_KINDS = {
    "dossier_cover", "dossier_doc", "dossier_ruler", "dossier_profile",
    "dossier_footage", "dossier_ledger", "dossier_close",
    "dossier_sankey", "dossier_tilemap", "dossier_iceberg", "dossier_actors",
    "dossier_nyt_chart",
}

DOSSIER_PRESETS = {
    "seismic_alert", "policy_brief", "capital_grid", "macro_chronicle", "paper_special",
}

# Observatory Track v1（极地光学观测轨 · 100% 纯代码光学舞台 · 零实景图）
OBSERVATORY_KINDS = {
    "obs_stream", "obs_curve", "obs_array", "obs_wireframe",
    "obs_split", "obs_cascade", "obs_ledger", "obs_close",
}

# Collage Track v1（财经杂志纸艺拼贴轨 · 12fps 手作微定格 × 30fps 镜头与字幕）
COLLAGE_KINDS = {
    "collage_cover", "collage_clipping", "collage_steps", "collage_split",
    "collage_chart", "collage_cutout", "collage_ledger", "collage_close",
    "collage_sankey", "collage_tilemap", "collage_iceberg",
}

COLLAGE_PRESETS = {
    "newsprint_red", "kraft_cobalt", "charcoal_amber", "cotton_emerald",
}

# Cinemag Track v1（4号/影图轨 · 黑金摄影杂志 × 代码混合运镜舞台）
CINEMAG_KINDS = {
    "cinemag_mask", "cinemag_spotlight", "cinemag_parallax",
    "cinemag_flash", "cinemag_split", "cinemag_quote",
}

# TrueStory Track v1（5号/实证轨 · 一手原件两段式推镜 × 代码化质检归档，完全兼容 4号影图轨原语）
TRUESTORY_NATIVE_KINDS = {
    "truestory_doc_zoom", "truestory_callout", "truestory_contrast", "truestory_close",
}
TRUESTORY_KINDS = TRUESTORY_NATIVE_KINDS | CINEMAG_KINDS
TRUESTORY_FORBIDDEN_WORDS = (
    "账本", "扎眼", "扎心", "老板必看", "民企老板必看", "千万别", "三招教你",
    "避坑指南", "洗劫", "崩塌", "爆雷", "白干", "惊天真相", "割肉",
    "水龙头开着", "宏观水箱", "赋能", "维度", "底层逻辑闭环", "物价偏冷",
)

# Cine3D Track v2（6号/空间轨 · 科技奢华 3D 物理剖面 × 2D 逻辑分层）
CINE3D_V2_KINDS = {
    "space_cutaway", "space_facility", "space_network",
    "space_chain_2d", "space_number_2d", "space_quote_2d",
}

VALID_KINDS = CANVAS_KINDS | CARD_RENDER_KINDS


TRACK_ALIASES = {
    "1": "anim_v2", "1号": "anim_v2", "1号轨": "anim_v2", "一号": "anim_v2", "一号轨": "anim_v2",
    "咨询": "anim_v2", "咨询轨": "anim_v2", "editorial": "anim_v2", "anim": "anim_v2", "anim_v2": "anim_v2",
    "2": "dossier_v1", "2号": "dossier_v1", "2号轨": "dossier_v1", "二号": "dossier_v1", "二号轨": "dossier_v1",
    "档案": "dossier_v1", "档案轨": "dossier_v1", "dossier": "dossier_v1", "dossier_v1": "dossier_v1",
    "3": "collage_v1", "3号": "collage_v1", "3号轨": "collage_v1", "三号": "collage_v1", "三号轨": "collage_v1",
    "拼贴": "collage_v1", "拼贴轨": "collage_v1", "collage": "collage_v1", "collage_v1": "collage_v1",
    "4": "cinemag_v1", "4号": "cinemag_v1", "4号轨": "cinemag_v1", "四号": "cinemag_v1", "四号轨": "cinemag_v1",
    "影图": "cinemag_v1", "影图轨": "cinemag_v1", "cinemag": "cinemag_v1", "cinemag_v1": "cinemag_v1",
    "5": "truestory_v1", "5号": "truestory_v1", "5号轨": "truestory_v1", "五号": "truestory_v1", "五号轨": "truestory_v1",
    "轨道5": "truestory_v1", "实证": "truestory_v1", "实证轨": "truestory_v1", "实证短片": "truestory_v1", "实证短片轨": "truestory_v1",
    "truestory": "truestory_v1", "truestory_v1": "truestory_v1", "true_story": "truestory_v1", "true-story": "truestory_v1",
    "6": "cine3d_v2", "6号": "cine3d_v2", "6号轨": "cine3d_v2", "六号": "cine3d_v2", "六号轨": "cine3d_v2",
    "空间": "cine3d_v2", "空间轨": "cine3d_v2", "立体": "cine3d_v2", "立体轨": "cine3d_v2", "cine3d_v2": "cine3d_v2",
    "observatory": "observatory_v1", "observatory_v1": "observatory_v1", "黑金轨": "observatory_v1",
}


def resolve_track_layout(brief: dict) -> str:
    raw = str(brief.get("track") or brief.get("layout") or "anim_v2").strip().lower()
    return TRACK_ALIASES.get(raw, raw)


def is_dossier_brief(brief: dict) -> bool:
    return resolve_track_layout(brief) == "dossier_v1"


def is_observatory_brief(brief: dict) -> bool:
    return resolve_track_layout(brief) == "observatory_v1"


def is_collage_brief(brief: dict) -> bool:
    return resolve_track_layout(brief) == "collage_v1"


def is_cinemag_brief(brief: dict) -> bool:
    return resolve_track_layout(brief) == "cinemag_v1"


def is_truestory_brief(brief: dict) -> bool:
    return resolve_track_layout(brief) == "truestory_v1"


def is_cine3d_v2_brief(brief: dict) -> bool:
    return resolve_track_layout(brief) == "cine3d_v2"

# 6 套国际顶级咨询视觉原型（v5.0：每期强制轮换，禁止与上一期复用同一原型与开场钩子）
TRACK_PRESETS = {
    "fiscal_ledger":    ["open_number", "waterfall", "balance_sheet", "sankey", "diorama_reveal", "news_photo", "anchor"],
    "macro_divergence": ["open_scissor", "scissors", "quadrant", "tilemap", "diorama_reveal", "hero_slam", "anchor"],
    "global_geoflow":   ["open_number", "flowmap", "marimekko", "diorama_reveal", "news_photo", "timeline", "anchor"],
    "industry_cycle":   ["open_meter", "scenario_fan", "heatmap", "metaphor", "diorama_reveal", "photo", "anchor"],
    "policy_anatomy":   ["open_myth", "diorama_reveal", "waterfall", "report_quote", "news_photo", "actors", "anchor"],
    "crisis_stress":    ["open_scissor", "heatmap", "scissors", "balance_sheet", "hero_slam", "report_quote", "anchor"],
}


def cjk_len(s: str) -> float:
    return sum(1.0 if ord(c) > 127 else 0.55 for c in s)


def extract_zh_anchors(sub: str, max_n: int = 4) -> list[str]:
    chunks = [c for c in re.findall(r"[\u4e00-\u9fff]{2,}", sub) if len(c) >= 2]
    if not chunks:
        return []
    if len(chunks) <= max_n:
        picked = chunks
    else:
        idxs = [round(i * (len(chunks) - 1) / (max_n - 1)) for i in range(max_n)]
        picked = [chunks[i] for i in dict.fromkeys(idxs)]
    return [c[:4] if len(c) > 4 else c for c in picked]


def read_pixabay_key() -> str:
    cfg = ROOT / "config.env"
    if cfg.exists():
        for line in cfg.read_text(encoding="utf-8").splitlines():
            if line.startswith("PIXABAY_API_KEY="):
                return line.split("=", 1)[1].strip().strip("\"'")
    return os.environ.get("PIXABAY_API_KEY", "")


def fetch_pixabay_photo(query: str, dest: Path, orientation: str = "horizontal") -> bool:
    key = read_pixabay_key()
    if not key:
        return False
    url = f"https://pixabay.com/api/?key={key}&q={urllib.parse.quote(query)}&image_type=photo&orientation={orientation}&per_page=8&safesearch=true"
    rt_env = build_runtime_env()
    px = rt_env.get("HTTPS_PROXY") or rt_env.get("HTTP_PROXY")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({"http": px, "https": px})) if px else urllib.request.build_opener()
    try:
        with opener.open(url, timeout=15) as r:
            data = json.loads(r.read().decode("utf-8"))
        hits = data.get("hits") or []
        if not hits:
            return False
        hits.sort(key=lambda h: (h.get("imageHeight", 0) * h.get("imageWidth", 0)), reverse=True)
        img_url = hits[0].get("largeImageURL") or hits[0].get("webformatURL")
        with opener.open(img_url, timeout=25) as ir:
            dest.write_bytes(ir.read())
        return True
    except Exception:
        return False


def normalize_vertical_bg(src: Path, dest: Path, target_w: int = 1440, target_h: int = 2560) -> None:
    """将每期定制主题底图居中裁切并无损 Lanczos 规范至 1440×2560（9:16 超清，100% 过 build.py 高清门禁）。"""
    from PIL import Image, ImageOps
    im = Image.open(src).convert("RGB")
    im = ImageOps.fit(im, (target_w, target_h), method=Image.LANCZOS, centering=(0.5, 0.5))
    im.save(dest, format="JPEG", quality=94, optimize=True)


def validate_brief(brief: dict) -> list[str]:
    errs = []
    for k in ("slug", "ep", "series_title", "series_sub", "column", "cover", "publish", "shots"):
        if k not in brief:
            errs.append(f"缺少必填字段: {k}")
    if errs:
        return errs

    shots = brief["shots"]
    if len(shots) < 6:
        errs.append(f"分镜数过少（{len(shots)} 镜），建议 10–16 镜句级切分")

    s0 = shots[0].get("sub", "")
    if len(s0) > 30:
        errs.append(f"门禁1失败：第 1 句 {len(s0)} 字（必须 ≤30 字，5 秒内抛出钩子）")

    ptitle = brief["publish"].get("title", "")
    if len(ptitle) > 16:
        errs.append(f"门禁2失败：publish.title「{ptitle}」共 {len(ptitle)} 字（必须 ≤16 字）")

    cov = brief["cover"]
    ctitle = cov.get("title", "")
    ctopic = cov.get("topic", "")
    if not ctopic or ctopic not in ctitle.replace("<br>", ""):
        errs.append(f"门禁3失败：cover.topic「{ctopic}」必须是 cover.title 的精确子串")
    for idx, line in enumerate(ctitle.split("<br>"), 1):
        if cjk_len(line) > 8.6:
            errs.append(f"门禁3失败：cover.title 第 {idx} 行「{line}」过宽（等效 {cjk_len(line):.1f} 字，须 ≤8.5）")

    dossier = is_dossier_brief(brief)
    observatory = is_observatory_brief(brief)
    collage = is_collage_brief(brief)
    cinemag = is_cinemag_brief(brief)
    truestory = is_truestory_brief(brief)
    cine3d_v2 = is_cine3d_v2_brief(brief)
    if dossier:
        preset_id = brief.get("preset") or brief.get("dossierPreset")
        if preset_id and preset_id not in DOSSIER_PRESETS:
            errs.append(f"未知 Dossier 题材套件 preset='{preset_id}'，可用：{sorted(DOSSIER_PRESETS)}")
    if collage:
        preset_id = brief.get("preset") or brief.get("collagePreset")
        if preset_id and preset_id not in COLLAGE_PRESETS:
            errs.append(f"未知 Collage 纸艺套件 preset='{preset_id}'，可用：{sorted(COLLAGE_PRESETS)}")
    prev_kind = None
    for i, sh in enumerate(shots, 1):
        kind = sh.get("kind", "")
        if truestory:
            if kind not in TRUESTORY_KINDS:
                errs.append(f"镜 {i:02d} 未知 5号/实证轨原语 kind='{kind}'，可用：{sorted(TRUESTORY_KINDS)}")
            if prev_kind and kind == prev_kind:
                errs.append(f"门禁5失败：镜 {i-1:02d} 与镜 {i:02d} 连续重复使用同一组件 '{kind}'")
            prev_kind = kind
            d_obj = sh.get("data") or {}
            pq = sh.get("pixabay_query") or d_obj.get("pixabay_query", "")
            for _pk in ("photo", "photo2", "fg_photo", "bg_photo"):
                ph = sh.get(_pk) or d_obj.get(_pk, "")
                if ph and isinstance(ph, str) and not ph.startswith(("assets/", "data:")):
                    cand = PHOTO_LIB / (ph if os.path.splitext(ph)[1] else f"{ph}.jpg")
                    if not pq and not cand.exists() and not Path(ph).exists():
                        avail = sorted(p.stem for p in PHOTO_LIB.glob("*.jpg"))
                        errs.append(f"镜 {i:02d} 找不到实证素材 {_pk}='{ph}'（且未给 pixabay_query），photo_lib 可用：{avail}")
            continue
        if cine3d_v2:
            if kind not in CINE3D_V2_KINDS:
                errs.append(f"镜 {i:02d} 未知 Cine3D_v2 原语 kind='{kind}'，可用：{sorted(CINE3D_V2_KINDS)}")
            if prev_kind and kind == prev_kind:
                errs.append(f"门禁5失败：镜 {i-1:02d} 与镜 {i:02d} 连续重复使用同一组件 '{kind}'")
            prev_kind = kind
            continue
        if cinemag:
            if kind not in CINEMAG_KINDS:
                errs.append(f"镜 {i:02d} 未知 Cinemag 原语 kind='{kind}'，可用：{sorted(CINEMAG_KINDS)}")
            if i == 1 and kind != "cinemag_mask":
                errs.append(f"4号/影图轨镜 01 必须使用 cinemag_mask（当前为 {kind}）")
            if prev_kind and kind == prev_kind:
                errs.append(f"门禁5失败：镜 {i-1:02d} 与镜 {i:02d} 连续重复使用同一组件 '{kind}'")
            prev_kind = kind
            d_obj = sh.get("data") or {}
            pq = sh.get("pixabay_query") or d_obj.get("pixabay_query", "")
            for _pk in ("photo", "photo2", "fg_photo", "bg_photo"):
                ph = sh.get(_pk) or d_obj.get(_pk, "")
                if ph and isinstance(ph, str) and not ph.startswith(("assets/", "data:")):
                    cand = PHOTO_LIB / (ph if os.path.splitext(ph)[1] else f"{ph}.jpg")
                    if not pq and not cand.exists() and not Path(ph).exists():
                        avail = sorted(p.stem for p in PHOTO_LIB.glob("*.jpg"))
                        errs.append(f"镜 {i:02d} 找不到影图素材 {_pk}='{ph}'（且未给 pixabay_query），photo_lib 可用：{avail}")
            continue
        if collage:
            if kind not in COLLAGE_KINDS:
                errs.append(f"镜 {i:02d} 未知 Collage 原语 kind='{kind}'，可用：{sorted(COLLAGE_KINDS)}")
            if i == 1 and kind != "collage_cover":
                errs.append(f"Collage 轨道镜 01 必须使用 collage_cover（当前为 {kind}）")
            if prev_kind and kind == prev_kind:
                errs.append(f"门禁5失败：镜 {i-1:02d} 与镜 {i:02d} 连续重复使用同一组件 '{kind}'")
            prev_kind = kind
            if kind == "collage_cutout":
                d_obj = sh.get("data") or {}
                for _pk in ("collage_img", "img", "photo"):
                    ph = sh.get(_pk) or d_obj.get(_pk, "")
                    if ph and isinstance(ph, str) and not ph.startswith(("assets/", "data:")):
                        cand = PHOTO_LIB / (ph if os.path.splitext(ph)[1] else f"{ph}.jpg")
                        if not cand.exists() and not Path(ph).exists():
                            errs.append(f"镜 {i:02d} 找不到拼贴图 '{ph}'（留空时会自动降级为程序化纸艺插画）")
            continue
        if observatory:
            if kind not in OBSERVATORY_KINDS:
                errs.append(f"镜 {i:02d} 未知 Observatory 原语 kind='{kind}'，可用：{sorted(OBSERVATORY_KINDS)}")
            if i == 1 and kind != "obs_stream":
                errs.append(f"Observatory 轨道镜 01 必须使用 obs_stream（当前为 {kind}）")
            if prev_kind and kind == prev_kind:
                errs.append(f"门禁5失败：镜 {i-1:02d} 与镜 {i:02d} 连续重复使用同一组件 '{kind}'")
            prev_kind = kind
            continue
        if dossier:
            if kind not in DOSSIER_KINDS:
                errs.append(f"镜 {i:02d} 未知 Dossier 组件 kind='{kind}'，可用：{sorted(DOSSIER_KINDS)}")
            if i == 1 and kind != "dossier_cover":
                errs.append(f"Dossier 轨道镜 01 必须使用 dossier_cover（当前为 {kind}）")
            if prev_kind and kind == prev_kind:
                errs.append(f"门禁5失败：镜 {i-1:02d} 与镜 {i:02d} 连续重复使用同一组件 '{kind}'")
            prev_kind = kind
            if kind in ("dossier_cover", "dossier_footage"):
                d_obj = sh.get("data") or {}
                ph = sh.get("photo") or d_obj.get("photo", "")
                pq = sh.get("pixabay_query") or d_obj.get("pixabay_query", "")
                if ph and not ph.startswith("assets/"):
                    cand = PHOTO_LIB / (ph if ph.endswith(".jpg") else f"{ph}.jpg")
                    if not pq and not cand.exists() and not Path(ph).exists():
                        avail = sorted(p.stem for p in PHOTO_LIB.glob("*.jpg"))
                        errs.append(f"镜 {i:02d} 找不到实景图 '{ph}'（且未给 pixabay_query），photo_lib 可用：{avail}")
            continue

        if kind not in VALID_KINDS:
            errs.append(f"镜 {i:02d} 未知组件 kind='{kind}'")
        if i == 1 and not kind.startswith("open_"):
            errs.append(f"镜 01 必须使用开场组件 open_number / open_scissor / open_meter / open_myth（当前为 {kind}）")
        if prev_kind and kind == prev_kind:
            errs.append(f"门禁5失败：镜 {i-1:02d} 与镜 {i:02d} 连续重复使用同一组件 '{kind}'")
        prev_kind = kind

        t = sh.get("title", "")
        if kind not in ("hero_slam", "report_quote") and kind in CANVAS_KINDS and cjk_len(t) > 13.0:
            errs.append(f"门禁4失败：镜 {i:02d} 标题「{t}」过长（须 ≤12 字防右边界挤压）")

        if kind in ("photo", "news_photo"):
            ph = sh.get("photo", "")
            pq = sh.get("pixabay_query", "")
            cand = PHOTO_LIB / (ph if ph.endswith(".jpg") else f"{ph}.jpg")
            if not pq and not cand.exists() and not Path(ph).exists():
                avail = sorted(p.stem for p in PHOTO_LIB.glob("*.jpg"))
                errs.append(f"镜 {i:02d} 找不到实景图 '{ph}'（且未给 pixabay_query），photo_lib 可用：{avail}")
    return errs


def js_str(obj) -> str:
    return json.dumps(obj, ensure_ascii=False)


def compile_scene_fn(idx: int, sh: dict, resolved_photo: str = "") -> str:
    sid = f"s{idx:02d}"
    kind = sh["kind"]
    title = sh.get("title", "")
    sub = sh.get("header_sub", "")
    footer = sh.get("footer", "")
    foot_call = f"    drawFooterLine(g, pal, {js_str(footer)}, span(ctx, 0.62, 0.92), 795);\n" if footer else ""

    if kind == "open_number":
        cfg = {
            "title": title, "sub": sub,
            "bigNum": sh.get("big_num", ""), "bigLabel": sh.get("big_label", ""),
            "branches": sh.get("branches", [["旧格局", "传统模式承压"], ["新变局", "结构加速重塑"]]),
            "gapLabel": sh.get("gap_label", "分化"), "hookLine": sh.get("hook_line", ""),
        }
        return f"  function {sid}(ctx) {{\n    ctx.viz.drawOpeningBeat('number_shock', {js_str(cfg)}, ctx);\n  }}\n"

    if kind == "open_scissor":
        cfg = {
            "title": title, "sub": sub,
            "upLabel": sh.get("up_label", "趋势上行 ↑"), "downLabel": sh.get("down_label", "旧动能下行 ↓"),
            "hookLine": sh.get("hook_line", ""),
        }
        return f"  function {sid}(ctx) {{\n    ctx.viz.drawOpeningBeat('scissor_split', {js_str(cfg)}, ctx);\n  }}\n"

    if kind == "open_meter":
        cfg = {
            "title": title, "sub": sub,
            "items": sh.get("items", []), "contrast": sh.get("contrast"),
            "hookLine": sh.get("hook_line", ""), "payoff": sh.get("payoff", ""),
        }
        return f"  function {sid}(ctx) {{\n    ctx.viz.drawOpeningBeat('meter_surge', {js_str(cfg)}, ctx);\n  }}\n"

    if kind == "open_myth":
        cfg = {
            "title": title, "sub": sub,
            "myth": sh.get("myth", ""), "truth": sh.get("truth", ""),
            "hookLine": sh.get("hook_line", ""),
        }
        return f"  function {sid}(ctx) {{\n    ctx.viz.drawOpeningBeat('myth_flip', {js_str(cfg)}, ctx);\n  }}\n"

    if kind == "hero_slam":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    ctx.viz.drawHeroSlam({js_str(sh.get('big_text', title))}, {js_str(sh.get('sub_text', sub))}, {js_str(sh.get('tag', ''))}, span(ctx, 0.0, 0.85), ctx.localT);\n"
            f"  }}\n"
        )

    if kind == "report_quote":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawReportQuote({js_str(sh.get('source', 'INTERNATIONAL REPORT'))}, {js_str(sh.get('date', '2026'))}, {js_str(sh.get('lines', []))}, {int(sh.get('highlight_idx', 1))}, span(ctx, 0.05, 0.88), localT, {{ y: 180 }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "news_photo":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawNewsPhoto('../assets/{resolved_photo}', {js_str(sh.get('source', '政策现场'))}, {js_str(sh.get('headline', ''))}, {js_str(sh.get('note', ''))}, span(ctx, 0.05, 0.86), localT, {{ y: 185, h: 480 }});\n"
            f"  }}\n"
        )

    if kind == "waterfall":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawWaterfallBridge({js_str(sh.get('items', []))}, span(ctx, 0.05, 0.88), {{ unit: {js_str(sh.get('unit', ''))}, footnote: {js_str(sh.get('footnote', ''))} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "quadrant":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawQuadrantMatrix({js_str(sh.get('items', []))}, span(ctx, 0.05, 0.88), {{ xAxis: {js_str(sh.get('x_axis', '流动性 →'))}, yAxis: {js_str(sh.get('y_axis', '↑ 现金流回报'))}, quads: {js_str(sh.get('quads', ['高回报·低流动', '核心压舱石', '双低陷阱区', '高流动·薄利']))}, focusQuad: {int(sh.get('focus_quad', 1))} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "scissors":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawScissorsChart({js_str(sh.get('series_a', []))}, {js_str(sh.get('series_b', []))}, span(ctx, 0.05, 0.88), {{ xLabels: {js_str(sh.get('x_labels', []))}, labelA: {js_str(sh.get('label_a', '核心指标'))}, labelB: {js_str(sh.get('label_b', '对照指标'))}, gapNote: {js_str(sh.get('gap_note', ''))} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "heatmap":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawRiskHeatmap({js_str(sh.get('rows', []))}, {js_str(sh.get('cols', []))}, {js_str(sh.get('values', []))}, span(ctx, 0.05, 0.88), {{ legendLow: {js_str(sh.get('legend_low', '冷清/承压'))}, legendHigh: {js_str(sh.get('legend_high', '强承接/高韧性'))} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "marimekko":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawMarimekkoBar({js_str(sh.get('columns', []))}, span(ctx, 0.05, 0.88));\n"
            f"{foot_call}  }}\n"
        )

    if kind == "scenario_fan":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawScenarioFan({js_str(sh.get('hist', []))}, {js_str(sh.get('scenarios', {}))}, span(ctx, 0.05, 0.88), {{ xLabels: {js_str(sh.get('x_labels', []))}, unit: {js_str(sh.get('unit', ''))} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "balance_sheet":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawBalanceSheet({js_str(sh.get('left_items', []))}, {js_str(sh.get('right_items', []))}, span(ctx, 0.05, 0.88), {{ leftTitle: {js_str(sh.get('left_title', '资产与进账'))}, rightTitle: {js_str(sh.get('right_title', '刚性负债与成本'))}, gapText: {js_str(sh.get('gap_text', ''))} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "diorama_reveal":
        img_a = sh.get("img_a", "diorama_a.jpg")
        img_b = sh.get("img_b", "diorama_b.jpg")
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawDioramaReveal('../assets/{img_a}', '../assets/{img_b}', {js_str(sh.get('callouts', []))}, span(ctx, 0.05, 0.90), localT, {{ scanDir: {js_str(sh.get('scan_dir', 'vertical'))}, tagA: {js_str(sh.get('tag_a', '表象结构'))}, tagB: {js_str(sh.get('tag_b', '内部透视'))} }});\n"
            f"  }}\n"
        )

    if kind == "nyt_chart":
        nyt_cfg = {
            "mode": sh.get("mode", "line"),
            "kicker": sh.get("kicker", ""),
            "counter": sh.get("counter"),
            "x_labels": sh.get("x_labels", []),
            "series": sh.get("series", []),
            "series_label": sh.get("series_label", ""),
            "series_b": sh.get("series_b"),
            "series_b_label": sh.get("series_b_label", ""),
            "band_high": sh.get("band_high"),
            "band_low": sh.get("band_low"),
            "highlight_idx": sh.get("highlight_idx"),
            "annotations": sh.get("annotations", []),
            "unit": sh.get("unit", ""),
            "val_suffix": sh.get("val_suffix", ""),
            "source": sh.get("source", ""),
        }
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawNytChart({js_str(nyt_cfg)}, span(ctx, 0.04, 0.90), localT);\n"
            f"{foot_call}  }}\n"
        )

    if kind == "photo":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.14));\n"
            f"    viz.drawPhotoSlice('../assets/{resolved_photo}', {js_str(sh.get('caption', ''))}, {js_str(sh.get('badge', ''))}, span(ctx, 0.06, 0.85), localT, {{ y: 195, h: 470 }});\n"
            f"  }}\n"
        )

    if kind == "versus":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawOpenVersus({js_str(sh.get('left', []))}, {js_str(sh.get('right', []))}, span(ctx, 0.05, 0.84), {{ y: 315, arrow: {js_str(sh.get('arrow', '→'))}, centerLabel: {js_str(sh.get('center_label', '切换'))} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "flow":
        n1, n2 = sh.get("note1", ""), sh.get("note2", "")
        note_js = ""
        if n1 or n2:
            note_js = (
                "    const pNote = span(ctx, 0.44, 0.88);\n"
                "    if (pNote > 0) {\n"
                "      g.save(); g.globalAlpha = pNote; g.textAlign = 'left';\n"
                f"      if ({js_str(n1)}) {{ g.font = '800 34px \"NSC\", sans-serif'; g.fillStyle = pal.ivory; g.fillText({js_str(n1)}, 0, 555); }}\n"
                f"      if ({js_str(n2)}) {{ g.font = '700 30px \"NSC\", sans-serif'; g.fillStyle = pal.slate; g.fillText({js_str(n2)}, 0, 616); }}\n"
                "      g.restore();\n    }\n"
            )
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawFlowChain({js_str(sh.get('nodes', []))}, span(ctx, 0.05, 0.78), localT, {{ y: 390 }});\n"
            f"{note_js}{foot_call}  }}\n"
        )

    if kind == "bar":
        items = sh.get("items", [])
        start_y = 255 if len(items) <= 3 else 225
        row_gap = 145 if len(items) <= 3 else 122
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawBarAxis({js_str(items)}, span(ctx, 0.05, 0.84), {{ startY: {start_y}, rowGap: {row_gap} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "scale":
        tilt_dir = -1 if sh.get("tilt", "left") == "left" else 1
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, W, pal, viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    const tilt = ({tilt_dir}) * (0.02 + 0.16 * span(ctx, 0.08, 0.80)) + Math.sin(localT * 1.9) * 0.012;\n"
            f"    viz.drawScale(W / 2, 325, 560, tilt, {js_str(sh.get('left_label', '左侧'))}, {js_str(sh.get('right_label', '右侧'))});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "trend":
        lines_js = []
        for s_item in sh.get("series", []):
            col_expr = "pal.orange" if s_item.get("highlight") else "pal.accent"
            lines_js.append(f"{{ pts: {js_str(s_item['pts'])}, color: {col_expr}, endLabel: {js_str(s_item.get('label', ''))} }}")
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz, localT }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawTrendChart([{', '.join(lines_js)}], {js_str(sh.get('x_labels', []))}, span(ctx, 0.04, 0.86), localT, {{ y0: 215, h: 350, unit: {js_str(sh.get('unit', ''))} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "icon_stat":
        tags = sh.get("tags", [])
        tags_js = ""
        if tags:
            if len(tags) <= 3:
                tags_js = (
                    f"    {js_str(tags)}.forEach((t, i) => {{\n"
                    "      const tp = span(ctx, 0.40 + i * 0.16, 0.58 + i * 0.16);\n"
                    "      if (tp <= 0) return;\n"
                    "      g.save(); g.globalAlpha = tp; g.textAlign = 'left'; g.font = '900 36px \"NSC\", sans-serif';\n"
                    "      g.fillStyle = i % 2 === 0 ? pal.orange : pal.accentBright;\n"
                    "      g.fillText(t, 0, 580 + i * 68); g.restore();\n    });\n"
                )
            else:
                tags_js = (
                    f"    {js_str(tags)}.forEach((t, i) => {{\n"
                    "      const tp = span(ctx, 0.42 + i * 0.12, 0.56 + i * 0.12);\n"
                    "      if (tp <= 0) return;\n"
                    "      const col = i % 2, row = Math.floor(i / 2);\n"
                    "      g.save(); g.globalAlpha = tp; g.textAlign = 'left'; g.font = '900 36px \"NSC\", sans-serif';\n"
                    "      g.fillStyle = i % 2 === 0 ? pal.orange : pal.accentBright;\n"
                    "      g.fillText(t, col * 430, 610 + row * 74); g.restore();\n    });\n"
                )
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.14));\n"
            f"    viz.drawIconStat({js_str(sh.get('icon', 'bank'))}, {js_str(sh.get('val', ''))}, {js_str(sh.get('label', ''))}, {js_str(sh.get('desc', ''))}, span(ctx, 0.05, 0.45), {{ y: 280 }});\n"
            f"{tags_js}{foot_call}  }}\n"
        )

    if kind == "ladder":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawStepLadder({js_str(sh.get('tiers', []))}, span(ctx, 0.06, 0.84), {{ baseY: 575, maxH: 300 }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "timeline":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawTimeline({js_str(sh.get('nodes', []))}, span(ctx, 0.06, 0.88), {{ y: 440, leftTag: {js_str(sh.get('left_tag', '周期演进'))}, rightBig: {js_str(sh.get('right_big', '新拐点'))}, sub: {js_str(sh.get('timeline_sub', ''))} }});\n"
            f"  }}\n"
        )

    if kind == "gauge":
        sv, ev = float(sh.get("start", 0.72)), float(sh.get("end", 0.30))
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, W, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    const v = {sv} + ({ev - sv:.3f}) * span(ctx, 0.06, 0.82);\n"
            f"    viz.drawGauge(W / 2, 495, 175, v, {{ label: {js_str(sh.get('label', '指标'))}, valText: v < 0.48 ? {js_str(sh.get('val_low', '偏低'))} : {js_str(sh.get('val_high', '承压'))} }});\n"
            f"{foot_call}  }}\n"
        )

    if kind == "anchor":
        return (
            f"  function {sid}(ctx) {{\n"
            f"    const {{ g, pal, viz }} = ctx;\n"
            f"    viz.drawEditorialHeader({js_str(title)}, {js_str(sub)}, span(ctx, 0.0, 0.12));\n"
            f"    viz.drawAnchorList({js_str(sh.get('items', []))}, span(ctx, 0.05, 0.74), {{ startY: 196, rowGap: 160 }});\n"
            f"{foot_call}  }}\n"
        )

    raise ValueError(f"Unsupported canvas kind: {kind}")


def compile_dossier_episode(brief: dict) -> Path:
    ep_dir = EPS_DIR / brief["slug"]
    assets_dir = ep_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)

    tags = list(brief["publish"].get("tags") or [])
    if "#民营企业" not in tags:
        tags = ["#民营企业"] + tags
    tags = tags[:4]

    lines_obj, cards_arr, secs_map, secs_list = {}, [], {}, []
    for i, sh in enumerate(brief["shots"], 1):
        vk, sk = f"v{i:02d}", f"s{i:02d}"
        kind = sh["kind"]
        sec_lbl = sh.get("sec", f"章节{min(6, (i - 1) // 2 + 1)}")
        if sec_lbl not in secs_map:
            sec_id = f"s{len(secs_list) + 1}"
            secs_map[sec_lbl] = sec_id
            secs_list.append({"id": sec_id, "label": sec_lbl})
        sec_id = secs_map[sec_lbl]

        lines_obj[vk] = {
            "sec": sec_id,
            "sub": sh["sub"],
            "emo": sh.get("emo", "hook" if i == 1 else ("ask" if i == len(brief["shots"]) else "fact")),
        }
        anchors = sh.get("steps") or extract_zh_anchors(sh["sub"], max_n=4)
        card_data = dict(sh.get("data") or {})
        for k in (
            "title", "subtitle", "kicker", "meta", "source", "note", "timestamp", "question", "credit", "variant", "verdict",
            "mode", "counter", "x_labels", "series", "series_label", "series_b", "series_b_label",
            "band_high", "band_low", "highlight_idx", "annotations", "unit", "val_suffix", "takeaway",
        ):
            if k in sh and k not in card_data:
                card_data[k] = sh[k]

        if kind in ("dossier_cover", "dossier_footage"):
            ph = sh.get("photo") or card_data.get("photo", "")
            pq = sh.get("pixabay_query") or card_data.pop("pixabay_query", "")
            resolved = ""
            if ph:
                if ph.startswith("assets/") and (ep_dir / ph).exists():
                    resolved = ph
                else:
                    fname = ph if ph.endswith(".jpg") else f"{ph}.jpg"
                    src = PHOTO_LIB / fname if (PHOTO_LIB / fname).exists() else Path(ph)
                    if src.exists():
                        shutil.copy2(src, assets_dir / src.name)
                        resolved = f"assets/{src.name}"
            if not resolved and pq:
                fname = f"px_{sk}.jpg"
                if fetch_pixabay_photo(pq, assets_dir / fname):
                    resolved = f"assets/{fname}"
                else:
                    shutil.copy2(PHOTO_LIB / "fiscal_hall.jpg", assets_dir / fname)
                    resolved = f"assets/{fname}"
            if resolved:
                card_data["photo"] = resolved

        step_specs = [a if "|" in a else f"{vk}|{a}|s" for a in anchors]
        cards_arr.append({
            "id": sk, "type": kind, "rel": sh.get("rel", "演进"),
            "at": vk, "steps": step_specs, "data": card_data,
        })

    bgm_cfg = dict(brief.get("bgm") or {})
    bgm_cfg.setdefault("seed", 1)
    bgm_cfg.setdefault("depth_db", 12.0)
    bgm_cfg.setdefault("target_gap_db", 15.0)

    lines_json = {
        "style": "deep", "v": 3, "layout": "dossier_v1",
        "intro": False, "chapterTrans": False, "morph": False,
        "ipStinger": brief.get("ip_stinger", {"pos": "outro"}),
        "pace": {"on": True, "lo": 0.9, "target": 0.97, "open_sec": 20, "open_lo": 1.0, "max": 1.15, "open_max": 1.25},
        "bgm": bgm_cfg, "cubeBg": False, "bgs": [],
        "gapSec": 0.22, "secGap": 0.35, "tailSec": 1.0,
        "payoff": brief.get("payoff", "v03"),
        "situation": brief.get("situation", brief["shots"][0]["sub"]),
        "tension": brief.get("tension", brief["series_sub"]),
        "decision": brief.get("decision", brief["publish"]["desc"][:80]),
        "essence": brief.get("essence", brief["series_title"]),
        "series": {"title": brief["series_title"], "sub": brief["series_sub"]},
        "frame": {
            "seriesLine": brief.get("frame_title", brief["series_title"]),
            "column": brief["column"], "ep": brief["ep"],
        },
        "voice": {"engine": "volc", "v": 3, "rate": 8, "takes": 2},
        "cover": {
            "look": "cube", "topic": brief["cover"]["topic"], "title": brief["cover"]["title"],
            "en": brief["cover"].get("en", "LAOYANG CUBE · ARCHIVE DOSSIER"),
            "sub": brief["cover"].get("sub", brief["series_sub"]),
            "tag": brief["ep"], "tag2": "档案纪实版",
            "chip": brief["cover"].get("chip", f"老杨魔方 · {brief['column'].split('/')[-1].strip()}"),
        },
        "publish": {"title": brief["publish"]["title"], "desc": brief["publish"]["desc"], "tags": tags},
        "secs": secs_list, "lines": lines_obj, "cards": cards_arr,
    }
    preset_id = brief.get("preset") or brief.get("dossierPreset")
    if preset_id:
        lines_json["preset"] = preset_id
    if brief.get("sfx"):
        lines_json["sfx"] = brief["sfx"]
    (ep_dir / "lines.json").write_text(json.dumps(lines_json, ensure_ascii=False, indent=1), encoding="utf-8")
    (ep_dir / "scenes.js").write_text("// Dossier Track v1 uses core/dossier_stage.js\n", encoding="utf-8")
    (ep_dir / "publish_meta.json").write_text(json.dumps({
        "short_title": brief["publish"]["title"],
        "desc": f"{brief['publish']['desc']} {' '.join(tags)}",
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    return ep_dir


def compile_observatory_episode(brief: dict) -> Path:
    ep_dir = EPS_DIR / brief["slug"]
    (ep_dir / "assets").mkdir(parents=True, exist_ok=True)

    tags = list(brief["publish"].get("tags") or [])
    if "#民营企业" not in tags:
        tags = ["#民营企业"] + tags
    tags = tags[:4]

    lines_obj, cards_arr, secs_map, secs_list = {}, [], {}, []
    for i, sh in enumerate(brief["shots"], 1):
        vk, sk = f"v{i:02d}", f"s{i:02d}"
        kind = sh["kind"]
        sec_lbl = sh.get("sec", f"第{min(4, (i - 1) // 3 + 1)}章")
        if sec_lbl not in secs_map:
            sec_id = f"s{len(secs_list) + 1}"
            secs_map[sec_lbl] = sec_id
            secs_list.append({"id": sec_id, "label": sec_lbl})
        sec_id = secs_map[sec_lbl]

        line_entry = {
            "sec": sec_id,
            "sub": sh["sub"],
            "emo": sh.get("emo", "hook" if i == 1 else ("ask" if i == len(brief["shots"]) else "fact")),
        }
        if sh.get("hi"):
            line_entry["hi"] = sh["hi"]
        lines_obj[vk] = line_entry

        anchors = sh.get("steps") or extract_zh_anchors(sh["sub"], max_n=4)
        card_data = dict(sh.get("data") or {})
        for k in (
            "kicker", "title", "footer", "big_num", "big_label", "sub_note", "badge",
            "points", "x_labels", "y_label", "target_idx", "target_label", "big_stat", "big_desc", "bottom_note",
            "pulses", "stat", "total_val", "total_label", "parts", "gap_tag",
            "left", "right", "bridge_label", "stages", "items", "takeaways", "question", "options",
        ):
            if k in sh and k not in card_data:
                card_data[k] = sh[k]

        step_specs = [a if "|" in a else f"{vk}|{a}|s" for a in anchors]
        cards_arr.append({
            "id": sk, "type": kind, "rel": sh.get("rel", "演进"),
            "at": vk, "steps": step_specs, "data": card_data,
        })

    bgm_cfg = dict(brief.get("bgm") or {})
    bgm_cfg.setdefault("seed", 1)
    bgm_cfg.setdefault("depth_db", 12.0)
    bgm_cfg.setdefault("target_gap_db", 15.0)

    lines_json = {
        "style": "deep", "v": 3, "layout": "observatory_v1",
        "intro": False, "chapterTrans": False, "morph": False,
        "ipStinger": brief.get("ip_stinger", {"pos": "outro"}),
        "pace": {"on": True, "lo": 0.9, "target": 0.97, "open_sec": 20, "open_lo": 1.0, "max": 1.15, "open_max": 1.25},
        "bgm": bgm_cfg, "cubeBg": False, "bgs": [],
        "gapSec": 0.18, "secGap": 0.30, "tailSec": 1.0,
        "payoff": brief.get("payoff", "v03"),
        "situation": brief.get("situation", brief["shots"][0]["sub"]),
        "tension": brief.get("tension", brief["series_sub"]),
        "decision": brief.get("decision", brief["publish"]["desc"][:80]),
        "essence": brief.get("essence", brief["series_title"]),
        "series": {"title": brief["series_title"], "sub": brief["series_sub"]},
        "frame": {
            "seriesLine": brief.get("frame_title", brief["series_title"]),
            "column": brief["column"], "ep": brief["ep"],
        },
        "voice": {"engine": "volc", "v": 3, "rate": 8, "takes": 2},
        "cover": {
            "look": "observatory", "topic": brief["cover"]["topic"], "title": brief["cover"]["title"],
            "en": brief["cover"].get("en", "LAOYANG CUBE · RESEARCH BRIEF"),
            "sub": brief["cover"].get("sub", brief["series_sub"]),
            "tag": brief["ep"], "tag2": brief["cover"].get("tag2", "老杨读研报"),
            "chip": brief["cover"].get("chip", "老杨魔方 · 老杨读研报"),
        },
        "publish": {"title": brief["publish"]["title"], "desc": brief["publish"]["desc"], "tags": tags},
        "secs": secs_list, "lines": lines_obj, "cards": cards_arr,
    }
    if brief.get("sfx"):
        lines_json["sfx"] = brief["sfx"]
    (ep_dir / "lines.json").write_text(json.dumps(lines_json, ensure_ascii=False, indent=1), encoding="utf-8")
    (ep_dir / "scenes.js").write_text("// Observatory Track v1 uses core/observatory_stage.js\n", encoding="utf-8")
    (ep_dir / "publish_meta.json").write_text(json.dumps({
        "short_title": brief["publish"]["title"],
        "desc": f"{brief['publish']['desc']} {' '.join(tags)}",
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    return ep_dir


def compile_collage_episode(brief: dict) -> Path:
    ep_dir = EPS_DIR / brief["slug"]
    assets_dir = ep_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)

    tags = list(brief["publish"].get("tags") or [])
    if "#民营企业" not in tags:
        tags = ["#民营企业"] + tags
    tags = tags[:4]

    lines_obj, cards_arr, secs_map, secs_list = {}, [], {}, []
    for i, sh in enumerate(brief["shots"], 1):
        vk, sk = f"v{i:02d}", f"s{i:02d}"
        kind = sh["kind"]
        sec_lbl = sh.get("sec", f"阶段{min(6, (i - 1) // 2 + 1)}")
        if sec_lbl not in secs_map:
            sec_id = f"s{len(secs_list) + 1}"
            secs_map[sec_lbl] = sec_id
            secs_list.append({"id": sec_id, "label": sec_lbl})
        sec_id = secs_map[sec_lbl]

        line_entry = {
            "sec": sec_id,
            "sub": sh["sub"],
            "emo": sh.get("emo", "hook" if i == 1 else ("ask" if i == len(brief["shots"]) else "fact")),
        }
        if sh.get("hi"):
            line_entry["hi"] = sh["hi"]
        lines_obj[vk] = line_entry

        anchors = sh.get("steps") or extract_zh_anchors(sh["sub"], max_n=4)
        card_data = dict(sh.get("data") or {})
        for k in (
            "kicker", "title", "footer", "source", "date", "note", "badge", "variant",
            "big_num", "big_label", "sub_note", "stat",
            "lines", "highlight_idx", "stages", "steps_list", "items",
            "left", "right", "mid", "bridge_label", "gap_label",
            "chart_type", "bars", "points", "x_labels", "target_idx", "big_stat", "bottom_note",
            "caption", "callouts", "takeaways", "question", "options",
            "values", "provinces", "highlight", "above", "below",
            "photo", "img", "collage_img",
        ):
            if k in sh and k not in card_data:
                card_data[k] = sh[k]

        for _pk in ("collage_img", "img", "photo"):
            ph = card_data.get(_pk, "")
            if ph and isinstance(ph, str) and not ph.startswith("data:"):
                if ph.startswith("assets/") and (ep_dir / ph).exists():
                    continue
                fname = ph if os.path.splitext(ph)[1] else f"{ph}.jpg"
                src = PHOTO_LIB / fname if (PHOTO_LIB / fname).exists() else Path(ph)
                if src.exists():
                    shutil.copy2(src, assets_dir / src.name)
                    card_data[_pk] = f"assets/{src.name}"

        step_specs = [a if "|" in a else f"{vk}|{a}|s" for a in anchors]
        cards_arr.append({
            "id": sk, "type": kind, "rel": sh.get("rel", "演进"),
            "at": vk, "steps": step_specs, "data": card_data,
        })

    bgm_cfg = dict(brief.get("bgm") or {})
    bgm_cfg.setdefault("seed", 1)
    bgm_cfg.setdefault("depth_db", 12.0)
    bgm_cfg.setdefault("target_gap_db", 15.0)

    lines_json = {
        "style": "deep", "v": 3, "layout": "collage_v1",
        "intro": False, "chapterTrans": False, "morph": False,
        "ipStinger": brief.get("ip_stinger", {"pos": "outro"}),
        "pace": {"on": True, "lo": 0.9, "target": 0.97, "open_sec": 20, "open_lo": 1.0, "max": 1.15, "open_max": 1.25},
        "bgm": bgm_cfg, "cubeBg": False, "bgs": [],
        "gapSec": 0.20, "secGap": 0.32, "tailSec": 1.0,
        "payoff": brief.get("payoff", "v03"),
        "situation": brief.get("situation", brief["shots"][0]["sub"]),
        "tension": brief.get("tension", brief["series_sub"]),
        "decision": brief.get("decision", brief["publish"]["desc"][:80]),
        "essence": brief.get("essence", brief["series_title"]),
        "series": {"title": brief["series_title"], "sub": brief["series_sub"]},
        "frame": {
            "seriesLine": brief.get("frame_title", brief["series_title"]),
            "column": brief["column"], "ep": brief["ep"],
        },
        "voice": {"engine": "volc", "v": 3, "rate": 8, "takes": 2},
        "cover": {
            "look": "collage", "topic": brief["cover"]["topic"], "title": brief["cover"]["title"],
            "en": brief["cover"].get("en", "LAOYANG CUBE · COLLAGE BRIEF"),
            "sub": brief["cover"].get("sub", brief["series_sub"]),
            "tag": brief["ep"], "tag2": brief["cover"].get("tag2", "纸艺简报版"),
            "chip": brief["cover"].get("chip", f"老杨魔方 · {brief['column'].split('/')[-1].strip()}"),
        },
        "publish": {"title": brief["publish"]["title"], "desc": brief["publish"]["desc"], "tags": tags},
        "secs": secs_list, "lines": lines_obj, "cards": cards_arr,
    }
    preset_id = brief.get("preset") or brief.get("collagePreset")
    if preset_id:
        lines_json["preset"] = preset_id
    if brief.get("sfx"):
        lines_json["sfx"] = brief["sfx"]
    (ep_dir / "lines.json").write_text(json.dumps(lines_json, ensure_ascii=False, indent=1), encoding="utf-8")
    (ep_dir / "scenes.js").write_text("// Collage Track v1 uses core/collage_stage.js\n", encoding="utf-8")
    (ep_dir / "publish_meta.json").write_text(json.dumps({
        "short_title": brief["publish"]["title"],
        "desc": f"{brief['publish']['desc']} {' '.join(tags)}",
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    return ep_dir


def compile_cinemag_episode(brief: dict) -> Path:
    ep_dir = EPS_DIR / brief["slug"]
    assets_dir = ep_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)

    tags = list(brief["publish"].get("tags") or [])
    if "#民营企业" not in tags:
        tags = ["#民营企业"] + tags
    tags = tags[:4]

    lines_obj, cards_arr, secs_map, secs_list = {}, [], {}, []
    for i, sh in enumerate(brief["shots"], 1):
        vk, sk = f"v{i:02d}", f"s{i:02d}"
        kind = sh["kind"]
        sec_lbl = sh.get("sec", f"章节{min(6, (i - 1) // 2 + 1)}")
        if sec_lbl not in secs_map:
            sec_id = f"s{len(secs_list) + 1}"
            secs_map[sec_lbl] = sec_id
            secs_list.append({"id": sec_id, "label": sec_lbl})
        sec_id = secs_map[sec_lbl]

        line_entry = {
            "sec": sec_id,
            "sub": sh["sub"],
            "emo": sh.get("emo", "hook" if i == 1 else ("ask" if i == len(brief["shots"]) else "fact")),
        }
        if sh.get("hi"):
            line_entry["hi"] = sh["hi"]
        lines_obj[vk] = line_entry

        anchors = sh.get("steps") or extract_zh_anchors(sh["sub"], max_n=4)
        card_data = dict(sh.get("data") or {})
        for k in (
            "kicker", "title", "camera", "source", "credit", "badge",
            "big_num", "big_label", "verdict",
            "photo", "photo2", "fg_photo", "bg_photo",
            "mask_title", "hook_line",
            "focus_x", "focus_y", "zoom", "highlight_text", "callouts",
            "points", "crops",
            "top_tag", "top_val", "top_desc", "left_tag", "left_val", "left_desc",
            "bottom_tag", "bottom_val", "bottom_desc", "right_tag", "right_val", "right_desc",
            "vs_label", "gap_note",
            "quote", "lines", "question",
        ):
            if k in sh and k not in card_data:
                card_data[k] = sh[k]

        pq = sh.get("pixabay_query") or card_data.pop("pixabay_query", "")
        for _pk in ("photo", "photo2", "fg_photo", "bg_photo"):
            ph = card_data.get(_pk, "")
            if ph and isinstance(ph, str) and not ph.startswith("data:"):
                if ph.startswith("assets/") and (ep_dir / ph).exists():
                    continue
                fname = ph if os.path.splitext(ph)[1] else f"{ph}.jpg"
                src = PHOTO_LIB / fname if (PHOTO_LIB / fname).exists() else Path(ph)
                if src.exists():
                    shutil.copy2(src, assets_dir / src.name)
                    card_data[_pk] = f"assets/{src.name}"
        if not card_data.get("photo") and pq:
            fname = f"px_{sk}.jpg"
            if fetch_pixabay_photo(pq, assets_dir / fname):
                card_data["photo"] = f"assets/{fname}"
            else:
                shutil.copy2(PHOTO_LIB / "fiscal_hall.jpg", assets_dir / fname)
                card_data["photo"] = f"assets/{fname}"

        step_specs = [a if "|" in a else f"{vk}|{a}|s" for a in anchors]
        cards_arr.append({
            "id": sk, "type": kind, "rel": sh.get("rel", "演进"),
            "at": vk, "steps": step_specs, "data": card_data,
        })

    bgm_cfg = dict(brief.get("bgm") or {})
    bgm_cfg.setdefault("seed", 1)
    bgm_cfg.setdefault("depth_db", 12.0)
    bgm_cfg.setdefault("target_gap_db", 15.0)

    lines_json = {
        "style": "deep", "v": 3, "layout": "cinemag_v1",
        "intro": False, "chapterTrans": False, "morph": False,
        "ipStinger": brief.get("ip_stinger", {"pos": "outro"}),
        "pace": {"on": True, "lo": 0.9, "target": 0.97, "open_sec": 20, "open_lo": 1.0, "max": 1.15, "open_max": 1.25},
        "bgm": bgm_cfg, "cubeBg": False, "bgs": [],
        "gapSec": 0.20, "secGap": 0.34, "tailSec": 1.0,
        "payoff": brief.get("payoff", "v03"),
        "situation": brief.get("situation", brief["shots"][0]["sub"]),
        "tension": brief.get("tension", brief["series_sub"]),
        "decision": brief.get("decision", brief["publish"]["desc"][:80]),
        "essence": brief.get("essence", brief["series_title"]),
        "series": {"title": brief["series_title"], "sub": brief["series_sub"]},
        "frame": {
            "seriesLine": brief.get("frame_title", brief["series_title"]),
            "column": brief["column"], "ep": brief["ep"],
        },
        "voice": {"engine": "volc", "v": 3, "rate": 8, "takes": 2},
        "cover": {
            "look": "cube", "topic": brief["cover"]["topic"], "title": brief["cover"]["title"],
            "en": brief["cover"].get("en", "LAOYANG CUBE · CINEMAG"),
            "sub": brief["cover"].get("sub", brief["series_sub"]),
            "tag": brief["ep"], "tag2": brief["cover"].get("tag2", "影图画报版"),
            "chip": brief["cover"].get("chip", f"老杨魔方 · {brief['column'].split('/')[-1].strip()}"),
        },
        "publish": {"title": brief["publish"]["title"], "desc": brief["publish"]["desc"], "tags": tags},
        "secs": secs_list, "lines": lines_obj, "cards": cards_arr,
    }
    if brief.get("sfx"):
        lines_json["sfx"] = brief["sfx"]
    (ep_dir / "lines.json").write_text(json.dumps(lines_json, ensure_ascii=False, indent=1), encoding="utf-8")
    (ep_dir / "scenes.js").write_text("// Cinemag Track v1 uses core/cinemag_stage.js\n", encoding="utf-8")
    (ep_dir / "publish_meta.json").write_text(json.dumps({
        "short_title": brief["publish"]["title"],
        "desc": f"{brief['publish']['desc']} {' '.join(tags)}",
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    return ep_dir


def compile_truestory_episode(brief: dict) -> Path:
    ep_dir = EPS_DIR / brief["slug"]
    assets_dir = ep_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)

    tags = list(brief["publish"].get("tags") or [])
    if "#民营企业" not in tags:
        tags = ["#民营企业"] + tags
    tags = tags[:4]

    lines_obj, cards_arr, secs_map, secs_list = {}, [], {}, []
    for i, sh in enumerate(brief["shots"], 1):
        vk, sk = f"v{i:02d}", f"s{i:02d}"
        kind = sh["kind"]
        sec_lbl = sh.get("sec", f"章节{min(6, (i - 1) // 2 + 1)}")
        if sec_lbl not in secs_map:
            sec_id = f"s{len(secs_list) + 1}"
            secs_map[sec_lbl] = sec_id
            secs_list.append({"id": sec_id, "label": sec_lbl})
        sec_id = secs_map[sec_lbl]

        line_entry = {
            "sec": sec_id,
            "sub": sh["sub"],
            "emo": sh.get("emo", "hook" if i == 1 else ("ask" if i == len(brief["shots"]) else "fact")),
        }
        if sh.get("hi"):
            line_entry["hi"] = sh["hi"]
        lines_obj[vk] = line_entry

        anchors = sh.get("steps") or extract_zh_anchors(sh["sub"], max_n=4)
        card_data = dict(sh.get("data") or {})
        for k in (
            "kicker", "title", "camera", "source", "scope", "credit", "badge", "badge_type", "evidence_type",
            "reveal_delay", "paper_mode", "doc_fit", "takeaways",
            "big_num", "big_label", "verdict",
            "photo", "photo2", "fg_photo", "bg_photo",
            "mask_title", "mask_style", "hook_line",
            "focus_x", "focus_y", "zoom", "highlight_text", "callouts",
            "points", "crops",
            "top_tag", "top_val", "top_desc", "left_tag", "left_val", "left_desc",
            "bottom_tag", "bottom_val", "bottom_desc", "right_tag", "right_val", "right_desc",
            "vs_label", "gap_note",
            "quote", "lines", "question",
        ):
            if k in sh and k not in card_data:
                card_data[k] = sh[k]

        pq = sh.get("pixabay_query") or card_data.pop("pixabay_query", "")
        for _pk in ("photo", "photo2", "fg_photo", "bg_photo"):
            ph = card_data.get(_pk, "")
            if ph and isinstance(ph, str) and not ph.startswith("data:"):
                if ph.startswith("assets/") and (ep_dir / ph).exists():
                    continue
                fname = ph if os.path.splitext(ph)[1] else f"{ph}.jpg"
                src = PHOTO_LIB / fname if (PHOTO_LIB / fname).exists() else Path(ph)
                if src.exists():
                    shutil.copy2(src, assets_dir / src.name)
                    card_data[_pk] = f"assets/{src.name}"
        if not card_data.get("photo") and pq:
            fname = f"px_{sk}.jpg"
            if fetch_pixabay_photo(pq, assets_dir / fname):
                card_data["photo"] = f"assets/{fname}"
            else:
                shutil.copy2(PHOTO_LIB / "fiscal_hall.jpg", assets_dir / fname)
                card_data["photo"] = f"assets/{fname}"

        step_specs = [a if "|" in a else f"{vk}|{a}|s" for a in anchors]
        cards_arr.append({
            "id": sk, "type": kind, "rel": sh.get("rel", "演进"),
            "at": vk, "steps": step_specs, "data": card_data,
        })

    bgm_cfg = dict(brief.get("bgm") or {})
    bgm_cfg.setdefault("seed", 1)
    bgm_cfg.setdefault("depth_db", 12.0)
    bgm_cfg.setdefault("target_gap_db", 15.0)

    lines_json = {
        "style": "deep", "v": 3, "layout": "truestory_v1",
        "intro": False, "chapterTrans": False, "morph": False,
        "ipStinger": brief.get("ip_stinger", {"pos": "outro"}),
        "pace": {"on": True, "lo": 0.9, "target": 0.97, "open_sec": 20, "open_lo": 1.0, "max": 1.15, "open_max": 1.25},
        "bgm": bgm_cfg, "cubeBg": False, "bgs": [],
        "gapSec": 0.22, "secGap": 0.45, "tailSec": 0.8,
        "payoff": brief.get("payoff", "v03"),
        "situation": brief.get("situation", brief["shots"][0]["sub"]),
        "tension": brief.get("tension", brief["series_sub"]),
        "decision": brief.get("decision", brief["publish"]["desc"][:80]),
        "essence": brief.get("essence", brief["series_title"]),
        "series": {"title": brief["series_title"], "sub": brief["series_sub"]},
        "frame": {
            "seriesLine": brief.get("frame_title", brief["series_title"]),
            "column": brief["column"], "ep": brief["ep"],
        },
        "voice": {"engine": "volc", "v": 3, "rate": 8, "takes": 2},
        "cover": {
            "look": "cube", "topic": brief["cover"]["topic"], "title": brief["cover"]["title"],
            "en": brief["cover"].get("en", "LAOYANG CUBE · TRUE STORY"),
            "sub": brief["cover"].get("sub", brief["series_sub"]),
            "tag": brief["ep"], "tag2": brief["cover"].get("tag2", "实证短片版"),
            "chip": brief["cover"].get("chip", f"老杨魔方 · {brief['column'].split('/')[-1].strip()}"),
        },
        "publish": {"title": brief["publish"]["title"], "desc": brief["publish"]["desc"], "tags": tags},
        "secs": secs_list, "lines": lines_obj, "cards": cards_arr,
    }
    if brief.get("paper_mode") or brief.get("paperMode"):
        lines_json["paperMode"] = True
    if brief.get("sfx"):
        lines_json["sfx"] = brief["sfx"]
    (ep_dir / "lines.json").write_text(json.dumps(lines_json, ensure_ascii=False, indent=1), encoding="utf-8")
    (ep_dir / "scenes.js").write_text("// TrueStory Track v1 (5号/实证轨) uses core/cinemag_stage.js\n", encoding="utf-8")
    (ep_dir / "publish_meta.json").write_text(json.dumps({
        "short_title": brief["publish"]["title"],
        "desc": f"{brief['publish']['desc']} {' '.join(tags)}",
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    return ep_dir


def compile_cine3d_v2_episode(brief: dict) -> Path:
    ep_dir = EPS_DIR / brief["slug"]
    assets_dir = ep_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)

    tags = list(brief["publish"].get("tags") or [])
    if "#民营企业" not in tags:
        tags = ["#民营企业"] + tags
    tags = tags[:4]

    lines_obj, cards_arr, secs_map, secs_list = {}, [], {}, []
    for i, sh in enumerate(brief["shots"], 1):
        vk, sk = f"v{i:02d}", f"s{i:02d}"
        kind = sh["kind"]
        sec_lbl = sh.get("sec", f"章节{min(6, (i - 1) // 2 + 1)}")
        if sec_lbl not in secs_map:
            sec_id = f"s{len(secs_list) + 1}"
            secs_map[sec_lbl] = sec_id
            secs_list.append({"id": sec_id, "label": sec_lbl})
        sec_id = secs_map[sec_lbl]

        line_entry = {
            "sec": sec_id,
            "sub": sh["sub"],
            "emo": sh.get("emo", "hook" if i == 1 else ("ask" if i == len(brief["shots"]) else "fact")),
        }
        if sh.get("hi"):
            line_entry["hi"] = sh["hi"]
        lines_obj[vk] = line_entry

        anchors = sh.get("steps") or extract_zh_anchors(sh["sub"], max_n=4)
        card_data = dict(sh.get("data") or {})
        for k in (
            "kicker", "title", "caption", "source", "floors", "pins", "tiers",
            "action", "cameraMove", "callouts",
            "big_num", "big_label", "verdict", "photo",
            "top_tag", "top_val", "top_desc", "mid_tag", "mid_val", "mid_desc",
            "bot_tag", "bot_val", "bot_desc", "quote", "question",
        ):
            if k in sh and k not in card_data:
                card_data[k] = sh[k]

        ph = card_data.get("photo", "")
        if ph and isinstance(ph, str) and not ph.startswith("data:"):
            if not (ph.startswith("assets/") and (ep_dir / ph).exists()):
                fname = ph if os.path.splitext(ph)[1] else f"{ph}.jpg"
                src = PHOTO_LIB / fname if (PHOTO_LIB / fname).exists() else Path(ph)
                if src.exists():
                    shutil.copy2(src, assets_dir / src.name)
                    card_data["photo"] = f"assets/{src.name}"

        step_specs = [a if "|" in a else f"{vk}|{a}|s" for a in anchors]
        cards_arr.append({
            "id": sk, "type": kind, "rel": sh.get("rel", "演进"),
            "at": vk, "steps": step_specs, "data": card_data,
        })

    bgm_cfg = dict(brief.get("bgm") or {})
    bgm_cfg.setdefault("seed", 1)
    bgm_cfg.setdefault("depth_db", 12.0)
    bgm_cfg.setdefault("target_gap_db", 15.0)

    lines_json = {
        "style": "deep", "v": 3, "layout": "cine3d_v2",
        "intro": False, "chapterTrans": False, "morph": False,
        "ipStinger": brief.get("ip_stinger", {"pos": "outro"}),
        "pace": {"on": True, "lo": 0.9, "target": 0.97, "open_sec": 20, "open_lo": 1.0, "max": 1.15, "open_max": 1.25},
        "bgm": bgm_cfg, "cubeBg": False, "bgs": [],
        "gapSec": 0.20, "secGap": 0.34, "tailSec": 1.0,
        "payoff": brief.get("payoff", "v03"),
        "situation": brief.get("situation", brief["shots"][0]["sub"]),
        "tension": brief.get("tension", brief["series_sub"]),
        "decision": brief.get("decision", brief["publish"]["desc"][:80]),
        "essence": brief.get("essence", brief["series_title"]),
        "series": {"title": brief["series_title"], "sub": brief["series_sub"]},
        "frame": {
            "seriesLine": brief.get("frame_title", brief["series_title"]),
            "column": brief["column"], "ep": brief["ep"],
        },
        "voice": {"engine": "volc", "v": 3, "rate": 8, "takes": 2},
        "cover": {
            "look": "cube", "topic": brief["cover"]["topic"], "title": brief["cover"]["title"],
            "en": brief["cover"].get("en", "LAOYANG CUBE · SPACE 3D"),
            "sub": brief["cover"].get("sub", brief["series_sub"]),
            "tag": brief["ep"], "tag2": brief["cover"].get("tag2", "空间剖面版"),
            "chip": brief["cover"].get("chip", f"老杨魔方 · {brief['column'].split('/')[-1].strip()}"),
        },
        "publish": {"title": brief["publish"]["title"], "desc": brief["publish"]["desc"], "tags": tags},
        "secs": secs_list, "lines": lines_obj, "cards": cards_arr,
    }
    if brief.get("sfx"):
        lines_json["sfx"] = brief["sfx"]
    (ep_dir / "lines.json").write_text(json.dumps(lines_json, ensure_ascii=False, indent=1), encoding="utf-8")
    (ep_dir / "scenes.js").write_text("// Cine3D Track v2 uses core/cine3d_v2_stage.js\n", encoding="utf-8")
    (ep_dir / "publish_meta.json").write_text(json.dumps({
        "short_title": brief["publish"]["title"],
        "desc": f"{brief['publish']['desc']} {' '.join(tags)}",
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    return ep_dir


def compile_episode(brief: dict) -> Path:
    if is_truestory_brief(brief):
        return compile_truestory_episode(brief)
    if is_cine3d_v2_brief(brief):
        return compile_cine3d_v2_episode(brief)
    if is_cinemag_brief(brief):
        return compile_cinemag_episode(brief)
    if is_collage_brief(brief):
        return compile_collage_episode(brief)
    if is_observatory_brief(brief):
        return compile_observatory_episode(brief)
    if is_dossier_brief(brief):
        return compile_dossier_episode(brief)
    ep_dir = EPS_DIR / brief["slug"]
    assets_dir = ep_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)

    tags = list(brief["publish"].get("tags") or [])
    if "#民营企业" not in tags:
        tags = ["#民营企业"] + tags
    tags = tags[:4]

    lines_obj, cards_arr, secs_map, secs_list = {}, [], {}, []
    anim_fns, anim_names = [], []

    for i, sh in enumerate(brief["shots"], 1):
        vk, sk = f"v{i:02d}", f"s{i:02d}"
        kind = sh["kind"]
        sec_lbl = sh.get("sec", f"章节{min(6, (i - 1) // 3 + 1)}")
        if sec_lbl not in secs_map:
            sec_id = f"s{len(secs_list) + 1}"
            secs_map[sec_lbl] = sec_id
            secs_list.append({"id": sec_id, "label": sec_lbl})
        sec_id = secs_map[sec_lbl]

        lines_obj[vk] = {
            "sec": sec_id,
            "sub": sh["sub"],
            "emo": sh.get("emo", "hook" if i == 1 else ("ask" if i == len(brief["shots"]) else "fact")),
        }
        anchors = sh.get("steps") or extract_zh_anchors(sh["sub"], max_n=5 if i <= 3 else 3)

        if kind in CANVAS_KINDS:
            resolved_photo = ""
            if kind in ("photo", "news_photo"):
                ph = sh.get("photo", "")
                pq = sh.get("pixabay_query", "")
                if ph:
                    fname = ph if ph.endswith(".jpg") else f"{ph}.jpg"
                    src = PHOTO_LIB / fname if (PHOTO_LIB / fname).exists() else Path(ph)
                    if src.exists():
                        shutil.copy2(src, assets_dir / fname)
                        resolved_photo = fname
                if not resolved_photo and pq:
                    fname = f"px_{sk}.jpg"
                    if fetch_pixabay_photo(pq, assets_dir / fname):
                        resolved_photo = fname
                    else:
                        shutil.copy2(PHOTO_LIB / "fiscal_hall.jpg", assets_dir / fname)
                        resolved_photo = fname
            anim_fns.append(compile_scene_fn(i, sh, resolved_photo))
            anim_names.append(sk)
            cards_arr.append({
                "id": sk, "type": "anim", "rel": sh.get("rel", "演进"),
                "at": vk, "steps": [f"{vk}|{a}|s" for a in anchors],
            })
        else:
            # Track A 咨询/地图/物理隐喻/博弈卡：直接透传 data 给 CARD_RENDER[kind]
            card_data = dict(sh.get("data") or {})
            if "title" in sh and "title" not in card_data:
                card_data["title"] = sh["title"]
            if "eyebrow" in sh and "eyebrow" not in card_data:
                card_data["eyebrow"] = sh["eyebrow"]
            cards_arr.append({
                "id": sk, "type": kind, "rel": sh.get("rel", "演进"),
                "at": vk, "steps": [f"{vk}|{a}|s" for a in anchors],
                "data": card_data,
            })

    # 每期专属高质量 9:16 主题底图（仅作用于正片；封面仍保持 look: cube 钛金魔方品牌视觉）
    bg_photo = brief.get("bg_photo", "")
    bg_pq = brief.get("bg_pixabay_query", "")
    use_cube_bg = True
    bgs_cfg = []
    if bg_photo and Path(bg_photo).exists():
        normalize_vertical_bg(Path(bg_photo), assets_dir / "bg_topic.jpg")
        use_cube_bg = False
        bgs_cfg = [{"file": "assets/bg_topic.jpg"}]
    elif bg_pq:
        raw_px = assets_dir / "_bg_px_raw.jpg"
        if fetch_pixabay_photo(bg_pq, raw_px, orientation="vertical") or fetch_pixabay_photo(bg_pq, raw_px, orientation="all"):
            normalize_vertical_bg(raw_px, assets_dir / "bg_topic.jpg")
            raw_px.unlink(missing_ok=True)
            use_cube_bg = False
            bgs_cfg = [{"file": "assets/bg_topic.jpg"}]

    lines_json = {
        "style": "deep", "v": 3, "layout": "anim_v2",
        "intro": False, "chapterTrans": False, "morph": False,
        "ipStinger": brief.get("ip_stinger", {"pos": "outro"}),
        "pace": {"on": True, "lo": 0.9, "target": 0.97, "open_sec": 20, "open_lo": 1.0, "max": 1.15, "open_max": 1.25},
        "bgm": None, "cubeBg": use_cube_bg, "bgs": bgs_cfg,
        "gapSec": 0.22, "secGap": 0.35, "tailSec": 0.8,
        "payoff": brief.get("payoff", "v03"),
        "situation": brief.get("situation", brief["shots"][0]["sub"]),
        "tension": brief.get("tension", brief["series_sub"]),
        "decision": brief.get("decision", brief["publish"]["desc"][:80]),
        "essence": brief.get("essence", brief["series_title"]),
        "series": {"title": brief["series_title"], "sub": brief["series_sub"]},
        "frame": {
            "seriesLine": brief.get("frame_title", f"{brief['series_title']}<br>{brief['series_sub']}"),
            "column": brief["column"], "ep": brief["ep"],
        },
        "voice": {"engine": "volc", "v": 3, "rate": 8, "takes": 2},
        "cover": {
            "look": "cube", "topic": brief["cover"]["topic"], "title": brief["cover"]["title"],
            "en": brief["cover"].get("en", "LAOYANG CUBE · MACRO BRIEF"),
            "sub": brief["cover"].get("sub", brief["series_sub"]),
            "tag": brief["ep"], "tag2": "深度动画版",
            "chip": brief["cover"].get("chip", f"老杨魔方 · {brief['column'].split('/')[-1].strip()}"),
        },
        "publish": {"title": brief["publish"]["title"], "desc": brief["publish"]["desc"], "tags": tags},
        "secs": secs_list, "lines": lines_obj, "cards": cards_arr,
    }
    (ep_dir / "lines.json").write_text(json.dumps(lines_json, ensure_ascii=False, indent=1), encoding="utf-8")

    scenes_js = (
        "// Auto-compiled by produce_ep.py (Editorial Track v4.0 · 50+ Fusion Engine)\n"
        "(function () {\n"
        "  function drawFooterLine(g, pal, text, p, y = 800) {\n"
        "    if (p <= 0.01) return;\n"
        "    g.save(); g.globalAlpha = Math.min(1, p);\n"
        "    g.strokeStyle = `rgba(${pal.accentRgb || '143,168,188'},0.40)`; g.lineWidth = 2;\n"
        "    g.beginPath(); g.moveTo(0, y - 34); g.lineTo(872 * Math.min(1, p), y - 34); g.stroke();\n"
        "    g.textAlign = 'left'; g.textBaseline = 'middle';\n"
        "    let ffs = 34; g.font = `900 ${ffs}px \"NSC\", sans-serif`;\n"
        "    while (ffs > 22 && g.measureText(text).width > 872) { ffs -= 2; g.font = `900 ${ffs}px \"NSC\", sans-serif`; }\n"
        "    g.fillStyle = pal.orange || '#F59B23'; g.fillText(text, 0, y + 8); g.restore();\n"
        "  }\n"
        "  const span = (ctx, a, b) => ctx.ease.cl((ctx.age - a) / Math.max(0.05, b - a));\n\n"
        + "\n".join(anim_fns)
        + f"\n  window.ANIM_SCENES = {{ {', '.join(anim_names)} }};\n"
        "})();\n"
    )
    (ep_dir / "scenes.js").write_text(scenes_js, encoding="utf-8")
    (ep_dir / "publish_meta.json").write_text(json.dumps({
        "short_title": brief["publish"]["title"],
        "desc": f"{brief['publish']['desc']} {' '.join(tags)}",
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    return ep_dir


def run_step(cmd: list[str], log_f, env: dict, desc: str) -> str:
    log_f.write(f"\n=== {desc} ===\n$ {' '.join(cmd)}\n")
    log_f.flush()
    r = subprocess.run(cmd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    log_f.write(r.stdout or "")
    log_f.flush()
    if r.returncode != 0:
        tail = "\n".join((r.stdout or "").splitlines()[-25:])
        raise RuntimeError(f"[{desc}] failed (rc={r.returncode}):\n{tail}")
    return r.stdout or ""


def upload_hybrid(out_dir: Path, slug: str, mp4_name: str, env: dict, log_f) -> dict:
    def gdrive_retry(args):
        last = ""
        for _ in range(5):
            r = subprocess.run(["gdrive"] + args, env=env, capture_output=True, text=True)
            if r.returncode == 0:
                return r.stdout
            last = r.stdout + r.stderr
        raise RuntimeError(f"gdrive {' '.join(args)} failed: {last[:200]}")

    mk = gdrive_retry(["mutate", "mkdir", slug, "--parent", DRIVE_READY_ID])
    m = re.search(r"\(ID:\s*([^)]+)\)", mk)
    if not m:
        raise RuntimeError(f"无法解析云端目录 ID: {mk}")
    fid = m.group(1).strip()

    gdrive_retry(["mutate", "upload", str(out_dir / "发布文案.md"), "--parent", fid])
    gdrive_retry(["mutate", "upload", str(out_dir / "封面.png"), "--parent", fid])
    run_step([
        "rclone", "copyto", str(out_dir / mp4_name),
        f"{DRIVE_RCLONE_READY}/{slug}/{mp4_name}",
        "--drive-chunk-size", "2M", "--timeout", "120s", "--retries", "5",
    ], log_f, env, "RCLONE UPLOAD MP4")

    ls_out = run_step(["rclone", "lsjson", f"{DRIVE_RCLONE_READY}/{slug}"], log_f, env, "VERIFY DRIVE FILES")
    files = {x["Name"]: x["ID"] for x in json.loads(ls_out[ls_out.find("["):])}
    return {"folder_id": fid, "files": files}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("brief", help="极简分镜 JSON 文件路径")
    ap.add_argument("--compile-only", action="store_true", help="仅编译并预检，不配音不渲染")
    ap.add_argument("--no-upload", action="store_true", help="仅渲染至本地输出目录，不上传云盘")
    ap.add_argument("--outbox", default="", help="自定义成片输出目录（默认 Mac: 待审/，Linux: <repo>/outbox/）")
    ap.add_argument("--jobs", type=int, default=0, help="并行渲染进程数（默认 Mac=8，Linux 按 CPU 核数自适应 2–8）")
    ap.add_argument("--review-cut", action="store_true", help="渲染后执行 review_cut.py 自动化质检与归档（5号实证轨默认开启）")
    args = ap.parse_args()

    brief = json.loads(Path(args.brief).read_text(encoding="utf-8"))
    errs = validate_brief(brief)
    if errs:
        print("PREFLIGHT_FAILED:")
        for e in errs:
            print("  -", e)
        sys.exit(2)

    ep_dir = compile_episode(brief)
    node_bin = shutil.which("node")
    if not node_bin:
        for cand in Path(PY).resolve().parent.parent.glob("lib/python*/site-packages/playwright/driver/node"):
            if cand.exists():
                node_bin = str(cand)
                break
    if node_bin:
        chk = subprocess.run([node_bin, "--check", str(ep_dir / "scenes.js")], capture_output=True, text=True)
        if chk.returncode != 0:
            print("JS_SYNTAX_ERROR:", chk.stderr)
            sys.exit(2)

    if is_truestory_brief(brief):
        print(f"COMPILED_OK | track=truestory_v1 | ep={ep_dir.name} | shots={len(brief['shots'])}")
    elif is_cine3d_v2_brief(brief):
        print(f"COMPILED_OK | track=cine3d_v2 | ep={ep_dir.name} | shots={len(brief['shots'])}")
    elif is_cinemag_brief(brief):
        print(f"COMPILED_OK | track=cinemag_v1 | ep={ep_dir.name} | shots={len(brief['shots'])}")
    elif is_collage_brief(brief):
        print(f"COMPILED_OK | track=collage_v1 | ep={ep_dir.name} | shots={len(brief['shots'])}")
    elif is_observatory_brief(brief):
        print(f"COMPILED_OK | track=observatory_v1 | ep={ep_dir.name} | shots={len(brief['shots'])}")
    elif is_dossier_brief(brief):
        print(f"COMPILED_OK | track=dossier_v1 | ep={ep_dir.name} | shots={len(brief['shots'])}")
    else:
        n_a = sum(1 for s in brief["shots"] if s["kind"] in CARD_RENDER_KINDS)
        n_b = len(brief["shots"]) - n_a
        print(f"COMPILED_OK | ep={ep_dir.name} | shots={len(brief['shots'])} (Canvas={n_b}, SVG/Map/Metaphor={n_a})")
    if args.compile_only:
        return

    env = build_runtime_env()
    jobs = args.jobs or int(env.get("LAOYANG_JOBS") or (8 if sys.platform == "darwin" else min(8, max(2, os.cpu_count() or 2))))
    (ep_dir / "build").mkdir(exist_ok=True)
    outbox_base = Path(args.outbox).resolve() if args.outbox else OUTBOX_ROOT
    out_dir = outbox_base / brief["slug"]
    out_dir.mkdir(parents=True, exist_ok=True)
    _clean_t = re.sub(r"[：:？?！!\s/]+", "", brief["series_title"])
    mp4_name = f"老杨魔方_{_clean_t}.mp4"

    with open(ep_dir / "build/run.log", "w", encoding="utf-8") as log_f:
        run_step([PY, str(CORE / "gen_vo_volc.py"), str(ep_dir)], log_f, env, "1. VOLC TTS")
        pace_out = run_step([PY, str(CORE / "pace.py"), str(ep_dir), "--fresh"], log_f, env, "2. PACE")
        build_out = run_step([PY, str(CORE / "build.py"), str(ep_dir)], log_f, env, "3. BUILD")
        qc_out = run_step([PY, str(CORE / "qc.py"), str(ep_dir), "--liveness", "--strict-liveness"], log_f, env, "4. STRICT QC")
        run_step([PY, str(CORE / "render.py"), str(ep_dir), "final", "--jobs", str(jobs)], log_f, env, "5. RENDER")
        review_out = ""
        if is_truestory_brief(brief) or args.review_cut:
            review_out = run_step([PY, str(CORE / "review_cut.py"), str(ep_dir)], log_f, env, "5.5 REVIEW CUT")
        run_step([PY, str(CORE / "cover.py"), str(ep_dir)], log_f, env, "6. COVER")

        raw_mp4 = sorted((ep_dir / "out").glob("*.mp4"))[0]
        size_mb = raw_mp4.stat().st_size / (1024 * 1024)
        dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(raw_mp4)], text=True).strip())
        dst_mp4 = out_dir / mp4_name
        if size_mb > 26:
            vk = max(950, int(23 * 8000 * 0.92 / dur) - 160)
            run_step(["ffmpeg", "-y", "-v", "error", "-i", str(raw_mp4), "-c:v", "libx264", "-preset", "medium",
                      "-b:v", f"{vk}k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(dst_mp4)], log_f, env, "7. COMPRESS")
        else:
            shutil.copy2(raw_mp4, dst_mp4)
        shutil.copy2(ep_dir / "out/封面.png", out_dir / "封面.png")
        shutil.copy2(ep_dir / "发布文案.md", out_dir / "发布文案.md")

        final_mb = dst_mp4.stat().st_size / (1024 * 1024)
        pace_line = next((l for l in pace_out.splitlines() if l.startswith("语速统一")), "OK")
        qc_line = next((l for l in qc_out.splitlines() if "冻结段" in l), "OK")
        lufs_line = next((l for l in build_out.splitlines() if l.startswith("LUFS")), "LUFS -14.0")

        print(f"OUTBOX: {out_dir}")
        print(f"MEDIA:  {mp4_name} | {dur:.1f}s | {final_mb:.1f} MB | {lufs_line}")
        print(f"PACE:   {pace_line}")
        print(f"QC:     {qc_line}")
        if review_out:
            rev_line = next((l for l in review_out.splitlines() if l.startswith(("REVIEW_PASS", "REVIEW_FAIL"))), "OK")
            print(f"REVIEW: {rev_line}")

        if not args.no_upload:
            up = upload_hybrid(out_dir, brief["slug"], mp4_name, env, log_f)
            print(f"DRIVE_FOLDER: https://drive.google.com/drive/folders/{up['folder_id']}")
            for fn, fid in up["files"].items():
                print(f"DRIVE_FILE:   {fn} -> https://drive.google.com/file/d/{fid}/view")
        print("PRODUCE_EP_ALL_OK")


if __name__ == "__main__":
    main()
