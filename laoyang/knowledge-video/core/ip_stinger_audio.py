#!/usr/bin/env python3
"""老杨魔方 · 3 秒固定强化 IP 过场空灵电影声景合成器（core/ip_stinger_audio.py）
美学基准：Ólafur Arnalds / Hans Zimmer 建筑空间极简氛围（克制、深邃、空灵、零廉价电子感）
结构：深渊暖低频呼吸（D2/A2）→ 推门低频气流涌动 → 丝绒人声共鸣弦乐垫音（Dadd9）
     → 极柔和毛毡钢琴/水晶泛音双音点题 → 辽阔教堂混响余韵平滑溶入正片。
48kHz 纯 numpy 确定性合成，零外部音频依赖，零 NaN / 零削波。"""
from __future__ import annotations

import numpy as np

SR_DEFAULT = 48000


def _lowpass_fft(x: np.ndarray, cutoff_hz: float, sr: int, order: int = 4) -> np.ndarray:
    n = len(x)
    if n == 0:
        return x.astype(np.float64)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    h = 1.0 / np.sqrt(1.0 + (freqs / max(10.0, float(cutoff_hz))) ** (2 * order))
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


def _cathedral_reverb(dry: np.ndarray, sr: int) -> np.ndarray:
    """12 抽头素数延迟教堂空灵混响（带自然高频阻尼，营造建筑大厅空间纵深）。"""
    n = len(dry)
    wet = np.zeros(n, dtype=np.float64)
    taps = (
        (0.029, 0.44),
        (0.053, 0.39),
        (0.089, 0.34),
        (0.137, 0.29),
        (0.199, 0.25),
        (0.277, 0.21),
        (0.367, 0.17),
        (0.479, 0.13),
        (0.607, 0.10),
        (0.751, 0.07),
        (0.919, 0.05),
        (1.103, 0.03),
    )
    for delay_s, gain in taps:
        d = int(round(delay_s * sr))
        if 0 < d < n:
            wet[d:] += dry[:-d] * gain
    # 教堂石墙自然吸收高频，留下温暖空灵的空气感
    wet = _lowpass_fft(wet, cutoff_hz=2100.0, sr=sr, order=2)
    return wet


