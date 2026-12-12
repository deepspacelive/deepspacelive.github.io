import AppKit
import WebKit

/// One display's picture: a window that fills the screen at the level of the desktop, under its icons, takes no
/// clicks, and stays put on every Space.
@MainActor
final class Wallpaper: NSObject, WKNavigationDelegate {
  let screen: NSScreen
  private let window: NSWindow
  private let web: WKWebView
  /// Called when the window comes into view or goes out of it.
  var visibilityChanged: (() -> Void)?
  /// Other windows cover nearly all of it (see `Watch.coveredShares`); kept here between readings.
  var mostlyCovered = false

  /// Whether the picture moves: drawn as usual, coming to rest (and then still) while it can be seen, or stopped
  /// at once where it cannot.
  enum Motion { case running, settling, stopped }
  private var motion = Motion.running
  /// How long the picture takes to come to rest, and to get going again.
  private static let settleSeconds = 6.0, startSeconds = 2.5

  init(screen: NSScreen, configuration: WKWebViewConfiguration) {
    self.screen = screen
    window = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
    window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)))
    window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenNone]
    window.ignoresMouseEvents = true
    window.isOpaque = true
    window.backgroundColor = .black
    window.hasShadow = false
    window.isReleasedWhenClosed = false
    window.animationBehavior = .none
    web = WKWebView(frame: NSRect(origin: .zero, size: screen.frame.size), configuration: configuration)
    // Black, not white, until the first frame is drawn.
    web.setValue(false, forKey: "drawsBackground")
    web.autoresizingMask = [.width, .height]
    super.init()
    web.navigationDelegate = self
    window.contentView = web
    window.setFrame(screen.frame, display: false)
    window.orderFront(nil)
    NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: window, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.visibilityChanged?() }
    }
  }

  /// Whether any of the window can be seen, or it is all under other windows.
  var visible: Bool { window.occlusionState.contains(.visible) }

  /// Loads the page at `query`, telling it how much of the screen's edges the menu bar and the Dock take.
  func load(_ source: PageSource, _ query: [URLQueryItem]) {
    shownInsets = insets
    let inset = URLQueryItem(name: "inset", value: shownInsets.map(String.init).joined(separator: ","))
    web.load(URLRequest(url: source.url(query + [inset])))
  }

  /// How much of each edge of the screen (top, right, bottom, left, in points, which the page takes as CSS pixels)
  /// the menu bar and the Dock take, for the page's panels to keep clear of.
  private var insets: [Int] {
    let all = screen.frame, free = screen.visibleFrame
    return [all.maxY - free.maxY, all.maxX - free.maxX, free.minY - all.minY, free.minX - all.minX].map { Int($0.rounded()) }
  }
  private var shownInsets: [Int] = []

  /// Moves the page's panels when the Dock or the menu bar has changed size or place since the page was loaded.
  func syncInsets() {
    let now = insets
    guard now != shownInsets else { return }
    shownInsets = now
    let sides = zip(["top", "right", "bottom", "left"], now).map { "s.setProperty('--safe-\($0)', '\($1)px');" }.joined()
    web.evaluateJavaScript("(s => { \(sides) })(document.documentElement.style)")
  }

  func setMotion(_ motion: Motion) {
    guard motion != self.motion else { return }
    let was = self.motion
    self.motion = motion
    NSLog("DeepSpaceLive: %@: %@", screen.localizedName, "\(motion)")
    switch motion {
    case .running: web.setPagePaused(false, seconds: Self.startSeconds)
    case .settling: if was == .running { web.setPagePaused(true, seconds: Self.settleSeconds) }
    case .stopped: web.setPagePaused(true)
    }
  }

  func setFrameRate(_ fps: Int) {
    web.setPageFrameRate(fps)
  }

  func close() {
    NotificationCenter.default.removeObserver(self)
    web.stopLoading()
    window.orderOut(nil)
    window.close()
  }

  nonisolated func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    // A page loaded while the picture is to be held starts held.
    MainActor.assumeIsolated { if motion != .running { web.setPagePaused(true) } }
  }

  nonisolated func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    // The page's process was stopped (by the system, or a crash): start it again.
    MainActor.assumeIsolated { _ = web.reload() }
  }
}
