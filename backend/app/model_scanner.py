"""
Local & Remote AI Model Discovery Engine.
Scans local filesystem directories for .safetensors, .ckpt, .gguf, .onnx, .pth models
(reading .safetensors header metadata without requiring PyTorch) and probes live local
AI servers (ComfyUI, Automatic1111/Forge, Ollama, KoboldCPP/LM Studio).
"""

from __future__ import annotations

import json
import os
import struct
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

MODEL_EXTENSIONS = {
    ".safetensors",
    ".ckpt",
    ".gguf",
    ".onnx",
    ".pth",
    ".pt",
    ".bin",
}

DEFAULT_SEARCH_DIRS = [
    "~/models",
    "~/ComfyUI/models",
    "~/stable-diffusion-webui/models",
    "~/stable-diffusion-webui-forge/models",
    "./models",
]


def _http_get_json(url: str, timeout: float = 2.0) -> Any | None:
    try:
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode("utf-8", errors="ignore"))
    except Exception:
        return None
    return None


def inspect_safetensors_arch(path: Path) -> tuple[str, str]:
    """
    Lightweight pure-Python inspection of .safetensors header to infer model kind
    (checkpoint / lora / controlnet / vae) and architecture (Flux / SDXL / SD3 / SD1.5).
    """
    try:
        with open(path, "rb") as f:
            header_len_bytes = f.read(8)
            if len(header_len_bytes) < 8:
                return "checkpoint", "Safetensors"
            header_len = struct.unpack("<Q", header_len_bytes)[0]
            if header_len > 16 * 1024 * 1024:
                return "checkpoint", "Safetensors"
            header = json.loads(f.read(header_len).decode("utf-8", errors="ignore"))
        keys = list(header.keys())
        sample = " ".join(keys[:120]).lower()
        meta = header.get("__metadata__", {})
        arch_hint = str(meta.get("modelspec.architecture", "")).lower()

        if "lora_unet" in sample or "lora_te" in sample or "lora" in path.name.lower():
            kind = "lora"
        elif "control_model" in sample or "controlnet" in path.name.lower():
            kind = "controlnet"
        elif "first_stage_model" not in sample and ("encoder.conv_in" in sample or "vae" in path.name.lower()):
            kind = "vae"
        else:
            kind = "checkpoint"

        if "flux" in arch_hint or "double_blocks" in sample or "flux" in path.name.lower():
            arch = "Flux"
        elif "sd3" in arch_hint or "joint_blocks" in sample:
            arch = "SD3.5"
        elif "xl" in arch_hint or "conditioner.embedders.1" in sample or "sdxl" in path.name.lower():
            arch = "SDXL"
        elif "lcm" in path.name.lower():
            arch = "SD1.5 LCM"
        else:
            arch = "SD1.5 / Diffusion"
        return kind, arch
    except Exception:
        return "checkpoint", "Safetensors"


def scan_local_directories(extra_dirs: list[str] | None = None) -> list[dict[str, Any]]:
    seen_paths: set[str] = set()
    models: list[dict[str, Any]] = []

    dirs_to_scan = list(DEFAULT_SEARCH_DIRS)
    env_dirs = os.environ.get("AETHERPAINT_MODEL_DIRS", "")
    if env_dirs:
        dirs_to_scan.extend([d.strip() for d in env_dirs.split(os.pathsep) if d.strip()])
    if extra_dirs:
        dirs_to_scan.extend(extra_dirs)

    for raw_dir in dirs_to_scan:
        root = Path(raw_dir).expanduser()
        if not root.exists() or not root.is_dir():
            continue
        _scan_dir(root, seen_paths, models)

    # Also shallow-scan immediate sibling folders inside the workspace so existing local
    # checkpoints (.safetensors / .gguf) work out of the box without manual path typing.
    repo_root = Path(__file__).resolve().parents[2]
    if repo_root.parent.is_dir():
        try:
            for sibling in repo_root.parent.iterdir():
                if sibling.is_dir() and sibling != repo_root and not sibling.name.startswith("."):
                    _scan_dir(sibling, seen_paths, models, max_depth=1)
        except OSError:
            pass

    return models


