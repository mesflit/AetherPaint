"""
Universal AI Provider Router.
Dispatches generation, inpainting, outpainting, and prompt-enhancement jobs to:
- ComfyUI (built-in workflows OR arbitrary user-supplied workflow JSON)
- Automatic1111 / Forge / SD.Next
- Direct Local Diffusers (.safetensors / HuggingFace models on CUDA / ROCm / MPS / CPU)
- Local LLMs (Ollama, KoboldCPP, LM Studio)
- Cloud & Custom APIs (OpenAI, Google Gemini/Imagen, Fal.ai, Replicate, Stability, Custom)
"""

from __future__ import annotations

import base64
import io
import json
import random
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image

from app.model_scanner import scan_local_directories
from app.processors.image_ops import decode_data_url, encode_data_url, prepare_outpaint
from app.providers.kobold_runner import find_koboldcpp_binary, kobold_worker


def _strip_prefix(data_url: str | None) -> str | None:
    if not data_url:
        return None
    return data_url.split(",", 1)[1] if "," in data_url else data_url


def _post_json(
    url: str,
    payload: dict[str, Any],
    headers: dict[str, str] | None = None,
    timeout: float = 180.0,
) -> Any:
    hdrs = {"Content-Type": "application/json", "Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=hdrs, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", errors="ignore"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"HTTP {e.code} from {url}: {body[:400]}") from e


def _get_bytes(url: str, timeout: float = 60.0) -> bytes:
    with urllib.request.urlopen(url, timeout=timeout) as resp:
        return resp.read()


