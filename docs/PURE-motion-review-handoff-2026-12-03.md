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
- The sticky stage uses `overflow:clip`. Browser inspection found that `overflow:hidden` permitted an internal `scrollTop` of 220px after a chapter tap, shifting every absolute child upward and cropping the cap. The separated photos also exposed a 3D compositing issue: masked layers occluded other parts at their full rectangular bounds. Each part now moves as its own scene object, and transparent layers use flat stacking with explicit depth order. Percentage masks are self-contained, and the lifted cap stays below the fixed header.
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

## Saved review result

- Preview code commit: `fa76a30090619d91f22eb9e660106e0e596ef87b`
- Preview deployment: `dpl_D34SuveQBRd28RBmfMFvhbmAEoaT` — READY, preview environment
- Canonical preview: https://pure-5ivvskamu-dimasergeis-projects.vercel.app/motion-review
- Phone layout review: https://pure-5ivvskamu-dimasergeis-projects.vercel.app/motion-review-device.html
- Vercel protects previews. A temporary review link is supplied in the chat; if it expires, use the connected Vercel get-access tool to generate another link for the exact deployment above. Do not disable project protection. Do not put share secrets into this repository.

## Verification record

- Full local `npm run build` completed successfully, including the existing project build gates and test suites.
- Changed JavaScript passed syntax checks; the preview builder produced both the main page and phone-layout page.
- Browser inspection verified the visible mobile scroll cue, chapter navigation with internal stage scroll fixed at zero, the spatial collection and product selection, and the membership film playing with readyState 4 and advancing currentTime.
- 390 × 844 portrait and 640 × 390 landscape were visually inspected. The 640 × 390 chapter footer occupied y331–382, fully inside the 390px viewport.
- Final preview deployment is READY. Desktop and 390 × 844 phone-layout screenshots confirmed all three separated parts visible at progress 27%, with the cap below the header. The collection restores complete photographs. No application console errors were observed in the final preview inspection (browser-extension metadata messages were excluded).
- No physical iPhone/Safari session was available. Do not claim one was tested.
- Switching viewport orientation late in the story can move the current scroll position into the ending section; the Replay link returns to the beginning. Preserve scroll progress on orientation change in a later pass if Dimitri chooses this direction.
- Production alias was rechecked and remained on `dpl_3cVhLS2RQjT4dKY2Hgdv7DRfbZXA` (commit `9eaa2d0`). No production promotion or commerce writes occurred.

## Local continuation

The isolated checkout is `/workspace/scratch/5e8749bbcea0/pure-motion-preview`. Build-generated files are present locally but were deliberately excluded from the preview commits. The durable source of truth is the GitHub preview branch and commits above. The main implementation lives in `obsidian/motion-review.cjs`, `motion-review.css`, `motion-review.js`, and `motion-field.js`.


## End of session

Dimitri requested sleep after this preview was completed. Stop here with the preview saved; next interaction should begin with this specific preview, not another search for the original agreement. A voice-mode close control was not available to the assistant; the user needs the app End control. No review approval has been given for production rollout.
