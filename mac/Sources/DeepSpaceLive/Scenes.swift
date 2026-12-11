import Foundation

/// A craft whose picture can be shown: its `shot` in the page's address, and its name on the page.
struct Craft {
  let shot: String
  let label: String
}

/// A system the page lists, and its craft. Kept by hand in step with `src/systems/` (the title bar's list and
/// each system's `craft`): a system with one craft takes no `shot`.
struct Scene {
  let id: String
  let label: String
  let craft: [Craft]
}

let SCENES: [Scene] = [
  Scene(id: "hole", label: "Black hole", craft: [
    Craft(shot: "arc", label: "SLV-1 · Arc orbit"),
    Craft(shot: "limb", label: "SLV-2 · Limb orbit"),
  ]),
  Scene(id: "pulsar", label: "Pulsar", craft: []),
  Scene(id: "ring", label: "Ring", craft: [
    Craft(shot: "floor", label: "SLV-5 · Floor orbit"),
    Craft(shot: "rim", label: "SLV-6 · Rim orbit"),
    Craft(shot: "under", label: "SLV-9 · Outside orbit"),
    Craft(shot: "wall", label: "SLV-10 · On the rim wall"),
  ]),
]

let FRAME_RATES = [10, 15, 24, 30, 60]
/// After how long without a key or the pointer moving the pictures come to rest; 0 is never.
let IDLE_MINUTES = [1, 3, 10, 0]
let QUALITIES: [(id: String, label: String)] = [("auto", "Auto"), ("low", "Low"), ("medium", "Medium"), ("high", "High"), ("ultra", "Ultra")]

/// What the user has picked, kept between launches.
struct Settings {
  private let store = UserDefaults.standard

  var scene: Scene {
    get { SCENES.first { $0.id == store.string(forKey: "scene") } ?? SCENES[2] }
    set { store.set(newValue.id, forKey: "scene") }
  }

  /// The craft picked for a system, or its first.
  func craft(of scene: Scene) -> Craft? {
    scene.craft.first { $0.shot == store.string(forKey: "shot.\(scene.id)") } ?? scene.craft.first
  }

  func setCraft(_ craft: Craft, of scene: Scene) {
    store.set(craft.shot, forKey: "shot.\(scene.id)")
  }

  /// Frames a second. A wallpaper is mostly glanced at; thirty halves the work of sixty and looks the same.
  var fps: Int {
    get { store.object(forKey: "fps") as? Int ?? 30 }
    set { store.set(newValue, forKey: "fps") }
  }

  var quality: String {
    get { store.string(forKey: "quality") ?? "auto" }
    set { store.set(newValue, forKey: "quality") }
  }

  var allDisplays: Bool {
    get { store.object(forKey: "allDisplays") as? Bool ?? true }
    set { store.set(newValue, forKey: "allDisplays") }
  }

  /// Stop drawing a display's picture while windows cover it, as they usually do.
  var pauseWhenCovered: Bool {
    get { store.object(forKey: "pauseWhenCovered") as? Bool ?? true }
    set { store.set(newValue, forKey: "pauseWhenCovered") }
  }

  var paused: Bool {
    get { store.bool(forKey: "paused") }
    set { store.set(newValue, forKey: "paused") }
  }

  /// Let the pictures come to rest once no one has touched the Mac for this many minutes (0: never).
  var idleMinutes: Int {
    get { store.object(forKey: "idleMinutes") as? Int ?? 3 }
    set { store.set(newValue, forKey: "idleMinutes") }
  }

  /// On battery, or in Low Power Mode, draw half as many frames and, on Auto, at Low quality.
  var saveOnBattery: Bool {
    get { store.object(forKey: "saveOnBattery") as? Bool ?? true }
    set { store.set(newValue, forKey: "saveOnBattery") }
  }

  /// The frame rate drawn at: the one picked, or while saving power half of it, and no fewer than ten.
  func frameRate(saving: Bool) -> Int {
    saving ? min(fps, max(10, fps / 2)) : fps
  }

  /// The quality drawn at: the one picked, or while saving power Low in place of Auto.
  func drawnQuality(saving: Bool) -> String {
    saving && quality == "auto" ? "low" : quality
  }

  /// The page's address for these choices: the picture alone, without panels or sound.
  func query(saving: Bool) -> [URLQueryItem] {
    let scene = self.scene
    var items = [
      URLQueryItem(name: "ui", value: "0"),
      URLQueryItem(name: "sound", value: "0"),
      URLQueryItem(name: "scene", value: scene.id),
      URLQueryItem(name: "fps", value: String(frameRate(saving: saving))),
      URLQueryItem(name: "quality", value: drawnQuality(saving: saving)),
    ]
    if let craft = craft(of: scene) { items.append(URLQueryItem(name: "shot", value: craft.shot)) }
    return items
  }
}
