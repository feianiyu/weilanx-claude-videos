#!/usr/bin/env python3
"""Collage Track v1 · 48kHz 纯代码纸艺拟音与轻原声/Lo-fi 声景引擎
翻纸/撕纸/贴胶带/记号笔/盖章/便签弹落事件拟音 + 轻快克制原声/Lo-fi 底乐 + collage_ledger 静音留白 + 人声 12 dB 闪避。
零外部 mp3 依赖、确定性 seed、零 NaN / 零削波。"""
from __future__ import annotations

import math
import numpy as np

SR_DEFAULT = 48000

COLLAGE_SFX_KINDS = (
    "paper_flip",
    "paper_tear",
    "tape_stick",
    "marker_stroke",
    "stamp_thump",
    "note_pop",
)

# 11 种 Collage 原语对应的默认音乐段落角色
CARD_TO_SECTION = {
    "collage_cover": "intro",
    "collage_clipping": "verse",
    "collage_steps": "build",
    "collage_split": "bridge",
    "collage_chart": "chorus",
    "collage_cutout": "verse",
    "collage_ledger": "break",   # 硬核账本矩阵主动静音留白
    "collage_close": "outro",
    "collage_sankey": "build",
    "collage_tilemap": "bridge",
    "collage_iceberg": "chorus",
}

COLLAGE_AUDIO_STYLES = (
    "newsprint-crisp",
    "kraft-warm",
    "charcoal-lofi",
    "cotton-acoustic",
)

# 4 套轻快克制原声 / Lo-fi 声景配置
_STYLE_SPECS = {
    "newsprint-crisp": {
        "bpm": 92.0,
        "roots_hz": [65.41, 73.42, 82.41, 73.42],  # C2, D2, E2, D2
        "chords_midi": [
            [60, 64, 67, 71],  # Cmaj7
            [62, 65, 69, 72],  # Dm7
            [64, 67, 71, 74],  # Em7
            [62, 67, 71, 74],  # G6/D
        ],
        "chord_dur": 5.2,
        "xfade": 1.4,
        "pad_lp": 980.0,
        "pad_gain": 0.068,
        "bass_gain": 0.24,
        "brush_gain": 0.032,
        "air_gain": 0.018,
    },
    "kraft-warm": {
        "bpm": 86.0,
        "roots_hz": [58.27, 65.41, 73.42, 65.41],  # Bb1, C2, D2, C2
        "chords_midi": [
            [58, 62, 65, 69],  # Bbmaj7
            [60, 64, 67, 70],  # C7
            [62, 65, 69, 72],  # Dm7
            [57, 60, 64, 67],  # Am7
        ],
        "chord_dur": 5.6,
        "xfade": 1.6,
        "pad_lp": 840.0,
        "pad_gain": 0.072,
        "bass_gain": 0.26,
        "brush_gain": 0.028,
        "air_gain": 0.022,
    },
    "charcoal-lofi": {
        "bpm": 78.0,
        "roots_hz": [55.00, 49.00, 43.65, 49.00],  # A1, G1, F1, G1
        "chords_midi": [
            [57, 60, 64, 67],  # Am7
            [55, 59, 62, 67],  # G6
            [53, 57, 60, 64],  # Fmaj7
            [52, 55, 59, 62],  # Em7
        ],
        "chord_dur": 6.2,
        "xfade": 1.8,
        "pad_lp": 720.0,
        "pad_gain": 0.078,
        "bass_gain": 0.28,
        "brush_gain": 0.024,
        "air_gain": 0.026,
    },
    "cotton-acoustic": {
        "bpm": 96.0,
        "roots_hz": [73.42, 61.74, 55.00, 65.41],  # D2, B1, A1, C2
        "chords_midi": [
            [62, 66, 69, 73],  # Dmaj7
            [59, 62, 66, 69],  # Bm7
            [57, 61, 64, 69],  # Aadd9
            [55, 59, 62, 66],  # Gmaj7
        ],
        "chord_dur": 5.0,
        "xfade": 1.3,
        "pad_lp": 1060.0,
        "pad_gain": 0.065,
        "bass_gain": 0.22,
        "brush_gain": 0.030,
        "air_gain": 0.016,
    },
}

