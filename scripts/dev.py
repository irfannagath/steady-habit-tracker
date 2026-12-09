"""Run the API and the Vite dev server together."""

from __future__ import annotations

import argparse
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _spawn(args: list[str], cwd: Path) -> subprocess.Popen[bytes]:
    kwargs: dict = {}
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    return subprocess.Popen(args, cwd=cwd, **kwargs)


def _stop(proc: subprocess.Popen[bytes]) -> None:
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.call(
            ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return
    proc.send_signal(signal.SIGTERM)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lan", action="store_true", help="Allow access from devices on your network")
    args = parser.parse_args()
    web_host = "0.0.0.0" if args.lan else "127.0.0.1"

    api = _spawn(
        [
            "uv",
            "run",
            "uvicorn",
            "app.main:app",
            "--reload",
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
        ],
        ROOT / "backend",
    )
    try:
        web = _spawn(
            ["npm.cmd" if os.name == "nt" else "npm", "run", "dev", "--", "--host", web_host, "--port", "5173"],
            ROOT / "frontend",
        )
    except OSError:
        _stop(api)
        raise
    print("API http://127.0.0.1:8000    UI http://127.0.0.1:5173", flush=True)
    try:
        while True:
            if api.poll() is not None or web.poll() is not None:
                code = api.poll() if api.poll() is not None else web.poll()
                return int(code or 1)
            time.sleep(0.4)
    except KeyboardInterrupt:
        return 0
    finally:
        _stop(web)
        _stop(api)


if __name__ == "__main__":
    sys.exit(main())
