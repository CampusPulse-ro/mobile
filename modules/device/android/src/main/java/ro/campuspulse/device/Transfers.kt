package ro.campuspulse.device

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okio.BufferedSink
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

class UploadFile : Record {
  @Field val field: String = "file"
  @Field val uri: String = ""
  @Field val name: String = ""
  @Field val mimeType: String = "application/octet-stream"
}

class UploadOptions : Record {
  /** The app's own id for it (a hand-in's), unique while it runs. */
  @Field val id: String = ""
  @Field val url: String = ""
  @Field val method: String = "POST"
  @Field val headers: Map<String, String> = emptyMap()
  @Field val fields: Map<String, String> = emptyMap()
  @Field val files: List<UploadFile> = emptyList()
  /** The progress notification: "Handing in Lab 6 report". */
  @Field val title: String = ""
  @Field val channelName: String = "Uploads"
}

private const val TAG = "cp-upload"

/**
 * Uploads that keep going when the student leaves the app: WorkManager runs each one as expedited
 * work in a data-sync foreground service with a progress notification, so Android doesn't freeze
 * it. The app reads the outcome (status and body) when it is back, and checks Campus Virtual
 * itself before saying anything was handed in.
 */
object Transfers {
  fun start(context: Context, o: UploadOptions): String {
    val spec = JSONObject().apply {
      put("id", o.id)
      put("url", o.url)
      put("method", o.method)
      put("headers", JSONObject(o.headers))
      put("fields", JSONObject(o.fields))
      put("files", JSONArray(o.files.map { JSONObject(mapOf("field" to it.field, "uri" to it.uri, "name" to it.name, "mimeType" to it.mimeType)) }))
      put("title", o.title)
      put("channelName", o.channelName)
    }
    val request = OneTimeWorkRequestBuilder<UploadWorker>()
      .setInputData(workDataOf("spec" to spec.toString()))
      .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
      .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
      .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
      .addTag(TAG)
      .addTag("$TAG:${o.id}")
      .build()
    WorkManager.getInstance(context).enqueueUniqueWork(o.id, ExistingWorkPolicy.REPLACE, request)
    return o.id
  }

  fun cancel(context: Context, id: String) {
    WorkManager.getInstance(context).cancelUniqueWork(id)
  }

  fun get(context: Context, id: String): Map<String, Any?>? {
    val infos = WorkManager.getInstance(context).getWorkInfosForUniqueWork(id).get()
    return infos.lastOrNull()?.let { describe(it) }
  }

  suspend fun watch(context: Context, emit: (Map<String, Any?>) -> Unit) {
    WorkManager.getInstance(context).getWorkInfosByTagFlow(TAG).collect { list ->
      list.forEach { emit(describe(it)) }
    }
  }

  private fun describe(info: WorkInfo): Map<String, Any?> {
    val id = info.tags.firstOrNull { it.startsWith("$TAG:") }?.removePrefix("$TAG:")
    return mapOf(
      "id" to id,
      "state" to info.state.name.lowercase(),
      "sent" to info.progress.getLong("sent", 0).toDouble(),
      "total" to info.progress.getLong("total", 0).toDouble(),
      "status" to info.outputData.getInt("status", 0),
      "body" to info.outputData.getString("body"),
      "error" to info.outputData.getString("error"),
    )
  }
}

class UploadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  private val spec: JSONObject by lazy { JSONObject(inputData.getString("spec") ?: "{}") }
  private val notificationId by lazy { 0x0a1d0000 + (spec.optString("id").hashCode() and 0xffff) }

  override suspend fun getForegroundInfo(): ForegroundInfo = foreground(0, 0)

  private fun foreground(sent: Long, total: Long): ForegroundInfo {
    val channel = "uploads"
    if (Build.VERSION.SDK_INT >= 26) {
      val nm = applicationContext.getSystemService(NotificationManager::class.java)
      if (nm.getNotificationChannel(channel) == null) {
        nm.createNotificationChannel(NotificationChannel(channel, spec.optString("channelName", "Uploads"), NotificationManager.IMPORTANCE_LOW))
      }
    }
    val notification = NotificationCompat.Builder(applicationContext, channel)
      .setSmallIcon(Countdown.smallIcon(applicationContext))
      .setContentTitle(spec.optString("title"))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setProgress(if (total > 0) 1000 else 0, if (total > 0) (sent * 1000 / total).toInt() else 0, total <= 0)
      .build()
    return if (Build.VERSION.SDK_INT >= 29) {
      ForegroundInfo(notificationId, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      ForegroundInfo(notificationId, notification)
    }
  }

  override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
    // Started from the app in the foreground this always works; if Android refuses (started late,
    // from the background), the upload still runs while the process lives.
    try {
      setForeground(foreground(0, 0))
    } catch (e: Exception) {
      // carry on without the foreground service
    }
    val files = spec.optJSONArray("files") ?: JSONArray()
    val parts = (0 until files.length()).map { files.getJSONObject(it) }
    val total = parts.sumOf { File(Uri.parse(it.getString("uri")).path ?: "").length() }
    var sent = 0L
    var lastReport = 0L
    val report = { n: Long ->
      sent += n
      val now = System.currentTimeMillis()
      if (now - lastReport > 250) {
        lastReport = now
        setProgressAsync(workDataOf("sent" to sent, "total" to total))
        try {
          setForegroundAsync(foreground(sent, total))
        } catch (e: Exception) {
          // no foreground service: no progress notification either
        }
      }
    }
    val body = MultipartBody.Builder().setType(MultipartBody.FORM).apply {
      val fields = spec.optJSONObject("fields") ?: JSONObject()
      fields.keys().forEach { addFormDataPart(it, fields.getString(it)) }
      parts.forEach { p ->
        val file = File(Uri.parse(p.getString("uri")).path ?: "")
        addFormDataPart(p.optString("field", "file"), p.optString("name", file.name), CountingBody(file, p.optString("mimeType"), report) { isStopped })
      }
    }.build()
    val request = Request.Builder().url(spec.getString("url")).method(spec.optString("method", "POST"), body).apply {
      val headers = spec.optJSONObject("headers") ?: JSONObject()
      headers.keys().forEach { header(it, headers.getString(it)) }
    }.build()
    val client = OkHttpClient.Builder()
      .connectTimeout(30, TimeUnit.SECONDS)
      .writeTimeout(120, TimeUnit.SECONDS)
      .readTimeout(120, TimeUnit.SECONDS)
      .build()
    try {
      client.newCall(request).execute().use { response ->
        val text = response.body?.string().orEmpty()
        setProgressAsync(workDataOf("sent" to total, "total" to total))
        // WorkManager's output holds 10 KB at most: the app re-reads Campus Virtual anyway.
        Result.success(workDataOf("status" to response.code, "body" to text.take(8000)))
      }
    } catch (e: IOException) {
      if (isStopped) Result.failure(workDataOf("error" to "cancelled"))
      else Result.failure(workDataOf("error" to (e.message ?: "network")))
    }
  }
}

/** A file's bytes as a request body, counting what has been written (progress). */
private class CountingBody(
  private val file: File,
  private val mime: String,
  private val onWritten: (Long) -> Unit,
  private val stopped: () -> Boolean,
) : RequestBody() {
  override fun contentType() = mime.toMediaTypeOrNull()
  override fun contentLength() = file.length()
  override fun writeTo(sink: BufferedSink) {
    file.inputStream().use { input ->
      val buffer = ByteArray(64 * 1024)
      while (true) {
        if (stopped()) throw IOException("cancelled")
        val n = input.read(buffer)
        if (n < 0) break
        sink.write(buffer, 0, n)
        onWritten(n.toLong())
      }
    }
  }
}
