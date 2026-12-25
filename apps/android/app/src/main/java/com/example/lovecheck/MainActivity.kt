package com.example.lovecheck

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.media.AudioAttributes
import android.media.MediaRecorder
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.Settings
import android.util.Log
import android.util.Base64
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialException
import androidx.fragment.app.FragmentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import com.example.lovecheck.ui.glass.PlatformBackdrop
import com.example.lovecheck.ui.glass.liquidGlass
import com.example.lovecheck.ui.glass.rememberBackdrop
import com.kyant.backdrop.backdrops.layerBackdrop
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.doOnNextLayout
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.messaging.FirebaseMessaging
import java.io.File
import java.io.IOException
import java.net.URL
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import javax.net.ssl.HttpsURLConnection
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject

private const val PENDING_CHECKIN_PHOTO = "pending_checkin_photo"

class LoveCheckBridge(
    private val context: Context,
    private val isTrustedPage: () -> Boolean,
    private val onGoogleSignInRequested: () -> Unit,
    private val onAppLockChanged: (Boolean) -> Unit,
    private val onCheckUpdateRequested: () -> Unit = {},
    private val onStartNativeVoiceRecording: (Int) -> Unit = {},
    private val onStopNativeVoiceRecording: () -> Unit = {},
    private val onCancelNativeVoiceRecording: () -> Unit = {},
) {
    private val mainHandler = Handler(Looper.getMainLooper())

    private fun resolveRemoteUrl(url: String): String {
        val trimmedUrl = url.trim()
        if (trimmedUrl.startsWith("https://") || trimmedUrl.startsWith("http://")) {
            return trimmedUrl
        }
        return "https://couple.io.vn/${trimmedUrl.trimStart('/')}"
    }

    private fun isAllowedDownloadUrl(rawUrl: String): Boolean {
        val uri = Uri.parse(rawUrl)
        val host = uri.host?.lowercase(Locale.US) ?: return false
        return uri.scheme.equals("https", ignoreCase = true) &&
            (host == "couple.io.vn" || host == "api.couple.io.vn")
    }

    private fun isAllowedMediaUrl(rawUrl: String): Boolean {
        val uri = Uri.parse(rawUrl)
        val host = uri.host?.lowercase(Locale.US) ?: return false
        return uri.scheme.equals("https", ignoreCase = true) &&
            (host == "couple.io.vn" || host == "api.couple.io.vn" || host.endsWith(".r2.dev"))
    }

    private fun sanitizeFilename(rawName: String): String {
        val leaf = rawName.substringAfterLast('/').substringAfterLast('\\')
            .replace("..", "")
            .replace(Regex("[^0-9A-Za-z._-]"), "_")
            .trim('.', '_')
        return leaf.take(80).ifBlank { "lovecheck-media.jpg" }
    }

    @JavascriptInterface
    fun updateWidget(streak: Int, partnerName: String) {
        if (!isTrustedPage()) return
        LoveCheckWidgetProvider.updateWidgetData(context, streak, partnerName)
    }

    @JavascriptInterface
    fun updatePartnerCheckin(
        partnerName: String,
        checkinType: String,
        text: String,
        imageUrl: String?,
        timestamp: String?,
    ) {
        if (!isTrustedPage()) return
        val safeImageUrl = imageUrl?.let(::resolveRemoteUrl)?.takeIf(::isAllowedMediaUrl)
        LoveCheckQuickWidgetProvider.updatePartnerCheckin(
            context,
            partnerName,
            checkinType,
            text,
            safeImageUrl,
            timestamp,
        )
    }

    @JavascriptInterface
    fun downloadFile(url: String, filename: String) {
        if (!isTrustedPage()) return
        try {
            val resolved = resolveRemoteUrl(url)
            if (!isAllowedDownloadUrl(resolved)) {
                Log.w("LoveCheckBridge", "Blocked download from untrusted URL")
                return
            }
            val safeName = sanitizeFilename(filename)
            val request = DownloadManager.Request(Uri.parse(resolved))
                .setTitle(safeName)
                .setDescription("Đang tải ảnh check-in...")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName)

            val downloadManager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            downloadManager.enqueue(request)
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    @JavascriptInterface
    fun openPhotoViewer(
        photoUrl: String,
        caption: String,
        ownerName: String,
        dateStr: String,
        fileName: String,
    ) {
        if (!isTrustedPage()) return
        try {
            val resolvedPhotoUrl = resolveRemoteUrl(photoUrl)
            if (!isAllowedMediaUrl(resolvedPhotoUrl)) {
                Log.w("LoveCheckBridge", "Blocked PhotoViewer URL outside allowed media hosts")
                return
            }
            val intent = Intent(context, PhotoViewerActivity::class.java).apply {
                putExtra("photoUrl", resolvedPhotoUrl)
                putExtra("caption", caption)
                putExtra("ownerName", ownerName)
                putExtra("dateStr", dateStr)
                putExtra("fileName", sanitizeFilename(fileName))
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    @JavascriptInterface
    fun signInWithGoogle() {
        if (!isTrustedPage()) return
        mainHandler.post(onGoogleSignInRequested)
    }

    @JavascriptInterface
    fun checkForUpdate() {
        if (!isTrustedPage()) return
        mainHandler.post(onCheckUpdateRequested)
    }

    @JavascriptInterface
    fun canRecordNativeVoice(): Boolean {
        if (!isTrustedPage()) return false
        return true
    }

    @JavascriptInterface
    fun startNativeVoiceRecording(maxDurationSec: Int) {
        if (!isTrustedPage()) return
        val clampedSec = maxDurationSec.coerceIn(3, 120)
        mainHandler.post { onStartNativeVoiceRecording(clampedSec) }
    }

    @JavascriptInterface
    fun stopNativeVoiceRecording() {
        if (!isTrustedPage()) return
        mainHandler.post(onStopNativeVoiceRecording)
    }

    @JavascriptInterface
    fun cancelNativeVoiceRecording() {
        if (!isTrustedPage()) return
        mainHandler.post(onCancelNativeVoiceRecording)
    }

    /**
     * Returns the latest FCM token retained by Android. The PWA can pull this
     * after its JavaScript listener and session are ready, rather than relying
     * on a single page-load callback from the native activity.
     */
    @JavascriptInterface
    fun getFcmToken(): String {
        if (!isTrustedPage()) return ""
        val prefs = context.getSharedPreferences("lovecheck", Context.MODE_PRIVATE)
        return prefs.getString("fcm_token", "").orEmpty()
    }

    @JavascriptInterface
    fun setAuthToken(token: String?) {
        if (!isTrustedPage()) return
        if (token.isNullOrBlank()) {
            SecureTokenStore.clear(context)
        } else {
            SecureTokenStore.saveAccessToken(context, token)
        }
    }

    @JavascriptInterface
    fun setAuthSession(accessToken: String?, refreshToken: String?) {
        if (!isTrustedPage()) return
        if (accessToken.isNullOrBlank()) {
            SecureTokenStore.clear(context)
        } else {
            SecureTokenStore.saveSession(context, accessToken, refreshToken)
        }
    }

    @JavascriptInterface
    fun setAppLock(enabled: Boolean) {
        if (!isTrustedPage()) return
        SecureTokenStore.setAppLockEnabled(context, enabled)
        mainHandler.post { onAppLockChanged(enabled) }
    }

    @JavascriptInterface
    fun isAppLockEnabled(): Boolean {
        if (!isTrustedPage()) return false
        return SecureTokenStore.isAppLockEnabled(context)
    }

    @JavascriptInterface
    fun getBankNotiStatus(): String {
        if (!isTrustedPage()) return "{\"supported\":false}"
        return BankNotiPrefs.buildStatusJson(context)
    }

    @JavascriptInterface
    fun openNotificationListenerSettings() {
        if (!isTrustedPage()) return
        mainHandler.post {
            try {
                val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (err: Exception) {
                Log.w("LoveCheckBridge", "Unable to open notification listener settings", err)
            }
        }
    }

    @JavascriptInterface
    fun configureBankNoti(configJson: String): Boolean {
        if (!isTrustedPage()) return false
        return BankNotiPrefs.configureFromJson(context, configJson)
    }

    @JavascriptInterface
    fun testParseBankNoti(packageName: String, title: String, text: String): String {
        if (!isTrustedPage()) return "{\"matched\":false}"
        val parsed = BankNotificationParser.parse(
            packageName = packageName,
            title = title,
            text = text,
            prefix = BankNotiPrefs.getPrefix(context),
            strictPrefix = BankNotiPrefs.isStrictPrefix(context),
        )
        return JSONObject().apply {
            put("matched", parsed.matched)
            put("bankName", parsed.bankName)
            parsed.amount?.let { put("amount", it) }
            put("content", parsed.content)
            put("reason", parsed.reason)
        }.toString()
    }

    @JavascriptInterface
    fun getFcmDebugInfo(): String {
        if (!isTrustedPage()) return "{}"
        val prefs = context.getSharedPreferences("lovecheck", Context.MODE_PRIVATE)
        val token = prefs.getString("fcm_token", "").orEmpty()
        val error = prefs.getString("fcm_error", "").orEmpty()
        val escapedToken = JSONObject.quote(token)
        val escapedError = JSONObject.quote(error)
        return "{\"token\":$escapedToken,\"error\":$escapedError}"
    }

    /** Photo taken for a check-in while Android had to destroy the page that asked for it. */
    @JavascriptInterface
    fun getPendingCheckinPhoto(): String {
        if (!isTrustedPage()) return ""
        val prefs = context.getSharedPreferences("lovecheck", Context.MODE_PRIVATE)
        val rawUri = prefs.getString(PENDING_CHECKIN_PHOTO, null) ?: return ""
        prefs.edit().remove(PENDING_CHECKIN_PHOTO).apply()
        return try {
            val uri = Uri.parse(rawUri)
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return ""
            JSONObject().apply {
                put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
                put("type", context.contentResolver.getType(uri) ?: "image/jpeg")
            }.toString()
        } catch (error: Exception) {
            Log.w("LoveCheckCamera", "Could not read the recovered check-in photo", error)
            ""
        }
    }

    @JavascriptInterface
    fun getPendingShareData(): String {
        if (!isTrustedPage()) return "{\"text\":\"\",\"images\":[]}"
        val prefs = context.getSharedPreferences("lovecheck", Context.MODE_PRIVATE)
        val text = prefs.getString("pending_share_text", "").orEmpty()
        val uriValues = prefs.getString("pending_share_uris", "").orEmpty()
            .split('\n')
            .map(String::trim)
            .filter(String::isNotEmpty)
        val images = org.json.JSONArray()
        uriValues.take(4).forEach { rawUri ->
            try {
                val uri = Uri.parse(rawUri)
                val bytes = context.contentResolver.openInputStream(uri)?.use { input ->
                    input.readBytes().take(8 * 1024 * 1024).toByteArray()
                } ?: return@forEach
                val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                images.put(org.json.JSONObject().apply {
                    put("dataUrl", "data:$mime;base64,${Base64.encodeToString(bytes, Base64.NO_WRAP)}")
                    put("name", "shared-image.jpg")
                    put("type", mime)
                })
            } catch (_: Exception) {
                // A revoked grant should not prevent the text share from arriving.
            }
        }
        prefs.edit().remove("pending_share_text").remove("pending_share_uris").apply()
        return org.json.JSONObject().apply {
            put("text", text)
            put("images", images)
        }.toString()
    }

    private fun getBitmapFromUrl(urlStr: String): Bitmap? {
        return try {
            val url = URL(urlStr)
            val connection = url.openConnection() as HttpsURLConnection
            connection.doInput = true
            connection.connectTimeout = 2500
            connection.readTimeout = 2500
            connection.connect()
            val input = connection.inputStream
            val bitmap = BitmapFactory.decodeStream(input)
            input.close()
            connection.disconnect()
            bitmap
        } catch (e: Exception) {
            null
        }
    }

    private fun getSquareBitmap(bitmap: Bitmap): Bitmap? {
        return try {
            val size = minOf(bitmap.width, bitmap.height)
            if (size <= 0) return null

            val left = (bitmap.width - size) / 2
            val top = (bitmap.height - size) / 2
            Bitmap.createBitmap(bitmap, left, top, size, size)
        } catch (e: Exception) {
            null
        }
    }

    private fun getCircleBitmap(bitmap: Bitmap): Bitmap? {
        return try {
            val minSize = Math.min(bitmap.width, bitmap.height)
            if (minSize <= 0) return null

            val output = Bitmap.createBitmap(minSize, minSize, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            val paint = Paint()
            val rect = Rect(0, 0, minSize, minSize)
            paint.isAntiAlias = true
            canvas.drawARGB(0, 0, 0, 0)
            paint.color = 0xff424242.toInt()

            val radius = (minSize / 2).toFloat()
            canvas.drawCircle(radius, radius, radius, paint)
            paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
            canvas.drawBitmap(bitmap, rect, rect, paint)
            output
        } catch (e: Exception) {
            null
        }
    }

    private fun normalizeLocalNotificationTitle(title: String): String {
        val suffixes = listOf(
            " đã gửi ảnh mới 📸",
            " đã gửi ảnh mới",
            " đã nhắn cho bạn",
            " đã react check-in của bạn",
            " đã reply check-in của bạn",
            " đã check-in! 💕",
            " đã check-in!",
        )
        return suffixes.firstNotNullOfOrNull { suffix ->
            title.takeIf { it.endsWith(suffix) }?.removeSuffix(suffix)?.trim()
        } ?: title
    }

    private fun compactLocalNotificationBody(body: String, photoUrl: String?): String {
        val trimmed = body.trim()
        val isGenericPhotoText = trimmed.isEmpty() ||
            trimmed.equals("Xem ngay nào!", ignoreCase = true) ||
            trimmed.equals("vừa gửi 1 ảnh check-in", ignoreCase = true) ||
            trimmed.equals("vừa gửi 1 ảnh check in", ignoreCase = true)

        return if (!photoUrl.isNullOrBlank() && isGenericPhotoText) "Ảnh mới 📸" else body
    }

    @JavascriptInterface
    fun showLocalNotification(
        title: String,
        body: String,
        targetUrl: String,
        photoUrl: String?,
        senderAvatar: String?,
        messageId: String?
    ) {
        if (!isTrustedPage()) return
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val displayTitle = normalizeLocalNotificationTitle(title)
                val displayBody = compactLocalNotificationBody(body, photoUrl)
                val channelId = "realtime_interactions"
                val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                val defaultSoundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    val audioAttributes = AudioAttributes.Builder()
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
                        .build()

                    val channel = NotificationChannel(
                        channelId,
                        "Tương tác thời gian thực",
                        NotificationManager.IMPORTANCE_HIGH
                    ).apply {
                        description = "Thông báo react, reply, tin nhắn và check-in thời gian thực"
                        enableLights(true)
                        enableVibration(true)
                        vibrationPattern = longArrayOf(0, 250, 150, 250)
                        lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                        setSound(defaultSoundUri, audioAttributes)
                    }
                    notificationManager.createNotificationChannel(channel)
                }

                val fullTargetUrl = if (targetUrl.startsWith("http://") || targetUrl.startsWith("https://")) {
                    targetUrl
                } else {
                    "https://couple.io.vn${if (targetUrl.startsWith("/")) "" else "/"}$targetUrl"
                }

                val intent = Intent(context, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    data = Uri.parse(fullTargetUrl)
                    putExtra("targetUrl", targetUrl)
                }
                val pendingIntent = PendingIntent.getActivity(
                    context,
                    (System.currentTimeMillis() % 100000).toInt(),
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )

                // Download and crop sender avatar safely to circular icon
                var avatarBitmap: Bitmap? = null
                if (!senderAvatar.isNullOrBlank()) {
                    val resolvedAvatarUrl = if (senderAvatar.startsWith("/")) {
                        "https://couple.io.vn$senderAvatar"
                    } else {
                        senderAvatar
                    }
                    val bitmap = getBitmapFromUrl(resolvedAvatarUrl)
                    if (bitmap != null) {
                        avatarBitmap = getCircleBitmap(bitmap)
                    }
                }

                val largeIcon = avatarBitmap ?: BitmapFactory.decodeResource(context.resources, R.mipmap.ic_launcher)

                // Download photo preview if attached
                var photoBitmap: Bitmap? = null
                if (!photoUrl.isNullOrBlank()) {
                    val resolvedPhotoUrl = if (photoUrl.startsWith("/")) {
                        "https://couple.io.vn$photoUrl"
                    } else {
                        photoUrl
                    }
                    photoBitmap = getBitmapFromUrl(resolvedPhotoUrl)?.let { getSquareBitmap(it) }
                }

                val builder = NotificationCompat.Builder(context, channelId)
                    .setSmallIcon(R.drawable.ic_notification)
                    .setLargeIcon(largeIcon)
                    .setColor(0xFFFF3B7F.toInt())
                    .setContentTitle(displayTitle)
                    .setContentText(displayBody)
                    .setPriority(NotificationCompat.PRIORITY_MAX)
                    .setDefaults(NotificationCompat.DEFAULT_ALL)
                    .setSound(defaultSoundUri)
                    .setVibrate(longArrayOf(0, 250, 150, 250))
                    .setAutoCancel(true)
                    .setContentIntent(pendingIntent)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)

                if (photoBitmap != null) {
                    builder.setStyle(
                        NotificationCompat.BigPictureStyle()
                            .bigPicture(photoBitmap)
                            .setSummaryText(displayBody)
                    )
                } else {
                    builder.setStyle(NotificationCompat.BigTextStyle().bigText(displayBody))
                }

                val notificationId = (System.currentTimeMillis() % 100000).toInt()
                addNotificationReplyAction(context, builder, notificationId, messageId)
                notificationManager.notify(notificationId, builder.build())
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    @JavascriptInterface
    fun showLocalNotification(
        title: String,
        body: String,
        targetUrl: String,
        photoUrl: String?,
        senderAvatar: String?
    ) {
        showLocalNotification(title, body, targetUrl, photoUrl, senderAvatar, null)
    }

    @JavascriptInterface
    fun showLocalNotification(title: String, body: String, targetUrl: String, photoUrl: String?) {
        showLocalNotification(title, body, targetUrl, photoUrl, null, null)
    }
}

class MainActivity : FragmentActivity() {

    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var fileChooserActive = false
    private var suppressWebBackUntil = 0L
    private var cameraPhotoUri: Uri? = null
    private var cameraPhotoFile: File? = null
    private var webView: WebView? = null
    private var restoredPageUrl: String? = null
    @Volatile private var currentPageUrl: String? = APP_URL
    private var pendingFcmToken: String? = null
    private var webPageLoaded = false
    private var appLocked by mutableStateOf(false)
    private var backgroundedAtMs: Long = 0L
    private var biometricPromptInFlight = false
    private val isDebuggableApp: Boolean
        get() = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
    private var pendingShareUris: List<Uri> = emptyList()
    private var pendingShareText: String = ""
    private val updateCheckLock = Any()
    private var updateCheckRunning = false
    private var lastUpdateCheckAt = 0L
    private var updateUiState by mutableStateOf<UpdateUiState?>(null)
    private val updateProgressHandler = Handler(Looper.getMainLooper())
    private var updateProgressRunnable: Runnable? = null
    private var nativeGoogleSignInInProgress = false
    private val credentialManager by lazy(LazyThreadSafetyMode.NONE) {
        CredentialManager.create(this)
    }

    private val fcmReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val token = intent?.getStringExtra("token")
            if (token != null) {
                runOnUiThread { injectFcmToken(token) }
            }
        }
    }

    private var pendingWebAudioPermissionRequest: PermissionRequest? = null
    private var pendingNativeVoiceMaxSec: Int? = null
    private var nativeMediaRecorder: MediaRecorder? = null
    private var nativeVoiceFile: File? = null
    private var nativeVoiceStartedAtMs: Long = 0L
    private val nativeVoiceAmpHandler = Handler(Looper.getMainLooper())
    private val nativeVoiceAmpRunnable = object : Runnable {
        override fun run() {
            val rec = nativeMediaRecorder ?: return
            val rawAmp = try {
                rec.maxAmplitude
            } catch (_: Exception) {
                0
            }
            val normalized = kotlin.math.sqrt((rawAmp.coerceIn(0, 32767) / 32767.0)).toFloat()
            val level = (0.14f + normalized * 0.86f).coerceIn(0.14f, 1.0f)
            webView?.evaluateJavascript(
                "window.onNativeVoiceLevel && window.onNativeVoiceLevel(${String.format(Locale.US, "%.3f", level)});",
                null,
            )
            nativeVoiceAmpHandler.postDelayed(this, 120L)
        }
    }

    private val audioPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        val pendingWeb = pendingWebAudioPermissionRequest
        pendingWebAudioPermissionRequest = null
        if (pendingWeb != null) {
            if (granted) {
                pendingWeb.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
            } else {
                pendingWeb.deny()
            }
        }

        val pendingVoiceSec = pendingNativeVoiceMaxSec
        pendingNativeVoiceMaxSec = null
        if (pendingVoiceSec != null) {
            if (granted) {
                startNativeVoiceRecordingInternal(pendingVoiceSec)
            } else {
                emitNativeVoiceError(
                    "permission_denied",
                    "Bạn chưa cấp quyền Micro cho Check IN Love.",
                )
            }
        }
    }

    private fun emitNativeVoiceError(code: String, message: String) {
        val qCode = JSONObject.quote(code)
        val qMsg = JSONObject.quote(message)
        runOnUiThread {
            webView?.evaluateJavascript(
                "window.onNativeVoiceError && window.onNativeVoiceError($qCode, $qMsg);",
                null,
            )
        }
    }

    private fun releaseNativeVoiceRecorder(deleteFile: Boolean) {
        nativeVoiceAmpHandler.removeCallbacks(nativeVoiceAmpRunnable)
        val rec = nativeMediaRecorder
        nativeMediaRecorder = null
        if (rec != null) {
            try {
                rec.stop()
            } catch (_: Exception) {
            }
            try {
                rec.reset()
            } catch (_: Exception) {
            }
            try {
                rec.release()
            } catch (_: Exception) {
            }
        }
        if (deleteFile) {
            try {
                nativeVoiceFile?.delete()
            } catch (_: Exception) {
            }
            nativeVoiceFile = null
        }
    }

    @Suppress("DEPRECATION")
    private fun startNativeVoiceRecordingInternal(maxDurationSec: Int) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingNativeVoiceMaxSec = maxDurationSec
            audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            return
        }

        releaseNativeVoiceRecorder(deleteFile = true)

        try {
            val outFile = File(cacheDir, "lovecheck_voice_${System.currentTimeMillis()}.m4a")
            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(this)
            } else {
                MediaRecorder()
            }
            rec.setAudioSource(MediaRecorder.AudioSource.MIC)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            rec.setAudioChannels(1)
            rec.setAudioSamplingRate(44100)
            rec.setAudioEncodingBitRate(64000)
            rec.setMaxDuration(maxDurationSec * 1000)
            rec.setOutputFile(outFile.absolutePath)
            rec.setOnInfoListener { _, what, _ ->
                if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) {
                    stopNativeVoiceRecordingInternal()
                }
            }
            rec.prepare()
            rec.start()

            nativeMediaRecorder = rec
            nativeVoiceFile = outFile
            nativeVoiceStartedAtMs = SystemClock.elapsedRealtime()
            nativeVoiceAmpHandler.postDelayed(nativeVoiceAmpRunnable, 100L)

            webView?.evaluateJavascript(
                "window.onNativeVoiceStarted && window.onNativeVoiceStarted();",
                null,
            )
        } catch (e: Exception) {
            Log.e(TAG, "Native voice recording failed to start", e)
            releaseNativeVoiceRecorder(deleteFile = true)
            emitNativeVoiceError(
                "hardware_error",
                "Không thể mở Micro lúc này. Hãy thử lại hoặc kiểm tra quyền Micro.",
            )
        }
    }

    private fun stopNativeVoiceRecordingInternal() {
        val outFile = nativeVoiceFile
        if (nativeMediaRecorder == null || outFile == null) {
            releaseNativeVoiceRecorder(deleteFile = true)
            return
        }
        val durationMs = (SystemClock.elapsedRealtime() - nativeVoiceStartedAtMs).coerceAtLeast(500L)
        releaseNativeVoiceRecorder(deleteFile = false)
        nativeVoiceFile = null

        Thread {
            try {
                val bytes = if (outFile.exists()) outFile.readBytes() else ByteArray(0)
                try {
                    outFile.delete()
                } catch (_: Exception) {
                }
                if (bytes.isEmpty()) {
                    emitNativeVoiceError("empty_audio", "Bản ghi âm trống, bạn thử ghi lại nhé.")
                    return@Thread
                }
                val payload = JSONObject()
                    .put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
                    .put("mimeType", "audio/mp4")
                    .put("durationMs", durationMs)
                runOnUiThread {
                    webView?.evaluateJavascript(
                        "window.onNativeVoiceRecorded && window.onNativeVoiceRecorded($payload);",
                        null,
                    )
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to read recorded voice file", e)
                try {
                    outFile.delete()
                } catch (_: Exception) {
                }
                emitNativeVoiceError("read_error", "Không đọc được bản ghi âm, thử lại nhé.")
            }
        }.start()
    }

    private fun cancelNativeVoiceRecordingInternal() {
        pendingNativeVoiceMaxSec = null
        releaseNativeVoiceRecorder(deleteFile = true)
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        fileChooserActive = false
        suppressWebBackUntil =
            android.os.SystemClock.elapsedRealtime() + FILE_CHOOSER_BACK_GUARD_MS

        val callback = fileUploadCallback
        fileUploadCallback = null

        val uris = if (result.resultCode == Activity.RESULT_OK) {
            parseFileChooserResult(result.data)
        } else {
            null
        }

        if (callback != null) {
            callback.onReceiveValue(uris)
        } else {
            uris?.firstOrNull()?.let(::keepPhotoForRestoredCheckin)
        }
        cameraPhotoUri = null
        cameraPhotoFile = null
    }

    private fun fetchFcmTokenWithRetry(retryCount: Int = 0) {
        try {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                val prefs = getSharedPreferences("lovecheck", Context.MODE_PRIVATE)
                if (task.isSuccessful) {
                    val token = task.result
                    Log.i("LoveCheckFCM", "FCM token fetched successfully: $token")
                    prefs.edit()
                        .putString("fcm_token", token)
                        .putString("fcm_error", "")
                        .apply()
                    runOnUiThread { injectFcmToken(token) }
                } else {
                    val errorMsg = task.exception?.message ?: "Unknown error"
                    Log.e("LoveCheckFCM", "Failed to fetch FCM token (attempt $retryCount): $errorMsg", task.exception)
                    prefs.edit().putString("fcm_error", errorMsg).apply()
                    if (retryCount < 4) {
                        Handler(Looper.getMainLooper()).postDelayed({
                            fetchFcmTokenWithRetry(retryCount + 1)
                        }, 2500L * (retryCount + 1))
                    }
                }
            }
        } catch (e: Exception) {
            val errorMsg = e.message ?: "Exception calling FirebaseMessaging"
            Log.e("LoveCheckFCM", "Exception calling FirebaseMessaging", e)
            val prefs = getSharedPreferences("lovecheck", Context.MODE_PRIVATE)
            prefs.edit().putString("fcm_error", errorMsg).apply()
        }
    }

    private var pendingForceUpdateCheck = false

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WebView.setWebContentsDebuggingEnabled(isDebuggableApp)
        applySecureFlag()
        if (SecureTokenStore.isAppLockEnabled(this)) {
            appLocked = true
        }
        if (intent?.getBooleanExtra("forceCheckUpdate", false) == true) {
            intent.removeExtra("forceCheckUpdate")
            pendingForceUpdateCheck = true
        }
        captureIncomingShare(intent)
        restorePageState(savedInstanceState)

        val filter = IntentFilter("com.example.lovecheck.FCM_TOKEN_UPDATE")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(fcmReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(fcmReceiver, filter)
        }

        fetchFcmTokenWithRetry(0)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS,
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                101,
            )
        }

        setupDailyReminders(this)

        setContent {
            val backdrop = rememberBackdrop()
            Box(modifier = Modifier.fillMaxSize()) {
                AndroidView(
                    factory = { context ->
                        StickerWebView(context).apply {
                        webView = this
                        setBackgroundColor(pageBackground(context.resources.configuration))

                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
                        }

                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.databaseEnabled = true
                        settings.allowFileAccess = false
                        settings.allowContentAccess = false
                        settings.mediaPlaybackRequiresUserGesture = false
                        settings.loadsImagesAutomatically = true
                        settings.javaScriptCanOpenWindowsAutomatically = true
                        settings.setSupportZoom(false)
                        settings.cacheMode = android.webkit.WebSettings.LOAD_DEFAULT

                        val versionName = packageManager
                            .getPackageInfo(packageName, 0)
                            .versionName
                            ?: "unknown"
                        settings.userAgentString =
                            settings.userAgentString + " LoveCheckAndroidWrapper/$versionName"

                        addJavascriptInterface(
                            LoveCheckBridge(
                                context = context.applicationContext,
                                isTrustedPage = { isTrustedBridgePage() },
                                onGoogleSignInRequested = { startNativeGoogleSignIn() },
                                onAppLockChanged = { applySecureFlag() },
                                onCheckUpdateRequested = {
                                    synchronized(updateCheckLock) { lastUpdateCheckAt = 0L }
                                    if (!restorePendingUpdateDownload()) {
                                        checkUpdate(force = true)
                                    }
                                },
                                onStartNativeVoiceRecording = { maxSec ->
                                    startNativeVoiceRecordingInternal(maxSec)
                                },
                                onStopNativeVoiceRecording = {
                                    stopNativeVoiceRecordingInternal()
                                },
                                onCancelNativeVoiceRecording = {
                                    cancelNativeVoiceRecordingInternal()
                                },
                            ),
                            "LoveCheckAndroid",
                        )

                        webViewClient = object : WebViewClient() {
                            override fun onPageStarted(
                                view: WebView,
                                url: String?,
                                favicon: Bitmap?,
                            ) {
                                currentPageUrl = url
                                super.onPageStarted(view, url, favicon)
                            }

                            override fun doUpdateVisitedHistory(
                                view: WebView,
                                url: String?,
                                isReload: Boolean,
                            ) {
                                currentPageUrl = url
                                super.doUpdateVisitedHistory(view, url, isReload)
                            }

                            override fun onPageFinished(view: WebView, url: String) {
                                currentPageUrl = url
                                super.onPageFinished(view, url)
                                webPageLoaded = true
                                dispatchPendingShareToWeb()
                                dispatchPendingCheckinPhotoToWeb()
                                injectSystemBarInsets(view)

                                installAndroidCardLayoutGuard(view)

                                pendingFcmToken?.let { token ->
                                    pendingFcmToken = null
                                    injectFcmToken(token)
                                }
                            }

                            override fun shouldOverrideUrlLoading(
                                view: WebView,
                                request: WebResourceRequest,
                            ): Boolean {
                                if (request.url.scheme == RETRY_SCHEME) {
                                    view.loadUrl(APP_URL)
                                    return true
                                }

                                if (isAllowedInWebView(request.url, isDebuggableApp)) {
                                    return false
                                }

                                try {
                                    val action = if (request.url.scheme == "mailto") Intent.ACTION_SENDTO else Intent.ACTION_VIEW; context.startActivity(Intent(action, request.url))
                                } catch (_: Exception) {
                                    // Ignore malformed or unsupported external links.
                                }
                                return true
                            }

                            override fun onReceivedError(
                                view: WebView,
                                request: WebResourceRequest,
                                error: WebResourceError,
                            ) {
                                if (request.isForMainFrame) {
                                    view.loadDataWithBaseURL(
                                        APP_URL,
                                        buildErrorHtml(),
                                        "text/html",
                                        "UTF-8",
                                        null,
                                    )
                                }
                            }
                        }

                        webChromeClient = object : WebChromeClient() {
                            override fun onShowFileChooser(
                                webView: WebView,
                                filePathCallback: ValueCallback<Array<Uri>>,
                                fileChooserParams: FileChooserParams,
                            ): Boolean {
                                fileChooserActive = true
                                suppressWebBackUntil = 0L
                                fileUploadCallback?.onReceiveValue(null)
                                fileUploadCallback = filePathCallback

                                val cameraIntent = buildCameraIntent(context)
                                if (fileChooserParams.isCaptureEnabled && cameraIntent != null) {
                                    fileChooserLauncher.launch(cameraIntent)
                                    return true
                                }

                                fileChooserLauncher.launch(buildImagePickIntent())
                                return true
                            }

                            override fun onPermissionRequest(request: PermissionRequest) {
                                val origin = request.origin
                                val isTrustedOrigin =
                                    origin != null &&
                                        origin.scheme == "https" &&
                                        origin.host.equals("couple.io.vn", ignoreCase = true)
                                val wantsAudio =
                                    request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)

                                if (!isTrustedOrigin || !wantsAudio) {
                                    request.deny()
                                    return
                                }

                                runOnUiThread {
                                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                        request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                                    } else {
                                        pendingWebAudioPermissionRequest?.deny()
                                        pendingWebAudioPermissionRequest = request
                                        audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                    }
                                }
                            }

                            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                                if (pendingWebAudioPermissionRequest === request) {
                                    pendingWebAudioPermissionRequest = null
                                }
                            }
                        }

                            loadUrl(restoredPageUrl ?: initialUrlFromIntent(intent))
                        }
                    },
                    modifier = Modifier
                        .fillMaxSize()
                        .layerBackdrop(backdrop),
                )

                updateUiState?.let { state ->
                    UpdateBottomBar(
                        state = state,
                        backdrop = backdrop,
                        onPrimary = { onUpdatePrimaryAction(state) },
                        onSecondary = { onUpdateSecondaryAction(state) },
                    )
                }

                if (appLocked) {
                    AppLockOverlay(onUnlock = { promptBiometricUnlock() })
                }
            }
        }

        installBackHandler()
    }

    override fun onResume() {
        super.onResume()
        applySecureFlag()
        if (SecureTokenStore.isAppLockEnabled(this)) {
            val awayMs = if (backgroundedAtMs > 0L) SystemClock.elapsedRealtime() - backgroundedAtMs else 0L
            if (appLocked || awayMs >= APP_LOCK_TIMEOUT_MS) {
                appLocked = true
                promptBiometricUnlock()
            }
        } else {
            appLocked = false
        }
        backgroundedAtMs = 0L
        if (pendingForceUpdateCheck) {
            pendingForceUpdateCheck = false
            synchronized(updateCheckLock) { lastUpdateCheckAt = 0L }
            if (!restorePendingUpdateDownload()) {
                checkUpdate(force = true)
            }
        } else if (!restorePendingUpdateDownload()) {
            checkUpdate()
        }
    }

    /** Rotating (often while the camera is open) or switching dark mode keeps the page alive. */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val view = webView ?: return
        view.setBackgroundColor(pageBackground(newConfig))
        // System bars get their new size during the layout pass that follows a rotation.
        view.doOnNextLayout { injectSystemBarInsets(view) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(STATE_PAGE_URL, currentPageUrl)
        if (fileChooserActive) {
            outState.putString(STATE_CAMERA_FILE, cameraPhotoFile?.absolutePath)
        }
    }

    /**
     * Android may destroy this Activity to free memory while the camera app is open. Go back to
     * the same page afterwards instead of Home, and keep track of the photo being taken.
     */
    private fun restorePageState(savedInstanceState: Bundle?) {
        if (savedInstanceState == null) {
            getSharedPreferences("lovecheck", Context.MODE_PRIVATE).edit()
                .remove(PENDING_CHECKIN_PHOTO)
                .apply()
            return
        }
        restoredPageUrl = savedInstanceState.getString(STATE_PAGE_URL)
            ?.takeIf { isAllowedInWebView(Uri.parse(it), isDebuggableApp) }
        savedInstanceState.getString(STATE_CAMERA_FILE)?.let { path ->
            val file = File(path)
            cameraPhotoFile = file
            cameraPhotoUri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", file)
        }
    }

    private fun keepPhotoForRestoredCheckin(uri: Uri) {
        if (restoredPageUrl?.let { Uri.parse(it).path } != CHECKIN_PATH) return
        getSharedPreferences("lovecheck", Context.MODE_PRIVATE).edit()
            .putString(PENDING_CHECKIN_PHOTO, uri.toString())
            .apply()
        dispatchPendingCheckinPhotoToWeb()
    }

    private fun dispatchPendingCheckinPhotoToWeb() {
        if (!webPageLoaded) return
        if (!getSharedPreferences("lovecheck", Context.MODE_PRIVATE).contains(PENDING_CHECKIN_PHOTO)) return
        webView?.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('lovecheck:android-checkin-photo'));",
            null,
        )
    }

    private fun pageBackground(configuration: Configuration): Int {
        val isNight = configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK ==
            Configuration.UI_MODE_NIGHT_YES
        return if (isNight) 0xFF261824.toInt() else 0xFFF8E2E7.toInt()
    }

    private fun injectSystemBarInsets(view: WebView) {
        val insets = ViewCompat.getRootWindowInsets(window.decorView)
        val statusBarPx = insets?.getInsets(WindowInsetsCompat.Type.statusBars())?.top ?: 0
        val navBarPx = insets?.getInsets(WindowInsetsCompat.Type.navigationBars())?.bottom ?: 0
        val density = resources.displayMetrics.density
        val statusBarDp = (statusBarPx.toFloat() / density + 0.5f).toInt()
        val navBarDp = (navBarPx.toFloat() / density + 0.5f).toInt()

        view.evaluateJavascript(
            """(function(){
                var r=document.documentElement.style;
                r.setProperty('--android-status-bar','${statusBarDp}px');
                r.setProperty('--android-nav-bar','${navBarDp}px');
            })();""".trimIndent(),
            null,
        )
    }

    override fun onStop() {
        backgroundedAtMs = SystemClock.elapsedRealtime()
        super.onStop()
    }

    private fun applySecureFlag() {
        window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    private fun isTrustedBridgePage(): Boolean {
        val raw = currentPageUrl ?: return false
        val uri = Uri.parse(raw)
        val host = uri.host?.lowercase(Locale.US) ?: return false
        if (uri.scheme.equals("https", ignoreCase = true) && host == "couple.io.vn") {
            return true
        }
        return isDebuggableApp && host in debugAllowedHosts
    }

    private fun promptBiometricUnlock() {
        if (biometricPromptInFlight || !appLocked) return
        val authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        val canAuth = BiometricManager.from(this).canAuthenticate(authenticators)
        if (canAuth != BiometricManager.BIOMETRIC_SUCCESS) {
            appLocked = false
            return
        }
        biometricPromptInFlight = true
        val executor = ContextCompat.getMainExecutor(this)
        val prompt = BiometricPrompt(
            this,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    biometricPromptInFlight = false
                    appLocked = false
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    biometricPromptInFlight = false
                }

                override fun onAuthenticationFailed() {
                    // Prompt remains open for retry.
                }
            },
        )
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Mở khóa Check IN Love")
            .setSubtitle("Xác thực vân tay, khuôn mặt hoặc PIN thiết bị")
            .setAllowedAuthenticators(authenticators)
            .build()
        prompt.authenticate(info)
    }

    override fun onPause() {
        stopUpdateProgressTracking()
        super.onPause()
    }

    private fun installBackHandler() {
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (
                        fileChooserActive ||
                        android.os.SystemClock.elapsedRealtime() < suppressWebBackUntil
                    ) {
                        // Returning from the native camera/file picker can deliver one
                        // extra Back event to the host Activity. Do not let it pop the
                        // previous SPA tab after the chooser has already returned.
                        return
                    }

                    val currentWebView = webView ?: return

                    // Route every system/predictive Back gesture through the web history.
                    // This lets the PWA close its active modal/history layer or restore
                    // the previous tab. At the app root history.back() is a no-op, so
                    // MainActivity stays open instead of being finished by Android.
                    currentWebView.evaluateJavascript(
                        "window.history.back();",
                        null,
                    )
                }
            },
        )
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra("forceCheckUpdate", false)) {
            intent.removeExtra("forceCheckUpdate")
            synchronized(updateCheckLock) { lastUpdateCheckAt = 0L }
            if (!restorePendingUpdateDownload()) {
                checkUpdate(force = true)
            }
        }
        captureIncomingShare(intent)
        val url = initialUrlFromIntent(intent)
        if (url != APP_URL) {
            webView?.loadUrl(url)
        }
    }

    private fun captureIncomingShare(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND && intent?.action != Intent.ACTION_SEND_MULTIPLE) return
        pendingShareText = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
        val uris = mutableListOf<Uri>()
        intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let(uris::addAll)
        intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let(uris::add)
        intent.clipData?.let { clip ->
            for (index in 0 until clip.itemCount) clip.getItemAt(index).uri?.let(uris::add)
        }
        pendingShareUris = uris.distinct().take(4)
        if (pendingShareUris.isEmpty() && pendingShareText.isBlank()) return
        getSharedPreferences("lovecheck", Context.MODE_PRIVATE).edit()
            .putString("pending_share_text", pendingShareText)
            .putString("pending_share_uris", pendingShareUris.joinToString("\n") { it.toString() })
            .apply()
        dispatchPendingShareToWeb()
    }

    private fun dispatchPendingShareToWeb() {
        if (!webPageLoaded) return
        webView?.post {
            webView?.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('lovecheck:android-share'));",
                null,
            )
        }
    }

    private fun parseFileChooserResult(data: Intent?): Array<Uri>? {
        val clipData = data?.clipData
        if (clipData != null && clipData.itemCount > 0) {
            return Array(clipData.itemCount) { index -> clipData.getItemAt(index).uri }
        }

        data?.data?.let { return arrayOf(it) }

        return if (
            cameraPhotoUri != null &&
            cameraPhotoFile?.exists() == true &&
            (cameraPhotoFile?.length() ?: 0L) > 0L
        ) {
            arrayOf(cameraPhotoUri!!)
        } else {
            null
        }
    }

    private fun buildImagePickIntent(): Intent {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Intent(MediaStore.ACTION_PICK_IMAGES).apply {
                type = "image/*"
            }
        } else {
            Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "image/*"
            }
        }
    }

    private fun buildCameraIntent(context: Context): Intent? {
        val captureIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
        return try {
            val photoFile = createTempImageFile()
            val uri = FileProvider.getUriForFile(
                context,
                "${packageName}.fileprovider",
                photoFile,
            )

            cameraPhotoFile = photoFile
            cameraPhotoUri = uri

            captureIntent.apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
                )
            }
        } catch (_: IOException) {
            cameraPhotoFile = null
            cameraPhotoUri = null
            null
        }
    }

    @Throws(IOException::class)
    private fun createTempImageFile(): File {
        val timeStamp = SimpleDateFormat(
            "yyyyMMdd_HHmmss",
            Locale.getDefault(),
        ).format(Date())
        val imageFileName = "JPEG_${timeStamp}_"
        val storageDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES)
        return File.createTempFile(imageFileName, ".jpg", storageDir)
    }

    private fun initialUrlFromIntent(intent: Intent?): String {
        val targetUrl = intent?.getStringExtra("targetUrl")
            ?: intent?.extras?.getString("targetUrl")
            ?: intent?.getStringExtra("url")
            ?: intent?.extras?.getString("url")

        if (!targetUrl.isNullOrBlank()) {
            val fullUrl = if (targetUrl.startsWith("http://") || targetUrl.startsWith("https://")) {
                targetUrl
            } else {
                "$APP_URL${if (targetUrl.startsWith("/")) "" else "/"}$targetUrl"
            }
            val uri = Uri.parse(fullUrl)
            if (isAllowedInWebView(uri, isDebuggableApp)) return fullUrl
        }

        val data = intent?.data ?: return APP_URL
        return if (isAllowedInWebView(data, isDebuggableApp)) data.toString() else APP_URL
    }

    private fun installAndroidCardLayoutGuard(view: WebView) {
        // Android WebView can report a zero-sized scratch canvas for several frames
        // right after a fixed modal is attached. The web card retries only a handful
        // of animation frames, closes itself, and its focus/pageshow retry loop then
        // opens it again, producing a stack of "Thiệp chưa tải xong" toasts.
        // Keep this fix APK-only: give the card shell a stable viewport-sized layout
        // before the PWA's canvas initializer measures it. No PWA source is changed.
        view.evaluateJavascript(
            """
            (function installLoveCheckAndroidCardLayoutGuard() {
              if (window.__loveCheckAndroidCardLayoutGuardInstalled) return;
              window.__loveCheckAndroidCardLayoutGuardInstalled = true;

              var style = document.getElementById('lovecheck-android-card-layout-guard');
              if (!style) {
                style = document.createElement('style');
                style.id = 'lovecheck-android-card-layout-guard';
                style.textContent =
                  '.android-wrapper .occasion-overlay{' +
                    'width:100vw!important;height:100dvh!important;min-height:100vh!important;' +
                  '}' +
                  '.android-wrapper .occasion-shell{' +
                    'min-width:1px!important;min-height:1px!important;' +
                  '}' +
                  '.android-wrapper .occasion-scratch{' +
                    'display:block!important;min-width:1px!important;min-height:1px!important;' +
                  '}';
                (document.head || document.documentElement).appendChild(style);
              }

              var primeCardLayout = function(root) {
                var overlay = root && root.matches && root.matches('.occasion-overlay')
                  ? root
                  : root && root.querySelector
                    ? root.querySelector('.occasion-overlay')
                    : null;
                if (!overlay) return;

                var shell = overlay.querySelector('.occasion-shell');
                var canvas = overlay.querySelector('.occasion-scratch');
                if (!shell || !canvas) return;

                // Force one synchronous layout pass before the card's next rAF.
                shell.getBoundingClientRect();
                canvas.getBoundingClientRect();
              };

              var observer = new MutationObserver(function(records) {
                records.forEach(function(record) {
                  record.addedNodes.forEach(function(node) {
                    if (node && node.nodeType === 1) primeCardLayout(node);
                  });
                });
              });
              observer.observe(document.documentElement, { childList: true, subtree: true });
              primeCardLayout(document);
            })();
            """.trimIndent(),
            null,
        )
    }

    private fun injectFcmToken(token: String) {
        if (!webPageLoaded) {
            pendingFcmToken = token
            return
        }

        val escaped = JSONObject.quote(token)
        webView?.evaluateJavascript(
            "if (typeof window.onFcmTokenReceived === 'function') { window.onFcmTokenReceived($escaped); }",
            null,
        )
    }

    private fun startNativeGoogleSignIn() {
        if (nativeGoogleSignInInProgress || isFinishing || isDestroyed) return

        nativeGoogleSignInInProgress = true
        lifecycleScope.launch {
            try {
                val result = requestNativeGoogleCredential()
                val credential = result.credential
                if (
                    credential !is CustomCredential ||
                    credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                ) {
                    throw IllegalStateException("Unexpected Google credential type")
                }

                val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
                injectNativeGoogleCredential(googleCredential.idToken)
            } catch (error: GetCredentialException) {
                val errorType = error::class.java.simpleName
                Log.w(
                    TAG,
                    "Native Google sign-in unavailable: $errorType: ${error.message}",
                    error,
                )
                if (isUserCancelledCredentialRequest(error)) {
                    injectNativeGoogleError("CANCELLED")
                } else {
                    injectNativeGoogleError(nativeGoogleErrorMessage(error))
                }
            } catch (error: Exception) {
                val errorType = error::class.java.simpleName
                Log.e(
                    TAG,
                    "Native Google sign-in failed: $errorType: ${error.message}",
                    error,
                )
                injectNativeGoogleError("Không thể mở đăng nhập Google. Vui lòng thử lại.")
            } finally {
                nativeGoogleSignInInProgress = false
            }
        }
    }

    private suspend fun requestNativeGoogleCredential() = run {
        val webClientId = getString(R.string.google_web_client_id)
        val buttonOption = GetSignInWithGoogleOption.Builder(webClientId).build()
        val buttonRequest = GetCredentialRequest.Builder()
            .addCredentialOption(buttonOption)
            .build()

        try {
            credentialManager.getCredential(
                request = buttonRequest,
                context = this@MainActivity,
            )
        } catch (error: GetCredentialException) {
            if (isUserCancelledCredentialRequest(error)) throw error

            Log.w(
                TAG,
                "Google button flow failed; retrying with account picker: " +
                    "${error::class.java.simpleName}: ${error.message}",
                error,
            )

            val accountOption = GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(webClientId)
                .build()
            val accountRequest = GetCredentialRequest.Builder()
                .addCredentialOption(accountOption)
                .build()

            try {
                credentialManager.getCredential(
                    request = accountRequest,
                    context = this@MainActivity,
                )
            } catch (fallbackError: GetCredentialException) {
                if (isGoogleConfigError(error) && !isGoogleConfigError(fallbackError)) {
                    throw error
                }
                throw fallbackError
            }
        }
    }

    private fun isGoogleConfigError(error: GetCredentialException): Boolean {
        val msg = error.message ?: ""
        return msg.contains("28444") ||
            msg.contains("Developer console", ignoreCase = true) ||
            msg.contains("Caller not whitelisted", ignoreCase = true) ||
            msg.contains("DEVELOPER_ERROR", ignoreCase = true)
    }

    private fun isUserCancelledCredentialRequest(error: GetCredentialException): Boolean {
        val errorType = error::class.java.simpleName
        val msg = error.message ?: ""
        return errorType.contains("Cancellation", ignoreCase = true) ||
            errorType.contains("Interrupted", ignoreCase = true) ||
            msg.contains("Cancelled by user", ignoreCase = true)
    }

    private fun nativeGoogleErrorMessage(error: GetCredentialException): String {
        val errorType = error::class.java.simpleName
        return when {
            isGoogleConfigError(error) ->
                "Lỗi cấu hình Google Sign-In (chữ ký SHA-1 chưa khớp trên Firebase/Google Cloud)."
            errorType.contains("NoCredential", ignoreCase = true) ->
                "Chưa chọn tài khoản Google."
            errorType.contains("ProviderConfiguration", ignoreCase = true) ->
                "Dịch vụ Google Play chưa được cấu hình cho ứng dụng này."
            errorType.contains("Unsupported", ignoreCase = true) ->
                "Thiết bị không hỗ trợ Credential Manager."
            else -> "Không thể đăng nhập Google. Vui lòng thử lại sau."
        }
    }

    private fun injectNativeGoogleCredential(idToken: String) {
        evaluateNativeGoogleCallback("onNativeGoogleCredential", idToken)
    }

    private fun injectNativeGoogleError(message: String) {
        evaluateNativeGoogleCallback("onNativeGoogleSignInError", message)
    }

    private fun evaluateNativeGoogleCallback(functionName: String, value: String) {
        val escapedValue = JSONObject.quote(value)
        webView?.post {
            webView?.evaluateJavascript(
                "if (typeof window.$functionName === 'function') { window.$functionName($escapedValue); }",
                null,
            )
        }
    }

    override fun onDestroy() {
        cancelNativeVoiceRecordingInternal()
        pendingWebAudioPermissionRequest?.deny()
        pendingWebAudioPermissionRequest = null
        stopUpdateProgressTracking()
        try {
            unregisterReceiver(fcmReceiver)
        } catch (e: Exception) {
            e.printStackTrace()
        }
        super.onDestroy()
    }

    private data class RemoteReleaseInfo(
        val version: String,
        val apkUrl: String,
        val expectedSha256: String?,
        val notes: String?,
    )

    private fun fetchLatestReleaseFromApi(): RemoteReleaseInfo? {
        var conn: HttpsURLConnection? = null
        return try {
            conn = (URL(APP_UPDATE_API_URL).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 5000
                readTimeout = 5000
                requestMethod = "GET"
                setRequestProperty("User-Agent", "LoveCheckUpdater")
                setRequestProperty("Cache-Control", "no-cache")
                setRequestProperty("Accept", "application/json")
            }
            if (conn.responseCode != 200) return null
            val response = conn.inputStream.bufferedReader().readText()
            val json = JSONObject(response)
            val version = json.optString("version", "")
                .ifBlank { json.optString("tagName", "") }
                .trim()
                .removePrefix("v")
            if (version.isBlank()) return null

            val primaryUrl = json.optString("apkUrl", "").trim()
            val fallbackUrl = json.optString("githubApkUrl", "").trim()
            val apkUrl = when {
                primaryUrl.isNotBlank() && isTrustedUpdateApkUrl(primaryUrl) -> primaryUrl
                fallbackUrl.isNotBlank() && isTrustedUpdateApkUrl(fallbackUrl) -> fallbackUrl
                else -> return null
            }
            val sha = extractExpectedSha256(
                json.optString("sha256", ""),
                json.optString("notes", ""),
            )
            val notes = json.optString("notes", "").trim().takeIf { it.isNotEmpty() }
            RemoteReleaseInfo(version, apkUrl, sha, notes)
        } catch (e: Exception) {
            Log.w(TAG, "Primary app-update API check failed; falling back to GitHub", e)
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun fetchLatestReleaseFromGithub(): RemoteReleaseInfo? {
        var conn: HttpsURLConnection? = null
        return try {
            conn = (URL(GITHUB_RELEASE_API_URL).openConnection() as HttpsURLConnection).apply {
                connectTimeout = 7000
                readTimeout = 7000
                requestMethod = "GET"
                setRequestProperty("User-Agent", "LoveCheckUpdater")
                setRequestProperty("Cache-Control", "no-cache")
                setRequestProperty("Accept", "application/vnd.github+json")
            }
            if (conn.responseCode != 200) return null
            val response = conn.inputStream.bufferedReader().readText()
            val json = JSONObject(response)
            val latestVersion = json.optString("tag_name", "").trim().removePrefix("v")
            if (latestVersion.isBlank()) return null

            val assets = json.optJSONArray("assets") ?: return null
            val releaseBody = json.optString("body", "")
            for (i in 0 until assets.length()) {
                val asset = assets.getJSONObject(i)
                if (asset.optString("name", "").endsWith(".apk", ignoreCase = true)) {
                    val candidate = asset.optString("browser_download_url", "")
                    if (isTrustedUpdateApkUrl(candidate)) {
                        val sha = extractExpectedSha256(asset.optString("digest", ""), releaseBody)
                        return RemoteReleaseInfo(
                            version = latestVersion,
                            apkUrl = candidate,
                            expectedSha256 = sha,
                            notes = releaseBody.trim().takeIf { it.isNotEmpty() },
                        )
                    }
                    break
                }
            }
            null
        } catch (e: Exception) {
            Log.w(TAG, "GitHub release fallback check failed", e)
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun checkUpdate(force: Boolean = false) {
        val now = android.os.SystemClock.elapsedRealtime()
        synchronized(updateCheckLock) {
            if (updateCheckRunning || updateUiState != null) return
            if (!force && now - lastUpdateCheckAt < UPDATE_CHECK_INTERVAL_MS) return
            updateCheckRunning = true
            lastUpdateCheckAt = now
        }

        Thread {
            try {
                val currentVersion = packageManager
                    .getPackageInfo(packageName, 0)
                    .versionName
                    ?: ""
                val latest = fetchLatestReleaseFromApi() ?: fetchLatestReleaseFromGithub()
                if (latest != null && compareVersions(latest.version, currentVersion) > 0) {
                    runOnUiThread {
                        showUpdateAvailable(
                            version = latest.version,
                            url = latest.apkUrl,
                            expectedSha256 = latest.expectedSha256,
                            notes = latest.notes,
                        )
                    }
                }
            } catch (e: Exception) {
                e.printStackTrace()
            } finally {
                synchronized(updateCheckLock) {
                    updateCheckRunning = false
                }
            }
        }.start()
    }

    private fun showUpdateAvailable(
        version: String,
        url: String,
        expectedSha256: String? = null,
        notes: String? = null,
    ) {
        if (isFinishing || isDestroyed || updateUiState != null) return

        val summaryLine = notes
            ?.lineSequence()
            ?.map { it.trim().trimStart('#', '-', '*', ' ') }
            ?.firstOrNull {
                it.isNotEmpty() &&
                    !it.startsWith("sha-256", ignoreCase = true) &&
                    !it.startsWith("sha256", ignoreCase = true) &&
                    !it.startsWith("check in love", ignoreCase = true)
            }
            ?.take(120)
        val detail = if (!summaryLine.isNullOrBlank()) {
            "Đã có Check IN Love v$version — $summaryLine"
        } else {
            "Đã có Check IN Love v$version. Chạm để tải xuống và cài đặt ngay."
        }
        updateUiState = UpdateUiState(
            stage = UpdateStage.AVAILABLE,
            version = version,
            apkUrl = url,
            expectedSha256 = expectedSha256,
            detail = detail,
        )
    }

    private fun onUpdatePrimaryAction(state: UpdateUiState) {
        when (state.stage) {
            UpdateStage.AVAILABLE -> startUpdateDownload(state.version, state.apkUrl, state.expectedSha256)
            UpdateStage.DOWNLOADING -> Unit
            UpdateStage.READY -> installDownloadedUpdate()
            UpdateStage.FAILED -> {
                if (state.apkUrl.isNullOrBlank()) {
                    clearStoredUpdateDownload(removeDownload = true)
                    updateUiState = null
                    synchronized(updateCheckLock) { lastUpdateCheckAt = 0L }
                    checkUpdate()
                } else {
                    startUpdateDownload(state.version, state.apkUrl, state.expectedSha256)
                }
            }
        }
    }

    private fun onUpdateSecondaryAction(state: UpdateUiState) {
        when (state.stage) {
            UpdateStage.AVAILABLE -> updateUiState = null
            UpdateStage.DOWNLOADING -> cancelUpdateDownload()
            // The finished APK remains registered in DownloadManager so it can be offered
            // again after the user reopens the app.
            UpdateStage.READY -> updateUiState = null
            UpdateStage.FAILED -> {
                clearStoredUpdateDownload(removeDownload = true)
                updateUiState = null
            }
        }
    }

    private fun startUpdateDownload(version: String, apkUrl: String?, expectedSha256: String? = null) {
        if (apkUrl.isNullOrBlank() || !isTrustedUpdateApkUrl(apkUrl)) {
            Log.w(TAG, "Blocked APK update download from untrusted URL")
            return
        }

        clearStoredUpdateDownload(removeDownload = true)
        val fileVersion = version.replace(Regex("[^0-9A-Za-z._-]"), "_")
        val request = DownloadManager.Request(Uri.parse(apkUrl))
            .setTitle("Check IN Love Update v$version")
            .setDescription("Đang tải xuống phiên bản mới...")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
            .setDestinationInExternalPublicDir(
                Environment.DIRECTORY_DOWNLOADS,
                "check-in-love-update-v$fileVersion.apk",
            )

        try {
            val downloadManager = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val downloadId = downloadManager.enqueue(request)
            updatePreferences().edit()
                .putLong(UPDATE_DOWNLOAD_ID, downloadId)
                .putString(UPDATE_DOWNLOAD_VERSION, version)
                .putString(UPDATE_DOWNLOAD_URL, apkUrl)
                .putString(UPDATE_DOWNLOAD_SHA256, expectedSha256.orEmpty())
                .apply()
            updateUiState = UpdateUiState(
                stage = UpdateStage.DOWNLOADING,
                version = version,
                apkUrl = apkUrl,
                detail = "Đang chuẩn bị tải xuống...",
            )
            startUpdateProgressTracking(downloadId, version, apkUrl)
        } catch (error: Exception) {
            updateUiState = UpdateUiState(
                stage = UpdateStage.FAILED,
                version = version,
                apkUrl = apkUrl,
                detail = "Không thể bắt đầu tải xuống. Hãy thử lại.",
            )
            Log.e(TAG, "Unable to enqueue app update", error)
        }
    }

    private fun cancelUpdateDownload() {
        clearStoredUpdateDownload(removeDownload = true)
        stopUpdateProgressTracking()
        updateUiState = null
    }

    private fun restorePendingUpdateDownload(): Boolean {
        val prefs = updatePreferences()
        val downloadId = prefs.getLong(UPDATE_DOWNLOAD_ID, -1L)
        val version = prefs.getString(UPDATE_DOWNLOAD_VERSION, "").orEmpty()
        val apkUrl = prefs.getString(UPDATE_DOWNLOAD_URL, null)
        if (downloadId < 0L || version.isBlank()) return false

        val currentVersion = packageManager.getPackageInfo(packageName, 0).versionName.orEmpty()
        if (compareVersions(version, currentVersion) <= 0) {
            clearStoredUpdateDownload(removeDownload = true)
            return false
        }

        val snapshot = queryUpdateDownload(downloadId)
        if (snapshot == null) {
            clearStoredUpdateDownload(removeDownload = false)
            return false
        }

        when (snapshot.status) {
            DownloadManager.STATUS_SUCCESSFUL -> {
                updateUiState = UpdateUiState(
                    stage = UpdateStage.READY,
                    version = version,
                    apkUrl = apkUrl,
                    detail = completedDownloadDetail(snapshot),
                )
            }
            DownloadManager.STATUS_FAILED -> {
                updateUiState = UpdateUiState(
                    stage = UpdateStage.FAILED,
                    version = version,
                    apkUrl = apkUrl,
                    detail = "Không thể tải bản cập nhật. Hãy kiểm tra mạng hoặc bộ nhớ rồi thử lại.",
                )
            }
            else -> {
                showDownloadingUpdate(version, apkUrl, snapshot)
                startUpdateProgressTracking(downloadId, version, apkUrl)
            }
        }
        return true
    }

    private fun startUpdateProgressTracking(downloadId: Long, version: String, apkUrl: String?) {
        stopUpdateProgressTracking()
        val task = object : Runnable {
            override fun run() {
                when (val snapshot = queryUpdateDownload(downloadId)) {
                    null -> {
                        updateUiState = UpdateUiState(
                            stage = UpdateStage.FAILED,
                            version = version,
                            apkUrl = apkUrl,
                            detail = "Không tìm thấy tác vụ tải xuống. Hãy thử lại.",
                        )
                        stopUpdateProgressTracking()
                    }
                    else -> when (snapshot.status) {
                        DownloadManager.STATUS_SUCCESSFUL -> {
                            updateUiState = UpdateUiState(
                                stage = UpdateStage.READY,
                                version = version,
                                apkUrl = apkUrl,
                                detail = completedDownloadDetail(snapshot),
                            )
                            stopUpdateProgressTracking()
                        }
                        DownloadManager.STATUS_FAILED -> {
                            updateUiState = UpdateUiState(
                                stage = UpdateStage.FAILED,
                                version = version,
                                apkUrl = apkUrl,
                                detail = "Không thể tải bản cập nhật. Hãy kiểm tra mạng hoặc bộ nhớ rồi thử lại.",
                            )
                            stopUpdateProgressTracking()
                        }
                        else -> {
                            showDownloadingUpdate(version, apkUrl, snapshot)
                            updateProgressHandler.postDelayed(this, UPDATE_PROGRESS_INTERVAL_MS)
                        }
                    }
                }
            }
        }
        updateProgressRunnable = task
        updateProgressHandler.post(task)
    }

    private fun stopUpdateProgressTracking() {
        updateProgressRunnable?.let(updateProgressHandler::removeCallbacks)
        updateProgressRunnable = null
    }

    private fun showDownloadingUpdate(
        version: String,
        apkUrl: String?,
        snapshot: UpdateDownloadSnapshot,
    ) {
        val totalBytes = snapshot.totalBytes
        val downloadedBytes = snapshot.downloadedBytes.coerceAtLeast(0L)
        val progress = if (totalBytes > 0L) {
            ((downloadedBytes * 100L) / totalBytes).toInt().coerceIn(0, 100)
        } else {
            0
        }
        val stateText = if (snapshot.status == DownloadManager.STATUS_PAUSED) {
            "Đang chờ kết nối để tiếp tục tải..."
        } else {
            "Đang tải xuống..."
        }
        val sizeText = if (totalBytes > 0L) {
            "${formatBytes(downloadedBytes)} / ${formatBytes(totalBytes)}"
        } else {
            formatBytes(downloadedBytes)
        }
        updateUiState = UpdateUiState(
            stage = UpdateStage.DOWNLOADING,
            version = version,
            apkUrl = apkUrl,
            progress = progress,
            detail = "$stateText $sizeText",
        )
    }

    private fun completedDownloadDetail(snapshot: UpdateDownloadSnapshot): String {
        val bytes = snapshot.totalBytes.takeIf { it > 0L } ?: snapshot.downloadedBytes
        return if (bytes > 0L) {
            "Đã tải xong ${formatBytes(bytes)}. Bạn có thể cài ngay hoặc để sau."
        } else {
            "Đã tải xong. Bạn có thể cài ngay hoặc để sau."
        }
    }

    private fun installDownloadedUpdate() {
        val downloadId = updatePreferences().getLong(UPDATE_DOWNLOAD_ID, -1L)
        if (downloadId < 0L || queryUpdateDownload(downloadId)?.status != DownloadManager.STATUS_SUCCESSFUL) {
            restorePendingUpdateDownload()
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !packageManager.canRequestPackageInstalls()
        ) {
            startActivity(
                Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:$packageName"),
                ),
            )
            return
        }

        val downloadManager = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val apkUri = downloadManager.getUriForDownloadedFile(downloadId)
        if (apkUri == null) {
            updateUiState = updateUiState?.copy(
                stage = UpdateStage.FAILED,
                detail = "Không tìm thấy tệp cập nhật. Hãy tải lại.",
            )
            return
        }

        val expectedSha256 = updatePreferences().getString(UPDATE_DOWNLOAD_SHA256, "").orEmpty()
        if (expectedSha256.isNotBlank() && !verifyApkSha256(apkUri, expectedSha256)) {
            clearStoredUpdateDownload(removeDownload = true)
            updateUiState = updateUiState?.copy(
                stage = UpdateStage.FAILED,
                detail = "Tệp cập nhật không khớp mã kiểm tra SHA-256. Đã hủy cài đặt.",
            )
            return
        }

        try {
            startActivity(
                Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(apkUri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                },
            )
        } catch (error: Exception) {
            updateUiState = updateUiState?.copy(
                stage = UpdateStage.FAILED,
                detail = "Không thể mở trình cài đặt. Hãy tải lại bản cập nhật.",
            )
            Log.e(TAG, "Unable to open package installer", error)
        }
    }

    private fun queryUpdateDownload(downloadId: Long): UpdateDownloadSnapshot? {
        return try {
            val downloadManager = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            downloadManager.query(DownloadManager.Query().setFilterById(downloadId))?.use { cursor ->
                if (!cursor.moveToFirst()) return null
                UpdateDownloadSnapshot(
                    status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)),
                    downloadedBytes = cursor.getLong(
                        cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR),
                    ),
                    totalBytes = cursor.getLong(
                        cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES),
                    ),
                )
            }
        } catch (error: Exception) {
            Log.w(TAG, "Unable to read update download status", error)
            null
        }
    }

    private fun clearStoredUpdateDownload(removeDownload: Boolean) {
        val prefs = updatePreferences()
        val downloadId = prefs.getLong(UPDATE_DOWNLOAD_ID, -1L)
        if (removeDownload && downloadId >= 0L) {
            try {
                (getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).remove(downloadId)
            } catch (error: Exception) {
                Log.w(TAG, "Unable to remove update download", error)
            }
        }
        prefs.edit()
            .remove(UPDATE_DOWNLOAD_ID)
            .remove(UPDATE_DOWNLOAD_VERSION)
            .remove(UPDATE_DOWNLOAD_URL)
            .remove(UPDATE_DOWNLOAD_SHA256)
            .apply()
    }

    private fun verifyApkSha256(apkUri: Uri, expectedHex: String): Boolean {
        return try {
            val digest = MessageDigest.getInstance("SHA-256")
            contentResolver.openInputStream(apkUri)?.use { input ->
                val buffer = ByteArray(16 * 1024)
                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    digest.update(buffer, 0, read)
                }
            } ?: return false
            val actualHex = digest.digest().joinToString("") { "%02x".format(it) }
            actualHex.equals(expectedHex.trim(), ignoreCase = true)
        } catch (error: Exception) {
            Log.e(TAG, "Unable to verify downloaded APK SHA-256", error)
            false
        }
    }

    private fun updatePreferences() =
        getSharedPreferences(UPDATE_PREFERENCES, Context.MODE_PRIVATE)

    private fun formatBytes(bytes: Long): String {
        return when {
            bytes < 1024L -> "$bytes B"
            bytes < 1024L * 1024L -> "${bytes / 1024L} KB"
            else -> String.format(Locale.getDefault(), "%.1f MB", bytes / (1024f * 1024f))
        }
    }

    companion object {
        private const val TAG = "LoveCheckGoogle"
        private const val APP_URL = "https://couple.io.vn"
        private const val APP_UPDATE_API_URL = "https://api.couple.io.vn/api/app-update/latest"
        private const val GITHUB_RELEASE_API_URL = "https://api.github.com/repos/aiThss/check-in-love/releases/latest"
        private const val RETRY_SCHEME = "lovecheck"
        private const val UPDATE_CHECK_INTERVAL_MS = 60 * 1000L
        private const val UPDATE_PROGRESS_INTERVAL_MS = 400L
        private const val UPDATE_PREFERENCES = "lovecheck_update"
        private const val UPDATE_DOWNLOAD_ID = "download_id"
        private const val UPDATE_DOWNLOAD_VERSION = "download_version"
        private const val UPDATE_DOWNLOAD_URL = "download_url"
        private const val UPDATE_DOWNLOAD_SHA256 = "download_sha256"
        private const val FILE_CHOOSER_BACK_GUARD_MS = 1200L
        private const val STATE_PAGE_URL = "lovecheck_page_url"
        private const val STATE_CAMERA_FILE = "lovecheck_camera_file"
        private const val CHECKIN_PATH = "/app/checkin"
        private const val APP_LOCK_TIMEOUT_MS = 30_000L

        private val releaseAllowedHosts = setOf(
            "couple.io.vn",
            "api.couple.io.vn",
        )

        private val debugAllowedHosts = setOf(
            "localhost",
            "127.0.0.1",
            "10.0.2.2",
        )

        private fun compareVersions(left: String, right: String): Int {
            val leftParts = left.split(".", "-", "_").map { it.toIntOrNull() ?: 0 }
            val rightParts = right.split(".", "-", "_").map { it.toIntOrNull() ?: 0 }
            val max = maxOf(leftParts.size, rightParts.size)

            for (i in 0 until max) {
                val leftPart = leftParts.getOrElse(i) { 0 }
                val rightPart = rightParts.getOrElse(i) { 0 }
                if (leftPart != rightPart) return leftPart.compareTo(rightPart)
            }

            return 0
        }

        private fun isAllowedInWebView(uri: Uri, allowDebugHosts: Boolean): Boolean {
            val host = uri.host?.lowercase(Locale.US) ?: return false
            if (uri.scheme.equals("https", ignoreCase = true) && host in releaseAllowedHosts) {
                return true
            }
            return allowDebugHosts && host in debugAllowedHosts
        }

        private fun isTrustedUpdateApkUrl(rawUrl: String): Boolean {
            val uri = Uri.parse(rawUrl)
            val host = uri.host?.lowercase(Locale.US) ?: return false
            val path = uri.path.orEmpty()
            if (!uri.scheme.equals("https", ignoreCase = true)) return false
            if (host == "api.couple.io.vn" && path.startsWith("/api/app-update/download/")) {
                return true
            }
            return host == "github.com" &&
                path.startsWith("/aiThss/check-in-love/releases/download/") &&
                path.endsWith(".apk", ignoreCase = true)
        }

        private fun extractExpectedSha256(assetDigest: String, releaseBody: String): String? {
            val cleanDigest = assetDigest.trim().removePrefix("sha256:").trim()
            if (Regex("^[0-9a-fA-F]{64}$").matches(cleanDigest)) {
                return cleanDigest.lowercase(Locale.US)
            }
            val bodyMatch = Regex("""(?i)sha-?256\s*[:=]\s*([0-9a-f]{64})""").find(releaseBody)
            return bodyMatch?.groupValues?.getOrNull(1)?.lowercase(Locale.US)
        }

        private fun buildErrorHtml(): String = """
            <!doctype html>
            <html lang="vi">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
              <style>
                html,body{margin:0;height:100%;background:linear-gradient(160deg,#240046 0%,#14001f 100%);color:#fff0f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
                body{display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;box-sizing:border-box}
                .box{max-width:340px;padding:28px 24px;border-radius:28px;background:linear-gradient(135deg,rgba(58,16,86,0.62) 0%,rgba(20,0,31,0.52) 100%);border:1px solid rgba(255,170,205,0.32);box-shadow:0 18px 42px rgba(8,0,18,0.75)}
                .icon{font-size:64px;margin-bottom:16px}
                h1{font-size:24px;margin:0 0 10px}
                p{color:#a3a3a3;line-height:1.5;margin:0 0 24px}
                button{border:1px solid rgba(255,210,232,0.45);border-radius:999px;background:linear-gradient(135deg,#ff5c93 0%,#9d4edd 100%);color:#fff;padding:14px 28px;font-weight:700;font-size:16px;box-shadow:0 10px 24px rgba(255,92,147,0.45)}
              </style>
            </head>
            <body>
              <div class="box">
                <div class="icon">📡</div>
                <h1>Không tải được ứng dụng</h1>
                <p>Kiểm tra kết nối mạng rồi thử lại nhé.</p>
                <button onclick="location.href='lovecheck://retry'">Thử lại</button>
              </div>
            </body>
            </html>
        """.trimIndent()

        fun setupDailyReminders(context: Context) {
            val alarmManager =
                context.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
            val hours = listOf(7, 12, 18, 23)

            for (hour in hours) {
                val intent = Intent(context, NotificationReceiver::class.java)
                val pendingIntent = PendingIntent.getBroadcast(
                    context,
                    hour,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )

                val calendar = Calendar.getInstance().apply {
                    set(Calendar.HOUR_OF_DAY, hour)
                    set(Calendar.MINUTE, 0)
                    set(Calendar.SECOND, 0)
                    if (timeInMillis <= System.currentTimeMillis()) {
                        add(Calendar.DAY_OF_YEAR, 1)
                    }
                }

                alarmManager.setInexactRepeating(
                    android.app.AlarmManager.RTC_WAKEUP,
                    calendar.timeInMillis,
                    android.app.AlarmManager.INTERVAL_DAY,
                    pendingIntent,
                )
            }
        }
    }
}

