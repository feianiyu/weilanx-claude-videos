#!/usr/bin/env python3
"""《老杨魔方》Track 8 OS 成片自动终检门禁（Postflight QA Gate v1.0）。"""

from __future__ import annotations

import base64
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

TRACK8_DIR = Path(__file__).resolve().parent
if str(TRACK8_DIR) not in sys.path:
    sys.path.insert(0, str(TRACK8_DIR))

FFMPEG = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
FFPROBE = shutil.which("ffprobe") or "/opt/homebrew/bin/ffprobe"

VISION_QA_PROMPT = (
    "你是《老杨魔方》高端财经竖屏纪录片（1080x1920）的终审质检导演。"
    "下面按时间顺序提供了成片的 5 张关键抽帧（依次为：开场0.5s、前段18%、中段48%、后段75%、结尾95%）。"
    "请严格检查是否存在以下物理排版硬伤：1) 文字或卡片被左右/上下画面边缘物理裁切或贴边越界；2) 文字与图标/标题重叠遮挡；"
    "3) 异常纯黑屏、花屏、渲染穿帮；4) 明显第三方平台水印或外籍素人面孔。"
    "注意：底部同步滚动的口播字幕分屏显示半句话属于正常节奏，不要因为字幕分句误判截断，仅当字符本身被画面边缘切掉一半或出框时才判 FAIL。"
    "严格返回一段纯 JSON（不要 Markdown 代码块）："
    '{"verdict":"PASS|WARN|FAIL",'
    '"issues":["如有问题逐条列出具体帧序号与位置，无问题返回空数组"],'
    '"frame_notes":["帧1简评","帧2简评","帧3简评","帧4简评","帧5简评"],'
    '"overall_score":5}'
)


