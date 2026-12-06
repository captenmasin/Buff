import Foundation
import UIKit

enum NavigationFunctions {
    class SetSheetClose: BridgeFunction {
        func execute(parameters: [String: Any]) throws -> [String: Any] {
            guard let visible = parameters["visible"] as? Bool else {
                throw BridgeError.invalidParameters("visible must be a boolean")
            }
            for edge in ["cardTop", "cardBottom", "cardLeft", "cardRight"] {
                if let position = parameters[edge] {
                    guard let value = position as? Double, value.isFinite, abs(value) <= 10000 else {
                        throw BridgeError.invalidParameters("\(edge) must be a finite screen position")
                    }
                }
            }
            if visible {
                guard let sheet = parameters["sheet"] as? String, !sheet.isEmpty, sheet.count <= 128,
                      let viewId = parameters["viewId"] as? Int, viewId >= 0,
                      let label = parameters["label"] as? String, label.count <= 200,
                      parameters["enabled"] is Bool else {
                    throw BridgeError.invalidParameters("A sheet, viewId, label, and enabled state are required")
                }
            }

            let update = { @MainActor in SheetCloseButton.update(parameters) }
            let shown = Thread.isMainThread ? MainActor.assumeIsolated { update() }
                : DispatchQueue.main.sync { MainActor.assumeIsolated { update() } }
            return BridgeResponse.success(data: ["visible": shown])
        }
    }

    class Navigate: BridgeFunction {
        func execute(parameters: [String: Any]) throws -> [String: Any] {
            guard let path = parameters["path"] as? String,
                  ["/", "/workouts", "/progress", "/settings"].contains(path),
                  let viewId = parameters["viewId"] as? Int, viewId >= 0 else {
                throw BridgeError.invalidParameters("A tab path and nonnegative viewId are required")
            }

            Task { @MainActor in
                LaravelBridge.shared.send?("App\\Events\\NavigateToTab", ["path": path, "viewId": viewId])
            }

            return BridgeResponse.success(data: ["dispatched": true])
        }
    }

    class OpenAdd: BridgeFunction {
        func execute(parameters: [String: Any]) throws -> [String: Any] {
            guard let viewId = parameters["viewId"] as? Int, viewId >= 0 else {
                throw BridgeError.invalidParameters("viewId must be a nonnegative integer")
            }

            Task { @MainActor in
                LaravelBridge.shared.send?("App\\Events\\OpenAddDrawer", ["viewId": viewId])
            }

            return BridgeResponse.success(data: ["dispatched": true])
        }
    }
}

@MainActor
private enum SheetCloseButton {
    static var button: UIButton?
    static var identity: String?

    static func update(_ parameters: [String: Any]) -> Bool {
        guard #available(iOS 26.0, *), parameters["visible"] as? Bool == true,
              let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }),
              let window = scene.windows.first(where: \.isKeyWindow),
              let sheet = parameters["sheet"] as? String,
              let viewId = parameters["viewId"] as? Int else {
            button?.removeFromSuperview()
            button = nil
            identity = nil
            return false
        }

        let control: UIButton
        if let button {
            control = button
        } else {
            var configuration = UIButton.Configuration.glass()
            configuration.image = UIImage(systemName: "xmark")
            configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 20, weight: .regular)
            configuration.baseForegroundColor = .label
            configuration.cornerStyle = .capsule
            control = UIButton(configuration: configuration)
        }
        control.isEnabled = parameters["enabled"] as? Bool ?? false
        control.accessibilityLabel = parameters["label"] as? String
        control.accessibilityIdentifier = "sheet-close-native"

        let statusFrame = scene.statusBarManager?.statusBarFrame ?? .zero
        let centerX = statusFrame.minX > window.bounds.midX
            ? statusFrame.midX
            : window.bounds.width - max(96, window.safeAreaInsets.right) / 2
        let expandedPhone = UIDevice.current.userInterfaceIdiom == .phone
            && window.bounds.width >= 640 && window.bounds.height >= 512
            && window.bounds.width > window.bounds.height
        let top: CGFloat = expandedPhone ? 144 : 160
        control.frame = CGRect(x: centerX - 22, y: top, width: 44, height: 44)
        control.autoresizingMask = [.flexibleLeftMargin, .flexibleBottomMargin]
        let actionId = UIAction.Identifier("buff-sheet-close")
        let nextIdentity = "\(viewId):\(sheet)"
        if identity != nextIdentity {
            control.removeAction(identifiedBy: actionId, for: .touchUpInside)
            control.addAction(UIAction(identifier: actionId) { _ in
                LaravelBridge.shared.send?("App\\Events\\CloseSheet", ["sheet": sheet, "viewId": viewId])
            }, for: .touchUpInside)
            identity = nextIdentity
        }
        if control.superview !== window {
            window.addSubview(control)
        }
        button = control
        return true
    }
}
