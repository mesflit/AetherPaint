# AetherPaint Mobile & Qualcomm Snapdragon Guide

AetherPaint runs natively on Android smartphones and tablets (with dedicated **Qualcomm Snapdragon** hardware acceleration) and also installs as an offline **Mobile PWA**.

## Snapdragon-Specific Features

1. **Automatic SoC & GPU Profiling (`SnapdragonHardware.kt`)**
   - Recognizes **Snapdragon 8 Elite (SM8750 / Adreno 830)**, **8 Gen 3 (SM8650 / Adreno 750)**, **8s Gen 3**, **8 Gen 2 (Adreno 740)**, **8+ Gen 1 / 8 Gen 1**, **7+ Gen 3 / 7 Gen 3**, and **888 / 865**.
   - Auto-configures optimal VRAM tile size (`256px` / `384px` / `512px`) and quantization (`W8A16` / `INT8` / `FP16`).
2. **Accelerator Backends**
   - **Hexagon NPU (`QNN HTP`)**: Targets `W8A16` / `INT8` quantized inference for ultra-low battery draw.
   - **Adreno GPU (`Vulkan FP16 / Flash Attention` + `WebGPU`)**: Fast tiled upscaling, lineart extraction, cutout matting, and ARM64 diffusion (`stable-diffusion.cpp` Vulkan).
   - **Thermal Headroom Guard (`PowerManager.getThermalHeadroom`)**: Monitors device temperature in real time and automatically steps down tile sizes when the SoC reaches `MODERATE` / `SEVERE` thermal states so long sessions never crash or throttle hard.
3. **Mobile Drawing Ergonomics (ibisPaint / Procreate Gestures)**
   - **2-Finger Pinch / Drag / Twist**: Smooth zoom, pan, and canvas rotation.
   - **2-Finger Tap**: Instant Undo.
   - **3-Finger Tap**: Instant Redo.
   - **Stylus Palm Rejection**: Toggle in Settings so S-Pen / Xiaomi Pen draws while fingers only pan/zoom.
   - **Thumb-Friendly Bottom Drawer**: Panels automatically dock to a collapsible bottom sheet on screens `<= 820px`.

## Installing on Your Android Phone

### Option A — Download Built APK from GitHub Actions (Easiest!)
1. Open the **Actions** tab on GitHub → **Build Android APK (Snapdragon ARM64)**.
2. Download the `AetherPaint-Snapdragon-Android-APK` artifact (`app-debug.apk`).
3. Install directly on your phone or via ADB:
   ```bash
   adb install -r app-debug.apk
   ```

### Option B — Install as PWA Immediately (Zero Build)
1. Start the PC server on your Wi-Fi:
   ```bash
   python3 backend/run.py --host 0.0.0.0 --port 7865
   ```
2. Open `http://<PC-IP>:7865` in Android Chrome/Brave → Menu → **Add to Home Screen / Install App**.
3. On-device upscaling, matting, and lineart work offline on your phone's Adreno GPU; heavy SDXL/Flux/DreamShaper jobs can also run on your PC Bridge over Wi-Fi!

### Placing On-Device Local Models on Android
Copy `.safetensors`, `.onnx`, `.qnn`, or `.gguf` files into:
```text
/sdcard/Download/AetherPaint/models/
```
Then open **AI Studio → Models → Scan** inside the Android app.
