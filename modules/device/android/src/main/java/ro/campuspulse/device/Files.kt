package ro.campuspulse.device

import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.CodedException
import java.io.File

class UnsupportedException(message: String) : CodedException("ERR_UNSUPPORTED", message, null)

object Files {
  /** expo-file-system's own provider, which covers the app's files and cache directories. */
  private fun authority(context: Context) = "${context.packageName}.FileSystemFileProvider"

  private fun fileOf(fileUri: String): File = File(Uri.parse(fileUri).path ?: fileUri)

  /** A `content://` link other apps can read, for an app file (`file://…`). */
  fun contentUri(context: Context, fileUri: String): Uri =
    if (fileUri.startsWith("content://")) Uri.parse(fileUri)
    else FileProvider.getUriForFile(context, authority(context), fileOf(fileUri))

  /**
   * Copies a file into the phone's Downloads (Downloads/CampusPulse), where the Files app and every
   * other app see it, and returns its MediaStore link. Android 10 and later (MediaStore's
   * Downloads collection); older phones get the share sheet instead (`ERR_UNSUPPORTED`).
   */
  fun saveToDownloads(context: Context, source: String, name: String, mimeType: String): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      throw UnsupportedException("Saving to Downloads needs Android 10 or later")
    }
    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, name)
      put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
      put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/CampusPulse")
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
      ?: throw CodedException("ERR_SAVE", "Android didn't make the download", null)
    try {
      val input = if (source.startsWith("content://")) resolver.openInputStream(Uri.parse(source))
      else fileOf(source).inputStream()
      input.use { inp ->
        resolver.openOutputStream(target).use { out ->
          if (inp == null || out == null) throw CodedException("ERR_SAVE", "The file couldn't be read", null)
          inp.copyTo(out)
        }
      }
      values.clear()
      values.put(MediaStore.MediaColumns.IS_PENDING, 0)
      resolver.update(target, values, null, null)
    } catch (e: Exception) {
      resolver.delete(target, null, null)
      throw e
    }
    return target.toString()
  }

  /** Android's "Open with" chooser for an app file, with a one-time read grant. */
  fun openWith(activity: Activity, fileUri: String, mimeType: String, chooserTitle: String) {
    val uri = contentUri(activity, fileUri)
    val view = Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(uri, mimeType)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    if (view.resolveActivity(activity.packageManager) == null) {
      throw CodedException("ERR_NO_APP", "No app on this phone opens $mimeType", null)
    }
    activity.startActivity(Intent.createChooser(view, chooserTitle))
  }
}
