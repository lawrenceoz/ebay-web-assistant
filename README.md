# eBay Web Assistant

[![Userscript tests](https://github.com/lawrenceoz/ebay-web-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/lawrenceoz/ebay-web-assistant/actions/workflows/ci.yml)

**Preview release candidate · v1.4.0-rc.1 (experimental)**

A lightweight userscript that turns a shipping address on an eBay Australia order-details page into a printable preview, without copying buyer information into a third-party service.

## What this candidate does

- Double-click the native **Copy address to clipboard** button for the original, unrotated A4 layout (26 mm from the left, 120 mm from the top).
- Double-click an address area for the original 90-degree rotated A4 layout (26 mm from the left, 70 mm from the top).
- Choose A4, DL, C6, C5, US #10, or a custom paper size and font size.
- Drag the address block, double-click it to toggle centering, or press Esc to restore its starting position.
- Hide the optional phone number, delivery note, or local image with the right mouse button.
- Select a local PNG, JPEG, or WebP image when needed. It is never uploaded or remembered.
- Print from the preview. A warning identifies content likely to extend outside the paper.

This is an independent project and is not affiliated with, endorsed by, or supported by eBay.

## Install for evaluation

1. Use a modern desktop Chromium-based browser (for example, Chrome or Edge) and an installed userscript manager such as Tampermonkey.
2. Open [ebay-web-assistant.user.js](./ebay-web-assistant.user.js), inspect the source, then create a new script in your manager and paste the entire file. Save and enable it.
3. **Disable the old “Get Addresses and Print” script first.** The new name and namespace can make the userscript manager treat them as separate scripts; running both may open duplicate previews.
4. On an order-details page at `https://www.ebay.com.au/mesh/ord/details*`, double-click the copy-address button or shipping-address area. Allow popups for that page if requested.
5. Review the recipient and layout. Use the **Print** button or the browser print command. Select the matching physical paper/envelope, turn off browser headers/footers, use actual-size/100% scaling where available, and account for printer-specific margins. Test on ordinary paper or scrap stock first.

Ordinary single-click copying remains managed by eBay. Double-click handling does not modify the native button. A user can still use eBay's normal workflow if the preview cannot read an address.

## Settings and privacy

**Save paper & font** remembers only generic page dimensions, paper preset, and font size in the browser's local storage. Dragged positions and optional images apply to the current preview only. Reset layout position with Esc or **Reset position**.

Address parsing and preview rendering happen in the browser. There is no remote image, telemetry, external library, upload, or clipboard-reading request in the runtime script. It runs only on the matched Australian order-details page. Buyer name, address, phone number and local image are not saved by the script in local storage. The browser's print system may retain its own data or PDF files; handle those according to your own privacy and retention requirements.

The preview preserves names and street casing; recognized Australian states are normalized to their standard abbreviations, and postcodes retain leading zeroes. A clearly punctuation-separated duplicate suburb is removed. Text that might be part of a legitimate street name is kept, so some eBay layouts may require a manual address check. Unrecognized, foreign or incomplete addresses are refused rather than guessed.

**Do not upload real order data, buyer details, labels, screenshots, or unredacted page source to an issue tracker.** Use fabricated examples that reproduce the same shape.

## Supported scope and limitations

- Current selector scope is the legacy eBay Australia shipping-address markup inherited from the original script. Other regions, international address formats, seller hub redesigns and additional account configurations are not supported by this candidate.
- Actual eBay DOM, browser extension installation and a physical printer have not yet been verified. The dependency-free synthetic tests and Chromium-based synthetic-page browser tests passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51799535113). See [TESTING.md](./TESTING.md).
- The layout uses millimetres and CSS paper sizes, but browsers and drivers may override them or have a non-printable margin. Long names, large fonts and rotated layouts can require manual positioning. Do not send a parcel without checking the destination.
- A4 remains the default. Small envelopes may need a smaller font or a normal orientation.
- The default delivery note and rotated “PLEASE DO NOT BEND” label are inherited from the original script. Hide optional sections when they do not apply.
- This version is in English. Other interface languages can be added in later releases.

## Development

The installable userscript is the source of truth. There is no runtime build dependency.

```sh
npm run check
npm test
npm install
npx playwright install chromium
npm run test:browser
```

Node.js 20+ is required for development. The two test suites use fabricated order data and do not sign into or contact eBay. See [TESTING.md](./TESTING.md), [CONTRIBUTING.md](./CONTRIBUTING.md), [SECURITY.md](./SECURITY.md) and [CHANGELOG.md](./CHANGELOG.md).

## Release status and license

This is an experimental source preview, not a stable release. Synthetic browser automation has passed in CI; live eBay integration and physical printing still need verification. See the [release checklist](./RELEASE-CHECKLIST.md).

The published source and project documentation are licensed under the [GNU General Public License v3.0 only](./LICENSE) (GPL-3.0-only).

Suggested future work: validate the live Australian page, support more international address adapters, improve layout calibration/persistence, add address-label templates, and provide install/release assets after the stable release is ready.
