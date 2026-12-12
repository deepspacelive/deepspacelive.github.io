package io.github.deepspacelive.android;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Framing the craft seen from outside, for the wallpaper: the home screen's picture over the whole screen, moving,
 * with the hand on it. One finger takes the eye round the craft, two bring it nearer or further; the page says
 * where the eye stands, and "Use this view" keeps that for the system picked.
 */
public final class Frame extends Activity {
  private Choices choices;
  private Choices.Scene scene;
  private WebView web;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    choices = new Choices(this);
    scene = choices.scene();
    // The page runs under the status bar and the navigation bar, as it does on the wallpaper.
    Window window = getWindow();
    window.getDecorView().setSystemUiVisibility(
        View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    window.setStatusBarColor(Color.TRANSPARENT);
    window.setNavigationBarColor(Color.TRANSPARENT);

    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(Color.BLACK);
    web = Page.view(this, this::finish);
    root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    // Along the bottom, over the picture where the dock and the apps would be: what to do, and the buttons.
    LinearLayout bar = new LinearLayout(this);
    bar.setOrientation(LinearLayout.VERTICAL);
    GradientDrawable glass = new GradientDrawable();
    glass.setColor(Color.argb(214, 11, 12, 14));
    glass.setCornerRadius(dp(10));
    glass.setStroke(dp(1), Settings.LINE);
    bar.setBackground(glass);
    int pad = dp(16);
    bar.setPadding(pad, dp(14), pad, dp(12));
    TextView hint = new TextView(this);
    hint.setText("Drag to go round the craft. Pinch to come nearer or go further off.");
    hint.setTextColor(Settings.FG);
    hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
    hint.setLineSpacing(0, 1.3f);
    bar.addView(hint);
    LinearLayout row = new LinearLayout(this);
    row.setOrientation(LinearLayout.HORIZONTAL);
    row.setGravity(Gravity.CENTER_VERTICAL);
    row.setPadding(0, dp(10), 0, 0);
    row.addView(plain("Usual view", v -> web.loadUrl(Page.url(choices.frameQuery(true)))));
    row.addView(plain("Cancel", v -> finish()));
    View gap = new View(this);
    row.addView(gap, new LinearLayout.LayoutParams(0, 1, 1f));
    Button use = plain("Use this view", v -> use());
    GradientDrawable edge = new GradientDrawable();
    edge.setCornerRadius(dp(3));
    edge.setStroke(dp(1), Settings.ACCENT);
    use.setBackground(edge);
    use.setTextColor(Settings.ACCENT);
    row.addView(use);
    bar.addView(row);
    FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
    root.addView(bar, at);
    // Clear of the gesture bar.
    root.setOnApplyWindowInsetsListener((v, insets) -> {
      at.setMargins(dp(12), 0, dp(12), insets.getSystemWindowInsetBottom() + dp(12));
      bar.setLayoutParams(at);
      return insets;
    });
    setContentView(root);
    web.loadUrl(Page.url(choices.frameQuery(false)));
  }

  /**
   * Keeps where the eye stands now, as the page says it, for this system's wallpaper; or, where that is the
   * system's usual place, keeps nothing, so that the wallpaper goes on from the usual place.
   */
  private void use() {
    String read = "(d => (d.eye || '') + ' ' + (d.eyeHome || ''))(document.documentElement.dataset)";
    web.evaluateJavascript(read, value -> {
      String[] said = (value == null ? "" : value.replace("\"", "")).split(" ", -1);
      String eye = said[0];
      boolean usual = said.length > 1 && eye.equals(said[1]);
      if (usual) choices.setEye(scene, null);
      else if (eye.matches("-?[0-9.]+,-?[0-9.]+,[0-9.]+")) choices.setEye(scene, eye);
      finish();
    });
  }

  private Button plain(String label, View.OnClickListener click) {
    Button b = new Button(this);
    b.setAllCaps(true);
    b.setLetterSpacing(0.17f);
    b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
    b.setTextColor(Settings.DIM);
    b.setText(label);
    b.setBackground(null);
    b.setStateListAnimator(null);
    b.setMinHeight(dp(44));
    b.setPadding(dp(12), 0, dp(12), 0);
    b.setOnClickListener(click);
    return b;
  }

  @Override
  protected void onResume() {
    super.onResume();
    web.onResume();
  }

  @Override
  protected void onPause() {
    web.onPause();
    super.onPause();
  }

  @Override
  protected void onDestroy() {
    web.destroy();
    super.onDestroy();
  }

  private int dp(int v) {
    return Math.round(v * getResources().getDisplayMetrics().density);
  }
}
