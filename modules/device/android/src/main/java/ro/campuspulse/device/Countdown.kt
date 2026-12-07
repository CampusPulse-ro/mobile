package ro.campuspulse.device

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class CountdownOptions : Record {
  @Field val id: String = ""
  @Field val title: String = ""
  @Field val text: String = ""
  /** When it reaches zero, epoch milliseconds. */
  @Field val endsAt: Double = 0.0
  /** Opened by a tap (`campuspulse://activity/5512/attempt/…`). */
  @Field val deepLink: String? = null
  @Field val channelId: String = "countdown"
  @Field val channelName: String = "Timers"
}

/**
 * A notification that counts down by itself (the system's chronometer, no updates from JS), for a
 * quiz attempt's time left. Ongoing while it runs; on Android 16 it asks to be a Live Update (the
 * status bar chip). Gone a minute after the end.
 */
object Countdown {
  private fun idOf(id: String) = 0x5eed0000 + (id.hashCode() and 0xffff)

  fun show(context: Context, o: CountdownOptions): Boolean {
    val manager = NotificationManagerCompat.from(context)
    if (!manager.areNotificationsEnabled()) return false
    if (Build.VERSION.SDK_INT >= 26) {
      val nm = context.getSystemService(NotificationManager::class.java)
      if (nm.getNotificationChannel(o.channelId) == null) {
        nm.createNotificationChannel(NotificationChannel(o.channelId, o.channelName, NotificationManager.IMPORTANCE_LOW))
      }
    }
    val open = (o.deepLink?.let { Intent(Intent.ACTION_VIEW, Uri.parse(it)) }
      ?: context.packageManager.getLaunchIntentForPackage(context.packageName))
      ?.apply { setPackage(context.packageName); addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP) }
    val pending = open?.let {
      PendingIntent.getActivity(context, idOf(o.id), it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val endsAt = o.endsAt.toLong()
    val builder = NotificationCompat.Builder(context, o.channelId)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(o.title)
      .setContentText(o.text)
      .setWhen(endsAt)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setChronometerCountDown(true)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setTimeoutAfter(maxOf(60_000L, endsAt - System.currentTimeMillis() + 60_000L))
    if (pending != null) builder.setContentIntent(pending)
    // Android 16's Live Updates (EXTRA_REQUEST_PROMOTED_ONGOING), by its key so older compile SDKs build.
    builder.extras.putBoolean("android.requestPromotedOngoing", true)
    return try {
      manager.notify(idOf(o.id), builder.build())
      true
    } catch (e: SecurityException) {
      false
    }
  }

  fun cancel(context: Context, id: String) {
    NotificationManagerCompat.from(context).cancel(idOf(id))
  }

  /** expo-notifications' generated icon when there is one, else the app's. */
  fun smallIcon(context: Context): Int {
    val res = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (res != 0) res else context.applicationInfo.icon
  }
}
