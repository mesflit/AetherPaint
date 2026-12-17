"""Shared service layer used by both FastAPI and zero-dependency stdlib server."""

from __future__ import annotations

import importlib.util
from typing import Any

from app.model_scanner import discover_all_models
from app.processors.image_ops import extract_lineart, remove_background, upscale_image
from app.providers.kobold_runner import find_koboldcpp_binary
from app.providers.router import dispatch_generation, enhance_prompt

VERSION = "1.0.0"


def _has_pkg(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def detect_gpu_name() -> str:
    if _has_pkg("torch"):
        try:
            import torch  # type: ignore

            if torch.cuda.is_available():
                return str(torch.cuda.get_device_name(0))
            if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
                return "Apple Silicon MPS"
        except Exception:
            pass
    if find_koboldcpp_binary():
        return "KoboldCPP Local Engine (GPU/CPU)"
    return "CPU / External AI Server"


def get_health_payload(mode: str) -> dict[str, Any]:
    return {
        "status": "ok",
        "mode": mode,
        "version": VERSION,
        "capabilities": {
            "diffusers": _has_pkg("diffusers"),
            "torch": _has_pkg("torch"),
            "gpu": detect_gpu_name(),
            "realesrgan": _has_pkg("realesrgan"),
            "rembg": _has_pkg("rembg"),
            "comfyuiProxy": True,
            "a1111Proxy": True,
        },
    }


def handle_discover_models(body: dict[str, Any]) -> dict[str, Any]:
    return discover_all_models(
        providers=body.get("providers", []),
        extra_dirs=body.get("extra_dirs", []),
    )


def handle_generate(body: dict[str, Any]) -> dict[str, Any]:
    return dispatch_generation(
        params=body.get("params", {}),
        provider=body.get("provider", {}),
        image=body.get("image"),
        mask=body.get("mask"),
    )


def handle_upscale(body: dict[str, Any]) -> dict[str, Any]:
    params = body.get("params", {})
    image = body.get("image")
    if not image:
        raise ValueError("Missing source image for upscaling.")
    out_url, w, h, engine_name = upscale_image(
        data_url=image,
        factor=int(params.get("upscaleFactor", 2)),
        model_name=str(params.get("upscaleModel", "builtin:aethersharp-tiled")),
        tile_size=int(params.get("upscaleTileSize", 512)),
    )
    return {
        "images": [out_url],
        "width": w,
        "height": h,
        "providerUsed": engine_name,
    }


def handle_remove_bg(body: dict[str, Any]) -> dict[str, Any]:
    image = body.get("image")
    if not image:
        raise ValueError("Missing source image for background removal.")
    out_url, engine_name = remove_background(image)
    return {"images": [out_url], "providerUsed": engine_name}


def handle_lineart(body: dict[str, Any]) -> dict[str, Any]:
    image = body.get("image")
    if not image:
        raise ValueError("Missing source image for lineart extraction.")
    params = body.get("params", {})
    out_url, engine_name = extract_lineart(image, threshold=int(params.get("threshold", 210)))
    return {"images": [out_url], "providerUsed": engine_name}


def handle_prompt_enhance(body: dict[str, Any]) -> dict[str, Any]:
    return enhance_prompt(
        params=body.get("params", {}),
        provider=body.get("provider", {}),
    )
