//
//  DownloadManager.swift
//  flutter_inappwebview
//
//  [WebSpace fork patch] A download WebKit keeps instead of cancelling.
//
//  When a navigation becomes a WKDownload, the webview hands it here. The
//  app's onDownloadStarting answer decides it: a DownloadStartResponse with
//  a resultFilePath (and no CANCEL action) lets WebKit write the file there,
//  in the webview's own data store, so the download carries the page's own
//  request, cookies and proxy; anything else cancels it, as upstream does.
//
//  The download is the plugin's, not the webview's: it outlives the webview
//  that started it, and its progress and end are reported on this channel,
//  keyed by the destination path the app chose.
//

import Foundation
import WebKit
import FlutterMacOS

@available(macOS 11.3, *)
public class DownloadManager: ChannelDelegate, WKDownloadDelegate {
    static let METHOD_CHANNEL_NAME = "com.pichillilorenzo/flutter_inappwebview_downloads"

    private final class Kept {
        let download: WKDownload
        let path: String
        var observation: NSKeyValueObservation?
        var reportedBytes: Int64 = -1
        var reportedAt = Date.distantPast

        init(download: WKDownload, path: String) {
            self.download = download
            self.path = path
        }
    }

    private var kept: [ObjectIdentifier: Kept] = [:]

    init(plugin: InAppWebViewFlutterPlugin) {
        super.init(channel: FlutterMethodChannel(
            name: DownloadManager.METHOD_CHANNEL_NAME,
            binaryMessenger: plugin.registrar.messenger))
    }

    public func adopt(_ download: WKDownload) {
        download.delegate = self
    }

    public override func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
        let arguments = call.arguments as? NSDictionary
        switch call.method {
        case "cancel":
            guard let path = arguments?["path"] as? String,
                  let entry = kept.values.first(where: { $0.path == path }) else {
                result(false)
                return
            }
            entry.download.cancel { _ in }
            result(true)
        default:
            result(FlutterMethodNotImplemented)
        }
    }

    public func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                         suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard let webView = download.webView as? InAppWebView,
              webView.settings?.useOnDownloadStart == true,
              let channel = webView.channelDelegate?.channel,
              let url = response.url else {
            completionHandler(nil)
            return
        }
        let request = DownloadStartRequest(url: url.absoluteString,
                                           userAgent: nil,
                                           contentDisposition: nil,
                                           mimeType: response.mimeType,
                                           contentLength: response.expectedContentLength,
                                           suggestedFilename: suggestedFilename,
                                           textEncodingName: response.textEncodingName)
        channel.invokeMethod("onDownloadStarting", arguments: request.toMap()) { [weak self] answer in
            guard let self = self,
                  let path = DownloadManager.destination(of: answer),
                  !self.kept.values.contains(where: { $0.path == path }) else {
                completionHandler(nil)
                return
            }
            self.keep(download, at: path)
            completionHandler(URL(fileURLWithPath: path))
        }
    }

    public func downloadDidFinish(_ download: WKDownload) {
        guard let entry = kept.removeValue(forKey: ObjectIdentifier(download)) else { return }
        entry.observation?.invalidate()
        channel?.invokeMethod("onFinished", arguments: ["path": entry.path])
    }

    public func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        guard let entry = kept.removeValue(forKey: ObjectIdentifier(download)) else { return }
        entry.observation?.invalidate()
        let cancelled = (error as NSError).domain == NSURLErrorDomain
            && (error as NSError).code == NSURLErrorCancelled
        channel?.invokeMethod("onFailed", arguments: [
            "path": entry.path,
            "message": error.localizedDescription,
            "cancelled": cancelled,
        ])
    }

    /// The path the app's answer names, or nil when the answer cancels.
    private static func destination(of answer: Any?) -> String? {
        guard let map = answer as? [String: Any?],
              let path = map["resultFilePath"] as? String, !path.isEmpty else {
            return nil
        }
        if let action = map["action"] as? Int, action == 0 {
            return nil
        }
        return path
    }

    private func keep(_ download: WKDownload, at path: String) {
        let entry = Kept(download: download, path: path)
        kept[ObjectIdentifier(download)] = entry
        entry.observation = download.progress.observe(\.completedUnitCount) { [weak self, weak entry] progress, _ in
            let received = progress.completedUnitCount
            let total = progress.totalUnitCount
            DispatchQueue.main.async {
                guard let self = self, let entry = entry else { return }
                self.report(entry, received: received, total: total)
            }
        }
    }

    // At most four reports a second, and the last one is always the bytes
    // the finish or the failure follows.
    private func report(_ entry: Kept, received: Int64, total: Int64) {
        let now = Date()
        guard received != entry.reportedBytes,
              now.timeIntervalSince(entry.reportedAt) >= 0.25 || received == total else {
            return
        }
        entry.reportedBytes = received
        entry.reportedAt = now
        channel?.invokeMethod("onProgress", arguments: [
            "path": entry.path,
            "bytesReceived": received,
            "bytesTotal": total > 0 ? total : nil,
        ])
    }

    public override func dispose() {
        for entry in kept.values {
            entry.observation?.invalidate()
            entry.download.cancel { _ in }
        }
        kept.removeAll()
        super.dispose()
    }
}
