---
name: buff-store-screenshots
description: Capture Buff's native app screenshots and compose App Store or Google Play images across iPhone, Duo, iPad, Android phones, tablets and foldables. Use for refreshing app marketing screenshots or store image sets, not screenshots of the Buff marketing website or meal/progress photos inside the app.
---

# Buff app screenshots

Capture the current Buff app on simulator/emulator displays. Deliver raw screenshots, adding store compositions or website device frames when requested. Keep capture helpers disposable rather than adding an Artisan command, package script or screenshot subsystem.

## Sources

The app checkout is `/Users/mason/Sites/Buff`; the marketing checkout is its sibling `buff-marketing`. Discover the checkouts if those paths move. Resolve references from this skill's canonical directory in the app checkout, including when reached through a symlink.

Read the app's `AGENTS.md` and `nativephp-mobile` skill before building. Inspect current `routes/web.php`, `app/NativeComponents/NavigationShell.php`, `app/NativeComponents/Layouts/AppLayout.php`, `native-plugins/navigation`, `resources/js/Pages` and `config/native-ui.php`. Buff embeds Laravel and SQLite in NativePHP; do not copy Sitepulse's wrapper or Novogamer's TWA setup. Preserve real platform navigation and safe areas, including iOS's native tab bar.

For framing-only refreshes, reuse the approved raw captures; no native build or simulator work is needed. Store artwork defaults to the approved **Soft** composition and its bundled template/background; keep the full source capture unchanged.

Read [capture and isolated data](references/capture.md) for preparation and native tools, [the device matrix](references/devices.md) for coverage, and [subjects and composition](references/composition.md) for scenes and exports.

## Deliverables

- For app or website screenshots, capture the requested screens and appearances. Website assets use light/dark pairs in `buff-marketing/public/screenshots/`; match existing framing and filenames when replacement is requested.
- For store screenshots, default to the four established subjects: Today, Add food, Weekly roundup and Progress, in light appearance. A complete device set means every default matrix row.
- Include both iPad portrait and landscape in every complete store set (11 variants, 44 screenshots). Verify visible Dynamic Islands on both conventional iPhone profiles and the outer Duo camera cutout using the native masks described in composition; simulator captures can omit them.
- The closed Duo uses its bundled native Xcode bezel and display outline: nearly square corners at the left hinge edge, large rounded right corners, and the actual hinge/button geometry. Place the full device 4% of canvas width below the base layout (about 56px on its 1398px canvas), as approved. Never apply the generic symmetric phone frame to `duo-outer-*`.
- Include camera details on Android frames too: centered phone/outer-fold cutouts, upper-right inner-fold camera, and a tablet lens in the bezel. Use the SDK-derived assets and placement metadata in composition; generic AVD captures remain generic and must not be relabelled as Pixel captures.
- When asked for both orientations or all sizes and orientations, capture each supported portrait and landscape layout. Report unsupported orientations or unavailable targets explicitly. Never manufacture another layout by rotating or stretching a PNG.

Use the user's destination, otherwise a fresh `~/Desktop/buff-screenshots/<timestamp>/` folder. Save images under `raw/<variant>/` and, when requested, `exports/<variant>/`. Include appearance and orientation in variant names, such as `iphone-portrait-light`. Keep temporary source, fixtures, logs and build products outside the output folder. Preserve earlier captures and existing checkout edits.

## Verification and cleanup

Inspect actual raw and exported images for every variant: correct app, subject, appearance, posture, upright content, native chrome, loaded assets, readable charts and expected dimensions. Open and close Add food through the real navigation and verify the return to Home before final capture. A successful command or PNG header alone does not prove the correct screen was captured.

Keep the full raw native display intact. Do not substitute browser pixels or redraw app UI with an image model. Label any explicitly requested browser preview as such. A default complete store set has four raw images per target and four exports per target when composition was requested.

Remove disposable instrumentation and temporary workspaces after copying successful images, including on failure. Restore appearance, orientation, posture, status-bar overrides and changed settings. Follow local native-tool permission rules for uninstall/shutdown actions; preserve shared devices, ordinary Buff installations and existing sessions.

Return image links, completed device/orientation/appearance coverage and blocked targets. Do not claim store acceptance from pixel checks. Capturing screenshots does not authorize uploading, publishing, deploying, purchases or live account changes.
