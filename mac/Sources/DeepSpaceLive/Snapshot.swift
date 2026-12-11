import AppKit
import WebKit

/// `--snapshot <out.png> [--query <q>] [--wait <seconds>] [--size <w>x<h>]`: loads the page in a window of its
/// own, as the app does, waits, prints what the page reports (its error box, the GPU, the size it draws at, and
/// any errors and warnings it logged), saves a picture of it and quits. For checking the page in WebKit, which
/// the app draws with, from the command line.
@MainActor
final class Snapshot: NSObject, WKScriptMessageHandler {
  private let out: URL
  private let query: String
  private let wait: Double
  private let size: NSSize
  private var window: NSWindow?
  private var web: WKWebView?

  init(arguments args: [String]) {
    func value(_ flag: String) -> String? {
      guard let i = args.firstIndex(of: flag), i + 1 < args.count else { return nil }
      return args[i + 1]
    }
    out = URL(fileURLWithPath: value("--snapshot")!)
    query = value("--query") ?? "ui=0&sound=0&scene=ring"
    wait = Double(value("--wait") ?? "") ?? 8
    let wh = (value("--size") ?? "1280x720").split(separator: "x").compactMap { Double($0) }
    size = NSSize(width: wh.first ?? 1280, height: wh.last ?? 720)
  }

  func start() {
    let source = PageSource.fromArguments()
    let web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: source.configuration(log: self))
    let window = NSWindow(contentRect: NSRect(origin: NSPoint(x: 40, y: 40), size: size), styleMask: .borderless, backing: .buffered, defer: false)
    window.contentView = web
    window.orderFrontRegardless()
    self.window = window
    self.web = web
    var parts = URLComponents(url: source.url([]), resolvingAgainstBaseURL: false)!
    parts.percentEncodedQuery = [parts.percentEncodedQuery, query].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "&")
    print("loading", parts.url!.absoluteString)
    web.load(URLRequest(url: parts.url!))
    DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [self] in finish() }
  }

  private func finish() {
    guard let web else { return }
    let probe = """
      (() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
        return JSON.stringify({
          error: (document.getElementById('err') || {}).textContent || '',
          gpu: gl ? (info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : 'no WebGL2',
          floatTargets: !!(gl && gl.getExtension('EXT_color_buffer_float')),
          hdrCanvas: !!(gl && gl.drawingBufferStorage && gl.drawingBufferToneMapping),
          hdrScreen: matchMedia('(dynamic-range: high)').matches,
          view: [innerWidth, innerHeight, devicePixelRatio],
          canvas: [...document.querySelectorAll('canvas')].map((c) => c.width + 'x' + c.height),
        });
      })()
      """
    web.evaluateJavaScript(probe) { result, error in
      MainActor.assumeIsolated {
        print("page", (result as? String) ?? String(describing: error))
        web.takeSnapshot(with: nil) { image, error in
          MainActor.assumeIsolated {
            guard let image, let tiff = image.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) else {
              print("snapshot failed", String(describing: error))
              exit(1)
            }
            try? png.write(to: self.out)
            print("saved", self.out.path)
            exit(0)
          }
        }
      }
    }
  }

  nonisolated func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    MainActor.assumeIsolated { print("[page]", message.body) }
  }
}
