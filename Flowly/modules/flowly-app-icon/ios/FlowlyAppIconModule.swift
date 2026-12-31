import ExpoModulesCore
import UIKit

public class FlowlyAppIconModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FlowlyAppIcon")

    Function("isSupported") { () -> Bool in
      if Thread.isMainThread {
        return UIApplication.shared.supportsAlternateIcons
      }
      return DispatchQueue.main.sync {
        UIApplication.shared.supportsAlternateIcons
      }
    }

    Function("getAppIconName") { () -> String? in
      if Thread.isMainThread {
        return UIApplication.shared.alternateIconName
      }
      return DispatchQueue.main.sync {
        UIApplication.shared.alternateIconName
      }
    }

    AsyncFunction("setAppIconName") { (iconName: String?, promise: Promise) in
      DispatchQueue.main.async {
        guard UIApplication.shared.supportsAlternateIcons else {
          promise.reject("ERR_UNSUPPORTED", "Alternate app icons are not supported on this device.")
          return
        }

        let targetName = (iconName?.isEmpty ?? true) ? nil : iconName
        if UIApplication.shared.alternateIconName == targetName {
          promise.resolve(targetName)
          return
        }

        UIApplication.shared.setAlternateIconName(targetName) { error in
          if let error = error {
            promise.reject("ERR_SET_ICON_FAILED", error.localizedDescription)
          } else {
            promise.resolve(targetName)
          }
        }
      }
    }
  }
}

