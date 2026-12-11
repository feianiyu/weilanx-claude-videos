#!/usr/bin/env python3
"""Dossier Track v1 · 纯 NumPy 48kHz 程序化音频合成引擎（dark-tension 铺底 + 档案事件音效 + 人声侧链闪避）
零外部 mp3 依赖、确定性 seed、母带前人声高于铺底 12–18 dB、break 段自动留白。"""
from __future__ import annotations

import math
import numpy as np

SR_DEFAULT = 48000

DOSSIER_SFX_KINDS = (
    "sub_drop",
    "rumble",
    "ruler_tick",
    "curve_draw",
    "doc_slide",
    "camera_push",
    # Cine-Brief 3D 微观 Foley 音效
    "grain_gather",
    "metal_slash",
    "mech_lift",
    "bar_step",
    "glass_ping",
)

CINE3D_FOLEY_KINDS = (
    "grain_gather",
    "metal_slash",
    "mech_lift",
    "bar_step",
    "glass_ping",
)

# 11 种 Dossier 视觉原语 + 6 种 Cine-Brief 3D 原语对应的默认音乐段落角色
CARD_TO_SECTION = {
    "dossier_cover": "intro",
    "dossier_doc": "verse",
    "dossier_ruler": "build",
    "dossier_profile": "bridge",
    "dossier_footage": "chorus",
    "dossier_ledger": "break",
    "dossier_close": "outro",
    "dossier_sankey": "build",
    "dossier_tilemap": "bridge",
    "dossier_iceberg": "chorus",
    "dossier_actors": "bridge",
    # Cine-Brief 3D 原语段落映射
    "cine3d_swiss_hook": "intro",
    "cine3d_explode": "build",
    "cine3d_glass_bars": "chorus",
    "cine3d_evidence_bay": "verse",
    "cine3d_orbit_nodes": "bridge",
    "cine3d_finale": "outro",
}

DOSSIER_AUDIO_STYLES = (
    "dark-tension",
    "analytical-pulse",
    "stealth-radar",
    "cinematic-drift",
    "editorial-minimal",
)

