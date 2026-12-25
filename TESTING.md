# Testing

## Run locally

Requires Node.js 20 or later. No dependencies are needed for the default synthetic suite.

```sh
npm run check
npm test
```

This executes the shipped script's exact entry point against a lightweight synthetic DOM and executes its generated popup controller against deterministic DOM stubs. It checks events, parsing, escaped HTML, Content Security Policy, privacy boundaries, Blob URL cleanup, layout options, storage, and image selection behavior. It does **not** demonstrate real browser rendering or print-driver behavior.

For the separate browser-level suite:

```sh
npm install
npx playwright install chromium
npm run test:browser
```

If a compatible Chromium executable is already installed, set `CHROMIUM_PATH` to its absolute path. The browser tests intercept all web requests and serve a fabricated fixture for the matched order URL; no eBay account or live order is required. They use the actual shipped script and test the real popup, print stylesheet, native events and layout.

## Verified in candidate preparation

- Node.js syntax check passed.
- **14/14 synthetic integration tests passed.**
- The separate 12-test Playwright suite is present, but **not browser-validated here**: the development environment supplied a Chromium launcher without its executable, so browser initialization failed before the tests could run. This is not a claim that the browser tests pass.
- No real eBay order and no printer were accessed; no real buyer information was included.
- The planned GitHub Actions workflow was prepared, not executed.

## Manual acceptance before a stable release

1. Install the candidate in a desktop userscript manager, deactivate the old script, and verify no duplicate windows.
2. On an authorized Australian order, compare preview fields to the actual shipping address without capturing or sharing buyer information. Cover a company/unit address, a PO Box, a four-digit postcode beginning with zero, a missing phone, and a malformed address if available. Use synthetic fixtures where practical.
3. Confirm single click retains normal eBay copy behavior; each double-click mode opens one preview. Verify popup blocking displays an actionable error.
4. Verify both A4 orientations, drag, center/reset, Escape, local image add/remove, optional-line hiding, and generic paper/font persistence. Check that clearing the browser's local storage resets preferences.
5. Test DL, C6, C5, US #10 and one custom size; confirm the warning appears when content extends off paper and use print preview before printing.
6. Print a sample with fabricated address data using each size the intended printer supports. Confirm actual size, no headers/footers, centering, margins, and clear readable text. Do not promise unsupported printer behavior.
7. Verify the browser network panel shows no requests from the script/preview except local Blob/data resources and ordinary eBay page traffic.
8. Verify the archive and release tree contain no original external image reference, private backup, order data, credentials, tokens, or tracked build/cache files.

Use these checks as a release gate rather than marking a version as tested before the checks pass.
