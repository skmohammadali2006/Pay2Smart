package dev.dioxus.main

import android.os.Bundle
import androidx.activity.OnBackPressedCallback

typealias BuildConfig = `in`.pay2smart.app.BuildConfig

class MainActivity : WryActivity() {
    private external fun onBack(): Boolean

    // The app keeps its own screen stack. Do not let WryActivity send the
    // system back gesture to the WebView's browser history.
    override val handleBackNavigation: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // Pop the in-app screen stack first. At the root, let Android exit normally.
                if (!onBack()) {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                    isEnabled = true
                }
            }
        })
    }
}
