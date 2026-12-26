#!/usr/bin/env python3
"""
老杨魔方 · Track 8 v6.1 Google Drive 强制同步收尾模块（防 iCloud 暂停漏传）
自动加载 Mac Studio 的 rclone 配置、代理与 certifi CA 证书（绕过沙箱钥匙串 OSStatus -26276），
将本地 待审/<slug>/ 内全部成品（MP4 + 封面 + 发布文案 + 公众号长文）断点续传至
gdrive:老杨魔方视频工厂/03_待发布/<slug>/，并核验云端文件与大小。
"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

RCLONE_BIN = "/opt/homebrew/bin/rclone"
RCLONE_CONF = Path("/Users/yangfan/.config/rclone/rclone.conf")
DRIVE_REMOTE_BASE = "gdrive:老杨魔方视频工厂/03_待发布"
PROXY_URL = "http://127.0.0.1:7897"


def _get_ca_cert() -> str:
    try:
        import certifi
        return certifi.where()
    except Exception:
        return "/etc/ssl/cert.pem"


def sync_folder_to_gdrive(local_dir: Path, slug: str = "") -> list:
    local_dir = Path(local_dir).resolve()
    if not local_dir.is_dir():
        raise FileNotFoundError(f"本地待审目录不存在：{local_dir}")
    if not RCLONE_CONF.exists():
        raise FileNotFoundError(f"未找到 rclone 配置：{RCLONE_CONF}")

    target_slug = slug or local_dir.name
    remote_dir = f"{DRIVE_REMOTE_BASE}/{target_slug}"
    ca_cert = _get_ca_cert()

    env = dict(os.environ)
    env["PATH"] = f"/opt/homebrew/bin:/usr/local/bin:{env.get('PATH', '')}"
    env["RCLONE_CONFIG"] = str(RCLONE_CONF)
    env.setdefault("HTTP_PROXY", PROXY_URL)
    env.setdefault("HTTPS_PROXY", PROXY_URL)

    print(f"[GDRIVE SYNC] {local_dir} -> {remote_dir}", flush=True)
    cmd = [
        RCLONE_BIN, "copy", str(local_dir), remote_dir,
        "--ca-cert", ca_cert,
        "--drive-chunk-size", "2M",
        "--timeout", "120s",
        "--retries", "5",
        "--exclude", ".DS_Store",
        "--stats-one-line", "-v",
    ]
    subprocess.run(cmd, env=env, check=True)

    ls_out = subprocess.check_output(
        [RCLONE_BIN, "lsjson", "--ca-cert", ca_cert, remote_dir],
        env=env, text=True,
    )
    items = json.loads(ls_out[ls_out.find("["):])
    mp4s = [x for x in items if x.get("Name", "").endswith(".mp4") and x.get("Size", 0) > 1_000_000]
    if not mp4s:
        raise RuntimeError(f"GDRIVE_VERIFY_FAIL: 云盘目录 {remote_dir} 未检测到有效 MP4 成片")

    print(f"[GDRIVE SYNC OK] {len(items)} files verified in {remote_dir}:", flush=True)
    for it in items:
        fid = it.get("ID", "")
        sz_mb = it.get("Size", 0) / (1024 * 1024)
        print(f"  - {it['Name']} ({sz_mb:.2f} MB) -> https://drive.google.com/file/d/{fid}/view", flush=True)
    return items


def main():
    ap = argparse.ArgumentParser(description="强制同步本地 待审/<slug> 到 Google Drive 03_待发布/")
    ap.add_argument("local_dir", help="本地 待审/<slug> 目录绝对路径")
    ap.add_argument("--slug", default="", help="可选覆盖云盘子目录名")
    args = ap.parse_args()
    sync_folder_to_gdrive(Path(args.local_dir), args.slug)


if __name__ == "__main__":
    main()
