// 3D Viewainius: a thin macOS window around the local viewer server (app/server.mjs).
// Starts the server if it is not already running, stops it on quit if it started it.
import Cocoa
import WebKit

// Installed: the app code and a Node.js runtime are inside the bundle (Contents/Resources/app, .../node).
// Development build: ViewerRoot in Info.plist points at the source folder and the system's Node.js runs it.
let res = Bundle.main.resourcePath ?? ""
let bundled = FileManager.default.fileExists(atPath: "\(res)/app/server.mjs")
let appDir = bundled ? "\(res)/app" : "\(Bundle.main.object(forInfoDictionaryKey: "ViewerRoot") as? String ?? FileManager.default.currentDirectoryPath)/app"
let logDir = NSHomeDirectory() + "/Library/Logs/3D Viewainius"
let port = (Bundle.main.object(forInfoDictionaryKey: "ViewerPort") as? Int) ?? 7733   // a development copy may have its own (mac/build.sh)
let url = URL(string: "http://127.0.0.1:\(port)/")!

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
  var window: NSWindow!
  var web: WKWebView!
  var server: Process?

  func serverUp() -> Bool {
    var ok = false; let sem = DispatchSemaphore(value: 0)
    var req = URLRequest(url: url.appendingPathComponent("api/list")); req.timeoutInterval = 0.5
    URLSession.shared.dataTask(with: req) { _, r, _ in ok = (r as? HTTPURLResponse)?.statusCode == 200; sem.signal() }.resume()
    sem.wait(); return ok
  }

  // start the server once; if one is already running (ours or another), use it
  func startServer() {
    if serverUp() { return }
    if let s = server, s.isRunning { return }   // ours is still starting
    let node = ([bundled ? "\(res)/node" : ""] + ["/opt/homebrew/bin/node", "/usr/local/bin/node"]).first { !$0.isEmpty && FileManager.default.isExecutableFile(atPath: $0) } ?? "/usr/bin/env"
    let p = Process(); p.executableURL = URL(fileURLWithPath: node)
    p.arguments = (node == "/usr/bin/env" ? ["node"] : []) + ["\(appDir)/server.mjs"]
    p.currentDirectoryURL = URL(fileURLWithPath: appDir)
    try? FileManager.default.createDirectory(atPath: logDir, withIntermediateDirectories: true)
    let logPath = logDir + "/server.log"
    if !FileManager.default.fileExists(atPath: logPath) { FileManager.default.createFile(atPath: logPath, contents: nil) }
    let log = FileHandle(forWritingAtPath: logPath)!; log.seekToEndOfFile()
    p.standardOutput = log; p.standardError = log
    try? p.run(); server = p
  }
  // off the main thread: start the server, wait until it answers (up to 30 s), then show the viewer
  func startAndLoad() {
    DispatchQueue.global().async {
      self.startServer()
      for _ in 0..<300 { if self.serverUp() { break }; Thread.sleep(forTimeInterval: 0.1) }
      DispatchQueue.main.async { self.web.load(URLRequest(url: url)) }
    }
  }

  func applicationDidFinishLaunching(_ n: Notification) {
    let cfg = WKWebViewConfiguration()
    cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")   // right-click > Inspect Element
    cfg.userContentController.add(self, name: "native")
    web = WKWebView(frame: .zero, configuration: cfg); web.navigationDelegate = self; web.uiDelegate = self
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = port == 7733 ? "3D Viewainius" : "3D Viewainius (dev)"; window.contentView = web; window.setFrameAutosaveName("3DViewainiusMain"); window.center()
    window.makeKeyAndOrderFront(nil)
    web.loadHTMLString("<body style='font:14px -apple-system;color:#888;display:grid;place-items:center;height:90vh'>Starting…</body>", baseURL: nil)
    startAndLoad()
    buildMenu()
    setDockIcon()   // light or dark icon to match the Mac's appearance, and again whenever it changes
    DistributedNotificationCenter.default().addObserver(self, selector: #selector(setDockIcon), name: Notification.Name("AppleInterfaceThemeChangedNotification"), object: nil)
    NSApp.activate(ignoringOtherApps: true)
  }
  // if the page fails (server not up yet), try again shortly
  func webView(_ w: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError _: Error) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.startAndLoad() }
  }
  // links to other sites (e.g. a datasheet) open in the browser
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    if let u = a.request.url, u.host != "127.0.0.1", a.navigationType == .linkActivated { NSWorkspace.shared.open(u); decisionHandler(.cancel) } else { decisionHandler(.allow) }
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
  func applicationWillTerminate(_ n: Notification) { server?.terminate() }
  @objc func reload() { web.reload() }
  @objc func setDockIcon() {
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {   // the appearance settles just after the notification
      let dark = NSApp.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
      if let p = Bundle.main.path(forResource: dark ? "dock-dark" : "dock-light", ofType: "png") { NSApp.applicationIconImage = NSImage(contentsOfFile: p) }
    }
  }
  // the page asks for a picture of the whole window (bin/viewer window)
  func userContentController(_ c: WKUserContentController, didReceive msg: WKScriptMessage) {
    guard let b = msg.body as? [String: Any] else { return }
    if b["cmd"] as? String == "chooseFolder" {   // the setup panel's "Choose…" button
      let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
      p.prompt = "Use as workspace"; p.message = "Pick or create the folder for your library and projects"
      p.beginSheetModal(for: window) { r in
        guard r == .OK, let u = p.url, let js = try? JSONSerialization.data(withJSONObject: [u.path]), let s = String(data: js, encoding: .utf8) else { return }
        self.web.evaluateJavaScript("window.folderChosen && window.folderChosen(\(s)[0])")
      }
      return
    }
    if b["cmd"] as? String == "restart" {   // after an update: quit, stop the server whoever started it, then open the updated app
      let p = Process(); p.executableURL = URL(fileURLWithPath: "/bin/sh")
      p.arguments = ["-c", """
        i=0; while kill -0 "$1" 2>/dev/null && [ $i -lt 50 ]; do sleep 0.2; i=$((i+1)); done
        curl -s -m 2 -o /dev/null -X POST "$2api/quit"
        i=0; while curl -s -m 1 -o /dev/null "$2api/info" && [ $i -lt 50 ]; do sleep 0.2; i=$((i+1)); done
        exec /usr/bin/open "$3"
        """, "sh", String(ProcessInfo.processInfo.processIdentifier), url.absoluteString, b["app"] as? String ?? Bundle.main.bundlePath]
      if (try? p.run()) != nil { NSApp.terminate(nil) }
      return
    }
    guard b["cmd"] as? String == "snapshot", let id = b["id"] as? String else { return }
    web.takeSnapshot(with: nil) { img, _ in
      guard let img = img, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else { return }
      var req = URLRequest(url: url.appendingPathComponent("api/window-done").appending(queryItems: [URLQueryItem(name: "id", value: id)]))
      req.httpMethod = "POST"; req.httpBody = png
      URLSession.shared.dataTask(with: req).resume()   // the server saves it in the workspace's .viewer folder
    }
  }

  func buildMenu() {
    let main = NSMenu(); let appItem = NSMenuItem(); main.addItem(appItem)
    let appMenu = NSMenu(); appMenu.addItem(withTitle: "Reload Viewer", action: #selector(reload), keyEquivalent: "r")
    appMenu.addItem(.separator()); appMenu.addItem(withTitle: "Quit 3D Viewainius", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    appItem.submenu = appMenu
    let editItem = NSMenuItem(); main.addItem(editItem); let edit = NSMenu(title: "Edit")
    edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    editItem.submenu = edit
    NSApp.mainMenu = main
  }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