# 各段落能量配置：(总增益, 拨弦低音强度, 暖和弦强度, 轻扫刷/纸沙沙律动强度, 节拍密度)
SECTION_PROFILES = {
    "intro":  (0.74, 0.58, 0.78, 0.35, 1.0),
    "verse":  (0.78, 0.72, 0.80, 0.45, 1.0),
    "build":  (0.90, 0.88, 0.86, 0.72, 2.0),
    "bridge": (0.82, 0.65, 0.92, 0.50, 1.0),
    "chorus": (0.96, 0.96, 0.90, 0.80, 2.0),
    "break":  (0.05, 0.00, 0.10, 0.00, 1.0),   # collage_ledger 静音留白
    "outro":  (0.64, 0.42, 0.74, 0.22, 1.0),
}


def parse_sections(sections, dur: float) -> list[tuple[float, str]]:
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


def _mid_carve_fft(x: np.ndarray, sr: int, depth_db: float = 4.5, f0: float = 2400.0, width_oct: float = 1.35) -> np.ndarray:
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


def _smooth_step_envelope(n: int, sr: int, segments: list[tuple[float, float]], fade_sec: float = 0.65) -> np.ndarray:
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


def compose_collage_bed(
    dur: float,
    sections=None,
    style: str = "newsprint-crisp",
    sr: int = SR_DEFAULT,
    seed: int = 1,
) -> np.ndarray:
    """合成 Collage Track v1 轻快克制原声/Lo-fi 编辑部底乐：
    - 温润拨弦原声低音（避开人声中频）
    - 柔和毛毡电钢 / Lo-fi 爵士七和弦垫音
    - 极轻纸张/黑胶空气底噪与扫刷律动
    - break 段（collage_ledger）大幅衰减留白
    """
    style_key = str(style or "newsprint-crisp").strip().lower().replace("_", "-")
    spec = _STYLE_SPECS.get(style_key, _STYLE_SPECS["newsprint-crisp"])

    dur = max(0.5, float(dur))
    n = int(round(dur * sr))
    rng = np.random.default_rng(int(seed) + 419)
    tt = np.arange(n, dtype=np.float64) / sr
    secs = parse_sections(sections, dur)

    g_segs, b_segs, p_segs, r_segs = [], [], [], []
    for t0, name in secs:
        prof = SECTION_PROFILES.get(name, SECTION_PROFILES["verse"])
        g_segs.append((t0, prof[0]))
        b_segs.append((t0, prof[1]))
        p_segs.append((t0, prof[2]))
        r_segs.append((t0, prof[3]))

    env_master = _smooth_step_envelope(n, sr, g_segs, fade_sec=0.68)
    env_bass = _smooth_step_envelope(n, sr, b_segs, fade_sec=0.50)
    env_pad = _smooth_step_envelope(n, sr, p_segs, fade_sec=0.80)
    env_rhythm = _smooth_step_envelope(n, sr, r_segs, fade_sec=0.55)

    def _section_at(t_sec: float) -> str:
        cur = secs[0][1]
        for st, nm in secs:
            if t_sec >= st - 1e-6:
                cur = nm
            else:
                break
        return cur

    # 1. 拨弦原声低音（Upright / Acoustic pluck）
    bpm = float(spec["bpm"])
    beat = 60.0 / bpm
    half_beat = beat * 0.5
    roots_hz = spec["roots_hz"]
    bass = np.zeros(n, dtype=np.float64)
    n_steps = int(math.ceil(dur / half_beat)) + 1
    b_gain = float(spec["bass_gain"])

    for step in range(n_steps):
        t0 = step * half_beat
        if t0 >= dur:
            break
        sn = _section_at(t0)
        mult = SECTION_PROFILES.get(sn, SECTION_PROFILES["verse"])[4]
        is_down = (step % 2 == 0)
        if not is_down and (mult < 1.5 or (step % 4 != 3)):
            continue
        a0 = int(round(t0 * sr))
        seg_len = min(n - a0, int(round(beat * 0.90 * sr)))
        if seg_len <= 0:
            break
        tl = np.arange(seg_len, dtype=np.float64) / sr
        bar_idx = int(t0 // (beat * 4.0)) % len(roots_hz)
        f0 = roots_hz[bar_idx] * (1.5 if (step % 4 == 2) else 1.0)
        ph = 2.0 * np.pi * f0 * tl
        accent = 1.0 if (step % 8 == 0) else (0.76 if is_down else 0.44)
        env = (1.0 - np.exp(-tl * 110.0)) * np.exp(-tl * (4.6 if is_down else 8.2)) * accent
        # 温润木质泛音
        wave_b = np.sin(ph) * 0.74 + np.sin(2.0 * ph) * 0.20 + np.sin(3.0 * ph) * 0.06 * np.exp(-tl * 14.0)
        bass[a0:a0 + seg_len] += wave_b * env * b_gain

    # 2. 毛毡电钢 / Lo-fi 柔和七和弦垫音
    chords_midi = spec["chords_midi"]
    chord_dur = float(spec["chord_dur"])
    xfade = float(spec["xfade"])
    pad_gain = float(spec["pad_gain"])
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
        wobble = 1.0 + 0.0018 * np.sin(2.0 * np.pi * 0.45 * tl + ci)
        for mi, m in enumerate(chords_midi[ci % len(chords_midi)]):
            freq = 440.0 * (2.0 ** ((m - 69 - 12) / 12.0))
            ph0 = rng.uniform(0.0, 2.0 * np.pi)
            # 轻柔毛毡击键瞬态 + 温暖持续体
            pluck = 0.65 + 0.35 * np.exp(-tl * (2.8 + mi * 0.4))
            pad[a0:a1] += (
                np.sin(2.0 * np.pi * freq * wobble * tl + ph0) * 0.78
                + np.sin(2.0 * np.pi * (freq * 2.0) * tl + ph0) * 0.14 * np.exp(-tl * 3.5)
            ) * env_c * pluck * pad_gain
    pad = _lowpass_fft(pad, cutoff_hz=float(spec["pad_lp"]), sr=sr)

    # 3. 轻扫刷节拍 + 极轻纸张/编辑部暖底噪
    air = _bandpass_fft(rng.standard_normal(n), lo_hz=320.0, hi_hz=1400.0, sr=sr)
    air = air / (float(np.abs(air).max()) + 1e-9) * float(spec["air_gain"])

    brush = np.zeros(n, dtype=np.float64)
    br_len = int(round(0.065 * sr))
    br_t = np.arange(br_len, dtype=np.float64) / sr
    br_nz = _bandpass_fft(rng.standard_normal(br_len), lo_hz=2400.0, hi_hz=6800.0, sr=sr)
    br_nz = br_nz / (float(np.abs(br_nz).max()) + 1e-9)
    br_env = (1.0 - np.exp(-br_t * 320.0)) * np.exp(-br_t * 48.0)
    br_hit = br_nz * br_env
    br_gain = float(spec["brush_gain"])

    for k in range(int(dur / half_beat)):
        t0 = k * half_beat
        if t0 >= dur:
            break
        sn = _section_at(t0)
        if sn == "break":
            continue
        i0 = int(round(t0 * sr))
        i1 = min(n, i0 + br_len)
        w_acc = 1.0 if (k % 4 == 2) else (0.52 if (k % 2 == 1) else 0.32)
        brush[i0:i1] += br_hit[:i1 - i0] * br_gain * w_acc

    rhythm = air + brush
    out = (bass * env_bass + pad * env_pad + rhythm * env_rhythm) * env_master

    fi = min(n // 2, int(round(0.35 * sr)))
    fo = min(n // 2, int(round(1.80 * sr)))
    if fi > 1:
        out[:fi] *= np.linspace(0.0, 1.0, fi)
    if fo > 1:
        out[-fo:] *= np.linspace(1.0, 0.0, fo)

    out = np.nan_to_num(out, nan=0.0, posinf=0.0, neginf=0.0)
    peak = float(np.abs(out).max())
    if peak > 1e-6:
        out = out * (0.65 / peak)
    return out.astype(np.float32)


def synth_collage_sfx(kind: str, sr: int = SR_DEFAULT, seed: int = 1) -> np.ndarray:
    """合成 Collage Track v1 纸艺物理拟音（Foley）：
    paper_flip / paper_tear / tape_stick / marker_stroke / stamp_thump / note_pop
    """
    rng = np.random.default_rng(int(seed) + 521)
    kind = str(kind).strip().lower()

    if kind == "paper_flip":
        # 0.28s 干脆翻纸声（中高频纸页甩动 + 轻微落桌低频）
        dur = 0.28
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        nz = _bandpass_fft(rng.standard_normal(n), lo_hz=950.0, hi_hz=4600.0, sr=sr)
        nz = nz / (float(np.abs(nz).max()) + 1e-9)
        flutter = 0.65 + 0.35 * np.sin(2.0 * np.pi * (24.0 + 18.0 * u) * tt)
        env = (1.0 - np.exp(-tt * 90.0)) * np.exp(-tt * 12.5)
        st = np.maximum(0.0, tt - 0.11)
        settle = np.sin(2.0 * np.pi * 155.0 * st) * np.exp(-st * 38.0) * (tt >= 0.11) * 0.24
        y = nz * flutter * env * 0.80 + settle

    elif kind == "paper_tear":
        # 0.38s 撕纸纤维拟音（撕裂中高频噪声 + 随机颗粒撕扯包络）
        dur = 0.38
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        nz = _bandpass_fft(rng.standard_normal(n), lo_hz=1200.0, hi_hz=6800.0, sr=sr)
        nz = nz / (float(np.abs(nz).max()) + 1e-9)
        # 纤维断裂的脉冲感调制
        rip_rate = 34.0 + 48.0 * (u ** 1.2)
        fiber = 0.45 + 0.55 * np.abs(np.sin(2.0 * np.pi * rip_rate * tt + rng.uniform(0, 6.28)))
        env = (1.0 - np.exp(-tt * 140.0)) * np.clip((1.0 - u) * 3.8, 0.0, 1.0) * (0.75 + 0.25 * u)
        y = nz * fiber * env * 0.85

    elif kind == "tape_stick":
        # 0.22s 美纹纸胶带扯下并按平贴合声
        dur = 0.22
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        nz = _bandpass_fft(rng.standard_normal(n), lo_hz=1600.0, hi_hz=7200.0, sr=sr)
        nz = nz / (float(np.abs(nz).max()) + 1e-9)
        pull_env = (1.0 - np.exp(-tt * 160.0)) * np.exp(-tt * 22.0)
        press_t = np.maximum(0.0, tt - 0.09)
        press_on = (tt >= 0.09).astype(np.float64)
        press_nz = _bandpass_fft(rng.standard_normal(n), lo_hz=500.0, hi_hz=2200.0, sr=sr)
        press_nz = press_nz / (float(np.abs(press_nz).max()) + 1e-9)
        press_env = (1.0 - np.exp(-press_t * 140.0)) * np.exp(-press_t * 26.0) * press_on
        y = nz * pull_env * 0.65 + press_nz * press_env * 0.58

    elif kind == "marker_stroke":
        # 0.34s 荧光记号笔划过纸面粗糙摩擦声
        dur = 0.34
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        u = tt / dur
        felt = _bandpass_fft(rng.standard_normal(n), lo_hz=1400.0, hi_hz=5200.0, sr=sr)
        felt = felt / (float(np.abs(felt).max()) + 1e-9)
        squeak_f = 2200.0 + 380.0 * np.sin(2.0 * np.pi * 4.5 * tt)
        squeak = np.sin(2.0 * np.pi * np.cumsum(squeak_f) / sr) * 0.09
        env = np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 1.35
        y = (felt * 0.82 + squeak) * env

    elif kind == "stamp_thump":
        # 0.16s 木质印章/图钉按压厚实脆响
        dur = 0.16
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        f = 165.0 * np.exp(-tt * 14.0) + 62.0
        ph = 2.0 * np.pi * np.cumsum(f) / sr
        body = np.sin(ph) * (1.0 - np.exp(-tt * 700.0)) * np.exp(-tt * 28.0)
        click = _bandpass_fft(rng.standard_normal(n), lo_hz=1200.0, hi_hz=4800.0, sr=sr)
        click = click / (float(np.abs(click).max()) + 1e-9) * np.exp(-tt * 110.0) * 0.38
        y = body * 0.82 + click

    elif kind == "note_pop":
        # 0.13s 便签贴纸轻快弹落声
        dur = 0.13
        n = int(round(dur * sr))
        tt = np.arange(n, dtype=np.float64) / sr
        f = 460.0 + 280.0 * np.exp(-tt * 38.0)
        ph = 2.0 * np.pi * np.cumsum(f) / sr
        env = (1.0 - np.exp(-tt * 1200.0)) * np.exp(-tt * 34.0)
        pap = _bandpass_fft(rng.standard_normal(n), lo_hz=1400.0, hi_hz=4200.0, sr=sr)
        pap = pap / (float(np.abs(pap).max()) + 1e-9) * np.exp(-tt * 65.0) * 0.25
        y = np.sin(ph) * env * 0.72 + pap

    else:
        raise ValueError(f"Unknown collage sfx kind: {kind!r}. Valid: {COLLAGE_SFX_KINDS}")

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
