# eBay Web Assistant

[![Userscript tests](https://github.com/lawrenceoz/ebay-web-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/lawrenceoz/ebay-web-assistant/actions/workflows/ci.yml)

**Preview release candidate · v1.4.0-rc.3 (experimental)**

A lightweight userscript that turns a shipping address on an eBay Australia order-details page into a printable preview, without copying buyer information into a third-party service.

## What this candidate does

- Double-click the native **Copy address to clipboard** button for a normal print preview, or double-click an address area for a 90-degree rotated preview.
- The default General layout centers the visible address block on the chosen paper. For the former A4 placement, select Original layout (the unrotated CSS origin is 26 mm from the left and 120 mm from the top in normal mode, or 70 mm from the top in rotated mode).
- Choose A4, DL, C6, C5, US #10, or a custom paper size and font size.
- Adjust visible X/Y placement in millimetres, drag the address block, double-click it to toggle centering on the appropriate axis, or press Esc to restore its starting position.
- Phone number, delivery note, handling label and local image are off by default. Opt into these for the current preview only; right-click the optional item to hide or remove it.
- Recognized eBay identifier rows appear separately below the phone (or recipient when the phone is hidden). Right-click any identifier to remove that entire printed row; the address below moves up without a blank line.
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

**Starting layout:** General centers the visible address box; Original restores the earlier CSS origin values for A4, scaled proportionally for other paper sizes. The trigger still chooses normal or 90-degree rotation initially; the Orientation control allows an override. Neither layout automatically prints a phone number, delivery note or handling label.

**X/Y placement:** X is the visible address block's left offset from the paper edge and Y is its top offset, measured in millimetres even in rotated mode. Values stay synchronized when dragging, centering, changing font or optional content, and resetting. An address outside the paper produces a warning. Review the physical preview rather than relying only on the coordinates.

**Save layout** remembers only generic paper dimensions, paper/starting-layout preset, font size and one X/Y calibration associated with the saved paper, preset and orientation. The other orientation uses the selected layout's defaults. A newly saved calibration becomes the current reset position. Esc or **Reset position** returns to the starting coordinates for the current preview. Older paper/font settings migrate without enabling any optional printed content.

**Optional content:** Select a delivery-note or handling-label template only if it applies to this parcel. Templates are fixed plain text, not carrier-service guarantees. The phone checkbox is available only when the script has an unambiguous phone field; checking it includes the phone on the current print. All optional selections and local images reset when a new preview opens. No arbitrary note text, buyer detail, image or optional-content selection is saved.

**eBay identifier rows:** A separate nonempty address-detail row beginning with `eBay:` (case-insensitive; spaces around the colon are allowed) is displayed below the phone. Right-click the identifier itself to hide only that row and collapse the space it occupied. Other recipient/address lines and enabled optional items remain unchanged, and X/Y placement stays synchronized. Ordinary text containing “eBay” or an empty prefix is not treated as a removable identifier. Each new preview displays its own extracted identifier rows; neither the identifier nor its hidden state is saved.

Address parsing and preview rendering happen in the browser. There is no remote image, telemetry, external library, upload, or clipboard-reading request in the runtime script. It runs only on the matched Australian order-details page. Buyer name, address, phone number, eBay identifier, identifier hidden state, optional note/label selection and local image are not saved by the script in local storage. The browser's print system may retain its own data or PDF files; handle those according to your own privacy and retention requirements.

The preview preserves names and street casing; recognized Australian states are normalized to their standard abbreviations, and postcodes retain leading zeroes. A clearly punctuation-separated duplicate suburb is removed. Text that might be part of a legitimate street name is kept, so some eBay layouts may require a manual address check. Unrecognized, foreign or incomplete addresses are refused rather than guessed.

**Do not upload real order data, buyer details, labels, screenshots, or unredacted page source to an issue tracker.** Use fabricated examples that reproduce the same shape.

## Supported scope and limitations

- Current selector scope is the legacy eBay Australia shipping-address markup inherited from the original script. Other regions, international address formats, seller hub redesigns and additional account configurations are not supported by this candidate.
- Actual eBay DOM, browser extension installation and a physical printer have not yet been verified. RC3's dependency-free synthetic suite passes locally; the updated RC3 browser suite awaits execution. The previous RC2 full Chromium synthetic-page suite passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51802170308). See [TESTING.md](./TESTING.md).
- The layout uses millimetres and CSS paper sizes, but browsers and drivers may override them or have a non-printable margin. Long names, large fonts and rotated layouts can require manual positioning. Do not send a parcel without checking the destination.
- A4 remains the default. Small envelopes may need a smaller font or a normal orientation.
- Delivery notes, handling labels and phone display are optional per parcel, including in the Original layout. They do not establish or modify a carrier shipping service.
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

This is an experimental source preview, not a stable release. RC2 synthetic browser automation passed in CI; RC3 browser automation, live eBay integration and physical printing still need verification. See the [release checklist](./RELEASE-CHECKLIST.md).

The published source and project documentation are licensed under the [GNU General Public License v3.0 only](./LICENSE) (GPL-3.0-only).

Suggested future work: validate the live Australian page, support more international address adapters, extend per-paper layout calibration, add address-label templates, and provide install/release assets after the stable release is ready.
