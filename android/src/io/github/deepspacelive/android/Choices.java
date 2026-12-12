package io.github.deepspacelive.android;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * What can be picked, and what has been: still or live, the system and its craft, and how each kind is drawn.
 * The list of systems is kept by hand in step with the page's own (`src/systems/`) and with the Mac app's
 * (Scenes.swift): a system with one craft takes no `shot`.
 */
final class Choices {
  static final class Craft {
    final String shot, label;

    Craft(String shot, String label) {
      this.shot = shot;
      this.label = label;
    }
  }

  /**
   * A way of looking from the craft: its `view` in the page's address, and its name. The first is the picture as
   * an eye would see it; the instruments' show what the eye cannot, in false colour; `chase` is the craft itself,
   * seen from outside it.
   */
  static final class Camera {
    final String view, label;

    Camera(String view, String label) {
      this.view = view;
      this.label = label;
    }
  }

  static final class Scene {
    final String id, label;
    final Camera[] cameras;
    final Craft[] craft;

    Scene(String id, String label, Camera[] cameras, Craft... craft) {
      this.id = id;
      this.label = label;
      this.cameras = cameras;
      this.craft = craft;
    }
  }

  private static final Camera CHASE = new Camera("chase", "Chase · the craft from outside");

  static final Scene[] SCENES = {
    new Scene("hole", "Black hole",
        new Camera[] {new Camera("wfi", "WFI · wide-field imager"), new Camera("spm", "SPM · line shift"),
          new Camera("tir", "TIR · temperature seen"), new Camera("xrm", "XRM · iron line energy"), CHASE},
        new Craft("arc", "SLV-1 · Arc orbit"), new Craft("limb", "SLV-2 · Limb orbit")),
    new Scene("pulsar", "Pulsar",
        new Camera[] {new Camera("wfi", "NAC · narrow-angle camera"), new Camera("spm", "POL · field direction"),
          new Camera("tir", "RAD · radio power"), new Camera("xrm", "XRM · cyclotron line energy"), CHASE}),
    new Scene("ring", "Ring",
        new Camera[] {new Camera("wfi", "WFI · wide-field imager"), new Camera("spm", "SPM · line shift"),
          new Camera("tir", "TIR · temperature"), new Camera("xrm", "XRM · X-ray glow"), CHASE},
        new Craft("floor", "SLV-5 · Floor orbit"), new Craft("rim", "SLV-6 · Rim orbit"),
        new Craft("under", "SLV-9 · Outside orbit"), new Craft("wall", "SLV-10 · On the rim wall")),
  };
  static final int[] FRAME_RATES = {15, 24, 30, 60};
  static final String[][] QUALITIES = {{"auto", "Auto"}, {"low", "Low"}, {"medium", "Medium"}, {"high", "High"}};
  /** How often a still is drawn again, in hours; 0 is only when asked. */
  static final int[] REDRAWS = {0, 6, 24};

  /** Where the choices are kept; the live wallpaper listens to it, so a change shows at once. */
  final SharedPreferences store;
  private final float density;

  Choices(Context context) {
    store = context.getSharedPreferences("choices", Context.MODE_PRIVATE);
    density = context.getResources().getDisplayMetrics().density;
  }

  /**
   * A still picture, drawn once and set as an ordinary wallpaper, after which nothing runs; or the page itself,
   * moving, as a live wallpaper. A still is the default: a phone's GPU kept drawing costs battery all day.
   */
  boolean live() {
    return store.getBoolean("live", false);
  }

  void setLive(boolean live) {
    store.edit().putBoolean("live", live).apply();
  }

  Scene scene() {
    String id = store.getString("scene", "ring");
    for (Scene s : SCENES) if (s.id.equals(id)) return s;
    return SCENES[0];
  }

  void setScene(Scene scene) {
    store.edit().putString("scene", scene.id).apply();
  }

  /** The craft picked for a system, or its first; null for a system with one. */
  Craft craft(Scene scene) {
    if (scene.craft.length == 0) return null;
    String shot = store.getString("shot." + scene.id, null);
    for (Craft c : scene.craft) if (c.shot.equals(shot)) return c;
    return scene.craft[0];
  }

  void setCraft(Scene scene, Craft craft) {
    store.edit().putString("shot." + scene.id, craft.shot).apply();
  }

  /** The camera picked for a system, or the eye's own. */
  Camera camera(Scene scene) {
    String view = store.getString("view." + scene.id, null);
    for (Camera c : scene.cameras) if (c.view.equals(view)) return c;
    return scene.cameras[0];
  }

  /** Seen from outside: whether this camera is the eye on the craft, which can be framed. */
  static boolean outside(Camera camera) {
    return camera.view.equals("chase");
  }