def _upload_image_comfyui(base_url: str, data_url: str, filename: str) -> str:
    img_bytes = base64.b64decode(_strip_prefix(data_url) or "")
    boundary = f"----AetherPaintBoundary{int(time.time() * 1000)}"
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="image"; filename="{filename}"\r\n'
        f"Content-Type: image/png\r\n\r\n"
    ).encode("utf-8") + img_bytes + f"\r\n--{boundary}\r\n" \
        'Content-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n' \
        f"--{boundary}--\r\n".encode("utf-8")

    req = urllib.request.Request(
        f"{base_url}/upload/image",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        res = json.loads(resp.read().decode("utf-8"))
        return str(res.get("name", filename))


def run_comfyui(
    params: dict[str, Any],
    provider: dict[str, Any],
    image: str | None = None,
    mask: str | None = None,
) -> dict[str, Any]:
    base_url = str(provider.get("baseUrl", "http://127.0.0.1:8188")).rstrip("/")
    mode = params.get("mode", "txt2img")
    seed = int(params.get("seed", -1))
    if seed < 0:
        seed = random.randint(1, 2**31 - 1)

    ckpt = params.get("model") or provider.get("defaultModel") or "v1-5-pruned-emaonly.safetensors"
    if ":" in ckpt and not Path(ckpt).exists():
        ckpt = ckpt.split(":", 1)[1]

    prompt_text = params.get("prompt", "")
    neg_text = params.get("negativePrompt", "")
    steps = int(params.get("steps", 20))
    cfg = float(params.get("cfgScale", 7.0))
    denoise = float(params.get("denoiseStrength", 0.65))
    width = max(64, int(params.get("width", 1024)))
    height = max(64, int(params.get("height", 1024)))
    sampler = str(params.get("sampler", "euler")).lower().replace(" ", "_")
    scheduler = str(params.get("scheduler", "normal")).lower()

    custom_wf = params.get("customWorkflowJson")
    if custom_wf and str(custom_wf).strip():
        workflow = json.loads(custom_wf)
        # Smart placeholder substitution for custom user ComfyUI workflows
        wf_str = json.dumps(workflow)
        wf_str = (
            wf_str.replace("__PROMPT__", prompt_text.replace('"', '\\"'))
            .replace("__NEGATIVE__", neg_text.replace('"', '\\"'))
            .replace('"__SEED__"', str(seed))
            .replace("__MODEL__", ckpt.replace('"', '\\"'))
        )
        workflow = json.loads(wf_str)
    else:
        # Built-in clean ComfyUI workflow supporting txt2img, img2img, and inpaint
        workflow: dict[str, Any] = {
            "4": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ckpt}},
            "6": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt_text, "clip": ["4", 1]}},
            "7": {"class_type": "CLIPTextEncode", "inputs": {"text": neg_text, "clip": ["4", 1]}},
            "8": {"class_type": "VAEDecode", "inputs": {"samples": ["3", 0], "vae": ["4", 2]}},
            "9": {"class_type": "SaveImage", "inputs": {"filename_prefix": "AetherPaint", "images": ["8", 0]}},
        }
        if mode in {"img2img", "inpaint", "outpaint"} and image:
            uploaded_img = _upload_image_comfyui(base_url, image, "aether_input.png")
            workflow["10"] = {"class_type": "LoadImage", "inputs": {"image": uploaded_img}}
            workflow["11"] = {"class_type": "VAEEncode", "inputs": {"pixels": ["10", 0], "vae": ["4", 2]}}
            latent_ref = ["11", 0]
            if mode in {"inpaint", "outpaint"} and mask:
                uploaded_mask = _upload_image_comfyui(base_url, mask, "aether_mask.png")
                workflow["12"] = {"class_type": "LoadImage", "inputs": {"image": uploaded_mask}}
                workflow["13"] = {"class_type": "ImageToMask", "inputs": {"image": ["12", 0], "channel": "red"}}
                workflow["14"] = {
                    "class_type": "SetLatentNoiseMask",
                    "inputs": {"samples": ["11", 0], "mask": ["13", 0]},
                }
                latent_ref = ["14", 0]
            eff_denoise = denoise
        else:
            workflow["5"] = {
                "class_type": "EmptyLatentImage",
                "inputs": {"width": width, "height": height, "batch_size": int(params.get("batchSize", 1))},
            }
            latent_ref = ["5", 0]
            eff_denoise = 1.0

        workflow["3"] = {
            "class_type": "KSampler",
            "inputs": {
                "seed": seed,
                "steps": steps,
                "cfg": cfg,
                "sampler_name": sampler if sampler in {"euler", "euler_ancestral", "dpmpp_2m", "dpmpp_sde", "ddim", "lcm"} else "euler",
                "scheduler": scheduler if scheduler in {"normal", "karras", "exponential", "simple", "sgm_uniform"} else "normal",
                "denoise": eff_denoise,
                "model": ["4", 0],
                "positive": ["6", 0],
                "negative": ["7", 0],
                "latent_image": latent_ref,
            },
        }

    queued = _post_json(f"{base_url}/prompt", {"prompt": workflow})
    prompt_id = queued.get("prompt_id")
    if not prompt_id:
        raise RuntimeError(f"ComfyUI rejected workflow: {queued}")

    # Poll ComfyUI history until completion
    deadline = time.time() + 240.0
    images_out: list[str] = []
    while time.time() < deadline:
        time.sleep(0.6)
        hist_raw = _get_bytes(f"{base_url}/history/{prompt_id}")
        hist = json.loads(hist_raw.decode("utf-8"))
        if prompt_id in hist:
            outputs = hist[prompt_id].get("outputs", {})
            for node_out in outputs.values():
                for img_meta in node_out.get("images", []):
                    q = urllib.parse.urlencode(
                        {
                            "filename": img_meta["filename"],
                            "subfolder": img_meta.get("subfolder", ""),
                            "type": img_meta.get("type", "output"),
                        }
                    )
                    raw_png = _get_bytes(f"{base_url}/view?{q}")
                    images_out.append("data:image/png;base64," + base64.b64encode(raw_png).decode("ascii"))
            break

    if not images_out:
        raise RuntimeError("ComfyUI finished without returning output images.")

    return {
        "images": images_out,
        "seed": seed,
        "providerUsed": f"ComfyUI ({ckpt})",
    }


