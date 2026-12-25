package com.example.lovecheck

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/**
 * Opt-in local listener for incoming bank transfer notifications.
 * Disabled by default. Processes ONLY notifications from bank packages explicitly chosen by the
 * user and drops OTPs, ads, outgoing transactions, and non-prefixed personal transfers on-device.
 */
class BankNotificationListenerService : NotificationListenerService() {

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        val ctx = applicationContext
        if (!BankNotiPrefs.isEnabled(ctx)) return

        val pkg = sbn.packageName ?: return
        if (pkg !in BankNotiPrefs.getSelectedPackages(ctx)) return

        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        val baseText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
        val text = (bigText ?: baseText).orEmpty()
        if (title.isBlank() && text.isBlank()) return

        val parsed = BankNotificationParser.parse(
            packageName = pkg,
            title = title,
            text = text,
            prefix = BankNotiPrefs.getPrefix(ctx),
            strictPrefix = BankNotiPrefs.isStrictPrefix(ctx),
            postTimeMs = sbn.postTime,
        )
        if (!parsed.matched || parsed.amount == null || parsed.rawHash.isNullOrBlank()) {
            return
        }

        val input = Data.Builder()
            .putString(BankSyncWorker.KEY_PACKAGE, pkg)
            .putString(BankSyncWorker.KEY_BANK_NAME, parsed.bankName)
            .putLong(BankSyncWorker.KEY_AMOUNT, parsed.amount)
            .putString(BankSyncWorker.KEY_CONTENT, parsed.content)
            .putString(BankSyncWorker.KEY_SENDER_NAME, parsed.senderName)
            .putString(BankSyncWorker.KEY_RAW_HASH, parsed.rawHash)
            .build()

        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val request = OneTimeWorkRequestBuilder<BankSyncWorker>()
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
            .setInputData(input)
            .build()

        WorkManager.getInstance(ctx).enqueueUniqueWork(
            "bank_sync_${parsed.rawHash}",
            ExistingWorkPolicy.KEEP,
            request,
        )
    }
}
