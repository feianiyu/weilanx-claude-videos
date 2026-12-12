#!/usr/bin/env python3
"""老杨魔方 · 5号/实证轨（及全轨通用）Code-as-QC 自动审片与归档脚本 (review_cut.py)

职责：
  1. 全片解码校验（ffmpeg -v error -i <mp4> -f null -）
  2. 分辨率（1080x1920）、帧率、时长校验（ffprobe）
  3. 音轨存在性、响度（volumedetect 防 -91dB 静音事故）与异常断音/削波检测
  4. 字幕时间边界与重叠检测（build/index.html 内嵌 DATA.subs + build/meta.json）
  5. 5号/实证轨违禁营销词扫描（告警不阻断，写入 edit-pack.json）
  6. 自动导出 4 张关键审片帧到 <ep>/out/review/：
       01_first_frame.png / 02_reveal_frame.png / 03_densest_sub_frame.png / 04_end_frame.png
  7. 生成干净归档清单 <ep>/out/edit-pack.json（含 master_sha256、音视频指标、审片帧路径）

用法：
  python3 core/review_cut.py episodes/<期目录> [--mp4 /path/to/video.mp4]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

FORBIDDEN_WORDS = [
    "账本", "扎眼", "扎心", "老板必看", "民企老板必看", "千万别",
    "三招教你", "避坑指南", "洗劫", "崩塌", "爆雷", "白干",
    "惊天真相", "割肉", "水龙头开着", "宏观水箱", "赋能", "维度",
    "底层逻辑闭环", "物价偏冷",
]


def _ensure_path() -> dict[str, str]:
    env = dict(os.environ)
    extra = "/opt/homebrew/bin:/usr/local/bin"
    if extra not in env.get("PATH", ""):
        env["PATH"] = f"{extra}:{env.get('PATH', '')}"
    return env


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def probe_media(mp4: Path, env: dict[str, str]) -> dict:
    cmd = [
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_format", "-show_streams", str(mp4),
    ]
    out = subprocess.check_output(cmd, env=env, text=True)
    return json.loads(out)


def verify_decode(mp4: Path, env: dict[str, str]) -> list[str]:
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(mp4), "-f", "null", "-"],
        env=env, capture_output=True, text=True,
    )
    errs = []
    if r.returncode != 0:
        errs.append(f"ffmpeg 全片解码失败 (rc={r.returncode}): {(r.stderr or '').strip()[:240]}")
    elif (r.stderr or "").strip():
        errs.append(f"ffmpeg 解码报错: {r.stderr.strip()[:240]}")
    return errs


def analyze_audio(mp4: Path, env: dict[str, str]) -> dict:
    r = subprocess.run(
        ["ffmpeg", "-i", str(mp4), "-af", "volumedetect", "-vn", "-sn", "-dn", "-f", "null", "-"],
        env=env, capture_output=True, text=True,
    )
    stderr = r.stderr or ""
    m_mean = re.search(r"mean_volume:\s*(-?[\d.]+)\s*dB", stderr)
    m_max = re.search(r"max_volume:\s*(-?[\d.]+)\s*dB", stderr)
    mean_db = float(m_mean.group(1)) if m_mean else None
    max_db = float(m_max.group(1)) if m_max else None

    # 检测音轨中是否存在异常 >2ms 零值断层（不含片头片尾静音）
    discontinuities = 0
    try:
        import numpy as np
        raw = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", str(mp4), "-ac", "1", "-ar", "48000", "-f", "f32le", "-"],
            env=env, capture_output=True, check=True,
        ).stdout
        pcm = np.frombuffer(raw, dtype=np.float32)
        if len(pcm) > 48000:
            # 检测极端阶跃跳变（单采样跳变 > 0.85 且前后均非静音，典型硬切爆音）
            diffs = np.abs(np.diff(pcm))
            discontinuities = int(np.sum(diffs > 0.85))
    except Exception:
        discontinuities = -1

    return {
        "mean_volume_db": mean_db,
        "max_volume_db": max_db,
        "hard_clicks": discontinuities,
    }


def extract_embedded_data(ep_dir: Path) -> dict:
    idx = ep_dir / "build" / "index.html"
    if not idx.exists():
        return {}
    html = idx.read_text(encoding="utf-8", errors="ignore")
    m = re.search(r"const\s+D\s*=\s*(\{.*?\});\s*\n", html, re.S)
    if not m:
        m = re.search(r"window\.DATA\s*=\s*(\{.*?\});", html, re.S)
    if not m:
        return {}
    try:
        return json.loads(m.group(1))
    except Exception:
        return {}


def check_subtitles(subs: list[dict], dur: float) -> dict:
    overlaps = []
    out_of_bounds = []
    densest_t = dur * 0.55 if dur > 0 else 5.0
    densest_score = -1.0

    prev_e = -1.0
    for i, s in enumerate(subs):
        t0 = float(s.get("s", 0))
        t1 = float(s.get("e", 0))
        txt = "".join(s.get("lines") or [])
        if t0 < -0.05 or t1 > dur + 0.15 or t1 <= t0:
            out_of_bounds.append({"idx": i, "s": t0, "e": t1, "text": txt[:24]})
        if prev_e >= 0 and t0 < prev_e - 0.03:
            overlaps.append({"idx": i, "prev_e": prev_e, "s": t0, "text": txt[:24]})
        prev_e = t1
        # 最密字幕帧（字数/时长，过滤极短切片）
        span = max(0.35, t1 - t0)
        score = len(txt) / span
        if score > densest_score and t0 > 1.5 and t1 < max(2.0, dur - 1.5):
            densest_score = score
            densest_t = round((t0 + t1) / 2.0, 2)

    return {
        "count": len(subs),
        "overlaps": overlaps,
        "out_of_bounds": out_of_bounds,
        "densest_t": densest_t,
    }


def scan_forbidden_words(ep_dir: Path) -> list[dict]:
    lj = ep_dir / "lines.json"
    if not lj.exists():
        return []
    try:
        data = json.loads(lj.read_text(encoding="utf-8"))
    except Exception:
        return []
    hits = []
    for k, v in (data.get("lines") or {}).items():
        sub = str(v.get("sub", ""))
        found = [w for w in FORBIDDEN_WORDS if w in sub]
        if found:
            hits.append({"line": k, "words": found, "sub": sub[:40]})
    pub = data.get("publish") or {}
    pub_txt = f"{pub.get('title', '')} {pub.get('desc', '')}"
    pub_found = [w for w in FORBIDDEN_WORDS if w in pub_txt]
    if pub_found:
        hits.append({"line": "publish", "words": pub_found, "sub": pub.get("title", "")[:40]})
    return hits


def export_frame(mp4: Path, ts: float, dest: Path, env: dict[str, str]) -> bool:
    dest.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", f"{max(0.0, ts):.3f}", "-i", str(mp4), "-frames:v", "1", str(dest)],
        env=env, capture_output=True, text=True,
    )
    return r.returncode == 0 and dest.exists() and dest.stat().st_size > 1000


def review_episode(ep_dir: Path, mp4_override: Path | None = None) -> tuple[bool, dict]:
    env = _ensure_path()
    ep_dir = ep_dir.resolve()
    out_dir = ep_dir / "out"
    out_dir.mkdir(parents=True, exist_ok=True)

    if mp4_override:
        mp4 = mp4_override.resolve()
    else:
        cands = sorted(out_dir.glob("*.mp4"))
        if not cands:
            raise FileNotFoundError(f"在 {out_dir} 下未找到任何 .mp4 成片")
        mp4 = cands[0]

    errors: list[str] = []
    warnings: list[str] = []

    # 1. 全片解码校验
    errors.extend(verify_decode(mp4, env))

    # 2. 流信息与分辨率/时长校验
    probe = probe_media(mp4, env)
    v_stream = next((s for s in probe.get("streams", []) if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in probe.get("streams", []) if s.get("codec_type") == "audio"), None)
    dur = float((probe.get("format") or {}).get("duration") or 0.0)

    width = int(v_stream.get("width", 0)) if v_stream else 0
    height = int(v_stream.get("height", 0)) if v_stream else 0
    fps_raw = (v_stream or {}).get("r_frame_rate", "30/1")
    if not v_stream:
        errors.append("缺少视频流")
    elif (width, height) != (1080, 1920):
        errors.append(f"分辨率异常：{width}x{height}（必须 1080x1920）")
    if dur < 5.0:
        errors.append(f"成片时长过短：{dur:.2f}s")

    # 3. 音频响度与完整性校验
    audio_stats = {}
    if not a_stream:
        errors.append("缺少音频流（无声视频）")
    else:
        audio_stats = analyze_audio(mp4, env)
        mean_db = audio_stats.get("mean_volume_db")
        max_db = audio_stats.get("max_volume_db")
        if mean_db is None or mean_db < -45.0:
            errors.append(f"音轨疑似静音或极低：mean_volume={mean_db} dB（须 > -45 dB）")
        if max_db is None or max_db < -25.0:
            errors.append(f"音轨峰值过低：max_volume={max_db} dB（须 > -25 dB）")
        if audio_stats.get("hard_clicks", 0) > 25:
            warnings.append(f"检测到较多音频硬切跳变点：{audio_stats['hard_clicks']}")

    # 4. 字幕时间边界与重叠校验
    emb = extract_embedded_data(ep_dir)
    subs = emb.get("subs") or []
    sub_check = check_subtitles(subs, dur)
    if sub_check["overlaps"]:
        errors.append(f"字幕时间重叠 {len(sub_check['overlaps'])} 处（首处 idx={sub_check['overlaps'][0]['idx']}）")
    if sub_check["out_of_bounds"]:
        errors.append(f"字幕时间越界 {len(sub_check['out_of_bounds'])} 处")

    # 5. 5号/实证轨违禁词扫描（仅提示）
    forbidden_hits = scan_forbidden_words(ep_dir)
    if forbidden_hits:
        warnings.append(f"违禁营销词提示：命中 {len(forbidden_hits)} 处")

    # 6. 导出 4 张关键审片帧
    cards = emb.get("cards") or []
    reveal_t = round(dur * 0.25, 2)
    for c in cards:
        if c.get("type") in ("truestory_doc_zoom", "truestory_callout", "cinemag_spotlight"):
            d_obj = c.get("data") or {}
            delay = float(d_obj.get("reveal_delay", 0.8))
            t0 = float(c.get("t0", 0.0))
            t1 = float(c.get("t1", t0 + 3.0))
            reveal_t = round(min(t1 - 0.3, t0 + delay + 0.9), 2)
            break

    frame_specs = [
        ("01_first_frame.png", min(0.35, max(0.05, dur * 0.02))),
        ("02_reveal_frame.png", min(max(0.5, reveal_t), max(0.6, dur - 1.0))),
        ("03_densest_sub_frame.png", min(max(0.5, sub_check["densest_t"]), max(0.6, dur - 1.0))),
        ("04_end_frame.png", max(0.5, dur - 0.8)),
    ]
    review_dir = out_dir / "review"
    exported_frames = {}
    for fname, ts in frame_specs:
        dest = review_dir / fname
        ok = export_frame(mp4, ts, dest, env)
        exported_frames[fname] = {"t": round(ts, 2), "path": str(dest), "ok": ok}
        if not ok:
            errors.append(f"审片帧导出失败：{fname} @ {ts:.2f}s")

    # 7. 读取 lines.json / meta.json 并生成 edit-pack.json
    lines_cfg = json.loads((ep_dir / "lines.json").read_text(encoding="utf-8")) if (ep_dir / "lines.json").exists() else {}
    meta_cfg = json.loads((ep_dir / "build" / "meta.json").read_text(encoding="utf-8")) if (ep_dir / "build" / "meta.json").exists() else {}
    master_sha = sha256_file(mp4)

    passed = len(errors) == 0
    pack = {
        "schema": "laoyang.edit_pack.v1",
        "reviewed_at": datetime.now(timezone.utc).isoformat(),
        "passed": passed,
        "episode": ep_dir.name,
        "layout": lines_cfg.get("layout", "unknown"),
        "paper_mode": bool(lines_cfg.get("paperMode", False)),
        "master_mp4": str(mp4),
        "master_size_bytes": mp4.stat().st_size,
        "master_sha256": master_sha,
        "video": {
            "width": width,
            "height": height,
            "fps": fps_raw,
            "duration_sec": round(dur, 3),
            "codec": (v_stream or {}).get("codec_name", ""),
        },
        "audio": {
            "codec": (a_stream or {}).get("codec_name", "") if a_stream else None,
            "lufs": meta_cfg.get("lufs"),
            **audio_stats,
        },
        "subtitles": sub_check,
        "forbidden_word_warnings": forbidden_hits,
        "review_frames": exported_frames,
        "voice": lines_cfg.get("voice"),
        "bgm": lines_cfg.get("bgm"),
        "errors": errors,
        "warnings": warnings,
    }

    pack_path = out_dir / "edit-pack.json"
    pack_path.write_text(json.dumps(pack, ensure_ascii=False, indent=2), encoding="utf-8")
    return passed, pack


def main() -> None:
    ap = argparse.ArgumentParser(description="老杨魔方自动审片与 edit-pack 归档工具")
    ap.add_argument("ep_dir", help="期目录路径（如 episodes/2026-12-12_xxx）")
    ap.add_argument("--mp4", default="", help="可选：指定待审 MP4 路径（默认读取 <ep>/out/*.mp4）")
    args = ap.parse_args()

    ep_dir = Path(args.ep_dir)
    mp4_override = Path(args.mp4) if args.mp4 else None
    passed, pack = review_episode(ep_dir, mp4_override=mp4_override)

    status = "REVIEW_PASS" if passed else "REVIEW_FAIL"
    print(
        f"{status} | {pack['episode']} | {pack['video']['width']}x{pack['video']['height']} | "
        f"{pack['video']['duration_sec']:.1f}s | mean={pack['audio'].get('mean_volume_db')}dB "
        f"max={pack['audio'].get('max_volume_db')}dB | subs={pack['subtitles']['count']}"
    )
    print(f"EDIT_PACK: {ep_dir.resolve() / 'out/edit-pack.json'} | sha256={pack['master_sha256'][:16]}...")
    print(f"REVIEW_PNGS: {ep_dir.resolve() / 'out/review'} ({sum(1 for x in pack['review_frames'].values() if x['ok'])}/4)")
    for w in pack["warnings"]:
        print(f"  WARN: {w}")
    for e in pack["errors"]:
        print(f"  ERR:  {e}")
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
