# Laboratory calculator validation

Date: December 9, 2026 (America/Toronto).

## Purpose and scope

The four public tools calculate laboratory measurements from values entered by the visitor. They do not choose a chemical, infer a supplied material's identity, select a human amount, or provide administration instructions. No product, treatment, syringe or biological-unit presets are included.

The mathematical engine is `laboratory-calculations.js`, available as CommonJS exports for tests and as the browser global `PureLabCalculations`. The client is `research-tools.js`. The renderer/build owns the public pages and supplies the agreed form contract described below.

## Equations and conventions

| Tool | Calculation | Assumptions and limits |
| --- | --- | --- |
| Mass/volume unit conversion | `result = value × 10^(source prefix exponent − target prefix exponent)` | A mass can convert only to another mass unit; a volume can convert only to another volume unit. There is no mass-to-volume conversion without further physical information. Zero is a valid conversion input. |
| Mass concentration | `c = m / V` | `V` is final solution volume, not the volume of solvent added. The calculation does not establish dissolution, purity, stability or measurement accuracy. |
| Molar concentration | `n = m / M`; `c = n / V` | `M` is user-supplied molar mass in g/mol for the exact chemical form. The calculation makes no correction for purity, counterions, hydration or measurement uncertainty. |
| Single-step dilution | `C₁V₁ = C₂V₂`; `V₁ = C₂V₂ / C₁`; diluent volume follows the ideal additive-volume model | Both concentrations describe the same analyte on the same basis and in the same units. Target concentration cannot exceed stock concentration. An equal target gives the original final volume of stock and zero diluent. The model assumes no reaction or loss; the laboratory method governs actual final-volume preparation. |

Supported mass units are g, mg, µg and ng. Supported volume units are L, mL and µL. Mass concentration outputs are g/L, mg/mL, µg/mL and mg/L. Molar concentration outputs are mol/L (M), mmol/L (mM), µmol/L (µM) and nmol/L (nM). The dilution form uses one shared unit selection so stock and target cannot accidentally use different concentration units.

### Primary references