def run_a1111(
    params: dict[str, Any],
    provider: dict[str, Any],
    image: str | None = None,
    mask: str | None = None,
) -> dict[str, Any]:
    base_url = str(provider.get("baseUrl", "http://127.0.0.1:7860")).rstrip("/")
    mode = params.get("mode", "txt2img")
    is_img = mode in {"img2img", "inpaint", "outpaint"} and bool(image)
    endpoint = f"{base_url}/sdapi/v1/img2img" if is_img else f"{base_url}/sdapi/v1/txt2img"

    # Inject LoRA syntax if selected
    prompt_text = params.get("prompt", "")
    for lora in params.get("loras", []):
        lname = lora.get("name", "")
        lweight = lora.get("weight", 0.8)
        if lname and f"<lora:{lname}" not in prompt_text:
            prompt_text = f"{prompt_text}, <lora:{lname}:{lweight}>"

    payload: dict[str, Any] = {
        "prompt": prompt_text,
        "negative_prompt": params.get("negativePrompt", ""),
        "width": int(params.get("width", 1024)),
        "height": int(params.get("height", 1024)),
        "steps": int(params.get("steps", 20)),
        "cfg_scale": float(params.get("cfgScale", 7.0)),
        "sampler_name": params.get("sampler", "Euler a"),
        "seed": int(params.get("seed", -1)),
        "batch_size": int(params.get("batchSize", 1)),
    }

    if params.get("model"):
        model_name = str(params["model"]).split(":", 1)[-1]
        payload["override_settings"] = {"sd_model_checkpoint": model_name}

    if is_img:
        payload["init_images"] = [_strip_prefix(image)]
        payload["denoising_strength"] = float(params.get("denoiseStrength", 0.65))
        if mode in {"inpaint", "outpaint"} and mask:
            payload["mask"] = _strip_prefix(mask)
            payload["inpainting_fill"] = 1
            payload["inpaint_full_res"] = True

    res = _post_json(endpoint, payload)
    imgs = [
        b if b.startswith("data:") else f"data:image/png;base64,{b}"
        for b in res.get("images", [])
    ]
    return {
        "images": imgs,
        "providerUsed": provider.get("name", "Automatic1111 / Forge"),
    }


def run_kobold_sd(
    params: dict[str, Any],
    base_url: str,
    model_label: str,
    image: str | None = None,
    mask: str | None = None,
) -> dict[str, Any]:
    """Runs txt2img / img2img / inpaint against KoboldCPP's A1111-compatible SD API."""
    mode = params.get("mode", "txt2img")
    is_img = mode in {"img2img", "inpaint", "outpaint"} and bool(image)
    endpoint = f"{base_url.rstrip('/')}/sdapi/v1/img2img" if is_img else f"{base_url.rstrip('/')}/sdapi/v1/txt2img"

    # Clamp dimensions to multiples of 64 (KoboldCPP SD requirement)
    raw_w = int(params.get("width", 512))
    raw_h = int(params.get("height", 512))
    # Cap SD1.5 generation at 768 max side to avoid OOM/distortion (then user can upscale 2x/4x/8x!)
    max_side = 1024 if "xl" in model_label.lower() or "flux" in model_label.lower() else 768
    scale = min(1.0, max_side / max(raw_w, raw_h, 1))
    w = max(256, int(round((raw_w * scale) / 64.0)) * 64)
    h = max(256, int(round((raw_h * scale) / 64.0)) * 64)

    is_lcm = "lcm" in model_label.lower()
    steps = int(params.get("steps", 6 if is_lcm else 20))
    cfg = float(params.get("cfgScale", 1.8 if is_lcm else 7.0))
    sampler = str(params.get("sampler", "lcm" if is_lcm else "euler_a")).lower()
    sampler_map = {
        "euler": "euler",
        "euler_ancestral": "euler_a",
        "euler a": "euler_a",
        "dpmpp_2m": "dpm++2m",
        "dpmpp_sde": "dpm++2m",
        "lcm": "lcm",
        "ddim": "euler",
    }
    k_sampler = "lcm" if is_lcm and steps <= 12 else sampler_map.get(sampler, "euler_a")
    if is_lcm and cfg > 3.5:
        cfg = 1.8
    if is_lcm and steps > 12:
        steps = 8

    seed = int(params.get("seed", -1))
    if seed < 0:
        seed = random.randint(1, 2**31 - 1)

    payload: dict[str, Any] = {
        "prompt": params.get("prompt", "") or "detailed illustration, crisp lineart",
        "negative_prompt": params.get("negativePrompt", "blurry, lowres, watermark"),
        "width": w,
        "height": h,
        "steps": steps,
        "cfg_scale": cfg,
        "sampler_name": k_sampler,
        "seed": seed,
    }
    if is_img:
        payload["init_images"] = [_strip_prefix(image)]
        payload["denoising_strength"] = float(params.get("denoiseStrength", 0.65))
        if mode in {"inpaint", "outpaint"} and mask:
            payload["mask"] = _strip_prefix(mask)

    res = _post_json(endpoint, payload, timeout=240.0)
    imgs = [
        b if b.startswith("data:") else f"data:image/png;base64,{b}"
        for b in res.get("images", [])
    ]
    return {
        "images": imgs,
        "seed": seed,
        "width": w,
        "height": h,
        "providerUsed": f"KoboldCPP Local ({Path(model_label).stem})",
    }


