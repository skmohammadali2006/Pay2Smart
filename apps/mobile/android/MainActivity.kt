package dev.dioxus.main

import android.os.Bundle
import androidx.activity.OnBackPressedCallback

typealias BuildConfig = `in`.rechargepay.app.BuildConfig

class MainActivity : WryActivity() {
    private external fun onBack(): Boolean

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
