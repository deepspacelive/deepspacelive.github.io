package io.github.deepspacelive.android;

import android.app.WallpaperManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/**
 * Draws the stills the choices call for and sets them as the wallpaper: the home screen's with the title bar, if
 * it is shown, and the lock screen's without, where the lock screen's own clock would cover it.
 */
final class Painter {
  interface Done {
    void done(boolean ok);
  }

  /**
   * The page's title bar and an instrument's colour key under it, put away for the lock screen's still, where
   * the clock stands. (By style, which the page's own showing and hiding of them leaves alone.)
   */
  private static final String BARE = "for (const id of ['brand', 'scale']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }";

  private final Context context;
  private final Still still;

  private Painter(Context context) {
    // The app's, not a screen's: the drawing goes on if the screen that asked for it is closed.
    this.context = context.getApplicationContext();
    this.still = new Still(this.context);
  }

  /** The newest home screen still, small, for the settings screen to show. */
  static File preview(Context context) {
    return new File(context.getFilesDir(), "preview.jpg");
  }

  static Painter paint(Context context, Done done) {
    Painter p = new Painter(context);
    p.start(done);
    return p;
  }

  void cancel() {
    still.cancel();
  }

  private void start(Done done) {
    Choices choices = new Choices(context);
    boolean lock = choices.lockScreen();
    boolean apart = lock && choices.titleBar();
    still.draw(choices.stillQuery(true), apart ? new String[] {BARE} : new String[0], stills -> {
      if (stills == null) {
        done.done(false);
        return;
      }
      Handler main = new Handler(Looper.getMainLooper());
      // Setting a wallpaper writes it out, which takes a moment: not on the main thread.
      new Thread(() -> {
        boolean ok = set(stills[0], stills.length > 1 ? stills[1] : null, lock);
        if (ok) choices.setDrawnAt(System.currentTimeMillis());
        for (Bitmap b : stills) b.recycle();
        main.post(() -> done.done(ok));
      }, "DeepSpaceLive set").start();
    });
  }

  private boolean set(Bitmap home, Bitmap lockStill, boolean lock) {
    WallpaperManager wallpapers = WallpaperManager.getInstance(context);
    // The whole still, as drawn for this screen: without it the system crops some away to leave room to slide
    // the picture between home screen pages, which cut off the title bar.
    Rect all = new Rect(0, 0, home.getWidth(), home.getHeight());
    try {
      if (lockStill != null) {
        wallpapers.setBitmap(home, all, true, WallpaperManager.FLAG_SYSTEM);
        wallpapers.setBitmap(lockStill, all, true, WallpaperManager.FLAG_LOCK);
      } else {
        wallpapers.setBitmap(home, all, true, WallpaperManager.FLAG_SYSTEM | (lock ? WallpaperManager.FLAG_LOCK : 0));
      }
      Bitmap small = Bitmap.createScaledBitmap(home, home.getWidth() / 3, home.getHeight() / 3, true);
      try (FileOutputStream out = new FileOutputStream(preview(context))) {
        small.compress(Bitmap.CompressFormat.JPEG, 88, out);
      }
      small.recycle();
      return true;
    } catch (IOException | RuntimeException e) {
      Log.w(Page.TAG, "could not set the wallpaper", e);
      return false;
    }
  }
}
