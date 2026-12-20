import AppKit
import WebKit

@MainActor
final class CanvasApplication: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private var titleObservation: NSKeyValueObservation?
    private let service = Process()
    private let parentPipe = Pipe()
    private var startURL: URL?
    private var pageLoaded = false
    private var terminating = false
    private var downloadTargets: [ObjectIdentifier: (temporary: URL, target: URL)] = [:]
    private let library = ProcessInfo.processInfo.environment["AU_CANVAS_LIBRARY"].map { URL(fileURLWithPath: $0) }
        ?? FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("AU画布/项目库", isDirectory: true)

    func applicationDidFinishLaunching(_ notification: Notification) {
        makeMenu()
        let config = WKWebViewConfiguration()
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800)
        let size = NSSize(width: min(1340, visible.width * 0.94), height: min(880, visible.height * 0.92))
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.minSize = NSSize(width: 780, height: 520)
        window.title = "AU画布"
        window.contentView = web
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("AUCanvasMain")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        titleObservation = web.observe(\.title, options: [.new]) { [weak self] webView, _ in
            DispatchQueue.main.async {
                if let title = webView.title, !title.isEmpty { self?.window.title = title }
            }
        }
        startService()
    }

    private func makeMenu() {
        let main = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = main.addItem(withTitle: title, action: nil, keyEquivalent: "")
            let sub = NSMenu(title: title)
            item.submenu = sub
            return sub
        }
        let app = menu("AU画布")
        app.addItem(withTitle: "关于 AU画布", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "隐藏 AU画布", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "退出 AU画布", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = menu("文件")
        file.addItem(withTitle: "在访达中打开项目库", action: #selector(openLibrary), keyEquivalent: "").target = self
        file.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = menu("编辑")
        for (name, selector, key) in [("撤销", "undo:", "z"), ("重做", "redo:", "Z"), ("剪切", "cut:", "x"), ("拷贝", "copy:", "c"), ("粘贴", "paste:", "v"), ("全选", "selectAll:", "a")] {
            edit.addItem(withTitle: name, action: Selector(selector), keyEquivalent: key)
        }
        let windows = menu("窗口")
        windows.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = main
    }

    @objc private func openLibrary() { NSWorkspace.shared.open(library) }

    private func alert(_ title: String, _ detail: String) {
        let box = NSAlert()
        box.messageText = title
        box.informativeText = detail
        box.addButton(withTitle: "好")
        box.runModal()
    }

    private func startService() {
        guard let resources = Bundle.main.resourceURL else { return }
        let backend = resources.appendingPathComponent("canvas")
        service.executableURL = resources.appendingPathComponent("python/bin/python3")
        service.arguments = ["-E", "-B", "-s", backend.appendingPathComponent("server.py").path, "--library", library.path, "--parent-pipe"]
        service.currentDirectoryURL = backend
        service.standardInput = parentPipe
        let output = Pipe()
        service.standardOutput = output
        service.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self, !self.terminating else { return }
                self.pageLoaded = false
                self.alert("本地项目库服务已停止", "请重新打开 AU画布，并确认允许访问“文稿”文件夹。")
                NSApp.terminate(nil)
            }
        }
        do {
            try service.run()
        } catch {
            alert("无法启动 AU画布", error.localizedDescription)
            NSApp.terminate(nil)
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let line = output.fileHandleForReading.availableData
            guard let info = try? JSONSerialization.jsonObject(with: line) as? [String: Int],
                  let port = info["port"], (1...65535).contains(port),
                  let url = URL(string: "http://127.0.0.1:" + String(port) + "/?desktop=1") else { return }
            DispatchQueue.main.async {
                if self.terminating { return }
                self.startURL = url
                self.web.load(URLRequest(url: url))
            }
        }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if terminating { return .terminateLater }
        terminating = true
        guard pageLoaded else { return .terminateNow }
        // Prevent any further edits between the final write and shutting down the server.
        web.window?.ignoresMouseEvents = true
        web.window?.makeFirstResponder(nil)
        web.callAsyncJavaScript("return window.AUDesktopFlush ? await window.AUDesktopFlush() : true", arguments: [:], in: nil, in: .page) { result in
            if case .success(let value) = result, (value as? Bool) == true {
                sender.reply(toApplicationShouldTerminate: true)
                return
            }
            self.web.window?.ignoresMouseEvents = false
            self.web.window?.makeFirstResponder(self.web)
            let message = NSAlert()
            message.messageText = "最近的修改尚未保存"
            message.informativeText = "你可以返回画布检查保存状态、重试或导出当前工作流。"
            message.addButton(withTitle: "返回画布")
            message.addButton(withTitle: "放弃未保存修改并退出")
            if message.runModal() == .alertSecondButtonReturn {
                sender.reply(toApplicationShouldTerminate: true)
            } else {
                self.terminating = false
                sender.reply(toApplicationShouldTerminate: false)
            }
        }
        return .terminateLater
    }

    func applicationWillTerminate(_ notification: Notification) {
        try? parentPipe.fileHandleForWriting.close()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { pageLoaded = true }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        pageLoaded = false
        if let url = startURL, !terminating {
            alert("画布窗口需要重新打开", "将从项目库恢复已保存的内容。")
            web.load(URLRequest(url: url))
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let isLocal = url?.scheme == "http" && url?.host == "127.0.0.1" && url?.port == startURL?.port
        if action.shouldPerformDownload && (isLocal || url?.scheme == "blob" || url?.scheme == "data") {
            decisionHandler(.download)
        } else {
            decisionHandler(isLocal ? .allow : .cancel)
        }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.urls : nil) }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
        panel.beginSheetModal(for: window) { result in
            guard result == .OK, let target = panel.url else { completionHandler(nil); return }
            let temp = target.deletingLastPathComponent().appendingPathComponent(".au-" + UUID().uuidString)
            self.downloadTargets[ObjectIdentifier(download)] = (temp, target)
            completionHandler(temp)
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let files = downloadTargets.removeValue(forKey: ObjectIdentifier(download)) else { return }
        do {
            let fm = FileManager.default
            if fm.fileExists(atPath: files.target.path) {
                _ = try fm.replaceItemAt(files.target, withItemAt: files.temporary)
            } else { try fm.moveItem(at: files.temporary, to: files.target) }
        } catch { alert("导出文件未能保存", error.localizedDescription) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        guard let files = downloadTargets.removeValue(forKey: ObjectIdentifier(download)) else { return }
        try? FileManager.default.removeItem(at: files.temporary)
        alert("导出文件未能保存", error.localizedDescription)
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let controller = CanvasApplication()
    app.setActivationPolicy(.regular)
    app.delegate = controller
    withExtendedLifetime(controller) { app.run() }
}