def synth_ip_stinger(dur: float = 3.0, sr: int = SR_DEFAULT, seed: int = 1, tail: float = 0.35) -> np.ndarray:
    """合成 3.0 秒电影级空灵建筑空间 IP 过场音频（含 0.35s 教堂余韵平滑溶入正片）。"""
    dur = max(1.5, float(dur))
    total_dur = dur + max(0.0, float(tail))
    n = int(round(total_dur * sr))
    tt = np.arange(n, dtype=np.float64) / sr
    rng = np.random.default_rng(int(seed) + 2026)

    # 1. 建筑暗室深沉低频共鸣（D2 73.42Hz + A2 110Hz，极柔和正弦+微弱二次泛音）
    sub_env = (
        np.clip(tt / 0.65, 0.0, 1.0) ** 1.6
        * np.clip((dur + 0.05 - tt) / 0.95, 0.0, 1.0) ** 1.5
    )
    sub = (
        np.sin(2.0 * np.pi * 73.42 * tt) * 0.62
        + np.sin(2.0 * np.pi * 110.00 * tt + 0.35) * 0.26
        + np.sin(2.0 * np.pi * 146.83 * tt + 0.9) * 0.12
    ) * sub_env * 0.28

    # 2. 推门瞬间的深沉空气涌动（低频气压感 + 丝绸般微风，无刺耳白噪）
    air_raw = _bandpass_fft(rng.standard_normal(n), lo_hz=140.0, hi_hz=920.0, sr=sr)
    air_raw = air_raw / (float(np.abs(air_raw).max()) + 1e-9)
    air_u = np.clip((tt - 0.12) / 1.45, 0.0, 1.0)
    air_env = (np.sin(np.pi * air_u) ** 2.0) * np.where((tt >= 0.12) & (tt <= 1.57), 1.0, 0.0)
    door_air = air_raw * air_env * 0.10

    # 3. 丝绒电影弦乐/空灵合唱垫音（D3, A3, E4, F#4, A4 — 中低音区温暖辽阔，绝不尖锐刺耳）
    pad_env = (
        np.clip((tt - 0.18) / 0.78, 0.0, 1.0) ** 1.6
        * np.clip((dur + 0.02 - tt) / 0.98, 0.0, 1.0) ** 1.6
    )
    pad_env = np.where(tt >= 0.18, pad_env, 0.0)
    pad_notes = (
        (146.83, 0.34),  # D3
        (220.00, 0.30),  # A3
        (329.63, 0.24),  # E4  (add9 空灵感核心音)
        (369.99, 0.18),  # F#4 (大三度微光)
        (440.00, 0.16),  # A4
        (659.25, 0.09),  # E5  (极轻空气泛音)
    )
    pad = np.zeros(n, dtype=np.float64)
    for idx, (freq, amp) in enumerate(pad_notes):
        ph0 = idx * 1.31
        lfo = 0.90 + 0.10 * np.sin(2.0 * np.pi * (0.32 + idx * 0.07) * tt + ph0)
        for det, w_det in ((-0.18, 0.28), (0.0, 0.44), (0.20, 0.28)):
            # 微弱锯齿谐波经低通柔化，模拟真实大提琴/人声合唱质感
            wave_f = (
                np.sin(2.0 * np.pi * (freq + det) * tt + ph0) * 0.82
                + np.sin(2.0 * np.pi * (freq * 2.0 + det) * tt + ph0 * 1.7) * 0.14
                + np.sin(2.0 * np.pi * (freq * 3.0 + det) * tt + ph0 * 2.3) * 0.04
            )
            pad += wave_f * w_det * amp * lfo
    pad = _lowpass_fft(pad, cutoff_hz=1250.0, sr=sr, order=2) * pad_env * 0.30

    # 4. 毛毡钢琴（Felt Piano）+ 水晶泛音三音点题（克制沉稳：0.42s D4 门开 -> 0.95s A4 光涌 -> 1.38s E5 标题浮现）
    piano = np.zeros(n, dtype=np.float64)
    felt_events = (
        (0.42, 293.66, 0.26, 2.10),  # D4 温暖毛毡钢琴
        (0.95, 440.00, 0.22, 2.00),  # A4 五度空灵回响
        (1.38, 659.25, 0.16, 1.90),  # E5 九度星光定焦
        (1.42, 1318.51, 0.05, 1.50), # E6 极轻高八度空气泛音
    )
    for t0, freq, amp, decay_s in felt_events:
        i0 = int(round(t0 * sr))
        if i0 >= n:
            continue
        seg_n = min(n - i0, int(round((decay_s + 0.35) * sr)))
        tl = np.arange(seg_n, dtype=np.float64) / sr
        # 毛毡琴锤柔润起音（~28ms），绝不尖锐刺耳
        env = (1.0 - np.exp(-tl * 35.0)) * np.exp(-tl * (2.4 / max(0.5, decay_s)))
        note = (
            np.sin(2.0 * np.pi * freq * tl) * 0.78
            + np.sin(2.0 * np.pi * (freq * 2.0) * tl + 0.4) * 0.17 * np.exp(-tl * 2.8)
            + np.sin(2.0 * np.pi * (freq * 3.0) * tl + 1.1) * 0.05 * np.exp(-tl * 4.5)
        )
        piano[i0:i0 + seg_n] += note * env * amp
    piano = _lowpass_fft(piano, cutoff_hz=1900.0, sr=sr, order=2)

    dry = pad + piano + door_air
    wet = _cathedral_reverb(dry, sr=sr)

    out = sub + dry * 0.58 + wet * 0.72

    # 整体丝滑余弦淡入淡出（避免任何爆音或生硬截断）
    fi = min(n // 4, int(round(0.18 * sr)))
    if fi > 1:
        out[:fi] *= 0.5 * (1.0 - np.cos(np.pi * np.linspace(0.0, 1.0, fi)))
    fade_start = int(round(max(0.6, dur - 0.65) * sr))
    if fade_start < n:
        fl = n - fade_start
        out[fade_start:] *= 0.5 * (1.0 + np.cos(np.pi * np.linspace(0.0, 1.0, fl)))

    out = np.nan_to_num(out, nan=0.0, posinf=0.0, neginf=0.0)
    peak = float(np.abs(out).max())
    if peak > 1e-6:
        out = out * (0.80 / peak)
    return out.astype(np.float32)


if __name__ == "__main__":
    import sys, wave
    dst = sys.argv[1] if len(sys.argv) > 1 else "ip_stinger_test.wav"
    sig = synth_ip_stinger()
    pcm = (np.clip(sig, -1.0, 1.0) * 32767).astype(np.int16)
    with wave.open(dst, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR_DEFAULT)
        wf.writeframes(pcm.tobytes())
    print(f"Wrote {dst} ({len(sig) / SR_DEFAULT:.2f}s)")
