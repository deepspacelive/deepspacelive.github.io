import Foundation
import WebKit

/// Serves the web build from the app's own folder, as `spacelive://app/...`: a page from a scheme of its own
/// loads its scripts and keeps its storage as a page from a server does, which one read straight off the disk
/// does not.
final class BundleScheme: NSObject, WKURLSchemeHandler {
  static let scheme = "spacelive"
  private let root: URL

  init(root: URL) {
    self.root = root.standardizedFileURL
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    let path = url.path.isEmpty || url.path == "/" ? "index.html" : String(url.path.dropFirst())
    let file = root.appendingPathComponent(path).standardizedFileURL
    guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
      task.didFailWithError(URLError(.fileDoesNotExist))
      return
    }
    let headers = ["Content-Type": Self.type(of: file.pathExtension), "Content-Length": String(data.count)]
    task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
    task.didReceive(data)
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

  private static func type(of ext: String) -> String {
    switch ext.lowercased() {
    case "html": return "text/html; charset=utf-8"
    case "js", "mjs": return "text/javascript; charset=utf-8"
    case "css": return "text/css; charset=utf-8"
    case "json": return "application/json"
    case "png": return "image/png"
    case "jpg", "jpeg": return "image/jpeg"
    case "svg": return "image/svg+xml"
    case "wasm": return "application/wasm"
    default: return "application/octet-stream"
    }
  }
}

/// Where the page comes from: the web build inside the app, or a folder or server named on the command line
/// (`--web <folder>`, `--url <address>`), for trying the app against a build or the dev server.
struct PageSource {
  let base: URL
  let root: URL?

  static func fromArguments() -> PageSource {
    let args = CommandLine.arguments
    if let i = args.firstIndex(of: "--url"), i + 1 < args.count, let url = URL(string: args[i + 1]) {
      return PageSource(base: url, root: nil)
    }
    let root: URL
    if let i = args.firstIndex(of: "--web"), i + 1 < args.count {
      root = URL(fileURLWithPath: args[i + 1], isDirectory: true)
    } else {
      root = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)
    }
    return PageSource(base: URL(string: "\(BundleScheme.scheme)://app/index.html")!, root: root)
  }

  func url(_ query: [URLQueryItem]) -> URL {
    var parts = URLComponents(url: base, resolvingAgainstBaseURL: false)!
    parts.queryItems = (parts.queryItems ?? []) + query
    return parts.url!
  }

  /// One configuration for every display's page, so they share a web process.
  func configuration(log: WKScriptMessageHandler? = nil) -> WKWebViewConfiguration {
    let config = WKWebViewConfiguration()
    if let root { config.setURLSchemeHandler(BundleScheme(root: root), forURLScheme: BundleScheme.scheme) }
    config.mediaTypesRequiringUserActionForPlayback = .all
    if let log {
      // Errors and warnings from the page, passed out to the app's own output.
      let hook = """
        (() => {
          const send = (kind, args) => { try { webkit.messageHandlers.log.postMessage(kind + ' ' + args.map(String).join(' ')); } catch {} };
          for (const kind of ['error', 'warn']) { const f = console[kind]; console[kind] = (...a) => { send(kind, a); f.apply(console, a); }; }
          addEventListener('error', (e) => send('exception', [e.message, e.filename + ':' + e.lineno]));
          addEventListener('unhandledrejection', (e) => send('rejection', [e.reason]));
        })();
        """
      config.userContentController.addUserScript(WKUserScript(source: hook, injectionTime: .atDocumentStart, forMainFrameOnly: true))
      config.userContentController.add(log, name: "log")
    }
    return config
  }
}

extension WKWebView {
  /// Stops or starts the page's drawing, through the hook it keeps for wallpaper hosts.
  /// Pauses the page or starts it again: over `seconds` it slows to a standstill, or gets going, instead of at once.
  func setPagePaused(_ paused: Bool, seconds: Double = 0) {
    evaluateJavaScript("window.wallpaperPropertyListener && window.wallpaperPropertyListener.setPaused(\(paused), \(seconds))")
  }

  /// Changes the frame cap without loading the page again.
  func setPageFrameRate(_ fps: Int) {
    evaluateJavaScript("window.wallpaperPropertyListener && window.wallpaperPropertyListener.applyGeneralProperties({ fps: \(fps) })")
  }
}
