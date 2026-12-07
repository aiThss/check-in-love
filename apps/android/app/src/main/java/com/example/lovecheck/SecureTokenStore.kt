package com.example.lovecheck

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.net.URL
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

/**
 * Encrypts session tokens at rest using a hardware-backed AES-256-GCM key inside Android Keystore.
 * Avoids deprecated `androidx.security:security-crypto` while guaranteeing tokens are never written
 * in plaintext to SharedPreferences.
 */
object SecureTokenStore {
    private const val TAG = "LoveCheckTokenStore"
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val KEY_ALIAS = "lovecheck_token_aes_gcm_v1"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128

    private const val SECURE_PREFS = "lovecheck_secure_session"
    private const val LEGACY_PREFS = "lovecheck"
    private const val KEY_ACCESS = "enc_access_token"
    private const val KEY_REFRESH = "enc_refresh_token"
    private const val KEY_APP_LOCK = "app_lock_enabled"
    private const val REFRESH_URL = "https://api.couple.io.vn/api/auth/refresh"

    private val lock = Any()

    @Synchronized
    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        (keyStore.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }

        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
            .apply { init(spec) }
            .generateKey()
    }

    private fun encrypt(plaintext: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        val combined = ByteArray(iv.size + ciphertext.size)
        System.arraycopy(iv, 0, combined, 0, iv.size)
        System.arraycopy(ciphertext, 0, combined, iv.size, ciphertext.size)
        return Base64.encodeToString(combined, Base64.NO_WRAP)
    }

    private fun decrypt(encoded: String): String? {
        return try {
            val combined = Base64.decode(encoded, Base64.NO_WRAP)
            if (combined.size <= IV_BYTES) return null
            val iv = combined.copyOfRange(0, IV_BYTES)
            val ciphertext = combined.copyOfRange(IV_BYTES, combined.size)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(TAG_BITS, iv))
            String(cipher.doFinal(ciphertext), Charsets.UTF_8)
        } catch (error: Exception) {
            Log.w(TAG, "Unable to decrypt stored token; clearing stale entry", error)
            null
        }
    }

    private fun migrateLegacyPlaintextIfNeeded(context: Context) {
        val legacy = context.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
        val oldToken = legacy.getString("auth_token", null)
        if (!oldToken.isNullOrBlank()) {
            saveAccessToken(context, oldToken)
        }
        if (legacy.contains("auth_token")) {
            legacy.edit().remove("auth_token").apply()
        }
    }

    fun saveAccessToken(context: Context, accessToken: String?) {
        synchronized(lock) {
            val prefs = context.getSharedPreferences(SECURE_PREFS, Context.MODE_PRIVATE)
            prefs.edit().apply {
                if (accessToken.isNullOrBlank()) remove(KEY_ACCESS)
                else putString(KEY_ACCESS, encrypt(accessToken))
            }.apply()
            context.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
                .edit().remove("auth_token").apply()
        }
    }

    fun saveSession(context: Context, accessToken: String?, refreshToken: String?) {
        synchronized(lock) {
            val prefs = context.getSharedPreferences(SECURE_PREFS, Context.MODE_PRIVATE)
            prefs.edit().apply {
                if (accessToken.isNullOrBlank()) {
                    remove(KEY_ACCESS)
                    remove(KEY_REFRESH)
                } else {
                    putString(KEY_ACCESS, encrypt(accessToken))
                    if (!refreshToken.isNullOrBlank()) {
                        putString(KEY_REFRESH, encrypt(refreshToken))
                    } else {
                        remove(KEY_REFRESH)
                    }
                }
            }.apply()
            context.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
                .edit().remove("auth_token").apply()
        }
    }

    fun getAccessToken(context: Context): String {
        synchronized(lock) {
            migrateLegacyPlaintextIfNeeded(context)
            val prefs = context.getSharedPreferences(SECURE_PREFS, Context.MODE_PRIVATE)
            val encoded = prefs.getString(KEY_ACCESS, null) ?: return ""
            val plain = decrypt(encoded)
            if (plain == null) prefs.edit().remove(KEY_ACCESS).apply()
            return plain.orEmpty()
        }
    }

    fun getRefreshToken(context: Context): String {
        synchronized(lock) {
            val prefs = context.getSharedPreferences(SECURE_PREFS, Context.MODE_PRIVATE)
            val encoded = prefs.getString(KEY_REFRESH, null) ?: return ""
            val plain = decrypt(encoded)
            if (plain == null) prefs.edit().remove(KEY_REFRESH).apply()
            return plain.orEmpty()
        }
    }

    fun clear(context: Context) {
        synchronized(lock) {
            context.getSharedPreferences(SECURE_PREFS, Context.MODE_PRIVATE)
                .edit()
                .remove(KEY_ACCESS)
                .remove(KEY_REFRESH)
                .apply()
            context.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
                .edit()
                .remove("auth_token")
                .apply()
        }
    }

    fun isAppLockEnabled(context: Context): Boolean {
        return context.getSharedPreferences(SECURE_PREFS, Context.MODE_PRIVATE)
            .getBoolean(KEY_APP_LOCK, false)
    }

    fun setAppLockEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(SECURE_PREFS, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_APP_LOCK, enabled)
            .apply()
    }

    /**
     * Exchanges the stored refresh token for a fresh access token during background work
     * (e.g. inline notification reply when the short-lived access token has expired).
     */
    fun refreshAccessTokenBlocking(context: Context): String? {
        val refreshToken = getRefreshToken(context)
        if (refreshToken.isBlank()) return null

        var conn: HttpsURLConnection? = null
        return try {
            val body = JSONObject().put("refreshToken", refreshToken).toString()
            conn = (URL(REFRESH_URL).openConnection() as HttpsURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 8_000
                readTimeout = 8_000
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Accept", "application/json")
            }
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            if (conn.responseCode in 200..299) {
                val json = JSONObject(conn.inputStream.bufferedReader().readText())
                val newAccess = json.optString("token", "")
                val newRefresh = json.optString("refreshToken", "").ifBlank { refreshToken }
                if (newAccess.isNotBlank()) {
                    saveSession(context, newAccess, newRefresh)
                    newAccess
                } else {
                    null
                }
            } else {
                if (conn.responseCode == 401 || conn.responseCode == 403) {
                    clear(context)
                }
                null
            }
        } catch (error: Exception) {
            Log.w(TAG, "Background token refresh failed", error)
            null
        } finally {
            conn?.disconnect()
        }
    }
}
