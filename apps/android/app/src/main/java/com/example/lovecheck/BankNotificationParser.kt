package com.example.lovecheck

import android.content.ComponentName
import android.content.Context
import android.provider.Settings
import java.security.MessageDigest
import java.text.Normalizer
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

data class ParsedBankNotification(
    val matched: Boolean,
    val bankName: String,
    val amount: Long?,
    val content: String,
    val senderName: String?,
    val rawHash: String?,
    val reason: String,
)

/**
 * Pure Kotlin parser for Vietnamese bank/e-wallet incoming balance notifications.
 * Runs 100% locally on device; strictly rejects OTPs, ads, outgoing transfers, and
 * non-prefixed personal transfers when Safe Mode (strictPrefix) is enabled.
 */
object BankNotificationParser {
    val SUPPORTED_BANKS: Map<String, String> = mapOf(
        "com.mbmobile" to "MB Bank",
        "com.VCB" to "Vietcombank",
        "vn.com.techcombank.bb.app" to "Techcombank",
        "com.vnpay.bidv" to "BIDV",
        "com.vietinbank.ipay" to "VietinBank",
        "mobile.acb.com.vn" to "ACB",
        "com.tpb.mb.gprsandroid" to "TPBank",
        "com.vnpay.vpbankonline" to "VPBank",
        "com.vib.myvib2" to "VIB",
        "com.sacombank.ewallet" to "Sacombank",
        "src.com.sacombank" to "Sacombank",
        "vn.com.msb.smartBanking" to "MSB",
        "com.ocb.omniextra" to "OCB",
        "io.lifestyle.plus" to "Timo",
        "xyz.be.cake" to "Cake",
        "com.mservice.momotransfer" to "MoMo",
        "vn.com.vng.zalopay" to "ZaloPay",
        "com.bplus.vtpay" to "Viettel Money",
    )

    private val OTP_OR_NOISE_RE = Regex(
        "\\b(otp|ma xac thuc|ma bao mat|xac nhan giao dich|smart\\s*otp|khuyen mai|uu dai|quang cao|voucher|han muc the|nhac no)\\b",
        RegexOption.IGNORE_CASE,
    )

    private val OUTGOING_HINT_RE = Regex(
        "(?:(?<![A-Za-z0-9])-\\s*\\d|\\bgiam\\b|\\btru\\b|\\brut tien\\b|\\bthanh toan thanh cong\\b|\\bchuyen tien thanh cong\\b|\\bchuyen khoan thanh cong\\b|\\bchi tieu\\b|\\bdebit\\b)",
        RegexOption.IGNORE_CASE,
    )

    private val INCOMING_HINT_RE = Regex(
        "(?:\\+\\s*\\d|\\bcong\\s+\\d|\\bnhan duoc\\b|\\bnhan tien\\b|\\btien vao\\b|\\bcredit\\b|\\bbd:\\s*\\+|\\bso du tang\\b|\\bvua chuyen cho ban\\b|\\bchuyen cho ban\\b|\\bda chuyen\\b)",
        RegexOption.IGNORE_CASE,
    )

    private val SIGNED_PLUS_AMOUNT_RE = Regex(
        "\\+\\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,12})(?:\\s*(?:vnd|vnd|d\\b))?",
        RegexOption.IGNORE_CASE,
    )

    private val LABELED_INCOMING_AMOUNT_RE = Regex(
        "(?:cong|nhan duoc|nhan tien|so tien|giao dich|bien dong|chuyen cho ban|da nhan)\\s*[:\\-]?\\s*\\+?\\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,12})",
        RegexOption.IGNORE_CASE,
    )

    private val FALLBACK_VND_AMOUNT_RE = Regex(
        "([0-9]{1,3}(?:[.,][0-9]{3})+)\\s*(?:vnd|d)\\b",
        RegexOption.IGNORE_CASE,
    )

    private val MEMO_LABEL_RE = Regex(
        "(?:ND|N\\.D|N[oộ]i\\s*dung|Content|L[oờ]i\\s*nh[aắ]n|M[oô]\\s*t[aả]|Remark|Ref)\\s*[:\\-]\\s*(.+)$",
        RegexOption.IGNORE_CASE,
    )

    private val MEMO_TAIL_TRIM_RE = Regex(
        "\\s*(?:So\\s*du|SD|Balance|Thoi\\s*gian|Luc|Ma\\s*GD|FT\\d{6,}).*$",
        RegexOption.IGNORE_CASE,
    )

    private val SENDER_FROM_RE = Regex(
        "(?:\\btu\\b|\\bfrom\\b)\\s+([A-Z][A-Z\\s]{2,40})(?:\\s+(?:chuyen|gui|toi|den|nd|noi dung)|[.,;\\-]|$)",
    )

