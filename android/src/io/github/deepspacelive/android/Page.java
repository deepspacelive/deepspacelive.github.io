package io.github.deepspacelive.android;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;

/**
 * The page, in a web view: served from the app's own files under an https address, so that it is a page from a
 * server and not a file, and nothing else let in.
 */
final class Page {
  static final String TAG = "DeepSpaceLive";
  private static final String ORIGIN = "https://appassets.androidplatform.net/";

  private Page() {}

  static String url(String query) {
    return ORIGIN + "web/index.html?" + query;
  }

  /**
   * A web view for the page, in a window's context. `gone` runs if the page's process is stopped (by the system,
   * to free memory, or a crash), after which the view is no use.
   */
  static WebView view(Context context, Runnable gone) {
    // A build made to be tried can have its page looked into from a desktop browser (chrome://inspect).
    if ((context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
    WebView web = new WebView(context);
    web.setBackgroundColor(Color.BLACK);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onConsoleMessage(ConsoleMessage m) {
        Log.d(TAG, m.messageLevel() + ": " + m.message());
        return true;
      }
    });
    web.setWebViewClient(new WebViewClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String url = request.getUrl().toString();
        if (!url.startsWith(ORIGIN)) return new WebResourceResponse("text/plain", "utf-8", 404, "Not here", null, null);
        String path = request.getUrl().getPath();
        if (path == null || path.contains("..")) return new WebResourceResponse("text/plain", "utf-8", 404, "Not here", null, null);
        try {
          return new WebResourceResponse(type(path), "utf-8", context.getAssets().open(path.substring(1)));
        } catch (IOException e) {
          return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null);
        }
      }

      @Override
      public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        Log.w(TAG, "page process gone; crashed: " + detail.didCrash());
        gone.run();
        return true;
      }
    });
    return web;
  }

  private static String type(String path) {
    if (path.endsWith(".html")) return "text/html";
    if (path.endsWith(".js")) return "text/javascript";
    if (path.endsWith(".css")) return "text/css";
    if (path.endsWith(".png")) return "image/png";
    if (path.endsWith(".woff2")) return "font/woff2";
    return "application/octet-stream";
  }
}
