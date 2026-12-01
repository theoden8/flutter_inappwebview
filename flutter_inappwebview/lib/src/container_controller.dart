import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_inappwebview_platform_interface/flutter_inappwebview_platform_interface.dart';

///{@macro flutter_inappwebview_platform_interface.PlatformContainerController}
///
///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.supported_platforms}
class ContainerController {
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController}
  ContainerController()
    : this.fromPlatformCreationParams(
        const PlatformContainerControllerCreationParams(),
      );

  /// Constructs a [ContainerController] from creation params for a specific
  /// platform.
  ContainerController.fromPlatformCreationParams(
    PlatformContainerControllerCreationParams params,
  ) : this.fromPlatform(PlatformContainerController(params));

  /// Constructs a [ContainerController] from a specific platform
  /// implementation.
  ContainerController.fromPlatform(this.platform);

  /// Implementation of [PlatformContainerController] for the current platform.
  final PlatformContainerController platform;

  static ContainerController? _instance;

  ///Gets the [ContainerController] shared instance.
  static ContainerController instance() {
    return _instance ??= ContainerController();
  }

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.getAllContainerNames}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.getAllContainerNames.supported_platforms}
  Future<List<String>> getAllContainerNames() =>
      platform.getAllContainerNames();

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.hasContainer}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.hasContainer.supported_platforms}
  Future<bool> hasContainer(String containerId) =>
      platform.hasContainer(containerId);

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.deleteContainer}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.deleteContainer.supported_platforms}
  Future<bool> deleteContainer(String containerId) =>
      platform.deleteContainer(containerId);

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.clearContainerData}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.clearContainerData.supported_platforms}
  Future<bool> clearContainerData(String containerId) =>
      platform.clearContainerData(containerId);

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.openWebExtensionPage}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.openWebExtensionPage.supported_platforms}
  Future<bool> openWebExtensionPage({
    required String containerId,
    required WebExtensionAttach attach,
    required String extensionId,
    required WebExtensionPage page,
    required ProxySettings? proxySettings,
  }) => platform.openWebExtensionPage(
    containerId: containerId,
    attach: attach,
    extensionId: extensionId,
    page: page,
    proxySettings: proxySettings,
  );

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.removeWebExtensionData}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.removeWebExtensionData.supported_platforms}
  Future<void> removeWebExtensionData({
    required String extensionId,
    required List<String> containerIds,
  }) => platform.removeWebExtensionData(
    extensionId: extensionId,
    containerIds: containerIds,
  );

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.releaseWebExtensions}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.releaseWebExtensions.supported_platforms}
  Future<void> releaseWebExtensions({required String containerId}) =>
      platform.releaseWebExtensions(containerId: containerId);

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.inspectWebExtension}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.inspectWebExtension.supported_platforms}
  Future<WebExtensionReport?> inspectWebExtension(String path) =>
      platform.inspectWebExtension(path);

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.webExtensionProblems}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.webExtensionProblems.supported_platforms}
  Stream<WebExtensionProblem> get webExtensionProblems =>
      platform.webExtensionProblems;

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.setWebExtensionTabHandler}
  ///
  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.setWebExtensionTabHandler.supported_platforms}
  void setWebExtensionTabHandler(
    Future<bool> Function(WebExtensionTabRequest request)? handler,
  ) => platform.setWebExtensionTabHandler(handler);

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerControllerCreationParams.isClassSupported}
  static bool isClassSupported({TargetPlatform? platform}) =>
      PlatformContainerController.static().isClassSupported(platform: platform);

  ///{@macro flutter_inappwebview_platform_interface.PlatformContainerController.isMethodSupported}
  static bool isMethodSupported(
    PlatformContainerControllerMethod method, {
    TargetPlatform? platform,
  }) => PlatformContainerController.static().isMethodSupported(
    method,
    platform: platform,
  );
}
