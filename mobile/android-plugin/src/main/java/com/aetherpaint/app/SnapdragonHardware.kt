package com.aetherpaint.app

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import com.getcapacitor.JSObject

/**
 * Qualcomm Snapdragon Hardware Profiler
 * Detects exact Snapdragon SoC, Adreno GPU, Hexagon HTP NPU generation, RAM budget,
 * and live Android Thermal Headroom so AetherPaint picks optimal tile sizes & precision.
 */
object SnapdragonHardware {

    data class SocSpec(
        val marketingName: String,
        val gpuName: String,
        val hasHexagonHtp: Boolean,
        val defaultBackend: String
    )

    private val SNAPDRAGON_TABLE: Map<String, SocSpec> = mapOf(
        "SM8750" to SocSpec("Snapdragon 8 Elite", "Adreno 830", true, "qnn-htp"),
        "SM8650" to SocSpec("Snapdragon 8 Gen 3", "Adreno 750", true, "qnn-htp"),
        "SM8635" to SocSpec("Snapdragon 8s Gen 3", "Adreno 735", true, "qnn-htp"),
        "SM8550" to SocSpec("Snapdragon 8 Gen 2", "Adreno 740", true, "qnn-htp"),
        "SM8475" to SocSpec("Snapdragon 8+ Gen 1", "Adreno 730", true, "qnn-htp"),
        "SM8450" to SocSpec("Snapdragon 8 Gen 1", "Adreno 730", true, "qnn-htp"),
        "SM7675" to SocSpec("Snapdragon 7+ Gen 3", "Adreno 732", true, "qnn-htp"),
        "SM7550" to SocSpec("Snapdragon 7 Gen 3", "Adreno 720", true, "qnn-htp"),
        "SM7475" to SocSpec("Snapdragon 7+ Gen 2", "Adreno 725", true, "qnn-htp"),
        "SM8350" to SocSpec("Snapdragon 888", "Adreno 660", true, "adreno-vulkan"),
        "SM8250" to SocSpec("Snapdragon 865", "Adreno 650", true, "adreno-vulkan"),
        "SM7450" to SocSpec("Snapdragon 7 Gen 1", "Adreno 644", true, "adreno-vulkan"),
        "SM6450" to SocSpec("Snapdragon 6 Gen 1", "Adreno 710", true, "nnapi")
    )

    fun readProfile(context: Context): JSObject {
        val socMfr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Build.SOC_MANUFACTURER else Build.HARDWARE
        val socModel = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Build.SOC_MODEL else Build.BOARD
        val upperModel = socModel.uppercase().trim()

        val matchedSpec = SNAPDRAGON_TABLE.entries.firstOrNull { upperModel.startsWith(it.key) }?.value
        val isSnapdragon = matchedSpec != null ||
            socMfr.contains("Qualcomm", ignoreCase = true) ||
            socMfr.contains("QTI", ignoreCase = true) ||
            upperModel.startsWith("SM") ||
            upperModel.startsWith("SDM") ||
            upperModel.startsWith("QCM")

        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am.getMemoryInfo(memInfo)
        val ramGb = Math.max(2, Math.round(memInfo.totalMem.toDouble() / (1024.0 * 1024.0 * 1024.0)).toInt())

        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val thermalStatus = readThermalStatus(pm)
        val thermalHeadroom = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                pm.getThermalHeadroom(10).coerceIn(0f, 1.5f)
            } catch (_: Exception) {
                0.2f
            }
        } else {
            0.2f
        }

        val recommendedTile = when {
            thermalStatus == "severe" || ramGb <= 4 -> 256
            thermalStatus == "moderate" || ramGb <= 8 -> 384
            else -> 512
        }

        val spec = matchedSpec ?: SocSpec(
            marketingName = if (isSnapdragon) "Qualcomm Snapdragon ($upperModel)" else "${Build.MANUFACTURER} $upperModel",
            gpuName = if (isSnapdragon) "Adreno GPU" else "Mobile GPU",
            hasHexagonHtp = isSnapdragon,
            defaultBackend = if (isSnapdragon) "adreno-vulkan" else "nnapi"
        )

        return JSObject().apply {
            put("platform", "android-native")
            put("isSnapdragon", isSnapdragon)
            put("socModel", upperModel)
            put("socMarketingName", spec.marketingName)
            put("gpuName", spec.gpuName)
            put("hasHexagonNpu", spec.hasHexagonHtp)
            put("hasWebGpu", Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU)
            put("hasFp16", true)
            put("ramGb", ramGb)
            put("cpuCores", Runtime.getRuntime().availableProcessors())
            put("thermalStatus", thermalStatus)
            put("thermalHeadroom", thermalHeadroom.toDouble())
            put("recommendedBackend", spec.defaultBackend)
            put("recommendedTileSize", recommendedTile)
        }
    }

    fun readThermalStatus(pm: PowerManager): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return "nominal"
        return when (pm.currentThermalStatus) {
            PowerManager.THERMAL_STATUS_NONE -> "nominal"
            PowerManager.THERMAL_STATUS_LIGHT -> "light"
            PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
            else -> "severe"
        }
    }
}
