package io.github.deepspacelive.android;

import android.app.Presentation;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.os.PowerManager;
import android.service.wallpaper.WallpaperService;
import android.util.Log;
import android.view.SurfaceHolder;
import android.view.ViewGroup;
import android.webkit.WebView;
import java.util.Arrays;
import java.util.List;

/**
 * The page as a live wallpaper, moving. A live wallpaper is handed a surface to draw on, and a web view can only
 * draw into a window: so each wallpaper makes a display of its own out of the surface, private to the app, and
 * puts the web view in a window on it (a Presentation). The page then draws straight onto the wallpaper, with
 * the GPU, as it does in a browser. (The still, drawn once, is the other way: see Still.)
 */
public final class Wallpaper extends WallpaperService {
  /** The choices the live picture is drawn from; a change to any of them draws it again. */
  private static final List<String> DRAWN_FROM = Arrays.asList("scene", "titleBar", "fps", "quality", "saveOnBattery", "barTop", "barBottom");

  @Override
  public Engine onCreateEngine() {
    return new Picture();
  }

  private final class Picture extends Engine implements SharedPreferences.OnSharedPreferenceChangeListener {
    private Choices choices;
    private VirtualDisplay display;
    private Presentation window;
    private WebView web;
    private boolean saving;
    private boolean shown;
    private int width, height;
    private final BroadcastReceiver power = new BroadcastReceiver() {
      @Override
      public void onReceive(Context context, Intent intent) {
        boolean now = powerSaving();
        if (now != saving) {
          saving = now;
          load();
        }
      }
    };

    @Override
    public void onCreate(SurfaceHolder holder) {
      super.onCreate(holder);
      choices = new Choices(Wallpaper.this);
      choices.store.registerOnSharedPreferenceChangeListener(this);
      saving = powerSaving();
      registerReceiver(power, new IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED));
    }

    @Override
    public void onSurfaceChanged(SurfaceHolder holder, int format, int w, int h) {
      super.onSurfaceChanged(holder, format, w, h);
      width = w;
      height = h;
      int dpi = getResources().getDisplayMetrics().densityDpi;
      if (display == null) {
        DisplayManager displays = getSystemService(DisplayManager.class);
        display = displays.createVirtualDisplay("DeepSpaceLive", w, h, dpi, holder.getSurface(), 0);
        open();
      } else {
        display.setSurface(holder.getSurface());
        display.resize(w, h, dpi);
      }
    }

    /** The window on the private display, and the web view in it. */
    private void open() {
      window = new Presentation(Wallpaper.this, display.getDisplay(), android.R.style.Theme_Material_NoActionBar_Fullscreen);
      window.getWindow().setBackgroundDrawable(new ColorDrawable(Color.BLACK));
      web = Page.view(window.getContext(), () -> {
        // Its page's process was stopped: start it again.
        close();
        if (display != null) open();
      });
      window.setContentView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
      window.show();
      load();
      if (!shown) web.onPause();
    }

    private void close() {
      if (window != null) window.dismiss();
      if (web != null) web.destroy();
      window = null;
      web = null;
    }

    private void load() {
      if (web == null) return;
      String query = choices.liveQuery(saving);
      Log.i(Page.TAG, (isPreview() ? "preview " : "") + width + "x" + height + " " + query);
      web.loadUrl(Page.url(query));
    }

    /**
     * Seen or not. Out of sight the web view is paused, and the page, hidden, stops drawing; its orbits go on by
     * the real clock, so that when it comes back into sight it shows the hour it is, as the website does.
     */
    @Override
    public void onVisibilityChanged(boolean visible) {
      shown = visible;
      if (web == null) return;
      if (visible) web.onResume();
      else web.onPause();
    }

    @Override
    public void onSurfaceDestroyed(SurfaceHolder holder) {
      if (display != null) display.setSurface(null);
      super.onSurfaceDestroyed(holder);
    }

    @Override
    public void onDestroy() {
      choices.store.unregisterOnSharedPreferenceChangeListener(this);
      unregisterReceiver(power);
      close();
      if (display != null) display.release();
      display = null;
      super.onDestroy();
    }

    @Override
    public void onSharedPreferenceChanged(SharedPreferences store, String key) {
      if (key != null && (DRAWN_FROM.contains(key) || key.startsWith("shot.") || key.startsWith("view.") || key.startsWith("eye."))) load();
    }

    private boolean powerSaving() {
      return getSystemService(PowerManager.class).isPowerSaveMode();
    }
  }
}