def _scan_dir(
    root: Path,
    seen_paths: set[str],
    models: list[dict[str, Any]],
    max_depth: int = 4,
) -> None:
    root_depth = len(root.parts)
    for current_root, dirnames, files in os.walk(root):
        cur_path = Path(current_root)
        if len(cur_path.parts) - root_depth >= max_depth:
            dirnames[:] = []
        dirnames[:] = [
            d for d in dirnames if not d.startswith(".") and d not in {"node_modules", "__pycache__", "venv", ".venv"}
        ]
        for fname in files:
            fpath = cur_path / fname
            ext = fpath.suffix.lower()
            if ext not in MODEL_EXTENSIONS:
                continue
            resolved = str(fpath.resolve())
            if resolved in seen_paths:
                continue
            seen_paths.add(resolved)

            try:
                size_mb = round(fpath.stat().st_size / (1024 * 1024), 1)
            except OSError:
                size_mb = 0.0

            lower_full = resolved.lower()
            if ext == ".gguf":
                kind, arch = "llm", "GGUF Local LLM"
            elif ext == ".onnx":
                kind = "bg-remove" if ("rmbg" in lower_full or "u2net" in lower_full or "birefnet" in lower_full) else "upscaler"
                arch = "ONNX"
            elif ext in {".pth", ".pt"} and ("esrgan" in lower_full or "swinir" in lower_full or "upscal" in lower_full):
                kind, arch = "upscaler", "Real-ESRGAN / PyTorch"
            elif ext == ".safetensors":
                kind, arch = inspect_safetensors_arch(fpath)
            else:
                kind = "lora" if "lora" in lower_full else "checkpoint"
                arch = ext.lstrip(".").upper()

            models.append(
                {
                    "id": f"local:{resolved}",
                    "name": fpath.name,
                    "providerId": "local-bridge",
                    "providerType": "local-bridge",
                    "kind": kind,
                    "architecture": arch,
                    "path": resolved,
                    "sizeMb": size_mb,
                }
            )


