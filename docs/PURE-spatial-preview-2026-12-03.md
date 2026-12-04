# PURE spatial scroll preview — December 3, 2026

## Scope and release boundary

This preview implements the connected sequence requested during the December 3
review. It builds on `17d9bf992542fb908515d96d283c3375036d8e3e` in
`dimasergei/PURE`. Production promotion requires the user's review of this
preview; this branch is not a production release.

## Choreography

- A single rounded geometric vial occupies the hero and the first carousel
  position. It initially presents its plain black back, then physically turns
  to reveal the curved front label as it travels into the carousel. Its
  geometry, cap, materials, and product identity are shared across the handoff.
- Four geometric carousel vials leave horizontally with subtle individual
  departure offsets. They continue turning until their complete bounds leave
  the viewport. The existing filmed dropper/vial pair retains its scroll scrub
  through the complete unpinned exit.
- The catalog presents floating product models in a shallow horizontal arc.
  Five models are retained at most. The center product has its name, chosen
  strength, price, and purchase controls as accessible DOM content. Search,
  category filters, all 45 products, sizes, currency, and cart payloads use the
  existing inventory. Horizontal gestures browse; vertical gestures scroll.
- The shared black vial reappears above the catalog, tumbles down, releases its
  cap, and spills a deterministic set of grains. Both vessel and cap continue
  below the viewport. The grains spread into a quiet spectral field behind the
  floating catalog.
- That same particle set gathers into the existing bulk-order ring anchor,
  rotates, then disperses. The molecule film in the subscription section stays
  separate. The field clears before the referral card entrance.
- A rounded, extruded membership card with separate front/back artwork and
  reflective edges drops from above, tumbles, and settles into a subtle float
  over its existing referral placement. Its final size reserves space for the
  referral caption and action.

## Rendering and lifecycle

`spatial-experience.js` mounts the product, catalog, and story renderers. They
share bundled Three.js and the vial factory. Normal motion and WebGL2 are
required for these scenes. Reduced Motion, data saving, initialization failure,
or context loss retains/restores the existing image presentation and controls.

Readiness flags are only set after an actual render: body
`data-product-scene-ready`, catalog `data-spatial-catalog-ready`, and main
`data-story-ready`. The legacy bulk particle renderer pauses while the shared
story is ready and resumes when it is disposed. No failed renderer hides its
fallback. Scene listeners and resources are disposed on page exit and can be
mounted again after returning from the back-forward cache.

Particle and vessel paths derive from scroll position rather than accumulated
simulation state. Reverse scrolling follows the same paths. Idle animation is
limited to visible floating catalog products and the landed referral card.

## Verification

The full `VERCEL_ENV=preview npm run build` completed successfully, including
the repository's existing commerce and account gates. All 29 focused tests
passed across the continuous-motion, spatial-stage, hero-playback, spatial-
catalog, and purchase-context suites. The checks cover responsive bounds,
staggered sideways exits, reverse poses, late media, reduced motion, native
vertical touch, all-product reachability, selected variants/prices, and
commerce click interception.

A separate targeted harness used real Three.js geometry and camera projection
with only the renderer mocked. At 1440 × 900, 390 × 844, and 844 × 390, the
vial and detached cap both fully cleared the viewport, the card center matched
its DOM anchor, and its vertices left 24–29 pixels above the referral caption.
Particle positions returned identically after forward/reverse scroll, and
gathering/scattering boundary samples remained continuous. This verifies
trajectory math and cleanup, not GPU shading or final visual composition.

Local browser inspection confirmed the page loads, the mobile catalog changes
selection, and the 373-pixel content viewport has no horizontal overflow.
The local preview relay did not decode its SVG product images; the same
unchanged SVG paths loaded at their expected 1081-pixel width on the preceding
Vercel preview.

**Visual verification limit:** the cloud review browser reports its WebGL
renderer as disabled and cannot create a context. The connected browser tool
is unavailable in this conversation. Consequently, the final WebGL lighting,
particle composition, and card appearance have not been visually approved in
a GPU-capable browser. The preview must be reviewed with that limitation
explicitly stated; a successful build is not evidence of a completed visual
review. No physical iPhone/Safari session was performed.

The preview-only `/__motion-review.html` provides phone/landscape/desktop sizes
and scene jump controls. Its readiness readout distinguishes 3D renderers from
fallbacks and is not part of the public storefront.