def run_local_diffusers(
    params: dict[str, Any],
    image: str | None = None,
    mask: str | None = None,
) -> dict[str, Any]:
    """
    Direct local execution for .safetensors / .ckpt / HuggingFace models:
    1. Uses PyTorch Diffusers when installed.
    2. Automatically falls back to local KoboldCPP GPU worker when `koboldcpp` binary is available!
    """
    model_id = str(params.get("model", "")).replace("local:", "").strip()
    if not model_id or model_id == "auto":
        # Auto-pick the first discovered local checkpoint (preferring fast LCM models first)
        local_models = [m for m in scan_local_directories() if m.get("kind") == "checkpoint" and m.get("path")]
        if local_models:
            local_models.sort(key=lambda m: (0 if "lcm" in m["name"].lower() else 1, m["name"]))
            model_id = str(local_models[0]["path"])

    try:
        import torch  # type: ignore
        from diffusers import (  # type: ignore
            AutoPipelineForImage2Image,
            AutoPipelineForInpainting,
            AutoPipelineForText2Image,
            StableDiffusionPipeline,
            StableDiffusionXLPipeline,
        )
        has_diffusers = True
    except ImportError:
        has_diffusers = False

    if not has_diffusers:
        if find_koboldcpp_binary() and model_id and Path(model_id).is_file():
            worker_url = kobold_worker.ensure_running(model_id)
            return run_kobold_sd(params, worker_url, model_id, image, mask)
        raise RuntimeError(
            "Direct local generation requires either a `koboldcpp` binary + local .safetensors model, "
            "or PyTorch/Diffusers (`backend/requirements-ai.txt`), or ComfyUI / Automatic1111."
        )

    device = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")
    dtype = torch.float16 if device != "cpu" else torch.float32
    if not model_id or model_id == "auto":
        raise RuntimeError("Please select a local .safetensors file or HuggingFace model ID.")

    mode = params.get("mode", "txt2img")
    is_single_file = model_id.endswith(".safetensors") or model_id.endswith(".ckpt")
    is_xl = "xl" in model_id.lower()

    if is_single_file:
        cls = StableDiffusionXLPipeline if is_xl else StableDiffusionPipeline
        pipe = cls.from_single_file(model_id, torch_dtype=dtype).to(device)
    elif mode in {"inpaint", "outpaint"} and image and mask:
        pipe = AutoPipelineForInpainting.from_pretrained(model_id, torch_dtype=dtype).to(device)
    elif mode == "img2img" and image:
        pipe = AutoPipelineForImage2Image.from_pretrained(model_id, torch_dtype=dtype).to(device)
    else:
        pipe = AutoPipelineForText2Image.from_pretrained(model_id, torch_dtype=dtype).to(device)

    seed = int(params.get("seed", -1))
    if seed < 0:
        seed = random.randint(1, 2**31 - 1)
    gen = torch.Generator(device=device).manual_seed(seed)

    kwargs: dict[str, Any] = {
        "prompt": params.get("prompt", ""),
        "negative_prompt": params.get("negativePrompt", ""),
        "num_inference_steps": int(params.get("steps", 20)),
        "guidance_scale": float(params.get("cfgScale", 7.0)),
        "generator": gen,
        "num_images_per_prompt": int(params.get("batchSize", 1)),
    }
    if mode in {"inpaint", "outpaint"} and image and mask and not is_single_file:
        kwargs["image"] = decode_data_url(image).convert("RGB")
        kwargs["mask_image"] = decode_data_url(mask).convert("L")
        kwargs["strength"] = float(params.get("denoiseStrength", 0.75))
    elif mode == "img2img" and image and not is_single_file:
        kwargs["image"] = decode_data_url(image).convert("RGB")
        kwargs["strength"] = float(params.get("denoiseStrength", 0.65))
    else:
        kwargs["width"] = int(params.get("width", 512 if not is_xl else 1024))
        kwargs["height"] = int(params.get("height", 512 if not is_xl else 1024))

    result = pipe(**kwargs)
    out_images = [encode_data_url(im.convert("RGBA")) for im in result.images]
    return {
        "images": out_images,
        "seed": seed,
        "providerUsed": f"Local Diffusers ({device})",
    }