def discover_all_models(
    providers: list[dict[str, Any]],
    extra_dirs: list[str] | None = None,
) -> dict[str, Any]:
    models: list[dict[str, Any]] = []
    provider_statuses: dict[str, str] = {"local-bridge": "online"}

    # 1. Built-in local processors (always ready)
    models.extend(
        [
            {
                "id": "builtin:aethersharp-tiled",
                "name": "AetherSharp Tiled Upscaler (2x–8x, Built-in)",
                "providerId": "local-bridge",
                "providerType": "local-bridge",
                "kind": "upscaler",
                "architecture": "Tiled Lanczos + Edge Enhance",
            },
            {
                "id": "builtin:realesrgan-x4plus",
                "name": "Real-ESRGAN x4plus / Anime6B",
                "providerId": "local-bridge",
                "providerType": "local-bridge",
                "kind": "upscaler",
                "architecture": "Real-ESRGAN",
            },
            {
                "id": "builtin:smart-bg-remove",
                "name": "Smart Background Remover (rembg / Edge-Matte)",
                "providerId": "local-bridge",
                "providerType": "local-bridge",
                "kind": "bg-remove",
                "architecture": "BiRefNet / Fallback",
            },
        ]
    )

    # 2. Scan local filesystem model directories
    models.extend(scan_local_directories(extra_dirs))

    # 3. Probe configured local/remote providers
    for p in providers:
        pid = p.get("id", "")
        ptype = p.get("type", "")
        enabled = p.get("enabled", True)
        base_url = str(p.get("baseUrl", "")).rstrip("/")
        if not enabled or ptype == "local-bridge":
            continue

        if ptype == "comfyui":
            info = _http_get_json(f"{base_url}/object_info/CheckpointLoaderSimple")
            if info:
                provider_statuses[pid] = "online"
                ckpts = info.get("CheckpointLoaderSimple", {}).get("input", {}).get("required", {}).get("ckpt_name", [[]])[0]
                for name in ckpts:
                    models.append(
                        {
                            "id": f"{pid}:{name}",
                            "name": name,
                            "providerId": pid,
                            "providerType": "comfyui",
                            "kind": "checkpoint",
                            "architecture": "ComfyUI",
                        }
                    )
                lora_info = _http_get_json(f"{base_url}/object_info/LoraLoader")
                if lora_info:
                    loras = lora_info.get("LoraLoader", {}).get("input", {}).get("required", {}).get("lora_name", [[]])[0]
                    for lname in loras:
                        models.append(
                            {
                                "id": f"{pid}:lora:{lname}",
                                "name": lname,
                                "providerId": pid,
                                "providerType": "comfyui",
                                "kind": "lora",
                                "architecture": "ComfyUI LoRA",
                            }
                        )
            else:
                provider_statuses[pid] = "offline"

        elif ptype == "a1111":
            sd_models = _http_get_json(f"{base_url}/sdapi/v1/sd-models")
            if isinstance(sd_models, list):
                provider_statuses[pid] = "online"
                for m in sd_models:
                    name = m.get("model_name") or m.get("title") or "unknown"
                    models.append(
                        {
                            "id": f"{pid}:{name}",
                            "name": name,
                            "providerId": pid,
                            "providerType": "a1111",
                            "kind": "checkpoint",
                            "architecture": "A1111 / Forge",
                        }
                    )
                loras = _http_get_json(f"{base_url}/sdapi/v1/loras")
                if isinstance(loras, list):
                    for l in loras:
                        lname = l.get("name") or l.get("alias")
                        if lname:
                            models.append(
                                {
                                    "id": f"{pid}:lora:{lname}",
                                    "name": lname,
                                    "providerId": pid,
                                    "providerType": "a1111",
                                    "kind": "lora",
                                    "architecture": "A1111 LoRA",
                                }
                            )
            else:
                provider_statuses[pid] = "offline"

        elif ptype == "ollama":
            tags = _http_get_json(f"{base_url}/api/tags")
            if isinstance(tags, dict):
                provider_statuses[pid] = "online"
                for m in tags.get("models", []):
                    models.append(
                        {
                            "id": f"{pid}:{m.get('name', '')}",
                            "name": m.get("name", "ollama-model"),
                            "providerId": pid,
                            "providerType": "ollama",
                            "kind": "llm",
                            "architecture": "Ollama LLM",
                        }
                    )
            else:
                provider_statuses[pid] = "offline"

        elif ptype == "koboldcpp":
            kinfo = _http_get_json(f"{base_url}/api/v1/model")
            if isinstance(kinfo, dict) and kinfo.get("result"):
                provider_statuses[pid] = "online"
                models.append(
                    {
                        "id": f"{pid}:{kinfo['result']}",
                        "name": str(kinfo["result"]),
                        "providerId": pid,
                        "providerType": "koboldcpp",
                        "kind": "llm",
                        "architecture": "KoboldCPP",
                    }
                )
            else:
                provider_statuses[pid] = "offline"

        else:
            # Cloud / Custom API
            has_key = bool(p.get("apiKey"))
            provider_statuses[pid] = "online" if has_key or ptype == "custom" else "offline"
            if p.get("defaultModel"):
                models.append(
                    {
                        "id": f"{pid}:{p['defaultModel']}",
                        "name": p["defaultModel"],
                        "providerId": pid,
                        "providerType": ptype,
                        "kind": "cloud",
                        "architecture": ptype.upper(),
                    }
                )

    return {"models": models, "provider_statuses": provider_statuses}
