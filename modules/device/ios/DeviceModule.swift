import ExpoModulesCore

/**
 * The iPhone side of CampusPulse's own native pieces: the design is Android's (Downloads, the share
 * target, Live Updates, background uploads), so here every function says it isn't available and the
 * app uses its fallbacks (the share sheet, uploads while the app is open).
 */
public class DeviceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CampusPulseDevice")

    Events("onShare", "onTransfer")

    AsyncFunction("saveToDownloads") { (_: String, _: String, _: String) -> String in
      throw UnsupportedException()
    }

    Function("contentUriFor") { (fileUri: String) -> String in
      return fileUri
    }

    AsyncFunction("openWith") { (_: String, _: String, _: String) in
      throw UnsupportedException()
    }

    AsyncFunction("scanDocument") { (_: Int) -> [String: Any?] in
      throw UnsupportedException()
    }

    Function("setShareTargetEnabled") { (_: Bool) in }

    Function("isShareTargetEnabled") { () -> Bool in
      return false
    }

    AsyncFunction("takeSharedItems") { () -> [String: Any?] in
      return ["files": [Any](), "text": nil]
    }

    Function("showCountdown") { (_: [String: Any]) -> Bool in
      return false
    }

    Function("cancelCountdown") { (_: String) in }

    AsyncFunction("startUpload") { (_: [String: Any]) -> String in
      throw UnsupportedException()
    }

    AsyncFunction("getUpload") { (_: String) -> [String: Any]? in
      return nil
    }

    Function("cancelUpload") { (_: String) in }
  }
}

internal final class UnsupportedException: Exception {
  override var code: String { "ERR_UNSUPPORTED" }
  override var reason: String { "Not available on iOS" }
}
