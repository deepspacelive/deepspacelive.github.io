package io.github.deepspacelive.android;

import android.app.Activity;
import android.app.WallpaperInfo;
import android.app.WallpaperManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.format.DateUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.File;

/**
 * The app's one screen, opened from the launcher or from the wallpaper picker's settings: the last still, still
 * or live, which system and craft, the title bar, how often a still is drawn again or how a live one is drawn,
 * and the button that sets the wallpaper. It wears the website's colours: dark glass, light text, small tracked
 * labels, the amber accent.
 */
public final class Settings extends Activity {
  static final int FG = Color.argb(219, 236, 231, 222);
  static final int DIM = Color.argb(107, 236, 231, 222);
  static final int LINE = Color.argb(33, 236, 231, 222);
  static final int ACCENT = Color.rgb(237, 168, 107);
  static final int GROUND = Color.rgb(11, 12, 14);

  private Choices choices;
  private LinearLayout column;
  private Button set;
  private TextView note;
  /** The still being drawn, if one is. */
  private Painter painting;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    choices = new Choices(this);
    getWindow().setStatusBarColor(GROUND);
    getWindow().setNavigationBarColor(GROUND);
    ScrollView scroll = new ScrollView(this);
    scroll.setBackgroundColor(GROUND);
    column = new LinearLayout(this);
    column.setOrientation(LinearLayout.VERTICAL);
    int pad = dp(24);
    column.setPadding(pad, pad, pad, pad);
    scroll.addView(column);
    // Clear of the status bar and the gesture bar, which the screen now runs under.
    // (The older calls, which every version since the oldest this runs on still answers.)
    scroll.setOnApplyWindowInsetsListener((v, insets) -> {
      v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
      return insets.consumeSystemWindowInsets();
    });
    setContentView(scroll);
    build();
  }

  @Override
  public void onAttachedToWindow() {
    super.onAttachedToWindow();
    // How tall the status bar and the navigation bar are, for the title bar to keep clear of: measured here,
    // where there is a screen to measure, and kept for the redraws in the background.
    WindowInsets bars = getWindow().getDecorView().getRootWindowInsets();
    if (bars != null) choices.setBars(bars.getStableInsetTop(), bars.getStableInsetBottom());
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (painting == null) build();
  }

  /** Lays the screen out again from the choices: what is offered follows what is picked. */
  private void build() {
    column.removeAllViews();
    TextView name = text("DEEPSPACELIVE", 15, FG);
    name.setLetterSpacing(0.34f);
    name.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
    column.addView(name);
    TextView lead = text("The page as your wallpaper: a black hole, a pulsar or a ring round a star, seen from the craft watching them, on the real clock.", 14, DIM);
    lead.setPadding(0, dp(10), 0, dp(4));
    column.addView(lead);
    boolean live = choices.live();
    if (!live) preview();

    section("Wallpaper");
    RadioGroup kinds = group();
    option(kinds, "Still: drawn once, then nothing runs", !live).setOnClickListener(v -> pickKind(false));
    option(kinds, "Live: moving, drawn while it is in sight", live).setOnClickListener(v -> pickKind(true));

    Choices.Scene scene = choices.scene();
    section("System");
    RadioGroup systems = group();
    for (Choices.Scene s : Choices.SCENES) {
      option(systems, s.label, s == scene).setOnClickListener(v -> {
        choices.setScene(s);
        build();
      });
    }
    Choices.Craft craft = choices.craft(scene);
    if (scene.craft.length > 1) {
      section("Craft");
      RadioGroup crafts = group();
      for (Choices.Craft c : scene.craft) {
        option(crafts, c.label, c == craft).setOnClickListener(v -> choices.setCraft(scene, c));
      }
    }
    section("Camera");
    RadioGroup cameras = group();
    Choices.Camera camera = choices.camera(scene);
    for (Choices.Camera c : scene.cameras) {
      option(cameras, c.label, c == camera).setOnClickListener(v -> {
        choices.setCamera(scene, c);
        build();
      });
    }
    note("The first is the picture as an eye would see it. The instruments show what the eye cannot, in false colour, with their key under the title bar. Chase steps outside the craft to show it against the sky.");
    if (Choices.outside(camera)) {
      boolean own = choices.eye(scene) != null;
      Button frame = outlined(own ? "Frame the craft again" : "Frame the craft");
      LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(44));
      at.topMargin = dp(12);
      column.addView(frame, at);
      frame.setOnClickListener(v -> startActivity(new Intent(this, Frame.class)));
      note(own ? "From where you put the eye. Frame it again to move it, or to go back to the usual view." : "From the system's usual place. Frame it to choose your own: go round the craft, nearer or further.");
    }
    section("Title bar");
    check("Along the top, under the status bar: the system and the craft", choices.titleBar(), choices::setTitleBar);

    if (live) {
      section("Frame rate");
      RadioGroup rates = group();
      for (int fps : Choices.FRAME_RATES) {
        option(rates, fps + " fps", fps == choices.fps()).setOnClickListener(v -> choices.setFps(fps));
      }
      section("Quality");
      RadioGroup qualities = group();
      for (String[] q : Choices.QUALITIES) {
        option(qualities, q[1], q[0].equals(choices.quality())).setOnClickListener(v -> choices.setQuality(q[0]));
      }
      section("Battery");
      check("Save power in Battery Saver: half the frames, and Low on Auto", choices.saveOnBattery(), choices::setSaveOnBattery);
    } else {
      section("Drawn again");
      RadioGroup redraws = group();
      for (int hours : Choices.REDRAWS) {
        String label = hours == 0 ? "Only when you set it" : hours == 24 ? "Every day" : "Every " + hours + " hours";
        option(redraws, label, hours == choices.redraw()).setOnClickListener(v -> {
          choices.setRedraw(hours);
          Refresh.schedule(this);
          build();
        });
      }
      section("Lock screen");
      check("The lock screen too, without the title bar", choices.lockScreen(), choices::setLockScreen);
    }

    set = outlined(live && isLive() ? "Shown as your wallpaper" : "Set as wallpaper");
    LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48));
    at.topMargin = dp(28);
    column.addView(set, at);
    set.setOnClickListener(v -> {
      if (choices.live()) pick();
      else paint();
    });
    note = text(live ? "Changes here show on the wallpaper at once." : "Drawing takes a few seconds, out of sight. Changes here show when it is next drawn.", 12, DIM);
    note.setGravity(Gravity.CENTER);
    note.setPadding(0, dp(12), 0, 0);
    column.addView(note);
  }

  /** The last still, as on the home screen, and when it was drawn. */
  private void preview() {
    File file = Painter.preview(this);
    Bitmap picture = file.exists() ? BitmapFactory.decodeFile(file.getPath()) : null;
    if (picture == null) return;
    ImageView image = new ImageView(this);
    image.setImageBitmap(picture);
    image.setScaleType(ImageView.ScaleType.FIT_CENTER);
    image.setAdjustViewBounds(true);
    GradientDrawable frame = new GradientDrawable();
    frame.setCornerRadius(dp(10));
    frame.setStroke(dp(1), LINE);
    image.setBackground(frame);
    image.setClipToOutline(true);
    LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(320));
    at.gravity = Gravity.CENTER_HORIZONTAL;
    at.topMargin = dp(18);
    column.addView(image, at);
    long drawn = choices.drawnAt();
    long ago = System.currentTimeMillis() - drawn;
    String when = drawn == 0 ? "" : ago < DateUtils.MINUTE_IN_MILLIS ? "just now" : DateUtils.getRelativeTimeSpanString(drawn, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS).toString();
    int hours = choices.redraw();
    String next = hours == 0 ? "drawn again when you set it" : hours == 24 ? "drawn again each day" : "drawn again every " + hours + " hours";
    TextView caption = text((when.isEmpty() ? "" : "Drawn " + when.toLowerCase() + ", ") + next, 12, DIM);
    caption.setGravity(Gravity.CENTER);
    caption.setPadding(0, dp(8), 0, 0);
    column.addView(caption);
  }

  private void pickKind(boolean live) {
    choices.setLive(live);
    Refresh.schedule(this);
    build();
  }

  /** Draws the still and sets it, saying so on the button meanwhile. */
  private void paint() {
    if (painting != null) return;
    set.setEnabled(false);
    set.setText("Drawing the picture…");
    painting = Painter.paint(this, ok -> {
      painting = null;
      Refresh.schedule(this);
      if (isDestroyed()) return;
      build();
      set.setText(ok ? "Set as your wallpaper" : "Set as wallpaper");
      if (!ok) note.setText("It could not be drawn this time. Try again, or choose Live.");
    });
  }

  /** Opens the system's own screen for setting the live wallpaper, where it can be seen first. */
  private void pick() {
    Intent intent = new Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
        .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, new ComponentName(this, Wallpaper.class));
    try {
      startActivity(intent);
    } catch (ActivityNotFoundException e) {
      startActivity(new Intent(WallpaperManager.ACTION_LIVE_WALLPAPER_CHOOSER));
    }
  }

  private boolean isLive() {
    WallpaperInfo info = WallpaperManager.getInstance(this).getWallpaperInfo();
    return info != null && info.getPackageName().equals(getPackageName());
  }

  private void section(String title) {
    TextView label = text(title.toUpperCase(), 10, DIM);
    label.setLetterSpacing(0.17f);
    label.setTypeface(Typeface.MONOSPACE);
    label.setPadding(0, dp(22), 0, dp(8));
    column.addView(label);
    View rule = new View(this);
    rule.setBackgroundColor(LINE);
    column.addView(rule, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1)));
  }

  /** A line of explanation under a choice. */
  private void note(String s) {
    TextView t = text(s, 12, DIM);
    t.setPadding(0, dp(4), 0, 0);
    column.addView(t);
  }

  /** A button in the website's manner: small tracked capitals in amber, in a thin amber outline. */
  private Button outlined(String label) {
    Button b = new Button(this);
    b.setAllCaps(true);
    b.setLetterSpacing(0.17f);
    b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
    b.setTextColor(ACCENT);
    b.setText(label);
    GradientDrawable edge = new GradientDrawable();
    edge.setCornerRadius(dp(3));
    edge.setStroke(dp(1), ACCENT);
    b.setBackground(edge);
    b.setStateListAnimator(null);
    return b;
  }

  private interface Toggle {
    void set(boolean on);
  }

  private void check(String label, boolean on, Toggle toggle) {
    CheckBox box = new CheckBox(this);
    box.setText(label);
    box.setTextColor(FG);
    box.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
    box.setButtonTintList(ColorStateList.valueOf(ACCENT));
    box.setMinHeight(dp(44));
    box.setChecked(on);
    box.setOnCheckedChangeListener((v, now) -> toggle.set(now));
    column.addView(box);
  }

  private RadioGroup group() {
    RadioGroup g = new RadioGroup(this);
    column.addView(g);
    return g;
  }

  private RadioButton option(RadioGroup group, String label, boolean checked) {
    RadioButton b = new RadioButton(this);
    b.setId(View.generateViewId());
    b.setText(label);
    b.setTextColor(FG);
    b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
    b.setButtonTintList(ColorStateList.valueOf(ACCENT));
    b.setMinHeight(dp(44));
    group.addView(b);
    if (checked) group.check(b.getId());
    return b;
  }

  private TextView text(String s, int sp, int color) {
    TextView t = new TextView(this);
    t.setText(s);
    t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
    t.setTextColor(color);
    t.setLineSpacing(0, 1.35f);
    return t;
  }

  private int dp(int v) {
    return Math.round(v * getResources().getDisplayMetrics().density);
  }
}