# 5 套程序化音色风格参数配置
_STYLE_SPECS = {
    "dark-tension": {
        "bpm": 68.0,
        "roots_hz": [36.71, 58.27, 49.00, 55.00],  # D1, Bb1, G1, A1
        "pitch_drop": 0.14,
        "pitch_drop_rate": 26.0,
        "pulse_decay": (4.2, 8.5),
        "pulse_harm2": 0.18,
        "pulse_gain": 0.34,
        "chords_midi": [
            [50, 57, 62, 65],  # Dm
            [46, 53, 57, 62],  # Bbmaj7
            [43, 50, 55, 58],  # Gm
            [45, 52, 57, 62],  # Asus4
        ],
        "chord_dur": 8.0,
        "xfade": 2.4,
        "octave_shift": -12,
        "detunes": ((-0.16, 0.34), (0.0, 0.44), (0.15, 0.34)),
        "drone_hz": (73.42, 110.0),
        "drone_gain": 0.09,
        "pad_lp": 620.0,
        "pad_gain": 0.085,
        "air_band": (320.0, 1250.0),
        "air_gain": 0.045,
        "tick_hz": (1450.0, 1450.0),
        "tick_decay": 160.0,
        "tick_gain": (0.028, 0.015),
        "tick_sections": ("build", "chorus"),
        "radar_ping": False,
    },
    "analytical-pulse": {
        "bpm": 84.0,
        "roots_hz": [65.41, 51.91, 43.65, 49.00],  # C2, Ab1, F1, G1
        "pitch_drop": 0.06,
        "pitch_drop_rate": 42.0,
        "pulse_decay": (6.8, 12.0),
        "pulse_harm2": 0.24,
        "pulse_gain": 0.28,
        "chords_midi": [
            [48, 55, 60, 62],  # Cm9
            [44, 51, 55, 60],  # Abmaj7
            [41, 48, 53, 55],  # Fm9
            [43, 50, 55, 60],  # Gsus4
        ],
        "chord_dur": 6.5,
        "xfade": 2.0,
        "octave_shift": -12,
        "detunes": ((-0.09, 0.32), (0.0, 0.48), (0.09, 0.32)),
        "drone_hz": (65.41, 98.00),
        "drone_gain": 0.065,
        "pad_lp": 740.0,
        "pad_gain": 0.075,
        "air_band": (420.0, 1500.0),
        "air_gain": 0.032,
        "tick_hz": (2100.0, 1580.0),
        "tick_decay": 240.0,
        "tick_gain": (0.042, 0.022),
        "tick_sections": ("verse", "build", "bridge", "chorus"),
        "radar_ping": False,
    },
    "stealth-radar": {
        "bpm": 96.0,
        "roots_hz": [41.20, 65.41, 55.00, 61.74],  # E1, C2, A1, B1
        "pitch_drop": 0.09,
        "pitch_drop_rate": 52.0,
        "pulse_decay": (9.0, 15.0),
        "pulse_harm2": 0.32,
        "pulse_gain": 0.30,
        "chords_midi": [
            [52, 59, 64, 66],  # Em9
            [48, 55, 59, 64],  # Cmaj7
            [45, 52, 57, 59],  # Am9
            [47, 54, 59, 62],  # Bm7
        ],
        "chord_dur": 6.0,
        "xfade": 1.8,
        "octave_shift": -12,
        "detunes": ((-0.12, 0.30), (0.0, 0.46), (0.12, 0.30)),
        "drone_hz": (82.41, 123.47),
        "drone_gain": 0.075,
        "pad_lp": 820.0,
        "pad_gain": 0.070,
        "air_band": (500.0, 1750.0),
        "air_gain": 0.038,
        "tick_hz": (2650.0, 1920.0),
        "tick_decay": 290.0,
        "tick_gain": (0.044, 0.024),
        "tick_sections": ("intro", "verse", "build", "bridge", "chorus"),
        "radar_ping": True,
    },
    "cinematic-drift": {
        "bpm": 56.0,
        "roots_hz": [55.00, 43.65, 36.71, 41.20],  # A1, F1, D1, E1
        "pitch_drop": 0.05,
        "pitch_drop_rate": 16.0,
        "pulse_decay": (2.6, 5.4),
        "pulse_harm2": 0.14,
        "pulse_gain": 0.24,
        "chords_midi": [
            [57, 60, 64, 67],  # Am7
            [53, 57, 60, 64],  # Fmaj7
            [50, 53, 57, 60],  # Dm7
            [52, 57, 59, 64],  # Esus4
        ],
        "chord_dur": 10.0,
        "xfade": 3.4,
        "octave_shift": -12,
        "detunes": ((-0.26, 0.28), (-0.09, 0.34), (0.0, 0.42), (0.10, 0.34), (0.25, 0.28)),
        "drone_hz": (55.00, 82.41),
        "drone_gain": 0.11,
        "pad_lp": 540.0,
        "pad_gain": 0.092,
        "air_band": (220.0, 920.0),
        "air_gain": 0.050,
        "tick_hz": (1120.0, 880.0),
        "tick_decay": 120.0,
        "tick_gain": (0.018, 0.010),
        "tick_sections": ("build", "chorus"),
        "radar_ping": False,
    },
    "editorial-minimal": {
        "bpm": 72.0,
        "roots_hz": [87.31, 73.42, 58.27, 65.41],  # F2, D2, Bb1, C2
        "pitch_drop": 0.03,
        "pitch_drop_rate": 32.0,
        "pulse_decay": (5.5, 9.5),
        "pulse_harm2": 0.10,
        "pulse_gain": 0.20,
        "chords_midi": [
            [53, 57, 60, 64],  # Fmaj7
            [50, 57, 60, 64],  # Dm9
            [46, 53, 57, 62],  # Bbmaj7
            [48, 55, 60, 62],  # Cadd9
        ],
        "chord_dur": 9.0,
        "xfade": 2.8,
        "octave_shift": -12,
        "detunes": ((-0.06, 0.30), (0.0, 0.52), (0.06, 0.30)),
        "drone_hz": (87.31, 130.81),
        "drone_gain": 0.045,
        "pad_lp": 680.0,
        "pad_gain": 0.072,
        "air_band": (380.0, 1150.0),
        "air_gain": 0.022,
        "tick_hz": (1320.0, 990.0),
        "tick_decay": 210.0,
        "tick_gain": (0.026, 0.014),
        "tick_sections": ("verse", "build", "chorus"),
        "radar_ping": False,
    },
}

# 各段落的能量/配器参数：(整体增益, 低频脉冲强度, 和声铺底强度, 微粒张力纹理强度, 脉冲倍速)
SECTION_PROFILES = {
    "intro":  (0.68, 0.55, 0.72, 0.25, 1.0),
    "verse":  (0.76, 0.72, 0.78, 0.35, 1.0),
    "build":  (0.92, 0.92, 0.85, 0.62, 2.0),
    "bridge": (0.84, 0.60, 0.95, 0.45, 1.0),
    "chorus": (1.00, 1.00, 0.92, 0.75, 2.0),
    "break":  (0.08, 0.00, 0.14, 0.00, 1.0),  # 统计数字幕主动大幅衰减留白
    "outro":  (0.62, 0.42, 0.70, 0.18, 1.0),
}


