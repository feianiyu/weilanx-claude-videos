#!/usr/bin/env python3
"""轨道 C：通过本机 Flowith CLI（Seedance 模型）批量生成 AI 电影镜头并统一黑金调色。

设计铁律（策略 A — 绝不静默降级）：
  - 扫描单集 lines.json 中 gen.engine == "flowith" 的 clip/bleed 镜头（跳过已缓存的 .mp4）；
  - 优先复用已有 Flowith 会话，过期时由 ~/.local/bin/flowith 自动拉起系统浏览器保活；
  - 若仍未登录（NOT_LOGGED_IN）、额度不足或生成超时，立刻返回非零退出码中止渲染，绝不降级成纯卡片；
  - 自动按 9:16（1080×1920）裁切缩放、移除音轨、叠加黑曜石×香槟金统一暗角调色，落盘至 assets/media/<cid>.mp4。

用法：
  python3 core/gen_vid_flowith.py <episode_dir>
  python3 core/gen_vid_flowith.py <episode_dir> --dry-run
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

FLOWITH_BIN = os.environ.get("FLOWITH_BIN") or os.path.expanduser("~/.local/bin/flowith")
BRAND_STYLE_SUFFIX = (
    ", vertical 9:16 aspect ratio, obsidian dark aesthetic, brushed titanium cool shadows, "
    "subtle champagne gold rim highlights, cinematic slow camera push-in, documentary film grade, "
    "strictly no text, no subtitles, no logos, no watermark"
)


def run_cmd(cmd, timeout=180, env=None):
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)
    return r.returncode, (r.stdout or "").strip(), (r.stderr or "").strip()


def find_flowith_jobs(ep_dir: Path) -> list[dict]:
    lp = ep_dir / "lines.json"
    D = json.loads(lp.read_text(encoding="utf-8"))
    jobs = []
    for c in D.get("cards") or []:
        cid = c.get("id") or ""
        d = c.get("data") or {}
        cands = []
        if c.get("type") == "clip":
            cands.append((d.get("media") if isinstance(d.get("media"), dict) else d, cid))
        if isinstance(d.get("bleed"), dict):
            cands.append((d["bleed"], cid + "_bg"))
        for m, mid in cands:
            if not isinstance(m, dict):
                continue
            gen = m.get("gen")
            if not isinstance(gen, dict):
                continue
            eng = str(gen.get("engine") or "").lower()
            if eng not in ("flowith", "seedance", "flowith-seedance"):
                continue
            rel_file = m.get("file") or f"assets/media/{mid}.mp4"
            out_path = ep_dir / rel_file
            jobs.append({
                "id": mid,
                "out_path": out_path,
                "prompt": str(gen.get("prompt") or d.get("title") or "").strip(),
                "model": str(gen.get("model") or os.environ.get("FLOWITH_SEEDANCE_MODEL") or "auto-seedance").strip(),
                "duration": int(gen.get("duration") or 5),
                "ratio": str(gen.get("ratio") or "9:16").strip(),
            })
    return jobs


def ensure_flowith_auth(allow_auto_login=True) -> tuple[bool, str]:
    if not Path(FLOWITH_BIN).exists():
        return False, f"找不到 Flowith CLI：{FLOWITH_BIN}"
    env = dict(os.environ)
    env["FLOWITH_AUTO_LOGIN"] = "1" if allow_auto_login else "0"
    rc, out, err = run_cmd([FLOWITH_BIN, "status"], timeout=30, env=env)
    if rc == 0 and '"status":"ok"' in out:
        return True, out
    if not allow_auto_login:
        return False, f"Flowith 未登录或会话已过期（策略 A 暂停，绝不降级）：{out or err}"
    rc2, out2, err2 = run_cmd([FLOWITH_BIN, "login"], timeout=90, env=env)
    combined = (out2 + "\n" + err2).strip()
    if rc2 != 0 or "NOT_LOGGED_IN" in combined:
        return False, (
            "Flowith 浏览器未登录（策略 A 已暂停本期出片，绝不降级成纯卡片）。"
            "请在 Mac 默认浏览器（Chrome/Safari）打开 https://flowith.io 登录一次后重试。"
        )
    return True, combined


def resolve_seedance_model(requested: str) -> str:
    if requested and requested.lower() not in ("auto", "auto-seedance", "seedance"):
        return requested
    rc, out, err = run_cmd([FLOWITH_BIN, "models", "video"], timeout=60)
    if rc == 0 and out:
        try:
            jstart = out.find("{")
            if jstart >= 0:
                payload = json.loads(out[jstart:])
                vids = ((payload.get("data") or {}).get("video") or [])
                ids = [str(v.get("id") or "") for v in vids if "seedance" in str(v.get("id") or "").lower()]
                for pref in ("seedance-2.5-flash", "seedance-2.5"):
                    if pref in ids:
                        return pref
                if ids:
                    return sorted(ids, reverse=True)[0]
        except Exception:
            pass
    return os.environ.get("FLOWITH_SEEDANCE_MODEL") or "seedance-2.5-flash"


def build_brand_prompt(raw: str, theme: dict | None = None) -> str:
    if "no watermark" in raw.lower() or "obsidian" in raw.lower():
        return raw
    cue = (theme or {}).get("seedance_cue") or "obsidian dark aesthetic, brushed titanium cool shadows, subtle champagne gold rim highlights"
    return (
        raw.rstrip(" ,.，。")
        + f", vertical 9:16 aspect ratio, {cue}, cinematic slow camera push-in, documentary film grade, "
        + "strictly no text, no subtitles, no logos, no watermark"
    )


def extract_video_url(text: str) -> str:
    urls = re.findall(r"https?://[^\s\"'<>]+", text)
    for u in urls:
        if any(ext in u.lower() for ext in (".mp4", ".mov", ".webm", "video", "seedance", "storage")):
            return u.rstrip("),.;")
    return urls[-1].rstrip("),.;") if urls else ""


def grade_video_for_laoyang(raw_mp4: Path, final_mp4: Path, theme: dict | None = None):
    """统一裁切为 1080×1920 竖屏、去音轨、叠加本期主题色调与电影暗角。"""
    final_mp4.parent.mkdir(parents=True, exist_ok=True)
    tint = (theme or {}).get("ffmpeg_tint") or "eq=contrast=1.06:brightness=-0.04:saturation=0.82"
    vf = (
        "scale=1080:1920:force_original_aspect_ratio=increase,"
        "crop=1080:1920,"
        f"{tint},"
        "vignette=PI/5"
    )
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-i", str(raw_mp4),
        "-an",
        "-vf", vf,
        "-r", "30",
        "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(final_mp4),
    ]
    rc, _, err = run_cmd(cmd, timeout=180)
    if rc != 0:
        raise RuntimeError(f"FFmpeg 调色/裁切失败：{err}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ep_dir", help="单集目录路径")
    ap.add_argument("--dry-run", action="store_true", help="仅校验任务与登录态，不消耗额度生成")
    ap.add_argument("--no-auto-login", action="store_true", help="禁止自动弹浏览器登录（用于测试策略 A 拦截）")
    args = ap.parse_args()

    ep_dir = Path(args.ep_dir).resolve()
    jobs = find_flowith_jobs(ep_dir)
    if not jobs:
        print("Flowith AI 镜头：本期无 flowith 视频镜头，跳过")
        sys.exit(0)

    todo = [j for j in jobs if not (j["out_path"].exists() and j["out_path"].stat().st_size > 20_000)]
    if not todo:
        print(f"Flowith AI 镜头：全部 {len(jobs)} 条均已命中本地缓存（¥0）")
        sys.exit(0)

    ok_auth, auth_msg = ensure_flowith_auth(allow_auto_login=not args.no_auto_login)
    if not ok_auth:
        print(f"ERROR [Flowith 策略A阻断]: {auth_msg}", file=sys.stderr)
        sys.exit(2)

    if args.dry_run:
        print(f"DRY-RUN OK: 发现 {len(todo)}/{len(jobs)} 条待生成 Flowith Seedance 镜头")
        sys.exit(0)

    # 创建专属画布并逐条/并发提交 Seedance 镜头
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from _themes import pick_theme
    D_meta = json.loads((ep_dir / "lines.json").read_text(encoding="utf-8"))
    TH = pick_theme(str(ep_dir), n_avoid=3, override_id=D_meta.get("theme") if isinstance(D_meta.get("theme"), str) else None)
    print(f"[Flowith Seedance] 轨道 C 视觉主题：{TH['id']}（{TH['name']}）", flush=True)

    canvas_title = f"老杨魔方_{ep_dir.name}"
    run_cmd([FLOWITH_BIN, "new", canvas_title], timeout=60)

    done_cnt = 0
    for j in todo:
        model_id = resolve_seedance_model(j["model"])
        prompt = build_brand_prompt(j["prompt"], theme=TH)
        print(f"[Flowith Seedance] 生成 {j['id']} (model={model_id}, {j['duration']}s, {j['ratio']})...", flush=True)
        cmd = [
            FLOWITH_BIN, "vid", prompt,
            "--model", model_id,
            "--duration", str(j["duration"]),
            "--ratio", j["ratio"],
            "--no-audio",
            "--wait=600",
        ]
        rc, out, err = run_cmd(cmd, timeout=660)
        combined = (out + "\n" + err).strip()
        if rc != 0 or "NOT_LOGGED_IN" in combined:
            print(f"ERROR [Flowith 策略A阻断] 镜头 {j['id']} 生成失败：{combined[:400]}", file=sys.stderr)
            sys.exit(2)

        url = extract_video_url(combined)
        if not url:
            rc_db, out_db, _ = run_cmd([FLOWITH_BIN, "db", "--full"], timeout=60)
            if rc_db == 0:
                url = extract_video_url(out_db)
        if not url:
            print(f"ERROR [Flowith 策略A阻断] 镜头 {j['id']} 未解析到视频下载链接", file=sys.stderr)
            sys.exit(2)

        raw_tmp = ep_dir / "build" / f"_flowith_raw_{j['id']}.mp4"
        raw_tmp.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(url, str(raw_tmp))
        grade_video_for_laoyang(raw_tmp, j["out_path"], theme=TH)
        try:
            raw_tmp.unlink()
        except Exception:
            pass
        done_cnt += 1
        print(f"[Flowith Seedance] 已落盘并调色：{j['out_path']}", flush=True)

    print(f"Flowith AI 镜头：新生成 {done_cnt} 条，沿用缓存 {len(jobs) - len(todo)} 条")


if __name__ == "__main__":
    main()
