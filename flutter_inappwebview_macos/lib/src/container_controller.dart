import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview_platform_interface/flutter_inappwebview_platform_interface.dart';

/// Object specifying creation parameters for creating a [MacOSContainerController].
@immutable
class MacOSContainerControllerCreationParams
    extends PlatformContainerControllerCreationParams {
  /// Creates a new [MacOSContainerControllerCreationParams] instance.
  const MacOSContainerControllerCreationParams(
    // ignore: avoid_unused_constructor_parameters
    PlatformContainerControllerCreationParams params,
  ) : super();

  /// Creates a [MacOSContainerControllerCreationParams] instance based on [PlatformContainerControllerCreationParams].
  factory MacOSContainerControllerCreationParams.fromPlatformContainerControllerCreationParams(
    PlatformContainerControllerCreationParams params,
  ) {
    return MacOSContainerControllerCreationParams(params);
  }
}

///{@macro flutter_inappwebview_platform_interface.PlatformContainerController}
class MacOSContainerController extends PlatformContainerController
    with ChannelController {
  /// Creates a new [MacOSContainerController].
  MacOSContainerController(PlatformContainerControllerCreationParams params)
    : super.implementation(
        params is MacOSContainerControllerCreationParams
            ? params
            : MacOSContainerControllerCreationParams.fromPlatformContainerControllerCreationParams(
                params,
              ),
      ) {
    channel = const MethodChannel(
      'com.pichillilorenzo/flutter_inappwebview_containercontroller',
    );
    handler = handleMethod;
    initMethodCallHandler();
  }

  static MacOSContainerController? _instance;

  ///Gets the [MacOSContainerController] shared instance.
  static MacOSContainerController instance() {
    return (_instance != null) ? _instance! : _init();
  }

  static MacOSContainerController _init() {
    _instance = MacOSContainerController(
      MacOSContainerControllerCreationParams(
        const PlatformContainerControllerCreationParams(),
      ),
    );
    return _instance!;
  }

  static final MacOSContainerController _staticValue = MacOSContainerController(
    MacOSContainerControllerCreationParams(
      const PlatformContainerControllerCreationParams(),
    ),
  );

  /// Provide static access.
  factory MacOSContainerController.static() {
    return _staticValue;
  }

  // Static: [instance] and [static] each install a handler on the one
  // channel, and the later one receives every call.
  static final StreamController<WebExtensionProblem> _webExtensionProblems =
      StreamController.broadcast();
  static Future<bool> Function(WebExtensionTabRequest request)?
  _webExtensionTabHandler;

  Future<dynamic> _handleMethod(MethodCall call) async {
    switch (call.method) {
      case 'onWebExtensionProblem':
        final problem = WebExtensionProblem.fromMap(
          (call.arguments as Map?)?.cast<String, dynamic>(),
        );
        if (problem != null) {
          _webExtensionProblems.add(problem);
        }
      case 'onWebExtensionTabRequest':
        final request = WebExtensionTabRequest.fromMap(
          (call.arguments as Map?)?.cast<String, dynamic>(),
        );
        final handler = _webExtensionTabHandler;
        if (request == null || handler == null) return false;
        return handler(request);
    }
  }

  @override
  Stream<WebExtensionProblem> get webExtensionProblems =>
      _webExtensionProblems.stream;

  @override
  void setWebExtensionTabHandler(
    Future<bool> Function(WebExtensionTabRequest request)? handler,
  ) {
    _webExtensionTabHandler = handler;
  }

  @override
  Future<List<String>> getAllContainerNames() async {
    final names = await channel?.invokeMethod<List>('getAllContainerNames');
    return names?.cast<String>() ?? const <String>[];
  }

  @override
  Future<bool> hasContainer(String containerId) async {
    final ok = await channel?.invokeMethod<bool>('hasContainer', {
      'containerId': containerId,
    });
    return ok ?? false;
  }

  @override
  Future<bool> deleteContainer(String containerId) async {
    final ok = await channel?.invokeMethod<bool>('deleteContainer', {
      'containerId': containerId,
    });
    return ok ?? false;
  }

  @override
  Future<bool> clearContainerData(String containerId) async {
    final ok = await channel?.invokeMethod<bool>('clearContainerData', {
      'containerId': containerId,
    });
    return ok ?? false;
  }

  @override
  Future<bool> openWebExtensionPage({
    required String containerId,
    required WebExtensionAttach attach,
    required String extensionId,
    required WebExtensionPage page,
    required ProxySettings? proxySettings,
  }) async {
    final shown = await channel?.invokeMethod<bool>('openWebExtensionPage', {
      'containerId': containerId,
      'attach': attach.toMap(),
      'extensionId': extensionId,
      'page': page.toNativeValue(),
      'proxySettings': proxySettings?.toMap(),
    });
    return shown ?? false;
  }

  @override
  Future<void> removeWebExtensionData({
    required String extensionId,
    required List<String> containerIds,
  }) async {
    await channel?.invokeMethod<bool>('removeWebExtensionData', {
      'extensionId': extensionId,
      'containerIds': containerIds,
    });
  }

  @override
  Future<void> releaseWebExtensions({required String containerId}) async {
    await channel?.invokeMethod<bool>('releaseWebExtensions', {
      'containerId': containerId,
    });
  }

  @override
  Future<WebExtensionReport?> inspectWebExtension(String path) async {
    final report = await channel?.invokeMethod<Map<dynamic, dynamic>>(
      'inspectWebExtension',
      {'path': path},
    );
    return WebExtensionReport.fromMap(report?.cast<String, dynamic>());
  }

  @override
  void dispose() {
    // empty
  }
}

extension InternalContainerController on MacOSContainerController {
  get handleMethod => _handleMethod;
}
