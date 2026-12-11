import AppKit
import IOKit.ps

/// What tells the app that no one is looking at a picture, short of its window being hidden: how long the Mac has
/// been left alone, and how much of each display other windows cover. Neither needs a permission: the windows are
/// read from where they are, not from what they show.
enum Watch {
  /// Seconds since a key was pressed, the pointer moved, or anything else came in from a person.
  static func idleSeconds() -> Double {
    CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: CGEventType(rawValue: ~0)!)
  }

  /// How much of each screen (0...1) ordinary windows cover. Sampled on a grid, which is plenty to tell nine tenths
  /// from the whole.
  static func coveredShares(of screens: [NSScreen]) -> [Double] {
    guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
      as? [[String: Any]]
    else { return screens.map { _ in 0 } }
    let me = ProcessInfo.processInfo.processIdentifier
    let windows: [CGRect] = list.compactMap { info in
      guard info[kCGWindowLayer as String] as? Int == 0,
        info[kCGWindowAlpha as String] as? Double ?? 1 > 0.05,
        info[kCGWindowOwnerPID as String] as? pid_t != me,
        let bounds = info[kCGWindowBounds as String] as? NSDictionary,
        let rect = CGRect(dictionaryRepresentation: bounds)
      else { return nil }
      return rect
    }
    return screens.map { screen in
      guard let number = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber else { return 0 }
      let frame = CGDisplayBounds(number.uint32Value)  // from the top left, as the windows' bounds are
      let over = windows.filter { $0.intersects(frame) }
      if over.isEmpty { return 0 }
      let across = 48, down = 30
      var covered = 0
      for i in 0..<across {
        for j in 0..<down {
          let point = CGPoint(
            x: frame.minX + (CGFloat(i) + 0.5) * frame.width / CGFloat(across),
            y: frame.minY + (CGFloat(j) + 0.5) * frame.height / CGFloat(down))
          if over.contains(where: { $0.contains(point) }) { covered += 1 }
        }
      }
      return Double(covered) / Double(across * down)
    }
  }
}

/// Whether the Mac is saving power: on battery, or in Low Power Mode. Calls `changed` when either changes.
@MainActor
final class Power {
  var changed: (() -> Void)?

  init() {
    let context = Unmanaged.passUnretained(self).toOpaque()
    if let source = IOPSNotificationCreateRunLoopSource({ context in
      guard let context else { return }
      let power = Unmanaged<Power>.fromOpaque(context).takeUnretainedValue()
      MainActor.assumeIsolated { power.changed?() }
    }, context)?.takeRetainedValue() {
      CFRunLoopAddSource(CFRunLoopGetMain(), source, .defaultMode)
    }
    NotificationCenter.default.addObserver(forName: .NSProcessInfoPowerStateDidChange, object: nil, queue: .main) {
      [weak self] _ in
      MainActor.assumeIsolated { self?.changed?() }
    }
  }

  var saving: Bool {
    if ProcessInfo.processInfo.isLowPowerModeEnabled { return true }
    guard let source = IOPSGetProvidingPowerSourceType(nil)?.takeUnretainedValue() else { return false }
    return (source as String) == kIOPMBatteryPowerKey
  }
}
