#!/usr/bin/env python3
"""《老杨魔方》Track 8 OS（8A–8D）黄金声纹分段合成与动态混音引擎（v1.3 防 BGM 压人声硬锁版）。

功能：
1. 固化已验收的 D 版“句内紧凑 + 口语短排比加压 + 0.42–0.46s 急刹呼吸气口”火山豆包 V3 合成预设：
   - hook     (rate=+10, pause_after=0.22s): 开场直入，紧凑锋利
   - tricolon (rate=+12, pause_after=0.46s): 短排比层层加压 + 急刹呼吸留白
   - breath   (rate=+4,  pause_after=0.42s): 呼气松弛交底 + 落锤前气口
   - verdict  (rate=+2,  pause_after=0.00s): 笃定短排比落槌
2. 打通 Audio_Asset_Library（sfx_resolver.py）：
   - 支持单曲自动匹配（bgm_path）或多幕 BGM 交叉淡化编排（bgm_acts）
   - BGM 标配人声中频深度 EQ 让位（highpass 85Hz + 900Hz -2.5dB + 2.2kHz -4.5dB）
   - 侧链压缩默认 release=650ms，threshold=0.04, ratio=3.5，稳住 0.42–0.46s 短气口
   - 支持 3–5s 纯画面呼吸窗主动音量抬升（breath_windows）与判词前骤降静音（silence_drops）
   - 默认 SFX 增益 -6.5dB（清晰 studio 质感）+ 总输出真峰值限幅（alimiter level=false）
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

CORE_DIR = Path(__file__).resolve().parents[1]
if str(CORE_DIR) not in sys.path:
    sys.path.insert(0, str(CORE_DIR))
if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import tts_volc  # noqa: E402
from sfx_resolver import match_bgm, resolve_sfx_for_track8  # noqa: E402

FFMPEG = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
FFPROBE = shutil.which("ffprobe") or "/opt/homebrew/bin/ffprobe"
DEFAULT_TTS_ENV = Path("/Users/yangfan/laoyang-render/tts.env")

VOICE_PRESETS: dict[str, dict[str, Any]] = {
    "hook": {
        "rate": 10,
        "pause_after": 0.22,
        "ctx": "在安静的私董会茶室里，语速紧凑干脆、字字咬清，直接抛出一件反常识的现实，带着克制的锋利感，绝不拖音。",
    },
    "tricolon": {
        "rate": 12,
        "pause_after": 0.46,
        "ctx": "语气紧凑有力、三句短排比层层递进加压，语速利落有节奏感，像在复盘残酷商战现场，句尾利落收住。",
    },
    "breath": {
        "rate": 4,
        "pause_after": 0.42,
        "ctx": "刚呼出一口气后语气略微放缓、诚恳松弛，像茶桌对面给老朋友推心置腹交底，句尾自然落下，不要播音腔上扬。",
    },
    "verdict": {
        "rate": 2,
        "pause_after": 0.0,
        "ctx": "低沉笃定、短促有力，短排比干脆利落，最后一句稳稳落锤，留出沉甸甸的分量感。",
    },
}


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        text=True,
    ).strip()
    return float(out)


def _db_to_lin(db: float) -> float:
    return 10.0 ** (db / 20.0)


def _build_bgm_envelope_filter(
    breath_windows: list[dict[str, Any]] | None = None,
    silence_drops: list[dict[str, Any]] | None = None,
) -> str | None:
    """构建 FFmpeg volume=eval=frame 动态包络滤镜：支持呼吸窗平滑抬升与判词前骤降静音。"""
    factors: list[str] = []

    for w in breath_windows or []:
        t0 = float(w["t0"])
        t1 = float(w["t1"])
        if t1 <= t0:
            continue
        lift_db = float(w.get("lift_db", 7.0))
        ramp_in = max(0.05, float(w.get("ramp_in", 0.18)))
        ramp_out = max(0.05, float(w.get("ramp_out", 0.30)))
        delta = _db_to_lin(lift_db) - 1.0
        env = f"min(clip((t-{t0:.3f})/{ramp_in:.3f}\\,0\\,1)\\,clip(({t1:.3f}-t)/{ramp_out:.3f}\\,0\\,1))"
        factors.append(f"(1+{delta:.4f}*{env})")

    for d in silence_drops or []:
        t0 = float(d["t0"])
        t1 = float(d["t1"])
        if t1 <= t0:
            continue
        fade_out = max(0.03, float(d.get("fade_out", 0.18)))
        fade_in = max(0.03, float(d.get("fade_in", 0.25)))
        drop_depth = min(0.999, 1.0 - _db_to_lin(float(d.get("drop_db", -40.0))))
        env = f"min(clip((t-{t0:.3f})/{fade_out:.3f}\\,0\\,1)\\,clip(({t1:.3f}-t)/{fade_in:.3f}\\,0\\,1))"
        factors.append(f"(1-{drop_depth:.4f}*{env})")

    if not factors:
        return None
    expr = "*".join(factors)
    return f"volume='{expr}':eval=frame"


def synth_laoyang_vo_segments(
    segments: list[dict[str, Any]],
    out_audio: Path,
    tts_env: Path | None = None,
) -> tuple[Path, list[dict[str, Any]]]:
    """按 D 版黄金节奏分段合成老杨口播并拼接为 -14 LUFS 标准化音频。"""
    if not segments:
        raise ValueError("segments 不能为空")
    env_file = tts_env or DEFAULT_TTS_ENV
    if env_file.exists() and not os.environ.get("LY_TTS_ENV"):
        os.environ["LY_TTS_ENV"] = str(env_file)

    key, spk, res = tts_volc.creds()
    out_audio = Path(out_audio)
    out_audio.parent.mkdir(parents=True, exist_ok=True)

    timeline: list[dict[str, Any]] = []
    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        seg_files: list[Path] = []
        fc_parts: list[str] = []
        concat_labels: list[str] = []
        cursor = 0.0

        for i, seg in enumerate(segments):
            style = str(seg.get("style") or "breath").strip().lower()
            preset = VOICE_PRESETS.get(style, VOICE_PRESETS["breath"])
            rate = int(seg["rate"]) if "rate" in seg else int(preset["rate"])
            ctx = str(seg.get("ctx") or preset["ctx"])
            pause = float(seg["pause_after"]) if "pause_after" in seg else float(preset["pause_after"])
            if i == len(segments) - 1 and "pause_after" not in seg:
                pause = 0.0

            sec_id = tts_volc.new_section()
            raw, _, _ = tts_volc.synth(
                seg["text"], key, spk, res,
                model=tts_volc.EXPRESSIVE, rate=rate, ctx=ctx, section=sec_id,
                fmt="mp3", sample_rate=24000,
            )
            sp = td_path / f"seg_{i:02d}.mp3"
            sp.write_bytes(raw)
            seg_files.append(sp)

            d = probe_duration(sp)
            timeline.append({
                "index": i,
                "style": style,
                "t0": round(cursor, 3),
                "t1": round(cursor + d, 3),
                "pause_after": pause,
                "rate": rate,
            })
            cursor += d + pause

            pad_part = f",apad=pad_dur={pause:.2f}" if pause > 0.005 else ""
            fc_parts.append(
                f"[{i}:a]aresample=48000,silenceremove=start_periods=1:start_threshold=-38dB:start_silence=0.02{pad_part}[a{i}]"
            )
            concat_labels.append(f"[a{i}]")

        inputs: list[str] = []
        for sp in seg_files:
            inputs += ["-i", str(sp)]
        fc = ";".join(fc_parts) + f";{''.join(concat_labels)}concat=n={len(seg_files)}:v=0:a=1,loudnorm=I=-14:TP=-1.5:LRA=9[out]"
        codec = ["-c:a", "pcm_s16le"] if out_audio.suffix.lower() == ".wav" else ["-b:a", "192k"]
        subprocess.run(
            [FFMPEG, "-y", "-v", "error", *inputs, "-filter_complex", fc, "-map", "[out]", "-ar", "48000", "-ac", "2", *codec, str(out_audio)],
            check=True,
        )

    return out_audio, timeline


def mix_track8_audio(
    vo_path: Path,
    out_path: Path,
    track_mode: str = "8A",
    beats: list[dict[str, Any]] | None = None,
    sfx_cues: list[dict[str, Any]] | None = None,
    bgm_path: Path | None = None,
    bgm_base_db: float = -13.5,
    bgm_max_gain_db: float = -12.0,
    bgm_acts: list[dict[str, Any]] | None = None,
    breath_windows: list[dict[str, Any]] | None = None,
    silence_drops: list[dict[str, Any]] | None = None,
    eq_duck_vo_mid: bool = True,
    sc_release_ms: int = 650,
    tail_pad_sec: float = 0.0,
    auto_breath_riser: bool = True,
) -> dict[str, Any]:
    """Track 8 OS 动态混音引擎（v1.3 防 BGM 压人声硬锁版）。"""
    vo_path = Path(vo_path)
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    vo_dur = probe_duration(vo_path)
    tail_pad = max(0.0, float(tail_pad_sec))
    total_dur = vo_dur + max(0.5, tail_pad)

    resolved_acts: list[dict[str, Any]] = []
    bgm_ids: list[str] = []
    if bgm_acts:
        for act in bgm_acts:
            ap = Path(act["path"])
            if not ap.exists():
                continue
            t0 = max(0.0, float(act.get("t0", 0.0)))
            t1 = float(act.get("t1", total_dur))
            if t1 <= t0:
                continue
            fade_in_v = max(0.05, float(act.get("fade_in", 1.5)))
            fade_out_v = max(0.05, float(act.get("fade_out", 1.8)))
            for bw in (breath_windows or []):
                bw_t0 = float(bw.get("t0", -999))
                if abs(t0 - bw_t0) <= 0.6 and t0 >= 1.2:
                    t0 = max(0.0, bw_t0 - 1.2)
                    fade_in_v = min(fade_in_v, 0.9)
                    if resolved_acts:
                        resolved_acts[-1]["t1"] = max(resolved_acts[-1]["t1"], bw_t0 + 0.8)
            raw_gain = float(act.get("gain_db", bgm_base_db))
            safe_gain = min(raw_gain, float(bgm_max_gain_db))
            resolved_acts.append({
                "path": ap,
                "t0": t0,
                "t1": max(t1, total_dur) if act is bgm_acts[-1] else t1,
                "fade_in": fade_in_v,
                "fade_out": fade_out_v,
                "gain_db": safe_gain,
            })
            bgm_ids.append(ap.stem)
    else:
        chosen_bgm = bgm_path
        if chosen_bgm is None:
            hits = match_bgm(track_mode=track_mode, top_k=1)
            if hits:
                chosen_bgm = Path(hits[0]["abs_path"])
                bgm_ids.append(hits[0]["id"])
        elif Path(chosen_bgm).exists():
            bgm_ids.append(Path(chosen_bgm).stem)
        if chosen_bgm and Path(chosen_bgm).exists():
            resolved_acts.append({
                "path": Path(chosen_bgm),
                "t0": 0.0,
                "t1": total_dur,
                "fade_in": 1.0,
                "fade_out": 1.2,
                "gain_db": min(float(bgm_base_db), float(bgm_max_gain_db)),
            })

    cues = list(sfx_cues) if sfx_cues is not None else (resolve_sfx_for_track8(beats or [], track_mode=track_mode) if beats else [])
    if auto_breath_riser and breath_windows:
        riser_p = Path("/Users/yangfan/laoyang-render/Audio_Asset_Library/01_悬念_Suspense/riser.wav")
        if riser_p.exists():
            for bw in breath_windows:
                bw_t0 = float(bw.get("t0", 0.0))
                if bw_t0 > 0.5:
                    cues.append({"t": max(0.0, bw_t0 - 0.35), "abs_path": str(riser_p), "id": "auto_breath_riser", "emotion": "suspense", "gain_db": -12.0})

    inputs = ["-i", str(vo_path)]
    vo_pad_filter = f",apad=pad_dur={tail_pad:.3f}" if tail_pad > 0.05 else ""
    fc: list[str] = [f"[0:a]aresample=48000{vo_pad_filter},asplit=2[vo_main][vo_sc]"]
    mix_labels = ["[vo_main]"]
    next_idx = 1

    if resolved_acts:
        act_labels: list[str] = []
        for idx, act in enumerate(resolved_acts):
            act_dur = act["t1"] - act["t0"]
            fade_out_st = max(0.0, act_dur - act["fade_out"])
            delay_ms = int(round(act["t0"] * 1000))
            inputs += ["-stream_loop", "-1", "-i", str(act["path"])]
            delay_filter = f",adelay={delay_ms}|{delay_ms}" if delay_ms > 0 else ""
            fc.append(
                f"[{next_idx}:a]aresample=48000,atrim=0:{act_dur:.3f},asetpts=PTS-STARTPTS,"
                f"afade=t=in:st=0:d={act['fade_in']:.3f},"
                f"afade=t=out:st={fade_out_st:.3f}:d={act['fade_out']:.3f},"
                f"volume={act['gain_db']:.1f}dB{delay_filter}[bgm_act_{idx}]"
            )
            act_labels.append(f"[bgm_act_{idx}]")
            next_idx += 1

        if len(act_labels) == 1:
            bgm_bus = act_labels[0]
        else:
            fc.append(f"{''.join(act_labels)}amix=inputs={len(act_labels)}:duration=longest:normalize=0[bgm_merged]")
            bgm_bus = "[bgm_merged]"

        if eq_duck_vo_mid:
            fc.append(f"{bgm_bus}highpass=f=85,equalizer=f=900:t=q:w=1.2:g=-2.5,equalizer=f=2200:t=q:w=1.4:g=-4.5[bgm_eq]")
            bgm_bus = "[bgm_eq]"

        fc.append(
            f"{bgm_bus}[vo_sc]sidechaincompress=threshold=0.04:ratio=3.5:attack=15:release={int(sc_release_ms)}:makeup=1[bgm_sc]"
        )
        bgm_final = "[bgm_sc]"

        env_filter = _build_bgm_envelope_filter(breath_windows=breath_windows, silence_drops=silence_drops)
        if env_filter:
            fc.append(f"{bgm_final}{env_filter}[bgm_ducked]")
            bgm_final = "[bgm_ducked]"

        mix_labels.append(bgm_final)
    else:
        fc.append("[vo_sc]anullsink")

    applied_cues = []
    for c in cues:
        sp = Path(c["abs_path"])
        if not sp.exists():
            continue
        t_ms = max(0, int(round(float(c.get("t", 0.0)) * 1000)))
        gain_db = float(c.get("gain_db", -6.5))
        inputs += ["-i", str(sp)]
        fc.append(f"[{next_idx}:a]aresample=48000,volume={gain_db:.1f}dB,adelay={t_ms}|{t_ms}[sfx_{next_idx}]")
        mix_labels.append(f"[sfx_{next_idx}]")
        applied_cues.append({"t": c.get("t", 0.0), "id": c.get("id", sp.stem), "emotion": c.get("emotion", ""), "gain_db": gain_db})
        next_idx += 1

    fc.append(
        f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0,"
        "alimiter=limit=0.84:attack=3:release=40:level=false[final]"
    )
    codec = ["-c:a", "pcm_s16le"] if out_path.suffix.lower() == ".wav" else ["-b:a", "192k"]
    subprocess.run(
        [FFMPEG, "-y", "-v", "error", *inputs, "-filter_complex", ";".join(fc), "-map", "[final]", "-ar", "48000", "-ac", "2", *codec, str(out_path)],
        check=True,
    )
    return {
        "out_path": str(out_path),
        "duration": round(vo_dur, 3),
        "track_mode": track_mode,
        "bgm_id": bgm_ids[0] if len(bgm_ids) == 1 else (",".join(bgm_ids) if bgm_ids else "none"),
        "bgm_acts_count": len(resolved_acts),
        "eq_duck_vo_mid": eq_duck_vo_mid,
        "sc_release_ms": int(sc_release_ms),
        "breath_windows_count": len(breath_windows or []),
        "silence_drops_count": len(silence_drops or []),
        "sfx_count": len(applied_cues),
        "sfx_cues": applied_cues,
    }
