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
  /// No one has touched the Mac for the time set in the menu.
  private var idle = false
  private let power = Power()
  /// What the pages are drawn with: true while saving power on battery.
  private var saving = false
  private var watch: Timer?

  func applicationDidFinishLaunching(_ note: Notification) {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    item.button?.image = Mark.menuBarImage()
    let menu = NSMenu()
    menu.delegate = self
    item.menu = menu
    status = item

    saving = settings.saveOnBattery && power.saving
    power.changed = { [weak self] in self?.powerChanged() }
    layout()
    let timer = Timer(timeInterval: 1, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.look() }
    }
    timer.tolerance = 0.3
    RunLoop.main.add(timer, forMode: .common)
    watch = timer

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
    let query = settings.query(saving: saving)
    walls = screens.map { screen in
      let wall = Wallpaper(screen: screen, configuration: configuration)
      wall.visibilityChanged = { [weak self] in self?.syncPause() }
      wall.load(source, query)
      return wall
    }
    syncPause()
  }

  /// The window for framing the craft seen from outside; one at a time.
  private var framer: Framer?

  /// Opens a window on the picture seen from outside, the shape of the main display, to put the eye where it
  /// should be; what is chosen there is kept for that system and the wallpapers drawn again from it.
  private func frame(_ scene: Scene) {
    if let framer {
      framer.show()
      return
    }
    let query = settings.query(saving: false).filter { $0.name != "view" && $0.name != "fps" } + [URLQueryItem(name: "view", value: CHASE.view)]
    let shown = Framer(source: source, query: query, screen: NSScreen.main ?? NSScreen.screens[0]) { [weak self] choice in
      guard let self else { return }
      switch choice {
      case .usual?:
        settings.setEye(nil, of: scene)
        reload()
      case .framed(let eye)?:
        settings.setEye(eye, of: scene)
        reload()
      case nil:
        break
      }
      framer = nil
    }
    framer = shown
    shown.show()
  }

  private func reload() {
    let query = settings.query(saving: saving)
    walls.forEach { $0.load(source, query) }
  }

  private func setAway(_ away: Bool) {
    self.away = away
    syncPause()
  }

  /// Once a second: whether the Mac has been left alone, how much of each display windows cover, and whether the
  /// Dock or the menu bar has moved.
  private func look() {
    guard !away else { return }
    walls.forEach { $0.syncInsets() }
    var changed = false
    let minutes = settings.idleMinutes
    let idle = minutes > 0 && Watch.idleSeconds() >= Double(minutes * 60)
    if idle != self.idle {
      self.idle = idle
      changed = true
    }
    if settings.pauseWhenCovered {
      let shares = Watch.coveredShares(of: walls.map(\.screen))
      for (wall, share) in zip(walls, shares) {
        // Apart a little, so that a window moved about near the line does not stop and start it over and over.
        let covered = share >= (wall.mostlyCovered ? 0.85 : 0.9)
        if covered != wall.mostlyCovered {
          wall.mostlyCovered = covered
          changed = true
        }
      }
    }
    if changed { syncPause() }
  }

  /// A display's picture stops at once where no one can see it: the displays asleep, the screen locked, or the
  /// window wholly covered. It comes to rest, slowing over a few seconds, when it is paused, when the Mac has been
  /// left alone, or when windows cover nearly all of it; and it gets going again the same way.
  private func syncPause() {
    for wall in walls {
      let unseen = away || (settings.pauseWhenCovered && !wall.visible)
      let resting = settings.paused || idle || (settings.pauseWhenCovered && wall.mostlyCovered)
      wall.setMotion(unseen ? .stopped : resting ? .settling : .running)
    }
  }

  /// On battery or in Low Power Mode, and back: the frame rate changes in place, the quality with a reload.
  private func powerChanged() {
    let saving = settings.saveOnBattery && power.saving
    guard saving != self.saving else { return }
    let requality = settings.drawnQuality(saving: saving) != settings.drawnQuality(saving: self.saving)
    self.saving = saving
    if requality {
      reload()
    } else {
      walls.forEach { $0.setFrameRate(settings.frameRate(saving: saving)) }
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
    let looking = settings.camera(of: current)
    var cameras: [NSMenuItem] = current.cameras.map { camera in
      ActionItem(camera.label, checked: camera.view == looking.view) { [unowned self] in
        settings.setCamera(camera, of: current)
        reload()
      }
    }
    if looking.view == CHASE.view {
      cameras.append(.separator())
      cameras.append(ActionItem("Frame the Craft…") { [unowned self] in frame(current) })
      if settings.eye(of: current) != nil {
        cameras.append(ActionItem("Back to the Usual View") { [unowned self] in
          settings.setEye(nil, of: current)
          reload()
        })
      }
    }
    menu.addItem(submenu("Camera", cameras))
    menu.addItem(.separator())

    menu.addItem(submenu("Frame Rate", FRAME_RATES.map { fps in
      ActionItem("\(fps) fps", checked: fps == settings.fps) { [unowned self] in
        settings.fps = fps
        walls.forEach { $0.setFrameRate(settings.frameRate(saving: saving)) }
      }
    }))
    menu.addItem(submenu("Quality", QUALITIES.map { quality in
      ActionItem(quality.label, checked: quality.id == settings.quality) { [unowned self] in
        settings.quality = quality.id
        reload()
      }
    }))
    menu.addItem(ActionItem("Show Panels", checked: settings.panels) { [unowned self] in
      settings.panels.toggle()
      reload()
    })
    if saving {
      let fps = settings.frameRate(saving: true), quality = settings.drawnQuality(saving: true)
      let label = QUALITIES.first { $0.id == quality }?.label ?? quality
      let note = NSMenuItem(title: "Saving power: \(fps) fps, \(label)", action: nil, keyEquivalent: "")
      note.isEnabled = false
      menu.addItem(note)
    }
    menu.addItem(.separator())

    menu.addItem(ActionItem(settings.paused ? "Resume" : "Pause", key: "p") { [unowned self] in
      settings.paused.toggle()
      syncPause()
    })
    menu.addItem(ActionItem("Pause When Covered", checked: settings.pauseWhenCovered) { [unowned self] in
      settings.pauseWhenCovered.toggle()
      syncPause()
    })
    menu.addItem(submenu("Pause When Idle", IDLE_MINUTES.map { minutes in
      let title = minutes == 0 ? "Never" : minutes == 1 ? "After 1 Minute" : "After \(minutes) Minutes"
      return ActionItem(title, checked: minutes == settings.idleMinutes) { [unowned self] in
        settings.idleMinutes = minutes
        look()
      }
    }))
    menu.addItem(ActionItem("Save Power on Battery", checked: settings.saveOnBattery) { [unowned self] in
      settings.saveOnBattery.toggle()
      powerChanged()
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
