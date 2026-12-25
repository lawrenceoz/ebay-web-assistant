# Testing

## Run locally

Requires Node.js 20 or later. No dependencies are needed for the default synthetic suite.

```sh
npm run check
npm test
```

This executes the shipped script's exact entry point against a lightweight synthetic DOM and executes its generated popup controller against deterministic DOM stubs. It checks events, parsing, escaped HTML, Content Security Policy, privacy boundaries, trust-branded popup and event validation, one-popup blank/direct routes, visible activation/dynamic control, hidden address refusal, Blob URL cleanup, layout options, X/Y synchronization, opt-in text and phone selection, individual/global identifier visibility, opt-in validated recipient country and row collapse, original default/migration, sender placement/conditional From: label and unified manager-scoped automatic settings, migration, opt-out, trusted events, stale-preview and drag mocks, unsigned declaration selection, exact five body line breaks and code-drawn hand pictogram, and image selection behavior. It does **not** demonstrate real browser rendering or print-driver behavior.

For the separate browser-level suite:

```sh
npm install
npx playwright install chromium
npm run test:browser
```

If a compatible Chromium executable is already installed, set `CHROMIUM_PATH` to its absolute path. The browser tests intercept all web requests and serve a fabricated fixture for the matched order URL; no eBay account or live order is required. They use the actual shipped script and test the real popup, print stylesheet, native events, layout and browser PDF generation. GM_* APIs are mocked in the tests; this does not validate a real userscript manager installation or sandbox.

## Verified in candidate preparation

- Node.js syntax check passed.
- **RC8: 30/30 synthetic integration tests passed locally.** **All 26 updated Chromium synthetic-page tests passed** in [GitHub Actions run 51850246911](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51850246911) for commit `b66eb0c`. The nested Copy fixture's ambiguous recipient selector was corrected without modifying runtime behavior. Vivaldi and its actual userscript manager were not installed locally, so the reported no-response symptom is not yet reproduced or verified fixed. The shifted hand was rendered locally at the original scale (dark-pixel bounds x278–323, y29–60).
- **Previous RC7: 27/27 synthetic integration tests passed locally.** **All 23 updated Chromium synthetic-page tests passed** in [GitHub Actions run 51824998760](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51824998760) for commit `b450930`. The initial run exposed a synthetic selection event correctly rejected by the trusted-cache guard; the test was strengthened to exercise actual keyboard selection and recall without changing runtime safeguards. The hand silhouette was rendered locally and its measured dark-pixel bounding box matched the supplied reference at the original scale; the vector is not pixel-identical.
- **Previous RC6: 26/26 synthetic integration tests passed locally.** **All 22 Chromium synthetic-page tests passed** in [GitHub Actions run 51822105069](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51822105069) for commit `4bb965e`. The initial run verified a safe refusal of an explicit foreign country tail; its expected warning assertion was corrected without changing runtime parsing.
- **Previous RC5: 25/25 synthetic integration tests passed locally.** Syntax check and **all 21 updated Chromium synthetic-page tests passed** in [GitHub Actions run 51809983606](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51809983606) for commit `c09729f`, including print geometry and hand-vector bounds. The hand silhouette was rendered locally with Inkscape and compared visually to the supplied reference; no physical printing or live integration was performed.
- **Previous RC4: 25/25 synthetic integration tests passed locally.**
- **RC4: all 21 Chromium synthetic-page tests passed** in [GitHub Actions run 51808291066](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51808291066) for commit `b442dfe`, including mocked manager storage, exact placement reset, unsigned SVG fit in screen and print media, and browser PDF generation. The initial run found a declaration text overflow, which was corrected while strengthening the bounding-box checks.
- No real eBay order and no printer were accessed; no real buyer or sender information was included.
- **Previous RC3:** [GitHub Actions run 51803665517](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51803665517) passed for commit `f4fd846`, including all 17 Chromium synthetic-page browser tests and entire-row layout collapse. This is not an RC4 browser result. The earlier run exposed a synthetic fixture encoding issue; it was corrected with explicit UTF-8 without weakening Unicode/escaping assertions.
- **Previous RC2:** [GitHub Actions run 51802170308](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51802170308) succeeded for commit `ad9286c`, including the syntax check, synthetic tests and updated Chromium synthetic-page suite.
- **Previous RC1:** [GitHub Actions run 51799535113](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51799535113) succeeded for commit `85cf2ef`, including the syntax check, synthetic tests, and Chromium browser suite. 