def parse_sections(sections, dur: float) -> list[tuple[float, str]]:
    """标准化 sections 为 [(start_sec, name), ...]，支持字符串/列表/None。"""
    if not sections:
        names = ["intro", "verse", "build", "bridge", "chorus", "break", "outro"]
        return [(round(dur * i / len(names), 3), n) for i, n in enumerate(names)]
    out: list[tuple[float, str]] = []
    if isinstance(sections, str):
        for part in sections.split(","):
            part = part.strip()
            if not part or ":" not in part:
                continue
            t_str, name = part.split(":", 1)
            out.append((max(0.0, float(t_str.strip())), name.strip().lower()))
    else:
        for item in sections:
            if isinstance(item, dict):
                t_val = float(item.get("t", item.get("start", 0.0)))
                name = str(item.get("name", item.get("section", "verse"))).strip().lower()
                out.append((max(0.0, t_val), name))
            elif isinstance(item, (list, tuple)) and len(item) >= 2:
                out.append((max(0.0, float(item[0])), str(item[1]).strip().lower()))
    out.sort(key=lambda x: x[0])
    if not out:
        return [(0.0, "intro")]
    if out[0][0] > 0.0:
        out.insert(0, (0.0, "intro"))
    return out


def build_sections_from_cards(cards: list[dict], dur: float) -> list[tuple[float, str]]:
    """根据 dossier_* 卡片时间轴自动推导音乐段落表。"""
    if not cards:
        return parse_sections(None, dur)
    secs: list[tuple[float, str]] = []
    for i, c in enumerate(cards):
        t0 = 0.0 if i == 0 else max(0.0, float(c.get("t0", 0.0)))
        ctype = str(c.get("type", ""))
        name = CARD_TO_SECTION.get(ctype, "verse")
        if secs and abs(t0 - secs[-1][0]) < 0.05:
            secs[-1] = (t0, name)
        else:
            secs.append((t0, name))
    return secs


def _one_pole_lowpass(x: np.ndarray, cutoff_hz: float, sr: int) -> np.ndarray:
    """FFT 平滑低通滤波（纯 NumPy、零相位漂移、快速）。"""
    n = len(x)
    if n == 0:
        return x.astype(np.float32)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    # 二阶巴特沃斯幅频响应，柔和无振铃
    h = 1.0 / np.sqrt(1.0 + (freqs / max(10.0, float(cutoff_hz))) ** 4)
    y = np.fft.irfft(np.fft.rfft(x.astype(np.float64)) * h, n=n)
    return y.astype(np.float64)


def _bandpass_fft(x: np.ndarray, lo_hz: float, hi_hz: float, sr: int) -> np.ndarray:
    """FFT 平滑带通滤波。"""
    n = len(x)
    if n == 0:
        return x.astype(np.float64)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    hp = 1.0 / np.sqrt(1.0 + (max(10.0, float(lo_hz)) / np.maximum(freqs, 1e-6)) ** 4)
    hp[0] = 0.0
    lp = 1.0 / np.sqrt(1.0 + (freqs / max(lo_hz + 10.0, float(hi_hz))) ** 4)
    return np.fft.irfft(np.fft.rfft(x.astype(np.float64)) * (hp * lp), n=n)


def _mid_carve_fft(x: np.ndarray, sr: int, depth_db: float = 4.5, f0: float = 2500.0, width_oct: float = 1.3) -> np.ndarray:
    """在 1.5–4 kHz 人声清晰度频段做轻度让位（carve），避免铺底遮蔽口播辅音。"""
    n = len(x)
    if n == 0 or depth_db <= 0.0:
        return x.astype(np.float64)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    log_dist = np.log2(np.maximum(freqs, 20.0) / f0)
    bell = np.exp(-0.5 * (log_dist / max(0.2, width_oct * 0.5)) ** 2)
    gain = 10.0 ** (-depth_db * bell / 20.0)
    return np.fft.irfft(np.fft.rfft(x.astype(np.float64)) * gain, n=n)


def _boxcar_smooth(x: np.ndarray, win: int) -> np.ndarray:
    """O(N) 滑动平均（基于 cumsum），支持百万级采样毫秒完成。"""
    n = len(x)
    if win <= 1 or n == 0:
        return x.copy()
    win = min(win, n)
    pad_l = win // 2
    pad_r = win - 1 - pad_l
    padded = np.pad(x.astype(np.float64), (pad_l, pad_r), mode="edge")
    cs = np.empty(len(padded) + 1, dtype=np.float64)
    cs[0] = 0.0
    np.cumsum(padded, out=cs[1:])
    return (cs[win:] - cs[:-win]) / float(win)


def _smooth_step_envelope(n: int, sr: int, segments: list[tuple[float, float]], fade_sec: float = 0.65) -> np.ndarray:
    """将分段常量目标值平滑插值为无咔哒声包络（O(N) 两遍滑动平均 ≈ 三角平滑窗）。"""
    env = np.zeros(n, dtype=np.float64)
    for idx, (t0, val) in enumerate(segments):
        i0 = max(0, min(n, int(round(t0 * sr))))
        i1 = n if idx + 1 >= len(segments) else max(0, min(n, int(round(segments[idx + 1][0] * sr))))
        if i1 > i0:
            env[i0:i1] = val
    win = max(1, int(round(fade_sec * sr * 0.55)))
    if win > 1 and n > 2:
        env = _boxcar_smooth(_boxcar_smooth(env, win), win)
    return env


