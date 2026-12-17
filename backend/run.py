#!/usr/bin/env python3
"""
AetherPaint Local AI Bridge Launcher.
Automatically uses FastAPI + Uvicorn when installed, or seamlessly falls back to
a zero-dependency threaded stdlib HTTP server (PIL + NumPy) so it runs immediately
on any Python 3.10+ environment.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.service import (  # noqa: E402
    get_health_payload,
    handle_discover_models,
    handle_generate,
    handle_lineart,
    handle_prompt_enhance,
    handle_remove_bg,
    handle_upscale,
)

DIST_DIR = ROOT.parent / "frontend" / "dist"


class StdlibBridgeHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:  # noqa: A002
        print(f"[AetherPaint Bridge] {self.address_string()} - {format % args}")

    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def _send_json(self, code: int, payload: dict) -> None:
        data = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/api/health":
            self._send_json(200, get_health_payload("stdlib"))
            return

        # Serve static frontend/dist if built
        if DIST_DIR.exists():
            rel = self.path.split("?", 1)[0].lstrip("/") or "index.html"
            target = (DIST_DIR / rel).resolve()
            if not str(target).startswith(str(DIST_DIR.resolve())) or not target.is_file():
                target = DIST_DIR / "index.html"
            if target.is_file():
                data = target.read_bytes()
                mime, _ = mimetypes.guess_type(str(target))
                self.send_response(200)
                self._send_cors()
                self.send_header("Content-Type", mime or "application/octet-stream")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return

        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            body = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            self._send_json(400, {"detail": f"Invalid JSON: {exc}"})
            return

        routes = {
            "/api/models/discover": handle_discover_models,
            "/api/ai/generate": handle_generate,
            "/api/ai/upscale": handle_upscale,
            "/api/ai/remove-bg": handle_remove_bg,
            "/api/ai/lineart": handle_lineart,
            "/api/ai/prompt-enhance": handle_prompt_enhance,
        }
        handler = routes.get(self.path)
        if not handler:
            self._send_json(404, {"detail": f"Unknown route: {self.path}"})
            return

        try:
            result = handler(body)
            self._send_json(200, result)
        except Exception as exc:
            self._send_json(500, {"detail": str(exc)})


def main() -> None:
    parser = argparse.ArgumentParser(description="Run AetherPaint Local AI Bridge")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=7865)
    parser.add_argument("--stdlib", action="store_true", help="Force stdlib HTTP server mode")
    args = parser.parse_args()

    if not args.stdlib:
        try:
            import uvicorn  # type: ignore

            print(f"[AetherPaint] Starting FastAPI AI Bridge on http://{args.host}:{args.port}")
            uvicorn.run("app.main:app", host=args.host, port=args.port, reload=False)
            return
        except ImportError:
            print("[AetherPaint] FastAPI/Uvicorn not installed — launching built-in zero-dep HTTP Bridge.")

    server = ThreadingHTTPServer((args.host, args.port), StdlibBridgeHandler)
    print(f"[AetherPaint] Zero-Dep AI Bridge running on http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[AetherPaint] Bridge stopped.")


if __name__ == "__main__":
    main()
