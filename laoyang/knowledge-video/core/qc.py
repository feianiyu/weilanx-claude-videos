#!/usr/bin/env python3
"""质检：python3 core/qc.py <期> [t1 t2 ...]
 不给时间点 = 每秒一帧 + 联系表 build/qc_sheet.png；逐帧检查：中间区越界、字幕位置/溢出、控制台报错；
 并列出 meta.json 里缺失的音频。成片做完后再跑：python3 core/qc.py <期> --video  （响度 + 闪烁）"""
import sys, os, json, asyncio, subprocess, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _browser import launch_args
from playwright.async_api import async_playwright
EP = os.path.abspath(sys.argv[1]); os.chdir(EP)
from _checks import CHECK

async def check_full_liveness(pg, dur):
    """全片 0%–100% 真实像素防静止硬门禁（基于 Playwright 区域截屏，兼容实景照片与 WebGL 零跨域报错）：
    1) t=0.2s 校验主视觉区有明确前景内容；
    2) 每 2.0s 采样主视觉区（x:90..990, y:460..1240）像素，全片任意连续 6.0s 像素变化率 < 0.35% 视为冻结（留出高密度图表阅读与截图窗口）。
    """
    if dur < 6.0:
        return []
    import io
    import numpy as np
    from PIL import Image
    has_stage = await pg.evaluate("() => { const c = document.getElementById('anim-stage'); return !!(c && getComputedStyle(c).display !== 'none'); }")
    if not has_stage:
        return []
    sample_ts = [0.2]
    t = 2.2
    while t < dur - 0.8:
        sample_ts.append(round(t, 2))
        t += 2.0
    snaps = []
    clip = {"x": 90, "y": 480, "width": 900, "height": 760}
    for st in sample_ts:
        await pg.evaluate(f"render({st})")
        raw = await pg.screenshot(clip=clip, type="jpeg", quality=70)
        im = Image.open(io.BytesIO(raw)).convert("L").resize((90, 76))
        arr = np.asarray(im, dtype=np.int16)
        snaps.append((st, arr))
    warns = []
    # 检查 t=0.2s 是否有明亮前景内容（像素亮度 > 70 占比 >= 0.8%）
    ink0 = float((snaps[0][1] > 70).mean())
    if ink0 < 0.008:
        warns.append(f"开场空屏：t=0.2s 主视觉前景占比仅 {ink0*100:.2f}%（应 ≥0.8%）")
    deltas = []
    for i in range(len(snaps) - 1):
        t0, a0 = snaps[i]
        t1, a1 = snaps[i + 1]
        ratio = float((np.abs(a1 - a0) > 10).mean())
        deltas.append((t0, t1, ratio))
    freeze_runs = []
    run_start = None
    for a, b, r in deltas:
        if r < 0.0035:
            if run_start is None:
                run_start = a
        else:
            if run_start is not None and (a - run_start) >= 5.9:
                freeze_runs.append((run_start, a))
            run_start = None
    if run_start is not None and (deltas[-1][1] - run_start) >= 5.9:
        freeze_runs.append((run_start, deltas[-1][1]))
    for fs, fe in freeze_runs:
        warns.append(f"全片冻结：{fs:.1f}s–{fe:.1f}s（时长 {fe-fs:.1f}s）像素变化率 <0.35%")
    open_str = "  ".join(f"{a:.1f}→{b:.1f}s:{r*100:.1f}%" for a, b, r in deltas[:5])
    print(f"全片像素活度（采样 {len(snaps)} 帧）：t0.2前景 {ink0*100:.1f}% | 前10s: {open_str} | 冻结段: {len(freeze_runs)}")
    for w in warns:
        print("!! 全片防静止拦截：", w)
    return warns


async def frames(times, dur=0.0):
    async with async_playwright() as p:
        br = await p.chromium.launch(**launch_args()); pg = await br.new_page(viewport={"width": 1080, "height": 1920}); errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type in ("error", "warning") and "willReadFrequently" not in m.text else None); pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("file://" + os.path.abspath("build/index.html") + "?capture=1"); await pg.evaluate("document.fonts.ready"); await pg.wait_for_timeout(300)
        os.makedirs("build/qc", exist_ok=True); bad = 0
        [os.remove(os.path.join("build/qc", x)) for x in os.listdir("build/qc") if x.startswith("q_")] if len(sys.argv) <= 2 else None   # 整片检查前清掉旧帧，免得联系表混进上次的帧
        for ts in times:
            await pg.evaluate(f"render({ts})"); iss = sorted(set(await pg.evaluate(CHECK)))
            await pg.screenshot(path=f"build/qc/q_{ts:06.2f}.png")
            if iss: bad += 1; print(f"{ts:6.2f}s", iss[:6])
        freeze_warns = []
        if len(sys.argv) <= 2 or "--opening" in sys.argv or "--liveness" in sys.argv:
            freeze_warns = await check_full_liveness(pg, dur)
        print("帧问题：", bad, "  冻结段：", len(freeze_warns), "  控制台：", errs or "无"); await br.close()
        if "--strict-liveness" in sys.argv and freeze_warns:
            sys.exit(2)

def video():
    meta = json.load(open("build/meta.json")); D = json.load(open("lines.json"))
    v = f"out/老杨魔方_{D['series']['title']}.mp4"
    o = subprocess.run(["ffmpeg", "-i", v, "-af", "ebur128=framelog=quiet:peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    print("响度 I =", re.findall(r"I:\s+(-?[\d.]+) LUFS", o)[-1], "LUFS（目标 −14±0.5）  真峰值", re.findall(r"Peak:\s+(-?[\d.]+) dBFS", o)[-1], "dBFS")
    o = subprocess.run(["ffmpeg", "-i", v, "-vf", "signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-f", "null", "-"], capture_output=True, text=True).stderr
    y = [float(x) for x in re.findall(r"YAVG=([\d.]+)", o)]; j = [abs(y[i + 1] - y[i]) for i in range(len(y) - 1)]
    print(f"亮度跳变 最大 {max(j):.1f}（应 < 20，不做频闪）")

if "--video" in sys.argv: video(); sys.exit()
meta = json.load(open("build/meta.json"))
if meta.get("audio_missing"): print("!! 缺音频（静音占位）：", meta["audio_missing"])
ts = [float(x) for x in sys.argv[2:] if not x.startswith("--")] or [i + 0.5 for i in range(int(meta["dur"]))]
asyncio.run(frames(ts, float(meta.get("dur", 0))))
if len(sys.argv) <= 2:
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-pattern_type", "glob", "-i", "build/qc/q_*.png", "-vf", "scale=216:384,tile=12x6:padding=4", "-frames:v", "1", "build/qc_sheet.png"])
    print("联系表：", os.path.join(EP, "build/qc_sheet.png"))
