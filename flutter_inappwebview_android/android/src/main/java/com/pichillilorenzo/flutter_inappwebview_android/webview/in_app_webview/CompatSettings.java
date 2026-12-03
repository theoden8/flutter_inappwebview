package com.pichillilorenzo.flutter_inappwebview_android.webview.in_app_webview;

import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

/**
 * [WebSpace fork patch] The one way the plugin calls {@code WebSettingsCompat}.
 *
 * <p>Every {@code WebSettingsCompat} call converts the platform {@code WebSettings}
 * through androidx's {@code WebkitToCompatConverter}, and a vendor WebView whose
 * settings object is an {@code android.webkit.WebSettingsWrapper} refuses that
 * cast with a {@code ClassCastException} (upstream #2397, #2893). The cast fails
 * the same way for every call on that WebView, so one unguarded call crashed the
 * app at the WebView's creation, whatever settings the app asked for. Here a
 * refused call leaves the platform's default in place and is logged once.
 *
 * <p>Main thread only, as every {@code WebSettings} call is.
 */
final class CompatSettings {
  private static final String LOG_TAG = "CompatSettings";
  private static boolean reported = false;

  interface Call {
    void run();
  }

  interface Read<T> {
    T get();
  }

  private CompatSettings() {}

  static void run(@NonNull Call call) {
    try {
      call.run();
    } catch (ClassCastException e) {
      refused(e);
    }
  }

  @Nullable
  static <T> T get(@NonNull Read<T> read) {
    try {
      return read.get();
    } catch (ClassCastException e) {
      refused(e);
      return null;
    }
  }

  private static void refused(ClassCastException e) {
    if (!reported) {
      reported = true;
      Log.w(LOG_TAG, "this WebView refuses WebSettingsCompat; its settings keep the platform defaults", e);
    }
  }
}
