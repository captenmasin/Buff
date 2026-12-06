import SwiftUI
import Observation

@MainActor
@Observable
final class BuffNavigationState {
    static let shared = BuffNavigationState()
    var windowSafeArea: UIEdgeInsets = .zero
    var cardFrame: CGRect?
}

enum BuffNavigationPlugin {
    static func register() {
        NativeTabPresentationRegistry.shared.register(identifier: "buff:glass") { context in
            AnyView(BuffNavigation(context: context))
        }
    }
}

private struct BuffNavigation: View {
    let context: NativeTabPresentationContext
    @State private var navigationState = BuffNavigationState.shared

    private var windowSafeArea: UIEdgeInsets { navigationState.windowSafeArea }

    private func configuredColor(_ key: String, fallback: Color = .primary) -> Color {
        guard let hex = context.configuration.string(key),
              let rgb = UInt32(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16)
        else { return fallback }
        return Color(argb: Int(0xFF000000 | rgb))
    }

    var body: some View {
        GeometryReader { geometry in
            let railWidth = max(88, windowSafeArea.right)
            let expandedPhone = UIDevice.current.userInterfaceIdiom == .phone
                && geometry.size.width >= 640 && geometry.size.height >= 512
                && geometry.size.width > geometry.size.height
            let usesRightRail = (windowSafeArea.right > 0 && geometry.size.height > geometry.size.width) || expandedPhone

            if usesRightRail {
                VStack(spacing: 12) {
                    destinations(vertical: true, includesSettings: true)
                        .modifier(BuffNavigationGlass())
                    addAction(iconSize: 19)
                }
                .frame(width: 60)
                .padding(.bottom, max(16, windowSafeArea.bottom))
                .frame(width: railWidth)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
            } else {
                bottomNavigation(includesSettings: UIDevice.current.userInterfaceIdiom == .pad && geometry.size.width > 500)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
            }
        }
        .ignoresSafeArea(.container, edges: [.horizontal, .bottom])
        .mask {
            GeometryReader { geometry in
                Path { path in
                    path.addRect(CGRect(origin: .zero, size: geometry.size))
                    if let card = navigationState.cardFrame {
                        let origin = geometry.frame(in: .global).origin
                        path.addRoundedRect(in: card.offsetBy(dx: -origin.x, dy: -origin.y), cornerSize: CGSize(width: 24, height: 24))
                    }
                }
                .fill(style: FillStyle(eoFill: true))
            }
        }
        .opacity(navigationState.cardFrame == nil ? 1 : 0.4)
        .allowsHitTesting(navigationState.cardFrame == nil)
        .accessibilityHidden(navigationState.cardFrame != nil)
    }

    private func bottomNavigation(includesSettings: Bool) -> some View {
        HStack(spacing: 12) {
            destinations(vertical: false, includesSettings: includesSettings)
                .modifier(BuffNavigationGlass())
            addAction()
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 8 + windowSafeArea.bottom)
        .frame(maxWidth: 600)
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder
    private func addAction(iconSize: CGFloat = 22) -> some View {
        if let add = context.tabs.first(where: { $0.id.hasPrefix("add#") && $0.role == .action }) {
            if #available(iOS 26.0, *) {
                addButton(add, iconSize: iconSize)
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
                    .controlSize(.large)
            } else {
                addButton(add, iconSize: iconSize)
                    .buttonStyle(.plain)
                    .frame(width: 60, height: 60)
                    .background(.regularMaterial, in: Circle())
            }
        }
    }

    private func destinations(vertical: Bool, includesSettings: Bool) -> some View {
        let layout = vertical ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
        return layout {
            ForEach(context.tabs.filter { $0.role == .navigation || (includesSettings && $0.id.hasPrefix("settings#")) }) { tab in
                let selected = context.configuration.bool("showsSelection") == false
                    ? includesSettings && tab.id.hasPrefix("settings#")
                    : tab.id == context.selectedTabIdentifier
                Button {
                    context.activate(tab.id)
                } label: {
                    VStack(spacing: 3) {
                        NativeTabIcon(tab.icon, pointSize: 19)
                            .frame(height: 26)
                        if !vertical {
                            Text(tab.label)
                                .font(.system(size: 11, weight: .semibold))
                        }
                    }
                    .foregroundStyle(selected ? configuredColor(vertical ? "selectedBackgroundColor" : "selectedColor") : .primary)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background {
                        if selected {
                            Capsule().fill(configuredColor(vertical ? "selectedColor" : "selectedBackgroundColor", fallback: .primary.opacity(0.08)))
                        }
                    }
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(tab.accessibilityLabel)
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
        .padding(4)
    }

    private func addButton(_ tab: NativeTabDescriptor, iconSize: CGFloat) -> some View {
        Button {
            context.activate(tab.id)
        } label: {
            NativeTabIcon(tab.icon, pointSize: iconSize)
                .frame(width: 28, height: 28)
        }
        .foregroundStyle(.primary)
        .accessibilityLabel(tab.accessibilityLabel)
        .accessibilityIdentifier("navigation-add")
    }
}

private struct BuffNavigationGlass: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.glassEffect(.regular, in: Capsule())
        } else {
            content.background(.regularMaterial, in: Capsule())
        }
    }
}
