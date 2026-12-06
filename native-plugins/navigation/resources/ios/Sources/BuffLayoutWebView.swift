import UIKit
@preconcurrency import WebKit

final class BuffLayoutWebView: WKWebView {
    private var lastDeviceLayout: String?
    private var lastHeaderInsetLeft: CGFloat?
    private var installedCardHandler = false

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window != nil && !installedCardHandler {
            configuration.userContentController.add(BuffNavigationCardHandler(), name: "buffNavigationCard")
            installedCardHandler = true
        }
        setNeedsUpdateConstraints()
    }

    override func safeAreaInsetsDidChange() {
        super.safeAreaInsetsDidChange()
        updateDeviceLayout()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        updateDeviceLayout()
    }

    override func updateConstraints() {
        updateDeviceLayout()
        super.updateConstraints()
    }

    func updateDeviceLayout(force: Bool = false) {
        guard let window else { return }

        let insets = window.safeAreaInsets
        // Publish after UIKit's layout pass so SwiftUI observes the settled window insets.
        DispatchQueue.main.async {
            if BuffNavigationState.shared.windowSafeArea != insets {
                BuffNavigationState.shared.windowSafeArea = insets
            }
        }

        var headerInsetLeft: CGFloat = 0
        if #available(iOS 26.0, *), UIDevice.current.userInterfaceIdiom == .pad {
            headerInsetLeft = edgeInsets(for: .safeArea(cornerAdaptation: .horizontal)).left
        }

        var layout = "standard"
        if #available(iOS 27.1, *), UIDevice.current.userInterfaceIdiom == .phone {
            // UIKit tracks this read in updateConstraints, including changes at the same window size.
            let divisions = reservedRegions(kind: .division, options: .includeInactive)
            if !divisions.isEmpty {
                layout = divisions.contains(where: { $0.isActive }) ? "folded" : "unfolded"
            }
        }

        guard force || layout != lastDeviceLayout || headerInsetLeft != lastHeaderInsetLeft else { return }
        lastDeviceLayout = layout
        lastHeaderInsetLeft = headerInsetLeft
        evaluateJavaScript("""
        if (document.documentElement) {
            document.documentElement.dataset.nativeDuoLayout = '\(layout)';
            document.documentElement.style.setProperty('--window-header-inset-left', '\(headerInsetLeft)px');
            window.dispatchEvent(new Event('buff:device-layout-changed'));
        }
        """, completionHandler: nil)
    }
}

@MainActor
private final class BuffNavigationCardHandler: NSObject, WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let edges = message.body as? [String: Double],
              let top = edges["cardTop"], let bottom = edges["cardBottom"],
              let left = edges["cardLeft"], let right = edges["cardRight"],
              [top, bottom, left, right].allSatisfy({ $0.isFinite && abs($0) <= 10000 }) else {
            BuffNavigationState.shared.cardFrame = nil
            return
        }
        BuffNavigationState.shared.cardFrame = CGRect(x: left, y: top, width: max(0, right - left), height: max(0, bottom - top))
    }
}
