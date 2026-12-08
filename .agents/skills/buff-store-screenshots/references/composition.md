# Subjects and composition

## Store sequence

Use fresh native UI for the four established subjects. Keep identical filenames under each variant's `raw/` and `exports/` directories.

| File | Scene | Default composition heading |
| --- | --- | --- |
| `01-today.png` | Home/Today with populated calories, macros and meals | Calories / & macros |
| `02-add.png` | Actual Add food chooser opened through Add navigation | Search & / log food |
| `03-weekly.png` | Weekly roundup with populated daily values | Weekly / intake |
| `04-progress.png` | Progress with several weeks of weight/measurements | Weight & / measurements |

A slash in the heading column marks the portrait line break; join the lines with a space on wide canvases. These are the approved Soft headings; respect later supplied copy/designs. Add no slogans, eyebrow labels, page-name pills or repetitive helper copy. Additional subjects such as Workouts, quick actions or meal analysis are optional when requested. Stage real UI from isolated fixtures rather than triggering health imports, purchases or paid analysis.

## Visual references

Resolve these paths from the Buff app repository root and inspect relevant images before composing:

- `artifacts/store-screenshots/exports/apple/` and `exports/google-play/`: historical four-image framing examples. Their `manifest.json`/`provenance.json` identify August 2026 browser captures, not current native evidence. Preserve them unless replacement is requested.
- `../buff-marketing/public/screenshots/`: current website light/dark pairs including Today, Add, Workouts, Progress, Weekly, quick actions and Duo. Match relevant device-frame scale and transparent exterior when updating website assets.
- `config/native-ui.php`, `resources/css/app.css`, and `../buff-marketing/src/styles/global.css`: current app/brand appearance. Current acid green is `#B6FF51`, dark ink `#0F1125`; re-read source during a refresh.
- `resources/fonts/IBMPlexSans-Regular.ttf`, `IBMPlexSans-Medium.ttf`, and `../buff-marketing/public/fonts/ibm-plex-sans-*.woff2`: local current fonts. Logo variants are in `../buff-marketing/public/logo*.svg`.

Historical store images use a different display face and old navigation. Do not recreate missing fonts or old UI. If exact reproduction depends on unavailable design assets, report that dependency.

## Store exports

Use deterministic local image/browser composition from the native PNGs. Keep capture adapters, working HTML, render helpers and logs disposable. The approved composition template and design assets below belong to this skill. Do not create or alter Figma files unless requested.

### Approved Soft style

Use **Soft** by default: acid green `#B6FF51`, very faint white Silk highlights, dark ink `#0F1125` IBM Plex Sans 600 headings, and one large upright device with a rounded display. The device extends below the artwork edge in the approved Oversized composition. This intentional artwork crop is allowed; retain the complete untouched native PNG in `raw/`. Preserve the key numbers, chart and Add actions in the visible crop. Do not tilt the handset or return to the rejected dark backgrounds, diagonal panels or thin rectangular screenshot borders.

Inspect [the approved four-image preview](../assets/soft-approved-preview.jpg). Use [the frozen Soft background](../assets/soft-silk-background.png) and [the composition template](../assets/soft-store-template.html) to reproduce it. The full export reference is `/Users/mason/Desktop/Buff Screenshots - 2026-12-08/exports/` when available. The background can fill different artwork aspect ratios; the native capture must always keep its own aspect ratio.

Round the actual display mask as well as the outer bezel. Use the requested **6px top inset inside the display**, filled with the native top-edge colour. Add no horizontal or bottom padding and no additional synthetic safe areas. Keep the native image unchanged; its existing status-bar spacing remains part of the source. Start with generous device rounding, then limit the radius to clear the source's original corner-adjacent status pixels. The template measures that limit for Android/iPad captures; it changes the frame/mask geometry without redrawing or stretching source pixels. Never add a guessed camera island or redraw native chrome.

