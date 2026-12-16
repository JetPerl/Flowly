import ExpoModulesCore
import QuickLook
import UIKit

private final class QuickLookPreviewItem: NSObject, QLPreviewItem {
  let previewItemURL: URL?
  let previewItemTitle: String?

  init(url: URL, title: String?) {
    self.previewItemURL = url
    self.previewItemTitle = title
    super.init()
  }
}

private final class QuickLookPreviewSession: NSObject, QLPreviewControllerDataSource, QLPreviewControllerDelegate {
  private let item: QuickLookPreviewItem
  private let tempFileURL: URL?
  private let onDismiss: () -> Void

  init(fileURL: URL, title: String?, isTempFile: Bool, onDismiss: @escaping () -> Void) {
    self.item = QuickLookPreviewItem(url: fileURL, title: title)
    self.tempFileURL = isTempFile ? fileURL : nil
    self.onDismiss = onDismiss
    super.init()
  }

  func numberOfPreviewItems(in controller: QLPreviewController) -> Int {
    return 1
  }

  func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
    return item
  }

  func previewControllerDidDismiss(_ controller: QLPreviewController) {
    if let tempFileURL {
      try? FileManager.default.removeItem(at: tempFileURL)
    }
    onDismiss()
  }
}

public final class IosQuickLookModule: Module {
  private var activeSession: QuickLookPreviewSession?

  public func definition() -> ModuleDefinition {
    Name("IosQuickLook")

    AsyncFunction("previewImage") { (uriString: String, title: String?, promise: Promise) in
      if uriString.hasPrefix("/") {
        let fileURL = URL(fileURLWithPath: uriString)
        self.presentPreview(fileURL: fileURL, title: title, isTempFile: false, promise: promise)
        return
      }

      if uriString.lowercased().hasPrefix("file://") {
        let fileURL = URL(string: uriString)
          ?? URL(fileURLWithPath: String(uriString.dropFirst("file://".count)).removingPercentEncoding ?? String(uriString.dropFirst("file://".count)))
        self.presentPreview(fileURL: fileURL, title: title, isTempFile: false, promise: promise)
        return
      }

      guard let url = URL(string: uriString) else {
        promise.resolve(false)
        return
      }

      if url.scheme?.lowercased() == "data" {
        if let data = try? Data(contentsOf: url), !data.isEmpty {
          let tempURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("flowly-preview-\(UUID().uuidString).jpg")
          do {
            try data.write(to: tempURL, options: .atomic)
            self.presentPreview(fileURL: tempURL, title: title, isTempFile: true, promise: promise)
            return
          } catch {
            promise.resolve(false)
            return
          }
        }
        promise.resolve(false)
        return
      }

      let task = URLSession.shared.dataTask(with: url) { data, response, error in
        guard error == nil, let data, !data.isEmpty else {
          promise.resolve(false)
          return
        }

        let ext = self.resolveImageExtension(url: url, mimeType: response?.mimeType)
        let tempURL = FileManager.default.temporaryDirectory
          .appendingPathComponent("flowly-preview-\(UUID().uuidString).\(ext)")

        do {
          try data.write(to: tempURL, options: .atomic)
          self.presentPreview(fileURL: tempURL, title: title, isTempFile: true, promise: promise)
        } catch {
          promise.resolve(false)
        }
      }
      task.resume()
    }
  }

  private func resolveImageExtension(url: URL, mimeType: String?) -> String {
    let pathExt = url.pathExtension.lowercased()
    if ["jpg", "jpeg", "png", "heic", "heif", "webp", "gif"].contains(pathExt) {
      return pathExt
    }
    switch mimeType?.lowercased() {
    case "image/png":
      return "png"
    case "image/heic":
      return "heic"
    case "image/webp":
      return "webp"
    case "image/gif":
      return "gif"
    default:
      return "jpg"
    }
  }

  private func presentPreview(fileURL: URL, title: String?, isTempFile: Bool, promise: Promise) {
    DispatchQueue.main.async {
      guard let presenter = self.topViewController() else {
        if isTempFile {
          try? FileManager.default.removeItem(at: fileURL)
        }
        promise.resolve(false)
        return
      }

      let session = QuickLookPreviewSession(
        fileURL: fileURL,
        title: title,
        isTempFile: isTempFile
      ) { [weak self] in
        self?.activeSession = nil
      }
      self.activeSession = session

      let previewController = QLPreviewController()
      previewController.dataSource = session
      previewController.delegate = session
      previewController.modalPresentationStyle = .fullScreen
      previewController.overrideUserInterfaceStyle = .dark
      presenter.present(previewController, animated: true) {
        promise.resolve(true)
      }
    }
  }

  private func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
    let activeScene = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
    let keyWindow = activeScene?.windows.first { $0.isKeyWindow }
      ?? scenes.flatMap { $0.windows }.first { $0.isKeyWindow }
      ?? activeScene?.windows.first
    var top = keyWindow?.rootViewController
    while let presented = top?.presentedViewController, !presented.isBeingDismissed {
      top = presented
    }
    return top
  }
}

