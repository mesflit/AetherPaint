# AetherPaint

**Modular, Compact, AI-Powered Web Drawing Studio** — inspired by **ibisPaint X**, engineered for **any local or cloud AI model**, arbitrary resolutions (up to 16K), super-resolution upscaling, and extreme customization.

---

## Highlights

### Pro Drawing & Layer Engine (ibisPaint-inspired)
- **18+ Built-in Brushes + Brush Engine Studio**: Dip Pen (Hard/Soft), G-Pen Manga, Felt Tip, Flat Marker, Watercolor (Real Wet Edge), Oil Paint, Sumi Ink Wash, Airbrush, Charcoal, Graphite Pencil, Soft Pastel, Pixel Art Pen, Sparkle/Stars, Smudge, Blur, Soft Eraser, and **AI Inpaint Mask Brush**.
- **Extreme Brush Customization**: Size, opacity, flow, hardness, spacing, scatter, grain/texture, roundness, angle, jitter, **real-time Stabilizer (0–10)**, **Force Fade taper**, **Stylus Pressure & Velocity** (Wacom, Huion, XP-Pen, Apple Pencil), plus JSON brush export/import.
- **Symmetry & Drawing Rulers**: Vertical, Horizontal, Quadrant, Radial, and **Kaleidoscope (2–16 axes)** symmetry + Straight, Circular, and Radial speed-line rulers.
- **Full Layer Stack**: Unlimited layers, **17+ Blend Modes** (Multiply, Screen, Overlay, Color Dodge, Add, Soft/Hard Light, etc.), **Alpha Lock**, **Clipping Masks**, visibility, lock, merge down, flatten, and live thumbnails.
- **Arbitrary Resolutions & DPI**: Create or resize canvases from `16×16` pixel art up to `16384×16384` (4K / 8K / A4 / A3 / Manga B4 / Webtoon / 300–1200 DPI).
- **Filters & Manga FX**: Hue/Saturation/Lightness, Brightness/Contrast, Gaussian Blur, Sharpen, **Extract Line Drawing**, Manga Screentone/Halftone, Chromatic Aberration, Auto-Levels.
- **Pro Exports**: Lossless PNG, WebP, JPEG, **Multi-Layer Adobe Photoshop `.PSD`**, layered `.apaint` project files, and **WebM Time-lapse Video** recording.

### Universal AI Studio (Any Model — Local & Cloud)
- **Bring Your Own Local Models**:
  - **ComfyUI** (built-in txt2img/img2img/inpaint workflows **plus custom ComfyUI Workflow JSON** support)
  - **Automatic1111 / Forge / SD.Next** (txt2img, img2img, inpaint, LoRA injection, checkpoints)
  - **Direct Local Python Diffusers** (`.safetensors`, `.ckpt`, HuggingFace models — SD1.5, SDXL, Flux, SD3.5 on CUDA / ROCm / MPS / CPU)
  - **Automatic Local Model Scanner**: Scans local folders for `.safetensors`, `.ckpt`, `.gguf`, `.onnx`, `.pth` and inspects `.safetensors` headers automatically.
  - **Local LLMs for Prompt Enhancement**: **Ollama**, **KoboldCPP**, and **LM Studio**.
- **Cloud & Custom Endpoints**: OpenAI (`gpt-image-1`), Google Gemini / Imagen, Fal.ai (Flux), Replicate, Stability, and any Custom OpenAI-compatible REST API. API keys stay strictly local in your browser.
- **All-in-One Creative AI Toolkit**:
  - Text-to-Image & **Sketch-to-Image / Live AI Sketch** (auto-renders as you draw)
  - **Mask Inpainting** (paint mask with AI Mask Brush → regenerate seamlessly)
  - **Outpainting** (4-direction canvas expansion with feathered masking)
  - **2× / 4× / 8× Tiled Super-Resolution Upscaler** (Real-ESRGAN GPU or built-in multi-pass AetherSharp up to 16K)
  - **One-Click Background Removal** (`rembg` / BiRefNet + built-in smart matting fallback)
  - **AI Lineart Extraction** & **Before / After Split Comparator**

