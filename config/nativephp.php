<?php

return [

    /*
    |--------------------------------------------------------------------------
    | App Version Name
    |--------------------------------------------------------------------------
    |
    | This is the human-readable version of your app (e.g. "1.0.0"). It is
    | used as the versionName in Android builds and may be displayed in
    | the app or console to determine the current app release version.
    |
    */

    'version' => env('NATIVEPHP_APP_VERSION', '1.0.0'),

    /*
    |--------------------------------------------------------------------------
    | App Version Code
    |--------------------------------------------------------------------------
    |
    | This is the internal numeric version code used for Play Store builds.
    | It must increase with every release. This is used as versionCode in
    | Android builds and is required for publishing updates to the store.
    |
    */

    'version_code' => env('NATIVEPHP_APP_VERSION_CODE', 1),

    /*
    |--------------------------------------------------------------------------
    | App ID
    |--------------------------------------------------------------------------
    |
    | This is the unique ID of your application used by Android to identify
    | the app package. It is typically written in reverse domain format,
    | such as "com.nativephp.app".
    |
    */

    'app_id' => env('NATIVEPHP_APP_ID'),

    /*
    |--------------------------------------------------------------------------
    | Deeplink Scheme
    |--------------------------------------------------------------------------
    |
    | The deep link scheme to use for opening your app from URLs. For
    | example, using the scheme "buff" allows links like:
    | buff://some/path to open the app directly.
    |
    */

    'deeplink_scheme' => env('NATIVEPHP_DEEPLINK_SCHEME', 'buff'),

    /*
    |--------------------------------------------------------------------------
    | Deeplink Host
    |--------------------------------------------------------------------------
    |
    | The domain name to associate with verified HTTPS links and NFC tags.
    | This allows URLs like https://your-host.com/path to open your app
    | when tapped from an NFC tag or clicked from the browser.
    |
    */

    'deeplink_host' => env('NATIVEPHP_DEEPLINK_HOST'),

    'permissions' => [
        'NSCameraUsageDescription' => 'Buff uses the camera to scan food barcodes and take meal and progress photos.',
    ],

    /*
    |--------------------------------------------------------------------------
    | Start URL
    |--------------------------------------------------------------------------
    |
    | The initial URL/path to load when the app starts. This should be a
    | path relative to the app root (e.g., "/dashboard", "/onboarding").
    | If not set, the app will load the root path ("/").
    |
    */

    'start_url' => env('NATIVEPHP_START_URL', '/native'),

    /*
    |--------------------------------------------------------------------------
    | Environment Keys to Clean Up
    |--------------------------------------------------------------------------
    |
    | These are keys that will be removed from the .env file during app
    | bundling to prevent secrets or development credentials from being
    | leaked. Wildcards are supported (e.g. AWS_* or *_SECRET).
    |
    */

    'cleanup_env_keys' => [
        'APP_KEY',
        'APP_PREVIOUS_KEYS',
        'ANDROID_KEY*',
        'APP_STORE_API_*',
        'AWS_*',
        'GITHUB_*',
        'DO_SPACES_*',
        'GOOGLE_SERVICE_*',
        'IOS_*',
        'NATIVEPHP_DEVELOPMENT_TEAM',
        '*_PASSWORD',
        '*_SECRET',
        'DB_PASSWORD',
        'DB_USERNAME',
    ],

    /*
    |--------------------------------------------------------------------------
    | Files to Exclude Before Bundling
    |--------------------------------------------------------------------------
    |
    | These files and folders will be removed before the final bundle is
    | built for production. You may use glob/wildcard patterns here to
    | skip unnecessary assets like logs, sessions, or temp data.
    |
    */

    'cleanup_exclude_files' => [
        'credentials',
        'native-plugins/*/vendor',
        'public/hot',
        'storage/app/paraframe-tmp',
        'storage/app/ui-review',
        'storage/app/private',
        'storage/framework/sessions',
        'storage/framework/cache',
        'storage/framework/testing',
        'storage/inertia-devtools',
        'storage/logs/laravel.log',
    ],

    /*
    |--------------------------------------------------------------------------
    | Runtime Configuration
    |--------------------------------------------------------------------------
    |
    | Controls the persistent PHP runtime behavior. In 'persistent' mode,
    | Laravel boots once and the kernel is reused across requests (~5-30ms
    | per dispatch instead of ~200-300ms). Falls back to 'classic' mode
    | (full init/shutdown per request) if persistent boot fails.
    |
    */

    'runtime' => [
        'mode' => 'persistent', // 'classic' or 'persistent'
        'reset_instances' => true,
        'gc_between_dispatches' => false,
    ],

    'android' => [
        'gradle_jdk_path' => env('NATIVEPHP_GRADLE_PATH'),
        'android_sdk_path' => env('NATIVEPHP_ANDROID_SDK_LOCATION'),
        'emulator_path' => env('ANDROID_EMULATOR'),
        '7zip-location' => env('NATIVEPHP_7ZIP_LOCATION', 'C:\\Program Files\\7-Zip\\7z.exe'),

        /*
        |--------------------------------------------------------------------------
        | Android SDK Versions
        |--------------------------------------------------------------------------
        |
        | Configure the Android SDK versions for your app build. These control
        | which Android versions your app can run on and which APIs are available.
        |
        | compile_sdk: The SDK version used to compile your app (latest features)
        | min_sdk:     The minimum Android version your app supports
        | target_sdk:  The SDK version your app is designed and tested for
        |
        */
        'compile_sdk' => env('NATIVEPHP_ANDROID_COMPILE_SDK', 36),
        'min_sdk' => env('NATIVEPHP_ANDROID_MIN_SDK', 33),
        'target_sdk' => env('NATIVEPHP_ANDROID_TARGET_SDK', 36),

        /*
        |--------------------------------------------------------------------------
        | Status Bar Style
        |--------------------------------------------------------------------------
        |
        | Set the color of the status bar and navigation bar icons.
        | Options: 'auto'  - Auto-detect from system theme (recommended)
        |          'light' - Light/white icons
        |          'dark'  - Dark icons
        |
        */
        'status_bar_style' => 'auto',

        /*
        |--------------------------------------------------------------------------
        | Android Build Configuration
        |--------------------------------------------------------------------------
        |
        | These options control how your Android app is built and optimized.
        | The defaults maintain current behavior while allowing customization
        | for production builds, debugging, and app store optimization.
        |
        */
        'build' => [
            // R8/ProGuard Configuration - currently disabled
            'minify_enabled' => env('NATIVEPHP_ANDROID_MINIFY_ENABLED', false),
            'shrink_resources' => env('NATIVEPHP_ANDROID_SHRINK_RESOURCES', false),
            'obfuscate' => env('NATIVEPHP_ANDROID_OBFUSCATE', false),

            // Debug Symbol Configuration - currently enabled
            'debug_symbols' => env('NATIVEPHP_ANDROID_DEBUG_SYMBOLS', 'FULL'),
            'generate_mapping_files' => env('NATIVEPHP_ANDROID_MAPPING_FILES', false),
            'mapping_file_path' => env('NATIVEPHP_ANDROID_MAPPING_PATH', 'build/outputs/mapping/release/'),

            // ProGuard Rules - currently disabled
            'keep_line_numbers' => env('NATIVEPHP_ANDROID_KEEP_LINE_NUMBERS', false),
            'keep_source_file' => env('NATIVEPHP_ANDROID_KEEP_SOURCE_FILE', false),
            'custom_proguard_rules' => env('NATIVEPHP_ANDROID_CUSTOM_PROGUARD_RULES', []),

            // Build Performance - using Gradle defaults
            'parallel_builds' => env('NATIVEPHP_ANDROID_PARALLEL_BUILDS', true),
            'incremental_builds' => env('NATIVEPHP_ANDROID_INCREMENTAL_BUILDS', true),
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Development Server Configuration
    |--------------------------------------------------------------------------
    |
    | Configuration for the NativePHP development server that allows hot
    | reloading of mobile applications during development.
    |
    */

    'server' => [
        // HTTP server port for serving the app
        'http_port' => env('NATIVEPHP_HTTP_PORT', 3000),

        // WebSocket server port for hot reload communication
        'ws_port' => env('NATIVEPHP_WS_PORT', 8081),

        // Service name advertised on the network
        'service_name' => env('NATIVEPHP_SERVICE_NAME', 'NativePHP Server'),

        // Service type for mDNS advertisement
        'service_type' => '_http._tcp',

        // Public directory to serve (relative to Laravel root)
        'public_path' => env('NATIVEPHP_PUBLIC_PATH', 'public'),

        // Build output directory (where the ZIP will be created)
        'build_path' => env('NATIVEPHP_BUILD_PATH', 'storage/app/native-build'),

        // Automatically open browser with QR code when server starts
        'open_browser' => env('NATIVEPHP_OPEN_BROWSER', true),

        // Watch these directories for changes
        'watch_paths' => [
            'app',
            'resources',
            'routes',
            'public/build',
        ],

        // File extensions to watch for changes
        'watch_extensions' => ['php', 'blade.php', 'js', 'css', 'ts', 'vue', 'json'],
    ],

    /*
    |--------------------------------------------------------------------------
    | Hot Reload Configuration
    |--------------------------------------------------------------------------
    */
    'hot_reload' => [
        'watch_paths' => [
            'app',
            'resources',
            'routes',
            'config',
            'public',
        ],

        'exclude_patterns' => [
            '\.git',
            'storage',
            'tests',
            'nativephp',
            'credentials',
            'node_modules',
            '\.swp',
            '\.tmp',
            '~',
            '\.log',
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Device Orientation Support
    |--------------------------------------------------------------------------
    |
    | Configure which orientations your app supports on different devices.
    | This will be applied during the build process to set appropriate
    | constraints in Info.plist and AndroidManifest.xml.
    |
    | If all orientations are false for a platform, the build will fail.
    |
    */
    'ipad' => true,

    'orientation' => [
        'iphone' => [
            'portrait' => true,
            'upside_down' => false,
            'landscape_left' => false,
            'landscape_right' => false,
        ],
        'android' => [
            'portrait' => true,
            'upside_down' => false,
            'landscape_left' => false,
            'landscape_right' => false,
        ],
    ],
];
