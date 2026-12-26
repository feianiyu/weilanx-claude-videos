#!/usr/bin/env python3
"""
老杨魔方 · 轨道 8 v6.0 / v7.5 / v8.1 通用双画幅渲染引擎（9:16 竖版 + 16:9 YouTube 横版同源）
"""
import copy
import json
import math
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

CORE_DIR = Path("/Users/yangfan/laoyang-render/repo/laoyang/knowledge-video/core")
TEMPLATE_V6 = CORE_DIR / "track8/templates/track8_v6.html"
TEMPLATE_V6_16X9 = CORE_DIR / "track8/templates/track8_v6_16x9.html"
FFMPEG = "/opt/homebrew/bin/ffmpeg"
FFPROBE = "/opt/homebrew/bin/ffprobe"
W, H, FPS = 1080, 1920, 30
ASPECT_SPECS = {
    "9x16": (1080, 1920, TEMPLATE_V6),
    "16x9": (1920, 1080, TEMPLATE_V6_16X9),
}


def _resolve_aspect(aspect: str = "9x16") -> tuple[int, int, Path]:
    key = (aspect or "9x16").strip().lower()
    if key not in ASPECT_SPECS:
        raise ValueError(f"不支持的画幅比例 aspect={aspect!r}，仅支持 {list(ASPECT_SPECS.keys())}")
    return ASPECT_SPECS[key]

sys.path.insert(0, str(CORE_DIR))
try:
    from _browser import launch_args as _base_pw_launch_args
except Exception:
    def _base_pw_launch_args():
        return {"args": ["--no-sandbox", "--disable-gpu"]}


def _pw_launch_args():
    args = dict(_base_pw_launch_args())
    if not args.get("executable_path"):
        pw_cache = Path.home() / "Library/Caches/ms-playwright"
        if pw_cache.exists():
            shells = sorted(
                pw_cache.glob("chromium_headless_shell-*/chrome-headless-shell-mac-*/chrome-headless-shell"),
                reverse=True,
            )
            if shells:
                args["executable_path"] = str(shells[0])
        if not args.get("executable_path"):
            mac_chrome = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
            if mac_chrome.exists():
                args["executable_path"] = str(mac_chrome)
    return args


