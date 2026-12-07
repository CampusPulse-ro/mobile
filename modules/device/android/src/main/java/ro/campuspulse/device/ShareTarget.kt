package ro.campuspulse.device

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import java.io.File
import java.util.UUID

/**
 * "Share → CampusPulse" from other apps. The manifest declares an activity alias
 * (`.ShareTarget`, see app.plugin.js) for SEND / SEND_MULTIPLE that is off by default, so the app
 * only appears in Android's share sheet once a version that can hand shared files in turns it on.
 * Shared items are copied into the app's cache (the other app's grant ends with its intent).
 */
object ShareTarget {
  var pending: Intent? = null
  private const val TAKEN = "ro.campuspulse.device.TAKEN"

  private fun component(context: Context) = ComponentName(context.packageName, "${context.packageName}.ShareTarget")

  fun setEnabled(context: Context, enabled: Boolean) {
    context.packageManager.setComponentEnabledSetting(
      component(context),
      if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
  }

  fun isEnabled(context: Context): Boolean =
    context.packageManager.getComponentEnabledSetting(component(context)) ==
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED

  fun isShare(intent: Intent?): Boolean =
    intent != null && !intent.getBooleanExtra(TAKEN, false) &&
      (intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE)

  fun consume(intent: Intent) {
    intent.putExtra(TAKEN, true)
  }

  @Suppress("DEPRECATION")
  private fun streams(intent: Intent): List<Uri> {
    val out = mutableListOf<Uri>()
    if (intent.action == Intent.ACTION_SEND) {
      val one: Uri? = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
      else intent.getParcelableExtra(Intent.EXTRA_STREAM)
      if (one != null) out.add(one)
    } else {
      val many: List<Uri>? = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
      else intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
      if (many != null) out.addAll(many)
    }
    if (out.isEmpty()) {
      val clip = intent.clipData
      if (clip != null) for (i in 0 until clip.itemCount) clip.getItemAt(i).uri?.let { out.add(it) }
    }
    return out.distinct()
  }

  /** The shared files (copied into the cache) and any shared text, or nothing. */
  fun take(context: Context, intent: Intent?): Map<String, Any?> {
    if (!isShare(intent)) return mapOf("files" to emptyList<Any>(), "text" to null)
    val share = intent!!
    val dir = File(context.cacheDir, "shared/${UUID.randomUUID()}").apply { mkdirs() }
    val files = streams(share).mapNotNull { uri -> copy(context, uri, dir) }
    return mapOf("files" to files, "text" to share.getStringExtra(Intent.EXTRA_TEXT))
  }

  private fun copy(context: Context, uri: Uri, dir: File): Map<String, Any?>? {
    val resolver = context.contentResolver
    var name: String? = null
    var size: Long? = null
    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
      if (c.moveToFirst()) {
        val n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        val s = c.getColumnIndex(OpenableColumns.SIZE)
        if (n >= 0) name = c.getString(n)
        if (s >= 0 && !c.isNull(s)) size = c.getLong(s)
      }
    }
    val safe = (name ?: uri.lastPathSegment ?: "file").replace(Regex("[\\\\/:*?\"<>|]"), "_")
    val target = File(dir, safe)
    return try {
      resolver.openInputStream(uri)?.use { inp -> target.outputStream().use { inp.copyTo(it) } } ?: return null
      mapOf(
        "uri" to Uri.fromFile(target).toString(),
        "name" to safe,
        "mimeType" to (resolver.getType(uri) ?: "application/octet-stream"),
        "size" to (size ?: target.length()).toDouble(),
      )
    } catch (e: Exception) {
      null
    }
  }
}
