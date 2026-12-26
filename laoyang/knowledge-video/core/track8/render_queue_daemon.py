#!/usr/bin/env python3
"""《老杨魔方》Track 8 本机零粘贴自动渲染队列守护进程。"""
from __future__ import annotations

import datetime as dt
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

BASE_DIR = Path("/Users/yangfan/laoyang-render")
VENV_PY = BASE_DIR / ".venv" / "bin" / "python"
QUEUE_ROOT = BASE_DIR / "_tmp" / "_render_queue"
PENDING = QUEUE_ROOT / "pending"
RUNNING = QUEUE_ROOT / "running"
DONE = QUEUE_ROOT / "done"
FAILED = QUEUE_ROOT / "failed"
LOGS = QUEUE_ROOT / "logs"
HEARTBEAT = QUEUE_ROOT / "daemon_heartbeat.json"

POLL_SEC = 2.0


def ensure_dirs() -> None:
    for d in (PENDING, RUNNING, DONE, FAILED, LOGS):
        d.mkdir(parents=True, exist_ok=True)


def now_iso() -> str:
    return dt.datetime.now().isoformat(timespec="seconds")


def log_line(msg: str) -> None:
    line = f"[{now_iso()}] {msg}\n"
    sys.stdout.write(line)
    sys.stdout.flush()
    with (LOGS / "daemon.log").open("a", encoding="utf-8") as f:
        f.write(line)


def write_heartbeat(state: str, current_job: str = "") -> None:
    payload = {
        "pid": os.getpid(),
        "state": state,
        "current_job": current_job,
        "updated_at": now_iso(),
        "python": str(VENV_PY),
    }
    tmp = HEARTBEAT.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(HEARTBEAT)


def validate_job(data: dict) -> tuple[Path, list[str], Path]:
    script_raw = str(data.get("script", "")).strip()
    if not script_raw:
        raise ValueError("Missing 'script' field in job JSON")
    script = Path(script_raw).resolve()
    allowed_root = BASE_DIR.resolve()
    if not str(script).startswith(str(allowed_root) + os.sep):
        raise ValueError(f"Refused script outside {allowed_root}: {script}")
    if script.suffix != ".py" or not script.exists():
        raise ValueError(f"Script not found or not .py: {script}")

    args_raw = data.get("args", [])
    if not isinstance(args_raw, list) or not all(isinstance(a, str) for a in args_raw):
        raise ValueError("'args' must be a list of strings")

    cwd_raw = str(data.get("cwd", "")).strip()
    cwd = Path(cwd_raw).resolve() if cwd_raw else script.parent
    if not cwd.exists():
        cwd = script.parent
    return script, args_raw, cwd


def run_job(job_file: Path) -> None:
    job_id = job_file.stem
    running_file = RUNNING / job_file.name
    shutil.move(str(job_file), str(running_file))
    job_log = LOGS / f"{job_id}.log"
    started = time.time()
    started_iso = now_iso()

    try:
        data = json.loads(running_file.read_text(encoding="utf-8"))
        desc = str(data.get("desc", job_id))
        script, args, cwd = validate_job(data)
        cmd = [str(VENV_PY), str(script), *args]
        log_line(f"START job={job_id} desc={desc} cmd={' '.join(cmd)}")
        write_heartbeat("running", job_id)

        env = os.environ.copy()
        env["PYTHONUNBUFFERED"] = "1"
        env["PATH"] = f"/opt/homebrew/bin:/usr/local/bin:{env.get('PATH', '')}"

        with job_log.open("w", encoding="utf-8") as lf:
            lf.write(f"# job_id: {job_id}\n# desc: {desc}\n# started: {started_iso}\n# cmd: {' '.join(cmd)}\n\n")
            lf.flush()
            proc = subprocess.run(cmd, cwd=str(cwd), env=env, stdout=lf, stderr=subprocess.STDOUT)
            rc = proc.returncode

        elapsed = round(time.time() - started, 2)
        tail = job_log.read_text(encoding="utf-8", errors="replace")[-4000:]
        result = {
            "job_id": job_id,
            "desc": desc,
            "cmd": cmd,
            "exit_code": rc,
            "started_at": started_iso,
            "finished_at": now_iso(),
            "elapsed_sec": elapsed,
            "log_path": str(job_log),
            "tail_log": tail,
        }
        target_dir = DONE if rc == 0 else FAILED
        shutil.move(str(running_file), str(target_dir / job_file.name))
        (target_dir / f"{job_id}.result.json").write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        log_line(f"FINISH job={job_id} rc={rc} elapsed={elapsed}s -> {target_dir.name}/")
    except Exception as exc:  # noqa: BLE001
        elapsed = round(time.time() - started, 2)
        err_result = {
            "job_id": job_id,
            "exit_code": -1,
            "error": str(exc),
            "started_at": started_iso,
            "finished_at": now_iso(),
            "elapsed_sec": elapsed,
            "log_path": str(job_log),
        }
        if running_file.exists():
            shutil.move(str(running_file), str(FAILED / job_file.name))
        (FAILED / f"{job_id}.result.json").write_text(
            json.dumps(err_result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        log_line(f"ERROR job={job_id} err={exc}")
    finally:
        write_heartbeat("idle", "")


def main() -> None:
    ensure_dirs()
    log_line(f"DAEMON STARTED pid={os.getpid()} queue={QUEUE_ROOT}")
    write_heartbeat("idle", "")
    while True:
        try:
            jobs = sorted(PENDING.glob("*.json"))
            if jobs:
                for jf in jobs:
                    run_job(jf)
            else:
                write_heartbeat("idle", "")
        except KeyboardInterrupt:
            log_line("DAEMON STOPPED by KeyboardInterrupt")
            break
        except Exception as exc:  # noqa: BLE001
            log_line(f"LOOP ERROR: {exc}")
        time.sleep(POLL_SEC)


if __name__ == "__main__":
    main()
