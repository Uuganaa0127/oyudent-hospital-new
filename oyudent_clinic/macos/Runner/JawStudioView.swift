import Cocoa
import FlutterMacOS
import WebKit

/// Only the loopback URL issued by StudioServer is accepted. Missing files on
/// a case launch must never silently open an unrelated teaching study.
struct JawStudioRequest {
  let entry: URL
  let files: [[String: Any]]
  let tracking: Bool

  init?(_ args: Any?) {
    let batch = args as? [String: Any]
    guard let path = (args as? String) ?? (batch?["url"] as? String), let url = URL(string: path),
          url.scheme == "http", url.host == "127.0.0.1", let port = url.port, (1...65535).contains(port),
          url.path == "/index.html", url.user == nil, url.password == nil,
          url.query == nil, url.fragment == nil else { return nil }
    if let batch = batch {
      let requested = (batch["tracking"] as? Bool) == true
      guard let items = batch["files"] as? [[String: Any]], !items.isEmpty || requested,
            let target = URL(string: path + (items.isEmpty ? "#camera" : "#case")) else { return nil }
      entry = target
      files = items
      tracking = requested
    } else {
      entry = url
      files = []
      tracking = false
    }
  }
}

final class JawStudioFactory: NSObject, FlutterPlatformViewFactory {
  private let messenger: FlutterBinaryMessenger

  init(messenger: FlutterBinaryMessenger) {
    self.messenger = messenger
    super.init()
  }

  func createArgsCodec() -> (FlutterMessageCodec & NSObjectProtocol)? {
    FlutterStandardMessageCodec.sharedInstance()
  }

  func create(withViewIdentifier viewId: Int64, arguments args: Any?) -> NSView {
    guard let request = JawStudioRequest(args) else {
      return NSTextField(labelWithString: "Local Jaw Studio address or attachments unavailable.")
    }
    let channel = FlutterMethodChannel(name: "oyudent/jaw-studio/\(viewId)", binaryMessenger: messenger)
    return JawStudioView(request: request, channel: channel)
  }
}

