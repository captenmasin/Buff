# Device coverage

These capture targets follow the existing Sitepulse and Novogamer skills; each is not necessarily a distinct store requirement. Before a store run, check current [Apple specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) and [Google Play preview asset requirements](https://support.google.com/googleplay/android-developer/answer/9866151). Inventory profiles and AVDs and resolve IDs at runtime.

## Default complete set

Dimensions are native full-display pixels, width × height. Use matching export canvases unless another accepted specification is supplied. Verify actual captures rather than relying on profile names.

| Variant | Profile to discover | Posture/orientation | Pixels |
| --- | --- | --- | --- |
| `iphone-large` | iPhone Air or matching profile | Portrait | 1260 × 2736 |
| `iphone` | iPhone 18 Pro | Portrait | 1206 × 2622 |
| `duo-outer` | iPhone Duo | Closed, portrait, outer `primary` | 1398 × 2034 |
| `duo-inner` | Separate iPhone Duo profile | Fully open, landscape, inner `primary-1` | 2853 × 2007 |
| `ipad` | iPad Pro 13-inch (M5) | Portrait, full screen | 2064 × 2752 |
| `ipad-landscape` | iPad Pro 13-inch (M5) | Landscape, full screen after actual native rotation | 2752 × 2064 |
| `android-phone` | Medium_Phone or matching profile | Portrait | 1080 × 1920 |
| `android-tablet` | Buff_Tablet_API37, medium_tablet or matching profile | Landscape | 2560 × 1600 |
| `android-fold-square` | Matching square inner-display AVD | Fully unfolded, square | 2106 × 2106 |
| `android-fold-wide` | Matching 4:3 inner-display AVD | Fully unfolded, landscape | 2688 × 2016 |
| `android-fold-outer` | Matching foldable outer display | Folded, portrait | 1260 × 2016 |

Existing Novogamer AVD names are `Novo_Play_foldable_1_1` and `Novo_Play_foldable_4_3`; they are discovery hints, not Buff prerequisites. Inspect availability and existing sessions before reusing devices. Prefer separate Duo simulators for inner/outer captures. Follow local instructions when creating or reconfiguring shared profiles.

A default complete set has **11 variants and 44 screenshots**: four per row, including both iPad orientations. Check the actual variant names against this table before delivery; a total image count alone can hide an omitted orientation. The folder names for iPad are `ipad-portrait-light` and `ipad-landscape-light`.

The historical Buff store export used 1320 × 2868, matching iPhone 16 Pro Max. Capture a matching native profile when that specific refresh is requested; do not resize another device's pixels to supply it. Historical exports do not establish current store acceptance.

## Additional orientations

When both orientations are requested, inspect current iOS orientation declarations and Android activity support. For supported rectangular displays, swap width and height after actual rotation and relayout. Square displays need no duplicate unless their layout changes. Keep inner/outer foldable displays separate.

Set posture before orientation and take a native preflight image. On Duo, opening can rotate the device or leave the app on the outer screen. Check display enumeration, dimensions and visible navigation together, including after Device Hub restarts. Display power controls do not change hinge posture.

After one deliberate correction, stop a still-failing target and report actual versus expected state. Continue independent targets. Never silently substitute another profile, browser viewport or device's pixels.
