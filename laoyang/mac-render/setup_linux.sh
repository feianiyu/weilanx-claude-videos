#!/usr/bin/env bash
# 老杨魔方 · 云端 Linux / AgentMuse 一键环境初始化脚本
# 用法：bash laoyang/mac-render/setup_linux.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ASSETS_DIR="$REPO_ROOT/laoyang/knowledge-video/core/assets"
mkdir -p "$ASSETS_DIR" "$REPO_ROOT/outbox"

echo "==> [1/4] 检查系统依赖 (ffmpeg / python3)"
if ! command -v ffmpeg >/dev/null 2>&1; then
  if command -v apt-get >/dev/null 2>&1; then
    SUDO=""
    [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1 && SUDO="sudo"
    $SUDO apt-get update -qq
    $SUDO apt-get install -y -qq ffmpeg fonts-noto-cjk
  else
    echo "ERROR: 请先安装 ffmpeg" >&2
    exit 1
  fi
fi

PY_BIN="${LAOYANG_PYTHON:-python3}"
echo "==> [2/4] 安装 Python 渲染依赖 (playwright / numpy / requests)"
"$PY_BIN" -m pip install -q --upgrade pip
"$PY_BIN" -m pip install -q playwright numpy requests

echo "==> [3/4] 安装 Playwright Chromium 及系统共享库"
"$PY_BIN" -m playwright install chromium
if command -v apt-get >/dev/null 2>&1; then
  "$PY_BIN" -m playwright install-deps chromium || true
fi

echo "==> [4/4] 校验中文字体 (NotoSansSC.ttf)"
if [ ! -f "$ASSETS_DIR/NotoSansSC.ttf" ]; then
  echo "    下载 NotoSansSC-Bold / Black 字体..."
  curl -fsSL "https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf" -o "$ASSETS_DIR/NotoSansSC.ttf"
fi
[ ! -f "$ASSETS_DIR/NotoSansSC-Bold.ttf" ] && cp "$ASSETS_DIR/NotoSansSC.ttf" "$ASSETS_DIR/NotoSansSC-Bold.ttf"
[ ! -f "$ASSETS_DIR/NotoSansSC-Black.ttf" ] && cp "$ASSETS_DIR/NotoSansSC.ttf" "$ASSETS_DIR/NotoSansSC-Black.ttf"

echo "==> 运行环境自检..."
"$PY_BIN" - <<'PYEOF'
import asyncio, shutil, numpy
from playwright.async_api import async_playwright

assert shutil.which("ffmpeg"), "ffmpeg missing"

async def test_browser():
    async with async_playwright() as p:
        br = await p.chromium.launch(args=["--no-sandbox", "--disable-gpu"])
        pg = await br.new_page(viewport={"width": 1080, "height": 1920})
        await pg.set_content("<html><body style='background:#071219;color:#F59B23'>OK</body></html>")
        await br.close()

asyncio.run(test_browser())
print("AGENTMUSE_ENV_READY")
PYEOF

if [ -z "${VOLC_API_KEY:-}" ] || [ -z "${VOLC_SPEAKER_ID:-}" ]; then
  echo "NOTICE: 尚未检测到 VOLC_API_KEY / VOLC_SPEAKER_ID 环境变量，渲染前请先导出或在仓库根目录创建 .env"
fi
