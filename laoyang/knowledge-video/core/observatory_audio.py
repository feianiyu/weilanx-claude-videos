#!/usr/bin/env python3
"""Observatory Track v1 · 48kHz 纯代码极地极简声景引擎（Polar Minimalist Ambient）
冰晶低频环境垫音 + 细腻粒子/光学脉冲微音效 + obs_ledger 关键数据幕静音留白 + 人声 12 dB 侧链闪避。
零外部 mp3 依赖、确定性 seed、零 NaN / 零削波。"""
from __future__ import annotations

import math
import numpy as np

SR_DEFAULT = 48000

OBSERVATORY_SFX_KINDS = (
    "particle_whoosh",
    "optical_ping",
    "data_tick",
    "polar_swell",
)

# 8 大原生光学镜头原语对应的音乐段落角色
CARD_TO_SECTION = {
    "obs_stream": "intro",
    "obs_curve": "build",
    "obs_array": "chorus",
    "obs_wireframe": "verse",
    "obs_split": "bridge",
    "obs_cascade": "build",
    "obs_ledger": "break",   # 关键数据幕主动静音留白
    "obs_close": "outro",
}

# 各段落的能量参数：(总增益, 极地低频脉冲, 冰晶和声垫音, 高频冰晶微光, 脉冲倍速)
SECTION_PROFILES = {
    "intro":  (0.76, 0.45, 0.80, 0.55, 1.0),
    "verse":  (0.72, 0.55, 0.78, 0.38, 1.0),
    "build":  (0.88, 0.80, 0.85, 0.62, 2.0),
    "bridge": (0.82, 0.50, 0.92, 0.48, 1.0),
    "chorus": (0.96, 0.88, 0.95, 0.78, 2.0),
    "break":  (0.05, 0.00, 0.10, 0.00, 1.0),   # obs_ledger 静音留白
    "outro":  (0.62, 0.25, 0.75, 0.42, 1.0),
}


def parse_sections(sections, dur: float) -> list[tuple[float, str]]:
    if not sections:
        names = ["intro", "verse", "build", "chorus", "break", "outro"]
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


def _lowpass_fft(x: np.ndarray, cutoff_hz: float, sr: int) -> np.ndarray:
    n = len(x)
    if n == 0:
        return x.astype(np.float64)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    h = 1.0 / np.sqrt(1.0 + (freqs / max(10.0, float(cutoff_hz))) ** 4)
    return np.fft.irfft(np.fft.rfft(x.astype(np.float64)) * h, n=n).astype(np.float64)


def _bandpass_fft(x: np.ndarray, lo_hz: float, hi_hz: float, sr: int) -> np.ndarray:
    n = len(x)
    if n == 0:
        return x.astype(np.float64)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    hp = 1.0 / np.sqrt(1.0 + (max(10.0, float(lo_hz)) / np.maximum(freqs, 1e-6)) ** 4)
    hp[0] = 0.0
    lp = 1.0 / np.sqrt(1.0 + (freqs / max(lo_hz + 10.0, float(hi_hz))) ** 4)
    return np.fft.irfft(np.fft.rfft(x.astype(np.float64)) * (hp * lp), n=n).astype(np.float64)


def _mid_carve_fft(x: np.ndarray, sr: int, depth_db: float = 4.5, f0: float = 2500.0, width_oct: float = 1.35) -> np.ndarray:
    n = len(x)
    if n == 0 or depth_db <= 0.0:
        return x.astype(np.float64)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    log_dist = np.log2(np.maximum(freqs, 20.0) / f0)
    bell = np.exp(-0.5 * (log_dist / max(0.2, width_oct * 0.5)) ** 2)
    gain = 10.0 ** (-depth_db * bell / 20.0)
    return np.fft.irfft(np.fft.rfft(x.astype(np.float64)) * gain, n=n).astype(np.float64)


def _boxcar_smooth(x: np.ndarray, win: int) -> np.ndarray:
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


def _smooth_step_envelope(n: int, sr: int, segments: list[tuple[float, float]], fade_sec: float = 0.72) -> np.ndarray:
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