- [NIST metric SI prefixes](https://www.nist.gov/pml/owm/metric-si-prefixes): prefix factors and symbols.
- [NIST SI units: volume](https://www.nist.gov/pml/owm/si-units-volume): volume and litre conventions.
- [IUPAC Gold Book: mass concentration, M03713](https://goldbook.iupac.org/terms/view/M03713): mass of a constituent divided by mixture volume.
- [IUPAC Gold Book: amount concentration, A00295](https://goldbook.iupac.org/terms/view/A00295): amount of a constituent divided by mixture volume.
- [IUPAC Gold Book: molar mass, 12214](https://goldbook.iupac.org/terms/view/12214): mass divided by amount of substance.

The dilution equation follows conservation of the same solute amount using the concentration definitions above. It is an ideal arithmetic relation, not a validated preparation method for a particular material.

## Numerical validation

Every quantity is parsed explicitly. Empty values, whitespace-only strings, booleans, objects, hexadecimal notation, comma-grouped numbers, unit-appended text, NaN and infinity are rejected. Ordinary decimal and scientific notation are accepted. Negative quantities are rejected. All concentration and dilution quantities must be strictly positive; the unit converter alone permits zero and normalizes signed zero.

Nonzero input text that JavaScript would round to zero is rejected. Intermediate decimal exponents are separated before multiplying or dividing so a valid final ratio is not lost merely because an intermediate product would overflow or underflow. A nonfinite final value or an underflowed nonzero result raises a visible range error. Values are never silently clamped to an arbitrary maximum or minimum.

The engine returns numeric values and explanatory equations. Display text uses up to 12 significant digits. Each result explicitly says that displayed precision does not represent measurement accuracy or uncertainty. Extremely close unequal dilution concentrations that cannot produce distinguishable stock/final volumes at numeric precision are rejected rather than reported as an exact equality.

## Browser behaviour and privacy

- Submission is explicit through a semantic form and submit button; the result does not change silently while entering numbers.
- The renderer supplies disabled submit buttons. They are enabled only after the client attaches a local `preventDefault` submit handler and finds the expected engine/tool and result/error regions. Missing scripts or unusable markup leave submission disabled.
- Results are visible text in an `aria-live="polite"`, atomic status region. Errors use a visible alert, set `aria-invalid` on the relevant field and focus that field.
- Editing an input or unit immediately clears a stale result/error. Reset clears results and restores the original unit choices.
- The converter's unit options follow the selected dimension, preventing a mass/volume mismatch through the normal UI.
- Initialization is idempotent, and multiple forms keep their results and errors isolated.
- All dynamic result content is written with `textContent`; no entered value is interpreted as HTML.
- The engine/client make no network requests, emit no analytics events and use no cookies, local storage or session storage. Values do not appear in a generated URL. The site-wide public-page analytics policy remains separate from these tools.

## Tests executed

Command:

```sh
node --test tests/laboratory-calculations.test.cjs tests/research-tools-dom.test.cjs
```

Result at implementation checkpoint: **27 tests passed; zero failed; zero skipped.** These permanent tests validate the engine and the agreed DOM contract. The additional independent arithmetic and actual renderer checks below also passed. Parent integration separately validates the complete build and production deployment; this checkpoint does not claim that production deployment has occurred.

Representative independent examples:

| Input | Expected result |
| --- | --- |
| 0.125 mg converted to µg | 125 µg |
| 250 µL converted to mL | 0.25 mL |
| 4 mg in a final volume of 20 mL | 0.2 mg/mL = 200 µg/mL |
| 18.0156 g, molar mass 180.156 g/mol, final volume 1 L | 0.1 mol/L = 100 mmol/L |
| 2 µg, molar mass 1000 g/mol, final volume 100 µL | 20 µmol/L |
| 20 mg/mL stock, 2 mg/mL target, final volume 50 mL | 5 mL stock; ideal diluent volume 45 mL |
| 100 mmol/L stock, 5 mmol/L target, final volume 100 µL | 5 µL stock; ideal diluent volume 95 µL |
| Stock and target concentration equal | All final volume is stock; zero diluent |

Tests also cover incompatible units/dimensions, missing and malformed quantities, zero/negative concentration values, unattainable stronger targets, numerical overflow/underflow, stable ratios at extreme exponents, dilution volume/solute conservation, browser error focus, native submit behaviour, reset, stale-output clearing, disabled submission on missing engine, text-only output, idempotent initialization and zero calculator network/storage/analytics activity.

### Independent decimal audit

A separate, temporary Python audit used `decimal.Decimal` at 60-digit precision with random seed `7829`. It compared 160 cases against the JavaScript engine: 40 unit conversions, 40 mass concentrations, 40 molar concentrations and 40 dilutions. Input quantities spanned randomly selected decimal powers from −12 through 6, with metric unit choices varied independently. The oracle used explicit decimal SI factors and the equations above rather than the engine's exponent-combination implementation.

All 160 cases passed a relative tolerance of `1e-12`; the largest observed relative error was approximately `2.14e-15`. All 40 dilution cases also passed separate final-volume and solute-conservation checks. This audit supplements the permanent boundary tests and does not establish measurement uncertainty or laboratory suitability.

### Actual rendered forms

The four actual tool pages were generated through `renderDocumentationPage(tool, site)` from `scripts/research-guides-build.cjs`, then loaded into jsdom with the real engine and client. Every form passed its published worked example: 2.5 mg → 2,500 µg; 12 mg / 6 mL → 2 mg/mL; 10 mg at 200 g/mol in 100 mL → 0.5 mM; and 10 mM stock to a 1 mM target in 10 mL → 1 mL stock with a nominal 9 mL diluent volume.

The checks also confirmed associated field labels, engine-before-client script order, initially disabled submit controls, successful native button submission, blank and invalid-input errors, error focus and `aria-invalid`, stale-result clearing, full reset, converter dimension changes, restored g-to-mg defaults, signed-zero conversion and tiny-input rejection. Calculator network, storage and analytics sentinels remained unused, and the page URL did not change. Site-wide analytics was not executed by this calculator-isolation check.

## Renderer contract

Each form uses `data-lab-tool` with one of `unit-converter`, `mass-concentration`, `molar-concentration` or `dilution`. It contains `[data-lab-result]` and `[data-lab-error]` regions and an initially disabled submit button.

| Tool | Input/select names |
| --- | --- |
| Unit converter | `dimension`, `value`, `fromUnit`, `toUnit` |
| Mass concentration | `mass`, `massUnit`, `volume`, `volumeUnit`, `outputUnit` |
| Molar concentration | `mass`, `massUnit`, `volume`, `volumeUnit`, `molarMass`, `outputUnit` |
| Dilution | `stockConcentration`, `targetConcentration`, `concentrationUnit`, `finalVolume`, `volumeUnit` |

Scripts load in order: `/laboratory-calculations.js`, then `/research-tools.js`, both deferred. Successful results use the optional styling classes `lab-result-value`, `lab-result-formula` and `lab-result-note`.
