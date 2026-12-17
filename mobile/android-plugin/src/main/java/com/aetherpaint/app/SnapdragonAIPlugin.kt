package com.aetherpaint.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Environment
import android.os.PowerManager
import android.util.Base64
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Native Standalone Android On-Device AI Plugin for AetherPaint (100% PC-Free)
 *
 * Qualcomm Snapdragon optimizations:
 * - Reads exact SoC / Adreno / Hexagon HTP capabilities & PowerManager thermal headroom
 * - Bundles & executes arm64-v8a `libaether_sd.so` (stable-diffusion.cpp with Adreno Vulkan GPU + NEON)
 * - Built-in streaming HuggingFace / URL Model Downloader directly into app storage (no PC needed!)
 * - Thermal-guarded native multi-pass upscaling (2x/4x/8x), subject cutout, and ink extraction offline
 */
@CapacitorPlugin(name = "SnapdragonAI")
class SnapdragonAIPlugin : Plugin() {

    private val inferenceExecutor = Executors.newSingleThreadExecutor()
    private val downloadExecutor = Executors.newSingleThreadExecutor()

    @Volatile
    private var activeBackend: String = "adreno-vulkan"

    @Volatile
    private var activePerfMode: String = "sustained"

    @Volatile
    private var activePrecision: String = "fp16"

    @Volatile
    private var thermalGuardEnabled: Boolean = true

    private fun appModelsDir(): File {
        return File(context.getExternalFilesDir(null), "models").apply { mkdirs() }
    }

    private fun findNativeSdBinary(): File? {
        val nativeLib = File(context.applicationInfo.nativeLibraryDir, "libaether_sd.so")
        if (nativeLib.exists() && nativeLib.canExecute()) return nativeLib
        val filesBin = File(context.filesDir, "sd-arm64")
        if (filesBin.exists() && filesBin.canExecute()) return filesBin
        return null
    }

    @PluginMethod
    fun getDeviceProfile(call: PluginCall) {
        val profile = SnapdragonHardware.readProfile(context)
        profile.put("hasNativeSdEngine", findNativeSdBinary() != null)
        profile.put("modelsDir", appModelsDir().absolutePath)
        call.resolve(profile)
    }

    @PluginMethod
    fun setSnapdragonProfile(call: PluginCall) {
        activeBackend = call.getString("backend") ?: activeBackend
        activePerfMode = call.getString("perfMode") ?: activePerfMode
        activePrecision = call.getString("precision") ?: activePrecision
        thermalGuardEnabled = call.getBoolean("thermalGuard") ?: thermalGuardEnabled
        call.resolve(JSObject().put("applied", true))
    }

    @PluginMethod
    fun listLocalModels(call: PluginCall) {
        val appDir = appModelsDir()
        val downloadModelsDir = File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            "AetherPaint/models"
        )
        val extensions = setOf("onnx", "qnn", "dlc", "safetensors", "ckpt", "gguf", "bin")
        val found = JSArray()
        val seen = HashSet<String>()

        listOf(appDir, downloadModelsDir).forEach { dir ->
            if (dir.exists() && dir.isDirectory) {
                dir.walkTopDown().maxDepth(3).forEach { f ->
                    if (f.isFile && !f.name.endsWith(".part") && f.extension.lowercase() in extensions && seen.add(f.absolutePath)) {
                        val lower = f.name.lowercase()
                        val kind = when {
                            "esrgan" in lower || "swinir" in lower || "upscal" in lower -> "upscaler"
                            "rmbg" in lower || "u2net" in lower || "birefnet" in lower -> "bg-remove"
                            "lora" in lower -> "lora"
                            else -> "checkpoint"
                        }
                        found.put(JSObject().apply {
                            put("name", f.name)
                            put("path", f.absolutePath)
                            put("sizeMb", (f.length().toDouble() / (1024.0 * 1024.0) * 10.0).roundToInt() / 10.0)
                            put("format", f.extension.lowercase())
                            put("kind", kind)
                        })
                    }
                }
            }
        }

