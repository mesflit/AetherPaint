package com.aetherpaint.app

import android.os.Bundle
import android.view.WindowManager
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(SnapdragonAIPlugin::class.java)
        super.onCreate(savedInstanceState)
        // Keep display responsive while drawing or running on-device Snapdragon inference
        window.addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED)
    }
}
