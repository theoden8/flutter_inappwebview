import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// [WebSpace fork patch] What happened to a download WebKit keeps.
///
/// Every event names the download by the path the app's
/// `onDownloadStarting` answer gave it in `DownloadStartResponse.resultFilePath`.
sealed class WebKitDownloadEvent {
  const WebKitDownloadEvent({required this.path});

  final String path;
}

/// Bytes written so far; [bytesTotal] is null where the server sent no length.
final class WebKitDownloadProgress extends WebKitDownloadEvent {
  const WebKitDownloadProgress({
    required super.path,
    required this.bytesReceived,
    required this.bytesTotal,
  });

  final int bytesReceived;
  final int? bytesTotal;
}

/// The whole file is at [path].
final class WebKitDownloadFinished extends WebKitDownloadEvent {
  const WebKitDownloadFinished({required super.path});
}

/// The download ended without a file; [cancelled] when [WebKitDownloads.cancel]
/// or WebKit's own cancel ended it.
final class WebKitDownloadFailed extends WebKitDownloadEvent {
  const WebKitDownloadFailed({
    required super.path,
    required this.message,
    required this.cancelled,
  });

  final String message;
  final bool cancelled;
}

/// [WebSpace fork patch] The downloads WebKit keeps on iOS, macOS and Linux.
///
/// Where `onDownloadStarting` answers with a `DownloadStartResponse` naming a
/// `resultFilePath` (and no `CANCEL` action), WebKit writes the file there in
/// the webview's own data store or network session, so it carries the page's
/// own request, cookies and proxy. Anything else cancels it, as upstream does.
/// A download belongs to the plugin, not the webview: it outlives the webview
/// that started it.
///
/// Android's WebView has no download engine of its own, so it keeps none.
class WebKitDownloads {
  WebKitDownloads._();

  static final WebKitDownloads instance = WebKitDownloads._();

  static const MethodChannel _channel = MethodChannel(
    'com.pichillilorenzo/flutter_inappwebview_downloads',
  );

  /// Whether WebKit keeps downloads on this platform.
  static bool get isSupported =>
      !kIsWeb &&
      switch (defaultTargetPlatform) {
        TargetPlatform.iOS ||
        TargetPlatform.macOS ||
        TargetPlatform.linux => true,
        TargetPlatform.android ||
        TargetPlatform.fuchsia ||
        TargetPlatform.windows => false,
      };

  final StreamController<WebKitDownloadEvent> _events =
      StreamController<WebKitDownloadEvent>.broadcast();
  bool _listening = false;

  /// Every kept download's progress and end.
  Stream<WebKitDownloadEvent> get events {
    if (!_listening) {
      _listening = true;
      _channel.setMethodCallHandler(_receive);
    }
    return _events.stream;
  }

  /// Cancels the download being written to [path]; false when none is.
  Future<bool> cancel(String path) async =>
      await _channel.invokeMethod<bool>('cancel', {'path': path}) ?? false;

  Future<void> _receive(MethodCall call) async {
    final arguments = call.arguments;
    if (arguments is! Map) return;
    final path = arguments['path'];
    if (path is! String) return;
    final event = switch (call.method) {
      'onProgress' => switch ((
        arguments['bytesReceived'],
        arguments['bytesTotal'],
      )) {
        (int received, int? total) => WebKitDownloadProgress(
          path: path,
          bytesReceived: received,
          bytesTotal: total,
        ),
        _ => null,
      },
      'onFinished' => WebKitDownloadFinished(path: path),
      'onFailed' => WebKitDownloadFailed(
        path: path,
        message: switch (arguments['message']) {
          String message => message,
          _ => '',
        },
        cancelled: arguments['cancelled'] == true,
      ),
      _ => null,
    };
    if (event != null) _events.add(event);
  }
}
