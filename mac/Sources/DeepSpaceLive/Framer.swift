import AppKit
import WebKit

/// A window for framing the craft seen from outside: the wallpaper's picture, the shape of the display it is for,
/// moving and in hand. Dragging takes the eye round the craft and scrolling or pinching brings it nearer or
/// further; the page says where the eye stands, and Use This View keeps that.
@MainActor
final class Framer: NSObject, NSWindowDelegate {
  private let window: NSWindow
  private let web: WKWebView
  private let source: PageSource
  private let query: [URLQueryItem]
  /// What was chosen: the usual place, or an eye of the person's own (as the page's `eye` takes it).
  enum Choice { case usual, framed(String) }
  /// Called once, as the window goes: with what was chosen, or nil if nothing is to change.
  private var done: ((Choice?) -> Void)?

  init(source: PageSource, query: [URLQueryItem], screen: NSScreen, done: @escaping (Choice?) -> Void) {
    self.source = source
    self.query = query
    self.done = done
    // The display's own shape, at most three-quarters of it.
    let room = screen.visibleFrame.size
    let shape = screen.frame.size
    let scale = min(room.width * 0.75 / shape.width, room.height * 0.75 / shape.height)
    let size = NSSize(width: (shape.width * scale).rounded(), height: (shape.height * scale).rounded())
    window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
    window.title = "Frame the Craft"
    window.contentAspectRatio = shape
    window.isReleasedWhenClosed = false
    window.backgroundColor = .black
    web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: source.configuration())
    web.setValue(false, forKey: "drawsBackground")
    web.autoresizingMask = [.width, .height]
    super.init()
    window.delegate = self

    let content = NSView(frame: NSRect(origin: .zero, size: size))
    content.addSubview(web)
    // Along the bottom: what to do, and the buttons.
    let bar = NSVisualEffectView()
    bar.material = .hudWindow
    bar.blendingMode = .withinWindow
    bar.state = .active
    bar.appearance = NSAppearance(named: .darkAqua)
    bar.wantsLayer = true
    bar.layer?.cornerRadius = 8
    bar.translatesAutoresizingMaskIntoConstraints = false
    let hint = NSTextField(labelWithString: "Drag to go round the craft. Scroll or pinch to come nearer or go further off.")
    hint.textColor = .secondaryLabelColor
    let usual = NSButton(title: "Usual View", target: self, action: #selector(usualView))
    let cancel = NSButton(title: "Cancel", target: self, action: #selector(cancel))
    cancel.keyEquivalent = "\u{1b}"
    let use = NSButton(title: "Use This View", target: self, action: #selector(useView))
    use.keyEquivalent = "\r"
    let row = NSStackView(views: [hint, NSView(), usual, cancel, use])
    row.spacing = 10
    row.edgeInsets = NSEdgeInsets(top: 10, left: 14, bottom: 10, right: 12)
    row.translatesAutoresizingMaskIntoConstraints = false
    bar.addSubview(row)
    content.addSubview(bar)
    NSLayoutConstraint.activate([
      row.leadingAnchor.constraint(equalTo: bar.leadingAnchor),
      row.trailingAnchor.constraint(equalTo: bar.trailingAnchor),
      row.topAnchor.constraint(equalTo: bar.topAnchor),
      row.bottomAnchor.constraint(equalTo: bar.bottomAnchor),
      bar.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 12),
      bar.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -12),
      bar.bottomAnchor.constraint(equalTo: content.bottomAnchor, constant: -12),
    ])
    window.contentView = content
    window.center()
    load(usual: false)
  }

  func show() {
    // The app has no Dock icon; it has to come forward for its window to.
    NSApp.activate(ignoringOtherApps: true)
    window.makeKeyAndOrderFront(nil)
  }

  private func load(usual: Bool) {
    var items = query.filter { $0.name != "fadein" && !(usual && $0.name == "eye") }
    items.append(URLQueryItem(name: "fadein", value: "0"))
    web.load(URLRequest(url: source.url(items)))
  }

  @objc private func usualView() {
    load(usual: true)
  }

  @objc private func cancel() {
    window.close()
  }

  /// Keeps where the eye stands now; or, where that is the system's usual place, forgets the framing, so that the
  /// wallpaper goes on from the usual place.
  @objc private func useView() {
    let read = "(d => (d.eye || '') + ' ' + (d.eyeHome || ''))(document.documentElement.dataset)"
    web.evaluateJavaScript(read) { [weak self] value, _ in
      MainActor.assumeIsolated {
        guard let self else { return }
        let said = ((value as? String) ?? "").split(separator: " ", omittingEmptySubsequences: false).map(String.init)
        let eye = said.first ?? ""
        if said.count > 1, eye == said[1] {
          self.done?(.usual)
          self.done = nil
        } else if eye.range(of: #"^-?[0-9.]+,-?[0-9.]+,[0-9.]+$"#, options: .regularExpression) != nil {
          self.done?(.framed(eye))
          self.done = nil
        }
        self.window.close()
      }
    }
  }

  func windowWillClose(_ notification: Notification) {
    done?(nil)
    done = nil
  }
}