def run_cloud_provider(
    params: dict[str, Any],
    provider: dict[str, Any],
    image: str | None = None,
) -> dict[str, Any]:
    ptype = provider.get("type", "custom")
    base_url = str(provider.get("baseUrl", "")).rstrip("/")
    api_key = str(provider.get("apiKey", "")).strip()
    model = str(params.get("model") or provider.get("defaultModel") or "")
    if ":" in model and not model.startswith("fal-ai/"):
        model = model.split(":", 1)[1]

    if ptype in {"openai", "custom"}:
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        size = f"{min(1024, int(params.get('width', 1024)))}x{min(1024, int(params.get('height', 1024)))}"
        res = _post_json(
            f"{base_url}/images/generations",
            {
                "model": model or "gpt-image-1",
                "prompt": params.get("prompt", ""),
                "n": min(4, int(params.get("batchSize", 1))),
                "size": size,
                "response_format": "b64_json",
            },
            headers=headers,
        )
        imgs = []
        for item in res.get("data", []):
            if item.get("b64_json"):
                imgs.append(f"data:image/png;base64,{item['b64_json']}")
            elif item.get("url"):
                raw = _get_bytes(item["url"])
                imgs.append("data:image/png;base64," + base64.b64encode(raw).decode("ascii"))
        return {"images": imgs, "providerUsed": provider.get("name", ptype)}

    if ptype == "gemini":
        if not api_key:
            raise RuntimeError("Gemini/Imagen API key is required.")
        m = model or "imagen-3.0-generate-002"
        url = f"{base_url}/models/{m}:predict?key={urllib.parse.quote(api_key)}"
        res = _post_json(
            url,
            {
                "instances": [{"prompt": params.get("prompt", "")}],
                "parameters": {"sampleCount": min(4, int(params.get("batchSize", 1)))},
            },
        )
        imgs = [
            f"data:image/png;base64,{pred['bytesBase64Encoded']}"
            for pred in res.get("predictions", [])
            if pred.get("bytesBase64Encoded")
        ]
        return {"images": imgs, "providerUsed": f"Google {m}"}

    if ptype == "fal":
        if not api_key:
            raise RuntimeError("Fal.ai API key is required.")
        m = model or "fal-ai/flux/schnell"
        payload: dict[str, Any] = {
            "prompt": params.get("prompt", ""),
            "image_size": {"width": int(params.get("width", 1024)), "height": int(params.get("height", 1024))},
            "num_inference_steps": int(params.get("steps", 8)),
            "num_images": int(params.get("batchSize", 1)),
        }
        if image and params.get("mode") == "img2img":
            payload["image_url"] = image
            payload["strength"] = float(params.get("denoiseStrength", 0.65))
        res = _post_json(
            f"{base_url}/{m}",
            payload,
            headers={"Authorization": f"Key {api_key}"},
        )
        imgs = []
        for item in res.get("images", []):
            if item.get("url"):
                raw = _get_bytes(item["url"])
                imgs.append("data:image/png;base64," + base64.b64encode(raw).decode("ascii"))
        return {"images": imgs, "providerUsed": f"Fal.ai ({m})"}

    raise RuntimeError(f"Unsupported cloud provider type: {ptype}")


