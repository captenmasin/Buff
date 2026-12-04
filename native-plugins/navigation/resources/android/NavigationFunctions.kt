package com.buff.navigation

import androidx.fragment.app.FragmentActivity
import com.nativephp.mobile.bridge.BridgeFunction
import com.nativephp.mobile.bridge.BridgeResponse
import com.nativephp.mobile.network.WebViewManager

object NavigationFunctions {
    class Back(private val activity: FragmentActivity) : BridgeFunction {
        override fun execute(parameters: Map<String, Any>): Map<String, Any> {
            activity.runOnUiThread {
                val webView = WebViewManager.embeddedWebViews().lastOrNull { it.isShown }
                if (webView == null) {
                    activity.moveTaskToBack(true)
                } else {
                    webView.evaluateJavascript("window.__buffHandleAndroidBack?.() === true") { handled ->
                        if (handled != "true") {
                            if (webView.canGoBack()) webView.goBack() else activity.moveTaskToBack(true)
                        }
                    }
                }
            }
            return BridgeResponse.success(mapOf("dispatched" to true))
        }
    }
}
