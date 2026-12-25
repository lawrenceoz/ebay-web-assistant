# Testing

## Run locally

Requires Node.js 20 or later. No dependencies are needed for the default synthetic suite.

```sh
npm run check
npm test
```

This executes the shipped script's exact entry point against a lightweight synthetic DOM and executes its generated popup controller against deterministic DOM stubs. It checks events, parsing, escaped HTML, Content Security Policy, privacy boundaries, Blob URL cleanup, layout options, X/Y synchronization, opt-in text and phone selection, individual identifier hiding, opt-in validated recipient country and row collapse, original default/migration, sender placement/conditional From: label and scoped-storage mocks, unsigned declaration selection, exact five body line breaks and code-drawn hand pictogram, and image selection behavior. It does **not** demonstrate real browser rendering or print-driver behavior.

For the separate browser-level suite:

```sh
npm install
npx playwright install chromium
npm run test:browser
```

If a compatible Chromium executable is already installed, set `CHROMIUM_PATH` to its absolute path. The browser tests intercept all web requests and serve a fabricated fixture for the matched order URL; no eBay account or live order is required. They use the actual shipped script and test the real popup, print stylesheet, native events, layout and browser PDF generation. GM_* APIs are mocked in the tests; this does not validate a real userscript manager installation or sandbox.

## Verified in candidate preparation

- Node.js syntax check passed.
- **RC6: 26/26 synthetic integration tests passed locally.** **All 22 Chromium synthetic-page tests passed** in [GitHub Actions run 51822105069](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51822105069) for commit `4bb965e`. The initial run verified a safe refusal of an explicit foreign country tail; its expected warning assertion was corrected without changing runtime parsing.
- **Previous RC5: 25/25 synthetic integration tests passed locally.** Syntax check and **all 21 updated Chromium synthetic-page tests passed** in [GitHub Actions run 51809983606](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51809983606) for commit `c09729f`, including print geometry and hand-vector bounds. The hand silhouette was rendered locally with Inkscape and compared visually to the supplied reference; no physical printing or live integration was performed.
- **Previous RC4: 25/25 synthetic integration tests passed locally.**
- **RC4: all 21 Chromium synthetic-page tests passed** in [GitHub Actions run 51808291066](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51808291066) for commit `b442dfe`, including mocked manager storage, exact placement reset, unsigned SVG fit in screen and print media, and browser PDF generation. The initial run found a declaration text overflow, which was corrected while strengthening the bounding-box checks.
- No real eBay order and no printer were accessed; no real buyer or sender information was included.
- **Previous RC3:** [GitHub Actions run 51803665517](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51803665517) passed for commit `f4fd846`, including all 17 Chromium synthetic-page browser tests and entire-row layout collapse. This is not an RC4 browser result. The earlier run exposed a synthetic fixture encoding issue; it was corrected with explicit UTF-8 without weakening Unicode/escaping assertions.
- **Previous RC2:** [GitHub Actions run 51802170308](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51802170308) succeeded for commit `ad9286c`, including the syntax check, synthetic tests and updated Chromium synthetic-page suite.
- **Previous RC1:** [GitHub Actions run 51799535113](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51799535113) succeeded for commit `85cf2ef`, including the syntax check, synthetic tests, and Chromium browser suite. 

## Manual acceptance before a stable release

1. Install the candidate in a desktop userscript manager, deactivate the old script, verify no duplicate windows and review the GM storage grants. On a trusted browser, use a fabricated sender address to validate Remember, automatic recall in a new popup, Clear saved sender, and disabled-cache fallback if the manager does not support the required APIs. Confirm page-origin localStorage contains only generic layout values, never the sender.
2. On an authorized Australian order, compare preview fields to the actual shipping address without capturing or sharing buyer information. Cover a company/unit address, a PO Box, a four-digit postcode beginning with zero, a missing phone, and a malformed address if available. Use synthetic fixtures where practical.
3. Confirm single click retains normal eBay copy behavior; each double-click mode opens one preview. Verify popup blocking displays an actionable error.
4. Verify both A4 orientations and both starting layouts, including fresh Original origins at 26/120 mm (normal) and 26/70 mm (rotated), first double-click axis-center and second exact reset, Escape, explicit saved calibration and older centered preference migration. Verify the sender checkbox is initially checked but empty prints nothing; type a fabricated multiline sender, toggle display, verify the conditional From: prefix (not saved), fixed 10 mm top and left insets in both screen and print media regardless of recipient rotation/drag, no label or blank when hidden or empty, and check overlap warning. Enable the unsigned aviation declaration for a fabricated preview; confirm wording, exact five body-text line breaks, proportions, hand holding a pen symbol, blank dashed line, no external image and preview/print rendering. Verify carrier requirements separately; do not treat the graphic as an official approved form. On a fabricated identifier fixture, confirm a right-click removes the entire indicated identifier row with no blank line, the next street line moves up, other printed rows are not removed, rotated X/Y stays synchronized, and a new preview shows its own identifier again. Verify Recipient country starts off; check to show Australia below locality, uncheck or right-click to collapse the entire row and preserve placement in both rotations, then verify a new preview starts off despite Save layout. Test explicit Australia/AU and supported omitted-country input; explicit foreign/ambiguous addresses must fail. Check optional defaults: no country, phone, note, handling label, declaration or image. Opt into each separately, hide it again, and open a new preview to confirm optional fields are off. Exercise X/Y numeric entry, drag, center/reset, Escape, font and optional-content changes, and invalid/off-paper coordinates. Confirm generic paper/font/placement persistence for the same orientation and default placement in the other orientation. Check that clearing page-origin local storage resets generic layout preferences; clearing the sender address separately clears manager storage.
5. Test DL, C6, C5, US #10 and one custom size; confirm the warning appears when content extends off paper and use print preview before printing.
6. Print a sample with fabricated address data using each size the intended printer supports. Confirm actual size, no headers/footers, centering, margins, and clear readable text. Do not promise unsupported printer behavior.
7. Verify the browser network panel shows no requests from the script/preview except local Blob/data resources and ordinary eBay page traffic.
8. Verify the archive and release tree contain no original external image reference, private backup, order data, credentials, tokens, or tracked build/cache files.

Use these checks as a release gate rather than marking a version as tested before the checks pass.