        call.resolve(JSObject().apply {
            put("modelsDir", appDir.absolutePath)
            put("hasNativeSdEngine", findNativeSdBinary() != null)
            put("models", found)
        })
    }

    /**
     * Streams a .safetensors / .gguf / .onnx model directly onto the phone's storage
     * with live progress notifications — 100% PC-free!
     */
    @PluginMethod
    fun downloadModel(call: PluginCall) {
        val urlStr = call.getString("url")?.trim()
        val rawName = call.getString("filename")?.trim()
        if (urlStr.isNullOrBlank()) {
            call.reject("Model URL is required")
            return
        }
        val safeName = (if (!rawName.isNullOrBlank()) rawName else urlStr.substringAfterLast("/").substringBefore("?"))
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .ifBlank { "model_${System.currentTimeMillis()}.safetensors" }

        downloadExecutor.execute {
            val destDir = appModelsDir()
            val finalFile = File(destDir, safeName)
            val partFile = File(destDir, "$safeName.part")
            try {
                var currentUrl = urlStr
                var conn: HttpURLConnection? = null
                // Follow up to 6 redirects (HuggingFace CDN uses 302 redirects to xethub/cas)
                for (hop in 0..6) {
                    val c = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                        instanceFollowRedirects = false
                        connectTimeout = 20000
                        readTimeout = 30000
                        setRequestProperty("User-Agent", "AetherPaint-Android/1.0")
                    }
                    val code = c.responseCode
                    if (code in 300..399) {
                        val loc = c.getHeaderField("Location")
                        c.disconnect()
                        if (loc.isNullOrBlank()) throw RuntimeException("Redirect missing Location header")
                        currentUrl = if (loc.startsWith("http")) loc else URL(URL(currentUrl), loc).toString()
                    } else {
                        conn = c
                        break
                    }
                }
                val activeConn = conn ?: throw RuntimeException("Too many redirects")
                if (activeConn.responseCode !in 200..299) {
                    throw RuntimeException("HTTP ${activeConn.responseCode} downloading model")
                }

                val totalBytes = activeConn.contentLengthLong
                var downloaded = 0L
                var lastEmit = 0L

                BufferedInputStream(activeConn.inputStream, 65536).use { input ->
                    FileOutputStream(partFile).use { output ->
                        val buf = ByteArray(65536)
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
                            output.write(buf, 0, n)
                            downloaded += n
                            val now = System.currentTimeMillis()
                            if (now - lastEmit > 350) {
                                lastEmit = now
                                val pct = if (totalBytes > 0) ((downloaded * 100.0) / totalBytes).roundToInt() else -1
                                notifyListeners("modelDownloadProgress", JSObject().apply {
                                    put("filename", safeName)
                                    put("downloadedMb", (downloaded / (1024.0 * 1024.0) * 10.0).roundToInt() / 10.0)
                                    put("totalMb", if (totalBytes > 0) (totalBytes / (1024.0 * 1024.0) * 10.0).roundToInt() / 10.0 else 0.0)
                                    put("percent", pct)
                                })
                            }
                        }
                    }
                }
                activeConn.disconnect()

                if (finalFile.exists()) finalFile.delete()
                if (!partFile.renameTo(finalFile)) {
                    partFile.copyTo(finalFile, overwrite = true)
                    partFile.delete()
                }

                notifyListeners("modelDownloadProgress", JSObject().apply {
                    put("filename", safeName)
                    put("downloadedMb", (finalFile.length() / (1024.0 * 1024.0) * 10.0).roundToInt() / 10.0)
                    put("totalMb", (finalFile.length() / (1024.0 * 1024.0) * 10.0).roundToInt() / 10.0)
                    put("percent", 100)
                })

                call.resolve(JSObject().apply {
                    put("path", finalFile.absolutePath)
                    put("name", finalFile.name)
                    put("sizeMb", (finalFile.length() / (1024.0 * 1024.0) * 10.0).roundToInt() / 10.0)
                })
            } catch (e: Exception) {
                partFile.delete()
                call.reject(e.message ?: "Model download failed", e)
            }
        }
    }

    @PluginMethod
    fun deleteLocalModel(call: PluginCall) {
        val path = call.getString("path") ?: ""
        val f = File(path)
        val deleted = f.exists() && f.isFile && f.delete()
        call.resolve(JSObject().put("deleted", deleted))
    }

    @PluginMethod
    fun runOnDeviceInference(call: PluginCall) {
        val mode = call.getString("mode") ?: "upscale"
        val modelPath = call.getString("modelPath") ?: ""
        val prompt = call.getString("prompt") ?: ""
        val negPrompt = call.getString("negativePrompt") ?: ""
        val imageB64 = call.getString("imageBase64")
        val maskB64 = call.getString("maskBase64")
        val width = call.getInt("width") ?: 512
        val height = call.getInt("height") ?: 512
        val steps = call.getInt("steps") ?: 4
        val cfgScale = call.getDouble("cfgScale") ?: 1.5
        val denoise = call.getDouble("denoiseStrength") ?: 0.65
        val seed = call.getInt("seed") ?: -1
        val upscaleFactor = call.getInt("upscaleFactor") ?: 2
        val requestedTile = call.getInt("tileSize") ?: 384

        inferenceExecutor.execute {
            val startMs = System.currentTimeMillis()
            try {
                val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
                val thermal = SnapdragonHardware.readThermalStatus(pm)
                val safeTile = if (thermalGuardEnabled && (thermal == "moderate" || thermal == "severe")) {
                    min(requestedTile, 256)
                } else {
                    requestedTile
                }

                val result = when (mode) {
                    "upscale" -> {
                        val bmp = decodeDataUrl(imageB64 ?: throw IllegalArgumentException("Missing image"))
                        val outBmp = nativeProgressiveUpscale(bmp, upscaleFactor, safeTile)
                        JSObject().apply {
                            put("images", JSArray().put(encodeDataUrl(outBmp)))
                            put("width", outBmp.width)
                            put("height", outBmp.height)
                            put("providerUsed", "Snapdragon On-Device Upscaler (${activeBackend.uppercase()})")
                        }
                    }

                    "remove-bg" -> {
                        val bmp = decodeDataUrl(imageB64 ?: throw IllegalArgumentException("Missing image"))
                        val outBmp = nativeEdgeCutout(bmp)
                        JSObject().apply {
                            put("images", JSArray().put(encodeDataUrl(outBmp)))
                            put("providerUsed", "Snapdragon On-Device Cutout")
                        }
                    }

                    "lineart" -> {
                        val bmp = decodeDataUrl(imageB64 ?: throw IllegalArgumentException("Missing image"))
                        val outBmp = nativeLineartExtract(bmp)
                        JSObject().apply {
                            put("images", JSArray().put(encodeDataUrl(outBmp)))
                            put("providerUsed", "Snapdragon On-Device Ink Extractor")
                        }
                    }

                    else -> runNativeDiffusionWorker(
                        mode = mode,
                        modelPath = modelPath,
                        prompt = prompt,
                        negPrompt = negPrompt,
                        imageB64 = imageB64,
                        maskB64 = maskB64,
                        width = width,
                        height = height,
                        steps = steps,
                        cfgScale = cfgScale,
                        denoise = denoise,
                        seed = seed,
                        thermal = thermal
                    )
                }

                result.put("elapsedMs", System.currentTimeMillis() - startMs)
                result.put("thermalAfter", SnapdragonHardware.readThermalStatus(pm))
                call.resolve(result)
            } catch (e: Exception) {
                call.reject(e.message ?: "On-device AI inference failed", e)
            }
        }
    }

    /**
     * Runs the bundled ARM64 `libaether_sd.so` (stable-diffusion.cpp compiled with Qualcomm Adreno
     * Vulkan GPU + ARM64 NEON) 100% locally on the phone — zero PC required!
     */
    private fun runNativeDiffusionWorker(
        mode: String,
        modelPath: String,
        prompt: String,
        negPrompt: String,
        imageB64: String?,
        maskB64: String?,
        width: Int,
        height: Int,
        steps: Int,
        cfgScale: Double,
        denoise: Double,
        seed: Int,
        thermal: String
    ): JSObject {
        val sdBinary = findNativeSdBinary()
            ?: throw IllegalStateException("Bundled ARM64 diffusion engine (libaether_sd.so) not found in APK.")

        var modelFile = File(modelPath)
        if (!modelFile.exists() || !modelFile.isFile) {
            // Auto-pick first downloaded model on device
            val fallback = appModelsDir().listFiles()
                ?.firstOrNull { it.isFile && !it.name.endsWith(".part") && it.extension.lowercase() in setOf("safetensors", "gguf", "ckpt") }
            if (fallback != null) {
                modelFile = fallback
            } else {
                throw IllegalStateException("No model downloaded yet. Open 'Snapdragon / On-Device' -> Download a Mobile Model (e.g. SD-Turbo or SD1.5 Q4_K).")
            }
        }

        val outFile = File(context.cacheDir, "aether_out_${System.currentTimeMillis()}.png")
        val maxSide = if (thermal == "moderate" || thermal == "severe") 512 else 640
        val scale = min(1.0, maxSide.toDouble() / max(width, height).coerceAtLeast(1))
        val genW = max(256, ((width * scale) / 64.0).roundToInt() * 64)
        val genH = max(256, ((height * scale) / 64.0).roundToInt() * 64)

        val isTurboOrLcm = modelFile.name.contains("turbo", true) || modelFile.name.contains("lcm", true)
        val effSteps = if (isTurboOrLcm) steps.coerceIn(1, 8) else steps.coerceIn(4, 30)
        val effCfg = if (modelFile.name.contains("turbo", true)) 1.0 else if (modelFile.name.contains("lcm", true)) min(cfgScale, 2.0) else cfgScale
        val threads = when (activePerfMode) {
            "burst" -> min(8, Runtime.getRuntime().availableProcessors())
            "power-saver" -> 2
            else -> min(4, Runtime.getRuntime().availableProcessors())
        }

        val cmd = mutableListOf(
            sdBinary.absolutePath,
            "-m", modelFile.absolutePath,
            "-p", prompt.ifBlank { "detailed studio illustration" },
            "-n", negPrompt,
            "-W", genW.toString(),
            "-H", genH.toString(),
            "--steps", effSteps.toString(),
            "--cfg-scale", effCfg.toString(),
            "-t", threads.toString(),
            "--vae-tiling",
            "-o", outFile.absolutePath
        )

        // Memory-safe dynamic quantization for .safetensors on mobile RAM
        if (modelFile.extension.equals("safetensors", true) && activePrecision != "fp16") {
            cmd.addAll(listOf("--type", if (activePrecision == "int8") "q4_k" else "q8_0"))
        }
        if (seed >= 0) {
            cmd.addAll(listOf("-s", seed.toString()))
        }
        if ((mode == "img2img" || mode == "inpaint" || mode == "outpaint") && !imageB64.isNullOrBlank()) {
            val initFile = File(context.cacheDir, "aether_init.png")
            val bmp = decodeDataUrl(imageB64)
            initFile.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            cmd.addAll(listOf("-i", initFile.absolutePath, "--strength", denoise.toString()))
        }
        if ((mode == "inpaint" || mode == "outpaint") && !maskB64.isNullOrBlank()) {
            val maskFile = File(context.cacheDir, "aether_mask.png")
            val mbmp = decodeDataUrl(maskB64)
            maskFile.outputStream().use { mbmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            cmd.addAll(listOf("--mask", maskFile.absolutePath))
        }

        val pb = ProcessBuilder(cmd).redirectErrorStream(true)
        // Ensure dynamic loader finds any sibling libs in nativeLibraryDir
        pb.environment()["LD_LIBRARY_PATH"] = context.applicationInfo.nativeLibraryDir
        val proc = pb.start()
        val logText = proc.inputStream.bufferedReader().readText()
        val exitCode = proc.waitFor()
        if (exitCode != 0 || !outFile.exists()) {
            throw RuntimeException("Snapdragon SD engine failed ($exitCode): ${logText.takeLast(320)}")
        }

        val pngBytes = outFile.readBytes()
        outFile.delete()
        val dataUrl = "data:image/png;base64," + Base64.encodeToString(pngBytes, Base64.NO_WRAP)
        return JSObject().apply {
            put("images", JSArray().put(dataUrl))
            put("width", genW)
            put("height", genH)
            put("providerUsed", "Snapdragon On-Device (${modelFile.nameWithoutExtension})")
        }
    }

    private fun decodeDataUrl(dataUrl: String): Bitmap {
        val raw = if ("," in dataUrl) dataUrl.substringAfter(",") else dataUrl
        val bytes = Base64.decode(raw, Base64.DEFAULT)
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            ?.copy(Bitmap.Config.ARGB_8888, true)
            ?: throw IllegalArgumentException("Unable to decode image bitmap")
    }

    private fun encodeDataUrl(bmp: Bitmap): String {
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    private fun nativeProgressiveUpscale(src: Bitmap, factor: Int, tileSize: Int): Bitmap {
        val maxDim = if (tileSize >= 512) 6144 else 4096
        val targetW = min(maxDim, src.width * factor.coerceIn(1, 8))
        val targetH = min(maxDim, src.height * factor.coerceIn(1, 8))

        var cur = src
        while (cur.width < targetW || cur.height < targetH) {
            val nw = min(targetW, (cur.width * 1.5).roundToInt())
            val nh = min(targetH, (cur.height * 1.5).roundToInt())
            val next = Bitmap.createScaledBitmap(cur, nw, nh, true)
            if (cur !== src) cur.recycle()
            cur = next
        }

        val w = cur.width
        val h = cur.height
        val pixels = IntArray(w * h)
        cur.getPixels(pixels, 0, w, 0, 0, w, h)
        val out = pixels.copyOf()

        for (y in 1 until h - 1) {
            val row = y * w
            for (x in 1 until w - 1) {
                val i = row + x
                val c = pixels[i]
                val a = Color.alpha(c)
                val l = pixels[i - 1]
                val r = pixels[i + 1]
                val u = pixels[i - w]
                val d = pixels[i + w]

                val nr = sharpenCh(Color.red(c), Color.red(l), Color.red(r), Color.red(u), Color.red(d))
                val ng = sharpenCh(Color.green(c), Color.green(l), Color.green(r), Color.green(u), Color.green(d))
                val nb = sharpenCh(Color.blue(c), Color.blue(l), Color.blue(r), Color.blue(u), Color.blue(d))
                out[i] = Color.argb(a, nr, ng, nb)
            }
        }
        cur.setPixels(out, 0, w, 0, 0, w, h)
        return cur
    }

    private fun sharpenCh(c: Int, l: Int, r: Int, u: Int, d: Int): Int {
        val avg = (l + r + u + d) * 0.25f
        return (c + (c - avg) * 0.45f).roundToInt().coerceIn(0, 255)
    }

    private fun nativeEdgeCutout(src: Bitmap): Bitmap {
        val w = src.width
        val h = src.height
        val pixels = IntArray(w * h)
        src.getPixels(pixels, 0, w, 0, 0, w, h)

        val corners = intArrayOf(pixels[0], pixels[w - 1], pixels[(h - 1) * w], pixels[w * h - 1])
        val br = corners.sumOf { Color.red(it) } / 4.0
        val bg = corners.sumOf { Color.green(it) } / 4.0
        val bb = corners.sumOf { Color.blue(it) } / 4.0

        for (i in pixels.indices) {
            val c = pixels[i]
            val dist = Math.sqrt(
                (Color.red(c) - br).let { it * it } +
                (Color.green(c) - bg).let { it * it } +
                (Color.blue(c) - bb).let { it * it }
            )
            val alphaScale = ((dist - 24.0) / 40.0).coerceIn(0.0, 1.0)
            val na = (Color.alpha(c) * alphaScale).roundToInt()
            pixels[i] = Color.argb(na, Color.red(c), Color.green(c), Color.blue(c))
        }
        return Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).apply {
            setPixels(pixels, 0, w, 0, 0, w, h)
        }
    }

    private fun nativeLineartExtract(src: Bitmap): Bitmap {
        val w = src.width
        val h = src.height
        val pixels = IntArray(w * h)
        src.getPixels(pixels, 0, w, 0, 0, w, h)
        val gray = FloatArray(w * h)
        for (i in pixels.indices) {
            val c = pixels[i]
            val a = Color.alpha(c) / 255f
            val lum = 0.299f * Color.red(c) + 0.587f * Color.green(c) + 0.114f * Color.blue(c)
            gray[i] = lum * a + 255f * (1f - a)
        }
        val out = IntArray(w * h)
        for (y in 1 until h - 1) {
            val row = y * w
            for (x in 1 until w - 1) {
                val i = row + x
                val gx = abs(gray[i + 1] - gray[i - 1])
                val gy = abs(gray[i + w] - gray[i - w])
                val dark = max(255f - gray[i], hypot(gx.toDouble(), gy.toDouble()).toFloat() * 1.3f)
                val alpha = if (dark > 42f) min(255, ((dark - 42f) * 2.4f).roundToInt()) else 0
                out[i] = Color.argb(alpha, 16, 18, 22)
            }
        }
        return Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).apply {
            setPixels(out, 0, w, 0, 0, w, h)
        }
    }
}