/// A platform view owned by the Flutter scan route. No chart identifiers or
/// local filesystem paths are passed to the web origin.
private final class JawStudioView: NSView, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
  private let entry: URL
  private let web: WKWebView
  private let tracking: Bool
  private let channel: FlutterMethodChannel
  private let status = NSTextField(wrappingLabelWithString: "Opening Jaw Studio…")
  private var started = false

  private var files: [[String: Any]]
  init(request: JawStudioRequest, channel: FlutterMethodChannel) {
    files = request.files
    entry = request.entry
    tracking = request.tracking
    self.channel = channel
    let config = WKWebViewConfiguration()
    config.preferences.javaScriptCanOpenWindowsAutomatically = false
    if #available(macOS 12.3, *) {
      config.preferences.isElementFullscreenEnabled = true
    }
    let desktop = WKUserScript(
      source: "document.documentElement.classList.add('clinic-desktop')",
      injectionTime: .atDocumentStart, forMainFrameOnly: true)
    config.userContentController.addUserScript(desktop)
    web = WKWebView(frame: .zero, configuration: config)
    super.init(frame: .zero)
    web.navigationDelegate = self
    web.uiDelegate = self
    wantsLayer = true
    addSubview(web)
    status.alignment = .center
    status.textColor = .labelColor
    status.font = .systemFont(ofSize: 15, weight: .medium)
    addSubview(status)
  }

  override func layout() {
    super.layout()
    web.frame = bounds
    let width = max(0, bounds.width - 40)
    status.frame = NSRect(x: 20, y: max(0, bounds.midY - 25), width: width, height: 50)
    loadWhenVisible()
  }

  // Flutter installs the platform view before it necessarily has a size.
  // Start only once, after the first window layout. Preserve the study when
  // the view is resized or reattached after showing Quick viewer.
  private func loadWhenVisible() {
    guard !started, window != nil, !web.bounds.isEmpty else { return }
    started = true
    DispatchQueue.main.async { [weak self] in
      guard let self = self else { return }
      guard self.window != nil, !self.web.bounds.isEmpty else {
        self.started = false
        return
      }
      self.web.load(URLRequest(url: self.entry, cachePolicy: .reloadIgnoringLocalCacheData))
    }
  }

  required init?(coder: NSCoder) { fatalError("Use init(request:channel:)") }

  // Kept in the macOS menu bar only while this Flutter platform view is on screen.
  // Key equivalents operate the same controls as a mouse. Camera activation is
  // deliberately left to the explicit Enable camera action in the dialog.
  private var studioMenu: NSMenuItem?
  private static let commands: [(label: String, key: String, selector: String)] = [
    ("Four Views", "1", "#standard"),
    ("Panoramic", "2", "#panoramic"),
    ("Compare 3D", "3", "#compare"),
    ("Oral Scans", "4", "[data-tab=scans]"),
    ("Movement", "5", "[data-tab=jaw]"),
    ("Display", "6", "[data-tab=display]"),
    ("Tooth Studio", "t", "#studioOpen"),
    ("Patient View", "p", "#patientOpen"),
    ("Jaw Tracking", "j", "#trackJaw"),
    ("Back to Viewer", "[", "dialog[open]")
  ]

  private func attachMenu() {
    guard entry.fragment != "camera", studioMenu == nil, let main = NSApp.mainMenu else { return }
    let root = NSMenuItem(title: "CBCT", action: nil, keyEquivalent: "")
    let menu = NSMenu(title: "CBCT")
    for (index, command) in Self.commands.enumerated() {
      if [3, 6, 9].contains(index) { menu.addItem(.separator()) }
      let item = NSMenuItem(title: command.label, action: #selector(selectTool(_:)),
                            keyEquivalent: command.key)
      item.tag = index
      item.target = self
      menu.addItem(item)
    }
    root.submenu = menu
    main.insertItem(root, at: min(3, main.numberOfItems))
    studioMenu = root
  }

  @objc private func selectTool(_ sender: NSMenuItem) {
    guard window?.isKeyWindow == true, Self.commands.indices.contains(sender.tag),
          web.url == entry else { return }
    window?.makeFirstResponder(web)
    web.callAsyncJavaScript("""
      const control = document.querySelector(selector);
      if (!control) return;
      const dialog = document.querySelector('dialog[open]');
      if (dialog) {
        if (dialog === control) dialog.close();
        return;
      }
      control.focus();
      control.click();
      """, arguments: ["selector": Self.commands[sender.tag].selector],
      in: nil, in: .page, completionHandler: nil)
  }

  override func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    let notifications = NotificationCenter.default
    notifications.removeObserver(self, name: NSWindow.didMiniaturizeNotification, object: nil)
    notifications.removeObserver(self, name: NSApplication.didHideNotification, object: nil)
    if let window = window {
      notifications.addObserver(self, selector: #selector(stopCapture(_:)),
                                name: NSWindow.didMiniaturizeNotification, object: window)
      notifications.addObserver(self, selector: #selector(stopCapture(_:)),
                                name: NSApplication.didHideNotification, object: NSApp)
      attachMenu()
      needsLayout = true
      loadWhenVisible()
    } else {
      if let item = studioMenu { item.menu?.removeItem(item) }
      studioMenu = nil
      stopCapture(nil)
    }
  }

  // A native window can be hidden while WebKit still considers its document
  // visible. Invalidate pending camera requests as well as existing streams.
  @objc private func stopCapture(_ note: Notification?) {
    web.evaluateJavaScript("if (typeof stopVideo === 'function') stopVideo()")
    web.setCameraCaptureState(.none, completionHandler: nil)
  }

  private func isStudio(_ frame: WKFrameInfo) -> Bool {
    let origin = frame.securityOrigin
    return frame.isMainFrame && origin.protocol == "http" &&
      origin.host == "127.0.0.1" && origin.port == entry.port
  }

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
               decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if action.shouldPerformDownload && isStudio(action.sourceFrame) {
      let sample = url.scheme == entry.scheme && url.host == entry.host &&
        url.port == entry.port && url.path.hasPrefix("/examples/") && url.pathExtension == "stl"
      let draft = url.absoluteString.hasPrefix("blob:http://127.0.0.1:\(entry.port!)/")
      return decisionHandler(sample || draft ? .download : .cancel)
    }
    decisionHandler(url == entry && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
  }

  func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
               initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
               decisionHandler: @escaping (WKPermissionDecision) -> Void) {
    let localCamera = type == .camera && isStudio(frame) && origin.protocol == "http" &&
      origin.host == entry.host && origin.port == entry.port && window != nil
    decisionHandler(localCamera ? .prompt : .deny)
  }

  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
               initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
    guard isStudio(frame), let window = window else { return completionHandler(nil) }
    let panel = NSOpenPanel()
    panel.canChooseDirectories = parameters.allowsDirectories
    panel.canChooseFiles = !parameters.allowsDirectories
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.beginSheetModal(for: window) { result in
      completionHandler(result == .OK ? panel.urls : nil)
    }
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction,
               didBecome download: WKDownload) {
    download.delegate = self
  }

  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
    guard let window = window else { return completionHandler(nil) }
    let panel = NSSavePanel()
    panel.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
    panel.message = "Save the STL as a new file."
    panel.beginSheetModal(for: window) { result in
      guard result == .OK, let url = panel.url else { return completionHandler(nil) }
      guard !FileManager.default.fileExists(atPath: url.path) else {
        completionHandler(nil)
        let alert = NSAlert()
        alert.messageText = "Choose a new file name for the STL."
        alert.informativeText = "The existing file was kept."
        alert.beginSheetModal(for: window)
        return
      }
      completionHandler(url)
    }
  }

  func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    if let window = window, (error as NSError).code != NSURLErrorCancelled {
      NSAlert(error: error).beginSheetModal(for: window)
    }
  }

  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    status.stringValue = "Loading the CBCT workspace…"
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard webView.url == entry else { return showFailure() }
    status.isHidden = true
    if tracking {
      // The shared navigator queues this command until the selected DICOM
      // has finished loading. The camera is separately enabled by the user.
      webView.callAsyncJavaScript("""
        if (!window.JawNav?.open("tracking")) throw new Error("Tracking unavailable");
        if (location.hash === "#camera") {
          const dialog = document.getElementById("jawTracker");
          if (!dialog?.open) throw new Error("Camera view unavailable");
          await new Promise(resolve => dialog.addEventListener("close", () => resolve(), {once:true}));
        }
        return true;
        """, arguments: [:], in: nil, in: .page) { [weak self] result in
          guard let self = self, self.window != nil, self.web.url == self.entry else { return }
          switch result {
          case .failure(let error): self.showFailure(error)
          case .success:
            if self.entry.fragment == "camera" {
              self.channel.invokeMethod("cameraClosed", arguments: nil)
            }
          }
        }
    }
    if !files.isEmpty { sendFile(index: 0, offset: 0) }
  }

  // Only send the selected bytes to the local main frame. Filenames, chart
  // identifiers, session credentials and file system paths stay in Flutter.
  private func sendFile(index: Int, offset: Int) {
    guard web.url == entry, files.indices.contains(index),
          let bytes = (files[index]["bytes"] as? FlutterStandardTypedData)?.data,
          let kind = files[index]["kind"] as? String,
          let ext = files[index]["ext"] as? String, offset < bytes.count else {
      files.removeAll()
      showFailure()
      return
    }
    let end = min(offset + 768 * 1024, bytes.count)
    let last = index == files.count - 1 && end == bytes.count
    let chunk = bytes.subdata(in: offset..<end).base64EncodedString()
    web.callAsyncJavaScript(
      "return window.importChunk(kind, ext, total, offset, data, last);",
      arguments: ["kind":kind, "ext":ext, "total":bytes.count, "offset":offset,
                  "data":chunk, "last":last], in: nil, in: .page
    ) { [weak self] result in
      guard let self = self else { return }
      guard case .success(let accepted) = result, (accepted as? Bool) == true else {
        self.files.removeAll()
        self.showFailure()
        return
      }
      if last { self.files.removeAll(); return }
      if end == bytes.count {
        self.sendFile(index: index+1, offset: 0)
      } else {
        self.sendFile(index: index, offset: end)
      }
    }
  }

  private func showFailure(_ error: Error? = nil) {
    if let error = error as NSError?, error.domain == NSURLErrorDomain,
       error.code == NSURLErrorCancelled { return }
    web.isHidden = true
    switch entry.fragment {
    case "camera": status.stringValue = "Camera view could not load. Return to the chart and try again."
    case "case": status.stringValue = "Cannot load this case. Return to the chart and check its attachments."
    default: status.stringValue = "Jaw Studio could not load. Reopen CBCT or choose Quick viewer for local scans."
    }
    status.isHidden = false
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
               withError error: Error) { showFailure(error) }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!,
               withError error: Error) { showFailure(error) }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { showFailure() }
}
