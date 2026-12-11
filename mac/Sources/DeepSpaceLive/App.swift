import AppKit
import ServiceManagement
import WebKit

/// The app: a picture on each display, and a menu bar item to choose it. It has no window of its own and no
/// Dock icon.
@MainActor
final class App: NSObject, NSApplicationDelegate, NSMenuDelegate {
  private var settings = Settings()
  private let source = PageSource.fromArguments()
  private lazy var configuration = source.configuration()
  private var walls: [Wallpaper] = []
  private var status: NSStatusItem?
  /// The displays are asleep, the screen is locked, or another user has the session.
  private var away = false

  func applicationDidFinishLaunching(_ note: Notification) {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    item.button?.image = Mark.menuBarImage()
    let menu = NSMenu()
    menu.delegate = self
    item.menu = menu
    status = item

    layout()

    let center = NotificationCenter.default
    center.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.layout() }
    }
    let workspace = NSWorkspace.shared.notificationCenter
    for (name, isAway) in [
      (NSWorkspace.screensDidSleepNotification, true), (NSWorkspace.screensDidWakeNotification, false),
      (NSWorkspace.sessionDidResignActiveNotification, true), (NSWorkspace.sessionDidBecomeActiveNotification, false),
    ] {
      workspace.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.setAway(isAway) }
      }
    }
    let distributed = DistributedNotificationCenter.default()
    for (name, isAway) in [("com.apple.screenIsLocked", true), ("com.apple.screenIsUnlocked", false)] {
      distributed.addObserver(forName: Notification.Name(name), object: nil, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.setAway(isAway) }
      }
    }
  }

  /// Opening the app again while it runs shows its menu where the pointer is: on a full menu bar the item can be
  /// hidden behind the camera notch.
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    guard let menu = status?.menu else { return false }
    // After the open request has been answered: the menu holds the run loop until it is closed.
    DispatchQueue.main.async { [self] in
      if #available(macOS 14, *) { NSApp.activate() } else { NSApp.activate(ignoringOtherApps: true) }
      // The menu hangs down from the pointer; near the foot of the screen it is lifted to fit, not cut short.
      menuNeedsUpdate(menu)
      var at = NSEvent.mouseLocation
      if let screen = NSScreen.screens.first(where: { NSMouseInRect(at, $0.frame, false) }) {
        at.y = max(at.y, screen.visibleFrame.minY + menu.size.height)
      }
      menu.popUp(positioning: nil, at: at, in: nil)
    }
    return false
  }

  // MARK: The pictures

  /// One window per display (or the main display only), each with the page.
  private func layout() {
    walls.forEach { $0.close() }
    let screens = settings.allDisplays ? NSScreen.screens : Array(NSScreen.screens.prefix(1))
    let url = source.url(settings.query())
    walls = screens.map { screen in
      let wall = Wallpaper(screen: screen, configuration: configuration)
      wall.visibilityChanged = { [weak self] in self?.syncPause() }
      wall.load(url)
      return wall
    }
    syncPause()
  }

  private func reload() {
    let url = source.url(settings.query())
    walls.forEach { $0.load(url) }
  }

  private func setAway(_ away: Bool) {
    self.away = away
    syncPause()
  }

  /// A display's picture is held while it is paused, while no one is there to see it, or while it is covered.
  private func syncPause() {
    for wall in walls {
      wall.setPaused(settings.paused || away || (settings.pauseWhenCovered && !wall.visible))
    }
  }

  // MARK: The menu

  func menuNeedsUpdate(_ menu: NSMenu) {
    menu.removeAllItems()
    let title = NSMenuItem(title: "DeepSpaceLive", action: nil, keyEquivalent: "")
    title.isEnabled = false
    menu.addItem(title)
    menu.addItem(.separator())

    let current = settings.scene
    for scene in SCENES {
      menu.addItem(ActionItem(scene.label, checked: scene.id == current.id) { [unowned self] in
        settings.scene = scene
        reload()
      })
    }
    if current.craft.count > 1 {
      let picked = settings.craft(of: current)
      menu.addItem(submenu("Craft", current.craft.map { craft in
        ActionItem(craft.label, checked: craft.shot == picked?.shot) { [unowned self] in
          settings.setCraft(craft, of: current)
          reload()
        }
      }))
    }
    menu.addItem(.separator())

    menu.addItem(submenu("Frame Rate", FRAME_RATES.map { fps in
      ActionItem("\(fps) fps", checked: fps == settings.fps) { [unowned self] in
        settings.fps = fps
        walls.forEach { $0.setFrameRate(fps) }
      }
    }))
    menu.addItem(submenu("Quality", QUALITIES.map { quality in
      ActionItem(quality.label, checked: quality.id == settings.quality) { [unowned self] in
        settings.quality = quality.id
        reload()
      }
    }))
    menu.addItem(.separator())

    menu.addItem(ActionItem(settings.paused ? "Resume" : "Pause", key: "p") { [unowned self] in
      settings.paused.toggle()
      syncPause()
    })
    menu.addItem(ActionItem("Pause When Covered", checked: settings.pauseWhenCovered) { [unowned self] in
      settings.pauseWhenCovered.toggle()
      syncPause()
    })
    if NSScreen.screens.count > 1 {
      menu.addItem(ActionItem("Show on All Displays", checked: settings.allDisplays) { [unowned self] in
        settings.allDisplays.toggle()
        layout()
      })
    }
    menu.addItem(ActionItem("Open at Login", checked: SMAppService.mainApp.status == .enabled) {
      let login = SMAppService.mainApp
      do {
        if login.status == .enabled { try login.unregister() } else { try login.register() }
      } catch {
        NSLog("DeepSpaceLive: open at login: %@", error.localizedDescription)
      }
    })
    menu.addItem(.separator())
    menu.addItem(ActionItem("Quit DeepSpaceLive", key: "q") { NSApp.terminate(nil) })
  }

  private func submenu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
    let item = NSMenuItem(title: title, action: nil, keyEquivalent: "")
    let menu = NSMenu(title: title)
    items.forEach(menu.addItem)
    item.submenu = menu
    return item
  }
}

/// A menu item that runs a closure.
final class ActionItem: NSMenuItem {
  private let run: () -> Void

  init(_ title: String, checked: Bool = false, key: String = "", _ run: @escaping () -> Void) {
    self.run = run
    super.init(title: title, action: #selector(fire), keyEquivalent: key)
    target = self
    state = checked ? .on : .off
  }

  required init(coder: NSCoder) {
    fatalError("not used")
  }

  @objc private func fire() {
    run()
  }
}