  /**
   * Where the eye stands round the craft seen from outside, as the page's `eye` takes it (yaw, pitch, metres), or
   * null for the system's usual place.
   */
  String eye(Scene scene) {
    return store.getString("eye." + scene.id, null);
  }

  void setEye(Scene scene, String eye) {
    if (eye == null) store.edit().remove("eye." + scene.id).apply();
    else store.edit().putString("eye." + scene.id, eye).apply();
  }

  void setCamera(Scene scene, Camera camera) {
    store.edit().putString("view." + scene.id, camera.view).apply();
  }

  /** The page's title bar along the top, under the status bar: which system and which craft. */
  boolean titleBar() {
    return store.getBoolean("titleBar", true);
  }

  void setTitleBar(boolean shown) {
    store.edit().putBoolean("titleBar", shown).apply();
  }

  /** Hours between stills; 0 draws one only when asked. A day by default: the orbits move slowly. */
  int redraw() {
    return store.getInt("redraw", 24);
  }

  void setRedraw(int hours) {
    store.edit().putInt("redraw", hours).apply();
  }

  /** Whether a still goes on the lock screen too (without the title bar there, which its clock would cover). */
  boolean lockScreen() {
    return store.getBoolean("lockScreen", true);
  }

  void setLockScreen(boolean lock) {
    store.edit().putBoolean("lockScreen", lock).apply();
  }

  /** When the last still was set, in milliseconds since 1970; 0 if never. */
  long drawnAt() {
    return store.getLong("drawnAt", 0);
  }

  void setDrawnAt(long at) {
    store.edit().putLong("drawnAt", at).apply();
  }

  /** Frames a second, live. A wallpaper is mostly glanced at: thirty halves the work of sixty and looks the same. */
  int fps() {
    return store.getInt("fps", 30);
  }

  void setFps(int fps) {
    store.edit().putInt("fps", fps).apply();
  }

  String quality() {
    return store.getString("quality", "auto");
  }

  void setQuality(String quality) {
    store.edit().putString("quality", quality).apply();
  }

  /** Live, in Battery Saver: half the frames and, on Auto, Low quality. */
  boolean saveOnBattery() {
    return store.getBoolean("saveOnBattery", true);
  }

  void setSaveOnBattery(boolean save) {
    store.edit().putBoolean("saveOnBattery", save).apply();
  }

  /**
   * How much of the top and the bottom of the screen the status bar and the navigation bar take, in pixels. The
   * settings screen measures them, and a redraw in the background uses what it measured.
   */
  void setBars(int top, int bottom) {
    store.edit().putInt("barTop", top).putInt("barBottom", bottom).apply();
  }

  /** The system, the craft, and the title bar kept clear of the phone's own bars. */
  private String common(boolean bar) {
    Scene scene = scene();
    Craft craft = craft(scene);
    int top = Math.round(store.getInt("barTop", Math.round(28 * density)) / density);
    int bottom = Math.round(store.getInt("barBottom", Math.round(24 * density)) / density);
    Camera camera = camera(scene);
    String eye = eye(scene);
    return "sound=0&scene=" + scene.id + (craft != null ? "&shot=" + craft.shot : "") + "&view=" + camera.view
        + (outside(camera) && eye != null ? "&eye=" + eye : "")
        + "&wall=1&scrim=1&probe=0&inset=" + top + ",0," + bottom + ",0"
        + "&ui=" + (bar && titleBar() ? "1" : "0");
  }

  /**
   * The page's address for framing the craft by hand: the home screen's picture, seen from outside, from where the
   * eye was last put or (`usual`) from the system's usual place.
   */
  String frameQuery(boolean usual) {
    String query = common(true).replace("&view=" + camera(scene()).view, "&view=chase");
    if (usual) query = query.replaceAll("&eye=[^&]*", "");
    return query + "&quality=medium&fadein=0";
  }

  /** The page's address, live: the frame rate and quality picked, or less while saving power. */
  String liveQuery(boolean saving) {
    boolean save = saving && saveOnBattery();
    int fps = save ? Math.min(fps(), Math.max(10, fps() / 2)) : fps();
    String quality = save && quality().equals("auto") ? "low" : quality();
    return common(true) + "&fps=" + fps + "&quality=" + quality;
  }

  /**
   * The page's address for a still: as fine as it draws, at the screen's full size, the sky baked at once, no
   * fade from black, and as fast as it can go until it settles. `bar` is whether this one carries the title bar.
   */
  String stillQuery(boolean bar) {
    return common(bar) + "&quality=high&scale=1&hdr=off&syncbake=1&fadein=0&fps=0";
  }
}
