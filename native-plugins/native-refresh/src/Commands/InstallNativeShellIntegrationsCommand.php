<?php

namespace Buff\NativeRefresh\Commands;

use Dotenv\Dotenv;
use Native\Mobile\Plugins\Commands\NativePluginHookCommand;
use RuntimeException;
use ZipArchive;

class InstallNativeShellIntegrationsCommand extends NativePluginHookCommand
{
    protected $signature = 'native-shell:install';

    protected $description = 'Install Buff integrations into the generated NativePHP shell.';

    public function handle(): int
    {
        if ($this->isAndroid()) {
            $this->syncAndroidBuildMetadata();
            $this->installAndroidReleaseDiagnostics();
            $this->installAndroidRefresh();
            $this->installAndroidBackHandler();
            $this->installAndroidDeepLinkScheme();
            $this->installAndroidAddShortcut();
        }

        if ($this->isIos()) {
            $this->syncIosBuildMetadata();
            $this->installIosIcon();
            $this->installIosPrivacyManifest();
            $this->installIosWebViewSurface();
            $this->installIosDeviceLayout();
            $this->installIosAsyncWebEvents();
            $this->installIosToastPosition();
            $this->installIosTabBarMotion();
            $this->installIosRootPathNormalization();
            $this->installIosSchemeTaskDelivery();
            $this->installIosSplashSizing();
            $this->installIosStartup();
            $this->installIosShortcuts();
            $this->installIosStatusBarStyle();
            $this->installIosSimulatorEntitlements();
        }

        return self::SUCCESS;
    }

