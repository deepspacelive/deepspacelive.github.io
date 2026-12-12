package io.github.deepspacelive.android;

import android.app.Presentation;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.graphics.drawable.ColorDrawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.Display;
import android.view.ViewGroup;
import android.webkit.WebView;

/**
 * Draws stills of the page out of sight, at the screen's full size. The page is put in a window on a display of
 * the app's own whose pictures go to an image reader instead of a screen; once the page says its picture has
 * settled, the newest frame is kept. Then the page is put away and nothing more runs.
 */
final class Still {
  interface Done {
    /** The stills, the first as the page drew it and one more after each of `then`; null if it failed. */
    void done(Bitmap[] stills);
  }

  /** How long the page is given to settle: a slow phone bakes the sky and fades in within this. */
  private static final long PATIENCE_MS = 120_000;

  private final Context context;
  private final Handler main = new Handler(Looper.getMainLooper());
  private ImageReader reader;
  private VirtualDisplay display;
  private Presentation window;
  private WebView web;
  private Image newest;
  /** How many frames have come from the page so far. */
  private int arrived;
  private Done done;
  private String[] then;
  private Bitmap[] stills;
  private int taken;
  private long started;
  private boolean finished;

  Still(Context context) {
    this.context = context;
  }

  /** The screen's size, upright: a wallpaper is drawn for the phone as it is mostly held. */
  static Point size(Context context) {
    Display screen = context.getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY);
    Point p = new Point();
    screen.getRealSize(p);
    return new Point(Math.min(p.x, p.y), Math.max(p.x, p.y));
  }

  /**
   * Starts drawing. `then` are scripts run on the settled page one after the other, each followed by another
   * still: the same moment with something changed, such as the title bar taken away.
   */
  void draw(String query, String[] then, Done done) {
    this.done = done;
    this.then = then;
    this.stills = new Bitmap[1 + then.length];
    Point size = size(context);
    int dpi = context.getResources().getDisplayMetrics().densityDpi;
    reader = ImageReader.newInstance(size.x, size.y, PixelFormat.RGBA_8888, 3);
    // Keep only the newest frame, so that frames keep coming and the one kept is current.
    reader.setOnImageAvailableListener(r -> {
      Image image = r.acquireLatestImage();
      if (image == null) return;
      if (newest != null) newest.close();
      newest = image;
      arrived++;
    }, main);
    display = context.getSystemService(DisplayManager.class)
        .createVirtualDisplay("DeepSpaceLive still", size.x, size.y, dpi, reader.getSurface(), 0);
    window = new Presentation(context, display.getDisplay(), android.R.style.Theme_Material_NoActionBar_Fullscreen);
    window.getWindow().setBackgroundDrawable(new ColorDrawable(Color.BLACK));
    web = Page.view(window.getContext(), () -> finish(false));
    window.setContentView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    window.show();
    Log.i(Page.TAG, "still " + size.x + "x" + size.y + " " + query);
    web.loadUrl(Page.url(query));
    started = SystemClock.uptimeMillis();
    main.postDelayed(this::poll, 1000);
  }

  /** Stops, without a picture. */
  void cancel() {
    done = null;
    finish(false);
  }

  private void poll() {
    if (finished) return;
    if (SystemClock.uptimeMillis() - started > PATIENCE_MS) {
      Log.w(Page.TAG, "still: the page did not settle");
      finish(false);
      return;
    }
    web.evaluateJavascript("document.documentElement.dataset.settled || ''", value -> {
      if ("\"1\"".equals(value)) afterFrames(2, this::take);
      else main.postDelayed(this::poll, 300);
    });
  }

  /**
   * Runs `next` once so many more frames have come from the page: a frame drawn before now can be the one kept
   * otherwise, and on a slow phone a frame takes a while.
   */
  private void afterFrames(int frames, Runnable next) {
    int wanted = arrived + frames;
    Runnable wait = new Runnable() {
      @Override
      public void run() {
        if (finished) return;
        if (SystemClock.uptimeMillis() - started > PATIENCE_MS) {
          Log.w(Page.TAG, "still: the page stopped drawing");
          finish(false);
        } else if (arrived >= wanted) {
          next.run();
        } else {
          main.postDelayed(this, 100);
        }
      }
    };
    main.postDelayed(wait, 100);
  }

  private void take() {
    if (finished) return;
    try {
      stills[taken] = bitmap(newest);
    } catch (RuntimeException e) {
      Log.w(Page.TAG, "still: could not read the picture", e);
      finish(false);
      return;
    }
    if (taken < then.length) {
      web.evaluateJavascript(then[taken++], null);
      // A few frames for the change to reach the picture.
      afterFrames(3, this::take);
      return;
    }
    Log.i(Page.TAG, "still: settled after " + (SystemClock.uptimeMillis() - started) + " ms");
    finish(true);
  }

  private static Bitmap bitmap(Image image) {
    Image.Plane plane = image.getPlanes()[0];
    int w = image.getWidth();
    int h = image.getHeight();
    // Rows can be padded past the picture's width.
    int stride = plane.getRowStride() / plane.getPixelStride();
    Bitmap padded = Bitmap.createBitmap(stride, h, Bitmap.Config.ARGB_8888);
    // From the start of the pixels, whatever has read them before.
    padded.copyPixelsFromBuffer(plane.getBuffer().duplicate().rewind());
    if (stride == w) return padded;
    Bitmap picture = Bitmap.createBitmap(padded, 0, 0, w, h);
    padded.recycle();
    return picture;
  }

  private void finish(boolean ok) {
    if (finished) return;
    finished = true;
    main.removeCallbacksAndMessages(null);
    if (window != null) window.dismiss();
    if (web != null) web.destroy();
    if (newest != null) newest.close();
    if (display != null) display.release();
    if (reader != null) reader.close();
    window = null;
    web = null;
    newest = null;
    Done d = done;
    done = null;
    if (d != null) d.done(ok ? stills : null);
  }
}