The approved highlight is a still frame of [Vue Bits Silk](https://vue-bits.dev/backgrounds/silk): white colour and sheen, time `7.2`, scale `0.7`, rotation `-0.55`, wave `0.6`, ripple `0.12`, depth `0.5`, sheen `0.35`, glow `0.05`, noise `0.15`, and shift `[0.7, 0.2]`. It was screened over acid green at **22% opacity** inside an isolated layer. The provided PNG already bakes that result; use it directly, without applying a second blend or opacity. Keep [the source licence](../assets/vue-bits-LICENSE.md) with these assets. No live shader, animation dependency or Vue runtime is needed for exports.

For Android store artwork, shift the original left status-bar clock/notification pixels **8px right at export size**. The template overlays a cropped copy of the source's top-left status area against its sampled background; it leaves the right status icons and app content in place. This is a requested composition adjustment, not a native app change. Preserve the untouched original in `raw/` and verify `statusLeftShift` is 8px on Android (0 elsewhere).

### Android camera framing

Use the SDK-derived artwork in `assets/android-cameras.json`: `android-phone-camera.png`, `android-fold-inner-camera.png`, `android-fold-outer-camera.png` and `android-tablet-camera.png`. They are extracted from installed Android SDK skins, including their original lens pixels/alpha. The phone and closed-fold references use centered display cutouts; the open-fold reference has an upper-right camera. The tablet reference has its lens in the top landscape bezel, outside the display.

These captures use generic AVDs without a hardware skin. The supplied camera art is an explicitly requested marketing-frame detail, not evidence that the app was captured on the referenced Pixel devices. Keep the raw display dimensions/aspect ratio and variant names; never rename generic captures as Pixel captures or resize them to imply a different native layout. Use existing native hardware pixels when a future capture already includes them rather than adding a second camera.

Pass the appropriate metadata entry as `androidCamera`, replacing `asset` with an `image` data URL. Select `phone` for `android-phone-*`, `fold-outer` for `android-fold-outer-*`, `fold-inner` for the square/wide inner variants and `tablet` for `android-tablet-*`. The generic capture's actual status glyph bounds set camera height and vertical alignment, so a high-density SDK camera does not end up oversized or down in the app header. Center phone/outer cameras horizontally; keep the inner camera in the upper-right with at least 8px clearance before the right status icons. The native screenshot itself is unchanged. The tablet lens fits within the existing bezel. Inspect every subject for sharp, visible camera art and clear status text, including blurred Add backgrounds.

### Closed Duo frame shape

For `duo-outer-*`, use the bundled `assets/duo-outer-device-frame.png`, `assets/duo-outer-display-mask.png` and geometry in `assets/duo-outer-frame.json`. These come from Xcode's `phone15.devicechrome` bezel/button PDFs, `chrome.json` anchors and the Duo device profile's native framebuffer outline. The hinge edge has nearly square left corners; the opposite edge has large rounded right corners. Preserve the hinge rail and native buttons. A generic rounded rectangle with four equal radii is incorrect for the closed Duo.

Pass a `deviceFrame` object containing the JSON geometry, replacing its `image` and `mask` filenames with the corresponding data URLs. The template uses the actual bezel pixels and alpha display mask at their recorded scale/insets. It keeps the native app image's aspect ratio, the requested 6px top inset and the independent Duo camera mask. The 6px inset shifts content within the fixed native display viewport; the bottom remains outside the approved oversized artwork crop. Do not stretch the bezel to fit the app image or reuse this closed-device frame on the open Duo.

Inspect the closed Duo against the real device shape, including the left hinge and upper-right camera, for every subject. A correctly positioned camera alone does not verify the frame silhouette.

Place the closed Duo 4% of canvas width below the base layout position (about 56px on the 1398px-wide artwork). This gives the two-line heading more space above the device. Move the entire hardware frame and display together; keep the heading and internal 6px display inset in place.

Use [the approved Duo preview](../assets/duo-outer-approved-preview.jpg) to check this shape and spacing when regenerating the complete set.

### Apple hardware cutouts

The rounded marketing device must include the appropriate native camera cutout. A rectangular simulator capture with `--mask=ignored` can omit it even when the app is correct. Bundle a device-specific transparent black mask at the exact native display dimensions: `assets/iphone-hardware-mask.png` for iPhone 18 Pro (1206 × 2622), `assets/iphone-large-hardware-mask.png` for iPhone Air (1260 × 2736), and `assets/duo-outer-hardware-mask.png` for closed Duo (1398 × 2034). These masks come from native simulator pixels; inspect their source bounds when changing profiles. See `assets/hardware-masks.json` for provenance.

Pass the matching mask to the template as `hardwareMask`. It verifies dimensions and skips the overlay when the native screenshot already contains the opaque cutout, avoiding doubled islands. Keep the mask aligned with the native image, including the approved 6px top inset. Do not use a centered island on Duo: its outer camera is in the upper-right corner. The inner Duo camera is hidden when inactive, so leave inner screenshots clear; see [Apple's Duo anatomy](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo). iPad has no in-display island.

When refreshing a mask, take same-display native `--mask=black` and `--mask=ignored` captures after the device is visibly ready. Isolate only the enclosed camera/island pixels and preserve their native coordinates and edge alpha; exclude exterior rounded corners and app/status content. An existing clear native island on a uniform status background is also a valid source. Never infer hardware shape from a generic CSS pill or circle. Keep all raw app captures unchanged and inspect every final Apple image for missing, misplaced or doubled cutouts.

### Render the template

Make a disposable copy of `soft-store-template.html` for each capture. Replace `__FONT_DATA_URL__` with the local IBM Plex Sans 600 WOFF2 as a data URL. Replace `__CAPTURE_CONFIG__` with JSON containing:

- `width`, `height`: actual native PNG dimensions, also used for the export canvas.
- `variant`: device variant name, including `android` or `ipad` prefixes where applicable.
- `capture`, `background`: data URLs for the native PNG and frozen Soft background.
- `headings`: the two strings from the approved sequence above.
- `hardwareMask`: matching transparent native hardware mask data URL, required for `iphone-*` and `duo-outer-*` variants; omit for other devices.
- `deviceFrame`: native bezel geometry and `image`/`mask` data URLs from `assets/duo-outer-frame.json`, required for `duo-outer-*`; omit for other devices.
- `androidCamera`: matching entry from `assets/android-cameras.json` with an `image` data URL, required for `android-*`; omit for Apple devices.

Escape `<` in embedded JSON. Wait for `window.artworkReady` before saving the artwork; it waits for fonts/images and returns the measured frame/title bounds and capture ratio. Verify those bounds and the intended scene, not just command success. Both `displayInset` and `paddingTop` must be exactly 6px; inspect the top edge at useful size to catch added space or clipped status text. Portrait uses the approved large two-line heading and bottom-bleeding phone. Square/tablet canvases adapt the scale; wide canvases use a single-line heading above the large native display. The template preserves aspect ratios and heading clearance while applying the same style across the matrix.

Export store compositions as opaque 8-bit RGB PNGs and check current store file-size limits. Create a feature graphic only when requested. Raw-only work needs no marketing heading/frame.

## Website exports and acceptance

For `buff-marketing/public/screenshots/`, inspect the consuming component and appearance pair. Preserve established bounds, aspect ratio, bezel, transparent exterior and WebP format. The opaque store PNG rule does not apply to website frames. Replace website files only when requested.

Inspect every raw and final image at useful viewing size: intended fixture date, data, subject, current platform navigation, appearance/posture and readable charts. Verify dimensions/format/alpha policy, preserved capture aspect ratio, visibly rounded screens and clear key content; allow only the approved intentional bottom crop in store artwork. Check coverage counts against the requested matrix. Report incomplete variants; automated format checks alone do not establish visual quality or store acceptance.