def compose_observatory_bed(
    dur: float,
    sections=None,
    sr: int = SR_DEFAULT,
    seed: int = 1,
) -> np.ndarray:
    """合成极地极简光学氛围垫音：
    - 冰晶低频环境垫音（F#m9 -> Dmaj7 -> Bm9 -> C#sus4 缓慢演化）
    - 深冰亚低频呼吸脉冲（62 BPM）
    - 柔和切伦科夫冰晶高频泛音微光（避开人声中频区）
    - break 段（obs_ledger）自动大幅衰减留白
    """
    dur = max(0.5, float(dur))
    n = int(round(dur * sr))
    rng = np.random.default_rng(int(seed) + 709)
    tt = np.arange(n, dtype=np.float64) / sr
    secs = parse_sections(sections, dur)

    g_segs, p_segs, h_segs, sh_segs = [], [], [], []
    for t0, name in secs:
        prof = SECTION_PROFILES.get(name, SECTION_PROFILES["verse"])
        g_segs.append((t0, prof[0]))
        p_segs.append((t0, prof[1]))
        h_segs.append((t0, prof[2]))
        sh_segs.append((t0, prof[3]))

    env_master = _smooth_step_envelope(n, sr, g_segs, fade_sec=0.75)
    env_pulse = _smooth_step_envelope(n, sr, p_segs, fade_sec=0.55)
    env_pad = _smooth_step_envelope(n, sr, h_segs, fade_sec=0.90)
    env_shimmer = _smooth_step_envelope(n, sr, sh_segs, fade_sec=0.70)

    def _section_at(t_sec: float) -> str:
        cur = secs[0][1]
        for st, nm in secs:
            if t_sec >= st - 1e-6:
                cur = nm
            else:
                break
        return cur

    # 1. 深冰极简低频脉冲（62 BPM，柔和圆润、无攻击性鼓点）
    bpm = 62.0
    beat = 60.0 / bpm
    half_beat = beat * 0.5
    roots_hz = [46.25, 36.71, 61.74, 55.00]  # F#1, D1, B1, A1
    pulse = np.zeros(n, dtype=np.float64)
    n_steps = int(math.ceil(dur / half_beat)) + 1
    for step in range(n_steps):
        t0 = step * half_beat
        if t0 >= dur:
            break
        sname = _section_at(t0)
        mult = SECTION_PROFILES.get(sname, SECTION_PROFILES["verse"])[4]
        is_main = (step % 2 == 0)
        if not is_main and mult < 1.5:
            continue
        a0 = int(round(t0 * sr))
        seg_len = min(n - a0, int(round(beat * 0.95 * sr)))
        if seg_len <= 0:
            break
        tl = np.arange(seg_len, dtype=np.float64) / sr
        bar_idx = int(t0 // (beat * 8.0)) % len(roots_hz)
        f0 = roots_hz[bar_idx]
        f_inst = f0 * (1.0 + 0.04 * np.exp(-tl * 18.0))
        ph = 2.0 * np.pi * np.cumsum(f_inst) / sr
        accent = 1.0 if (step % 8 == 0) else (0.72 if is_main else 0.30)
        env = (1.0 - np.exp(-tl * 48.0)) * np.exp(-tl * (3.6 if is_main else 6.8)) * accent
        wave_p = np.sin(ph) * 0.88 + np.sin(2.0 * ph) * 0.12
        pulse[a0:a0 + seg_len] += wave_p * env * 0.28

    # 2. 冰晶低频和声垫音（极地通透开放和弦）
    chords_midi = [
        [54, 61, 64, 68],  # F#m9 (F#, C#, E, G#)
        [50, 57, 61, 66],  # Dmaj7 (D, A, C#, F#)
        [47, 54, 57, 61],  # Bm9 (B, F#, A, C#)
        [49, 56, 61, 66],  # C#sus4 (C#, G#, C#, F#)
    ]
    chord_dur = 9.0
    xfade = 3.2
    detunes = ((-0.14, 0.28), (0.0, 0.46), (0.13, 0.28))
    pad = np.zeros(n, dtype=np.float64)
    n_chords = int(math.ceil(dur / chord_dur)) + 1
    for ci in range(n_chords):
        t0 = ci * chord_dur
        a0 = int(round(t0 * sr))
        a1 = min(n, int(round((t0 + chord_dur + xfade) * sr)))
        if a0 >= n:
            break
        tl = np.arange(a1 - a0, dtype=np.float64) / sr
        env_c = np.clip(tl / xfade, 0.0, 1.0) * np.clip((chord_dur + xfade - tl) / xfade, 0.0, 1.0)
        lfo = 0.86 + 0.14 * np.sin(2.0 * np.pi * 0.075 * tl + ci * 1.3)
        for m in chords_midi[ci % len(chords_midi)]:
            freq = 440.0 * (2.0 ** ((m - 69 - 12) / 12.0))
            ph0 = rng.uniform(0.0, 2.0 * np.pi)
            for det, amp in detunes:
                pad[a0:a1] += np.sin(2.0 * np.pi * (freq + det) * tl + ph0) * env_c * lfo * amp * 0.088

    # 深渊冰层底鸣（F#1 + C#2 纯五度）
    drone = (
        np.sin(2.0 * np.pi * 46.25 * tt + 0.3) * 0.56
        + np.sin(2.0 * np.pi * 69.30 * tt + 1.1) * 0.30
    ) * 0.095
    pad = _lowpass_fft(pad + drone, cutoff_hz=580.0, sr=sr)

    # 3. 切伦科夫冰晶微光（轻柔极地气流 + 稀疏玻璃泛音脉冲）
    air = _bandpass_fft(rng.standard_normal(n), lo_hz=260.0, hi_hz=960.0, sr=sr)
    air_mod = 0.62 + 0.38 * np.sin(2.0 * np.pi * 0.14 * tt + 0.9)
    shimmer = air * air_mod * 0.028

    bell_notes_hz = [739.99, 880.00, 1108.73, 1318.51, 1479.98]  # F#5, A5, C#6, E6, F#6
    bell_step = beat * 2.0
    bell_len = int(round(1.15 * sr))
    bt = np.arange(bell_len, dtype=np.float64) / sr
    bell_env = (1.0 - np.exp(-bt * 55.0)) * np.exp(-bt * 3.4)
    for k in range(int(dur / bell_step)):
        t0 = k * bell_step + beat * 0.5
        if t0 >= dur:
            break
        sn = _section_at(t0)
        if sn == "break":
            continue
        i0 = int(round(t0 * sr))
        i1 = min(n, i0 + bell_len)
        bf = bell_notes_hz[(k * 3 + int(seed)) % len(bell_notes_hz)]
        bwave = (np.sin(2.0 * np.pi * bf * bt[:i1 - i0]) * 0.72 + np.sin(2.0 * np.pi * bf * 2.0 * bt[:i1 - i0]) * 0.18) * bell_env[:i1 - i0]
        shimmer[i0:i1] += bwave * 0.024

    out = (pulse * env_pulse + pad * env_pad + shimmer * env_shimmer) * env_master

    fi = min(n // 2, int(round(0.45 * sr)))
    fo = min(n // 2, int(round(2.20 * sr)))
    if fi > 1:
        out[:fi] *= np.linspace(0.0, 1.0, fi)
    if fo > 1:
        out[-fo:] *= np.linspace(1.0, 0.0, fo)

    out = np.nan_to_num(out, nan=0.0, posinf=0.0, neginf=0.0)
    peak = float(np.abs(out).max())
    if peak > 1e-6:
        out = out * (0.65 / peak)
    return out.astype(np.float32)


def synth_observatory_sfx(kind: str, sr: int = SR_DEFAULT, seed: int = 1) -> np.ndarray:
    """合成 Observatory Track 光学/粒子微音效：
    particle_whoosh / optical_ping / data_tick / polar_swell
    """
    rng = np.random.default_rng(int(seed) + 313)
    kind = str(kind).strip().lower()

    if kind == "particle_whoosh":
        dur = 0.72
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        nz = _bandpass_fft(rng.standard_normal(n), lo_hz=420.0, hi_hz=2600.0, sr=sr)
        nz = nz / (float(np.abs(nz).max()) + 1e-9)
        f_sw = 520.0 + 780.0 * (u ** 1.4)
        sh = np.sin(2.0 * np.pi * np.cumsum(f_sw) / sr) * 0.26
        env = np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 1.7
        y = (nz * 0.62 + sh) * env

    elif kind == "optical_ping":
        dur = 0.58
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        env = (1.0 - np.exp(-tt * 680.0)) * np.exp(-tt * 7.2)
        f0 = 1108.73  # C#6 切伦科夫清澈玻璃音
        tone = (
            np.sin(2.0 * np.pi * f0 * tt) * 0.68
            + np.sin(2.0 * np.pi * (f0 * 1.5) * tt) * 0.22
            + np.sin(2.0 * np.pi * (f0 * 0.5) * tt) * 0.20
        )
        y = tone * env

    elif kind == "data_tick":
        dur = 0.065
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        env = (1.0 - np.exp(-tt * 2200.0)) * np.exp(-tt * 145.0)
        tone = np.sin(2.0 * np.pi * 1760.0 * tt) * 0.65 + np.sin(2.0 * np.pi * 3520.0 * tt) * 0.24
        y = tone * env

    elif kind == "polar_swell":
        dur = 0.95
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        env = (np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 1.5)
        f_sub = 92.5 + 18.0 * u
        sub = np.sin(2.0 * np.pi * np.cumsum(f_sub) / sr) * 0.58
        over = np.sin(2.0 * np.pi * 277.18 * tt) * 0.22
        y = (sub + over) * env

    else:
        raise ValueError(f"Unknown observatory sfx kind: {kind!r}. Valid: {OBSERVATORY_SFX_KINDS}")

    y = np.nan_to_num(y, nan=0.0, posinf=0.0, neginf=0.0)
    pk = float(np.abs(y).max())
    if pk > 1e-6:
        y = y * (0.82 / pk)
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
    carve_db: float = 4.5,
) -> tuple[np.ndarray, np.ndarray]:
    """中频让位 + 12 dB 人声侧链闪避 + RMS 对齐，返回 (mixed, ducked_bed)。"""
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

    bed_carved = _mid_carve_fft(bed_f, sr=sr, depth_db=carve_db)
    duck_lin = 10.0 ** (-abs(float(depth_db)) / 20.0)
    raw_gain = np.where(mask, duck_lin, 1.0).astype(np.float64)
    k_len = max(3, int(round(0.11 * sr)))
    duck_env = _boxcar_smooth(_boxcar_smooth(raw_gain, k_len), k_len) if k_len < n else raw_gain
    bed_ducked = bed_carved * duck_env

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
    bed_pk = float(np.abs(final_bed).max())
    if bed_pk > 0.85:
        final_bed *= 0.85 / bed_pk

    mixed = np.nan_to_num(vo_f + final_bed, nan=0.0, posinf=0.0, neginf=0.0)
    return mixed.astype(np.float32), final_bed.astype(np.float32)
