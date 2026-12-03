# PURE motion preview — saved handoff

Date: December 3, 2026, America/Toronto.

## User's current instruction

Finish the reel-informed animated preview, save progress, and stop for the night. Dimitri will review after sleeping. Do not deploy this motion work to the production store before he reviews the concrete preview. Do not ask him to review or approve it during this call.

The existing production effects were too subtle or missing on his phone. Source code or a successful deployment does not establish that the visual requirement is satisfied. A real iPhone review remains necessary.

## Source and preview branch

- Repository: `dimasergei/PURE`
- Review branch: `preview/reel-motion-review-20261203`
- Base preview commit: `6578203f2e8a2c977c93cfbfbb0911ff9e2c1fb2`
- Production observed before this work: `9eaa2d01832ef23c9264a6bfba87cf71b8a94a31`
- Production URL: https://getpurelabs.com/
- The base preview already included the completed membership-card film.

## Reels actually reviewed

| Reference | Observed behavior | Adaptation in this preview |
| --- | --- | --- |
| https://www.instagram.com/reel/DaqsZgFxUcP/ — jerrythewebdev | A dominant 3D object, strong composition/camera changes, foreground panels and oversized type moving through the scene | One continuous scroll story, large foreground vial movement, changing type and composition |
| https://www.instagram.com/reel/DYr8GEtKQdI/ — textura.us | A luminous point-cloud ribbon curves upright, rotates and becomes a broad undulating field | A monochrome, continuously moving projected particle ribbon behind the product; visible before scrolling |
| https://www.instagram.com/reel/DZdm6efTLJA/ — _castimedia | A particle-ring form opens into content panels; the selected panel comes forward and adjacent panels recede | Vial cap/neck/body separation and reassembly, followed by a spatial four-product carousel |
| https://www.instagram.com/reel/DgLq5V2BY4X/ — marcelodesignxh | Montage labeled Transition as Scroll, Live 3D Hero, Spatial Browsing and Touchable Surface | Scroll-driven chapters, a moving hero environment, swipe/arrow product selection, touch press and material-light response |

The reference pages were viewed at several playback positions. No claim is made to know their underlying code or render engines.

## Concrete changes in the corrected preview

- The primary hero button enters the Form chapter at progress `.27`, instead of jumping directly to Collection and skipping the strongest assembly motion.
- The mobile scroll cue remains visible.
- The sticky stage uses `overflow:clip`. Browser inspection found that `overflow:hidden` permitted an internal `scrollTop` of 220px after a chapter tap, shifting every absolute child upward and cropping the cap. The masks were not the cause.
- Short landscape layouts use the actual viewport height and keep chapter and product controls visible. Hero and Form move to the right of the copy in these layouts.
- A visible play recovery is available if membership-card autoplay is blocked. Reduced Motion and Data Saver remain respected.
- A phone-layout review page provides 390 × 844, 844 × 390 and 640 × 390 viewport frames for browser inspection.
- All changes are scoped to the isolated motion preview.

## Important implementation limits

- The vial is the approved photograph, split into masked layers and transformed in CSS. It is not a full geometric 3D product model.
- The particle field is a projected canvas scene. It does not require hover to move.
- Browser phone-layout inspection is not a physical iPhone/Safari test.
- Main motion is driven by scroll and touch. Reduce Motion intentionally presents the static accessible alternative.
- No checkout, order, cart, account or production settings were changed by this preview work.

## Resume here

1. Open the final corrected preview URL saved below and let Dimitri compare it on his phone when he returns.
2. Ask which of the proposed transitions meet the desired intensity; avoid repeating the earlier agreement or treating code presence as completion.
3. Adjust the preview based on that feedback. Only after explicit review approval should this direction be integrated into the live storefront and checked against commerce/mobile flows.

Deployment and verification details will be recorded after the corrected build completes.
