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

Inspect [the approved four-image preview](../assets/soft-approved-preview.jpg). Use [the frozen Soft background](../assets/soft-silk-background.png) and [the composition template](../assets/soft-store-template.html) to reproduce it. The full export reference is `~/Desktop/buff-screenshots/2026-12-07-soft/exports/` when available. The background can fill different artwork aspect ratios; the native capture must always keep its own aspect ratio.

Round the actual display mask as well as the outer bezel. Keep the source screenshot flush against the display edge: **no internal padding, synthetic safe areas or added colour bands**. The raw screenshot already contains its native status-bar spacing. Start with generous device rounding, then limit the radius to clear the source's original corner-adjacent status pixels. The template measures that limit for Android/iPad captures; it changes the frame/mask geometry, never the source pixels or their spacing. Never add a guessed camera island or redraw native chrome.

The approved highlight is a still frame of [Vue Bits Silk](https://vue-bits.dev/backgrounds/silk): white colour and sheen, time `7.2`, scale `0.7`, rotation `-0.55`, wave `0.6`, ripple `0.12`, depth `0.5`, sheen `0.35`, glow `0.05`, noise `0.15`, and shift `[0.7, 0.2]`. It was screened over acid green at **22% opacity** inside an isolated layer. The provided PNG already bakes that result; use it directly, without applying a second blend or opacity. Keep [the source licence](../assets/vue-bits-LICENSE.md) with these assets. No live shader, animation dependency or Vue runtime is needed for exports.

### Render the template

Make a disposable copy of `soft-store-template.html` for each capture. Replace `__FONT_DATA_URL__` with the local IBM Plex Sans 600 WOFF2 as a data URL. Replace `__CAPTURE_CONFIG__` with JSON containing:

- `width`, `height`: actual native PNG dimensions, also used for the export canvas.
- `variant`: device variant name, including `android` or `ipad` prefixes where applicable.
- `capture`, `background`: data URLs for the native PNG and frozen Soft background.
- `headings`: the two strings from the approved sequence above.

Escape `<` in embedded JSON. Wait for `window.artworkReady` before saving the artwork; it waits for fonts/images and returns the measured frame/title bounds and capture ratio. Verify those bounds and the intended scene, not just command success. Both `displayInset` and `paddingTop` must be zero; inspect the top edge at useful size to catch added space or clipped status text. Portrait uses the approved large two-line heading and bottom-bleeding phone. Square/tablet canvases adapt the scale; wide canvases use a single-line heading above the large native display. The template preserves aspect ratios and heading clearance while applying the same style across the matrix.

Export store compositions as opaque 8-bit RGB PNGs and check current store file-size limits. Create a feature graphic only when requested. Raw-only work needs no marketing heading/frame.

## Website exports and acceptance

For `buff-marketing/public/screenshots/`, inspect the consuming component and appearance pair. Preserve established bounds, aspect ratio, bezel, transparent exterior and WebP format. The opaque store PNG rule does not apply to website frames. Replace website files only when requested.

Inspect every raw and final image at useful viewing size: intended fixture date, data, subject, current platform navigation, appearance/posture and readable charts. Verify dimensions/format/alpha policy, preserved capture aspect ratio, visibly rounded screens and clear key content; allow only the approved intentional bottom crop in store artwork. Check coverage counts against the requested matrix. Report incomplete variants; automated format checks alone do not establish visual quality or store acceptance.