    private val SENDER_LEAD_RE = Regex(
        "^([A-Z][A-Z\\s]{2,40})\\s+(?:vua\\s+)?(?:da\\s+)?chuyen\\b",
    )

    fun stripVietnameseAccents(input: String): String {
        val decomposed = Normalizer.normalize(input, Normalizer.Form.NFD)
        return decomposed
            .replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
            .replace('đ', 'd')
            .replace('Đ', 'D')
    }

    private fun parseAmount(raw: String): Long? {
        val digits = raw.replace(Regex("[^0-9]"), "")
        val value = digits.toLongOrNull() ?: return null
        return if (value in 1_000L..500_000_000L) value else null
    }

    fun hasPrefix(memo: String, rawPrefix: String): Boolean {
        val prefix = stripVietnameseAccents(rawPrefix)
            .uppercase(Locale.US)
            .replace(Regex("[^A-Z0-9]"), "")
            .ifBlank { "HEO" }
        val ascii = stripVietnameseAccents(memo).replace(Regex("\\s+"), " ").trim()
        val escaped = Regex.escape(prefix)
        val re = Regex("(?:^|[\\s.,;:/\\-_|(])$escaped(?=$|[\\s.,;:/\\-_0-9])", RegexOption.IGNORE_CASE)
        return re.containsMatchIn(ascii)
    }

    fun computeDedupHash(packageName: String, amount: Long, memo: String, postTimeMs: Long): String {
        val minuteBucket = postTimeMs / 60_000L
        val normalized = stripVietnameseAccents(memo)
            .uppercase(Locale.US)
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(80)
        val seed = "$packageName|$amount|$normalized|$minuteBucket"
        val digest = MessageDigest.getInstance("SHA-256").digest(seed.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }.take(32)
    }

    fun parse(
        packageName: String,
        title: String,
        text: String,
        prefix: String = "HEO",
        strictPrefix: Boolean = true,
        postTimeMs: Long = System.currentTimeMillis(),
    ): ParsedBankNotification {
        val bankName = SUPPORTED_BANKS[packageName] ?: packageName
        val combined = listOf(title.trim(), text.trim()).filter { it.isNotEmpty() }.joinToString(" · ")
        val normalizedSpace = combined.replace(Regex("\\s+"), " ").trim()
        val ascii = stripVietnameseAccents(normalizedSpace)

        if (normalizedSpace.isBlank() || OTP_OR_NOISE_RE.containsMatchIn(ascii)) {
            return ParsedBankNotification(
                matched = false,
                bankName = bankName,
                amount = null,
                content = "",
                senderName = null,
                rawHash = null,
                reason = "Bỏ qua OTP hoặc tin nhắn quảng cáo.",
            )
        }

        val plusMatch = SIGNED_PLUS_AMOUNT_RE.find(ascii)
        val hasExplicitPlus = plusMatch != null
        val hasIncomingWord = INCOMING_HINT_RE.containsMatchIn(ascii)
        val hasOutgoingWord = OUTGOING_HINT_RE.containsMatchIn(ascii)

        if (hasOutgoingWord && !hasExplicitPlus) {
            return ParsedBankNotification(
                matched = false,
                bankName = bankName,
                amount = null,
                content = "",
                senderName = null,
                rawHash = null,
                reason = "Bỏ qua giao dịch tiền ra (-).",
            )
        }

        if (!hasExplicitPlus && !hasIncomingWord) {
            return ParsedBankNotification(
                matched = false,
                bankName = bankName,
                amount = null,
                content = "",
                senderName = null,
                rawHash = null,
                reason = "Không nhận diện được biến động tiền vào (+).",
            )
        }

        val amountStr = plusMatch?.groupValues?.getOrNull(1)
            ?: LABELED_INCOMING_AMOUNT_RE.find(ascii)?.groupValues?.getOrNull(1)
            ?: FALLBACK_VND_AMOUNT_RE.find(ascii)?.groupValues?.getOrNull(1)

        val amount = amountStr?.let(::parseAmount)
        if (amount == null) {
            return ParsedBankNotification(
                matched = false,
                bankName = bankName,
                amount = null,
                content = "",
                senderName = null,
                rawHash = null,
                reason = "Không đọc được số tiền VNĐ hợp lệ.",
            )
        }

        val memoRaw = MEMO_LABEL_RE.find(normalizedSpace)?.groupValues?.getOrNull(1) ?: normalizedSpace
        val memo = memoRaw.replace(MEMO_TAIL_TRIM_RE, "").trim().take(180)
            .ifBlank { normalizedSpace.take(140) }

        if (strictPrefix && !hasPrefix(memo, prefix) && !hasPrefix(normalizedSpace, prefix)) {
            return ParsedBankNotification(
                matched = false,
                bankName = bankName,
                amount = amount,
                content = memo,
                senderName = null,
                rawHash = null,
                reason = "Chế độ An toàn: bỏ qua vì thiếu tiền tố \"$prefix\" (giữ riêng tư giao dịch cá nhân).",
            )
        }

        val senderName = SENDER_FROM_RE.find(ascii)?.groupValues?.getOrNull(1)?.trim()
            ?: SENDER_LEAD_RE.find(ascii)?.groupValues?.getOrNull(1)?.trim()

        return ParsedBankNotification(
            matched = true,
            bankName = bankName,
            amount = amount,
            content = memo,
            senderName = senderName,
            rawHash = computeDedupHash(packageName, amount, memo, postTimeMs),
            reason = "Khớp giao dịch tiền vào +$amount ₫ ($bankName).",
        )
    }
}