def build_flicker_free_base(
    clips_spec: list,
    out_base: Path,
    total_dur: float,
    xfade_d: float = 0.45,
    trim_head: float = 0.35,
    aspect: str = "9x16",
):
    w, h, _ = _resolve_aspect(aspect)
    tmp_dir = out_base.parent / f"_v6_base_segs_{aspect}"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    seg_files = []
    for idx, (src, dur, grade) in enumerate(clips_spec):
        need = dur + (xfade_d if idx < len(clips_spec) - 1 else 0.0)
        dst = tmp_dir / f"seg_{idx:02d}.mp4"
        g_part = f",{grade}" if grade else ""
        vf = (
            f"scale={w}:{h}:force_original_aspect_ratio=increase,"
            f"crop={w}:{h},fps={FPS}{g_part}"
        )
        subprocess.run([
            FFMPEG, "-y", "-ss", f"{trim_head:.2f}", "-stream_loop", "-1", "-i", str(src),
            "-t", f"{need:.3f}", "-vf", vf, "-an",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-bf", "0",
            "-pix_fmt", "yuv420p", str(dst),
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        seg_files.append((dst, need))

    inputs = []
    for p, _ in seg_files:
        inputs += ["-i", str(p)]
    fc_parts, cur_label, offset = [], "[0:v]", 0.0
    for i in range(1, len(seg_files)):
        offset += (seg_files[i - 1][1] - xfade_d)
        nxt = f"[v{i}]" if i < len(seg_files) - 1 else "[vout]"
        fc_parts.append(f"{cur_label}[{i}:v]xfade=transition=fade:duration={xfade_d:.2f}:offset={offset:.3f}{nxt}")
        cur_label = nxt

    if len(seg_files) == 1:
        subprocess.run([FFMPEG, "-y", "-i", str(seg_files[0][0]), "-t", f"{total_dur:.3f}", "-c", "copy", str(out_base)],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    else:
        subprocess.run([
            FFMPEG, "-y", *inputs, "-filter_complex", ";".join(fc_parts),
            "-map", "[vout]", "-t", f"{total_dur:.3f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-bf", "0",
            "-pix_fmt", "yuv420p", str(out_base),
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    return out_base


def scan_flicker(video_path: Path, threshold: float = 42.0) -> list:
    raw = subprocess.check_output([
        FFMPEG, "-v", "error", "-i", str(video_path),
        "-vf", "crop=iw*0.6:ih*0.35:iw*0.2:ih*0.32,scale=80:60,format=gray",
        "-f", "rawvideo", "-",
    ])
    n_frames = len(raw) // (80 * 60)
    arr = np.frombuffer(raw[:n_frames * 80 * 60], dtype=np.uint8).reshape((n_frames, 60, 80))
    luma = arr.mean(axis=(1, 2))
    spikes = []
    for i in range(1, n_frames - 1):
        d1 = abs(float(luma[i]) - float(luma[i - 1]))
        d2 = abs(float(luma[i + 1]) - float(luma[i]))
        if d1 > threshold and d2 > threshold and ((luma[i] - luma[i - 1]) * (luma[i + 1] - luma[i]) < 0):
            spikes.append({"frame": i, "t": round(i / FPS, 2), "luma": round(float(luma[i]), 1)})
    return spikes


def _resolve_3d_slot_value(val):
    if not isinstance(val, str):
        return val
    if val.startswith("3d:"):
        key = val[3:].strip()
        mf = CORE_DIR / "track8/assets/3d_objects/manifest.json"
        if mf.exists():
            try:
                reg = json.loads(mf.read_text(encoding="utf-8"))
                if key in reg.get("objects", {}):
                    it = reg["objects"][key]
                    return {"url": Path(it["path"]).resolve().as_uri(), "alpha": bool(it.get("alpha", True))}
                if key in reg.get("luxe_3d_stills", {}):
                    it = reg["luxe_3d_stills"][key]
                    return {"url": Path(it["path"]).resolve().as_uri(), "alpha": bool(it.get("alpha", False))}
            except Exception:
                pass
    raw = val[7:] if val.startswith("file://") else val
    p_file = Path(raw)
    if p_file.is_file() and p_file.suffix.lower() == ".png" and "3d_objects" in str(p_file):
        return {"url": p_file.resolve().as_uri(), "alpha": True}
    p = Path(raw)
    if not p.is_dir():
        return val
    pngs = sorted(p.glob("*.png"))
    if not pngs:
        return val
    m = re.match(r"^(.*?)(\d+)(\.png)$", pngs[0].name, re.IGNORECASE)
    if not m:
        return val
    prefix, digits, suffix = m.group(1), m.group(2), m.group(3)
    return {
        "seq": f"{p.resolve().as_uri().rstrip('/')}/{prefix}{{frame}}{suffix}",
        "frames": len(pngs),
        "fps": FPS,
        "pad": len(digits),
        "start": int(digits),
        "loop": True,
        "alpha": True,
    }


def _expand_3d_seqs(manifest: dict) -> dict:
    out = copy.deepcopy(manifest)
    for b in out.get("beats", []):
        d = b.get("data")
        if not isinstance(d, dict):
            continue
        for k in ("img_url", "left_img", "right_img"):
            if k in d:
                d[k] = _resolve_3d_slot_value(d[k])
        if isinstance(d.get("rows"), list):
            for r in d["rows"]:
                if isinstance(r, dict) and "img_url" in r:
                    r["img_url"] = _resolve_3d_slot_value(r["img_url"])
    return out


def render_keyframes(manifest: dict, samples: list, out_dir: Path, omit_bg: bool = False, aspect: str = "9x16"):
    w, h, tpl_path = _resolve_aspect(aspect)
    manifest = _expand_3d_seqs(manifest)
    out_dir.mkdir(parents=True, exist_ok=True)
    saved = []
    with sync_playwright() as p:
        browser = p.chromium.launch(**_pw_launch_args())
        page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        page.goto(tpl_path.as_uri(), wait_until="load")
        page.evaluate("m => window.setup(m)", manifest)
        page.evaluate("() => document.fonts.ready")
        for fname, ts in samples:
            page.evaluate("t => window.render(t)", float(ts))
            dst = out_dir / fname
            page.screenshot(
                path=str(dst),
                omit_background=omit_bg,
                type="jpeg" if dst.suffix.lower() in (".jpg", ".jpeg") else "png",
                quality=92 if dst.suffix.lower() in (".jpg", ".jpeg") else None,
            )
            saved.append(str(dst))
        browser.close()
    return saved


render_preview = render_keyframes


def _render_chunk_worker(manifest_path: str, start_f: int, end_f: int, out_mov: str, aspect: str = "9x16"):
    w, h, tpl_path = _resolve_aspect(aspect)
    manifest = _expand_3d_seqs(json.loads(Path(manifest_path).read_text(encoding="utf-8")))
    with sync_playwright() as p:
        browser = p.chromium.launch(**_pw_launch_args())
        page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        page.goto(tpl_path.as_uri(), wait_until="load")
        page.evaluate("m => window.setup(m)", manifest)
        page.evaluate("() => document.fonts.ready")

        proc = subprocess.Popen([
            FFMPEG, "-y", "-f", "image2pipe", "-vcodec", "png", "-r", str(FPS), "-i", "-",
            "-c:v", "qtrle", "-pix_fmt", "argb", out_mov,
        ], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        for f in range(start_f, end_f):
            page.evaluate("t => window.render(t)", f / float(FPS))
            png_bytes = page.screenshot(omit_background=True, type="png")
            proc.stdin.write(png_bytes)

        proc.stdin.close()
        proc.wait()
        browser.close()
        if proc.returncode != 0:
            raise RuntimeError(f"Chunk [{start_f}, {end_f}) failed")


def render_overlay_mov(manifest_path: Path, out_mov: Path, workers: int = 4, aspect: str = "9x16"):
    _resolve_aspect(aspect)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    total_frames = int(round(float(manifest["duration"]) * FPS))
    chunk = math.ceil(total_frames / workers)
    chunk_dir = out_mov.parent / f"_v6_ov_chunks_{aspect}"
    chunk_dir.mkdir(parents=True, exist_ok=True)
    procs, movs = [], []
    for w in range(workers):
        sf, ef = w * chunk, min(total_frames, (w + 1) * chunk)
        if sf >= ef:
            continue
        m = str(chunk_dir / f"ov_{w:02d}.mov")
        movs.append(m)
        procs.append(subprocess.Popen([
            sys.executable, __file__, "_chunk", str(manifest_path), str(sf), str(ef), m, "--aspect", aspect
        ]))
    for pr in procs:
        if pr.wait() != 0:
            raise RuntimeError("Overlay chunk worker failed")
    concat_txt = chunk_dir / "concat.txt"
    concat_txt.write_text("\n".join(f"file '{m}'" for m in movs), encoding="utf-8")
    subprocess.run([FFMPEG, "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c", "copy", str(out_mov)],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    return out_mov


render_overlay = render_overlay_mov


_PROTECTED_TOKEN_RE = re.compile(
    r"\d+(?:\.\d+)?(?:%|万亿|亿元|万元|万人|千亿|亿|万|元|年|月|日|号|天|家|个|倍|到\d+(?:\.\d+)?(?:元|个月|万|亿|%)?)?"
    r"|《[^》]{1,18}》"
)
_SOFT_BREAK_WORDS = ("但是", "不过", "而且", "因为", "所以", "如果", "只要", "或者", "以及", "还是", "就是", "已经", "正在", "只有", "超过", "不到", "不是", "而是", "的是", "里的", "上的")


def _split_clause_smart(clause: str, max_chars: int = 15) -> list[str]:
    s = clause.strip()
    if not s:
        return []
    if len(s) <= max_chars:
        return [s]
    protected = [(m.start(), m.end()) for m in _PROTECTED_TOKEN_RE.finditer(s)]

    def is_safe(pos: int) -> bool:
        for a, b in protected:
            if a < pos < b:
                return False
        return True

    parts: list[str] = []
    cur = 0
    n = len(s)
    while cur < n:
        rem = n - cur
        if rem <= max_chars:
            parts.append(s[cur:])
            break
        best = None
        target = min(max_chars, rem - 4) if rem > max_chars + 1 else max_chars
        target = max(6, target)
        for kw in _SOFT_BREAK_WORDS:
            idx = s.find(kw, cur + 5, min(n, cur + max_chars + 1))
            if idx != -1 and is_safe(idx) and (n - idx) >= 3:
                best = idx
                break
        if best is None:
            for pos in range(min(n - 3, cur + target), cur + 5, -1):
                if is_safe(pos) and s[pos - 1] in "的了里上中后前与和或把将被给让对在向":
                    best = pos
                    break
        if best is None:
            for pos in range(min(n - 3, cur + max_chars), cur + 4, -1):
                if is_safe(pos):
                    best = pos
                    break
        if best is None:
            best = cur + max_chars
        while best < n and s[best] in "》」』”）)":
            best += 1
        parts.append(s[cur:best].strip())
        cur = best
    if len(parts) >= 2 and len(parts[-1]) <= 2 and len(parts[-2]) + len(parts[-1]) <= max_chars + 2:
        parts[-2] = parts[-2] + parts[-1]
        parts.pop()
    return [p for p in parts if p]


def split_chinese_subtitles(segments: list[dict], timeline: list[dict], max_chars: int = 15) -> list[dict]:
    subs: list[dict] = []
    for seg, meta in zip(segments, timeline):
        t0, t1 = float(meta["t0"]), float(meta["t1"])
        raw_parts = [p.strip() for p in re.split(r"[。！？；：，、——]", str(seg.get("text", ""))) if p.strip()]
        chunks: list[str] = []
        for p in raw_parts:
            chunks.extend(_split_clause_smart(p, max_chars=max_chars))
        total_chars = sum(len(c) for c in chunks) or 1
        cur = t0
        for c in chunks:
            dt = (t1 - t0) * (len(c) / total_chars)
            subs.append({"t0": round(cur, 3), "t1": round(cur + dt, 3), "text": c})
            cur += dt
    return subs


def append_official_door_outro(video_mp4: Path, out_mp4: Path, aspect: str = "9x16") -> Path:
    w, h, _ = _resolve_aspect(aspect)
    door1 = CORE_DIR / "assets/ip_stinger/door_slit.jpg"
    door2 = CORE_DIR / "assets/ip_stinger/door_open.jpg"
    sfx = Path("/Users/yangfan/laoyang-render/Audio_Asset_Library/02_重点_Impact/outro_logo_3s_lyria.wav")
    if not (door1.exists() and door2.exists()):
        raise FileNotFoundError(f"缺少官方半开门素材：{door1} / {door2}")

    tmp_door = out_mp4.parent / f"_official_door_{aspect}.mp4"
    scale_f = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},fps={FPS},format=yuv420p"
    audio_inputs = ["-i", str(sfx)] if sfx.exists() else ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
    audio_map = "[2:a]aresample=48000,atrim=0:3.0,apad=whole_dur=3.0,volume=-4.0dB,alimiter=limit=0.84[da]"
    subprocess.run([
        FFMPEG, "-y",
        "-loop", "1", "-t", "1.45", "-i", str(door1),
        "-loop", "1", "-t", "2.00", "-i", str(door2),
        *audio_inputs,
        "-filter_complex",
        f"[0:v]{scale_f}[d0];[1:v]{scale_f}[d1];"
        f"[d0][d1]xfade=transition=fade:duration=0.45:offset=1.00,fade=t=out:st=2.65:d=0.35[dv];"
        f"{audio_map}",
        "-map", "[dv]", "-map", "[da]", "-t", "3.00",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        str(tmp_door),
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    subprocess.run([
        FFMPEG, "-y",
        "-i", str(video_mp4), "-i", str(tmp_door),
        "-filter_complex", "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]",
        "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        str(out_mp4),
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    tmp_door.unlink(missing_ok=True)
    return out_mp4