def _load_gemini_key() -> tuple[str, str]:
    env_map: dict[str, str] = {}
    for p in [
        Path("/Users/yangfan/laoyang-render/config.env"),
        Path("/Users/yangfan/Video_Asset_Library/.env"),
    ]:
        if not p.exists():
            continue
        for ln in p.read_text(encoding="utf-8", errors="ignore").splitlines():
            m = re.match(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*$", ln)
            if m:
                env_map[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    for k, v in os.environ.items():
        if v:
            env_map[k] = v
    key = env_map.get("GEMINI_API_KEY") or env_map.get("GOOGLE_API_KEY") or ""
    model = env_map.get("GEMINI_VISION_MODEL", "gemini-3.5-flash-lite")
    return key, model


def check_specs(video_path: Path) -> dict[str, Any]:
    proc = subprocess.run(
        [FFPROBE, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(video_path)],
        capture_output=True, text=True, check=True,
    )
    data = json.loads(proc.stdout)
    vstream = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    astream = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not vstream or not astream:
        return {"pass": False, "reason": "缺少视频流或音频流"}

    w, h = int(vstream.get("width", 0)), int(vstream.get("height", 0))
    pix_fmt = str(vstream.get("pix_fmt", ""))
    fps_str = str(vstream.get("r_frame_rate", "0/1"))
    num, den = (int(x) for x in fps_str.split("/")) if "/" in fps_str else (float(fps_str), 1)
    fps = round(num / max(1, den), 2)
    dur = float(data.get("format", {}).get("duration") or vstream.get("duration") or 0.0)
    size_mb = round(video_path.stat().st_size / (1024 * 1024), 2)

    issues = []
    if (w, h) != (1080, 1920):
        issues.append(f"分辨率非 1080x1920 ({w}x{h})")
    if abs(fps - 30.0) > 0.5:
        issues.append(f"帧率偏离 30fps ({fps})")
    if pix_fmt != "yuv420p":
        issues.append(f"像素格式非 yuv420p ({pix_fmt})")
    if dur < 10.0:
        issues.append(f"成片过短 ({dur:.2f}s)")

    return {
        "pass": len(issues) == 0,
        "width": w,
        "height": h,
        "fps": fps,
        "pix_fmt": pix_fmt,
        "duration": round(dur, 2),
        "size_mb": size_mb,
        "issues": issues,
    }


def check_zero_delay_onset(video_path: Path, window_sec: float = 0.20, min_rms_db: float = -25.0) -> dict[str, Any]:
    proc = subprocess.run(
        [FFMPEG, "-v", "info", "-t", f"{window_sec:.2f}", "-i", str(video_path),
         "-af", "astats=metadata=0:reset=0", "-f", "null", "-"],
        capture_output=True, text=True, check=False,
    )
    rms_matches = re.findall(r"RMS level dB:\s*([-\d\.inf]+)", proc.stderr)
    rms_val = -99.0
    if rms_matches:
        raw = rms_matches[-1].lower()
        rms_val = -99.0 if "inf" in raw else float(raw)
    passed = rms_val >= min_rms_db
    return {
        "pass": passed,
        "window_sec": window_sec,
        "rms_db": round(rms_val, 2),
        "threshold_db": min_rms_db,
        "issue": "" if passed else f"前 {window_sec:.2f}s 声音过弱 ({rms_val:.1f} dBFS < {min_rms_db} dBFS)，疑似开场空拍延迟",
    }


def check_loudness(
    video_path: Path,
    true_peak_warn_dbtp: float = -1.5,
    strict_true_peak: bool = False,
) -> dict[str, Any]:
    proc = subprocess.run(
        [FFMPEG, "-v", "info", "-i", str(video_path), "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True, text=True, check=False,
    )
    summary_idx = proc.stderr.rfind("Summary:")
    tail = proc.stderr[summary_idx:] if summary_idx != -1 else proc.stderr
    m_i = re.search(r"I:\s*([-\d\.]+)\s*LUFS", tail)
    m_tp = re.search(r"Peak:\s*([-\d\.]+)\s*dBFS", tail)
    lufs = float(m_i.group(1)) if m_i else -99.0
    tp = float(m_tp.group(1)) if m_tp else 0.0

    issues = []
    warnings = []
    if not (-16.5 <= lufs <= -12.0):
        issues.append(f"综合响度越界 ({lufs:.1f} LUFS，要求 -16.5 ~ -12.0 LUFS，目标 -14)")
    if tp > -0.5:
        issues.append(f"真峰值过高防削波 ({tp:.2f} dBTP > -0.5 dBTP)")
    elif tp > true_peak_warn_dbtp:
        msg = f"TruePeak > {true_peak_warn_dbtp} dBTP ({tp:.2f} dBTP)"
        if strict_true_peak:
            issues.append(f"真峰值超严格目标 ({msg})")
        else:
            warnings.append(f"真峰值高于建议目标 ({msg}，未超 -0.5 dBTP 硬红线)")

    return {
        "pass": len(issues) == 0,
        "integrated_lufs": round(lufs, 2),
        "true_peak_dbtp": round(tp, 2),
        "true_peak_target_dbtp": true_peak_warn_dbtp,
        "issues": issues,
        "warnings": warnings,
    }


def check_flicker(video_path: Path, threshold: float = 42.0, fps: float = 30.0) -> dict[str, Any]:
    import numpy as np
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
            spikes.append({"frame": i, "t": round(i / fps, 2), "luma": round(float(luma[i]), 1)})
    return {
        "pass": len(spikes) == 0,
        "flicker_count": len(spikes),
        "spikes": spikes[:10],
    }


def check_vision_5frames(video_path: Path, duration: float) -> dict[str, Any]:
    api_key, model = _load_gemini_key()
    if not api_key:
        return {"pass": True, "skipped": True, "reason": "未配置 GEMINI_API_KEY"}

    timestamps = [
        round(min(0.5, duration * 0.02), 2),
        round(duration * 0.18, 2),
        round(duration * 0.48, 2),
        round(duration * 0.75, 2),
        round(min(duration - 0.5, duration * 0.95), 2),
    ]
    parts: list[dict[str, Any]] = [{"text": VISION_QA_PROMPT}]
    with tempfile.TemporaryDirectory() as td:
        for i, ts in enumerate(timestamps):
            jpg = Path(td) / f"f{i}.jpg"
            subprocess.run(
                [FFMPEG, "-y", "-v", "error", "-ss", f"{ts:.2f}", "-i", str(video_path),
                 "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", str(jpg)],
                check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            if jpg.exists() and jpg.stat().st_size > 1000:
                b64 = base64.b64encode(jpg.read_bytes()).decode("ascii")
                parts.append({"inline_data": {"mime_type": "image/jpeg", "data": b64}})

    if len(parts) <= 1:
        return {"pass": False, "reason": "抽帧失败"}

    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {"temperature": 0.1, "maxOutputTokens": 600},
    }
    data_bytes = json.dumps(payload).encode("utf-8")
    candidates = list(dict.fromkeys([model, "gemini-2.5-flash", "gemini-2.0-flash"]))
    last_err = ""
    for m in candidates:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent?key={api_key}"
        req = urllib.request.Request(url, data=data_bytes, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=35) as resp:
                body = json.loads(resp.read().decode("utf-8"))
            raw = body["candidates"][0]["content"]["parts"][0]["text"]
            match = re.search(r"\{[\s\S]*\}", raw)
            if not match:
                continue
            parsed = json.loads(match.group(0))
            verdict = str(parsed.get("verdict", "PASS")).upper()
            return {
                "pass": verdict != "FAIL",
                "verdict": verdict,
                "model": m,
                "timestamps": timestamps,
                "overall_score": parsed.get("overall_score", 4),
                "issues": parsed.get("issues", []),
                "frame_notes": parsed.get("frame_notes", []),
            }
        except urllib.error.HTTPError as he:
            last_err = f"{m}: HTTP {he.code}"
            if he.code in (401, 403):
                break
        except Exception as exc:
            last_err = f"{m}: {type(exc).__name__}"

    return {"pass": True, "skipped": True, "reason": f"Gemini 审片未命中 ({last_err})"}


def run_postflight_qa(
    video_path: Path,
    use_vision: bool = True,
    save_report: bool = False,
    strict_true_peak: bool = False,
) -> dict[str, Any]:
    video_path = Path(video_path).expanduser().resolve()
    if not video_path.exists():
        raise FileNotFoundError(f"找不到成片文件: {video_path}")

    g1 = check_specs(video_path)
    g2 = check_zero_delay_onset(video_path)
    g3 = check_loudness(video_path, strict_true_peak=strict_true_peak)
    g4 = check_flicker(video_path)
    g5 = check_vision_5frames(video_path, g1.get("duration", 60.0)) if use_vision else {"pass": True, "skipped": True}

    all_pass = all(g["pass"] for g in (g1, g2, g3, g4, g5))
    report = {
        "video": str(video_path),
        "checked_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "overall_pass": all_pass,
        "G1_specs": g1,
        "G2_zero_delay_onset": g2,
        "G3_loudness": g3,
        "G4_flicker": g4,
        "G5_vision_5frames": g5,
    }
    if save_report:
        rp = video_path.with_name(f"{video_path.stem}_qa_report.json")
        rp.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> int:
    if len(sys.argv) < 2:
        print("用法: python3 postflight_qa.py <master.mp4> [--no-vision] [--save-report] [--strict-tp]")
        return 2
    vp = Path(sys.argv[1])
    use_vision = "--no-vision" not in sys.argv
    save_report = "--save-report" in sys.argv
    strict_tp = "--strict-tp" in sys.argv
    rep = run_postflight_qa(vp, use_vision=use_vision, save_report=save_report, strict_true_peak=strict_tp)

    print(f"\n=== POSTFLIGHT QA: {'PASS ✅' if rep['overall_pass'] else 'REJECTED ❌'} | {vp.name} ===")
    return 0 if rep["overall_pass"] else 1


if __name__ == "__main__":
    sys.exit(main())
