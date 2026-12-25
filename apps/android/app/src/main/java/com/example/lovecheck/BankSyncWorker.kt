package com.example.lovecheck

import android.content.Context
import android.util.Log
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

class BankSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : Worker(appContext, params) {

    override fun doWork(): Result {
        val packageName = inputData.getString(KEY_PACKAGE).orEmpty()
        val bankName = inputData.getString(KEY_BANK_NAME).orEmpty()
        val amount = inputData.getLong(KEY_AMOUNT, 0L)
        val content = inputData.getString(KEY_CONTENT).orEmpty()
        val senderName = inputData.getString(KEY_SENDER_NAME)
        val rawHash = inputData.getString(KEY_RAW_HASH).orEmpty()

        if (packageName.isBlank() || bankName.isBlank() || amount < 1_000L || rawHash.isBlank()) {
            return Result.failure()
        }

        var token = SecureTokenStore.getAccessToken(applicationContext)
        if (token.isBlank()) {
            token = SecureTokenStore.refreshAccessTokenBlocking(applicationContext).orEmpty()
        }
        if (token.isBlank()) {
            BankNotiPrefs.recordSyncResult(applicationContext, false, "Chưa đăng nhập phiên trên app")
            return Result.failure()
        }

        val payload = JSONObject().apply {
            put("packageName", packageName)
            put("bankName", bankName)
            put("amount", amount)
            put("content", content)
            if (!senderName.isNullOrBlank()) put("senderName", senderName)
            put("rawHash", rawHash)
        }.toString()

        return try {
            var code = postNotification(token, payload)
            if (code == 401) {
                val refreshed = SecureTokenStore.refreshAccessTokenBlocking(applicationContext)
                if (!refreshed.isNullOrBlank()) {
                    code = postNotification(refreshed, payload)
                }
            }
            when {
                code in 200..299 -> {
                    BankNotiPrefs.recordSyncResult(applicationContext, true)
                    Result.success()
                }
                code in 500..599 || code == 429 -> Result.retry()
                else -> {
                    BankNotiPrefs.recordSyncResult(applicationContext, false, "HTTP $code")
                    Result.failure()
                }
            }
        } catch (err: Exception) {
            Log.w(TAG, "Failed to sync bank notification, retrying", err)
            if (runAttemptCount < 4) Result.retry() else {
                BankNotiPrefs.recordSyncResult(applicationContext, false, err.message ?: "Lỗi mạng")
                Result.failure()
            }
        }
    }

    private fun postNotification(token: String, body: String): Int {
        var conn: HttpsURLConnection? = null
        return try {
            conn = (URL(API_URL).openConnection() as HttpsURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 8_000
                readTimeout = 8_000
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Accept", "application/json")
            }
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            conn.responseCode
        } finally {
            conn?.disconnect()
        }
    }

    companion object {
        const val KEY_PACKAGE = "packageName"
        const val KEY_BANK_NAME = "bankName"
        const val KEY_AMOUNT = "amount"
        const val KEY_CONTENT = "content"
        const val KEY_SENDER_NAME = "senderName"
        const val KEY_RAW_HASH = "rawHash"
        private const val API_URL = "https://api.couple.io.vn/api/piggy-bank/auto-sync/android-notification"
        private const val TAG = "LoveCheckBankSync"
    }
}
