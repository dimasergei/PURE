# PURE continuous motion — December 3, 2026

## Active scope and release boundary

Continue the approved black-background homepage motion in a Vercel preview.
The user requested a concrete preview before any production rollout. Do not
promote this branch to production merely because the build succeeds.

Production base: `4faf885ed22c43f0e7b99b343eb5d44fc210e01b` in `dimasergei/PURE`.
The final patch builds on the saved handoff preview at
`48031426dedd32005c34d05f18de0a3fe31d0952`, including its hero ownership fix
and preview-only responsive review page.
Continuation branch: `fix/vial-rotation-visible-20261203`.

## Implemented motion

- Carry the isolated hero vial into the first carousel position; the face turn
  continues through the landing instead of ending at 86% of the handoff.
- Keep the original four product photographs, matching prices and strengths,
  carousel controls, black background, and silver orbit.
- Keep the carousel turning as the four vials fan downward and out of view.
  The old angular clamp at the start of their exit has been removed.
- Bring the dropper and vial into view together from above without fading.
  The film can rotate during entry as soon as its requested frame is ready.
- Drive film playback on a separate scroll interval that continues beyond
  the pin and through the whole stage leaving the viewport. Scrolling back
  uses the same positions, so the turn reverses without looping or restarting.
- The poster fallback uses the same extended scroll interval. Reduced Motion
  keeps the existing static presentation and manual product navigation.

The current product photographs and filmed packaging are preserved; this
change does not replace them with geometric 3D catalog models.

## Browser verification

Local browser observations with a nominal 390 × 844 review frame (actual
iframe viewport 388 × 842):

| Scroll position | Film playback time |
| --- | ---: |
| Pin end | 1.972084 seconds |
| Pin end + 250 px | 2.870120 seconds |
| Pin end + 500 px | 3.768155 seconds |
| Return to pin end | 1.972084 seconds |

The film duration is 5.041667 seconds. Screenshots showed distinct bottle
orientations while the scene was leaving the viewport. The hero flight was
visually present and aligned into the carousel. Narrow and wide phone frames
and 638 × 388 short landscape were inspected. The narrow frame was 373 × 810
and the wide frame 428 × 930, because the helper iframe includes a border.
The wide-layout document had equal client and scroll widths, with no horizontal
overflow. Manual selection updated the product name, strength, price and link.

This was browser layout verification, not a physical iPhone/Safari session.

The full `npm run build` passed. All 20 focused tests passed across the spatial
stage, continuous handoff, hero playback, late loading, poster fallback,
reverse scroll, and Reduced Motion suites.

## Next scene direction — captured, not yet implemented

The user clarified the following connected visual sequence during the work:

1. Catalog products are floating spatial objects, with each vial's name,
   strength and price attached to that vial, without surrounding product cards.
   Before building this catalog, compare lateral, vertical-wheel and diagonal
   browsing directions and help the user choose the best mobile interaction.
2. Bring back the hero vial above the spatial catalog. It falls into view,
   its cap separates, and powder spills out. Both vial and cap continue falling
   below the viewport as scrolling advances.
3. The same powder becomes a spectral, star-like particle field behind the
   catalog. Keep the dense portions in open background space so product names,
   strengths, prices and controls remain readable.
4. Carry those particles down into the existing disc/ring sequence. They gather
   into the disc, spin, then disperse into particles again with further scroll.
   The gathering is the reverse of the dispersal, using one continuous field.
5. After the particles clear, the membership card falls from above, flips and
   tumbles with visible thickness and material reflections, then slows into its
   place in the referral section. It remains a floating object with depth.

These ideas are one connected scroll composition. They are not completed
features in the current rotation preview. Preserve the requested sequence and
finish the current preview before selecting the spatial catalog interaction.
