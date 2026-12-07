package ro.campuspulse.device

import android.content.Context
import android.content.Intent
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * CampusPulse's own native pieces, for what Expo's modules don't do: Save to Downloads
 * (MediaStore), Open with… (a content link to an app file), receiving files shared from other
 * apps (a share target that stays off until the app turns it on), a countdown notification (a
 * Live Update on Android 16) and hand-in uploads that keep going in the background (WorkManager).
 * Every function is reached from JS through `modules/device` (the capability guard).
 */
class DeviceModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var scope: CoroutineScope? = null
  private var watching: Job? = null

  override fun definition() = ModuleDefinition {
    Name("CampusPulseDevice")

    Events("onShare", "onTransfer")

    // ── Files ─────────────────────────────────────────────────────────────────────────────

    AsyncFunction("saveToDownloads") { source: String, name: String, mimeType: String ->
      Files.saveToDownloads(context, source, name, mimeType)
    }

    Function("contentUriFor") { fileUri: String ->
      Files.contentUri(context, fileUri).toString()
    }

    AsyncFunction("openWith") { fileUri: String, mimeType: String, chooserTitle: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      Files.openWith(activity, fileUri, mimeType, chooserTitle)
    }

    // ── Share target ──────────────────────────────────────────────────────────────────────

    Function("setShareTargetEnabled") { enabled: Boolean ->
      ShareTarget.setEnabled(context, enabled)
    }

    Function("isShareTargetEnabled") {
      ShareTarget.isEnabled(context)
    }

    AsyncFunction("takeSharedItems") {
      val intent = ShareTarget.pending ?: appContext.currentActivity?.intent
      val items = ShareTarget.take(context, intent)
      // Read once: a later call (or the app's restart from Recents) mustn't offer them again.
      ShareTarget.pending = null
      appContext.currentActivity?.intent?.let { ShareTarget.consume(it) }
      items
    }

    OnNewIntent { intent: Intent ->
      if (ShareTarget.isShare(intent)) {
        ShareTarget.pending = intent
        sendEvent("onShare", mapOf<String, Any>())
      }
    }

    // ── Countdown notification ───────────────────────────────────────────────────────────

    Function("showCountdown") { options: CountdownOptions ->
      Countdown.show(context, options)
    }

    Function("cancelCountdown") { id: String ->
      Countdown.cancel(context, id)
    }

    // ── Background uploads ───────────────────────────────────────────────────────────────

    AsyncFunction("startUpload") { options: UploadOptions ->
      Transfers.start(context, options)
    }

    AsyncFunction("getUpload") { id: String ->
      Transfers.get(context, id)
    }

    Function("cancelUpload") { id: String ->
      Transfers.cancel(context, id)
    }

    OnStartObserving("onTransfer") {
      val s = CoroutineScope(SupervisorJob() + Dispatchers.Main)
      scope = s
      watching = s.launch {
        Transfers.watch(context) { info -> sendEvent("onTransfer", info) }
      }
    }

    OnStopObserving("onTransfer") {
      watching?.cancel()
      scope?.cancel()
      watching = null
      scope = null
    }

    OnDestroy {
      scope?.cancel()
    }
  }
}
