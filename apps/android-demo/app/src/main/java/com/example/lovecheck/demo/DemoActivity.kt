package com.example.lovecheck.demo

import android.annotation.SuppressLint
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class DemoActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private lateinit var errorOverlay: LinearLayout
    private lateinit var errorDetailView: TextView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return@registerForActivityResult
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        callback.onReceiveValue(uris)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        WebView.setWebContentsDebuggingEnabled(true)
        val systemDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !systemDark
            isAppearanceLightNavigationBars = !systemDark
        }

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#F8E2E7"))
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(Color.TRANSPARENT)
            overScrollMode = View.OVER_SCROLL_NEVER
        }

        errorDetailView = TextView(this).apply {
            textSize = 14f
            setTextColor(Color.parseColor("#593944"))
            gravity = Gravity.CENTER
            setPadding(0, 12, 0, 24)
        }

        errorOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#F8E2E7"))
            setPadding(64, 64, 64, 64)
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )

            addView(
                TextView(this@DemoActivity).apply {
                    text = "Không tải được trang Demo"
                    textSize = 20f
                    setTextColor(Color.parseColor("#1F0F15"))
                    gravity = Gravity.CENTER
                },
            )
            addView(errorDetailView)
            addView(
                Button(this@DemoActivity).apply {
                    text = "Thử tải lại"
                    setOnClickListener {
                        visibility = View.GONE
                        webView.loadUrl(DEMO_URL)
                    }
                },
            )
        }

        root.addView(webView)
        root.addView(errorOverlay)
        setContentView(root)

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val density = resources.displayMetrics.density.coerceAtLeast(1f)
            val topDp = (bars.top / density).toInt()
            val bottomDp = (bars.bottom / density).toInt()
            val imeDp = ((ime.bottom - bars.bottom).coerceAtLeast(0) / density).toInt()
            webView.post {
                webView.evaluateJavascript(
                    """
                    (function(){
                      var r = document.documentElement.style;
                      r.setProperty('--safe-top', '${topDp}px');
                      r.setProperty('--safe-bottom', '${bottomDp}px');
                      r.setProperty('--android-nav-bar', '${bottomDp}px');
                      r.setProperty('--keyboard-offset', '${imeDp}px');
                      document.documentElement.classList.toggle('keyboard-open', ${imeDp > 80});
                    })();
                    """.trimIndent(),
                    null,
                )
            }
            insets
        }

        configureWebView()

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        finish()
                    }
                }
            },
        )

        webView.loadUrl(DEMO_URL)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            setSupportMultipleWindows(false)
            userAgentString = "$userAgentString LoveCheckDemoWrapper/1.0"
        }

        webView.addJavascriptInterface(DemoBridge(), "LoveCheckAndroid")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                val uri = request.url
                val host = uri.host?.lowercase().orEmpty()
                if (uri.scheme == "https" && host in ALLOWED_HOSTS) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    true
                }
            }

            override fun onPageFinished(view: WebView, url: String?) {
                super.onPageFinished(view, url)
                errorOverlay.visibility = View.GONE
                ViewCompat.requestApplyInsets(view)
                view.evaluateJavascript(
                    """
                    (function(){
                      if (window.__cilDemoBarSync) return;
                      window.__cilDemoBarSync = true;
                      var sync = function(){
                        var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
                        if (window.LoveCheckAndroid && window.LoveCheckAndroid.setSystemBarTheme) {
                          window.LoveCheckAndroid.setSystemBarTheme(isDark);
                        }
                      };
                      sync();
                      new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
                    })();
                    """.trimIndent(),
                    null,
                )
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError,
            ) {
                super.onReceivedError(view, request, error)
                if (request.isForMainFrame) {
                    errorDetailView.text = "Kiểm tra kết nối mạng tới demo.couple.io.vn (${error.description})"
                    errorOverlay.visibility = View.VISIBLE
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?,
            ): Boolean {
                this@DemoActivity.filePathCallback?.onReceiveValue(null)
                this@DemoActivity.filePathCallback = filePathCallback
                val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                }
                return try {
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    this@DemoActivity.filePathCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                request?.deny()
            }
        }
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    inner class DemoBridge {
        @JavascriptInterface
        fun isDemoApp(): Boolean = true

        @JavascriptInterface
        fun getAppVersion(): String = "1.0.0-demo"

        @JavascriptInterface
        fun triggerHaptic(type: String?) {
            mainHandler.post {
                val code = when (type) {
                    "heavy", "error" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        HapticFeedbackConstants.REJECT
                    } else {
                        HapticFeedbackConstants.LONG_PRESS
                    }
                    "success" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        HapticFeedbackConstants.CONFIRM
                    } else {
                        HapticFeedbackConstants.KEYBOARD_TAP
                    }
                    else -> HapticFeedbackConstants.CLOCK_TICK
                }
                webView.performHapticFeedback(code)
            }
        }

        @JavascriptInterface
        fun setSystemBarTheme(isDark: Boolean) {
            mainHandler.post {
                val controller = WindowCompat.getInsetsController(window, window.decorView)
                controller.isAppearanceLightStatusBars = !isDark
                controller.isAppearanceLightNavigationBars = !isDark
            }
        }
    }

    companion object {
        private const val DEMO_URL = "https://demo.couple.io.vn"
        private val ALLOWED_HOSTS = setOf(
            "demo.couple.io.vn",
            "check-in-love-demo.pages.dev",
        )
    }
}