    private function installIosSplashSizing(): void
    {
        $background = ltrim((string) config('enhanced-splash.ios.background'), '#');
        $red = hexdec(substr($background, 0, 2)) / 255;
        $green = hexdec(substr($background, 2, 2)) / 255;
        $blue = hexdec(substr($background, 4, 2)) / 255;

        $colors = [];
        foreach (['background', 'background_dark'] as $key) {
            $hex = ltrim((string) config('enhanced-splash.ios.'.$key), '#');
            $color = [
                'idiom' => 'universal',
                'color' => ['color-space' => 'srgb', 'components' => [
                    'red' => '0x'.strtoupper(substr($hex, 0, 2)),
                    'green' => '0x'.strtoupper(substr($hex, 2, 2)),
                    'blue' => '0x'.strtoupper(substr($hex, 4, 2)),
                    'alpha' => '1.000',
                ]],
            ];
            if ($key === 'background_dark') {
                $color['appearances'] = [['appearance' => 'luminosity', 'value' => 'dark']];
            }
            $colors[] = $color;
        }
        $colorset = $this->buildPath().'/NativePHP/Assets.xcassets/BuffLaunchBackground.colorset';
        if (! is_dir($colorset)) {
            mkdir($colorset, 0755, true);
        }
        file_put_contents($colorset.'/Contents.json', json_encode([
            'colors' => $colors,
            'info' => ['author' => 'xcode', 'version' => 1],
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)."\n");

        $this->patchFile($this->buildPath().'/NativePHP/SplashView.swift', fn (string $content): string => str_replace(
            ['Color.white', "Color(red: {$red}, green: {$green}, blue: {$blue})", '.aspectRatio(contentMode: .fill)', '.frame(width: geometry.size.width, height: geometry.size.height)'],
            ['Color("BuffLaunchBackground")', 'Color("BuffLaunchBackground")', '.aspectRatio(contentMode: .fit)', '.frame(width: min(geometry.size.width, 420), height: geometry.size.height)'],
            $content,
        ));

        $this->patchFile($this->buildPath().'/NativePHP/LaunchScreen.storyboard', function (string $content) use ($red, $green, $blue): string {
            $content = str_replace('contentMode="scaleAspectFill"', 'contentMode="scaleAspectFit"', $content);
            $content = preg_replace('/<color key="backgroundColor"[^>]*\/>/', '<color key="backgroundColor" name="BuffLaunchBackground"/>', $content) ?? $content;
            if (! str_contains($content, '<namedColor name="BuffLaunchBackground">')) {
                $content = str_replace('</resources>', '<namedColor name="BuffLaunchBackground"><color red="'.$red.'" green="'.$green.'" blue="'.$blue.'" alpha="1" colorSpace="custom" customColorSpace="sRGB"/></namedColor>'."\n    </resources>", $content);
            }
            $content = str_replace(
                '<constraint firstItem="splash-image" firstAttribute="leading" secondItem="Ze5-6b-2t3" secondAttribute="leading" id="leading"/>',
                '<constraint firstItem="splash-image" firstAttribute="centerX" secondItem="Ze5-6b-2t3" secondAttribute="centerX" id="logo-center"/>',
                $content,
            );

            return str_replace(
                '<constraint firstItem="splash-image" firstAttribute="trailing" secondItem="Ze5-6b-2t3" secondAttribute="trailing" id="trailing"/>',
                '<constraint firstItem="splash-image" firstAttribute="width" relation="lessThanOrEqual" constant="420" id="logo-max-width"/>'."\n".
                '                            <constraint firstItem="splash-image" firstAttribute="width" secondItem="Ze5-6b-2t3" secondAttribute="width" priority="750" id="logo-width"/>',
                $content,
            );
        });
    }

    private function installIosAsyncWebEvents(): void
    {
        $this->patchFile(
            $this->buildPath().'/NativePHP/Bridge/Functions/AsyncFunctions.swift',
            fn (string $content): string => str_replace(
                'NativeElementBridge.sendNativeEvent(eventName: event, payloadJson: bridgeJsonString(payload))',
                'LaravelBridge.shared.localSend(event, payload)',
                $content,
            ),
        );
    }

    private function installIosStartup(): void
    {
        $this->patchFile($this->buildPath().'/NativePHP/AppUpdateManager.swift', function (string $content): string {
            if (str_contains($content, 'bundledDebugFingerprint')) {
                return $content;
            }

            $content = str_replace('import Foundation', "import Foundation\nimport CryptoKit", $content);
            $content = str_replace('    private var appReady = false', <<<'SWIFT'
    private var appReady = false
    private lazy var bundledDebugFingerprint: String? = {
        guard let url = Bundle.main.url(forResource: "app", withExtension: "zip"),
              let data = try? Data(contentsOf: url, options: .mappedIfSafe) else { return nil }
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }()
SWIFT, $content);
            $content = str_replace(<<<'SWIFT'
            NativeLog.debug("🚧 DEBUG version detected, updating from bundle")
            return true
SWIFT, <<<'SWIFT'
            // Reuse only the exact payload last extracted; every changed build still installs.
            guard let fingerprint = bundledDebugFingerprint else { return true }
            let installed = try? String(contentsOfFile: appPath + "/installed.debug-sha256", encoding: .utf8)
            return installed != fingerprint
SWIFT, $content);

            return str_replace('            try id.write(toFile: installedVersionPath, atomically: true, encoding: .utf8)', <<<'SWIFT'
            try id.write(toFile: installedVersionPath, atomically: true, encoding: .utf8)
            if isDebugIdentity(id), let fingerprint = bundledDebugFingerprint {
                try fingerprint.write(toFile: appPath + "/installed.debug-sha256", atomically: true, encoding: .utf8)
            }
SWIFT, $content);
        });

        $this->patchFile($this->buildPath().'/NativePHP/ContentView.swift', fn (string $content): string => str_replace(
            ['if active && !AppState.shared.isInitialized {', 'if nativeUIBridge.isActive && !AppState.shared.isInitialized {'],
            ['if active && !AppState.shared.isInitialized && NativePHPApp.getStartURL() != "/native" {', 'if nativeUIBridge.isActive && !AppState.shared.isInitialized && NativePHPApp.getStartURL() != "/native" {'],
            $content,
        ));

        $this->patchFile($this->buildPath().'/NativePHP/Bridge/Plugins/NativeUI/NativeUIWebviewRenderer.swift', function (string $content): string {
            $content = str_replace(
                'content.ignoresSafeArea(.container, edges: .all)',
                'content.ignoresSafeArea(.all, edges: .all)',
                $content,
            );

            if (str_contains($content, 'buffContentReady')) {
                return $content;
            }

            $content = str_replace('        config.websiteDataStore = WebView.dataStore', "        config.websiteDataStore = WebView.dataStore\n        config.userContentController.add(context.coordinator, name: \"buffContentReady\")", $content);
            $content = str_replace('final class Coordinator: NSObject, WKNavigationDelegate {', 'final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {', $content);

            return str_replace('        var navigatedCallbackId: Int', <<<'SWIFT'
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "buffContentReady", message.frameInfo.isMainFrame else { return }
            AppState.shared.markInitialized()
        }

        var navigatedCallbackId: Int
SWIFT, $content);
        });

        $this->patchFile($this->buildPath().'/NativePHP/Bridge/Plugins/NativeUI/NativeUIWebviewRenderer.swift', function (string $content): string {
            [$phpWebView, $sandboxedWebView] = explode('private struct WebViewContainer: UIViewRepresentable {', $content, 2);
            $overlayStart = strpos($phpWebView, 'private final class BuffWebViewLoadingOverlay');

            if ($overlayStart !== false) {
                $phpWebView = substr($phpWebView, 0, $overlayStart);
            } else {
                $phpWebView = str_replace('        webView.isOpaque = false', <<<'SWIFT'
            webView.isOpaque = false
            let loadingOverlay = BuffWebViewLoadingOverlay { [weak webView] in webView?.reload() }
            loadingOverlay.translatesAutoresizingMaskIntoConstraints = false
            webView.addSubview(loadingOverlay)
            NSLayoutConstraint.activate([
                loadingOverlay.leadingAnchor.constraint(equalTo: webView.leadingAnchor),
                loadingOverlay.trailingAnchor.constraint(equalTo: webView.trailingAnchor),
                loadingOverlay.topAnchor.constraint(equalTo: webView.topAnchor),
                loadingOverlay.bottomAnchor.constraint(equalTo: webView.bottomAnchor)
            ])
            context.coordinator.loadingOverlay = loadingOverlay
    SWIFT, $phpWebView);
                $phpWebView = str_replace('        var phpRuntime: WebviewPHPRuntime?', "        weak var loadingOverlay: BuffWebViewLoadingOverlay?\n        var phpRuntime: WebviewPHPRuntime?", $phpWebView);
                $phpWebView = str_replace('            AppState.shared.markInitialized()', "            loadingOverlay?.removeFromSuperview()\n            AppState.shared.markInitialized()", $phpWebView);
                $phpWebView = str_replace('            print("[NativePHP] webview(php): provisional navigation started', "            loadingOverlay?.showLoading()\n            print(\"[NativePHP] webview(php): provisional navigation started", $phpWebView);
                foreach (['provisional load failed', 'load failed'] as $failure) {
                    $phpWebView = str_replace('            print("[NativePHP] webview(php): '.$failure, "            if (error as NSError).code != NSURLErrorCancelled {\n                loadingOverlay?.showFailure()\n                AppState.shared.markInitialized()\n            }\n            print(\"[NativePHP] webview(php): ".$failure, $phpWebView);
                }
            }

            return $phpWebView.<<<'SWIFT'
private final class BuffWebViewLoadingOverlay: UIView {
    private let splash = UIHostingController(rootView: SplashView())
    private let errorStack = UIStackView()
    private let label = UILabel()
    private let retry = UIButton(type: .system)

    init(onRetry: @escaping () -> Void) {
        super.init(frame: .zero)
        backgroundColor = .systemBackground
        label.font = .preferredFont(forTextStyle: .body)
        label.textColor = .secondaryLabel
        label.textAlignment = .center
        label.numberOfLines = 0
        retry.setTitle("Retry", for: .normal)
        retry.addAction(UIAction { _ in onRetry() }, for: .touchUpInside)
        splash.view.translatesAutoresizingMaskIntoConstraints = false
        addSubview(splash.view)
        errorStack.addArrangedSubview(label)
        errorStack.addArrangedSubview(retry)
        errorStack.axis = .vertical
        errorStack.alignment = .center
        errorStack.spacing = 12
        errorStack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(errorStack)
        NSLayoutConstraint.activate([
            splash.view.leadingAnchor.constraint(equalTo: leadingAnchor),
            splash.view.trailingAnchor.constraint(equalTo: trailingAnchor),
            splash.view.topAnchor.constraint(equalTo: topAnchor),
            splash.view.bottomAnchor.constraint(equalTo: bottomAnchor),
            errorStack.centerXAnchor.constraint(equalTo: centerXAnchor),
            errorStack.centerYAnchor.constraint(equalTo: centerYAnchor),
            errorStack.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor, constant: -48),
            retry.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
        ])
        showLoading()
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func showLoading() {
        splash.view.isHidden = false
        errorStack.isHidden = true
    }

    func showFailure() {
        label.text = "Couldn’t load this screen."
        splash.view.isHidden = true
        errorStack.isHidden = false
    }
}

private struct WebViewContainer: UIViewRepresentable {
SWIFT.$sandboxedWebView;
        });
    }

    private function installAndroidReleaseDiagnostics(): void
    {
        /** Keeping symbols inside the libraries prevents AGP from extracting Play's symbol metadata. */
        $this->patchFile(
            $this->buildPath().'/app/build.gradle.kts',
            fn (string $content): string => preg_replace('/^\h*keepDebugSymbols\.add\("\*\*\/\*\.so"\)\R/m', '', $content) ?? $content,
        );

        if (config('nativephp.android.build.obfuscate')) {
            $this->patchFile(
                $this->buildPath().'/app/proguard-rules.pro',
                fn (string $content): string => preg_replace('/^-dontobfuscate\h*\R?/m', '', $content) ?? $content,
            );
        }
    }

    private function syncAndroidBuildMetadata(): void
    {
        $assetsPath = $this->buildPath().'/app/src/main/assets';
        $bundlePath = $assetsPath.'/laravel_bundle.zip';

        if (! is_file($bundlePath)) {
            return;
        }

        $bundle = new ZipArchive;

        if ($bundle->open($bundlePath) !== true) {
            throw new RuntimeException('Could not read the Android Laravel bundle version.');
        }

        $bundledEnvironment = $bundle->getFromName('.env');
        $bundle->close();

        if ($bundledEnvironment === false) {
            throw new RuntimeException('The Android Laravel bundle is missing its environment configuration.');
        }

        $environment = Dotenv::parse($bundledEnvironment);
        $version = (string) ($environment['NATIVEPHP_APP_VERSION'] ?? config('nativephp.version'));
        $versionCode = (string) ($environment['NATIVEPHP_APP_VERSION_CODE'] ?? config('nativephp.version_code'));

        if ($version === '' || ! ctype_digit($versionCode) || (int) $versionCode < 1) {
            throw new RuntimeException('NATIVEPHP_APP_VERSION and NATIVEPHP_APP_VERSION_CODE must be valid before building Android.');
        }

        $versionCode = (int) $versionCode;
        config([
            'nativephp.version' => $version,
            'nativephp.version_code' => $versionCode,
        ]);

        $this->patchFile(
            $this->buildPath().'/app/build.gradle.kts',
            fn (string $content): string => preg_replace(
                [
                    '/versionCode\s*=\s*(?:\d+|REPLACEMECODE)/',
                    '/versionName\s*=\s*(?:".*?"|"REPLACEME")/',
                ],
                [
                    "versionCode = {$versionCode}",
                    "versionName = \"{$version}\"",
                ],
                $content,
            ) ?? $content,
        );

        $bundleMetadataPath = $assetsPath.'/bundle_meta.json';

        if (is_file($bundleMetadataPath)) {
            $metadata = json_decode((string) file_get_contents($bundleMetadataPath), true, flags: JSON_THROW_ON_ERROR);
            $metadata['version'] = $version;
            $metadata['version_code'] = (string) $versionCode;
            file_put_contents($bundleMetadataPath, json_encode($metadata, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)."\n");
        }

        $bundleVersion = $version === 'DEBUG' ? 'DEBUG' : "{$version}b{$versionCode}";

        if ($bundle->open($bundlePath) !== true || ! $bundle->addFromString('.version', "{$bundleVersion}\n") || ! $bundle->close()) {
            throw new RuntimeException('Could not reconcile the Android Laravel bundle version.');
        }
    }

    private function syncIosBuildMetadata(): void
    {
        $assetsPath = $this->buildPath().'/NativePHP';
        $bundlePath = $assetsPath.'/app.zip';

        if (! is_file($bundlePath)) {
            return;
        }

        $project = (string) file_get_contents($this->buildPath().'/NativePHP.xcodeproj/project.pbxproj');

        if (! preg_match('/MARKETING_VERSION = "?([A-Za-z0-9.]+)"?;/', $project, $versionMatch)
            || ! preg_match('/CURRENT_PROJECT_VERSION = ([1-9][0-9]*);/', $project, $codeMatch)) {
            throw new RuntimeException('Could not read the iOS Xcode release version.');
        }

        $version = $versionMatch[1];
        $versionCode = (int) $codeMatch[1];
        $bundle = new ZipArchive;

        if ($bundle->open($bundlePath) !== true) {
            throw new RuntimeException('Could not read the iOS Laravel bundle version.');
        }

        $environment = $bundle->getFromName('.env');

        if ($environment === false) {
            $bundle->close();
            throw new RuntimeException('The iOS Laravel bundle is missing its environment configuration.');
        }

        $environment = preg_replace('/^NATIVEPHP_APP_VERSION(?:_CODE)?=.*\R?/m', '', $environment);
        $environment = rtrim($environment)."\nNATIVEPHP_APP_VERSION={$version}\nNATIVEPHP_APP_VERSION_CODE={$versionCode}\n";

        if (! $bundle->addFromString('.env', $environment) || ! $bundle->close()) {
            throw new RuntimeException('Could not reconcile the iOS Laravel bundle version.');
        }

        $metadataPath = $assetsPath.'/bundle_meta.json';
        $metadata = json_decode((string) file_get_contents($metadataPath), true, flags: JSON_THROW_ON_ERROR);
        $metadata['version'] = $version;
        $metadata['version_code'] = $versionCode;
        file_put_contents($metadataPath, json_encode($metadata, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)."\n");
        file_put_contents($assetsPath.'/bundled.version', $version === 'DEBUG' ? 'DEBUG' : "{$version}b{$versionCode}");
    }

    private function installIosIcon(): void
    {
        $source = public_path('icon.icon');

        if (! is_dir($source)) {
            return;
        }

        $destination = $this->buildPath().'/NativePHP/AppIcon.icon';

        $this->delete($destination);
        $this->copyDirectory($source, $destination);
    }

    private function installIosPrivacyManifest(): void
    {
        $this->copyFile(
            $this->pluginPath().'/resources/ios/PrivacyInfo.xcprivacy',
            $this->buildPath().'/NativePHP/PrivacyInfo.xcprivacy',
        );
    }

    private function installIosDeviceLayout(): void
    {
        $this->patchFile($this->buildPath().'/NativePHP/Bridge/Plugins/NativeUI/NativeUIWebviewRenderer.swift', function (string $content): string {
            if (str_contains($content, 'BuffLayoutWebView(frame:')) {
                return $content;
            }

            [$phpWebView, $sandboxedWebView] = explode('private struct WebViewContainer: UIViewRepresentable {', $content, 2);
            $phpWebView = str_replace('let webView = WKWebView(frame: .zero, configuration: config)', 'let webView = BuffLayoutWebView(frame: .zero, configuration: config)', $phpWebView, $webViewCount);
            $phpWebView = str_replace('        func injectSafeAreaInsets(_ webView: WKWebView) {', <<<'SWIFT'
        func injectSafeAreaInsets(_ webView: WKWebView) {
            (webView as? BuffLayoutWebView)?.updateDeviceLayout(force: true)
SWIFT, $phpWebView, $injectionCount);

            if ($webViewCount !== 1 || $injectionCount !== 1) {
                throw new RuntimeException('Unable to install iOS device layout detection: the web view renderer has changed.');
            }

            return $phpWebView.'private struct WebViewContainer: UIViewRepresentable {'.$sandboxedWebView;
        });
    }

    private function installIosWebViewSurface(): void
    {
        $background = ltrim((string) config('enhanced-splash.ios.background'), '#');
        $red = hexdec(substr($background, 0, 2)) / 255;
        $green = hexdec(substr($background, 2, 2)) / 255;
        $blue = hexdec(substr($background, 4, 2)) / 255;
        $lightBackground = "UIColor(red: {$red}, green: {$green}, blue: {$blue}, alpha: 1)";
        $adaptiveBackground = "UIColor(dynamicProvider: { traits in traits.userInterfaceStyle == .dark ? .black : {$lightBackground} })";
        $surface = <<<SWIFT
        let buffBackground = {$adaptiveBackground}
        webView.backgroundColor = buffBackground
        webView.underPageBackgroundColor = buffBackground
        webView.scrollView.backgroundColor = buffBackground
        // The web content owns pull-to-refresh and its gesture feedback.
        webView.scrollView.bounces = false
        webView.scrollView.alwaysBounceVertical = false
        webView.scrollView.refreshControl = nil
SWIFT;

        $this->patchFile(
            $this->buildPath().'/NativePHP/Bridge/Plugins/NativeUI/NativeUIWebviewRenderer.swift',
            function (string $content) use ($surface, $lightBackground, $adaptiveBackground): string {
                $content = str_replace(
                    <<<'SWIFT'
        webView.scrollView.alwaysBounceVertical = true
        let refreshControl = UIRefreshControl()
        refreshControl.addAction(UIAction { [weak webView] _ in
            webView?.reload()
        }, for: .valueChanged)
        webView.scrollView.refreshControl = refreshControl
SWIFT,
                    '',
                    $content,
                );
                $content = str_replace("            webView.scrollView.refreshControl?.endRefreshing()\n", '', $content);

                if (str_contains($content, 'let buffBackground = UIColor(')) {
                    return str_replace('let buffBackground = '.$lightBackground, 'let buffBackground = '.$adaptiveBackground, $content);
                }

                [$phpWebView, $sandboxedWebView] = explode('private struct WebViewContainer: UIViewRepresentable {', $content, 2);
                $phpWebView = str_replace('        webView.backgroundColor = .clear', $surface, $phpWebView);

                return $phpWebView.'private struct WebViewContainer: UIViewRepresentable {'.$sandboxedWebView;
            },
        );

        $this->patchFile(
            $this->buildPath().'/NativePHP/ContentView.swift',
            function (string $content) use ($surface, $lightBackground, $adaptiveBackground): string {
                $content = str_replace(
                    <<<'SWIFT'
        @objc func refreshWebView(_ refreshControl: UIRefreshControl) {
            webView?.reload()
        }
SWIFT,
                    '',
                    $content,
                );
                $content = preg_replace('/^ +addPullToRefresh\(webView: .*\n/m', '', $content);
                $content = preg_replace('/\n    func addPullToRefresh\([\s\S]*?(?=\n    func addSwipeGestureSupport)/', '', $content);
                $content = str_replace("            webView.scrollView.refreshControl?.endRefreshing()\n", '', $content);

                if (str_contains($content, 'let buffBackground = UIColor(')) {
                    return str_replace('let buffBackground = '.$lightBackground, 'let buffBackground = '.$adaptiveBackground, $content);
                }

                $content = str_replace(
                    "            existingWebView.alpha = 1.0\n",
                    "            existingWebView.alpha = 1.0\n".preg_replace('/^/m', '    ', str_replace('webView.', 'existingWebView.', $surface))."\n",
                    $content,
                );

                return str_replace(
                    '        webView.scrollView.contentInsetAdjustmentBehavior = .never',
                    '        webView.scrollView.contentInsetAdjustmentBehavior = .never'."\n".$surface,
                    $content,
                );
            }
        );
    }

    private function installIosToastPosition(): void
    {
        $this->patchFile(
            $this->buildPath().'/NativePHP/Components/Toast.swift',
            fn (string $content): string => str_replace(
                [
                    '// Position toast at bottom, respecting safe area',
                    'let yPosition = window.frame.height - safeAreaInsets.bottom - toastHeight - 100',
                    'toastLabel.backgroundColor = UIColor.black.withAlphaComponent(0.6)',
                ],
                [
                    '// Keep confirmations clear of bottom banners and navigation.',
                    'let yPosition = safeAreaInsets.top + 16',
                    'toastLabel.backgroundColor = .darkGray',
                ],
                $content,
            ),
        );
    }

    private function installIosTabBarMotion(): void
    {
        $this->patchFile(
            $this->buildPath().'/NativePHP/NativeRender/NativeRootTabsRenderer.swift',
            function (string $content): string {
                if (! str_contains($content, 'let buffSingleSurface')) {
                    $replacements = [
                        '        let owningIdx = highlightedIdx' => <<<'SWIFT'
        // Buff's tabs navigate within one persistent Inertia surface.
        let buffSingleSurface = node.props.getString("tab_presentation_id", default: "") == "buff:glass"
        let owningIdx = buffSingleSurface ? 0 : highlightedIdx
SWIFT,
                        '                    selectedSourceIdentifier: selection,' => '                    selectedSourceIdentifier: buffSingleSurface ? tabHighlight : selection,',
                        '                    requestTabActivation(at: entry.index, tabs: tabs, owningId: owningId)' => <<<'SWIFT'
                    if buffSingleSurface {
                        let tab = tabs[entry.index]
                        NativeElementBridge.sendPressEvent(tab.onPress, nodeId: tab.id)
                    } else {
                        requestTabActivation(at: entry.index, tabs: tabs, owningId: owningId)
                    }
SWIFT,
                    ];

                    foreach ($replacements as $search => $replacement) {
                        $content = str_replace($search, $replacement, $content, $count);
                        if ($count !== 1) {
                            throw new RuntimeException('Could not install iOS tab bar motion: the NativePHP tab bar renderer has changed.');
                        }
                    }
                }

                $content = str_replace(
                    "if let presenter, let context {\n            content\n                .safeAreaInset(edge: .bottom, spacing: 0) {",
                    "if let presenter, let context {\n            content\n                .overlay(alignment: .bottom) {",
                    $content,
                );
                $content = str_replace(
                    ".tint(activeColor)\n        .modifier(ExplicitBarBackgroundModifier(",
                    ".tint(activeColor)\n        .ignoresSafeArea(.container, edges: .horizontal)\n        .modifier(ExplicitBarBackgroundModifier(",
                    $content,
                );
                $content = str_replace(
                    ".toolbar(.hidden, for: .tabBar)\n                .ignoresSafeArea(.container, edges: .bottom)",
                    ".toolbar(.hidden, for: .tabBar)\n                .ignoresSafeArea(.container, edges: [.horizontal, .bottom])",
                    $content,
                );

                if (str_contains($content, 'private var buffTabBarHidden: Bool')) {
                    return $content;
                }

                $replacement = <<<'SWIFT'
private struct HideTabBarOnPushModifier: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    let isRoot: Bool
    let forceHide: Bool
    var hidesOnPush: Bool = true
    var forceShow: Bool = false

    private var buffTabBarHidden: Bool {
        forceHide || (!isRoot && hidesOnPush && !forceShow)
    }

    func body(content: Content) -> some View {
        content
            .toolbar(buffTabBarHidden ? .hidden : .automatic, for: .tabBar)
            .ignoresSafeArea(.container, edges: buffTabBarHidden ? .bottom : [])
            .animation(
                reduceMotion ? nil : .timingCurve(0.22, 1, 0.36, 1, duration: buffTabBarHidden ? 0.35 : 0.4),
                value: buffTabBarHidden
            )
    }
}
SWIFT;

                $patched = preg_replace(
                    '/private struct HideTabBarOnPushModifier: ViewModifier \{.*?\n\}/s',
                    $replacement,
                    $content,
                    1,
                    $count,
                );

                if ($patched === null || $count !== 1) {
                    throw new RuntimeException('Could not install iOS tab bar motion: the NativePHP tab bar renderer has changed.');
                }

                return $patched;
            },
        );
    }

    private function installIosRootPathNormalization(): void
    {
        $this->patchFile(
            $this->buildPath().'/NativePHP/PHPSchemeHandler.swift',
            fn (string $content): string => str_replace(
                '            uri = urlComponents?.percentEncodedPath ?? "/"',
                "            let encodedPath = urlComponents?.percentEncodedPath ?? \"/\"\n            uri = encodedPath.isEmpty ? \"/\" : encodedPath",
                $content,
            ),
        );
    }

    private function installIosSchemeTaskDelivery(): void
    {
        $this->patchFile(
            $this->buildPath().'/NativePHP/PHPSchemeHandler.swift',
            function (string $content): string {
                $original = <<<'SWIFT'
                self.storeSetCookies(from: response)
                completion(.success(response))
SWIFT;
                $replacement = <<<'SWIFT'
                // Deliver on main, serialized with WebKit's scheme-task cancellation.
                self.storeSetCookies(from: response) {
                    completion(.success(response))
                }
SWIFT;

                if (str_contains($content, $replacement)) {
                    return $content;
                }

                if (! str_contains($content, $original)) {
                    throw new RuntimeException('Could not install iOS scheme-task delivery: the NativePHP response handler has changed.');
                }

                return str_replace($original, $replacement, $content);
            },
        );
    }

    private function installIosShortcuts(): void
    {
        $this->patchFile(
            $this->buildPath().'/NativePHP/AppDelegate.swift',
            function (string $content): string {
                if (str_contains($content, 'performActionFor shortcutItem')) {
                    return $content;
                }

                return str_replace(
                    "    static let shared = AppDelegate()\n",
                    <<<'SWIFT'
    static let shared = AppDelegate()

    func application(
        _ application: UIApplication,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        guard let url = URL(string: shortcutItem.type) else {
            completionHandler(false)
            return
        }

        DeepLinkRouter.shared.handle(url: url)
        completionHandler(true)
    }
SWIFT."\n",
                    $content,
                );
            }
        );

        $shortcuts = <<<'PLIST'
	<key>UIApplicationShortcutItems</key>
	<array>
		<dict>
			<key>UIApplicationShortcutItemType</key>
			<string>buff:///?add=choose</string>
			<key>UIApplicationShortcutItemTitle</key>
			<string>Add</string>
			<key>UIApplicationShortcutItemIconType</key>
			<string>UIApplicationShortcutIconTypeCompose</string>
		</dict>
		<dict>
			<key>UIApplicationShortcutItemType</key>
			<string>buff:///?add=food&amp;scan=1</string>
			<key>UIApplicationShortcutItemTitle</key>
			<string>Scan</string>
			<key>UIApplicationShortcutItemIconType</key>
			<string>UIApplicationShortcutIconTypeCapturePhoto</string>
		</dict>
		<dict>
			<key>UIApplicationShortcutItemType</key>
			<string>buff://workouts?add=workout</string>
			<key>UIApplicationShortcutItemTitle</key>
			<string>Add workout</string>
			<key>UIApplicationShortcutItemIconType</key>
			<string>UIApplicationShortcutIconTypeTime</string>
		</dict>
	</array>
PLIST;

        foreach (['Info.plist', '../NativePHP-simulator-Info.plist'] as $plist) {
            $this->patchFile(
                $this->buildPath().'/NativePHP/'.$plist,
                fn (string $content): string => str_contains($content, '<key>UIApplicationShortcutItems</key>')
                    ? $content
                    : str_replace("</dict>\n</plist>", $shortcuts."\n</dict>\n</plist>", $content),
            );
        }
    }

    private function installIosStatusBarStyle(): void
    {
        $statusBar = <<<'PLIST'
	<key>UIStatusBarStyle</key>
	<string>UIStatusBarStyleDefault</string>
	<key>UIViewControllerBasedStatusBarAppearance</key>
	<true/>
PLIST;

        foreach (['NativePHP/Info.plist', 'NativePHP-simulator-Info.plist'] as $plist) {
            $this->patchFile($this->buildPath().'/'.$plist, function (string $content) use ($statusBar): string {
                $content = preg_replace(
                    '~\s*<key>(?:UIStatusBarStyle|UIViewControllerBasedStatusBarAppearance)</key>\s*(?:<string>[^<]*</string>|<(?:true|false)\s*/>)~',
                    '',
                    $content,
                ) ?? $content;

                return str_replace("</dict>\n</plist>", $statusBar."\n</dict>\n</plist>", $content);
            });
        }
    }

    private function installIosSimulatorEntitlements(): void
    {
        $this->patchFile(
            $this->buildPath().'/NativePHP.xcodeproj/project.pbxproj',
            fn (string $content): string => preg_replace_callback(
                '/buildSettings = \{.*?INFOPLIST_FILE = "NativePHP-simulator-Info\.plist";.*?\n\t\t\t\};/s',
                fn (array $matches): string => str_contains($matches[0], 'CODE_SIGN_ENTITLEMENTS')
                    ? $matches[0]
                    : str_replace(
                        "\t\t\t\tCODE_SIGN_STYLE = Automatic;",
                        "\t\t\t\tCODE_SIGN_ENTITLEMENTS = NativePHP/NativePHP.entitlements;\n\t\t\t\tCODE_SIGN_STYLE = Automatic;",
                        $matches[0],
                    ),
                $content,
            ),
        );
    }

    private function installAndroidRefresh(): void
    {
        $this->patchFile(
            $this->buildPath().'/app/build.gradle.kts',
            function (string $content): string {
                if (str_contains($content, 'androidx.swiperefreshlayout:swiperefreshlayout')) {
                    return $content;
                }

                return str_replace(
                    "    implementation(\"androidx.compose.ui:ui-viewbinding\")\n",
                    "    implementation(\"androidx.compose.ui:ui-viewbinding\")\n    implementation(\"androidx.swiperefreshlayout:swiperefreshlayout:1.1.0\")\n",
                    $content
                );
            }
        );

        $this->patchFile(
            $this->buildPath().'/app/src/main/java/com/nativephp/mobile/ui/MainActivity.kt',
            function (string $content): string {
                if (! str_contains($content, 'androidx.swiperefreshlayout.widget.SwipeRefreshLayout')) {
                    $content = str_replace(
                        "import android.webkit.WebView\n",
                        "import android.webkit.WebView\nimport androidx.swiperefreshlayout.widget.SwipeRefreshLayout\n",
                        $content
                    );
                }

                if (! str_contains($content, 'private var swipeRefreshLayout: SwipeRefreshLayout? = null')) {
                    $content = str_replace(
                        "    private var webRenderer by mutableStateOf<com.nativephp.mobile.network.WebRenderer?>(null)\n",
                        "    private var webRenderer by mutableStateOf<com.nativephp.mobile.network.WebRenderer?>(null)\n    private var swipeRefreshLayout: SwipeRefreshLayout? = null\n",
                        $content
                    );
                }

                if (! str_contains($content, 'fun finishPullRefresh()')) {
                    $content = str_replace(
                        "    override fun getWebView(): WebView {\n",
                        "    fun finishPullRefresh() {\n        swipeRefreshLayout?.isRefreshing = false\n    }\n\n    override fun getWebView(): WebView {\n",
                        $content
                    );
                }

                if (! str_contains($content, 'SwipeRefreshLayout(context).apply')) {
                    $content = str_replace(
                        "                                AndroidView(\n                                    factory = { renderer.webView },",
                        "                                AndroidView(\n                                    factory = { context ->\n                                        SwipeRefreshLayout(context).apply {\n                                            swipeRefreshLayout = this\n                                            setColorSchemeColors(android.graphics.Color.rgb(37, 61, 44))\n                                            val webView = renderer.webView\n                                            setOnRefreshListener { webView.reload() }\n                                            (webView.parent as? ViewGroup)?.removeView(webView)\n                                            addView(\n                                                webView,\n                                                ViewGroup.LayoutParams(\n                                                    ViewGroup.LayoutParams.MATCH_PARENT,\n                                                    ViewGroup.LayoutParams.MATCH_PARENT\n                                                )\n                                            )\n                                        }\n                                    },",
                        $content
                    );
                }

                return str_replace(
                    'setOnRefreshListener { webView.reload() }',
                    "// Keep pull-to-refresh and drawer gestures in the WebView.\n                                            isEnabled = false",
                    $content
                );
            }
        );

        $this->patchFile(
            $this->buildPath().'/app/src/main/java/com/nativephp/mobile/network/WebViewManager.kt',
            function (string $content): string {
                if (str_contains($content, 'finishPullRefresh()')) {
                    return $content;
                }

                return str_replace(
                    "                super.onPageFinished(view, url)\n",
                    "                super.onPageFinished(view, url)\n                (context as? MainActivity)?.finishPullRefresh()\n",
                    $content
                );
            }
        );

        $this->info('Delegated Android pull gestures to the WebView.');
    }

    private function installAndroidBackHandler(): void
    {
        $this->patchFile(
            $this->buildPath().'/app/src/main/java/com/nativephp/mobile/ui/MainActivity.kt',
            function (string $content): string {
                if (str_contains($content, '__buffHandleAndroidBack')) {
                    return $content;
                }

                return str_replace(
                    <<<'KOTLIN'
            val web = webRenderer?.webView
            if (web?.canGoBack() == true) {
                web.goBack()
            } else {
                finish()
            }
KOTLIN,
                    <<<'KOTLIN'
            val web = webRenderer?.webView
            if (web == null) {
                finish()
                return@addCallback
            }

            web.evaluateJavascript(
                "(function () { return window.__buffHandleAndroidBack ? window.__buffHandleAndroidBack() : false; })();"
            ) { handled ->
                if (handled != "true") {
                    if (web.canGoBack()) {
                        web.goBack()
                    } else {
                        finish()
                    }
                }
            }
KOTLIN,
                    $content,
                );
            }
        );
    }

    private function installAndroidDeepLinkScheme(): void
    {
        $scheme = (string) config('nativephp.deeplink_scheme');

        if ($scheme === '') {
            return;
        }

        $this->patchFile(
            $this->buildPath().'/app/src/main/java/com/nativephp/mobile/ui/MainActivity.kt',
            fn (string $content): string => str_replace(
                ['nativephp://', 'uri.scheme == "nativephp"'],
                ["{$scheme}://", "uri.scheme == \"{$scheme}\""],
                $content,
            ),
        );
        $this->patchFile(
            $this->buildPath().'/app/src/main/java/com/nativephp/mobile/network/WebViewManager.kt',
            fn (string $content): string => str_replace('nativephp://', "{$scheme}://", $content),
        );
    }

    private function installAndroidAddShortcut(): void
    {
        $this->patchFile(
            $this->buildPath().'/app/src/main/AndroidManifest.xml',
            function (string $content): string {
                $metadata = "            <meta-data\n                android:name=\"android.app.shortcuts\"\n                android:resource=\"@xml/shortcuts\" />\n";

                $content = preg_replace(
                    '/\s*<meta-data\b[^>]*android:name="android\.app\.shortcuts"[^>]*\/>/',
                    '',
                    $content,
                ) ?? $content;

                return preg_replace(
                    '/(<activity\b[^>]*android:name="\.ui\.MainActivity"[\s\S]*?)(\s*<\/activity>)/',
                    "$1\n{$metadata}        </activity>",
                    $content,
                    1,
                ) ?? $content;
            }
        );

        $shortcutsPath = $this->buildPath().'/app/src/main/res/xml/shortcuts.xml';

        if (! is_dir(dirname($shortcutsPath))) {
            mkdir(dirname($shortcutsPath), 0755, true);
        }

        file_put_contents($shortcutsPath, <<<'XML'
<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut
        android:shortcutId="add"
        android:enabled="true"
        android:icon="@mipmap/shortcut_add"
        android:shortcutShortLabel="@string/shortcut_add_short"
        android:shortcutLongLabel="@string/shortcut_add_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="buff:///?add=choose" />
    </shortcut>
    <shortcut
        android:shortcutId="scan"
        android:enabled="true"
        android:icon="@mipmap/shortcut_scan"
        android:shortcutShortLabel="@string/shortcut_scan_short"
        android:shortcutLongLabel="@string/shortcut_scan_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="buff:///?add=food&amp;scan=1" />
    </shortcut>
    <shortcut
        android:shortcutId="workout"
        android:enabled="true"
        android:icon="@mipmap/shortcut_workout"
        android:shortcutShortLabel="@string/shortcut_workout_short"
        android:shortcutLongLabel="@string/shortcut_workout_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="buff://workouts?add=workout" />
    </shortcut>
</shortcuts>
XML
        );

        $this->patchFile(
            $this->buildPath().'/app/src/main/res/values/strings.xml',
            function (string $content): string {
                $strings = [
                    'shortcut_add_short' => 'Add',
                    'shortcut_add_long' => 'Add to Buff',
                    'shortcut_scan_short' => 'Scan',
                    'shortcut_scan_long' => 'Scan barcode',
                    'shortcut_workout_short' => 'Add workout',
                    'shortcut_workout_long' => 'Add workout',
                ];

                foreach ($strings as $name => $value) {
                    if (str_contains($content, "name=\"{$name}\"")) {
                        continue;
                    }

                    $content = str_replace(
                        '</resources>',
                        "    <string name=\"{$name}\">{$value}</string>\n</resources>",
                        $content
                    );
                }

                return $content;
            }
        );

        $this->info('Installed Android Add, Scan, and Add workout shortcut targets.');
    }

    private function patchFile(string $path, callable $patch): void
    {
        if (! is_file($path)) {
            $this->warn("Native refresh target not found: {$path}");

            return;
        }

        $original = file_get_contents($path);
        $patched = $patch($original);

        if ($patched !== $original) {
            file_put_contents($path, $patched);
        }
    }
}
