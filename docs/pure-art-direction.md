# PURE storefront art direction

## Integration

The existing static build and commerce runtime remain authoritative. The new home, catalog and product views are serialized into that runtime by reference-ui-build.cjs. pure-art-build.cjs runs after metadata publication, decorates public HTML and the server-rendered query shell, and publishes the art assets/styles. Administration pages are outside this storefront redesign.

The visual system uses Archivo, ink, warm paper, square edges, editorial typography, full-screen product imagery and native scrolling. Catalog labels, exact variants and amounts continue to come from the catalog.

## Interaction changes

- Three full hero scenes follow the featured selector. Product links carry exact strengths.
- Product galleries use native horizontal scrolling, thumbnails and continuous keyboard navigation.
- The packaging film follows page scrolling where there is enough room. Short phones, reduced motion and data-saving preferences retain a compact manual story.
- Direct checkout adds to the existing cart, validates its limits, checks persistent storage, prevents duplicate additions and restores controls after browser-back navigation.
- Regular checkout uses Contact & delivery followed by Payment on desktop and mobile. Optional fields and promotions are disclosures. A pending delivery quote resolves after one Continue click.
- Cart extras are disclosures. The inline email signup remains; exit-intent prompting is disabled for this theme.

## Higgsfield assets

All seven visuals were generated through Higgsfield and inspected. Images are optimized WebP. Films are silent H.264 with fast-start metadata; the assembly film uses frequent keyframes for seeking.

| Asset | Model | Generation |
| --- | --- | --- |
| pure-hero-sculpture.webp | GPT Image 2.6 | cd4a8c91-af97-4b71-bd58-0ac9783a9ffa |
| pure-hero-ring.webp | GPT Image 2.6 | a89e0f0b-860a-429d-b97f-c50316b53076 |
| pure-hero-glass.webp | GPT Image 2.6 | 6568baa8-f330-4859-80cf-e6a9d7f36e71 |
| pure-packaging-assembly.webp | GPT Image 2.6 | 6018d2f1-d79e-4b6c-818d-eb14d28749e8 |
| pure-material-study.webp | GPT Image 2.6 | 59343be9-65f2-421e-ad1a-13c7f420e274 |
| pure-hero-orbit.mp4 | Seedance 2.5 | aeffddb2-181d-4915-addb-3aef83faff63 |
| pure-assembly-film.mp4 | Seedance 2.5 | 150c0c83-f4c9-40b5-898c-6d450efbf00f |

## Reference review

The supplied set was reviewed through captions, covers, available original-video storyboards and public Instagram playback. The mechanics informed original PURE imagery and interactions.

| Reel | Interaction | PURE application |
| --- | --- | --- |
| https://www.instagram.com/reel/DdETp-tNFW2/ | Layered ice cream slider | Scene and selection hierarchy |
| https://www.instagram.com/reel/Dfh6DZ3xe5Z/ | House construction through scroll | Packaging assembly |
| https://www.instagram.com/reel/DeKUZvGsiDk/ | Kinetic type and 3D forms | Large type and sculptural scenes |
| https://www.instagram.com/reel/Dew7qV-M5lN/ | Selected garment moves forward | Product-focused collection |
| https://www.instagram.com/reel/DgQE5V6t-Cs/ | Entire scene changes with selection | Coordinated hero scenes |
| https://www.instagram.com/reel/DgaipVKMYcf/ | Ingredient assembly controls | Packaging chapters |
| https://www.instagram.com/reel/Dfcxn2ihowM/ | Dessert assembled by scrolling | Native scroll film |
| https://www.instagram.com/reel/Deu0zarxG9w/ | Product, macro, purchase sequence | Material detail to purchase |
| https://www.instagram.com/reel/DeWFLQbo1ZM/ | Collection becomes selected product | Collection to product gallery |
| https://www.instagram.com/reel/DfQqbIkNxSg/ | Scroll-controlled video site | Film and chapter captions |

## Verification

The build retains pricing, membership, currency, cart, payment and reference-DOM gates. It also checks the final art fallback and direct-checkout/motion regressions. Desktop and narrow-phone browser review precedes release. No real purchase is needed for visual verification.
