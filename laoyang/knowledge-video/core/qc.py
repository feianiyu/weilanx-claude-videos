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

async def check_opening_liveness(pg, dur):
    """黄金前十秒真实像素防静止门禁：校验 t=0.2s 非空屏 + 0–10s 无连续 4s 冻结。"""
    if dur < 10.0:
        return []
    has_stage = await pg.evaluate("() => { const c = document.getElementById('anim-stage'); return !!(c && getComputedStyle(c).display !== 'none'); }")
    if not has_stage:
        return []
    sample_ts = [0.2, 2.2, 4.2, 6.2, 8.2, 10.0]
    snaps = []
    for st in sample_ts:
        await pg.evaluate(f"render({st})")
        vec = await pg.evaluate("""() => {
            const c = document.getElementById('anim-stage');
            const ctx = c.getContext('2d');
            const d = ctx.getImageData(0, 0, c.width, c.height).data;
            const out = [];
            let ink = 0, total = 0;
            // 隔步采样主视觉 Hero 区（y: 15%..85%）提升速度且聚焦真实主体
            const y0 = Math.floor(c.height * 0.14), y1 = Math.floor(c.height * 0.86);
            for (let y = y0; y < y1; y += 12) {
                for (let x = 0; x < c.width; x += 12) {
                    const idx = (y * c.width + x) * 4;
                    const a = d[idx + 3];
                    total++;
                    if (a > 24) ink++;
                    out.push((d[idx] + d[idx + 1] + d[idx + 2] + a) >> 2);
                }
            }
            return { inkRatio: total ? ink / total : 0, vec: out };
        }""")
        snaps.append((st, vec["inkRatio"], vec["vec"]))
    warns = []
    if snaps[0][1] < 0.012:
        warns.append(f"前十秒空屏：t=0.2s 主舞台墨水占比仅 {snaps[0][1]*100:.2f}%（应 ≥1.2%，第0帧必须有视觉主体）")
    deltas = []
    for i in range(len(snaps) - 1):
        t0, _, v0 = snaps[i]
        t1, _, v1 = snaps[i + 1]
        n = min(len(v0), len(v1))
        changed = sum(1 for k in range(n) if abs(v0[k] - v1[k]) > 8)
        ratio = changed / n if n else 0.0
        deltas.append((t0, t1, ratio))
    # 若连续 2 个 2.0s 窗口（即 >=4.0s）像素变化均 < 0.35%，判定为前十秒冻结
    for i in range(len(deltas) - 1):
        if deltas[i][2] < 0.0035 and deltas[i + 1][2] < 0.0035:
            warns.append(f"前十秒冻结：{deltas[i][0]:.1f}s–{deltas[i+1][1]:.1f}s 连续 4 秒像素变化率 <0.35%（{deltas[i][2]*100:.2f}% / {deltas[i+1][2]*100:.2f}%）")
    summary = "  ".join(f"{a:.1f}→{b:.1f}s:{r*100:.1f}%" for a, b, r in deltas)
    print(f"前十秒像素活度：t0.2墨水 {snaps[0][1]*100:.1f}% | {summary}")
    for w in warns:
        print("!! 前十秒留存告警：", w)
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
        if len(sys.argv) <= 2 or "--opening" in sys.argv:
            await check_opening_liveness(pg, dur)
        print("帧问题：", bad, "  控制台：", errs or "无"); await br.close()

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