object BankNotiPrefs {
    private const val PREFS_NAME = "lovecheck_bank_noti"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_PACKAGES = "selected_packages"
    private const val KEY_PREFIX = "prefix"
    private const val KEY_STRICT_PREFIX = "strict_prefix"
    private const val KEY_LAST_SYNCED_AT = "last_synced_at"
    private const val KEY_LAST_ERROR = "last_error"

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun isEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_ENABLED, false)

    fun getSelectedPackages(context: Context): Set<String> =
        prefs(context).getStringSet(KEY_PACKAGES, emptySet())?.toSet() ?: emptySet()

    fun getPrefix(context: Context): String =
        prefs(context).getString(KEY_PREFIX, "HEO")?.trim().orEmpty().ifBlank { "HEO" }

    fun isStrictPrefix(context: Context): Boolean =
        prefs(context).getBoolean(KEY_STRICT_PREFIX, true)

    fun recordSyncResult(context: Context, success: Boolean, error: String? = null) {
        prefs(context).edit().apply {
            if (success) {
                putLong(KEY_LAST_SYNCED_AT, System.currentTimeMillis())
                remove(KEY_LAST_ERROR)
            } else if (!error.isNullOrBlank()) {
                putString(KEY_LAST_ERROR, error.take(120))
            }
        }.apply()
    }

    fun configureFromJson(context: Context, jsonStr: String): Boolean {
        return try {
            val obj = JSONObject(jsonStr)
            val enabled = obj.optBoolean("enabled", false)
            val prefix = obj.optString("prefix", "HEO").trim().ifBlank { "HEO" }
            val strictPrefix = obj.optBoolean("strictPrefix", true)
            val arr = obj.optJSONArray("selectedPackages") ?: JSONArray()
            val allowed = mutableSetOf<String>()
            for (i in 0 until arr.length()) {
                val pkg = arr.optString(i, "").trim()
                if (pkg in BankNotificationParser.SUPPORTED_BANKS) {
                    allowed.add(pkg)
                }
            }
            prefs(context).edit()
                .putBoolean(KEY_ENABLED, enabled)
                .putStringSet(KEY_PACKAGES, allowed)
                .putString(KEY_PREFIX, prefix)
                .putBoolean(KEY_STRICT_PREFIX, strictPrefix)
                .apply()
            true
        } catch (_: Exception) {
            false
        }
    }

    fun isNotificationListenerGranted(context: Context): Boolean {
        val enabledListeners = Settings.Secure.getString(
            context.contentResolver,
            "enabled_notification_listeners",
        ) ?: return false
        val expected = ComponentName(context, BankNotificationListenerService::class.java)
        val flattened = expected.flattenToString()
        val shortFlat = expected.flattenToShortString()
        return enabledListeners.split(':').any { item ->
            item.equals(flattened, ignoreCase = true) || item.equals(shortFlat, ignoreCase = true)
        }
    }

    fun buildStatusJson(context: Context): String {
        val p = prefs(context)
        val pkgs = JSONArray()
        getSelectedPackages(context).sorted().forEach { pkgs.put(it) }
        val lastSync = p.getLong(KEY_LAST_SYNCED_AT, 0L)
        return JSONObject().apply {
            put("supported", true)
            put("permissionGranted", isNotificationListenerGranted(context))
            put("enabled", isEnabled(context))
            put("selectedPackages", pkgs)
            put("prefix", getPrefix(context))
            put("strictPrefix", isStrictPrefix(context))
            if (lastSync > 0L) put("lastSyncedAt", lastSync)
            p.getString(KEY_LAST_ERROR, null)?.let { put("lastError", it) }
        }.toString()
    }
}