def compose_dossier_bed(
    dur: float,
    sections=None,
    style: str = "dark-tension",
    sr: int = SR_DEFAULT,
    seed: int = 1,
) -> np.ndarray:
    """合成 Dossier Track v2 五套差异化程序化铺底：
    支持 style: dark-tension / analytical-pulse / stealth-radar / cinematic-drift / editorial-minimal。
    全部遵循 break 段（dossier_ledger）大幅衰减留白、零 NaN/零削波、确定性 seed。
    返回 1D float32 数组，长度 int(round(dur * sr))。
    """
    style_key = str(style or "dark-tension").strip().lower().replace("_", "-")
    spec = _STYLE_SPECS.get(style_key, _STYLE_SPECS["dark-tension"])

    dur = max(0.5, float(dur))
    n = int(round(dur * sr))
    rng = np.random.default_rng(int(seed))
    tt = np.arange(n, dtype=np.float64) / sr
    secs = parse_sections(sections, dur)

    # 1. 构建平滑段落控制包络
    g_segs, p_segs, h_segs, tx_segs = [], [], [], []
    for t0, name in secs:
        prof = SECTION_PROFILES.get(name, SECTION_PROFILES["verse"])
        g_segs.append((t0, prof[0]))
        p_segs.append((t0, prof[1]))
        h_segs.append((t0, prof[2]))
        tx_segs.append((t0, prof[3]))

    env_master = _smooth_step_envelope(n, sr, g_segs, fade_sec=0.70)
    env_pulse = _smooth_step_envelope(n, sr, p_segs, fade_sec=0.55)
    env_pad = _smooth_step_envelope(n, sr, h_segs, fade_sec=0.80)
    env_tex = _smooth_step_envelope(n, sr, tx_segs, fade_sec=0.60)

    # 2. 低频脉冲层
    bpm = float(spec["bpm"])
    beat = 60.0 / bpm
    roots_hz = spec["roots_hz"]
    pulse = np.zeros(n, dtype=np.float64)

    def _section_at(t_sec: float) -> str:
        cur = secs[0][1]
        for st, nm in secs:
            if t_sec >= st - 1e-6:
                cur = nm
            else:
                break
        return cur

    half_beat = beat * 0.5
    n_steps = int(math.ceil(dur / half_beat)) + 1
    p_drop = float(spec["pitch_drop"])
    p_rate = float(spec["pitch_drop_rate"])
    dec_main, dec_sub = spec["pulse_decay"]
    harm2 = float(spec["pulse_harm2"])
    p_gain = float(spec["pulse_gain"])

    for step in range(n_steps):
        t0 = step * half_beat
        if t0 >= dur:
            break
        sname = _section_at(t0)
        mult = SECTION_PROFILES.get(sname, SECTION_PROFILES["verse"])[4]
        is_main = (step % 2 == 0)
        if not is_main and mult < 1.5 and style_key != "stealth-radar":
            continue
        a0 = int(round(t0 * sr))
        seg_len = min(n - a0, int(round(beat * 0.92 * sr)))
        if seg_len <= 0:
            break
        tl = np.arange(seg_len, dtype=np.float64) / sr
        bar_idx = int(t0 // (beat * 8.0)) % len(roots_hz)
        f0 = roots_hz[bar_idx]
        f_inst = f0 * (1.0 + p_drop * np.exp(-tl * p_rate))
        ph = 2.0 * np.pi * np.cumsum(f_inst) / sr
        accent = 1.0 if (step % 8 == 0) else (0.72 if is_main else 0.34)
        env = (1.0 - np.exp(-tl * 95.0)) * np.exp(-tl * (dec_main if is_main else dec_sub)) * accent
        wave_p = np.sin(ph) * (1.0 - harm2) + np.sin(2.0 * ph) * harm2
        pulse[a0:a0 + seg_len] += wave_p * env * p_gain

    # 3. 和声铺底层（各风格独立调性/和弦进程/失谐层数/低通截止）
    chords_midi = spec["chords_midi"]
    chord_dur = float(spec["chord_dur"])
    xfade = float(spec["xfade"])
    oct_shift = int(spec["octave_shift"])
    detunes = spec["detunes"]
    pad_gain = float(spec["pad_gain"])

    pad = np.zeros(n, dtype=np.float64)
    n_chords = int(math.ceil(dur / chord_dur)) + 1
    lfo_rate = 0.08 if style_key == "cinematic-drift" else 0.11
    for ci in range(n_chords):
        t0 = ci * chord_dur
        a0 = int(round(t0 * sr))
        a1 = min(n, int(round((t0 + chord_dur + xfade) * sr)))
        if a0 >= n:
            break
        tl = np.arange(a1 - a0, dtype=np.float64) / sr
        env_c = np.clip(tl / xfade, 0.0, 1.0) * np.clip((chord_dur + xfade - tl) / xfade, 0.0, 1.0)
        lfo = 0.88 + 0.12 * np.sin(2.0 * np.pi * lfo_rate * tl + ci * 1.1)
        for m in chords_midi[ci % len(chords_midi)]:
            freq = 440.0 * (2.0 ** ((m - 69 + oct_shift) / 12.0))
            ph0 = rng.uniform(0.0, 2.0 * np.pi)
            for det, amp in detunes:
                pad[a0:a1] += np.sin(2.0 * np.pi * (freq + det) * tl + ph0) * env_c * lfo * amp * pad_gain
    df1, df2 = spec["drone_hz"]
    drone = (np.sin(2.0 * np.pi * df1 * tt + 0.4) * 0.58 + np.sin(2.0 * np.pi * df2 * tt + 1.2) * 0.28) * float(spec["drone_gain"])
    pad = _one_pole_lowpass(pad + drone, cutoff_hz=float(spec["pad_lp"]), sr=sr)

    # 4. 风格化微粒纹理与时钟/雷达律动
    raw_noise = rng.standard_normal(n)
    lo_air, hi_air = spec["air_band"]
    air = _bandpass_fft(raw_noise, lo_hz=lo_air, hi_hz=hi_air, sr=sr)
    air_mod = 0.65 + 0.35 * np.sin(2.0 * np.pi * 0.19 * tt + rng.uniform(0, 6.28))
    tex = air * air_mod * float(spec["air_gain"])

    tick_grid = np.zeros(n, dtype=np.float64)
    t_step = beat * 0.5
    tk_len = int(round(0.028 * sr))
    tk_t = np.arange(tk_len, dtype=np.float64) / sr
    tk_f1, tk_f2 = spec["tick_hz"]
    tk_dec = float(spec["tick_decay"])
    tk_g1, tk_g2 = spec["tick_gain"]
    tk_wave1 = np.sin(2.0 * np.pi * tk_f1 * tk_t) * np.exp(-tk_t * tk_dec) * (1.0 - np.exp(-tk_t * 950.0))
    tk_wave2 = np.sin(2.0 * np.pi * tk_f2 * tk_t) * np.exp(-tk_t * (tk_dec * 1.15)) * (1.0 - np.exp(-tk_t * 950.0))
    tick_secs = set(spec["tick_sections"])
    for k in range(int(dur / t_step)):
        t0 = k * t_step
        sn = _section_at(t0)
        if sn not in tick_secs:
            continue
        i0 = int(round(t0 * sr))
        i1 = min(n, i0 + tk_len)
        if k % 2 == 0:
            tick_grid[i0:i1] += tk_wave1[:i1 - i0] * tk_g1
        else:
            tick_grid[i0:i1] += tk_wave2[:i1 - i0] * tk_g2

    # stealth-radar 专属柔和雷达扫频脉冲（每 4 拍一次，避开 break）
    if spec.get("radar_ping"):
        ping_len = int(round(0.32 * sr))
        pt = np.arange(ping_len, dtype=np.float64) / sr
        ping_w = np.sin(2.0 * np.pi * (880.0 + 90.0 * np.exp(-pt * 14.0)) * pt) * np.exp(-pt * 11.0) * (1.0 - np.exp(-pt * 160.0))
        bar_sec = beat * 4.0
        for b in range(int(dur / bar_sec)):
            t0 = b * bar_sec + beat * 0.5
            if t0 >= dur or _section_at(t0) == "break":
                continue
            i0 = int(round(t0 * sr))
            i1 = min(n, i0 + ping_len)
            tick_grid[i0:i1] += ping_w[:i1 - i0] * 0.032

    tex = tex + tick_grid

    # 5. 汇总并施加全局淡入淡出
    out = (pulse * env_pulse + pad * env_pad + tex * env_tex) * env_master

    fi = min(n // 2, int(round(0.40 * sr)))
    fo = min(n // 2, int(round(2.00 * sr)))
    if fi > 1:
        out[:fi] *= np.linspace(0.0, 1.0, fi)
    if fo > 1:
        out[-fo:] *= np.linspace(1.0, 0.0, fo)

    out = np.nan_to_num(out, nan=0.0, posinf=0.0, neginf=0.0)
    peak = float(np.abs(out).max())
    if peak > 1e-6:
        out = out * (0.65 / peak)
    return out.astype(np.float32)


def compose_dark_tension_bed(dur: float, sections=None, sr: int = SR_DEFAULT, seed: int = 1) -> np.ndarray:
    """兼容 v1 签名：委托 compose_dossier_bed(..., style='dark-tension')。"""
    return compose_dossier_bed(dur=dur, sections=sections, style="dark-tension", sr=sr, seed=seed)


def synth_dossier_sfx(kind: str, sr: int = SR_DEFAULT, seed: int = 1, pitch: float | None = None) -> np.ndarray:
    """合成 Dossier Track / Cine-Brief 3D 专属事件音效，返回 1D float32 波形。
    支持：sub_drop / rumble / ruler_tick / curve_draw / doc_slide / camera_push
    以及 5 种微观 Foley：grain_gather / metal_slash / mech_lift / bar_step / glass_ping。
    """
    rng = np.random.default_rng(int(seed))
    kind = str(kind).strip().lower()
    foley_peak_db = None

    if kind == "sub_drop":
        dur = 1.25
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        f = 34.0 + 92.0 * np.exp(-tt * 7.5)
        ph = 2.0 * np.pi * np.cumsum(f) / sr
        attack = 1.0 - np.exp(-tt * 280.0)
        decay = np.exp(-tt * 3.1)
        body = (np.sin(ph) * 0.85 + np.sin(2.0 * ph) * 0.15) * attack * decay
        punch = _one_pole_lowpass(rng.standard_normal(n), 240.0, sr) * np.exp(-tt * 36.0) * 0.25
        y = body + punch

    elif kind == "rumble":
        dur = 2.60
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        nz = _bandpass_fft(rng.standard_normal(n), lo_hz=28.0, hi_hz=115.0, sr=sr)
        nz = nz / (float(np.abs(nz).max()) + 1e-9)
        sub = np.sin(2.0 * np.pi * (42.0 + 4.0 * np.sin(2.0 * np.pi * 1.8 * tt)) * tt) * 0.35
        env = np.clip(tt / 0.16, 0.0, 1.0) * np.clip((dur - tt) / 1.35, 0.0, 1.0) ** 1.4
        trem = 0.78 + 0.22 * np.sin(2.0 * np.pi * 6.5 * tt + 0.7)
        y = (nz * 0.72 + sub) * env * trem

    elif kind == "ruler_tick":
        dur = 0.045
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        env = (1.0 - np.exp(-tt * 2400.0)) * np.exp(-tt * 185.0)
        tone = np.sin(2.0 * np.pi * 2450.0 * tt) * 0.62 + np.sin(2.0 * np.pi * 4120.0 * tt) * 0.28
        click = rng.standard_normal(n) * np.exp(-tt * 380.0) * 0.25
        y = (tone + click) * env

    elif kind == "curve_draw":
        dur = 0.65
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        nz = _bandpass_fft(rng.standard_normal(n), lo_hz=320.0, hi_hz=1850.0, sr=sr)
        nz = nz / (float(np.abs(nz).max()) + 1e-9)
        sweep_f = 280.0 + 460.0 * (u ** 1.3)
        tone = np.sin(2.0 * np.pi * np.cumsum(sweep_f) / sr) * 0.24
        env = np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 1.6
        y = (nz * 0.65 + tone) * env

    elif kind == "doc_slide":
        dur = 0.34
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        paper = _bandpass_fft(rng.standard_normal(n), lo_hz=850.0, hi_hz=3400.0, sr=sr)
        paper = paper / (float(np.abs(paper).max()) + 1e-9)
        env_p = (1.0 - np.exp(-tt * 55.0)) * np.exp(-tt * 11.5)
        # 纸页到位后的轻微沉落低频
        settle_t = np.maximum(0.0, tt - 0.14)
        settle_on = (tt >= 0.14).astype(np.float64)
        settle = np.sin(2.0 * np.pi * 135.0 * settle_t) * np.exp(-settle_t * 32.0) * settle_on * 0.32
        y = paper * env_p * 0.72 + settle

    elif kind == "camera_push":
        dur = 0.56
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        whoosh = _bandpass_fft(rng.standard_normal(n), lo_hz=180.0, hi_hz=920.0, sr=sr)
        whoosh = whoosh / (float(np.abs(whoosh).max()) + 1e-9)
        env = (np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 2.0) * (0.7 + 0.3 * u)
        y = whoosh * env * 0.75

    elif kind == "grain_gather":
        # 0.48s 粒子高速聚拢沙砾微响（高通滤波噪声 + 轻柔高频上升包络）
        dur = 0.48
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        grit = _bandpass_fft(rng.standard_normal(n), lo_hz=2600.0, hi_hz=9200.0, sr=sr)
        grit = grit / (float(np.abs(grit).max()) + 1e-9)
        # 微颗粒密度调制（随聚拢加速）
        grain_mod = 0.62 + 0.38 * np.sin(2.0 * np.pi * (28.0 + 95.0 * (u ** 1.6)) * tt + rng.uniform(0, 6.28))
        shimmer_f = 1800.0 + 2400.0 * (u ** 2.0)
        shimmer = np.sin(2.0 * np.pi * np.cumsum(shimmer_f) / sr) * 0.16
        env = (u ** 1.55) * (1.0 - np.exp(-(1.0 - u) * 32.0)) * (1.0 - np.exp(-tt * 60.0))
        y = (grit * grain_mod * 0.82 + shimmer) * env
        foley_peak_db = -19.0

    elif kind == "metal_slash":
        # 0.28s 朱红斜线金属切割锐响（高频瞬态金属泛音 + 短促噪声扫频）
        dur = 0.28
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        nz = _bandpass_fft(rng.standard_normal(n), lo_hz=2200.0, hi_hz=11000.0, sr=sr)
        nz = nz / (float(np.abs(nz).max()) + 1e-9)
        nz_env = (1.0 - np.exp(-tt * 650.0)) * np.exp(-tt * 24.0)
        # 非谐金属泛音簇（刀锋掠过）
        f_sweep = 3100.0 * np.exp(-tt * 5.2) + 1950.0
        ph1 = 2.0 * np.pi * np.cumsum(f_sweep) / sr
        metal = (
            np.sin(ph1) * 0.48
            + np.sin(ph1 * 1.414) * 0.30
            + np.sin(ph1 * 2.18) * 0.18
        ) * (1.0 - np.exp(-tt * 1400.0)) * np.exp(-tt * 17.5)
        tail_fade = np.clip((dur - tt) / 0.03, 0.0, 1.0)
        y = (nz * nz_env * 0.62 + metal * 0.78) * tail_fade
        foley_peak_db = -18.5

    elif kind == "mech_lift":
        # 0.52s 3D 玻璃块液压阻尼升降声（低频 95->280Hz 阻尼滑音 + 轻微气流声）
        dur = 0.52
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        # 95 -> 280Hz 平滑阻尼上升
        glide_f = 95.0 + 185.0 * (1.0 - np.exp(-u * 3.8))
        ph = 2.0 * np.pi * np.cumsum(glide_f) / sr
        servo = (np.sin(ph) * 0.74 + np.sin(2.0 * ph) * 0.18) * (1.0 - np.exp(-tt * 42.0)) * np.exp(-tt * 3.4)
        air = _bandpass_fft(rng.standard_normal(n), lo_hz=420.0, hi_hz=2100.0, sr=sr)
        air = air / (float(np.abs(air).max()) + 1e-9)
        air_env = (np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 1.7) * 0.34
        # 末尾轻柔到位阻尼
        tail_fade = np.clip((dur - tt) / 0.045, 0.0, 1.0)
        y = (servo * 0.80 + air * air_env) * tail_fade
        foley_peak_db = -19.5

    elif kind == "bar_step":
        # 0.16s 立体柱阵递进轻鸣（可按 seed/pitch 微调的清脆玻璃木琴泛音）
        dur = 0.16
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        # 五声音阶步进比率，seed 递增时呈现清脆递进音阶
        scale_ratios = (1.0, 1.1225, 1.2599, 1.4983, 1.6818, 2.0)
        mul = float(pitch) if pitch is not None else scale_ratios[int(seed) % len(scale_ratios)]
        mul = float(np.clip(mul, 0.5, 2.5))
        f0 = 784.0 * mul
        env_main = (1.0 - np.exp(-tt * 1800.0)) * np.exp(-tt * 28.0)
        env_ov = (1.0 - np.exp(-tt * 2200.0)) * np.exp(-tt * 48.0)
        # 玻璃木琴泛音（基频 + 2.756 倍木琴泛音 + 2 倍清亮泛音）
        tone = (
            np.sin(2.0 * np.pi * f0 * tt) * 0.68 * env_main
            + np.sin(2.0 * np.pi * (f0 * 2.0) * tt) * 0.24 * env_ov
            + np.sin(2.0 * np.pi * (f0 * 2.756) * tt) * 0.14 * env_ov
        )
        mallet = _bandpass_fft(rng.standard_normal(n), lo_hz=1800.0, hi_hz=6200.0, sr=sr)
        mallet = mallet / (float(np.abs(mallet).max()) + 1e-9) * np.exp(-tt * 140.0) * 0.14
        tail_fade = np.clip((dur - tt) / 0.02, 0.0, 1.0)
        y = (tone + mallet) * tail_fade
        foley_peak_db = -20.5

    elif kind == "glass_ping":
        # 0.24s 玻璃面板轻鸣泛音（1320Hz + 2640Hz 衰减正弦）
        dur = 0.24
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        mul = float(np.clip(float(pitch), 0.5, 2.0)) if pitch is not None else 1.0
        f1 = 1320.0 * mul
        f2 = 2640.0 * mul
        atk = 1.0 - np.exp(-tt * 1600.0)
        s1 = np.sin(2.0 * np.pi * f1 * tt) * np.exp(-tt * 15.5) * 0.72
        s2 = np.sin(2.0 * np.pi * f2 * tt) * np.exp(-tt * 26.0) * 0.34
        s3 = np.sin(2.0 * np.pi * (f1 * 3.01) * tt) * np.exp(-tt * 42.0) * 0.08
        tail_fade = np.clip((dur - tt) / 0.025, 0.0, 1.0)
        y = (s1 + s2 + s3) * atk * tail_fade
        foley_peak_db = -20.0

    else:
        raise ValueError(f"Unknown dossier sfx kind: {kind!r}. Valid: {DOSSIER_SFX_KINDS}")

    y = np.nan_to_num(y, nan=0.0, posinf=0.0, neginf=0.0)
    pk = float(np.abs(y).max())
    if pk > 1e-6:
        target_pk = (10.0 ** (foley_peak_db / 20.0)) if foley_peak_db is not None else 0.85
        y = y * (target_pk / pk)
    return y.astype(np.float32)


def _windowed_rms_db(x: np.ndarray, mask: np.ndarray, sr: int) -> float:
    w = max(1, int(round(0.1 * sr)))
    n_win = len(x) // w
    if n_win == 0:
        return -90.0
    xs = x[:n_win * w].reshape(n_win, w)
    ms = mask[:n_win * w].reshape(n_win, w).mean(1) > 0.5
    if not np.any(ms):
        return float(20.0 * np.log10(np.sqrt(np.mean(xs ** 2)) + 1e-9))
    return float(20.0 * np.log10(np.sqrt(np.mean(xs[ms] ** 2)) + 1e-9))


def duck_and_mix_bed(
    bed: np.ndarray,
    vo: np.ndarray,
    speech_mask: np.ndarray,
    sr: int = SR_DEFAULT,
    depth_db: float = 12.0,
    target_gap_db: float = 15.0,
    carve_db: float = 4.0,
) -> tuple[np.ndarray, np.ndarray]:
    """将铺底做中频让位 + 侧链闪避并对齐至低于人声 target_gap_db（12–18 dB）。
    返回 (mixed, ducked_bed)，均为 1D float32 数组，长度与 vo 一致。
    """
    n = len(vo)
    if n == 0:
        return np.zeros(0, dtype=np.float32), np.zeros(0, dtype=np.float32)
    vo_f = np.asarray(vo, dtype=np.float64)
    bed_f = np.zeros(n, dtype=np.float64)
    m = min(n, len(bed))
    if m > 0:
        bed_f[:m] = np.asarray(bed[:m], dtype=np.float64)
    mask = np.asarray(speech_mask[:n], dtype=bool)
    if len(mask) < n:
        mask = np.pad(mask, (0, n - len(mask)), constant_values=False)

    if float(np.abs(bed_f).max()) <= 1e-7:
        return vo_f.astype(np.float32), np.zeros(n, dtype=np.float32)

    # 1. 中频 1.5–4kHz 轻度让位
    bed_carved = _mid_carve_fft(bed_f, sr=sr, depth_db=carve_db)

    # 2. 侧链闪避包络（人声出现时平滑下压 depth_db，停顿时平滑回升；O(N) 毫秒级）
    duck_lin = 10.0 ** (-abs(float(depth_db)) / 20.0)
    raw_gain = np.where(mask, duck_lin, 1.0).astype(np.float64)
    k_len = max(3, int(round(0.11 * sr)))
    if k_len < n:
        duck_env = _boxcar_smooth(_boxcar_smooth(raw_gain, k_len), k_len)
    else:
        duck_env = raw_gain

    bed_ducked = bed_carved * duck_env

    # 3. 按人声有效段 RMS 将闪避后的铺底精准校准至 vo_rms - target_gap_db
    if np.any(mask) and float(np.abs(vo_f).max()) > 1e-6:
        vo_db = _windowed_rms_db(vo_f, mask, sr)
        bed_db = _windowed_rms_db(bed_ducked, mask, sr)
        if bed_db > -80.0:
            gain_db = (vo_db - float(target_gap_db)) - bed_db
            gain = float(np.clip(10.0 ** (gain_db / 20.0), 0.01, 4.0))
        else:
            gain = 0.05
    else:
        gain = 0.08

    final_bed = np.nan_to_num(bed_ducked * gain, nan=0.0, posinf=0.0, neginf=0.0)
    # 防止停顿处未闪避部分削波
    bed_pk = float(np.abs(final_bed).max())
    if bed_pk > 0.85:
        final_bed *= 0.85 / bed_pk

    mixed = np.nan_to_num(vo_f + final_bed, nan=0.0, posinf=0.0, neginf=0.0)
    return mixed.astype(np.float32), final_bed.astype(np.float32)