private enum class UpdateStage {
    AVAILABLE,
    DOWNLOADING,
    READY,
    FAILED,
}

private data class UpdateUiState(
    val stage: UpdateStage,
    val version: String,
    val apkUrl: String?,
    val expectedSha256: String? = null,
    val progress: Int = 0,
    val detail: String,
)

@Composable
private fun AppLockOverlay(onUnlock: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0D0E14)),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = "Check IN Love đã khóa",
                color = Color(0xFFF4F0E8),
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
            )
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = "Xác thực vân tay, khuôn mặt hoặc PIN của thiết bị để tiếp tục.",
                color = Color(0xFFA8A5B3),
                fontSize = 14.sp,
            )
            Spacer(modifier = Modifier.height(24.dp))
            Button(
                onClick = onUnlock,
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(0xFFFF5C93),
                    contentColor = Color.White,
                ),
                shape = RoundedCornerShape(999.dp),
            ) {
                Text("Mở khóa", fontWeight = FontWeight.Bold)
            }
        }
    }
}

private data class UpdateDownloadSnapshot(
    val status: Int,
    val downloadedBytes: Long,
    val totalBytes: Long,
)

@Composable
private fun UpdateBottomBar(
    state: UpdateUiState,
    backdrop: PlatformBackdrop,
    onPrimary: () -> Unit,
    onSecondary: () -> Unit,
) {
    val title = when (state.stage) {
        UpdateStage.AVAILABLE -> "Có bản cập nhật mới"
        UpdateStage.DOWNLOADING -> "Đang tải Check IN Love v${state.version}"
        UpdateStage.READY -> "Bản v${state.version} đã sẵn sàng"
        UpdateStage.FAILED -> "Chưa tải được bản cập nhật"
    }
    val primaryLabel = when (state.stage) {
        UpdateStage.AVAILABLE -> "Tải xuống"
        UpdateStage.DOWNLOADING -> "Đang tải"
        UpdateStage.READY -> "Cập nhật"
        UpdateStage.FAILED -> "Tải lại"
    }
    val secondaryLabel = when (state.stage) {
        UpdateStage.AVAILABLE, UpdateStage.READY -> "Để sau"
        UpdateStage.DOWNLOADING -> "Hủy tải"
        UpdateStage.FAILED -> "Đóng"
    }

    val barShape = RoundedCornerShape(26.dp)
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.BottomCenter,
    ) {
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 12.dp, end = 12.dp, bottom = 14.dp)
                .liquidGlass(
                    backdrop = backdrop,
                    shape = barShape,
                    isInteractive = true,
                    tintColor = Color(0xFFFF5C93),
                    surfaceAlpha = 0.16f,
                    maxScale = 1.03f,
                )
                .border(1.dp, Color(0x66FFAACD), barShape),
            shape = barShape,
            colors = CardDefaults.cardColors(containerColor = Color(0xCC240046)),
            elevation = CardDefaults.cardElevation(defaultElevation = 14.dp),
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 18.dp, vertical = 16.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = title,
                            color = Color(0xFFFFF0F5),
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = state.detail,
                            color = Color(0xFFE5B8CE),
                            fontSize = 13.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Spacer(modifier = Modifier.width(12.dp))
                    Text(
                        text = when (state.stage) {
                            UpdateStage.AVAILABLE -> "✦"
                            UpdateStage.DOWNLOADING -> "${state.progress}%"
                            UpdateStage.READY -> "✓"
                            UpdateStage.FAILED -> "!"
                        },
                        color = Color(0xFFFF5C93),
                        fontSize = if (state.stage == UpdateStage.DOWNLOADING) 15.sp else 26.sp,
                        fontWeight = FontWeight.ExtraBold,
                    )
                }

                if (state.stage == UpdateStage.DOWNLOADING) {
                    Spacer(modifier = Modifier.height(14.dp))
                    LinearProgressIndicator(
                        progress = { state.progress / 100f },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(7.dp),
                        color = Color(0xFFFF5C93),
                        trackColor = Color(0xFF4A1040),
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedButton(
                        onClick = onSecondary,
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = Color(0xFFFFF0F5),
                        ),
                        shape = RoundedCornerShape(999.dp),
                    ) {
                        Text(secondaryLabel, fontWeight = FontWeight.Bold)
                    }
                    Button(
                        onClick = onPrimary,
                        enabled = state.stage != UpdateStage.DOWNLOADING,
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFFFF5C93),
                            contentColor = Color.White,
                            disabledContainerColor = Color(0xFF6B3053),
                            disabledContentColor = Color(0xFFE5B8CE),
                        ),
                        shape = RoundedCornerShape(999.dp),
                    ) {
                        Text(primaryLabel, fontWeight = FontWeight.ExtraBold)
                    }
                }
            }
        }
    }
}
