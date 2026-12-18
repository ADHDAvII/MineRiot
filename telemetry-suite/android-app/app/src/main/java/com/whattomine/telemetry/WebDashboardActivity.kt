package com.whattomine.telemetry

import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat

class WebDashboardActivity : AppCompatActivity() {
    private lateinit var dashboardView: WebView
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null

    private val zipPickerLauncher = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        fileChooserCallback?.onReceiveValue(if (uri == null) null else arrayOf(uri))
        fileChooserCallback = null
    }

    private val assetLoader by lazy {
        WebViewAssetLoader.Builder()
            .setDomain(ASSET_DOMAIN)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        dashboardView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(Color.BLACK)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.cacheMode = WebSettings.LOAD_NO_CACHE
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.setSupportMultipleWindows(false)
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.builtInZoomControls = false
            overScrollMode = android.webkit.WebView.OVER_SCROLL_NEVER
            settings.userAgentString = "${settings.userAgentString} MINERIOTWebView/2.1.5"
            webViewClient = object : WebViewClientCompat() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest,
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                        ?: super.shouldInterceptRequest(view, request)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest,
                ): Boolean {
                    val uri = request.url
                    if (uri.scheme == "https" && uri.host == ASSET_DOMAIN) return false
                    if (uri.scheme != "https" && uri.scheme != "http") return true

                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        true
                    } catch (error: ActivityNotFoundException) {
                        Toast.makeText(
                            this@WebDashboardActivity,
                            "No browser is available to open this link.",
                            Toast.LENGTH_SHORT,
                        ).show()
                        true
                    }
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView,
                    callback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams,
                ): Boolean {
                    fileChooserCallback?.onReceiveValue(null)
                    fileChooserCallback = callback
                    zipPickerLauncher.launch(
                        arrayOf("application/zip", "application/x-zip-compressed"),
                    )
                    return true
                }
            }
        }

        clearWebViewCacheOnAppUpgrade()
        setContentView(dashboardView)
        dashboardView.loadUrl("$ASSET_ORIGIN/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (dashboardView.canGoBack()) {
                    dashboardView.goBack()
                } else {
                    finish()
                }
            }
        })
    }

    override fun onDestroy() {
        fileChooserCallback?.onReceiveValue(null)
        fileChooserCallback = null
        dashboardView.stopLoading()
        dashboardView.destroy()
        super.onDestroy()
    }

    private fun clearWebViewCacheOnAppUpgrade() {
        val preferences = getSharedPreferences("web_dashboard", MODE_PRIVATE)
        val cachedVersion = preferences.getString("asset_version_name", null)
        val currentVersion = packageManager.getPackageInfo(packageName, 0).versionName
        if (cachedVersion != currentVersion) {
            dashboardView.clearCache(true)
            preferences.edit().putString("asset_version_name", currentVersion).apply()
        }
    }

    private companion object {
        const val ASSET_DOMAIN = "appassets.androidplatform.net"
        const val ASSET_ORIGIN = "https://$ASSET_DOMAIN"
    }
}