## Manual acceptance before a stable release

1. Install the candidate in a desktop userscript manager, deactivate the old script, verify no duplicate windows and review the GM storage grants. Use fabricated sender text on a trusted browser to verify default-on Remember, automatic save and recall, exact-popup trusted updates, safe legacy migration, opt-out/Clear saved settings (current preview remains usable), explicit re-enable and stale open previews after clear/re-enable. Confirm no settings or sender writes to page-origin localStorage and no receiver data, shipping instructions or images in the manager cache. Verify manager sync settings and unavailable-storage behavior separately.
2. On one authorized Australian order where the native shipping address is already visible, compare preview fields to the actual shipping address without capturing or sharing buyer information. If eBay requires a prepaid label and hides the address, use eBay's label and choose another eligible order for this test; see [eBay Australia's help](https://www.ebay.com.au/help/selling/shipping-items/setting-shipping-options/ship-with-ebay?id=5575). A beta report need only record pass/fail, browser and userscript manager version, paper type, and whether the native address was visible. Do not include real order details or screenshots. Cover a company/unit address, a PO Box, a four-digit postcode beginning with zero, a missing phone, and a malformed address if available. Use synthetic fixtures where practical.
3. Confirm single native Copy click retains its normal behavior, each double-click mode opens one preview, and the independent Print preview action opens one normal preview by click or keyboard. Check the action follows replacement/movement of the recognized copy control, never duplicates or triggers a second preview when nested in the address, and disappears when any address field is hidden. In actual Chrome and Vivaldi with the userscript manager, record the browser and manager versions and whether the action is visible. Check no retry after popup denial; confirm a genuine ready Blob and manager recall or explicit unavailable-cache status. Do not share private logs or order data.
4. Verify both A4 trigger orientations and layouts, fresh Original origins at 26/120 mm (normal) and 26/70 mm (rotated), first double-click axis-center and second reset, Escape, deliberate numeric/drag calibration remembered per orientation and default origin after non-placement settings changes. Check paper/font changes, invalid geometry, printer warning and responsive four-group controls at a narrow viewport. Verify sender From: prefix, fixed 10 mm top and left placement in both screen and print, no blank when hidden/empty and overlap warning. Enable unsigned aviation declaration; confirm wording, five exact line breaks, reference-aligned hand graphic, blank signature line and print bounds. Verify carrier requirements separately. With a fabricated identifier fixture, check global eBay ID starts on, off collapses all rows, re-enable restores all, right-click hides only one and does not persist its hidden state. Verify Country starts off, opt into Australia below locality, hide via checkbox or right-click, ensure only the global choice is recalled and explicit foreign/ambiguous address inputs fail. Global sender/ID/country/phone/declaration choices recall only while Remember is on; all notes, handling labels and local images reset. Confirm cache has no actual recipient text and defaults are restored when opt-out/clear is used.
5. Test DL, C6, C5, US #10 and one custom size; confirm the warning appears when content extends off paper and use print preview before printing.
6. Print a sample with fabricated address data using each size the intended printer supports. Confirm actual size, no headers/footers, centering, margins, and clear readable text. Do not promise unsupported printer behavior.
7. Verify the browser network panel shows no requests from the script/preview except local Blob/data resources and ordinary eBay page traffic.
8. Verify the archive and release tree contain no original external image reference, private backup, order data, credentials, tokens, or tracked build/cache files.

Use these checks as a release gate rather than marking a version as tested before the checks pass.
