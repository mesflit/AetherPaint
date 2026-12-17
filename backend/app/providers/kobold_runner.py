"""
Zero-Install Local Diffusion Worker powered by KoboldCPP.
Allows AetherPaint to run local .safetensors / .ckpt Stable Diffusion models
(txt2img, img2img, inpaint, outpaint) directly via a local `koboldcpp` binary
with GPU acceleration — without requiring PyTorch or Diffusers installation.
"""

from __future__ import annotations

import atexit
import json
import os
import shutil
import signal
import subprocess
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any


def find_koboldcpp_binary() -> str | None:
    env_bin = os.environ.get("AETHERPAINT_KOBOLDCPP", "").strip()
    if env_bin and Path(env_bin).is_file() and os.access(env_bin, os.X_OK):
        return str(Path(env_bin).resolve())

    which_bin = shutil.which("koboldcpp")
    if which_bin:
        return which_bin

    repo_root = Path(__file__).resolve().parents[3]
    candidates = [
        repo_root / "koboldcpp",
        repo_root / "backend" / "koboldcpp",
        repo_root.parent / "koboldcpp",
    ]
    # Also scan immediate sibling directories inside workspace (e.g. ../LocalAI/koboldcpp)
    if repo_root.parent.is_dir():
        try:
            for child in repo_root.parent.iterdir():
                if child.is_dir() and not child.name.startswith("."):
                    candidates.append(child / "koboldcpp")
        except OSError:
            pass

    for c in candidates:
        if c.is_file() and os.access(c, os.X_OK):
            return str(c.resolve())
    return None


class KoboldImageWorker:
    """Manages an on-demand local KoboldCPP Stable Diffusion server on port 7866."""

    def __init__(self, port: int = 7866) -> None:
        self.port = port
        self.base_url = f"http://127.0.0.1:{port}"
        self._lock = threading.Lock()
        self._proc: subprocess.Popen[bytes] | None = None
        self._loaded_model: str | None = None
        atexit.register(self.stop)

    def _is_ready(self) -> bool:
        try:
            with urllib.request.urlopen(f"{self.base_url}/api/extra/version", timeout=1.5) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="ignore"))
                return bool(data.get("txt2img"))
        except Exception:
            return False

    def stop(self) -> None:
        if self._proc and self._proc.poll() is None:
            try:
                os.killpg(self._proc.pid, signal.SIGTERM)
                self._proc.wait(timeout=8)
            except Exception:
                try:
                    os.killpg(self._proc.pid, signal.SIGKILL)
                except Exception:
                    pass
        self._proc = None
        self._loaded_model = None

    def ensure_running(self, model_path: str) -> str:
        resolved = str(Path(model_path).expanduser().resolve())
        if not Path(resolved).is_file():
            raise RuntimeError(f"Local model file not found: {resolved}")

        with self._lock:
            if (
                self._proc
                and self._proc.poll() is None
                and self._loaded_model == resolved
                and self._is_ready()
            ):
                return self.base_url

            binary = find_koboldcpp_binary()
            if not binary:
                raise RuntimeError(
                    "No local inference backend found. Install Diffusers (`requirements-ai.txt`) "
                    "or place a `koboldcpp` binary in PATH / project folder."
                )

            self.stop()

            # Prefer GPU acceleration if CUDA/ROCm or Vulkan is available
            has_gpu_accel = Path("/opt/rocm").exists() or Path("/dev/nvidia0").exists() or Path("/dev/kfd").exists()
            cmd = [
                binary,
                "--skiplauncher",
                "--quiet",
                "--host",
                "127.0.0.1",
                "--port",
                str(self.port),
                "--threads",
                str(min(8, os.cpu_count() or 4)),
                "--sdmodel",
                resolved,
                "--sdflashattention",
                "--sdquant",
                "1",
                "--sdclipdevice",
                "main",
            ]
            if has_gpu_accel:
                cmd.extend(["--usecuda", "0"])

            print(f"[AetherPaint] Launching KoboldCPP Image Worker for {Path(resolved).name} on :{self.port} ...")
            self._proc = subprocess.Popen(
                cmd,
                start_new_session=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            self._loaded_model = resolved

            # Wait up to 90s for weights to load into VRAM
            deadline = time.time() + 90.0
            while time.time() < deadline:
                if self._proc.poll() is not None:
                    self._loaded_model = None
                    raise RuntimeError("KoboldCPP exited unexpectedly while loading the model.")
                if self._is_ready():
                    print(f"[AetherPaint] KoboldCPP Image Worker ready on {self.base_url}")
                    return self.base_url
                time.sleep(0.6)

            self.stop()
            raise RuntimeError("Timed out waiting for KoboldCPP to load the diffusion model.")


kobold_worker = KoboldImageWorker(port=int(os.environ.get("AETHERPAINT_KOBOLD_PORT", "7866")))
