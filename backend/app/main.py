"""FastAPI ASGI server for AetherPaint Local AI Bridge."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.service import (
    get_health_payload,
    handle_discover_models,
    handle_generate,
    handle_lineart,
    handle_prompt_enhance,
    handle_remove_bg,
    handle_upscale,
)

app = FastAPI(
    title="AetherPaint Local AI Bridge",
    version="1.0.0",
    description="Universal local & cloud AI gateway for AetherPaint Web Drawing Studio.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    return get_health_payload("fastapi")


@app.post("/api/models/discover")
def discover(body: dict[str, Any]) -> dict[str, Any]:
    return handle_discover_models(body)


@app.post("/api/ai/generate")
def generate(body: dict[str, Any]) -> dict[str, Any]:
    try:
        return handle_generate(body)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/ai/upscale")
def upscale(body: dict[str, Any]) -> dict[str, Any]:
    try:
        return handle_upscale(body)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/ai/remove-bg")
def remove_bg(body: dict[str, Any]) -> dict[str, Any]:
    try:
        return handle_remove_bg(body)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/ai/lineart")
def lineart(body: dict[str, Any]) -> dict[str, Any]:
    try:
        return handle_lineart(body)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/ai/prompt-enhance")
def prompt_enhance(body: dict[str, Any]) -> dict[str, Any]:
    try:
        return handle_prompt_enhance(body)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# Serve built frontend automatically if frontend/dist exists
DIST_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="frontend")