### Modular, Compact & Global
- **4 Workspace Presets**: `Studio`, `Compact`, `AI-Split`, and `Zen` (`Tab` to toggle distraction-free drawing).
- **Extreme UI Customization**: Dock panels left (left-handed) or right, resize panel widths, toggle floating quick size/opacity sliders, 6 themes + custom accent colors.
- **8 Built-in Languages (i18n)**: English, Türkçe, 日本語, Español, 中文, Deutsch, Français, 한국어.

---

## Architecture

```text
Frontend (React 19 + TypeScript + Vite + Canvas2D Engine)
        │  HTTP (CORS-safe)
        ▼
Python Local AI Bridge (FastAPI + Zero-Dependency Stdlib Fallback)
 ├── Local Model Scanner (.safetensors / .ckpt / .gguf / .onnx / .pth)
 ├── Tiled Upscaler (Real-ESRGAN / AetherSharp Multi-Pass up to 16K)
 ├── Background Removal (rembg / AetherMatte) & Lineart Extractor
 └── Universal AI Router → ComfyUI | A1111/Forge | Diffusers | Ollama/KoboldCPP | Cloud APIs
```

---

## Quick Start

### 1. Start the Local AI Bridge (Python 3.10+)
Works out of the box with just `Pillow` + `NumPy` (automatically upgrades to FastAPI + Uvicorn when installed):

```bash
cd backend
python3 run.py
```

#### Optional: FastAPI Virtual Environment (works on Arch/Debian/macOS/fish without system `pip`)
```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python run.py
```

#### Optional: Direct Local GPU AI (`Diffusers`, `Real-ESRGAN`, `rembg`)
For local PyTorch GPU execution (recommended with `uv` + Python 3.12):
```bash
cd backend
uv venv --python 3.12 .venv
uv pip install --python .venv -r requirements.txt

# NVIDIA CUDA:
uv pip install --python .venv -r requirements-ai.txt

# AMD ROCm (Linux):
uv pip install --python .venv torch torchvision --index-url https://download.pytorch.org/whl/rocm6.2
uv pip install --python .venv diffusers transformers accelerate safetensors rembg onnxruntime

.venv/bin/python run.py
```
`./start.sh` automatically detects and uses `backend/.venv/bin/python` if present.

### 2. Start the Frontend (Node/npm OR Deno 2)

```bash
cd frontend
# With npm:
npm install && npm run dev

# Or with Deno 2:
deno install && deno task dev
```

Or launch both together on Linux/macOS:
```bash
./start.sh
```

Open **http://localhost:5173** (or **http://127.0.0.1:7865** after `npm run build` — the Python bridge automatically serves `frontend/dist`!).

### 3. Mobile App (Android APK + Snapdragon NPU/Adreno + PWA)
- Full **Android Capacitor app** with dedicated **Qualcomm Snapdragon** profiling (Snapdragon 8 Elite / 8 Gen 3 / 8 Gen 2 / 7+ Gen 3, Hexagon NPU QNN HTP, Adreno Vulkan/WebGPU, live `PowerManager` Thermal Headroom Guard, multi-touch pinch/rotate/2-finger Undo/3-finger Redo, and Stylus Palm Rejection).
- Automated Android APK builds run via [`.github/workflows/android-apk.yml`](.github/workflows/android-apk.yml) — see [Mobile & Snapdragon Guide](docs/MOBILE_SNAPDRAGON.md).

### 4. Docker (One Command)
```bash
docker compose up --build
```

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `B` / `E` | Brush / Eraser |
| `G` / `I` | Bucket Fill / Eyedropper |
| `M` | AI Inpaint Mask Brush |
| `Space` / `H` | Pan Canvas |
| `[` / `]` | Decrease / Increase Brush Size |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |
| `Tab` | Toggle Zen Mode |

---

## Contributing & License

Contributions (new languages in `frontend/src/i18n/locales.ts`, brush packs, AI provider adapters) are warmly welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

Released under the [MIT License](LICENSE).
