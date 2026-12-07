# Native capture and demo data

## Isolated installation

Use the current source, including user edits, in a disposable copy outside the deliverable folder. Preserve relative Composer path repositories under `native-plugins`. Exclude `.git`, `.pnpm-store`, existing screenshots/artifacts, private storage and ordinary SQLite databases when copying; package-store traversal can dominate copy time. Read local build instructions and installed command help; do not edit generated native sources or change dependencies to make capture easier.

Resolve the ordinary identity from configuration (`.env.example` currently gives `com.spacemancodes.buff`). Use a separate capture identity such as `com.spacemancodes.buff.screenshots` and separate deep-link scheme in the disposable copy. Verify the built identity before installing. Set `NATIVEPHP_APP_VERSION=DEBUG` only in that copy so rebuilt bundles are extracted at launch. Keep the real `.env`, signing setup and ordinary installation unchanged.

Build current web assets with the existing package command because the native shell still embeds web content. Read `php artisan native:run --help`, then use the documented noninteractive debug build against an explicit simulator/emulator ID. One build per platform/checkout at a time; no watch process or external PHP server is required. Reuse an ordinary installation read-only only if it already contains an authorized suitable scene.

Establish isolation before fixtures or launch: separate device-local SQLite, fake/local account state, fake queue/mail and blocked outbound requests. Stub automatic sync/outboxes, analytics, reminders, health imports, image uploads, analysis, ads and purchase/receipt calls in the disposable copy. Inspect current services/middleware rather than inventing session fields or relying solely on an unreachable API URL. Fixtures that can later sync are not isolated.

Inspect current models/migrations/controller props. NativePHP runs migrations at launch: use a temporary seed migration only in the disposable copy to populate its separate installation. Desktop `db:seed` does not seed the device. Do not overwrite and restore the user's database as a capture strategy, even though historical Buff provenance used that method.

Choose a consistent fixture date and Europe/London timezone. Populate fictional goals, preferences, meals, workouts, the preceding week and several weeks of body metrics. Use plausible portions/macros and let the app calculate totals/charts. Use fictional or approved imagery; no body photos are required for the default set. Do not present a mocked health connection, entitlement or analysis result as proof of a real integration.

Capture devices sequentially and stop this session's completed devices before booting the next. Inventory RAM/swap as well as disk space; several iOS simulators plus Android emulators and native builds can overwhelm this Mac. Obtain the local skill's required permission before temporarily shutting down devices that predated the session, and restore their boot state afterward.

## Navigation and readiness

Launch the real `/native` shell. Inspect `NavigationShell` deep-link handling before driving routes: it currently accepts internal destinations, maps `/add?mode=...`, and maintains `native_shell` / `native_view` state. Use the capture build's own scheme and supported navigation. For reproducible iOS scenes, cold-launch the native route with an encoded internal destination, for example `buffshots://native?destination=%2Fprogress`; ordinary hot links can leave the previous screen visible. Wait for the actual subject after cold launch rather than a fixed short delay. Browser query flags alone cannot reproduce native chrome.

Read [the QA handoff](../../../../docs/qa-handoff.md) before attaching inspection tools. It records iOS crashes associated with WebKit/JavaScriptCore inspection and says not to attach that inspection again; Android protocol probing also has crash warnings. Use native controls, screenshots or a disposable capture adapter instead of copying Novogamer's remote-page inspection procedure.

Wait for bundle extraction, navigation, fonts, images and transitions. Native cold launches can take tens of seconds. OCR can help identify subjects, but inspect the actual image: sparse-text OCR (`--psm 11` with Tesseract) handles tablet/multicolumn layouts better, and a false OCR failure does not invalidate a visibly correct screen. Dismiss keyboards, permission sheets, developer overlays and sync banners. Verify Home, Add food, Weekly and Progress in the real shell, including an Add open/close round trip. Use current app/system appearance settings for light/dark pairs, saving prior settings.

## iOS

Discover IDs with `xcrun simctl list devices available --json`. Record existing boot state and any settings changed. Inspect current native screenshot command help and pass explicit devices rather than an arbitrary `booted` target.

Enumerate with `xcrun simctl io <udid> enumerate`; set actual rotation and posture through available Device Hub/computer-use controls. Capture the intended full display:

```sh
xcrun simctl io <udid> screenshot --display=<display> --mask=ignored <raw.png>
```

Use `primary-1` only after verifying the open inner display. For a requested visible camera cutout, use the native black mask rather than drawing a guessed circle. If framing requires transparent exterior corners, use a corresponding alpha-mask capture to distinguish boundary-connected exterior pixels from enclosed camera pixels. Preserve originals.

## Android

Read the Android CLI skill when using that CLI and inspect current help. Discover AVDs and map them to serials with `adb devices -l`. Buff's embedded NativePHP app does not need Chrome/TWA verification or Digital Asset Links.

Save binary `adb -s <serial> exec-out screencap -p` output directly as PNG. For foldables, select posture/orientation, wake/unlock, and inspect `adb -s <serial> shell dumpsys SurfaceFlinger --display-id`. Resolve the actual physical inner/outer display ID, preserving its 64-bit value as a string, then capture with `adb -s <serial> exec-out screencap -d <physical-id> -p`.

Allow folding to finish before launching the next subject; a configuration change can recreate the activity or return to the launcher. Verify the app is foregrounded on the active display, then cold-launch its native deep link if needed.

Use native layout/tap controls where available. Check the framebuffer for expected dimensions, posture, Buff navigation and absent system dialogs. Restore changed sensor, timeout and demo/status-bar settings. Do not add simulated bars to native captures.

## Blockers and cleanup

If separate identity or data isolation cannot be established, stop that capture path and report the concrete blocker. Do not seed live health data, reset credentials or transfer account sessions. Continue independent supported targets.

Remove temporary adapters, fixtures, forwards and workspaces after copying successful images, including on failure. Follow local native-tool approval rules for uninstall/shutdown; preserve ordinary installations and shared devices. Restore changed settings. Retain user output without hidden fixture or re-render archives.
