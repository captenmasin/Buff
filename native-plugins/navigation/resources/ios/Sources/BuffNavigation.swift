import SwiftUI

enum BuffNavigationPlugin {
    static func register() {
        NativeTabPresentationRegistry.shared.register(identifier: "buff:glass") { context in
            AnyView(BuffNavigation(context: context))
        }
    }
}

private struct BuffNavigation: View {
    let context: NativeTabPresentationContext

    private var bottomSafeArea: CGFloat {
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive }?
            .windows.first { $0.isKeyWindow }?
            .safeAreaInsets.bottom ?? 0
    }

    private var selectedColor: Color {
        guard let hex = context.configuration.string("selectedColor"),
              let rgb = UInt32(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16)
        else { return .primary }
        return Color(argb: Int(0xFF000000 | rgb))
    }

    var body: some View {
        HStack(spacing: 12) {
            destinations
                .modifier(BuffNavigationGlass())

            if let add = context.tabs.first(where: { $0.role == .action }) {
                if #available(iOS 26.0, *) {
                    addButton(add)
                        .buttonStyle(.glass)
                        .buttonBorderShape(.circle)
                        .controlSize(.large)
                } else {
                    addButton(add)
                        .buttonStyle(.plain)
                        .frame(width: 60, height: 60)
                        .background(.regularMaterial, in: Circle())
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 8 + bottomSafeArea)
        .frame(maxWidth: 600)
        .frame(maxWidth: .infinity)
    }

    private var destinations: some View {
        HStack(spacing: 0) {
            ForEach(context.tabs.filter { $0.role == .navigation }) { tab in
                let selected = tab.id == context.selectedTabIdentifier
                Button {
                    context.activate(tab.id)
                } label: {
                    VStack(spacing: 3) {
                        NativeTabIcon(tab.icon, pointSize: 19)
                            .frame(height: 26)
                        Text(tab.label)
                            .font(.system(size: 11, weight: .semibold))
                    }
                    .foregroundStyle(selected ? selectedColor : .primary)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background {
                        if selected {
                            Capsule().fill(.primary.opacity(0.08))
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

    private func addButton(_ tab: NativeTabDescriptor) -> some View {
        Button {
            context.activate(tab.id)
        } label: {
            NativeTabIcon(tab.icon, pointSize: 22)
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