def enhance_prompt(params: dict[str, Any], provider: dict[str, Any]) -> dict[str, Any]:
    raw_prompt = str(params.get("prompt", "")).strip()
    if not raw_prompt:
        return {"images": [], "enhancedPrompt": "", "providerUsed": "None"}

    ptype = provider.get("type", "")
    base_url = str(provider.get("baseUrl", "")).rstrip("/")
    sys_msg = (
        "You are an expert digital illustration and AI image prompt engineer. "
        "Expand the user's brief idea into a single rich, vivid, high-detail English prompt "
        "suitable for Flux/SDXL/ibisPaint art workflows. Return ONLY the enhanced prompt."
    )

    try:
        if ptype == "ollama":
            model = str(params.get("model") or provider.get("defaultModel") or "qwen2.5:latest").split(":", 1)[-1]
            res = _post_json(
                f"{base_url}/api/generate",
                {"model": model, "prompt": f"{sys_msg}\n\nIdea: {raw_prompt}\nPrompt:", "stream": False},
                timeout=45.0,
            )
            return {
                "images": [],
                "enhancedPrompt": str(res.get("response", raw_prompt)).strip(),
                "providerUsed": f"Ollama ({model})",
            }
        if ptype == "koboldcpp":
            res = _post_json(
                f"{base_url}/api/v1/generate",
                {"prompt": f"{sys_msg}\n\nIdea: {raw_prompt}\nEnhanced Prompt:", "max_length": 140},
                timeout=45.0,
            )
            text = res.get("results", [{}])[0].get("text", raw_prompt).strip()
            return {"images": [], "enhancedPrompt": text, "providerUsed": "KoboldCPP Local LLM"}
    except Exception:
        pass

    # Deterministic smart fallback when no local LLM is running
    expanded = (
        f"{raw_prompt}, masterpiece digital illustration, crisp expressive brushwork, "
        f"cinematic atmospheric lighting, rich color harmony, intricate fine details, 8k resolution"
    )
    return {"images": [], "enhancedPrompt": expanded, "providerUsed": "Built-in Prompt Enhancer"}


def dispatch_generation(
    params: dict[str, Any],
    provider: dict[str, Any],
    image: str | None = None,
    mask: str | None = None,
) -> dict[str, Any]:
    mode = params.get("mode", "txt2img")

    # For outpainting, automatically expand image and generate feathered edge mask
    if mode == "outpaint" and image:
        pad = params.get("outpaintPad", {})
        image, mask, new_w, new_h = prepare_outpaint(
            image,
            top=int(pad.get("top", 0)),
            right=int(pad.get("right", 128)),
            bottom=int(pad.get("bottom", 0)),
            left=int(pad.get("left", 128)),
        )
        params = {**params, "width": new_w, "height": new_h}

    ptype = provider.get("type", "local-bridge")
    if ptype == "comfyui":
        return run_comfyui(params, provider, image, mask)
    if ptype == "a1111":
        return run_a1111(params, provider, image, mask)
    if ptype == "koboldcpp":
        return run_kobold_sd(
            params,
            str(provider.get("baseUrl", "http://127.0.0.1:5001")),
            str(params.get("model") or provider.get("defaultModel") or "koboldcpp"),
            image,
            mask,
        )
    if ptype in {"local-bridge", "diffusers"}:
        return run_local_diffusers(params, image, mask)
    return run_cloud_provider(params, provider, image)
