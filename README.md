# eBay Web Assistant

[![Userscript tests](https://github.com/lawrenceoz/ebay-web-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/lawrenceoz/ebay-web-assistant/actions/workflows/ci.yml)

**Preview release candidate · v1.4.0-rc.6 (experimental)**

A lightweight userscript that turns a shipping address on an eBay Australia order-details page into a printable preview, without copying buyer information into a third-party service.

## What this candidate does

- Double-click the native **Copy address to clipboard** button for a normal print preview, or double-click an address area for a 90-degree rotated preview.
- The default Original layout restores the initial recipient position: A4 CSS origin 26 mm from the left, 120 mm from the top in normal mode, or 70 mm from the top in rotated mode. Centered is an explicit alternative.
- Choose A4, DL, C6, C5, US #10, or a custom paper size and font size.
- Adjust visible X/Y placement in millimetres or drag the recipient. Double-click once to center along the appropriate axis, then again to restore the original or calibrated starting position; Esc restores directly.
- A sender/return address with a From: label can appear independently 10 mm from the top and left edges of the paper. Its checkbox is on by default but an empty address prints nothing. Use Remember sender address to recall the last saved address via the userscript manager.
- Recipient country, phone number, delivery note, handling label, unsigned aviation declaration and local image are off by default. Opt into these for the current preview only; right-click the optional item to hide or remove it.
- Recognized eBay identifier rows appear separately below the phone (or recipient when the phone is hidden). Right-click any identifier to remove that entire printed row; the address below moves up without a blank line.
- Opt into a code-drawn unsigned aviation declaration if it is appropriate for the parcel, or choose your own local PNG, JPEG, or WebP image. No external image is fetched, uploaded or remembered.
- Print from the preview. A warning identifies content likely to extend outside the paper.

This is an independent project and is not affiliated with, endorsed by, or supported by eBay.

## Install for evaluation

1. Use a modern desktop Chromium-based browser (for example, Chrome or Edge) and an installed userscript manager such as Tampermonkey.
2. Open [ebay-web-assistant.user.js](./ebay-web-assistant.user.js), inspect the source, then create or update the script in your manager. Save and enable it. RC4 and later request the narrow userscript-manager storage grants needed to remember or clear your own sender address; review them before updating.
3. **Disable the old “Get Addresses and Print” script first.** The new name and namespace can make the userscript manager treat them as separate scripts; running both may open duplicate previews.
4. On an order-details page at `https://www.ebay.com.au/mesh/ord/details*`, double-click the copy-address button or shipping-address area. Allow popups for that page if requested.
5. Review the recipient and layout. Use the **Print** button or the browser print command. Select the matching physical paper/envelope, turn off browser headers/footers, use actual-size/100% scaling where available, and account for printer-specific margins. Test on ordinary paper or scrap stock first.

Ordinary single-click copying remains managed by eBay. Double-click handling does not modify the native button. A user can still use eBay's normal workflow if the preview cannot read an address.

## Settings and privacy

**Starting layout:** Original is the default. It restores the exact original A4 unrotated CSS origin (26 mm left, 120 mm normal top or 70 mm rotated top), scaled proportionally for other paper sizes. The first double-click centers horizontally in normal mode or vertically in rotated mode; the second restores the starting position. Centered is an explicit alternative. The trigger still determines the initial orientation; the Orientation control allows an override. Neither layout automatically prints a phone number, delivery note, handling label or declaration.

**X/Y placement:** X is the visible address block's left offset from the paper edge and Y is its top offset, measured in millimetres even in rotated mode. Values stay synchronized when dragging, centering, changing font or optional content, and resetting. An address outside the paper produces a warning. Review the physical preview rather than relying only on the coordinates.

**Save layout** remembers only generic paper dimensions, paper/starting-layout preset, font size and one X/Y calibration associated with the saved paper, preset and orientation. The other orientation uses the selected layout's defaults. A newly saved calibration becomes the current reset position. Esc or **Reset position** returns to the starting coordinates for the current preview. Older paper/font settings migrate without enabling optional printed content. Because Centered was previously the default, older centered preferences open with Original in RC4; their previously saved centered calibration remains available by selecting Centered. Use Save layout to retain an explicitly chosen layout in RC4 or later. An explicitly saved matching paper/preset/orientation calibration overrides the preset defaults.

**Sender / return address:** The Sender address on print checkbox starts checked each time. Type your own sender address (up to 6 lines, 100 characters per line and 420 characters overall); it appears with a printed **From:** prefix at a fixed 10 mm left/top position independent of the recipient rotation or drag. The label is added only to the print preview; enter the address itself. If the input already starts with From:, the preview does not duplicate it. An address containing only a label prints nothing. The 10 mm insets allow breathing room for typical print and cutting margins, but verify your specific printer and envelope setup. Uncheck to omit it, or leave the address empty; the recipient remains visible. A warning flags sender/recipient overlap. **Remember sender address** explicitly saves your current sender text in the userscript manager’s own storage using its GM_getValue, GM_setValue and GM_deleteValue APIs. New previews recall that value automatically; always verify that the recalled sender is current before printing. Use **Clear saved sender** to remove the remembered value and clear the current input. If the manager cannot provide those APIs or the popup binding fails, recall controls stay unavailable and the text is used only for the current preview; there is no sender-address fallback to eBay-origin local storage. Use a trusted browser and check the userscript manager’s sync settings before remembering your own address. The open preview displays that text as normal printable page content; it is not a secret or isolated document.

**Optional aviation declaration:** The unchecked Aviation declaration control adds an unsigned, code-drawn black-on-white graphic at approximately the original 391:146 proportions. It contains the supplied generic declaration wording and an empty dashed signature line, with the same five body-text line breaks as the supplied reference and a black, hand-drawn vector pictogram of a hand holding a pen, closely based on the supplied reference. It is not a carrier-branded or verified official form and is not a signed declaration. Confirm current carrier instructions and eligibility before including it; sign it yourself only when the declaration is truthful. It is an approximate recreation, not a pixel-identical reproduction of an original image. The optional local image is still available for an image you are authorized to use. Neither the built-in declaration selection nor any local image is remembered.

**Recipient country:** The Recipient country on this print checkbox is off by default. It adds a separate Australia line after the locality; uncheck or right-click the line to remove it completely. After the existing Australian state and four-digit postcode validation succeeds, an explicit Australia/AU tail maps to Australia; if the tail is omitted, Australia is inferred from that supported Australian order format. Explicit foreign, malformed and ambiguous addresses are still refused rather than mislabelled. The tool does not provide international address support. Neither the recipient country nor its display selection is stored.

**Optional content:** Select a delivery-note or handling-label template only if it applies to this parcel. Templates are fixed plain text, not carrier-service guarantees. The phone checkbox is available only when the script has an unambiguous phone field; checking it includes the phone on the current print. Country, phone, note, handling-label, declaration and local-image selections reset when a new preview opens. No arbitrary note text, buyer detail, declaration selection, image or optional-content selection is saved.

**eBay identifier rows:** A separate nonempty address-detail row beginning with `eBay:` (case-insensitive; spaces around the colon are allowed) is displayed below the phone. Right-click the identifier itself to hide only that row and collapse the space it occupied. Other recipient/address lines and enabled optional items remain unchanged, and X/Y placement stays synchronized. Ordinary text containing “eBay” or an empty prefix is not treated as a removable identifier. Each new preview displays its own extracted identifier rows; neither the identifier nor its hidden state is saved.

Address parsing and preview rendering happen in the browser. There is no remote image, telemetry, external library, upload, or clipboard-reading request in the runtime script. It runs only on the matched Australian order-details page. Buyer name, address, country, phone number, eBay identifier, identifier hidden state, note/label/declaration selection and local image are not saved by the script. Save layout uses page-origin local storage for generic numeric geometry only. A seller’s own sender address is remembered separately in userscript-manager storage only on explicit Save; it is never passed to Save layout or written to eBay-origin local storage. The browser's print system may retain its own data or PDF files; handle those according to your own privacy and retention requirements.

The preview preserves names and street casing; recognized Australian states are normalized to their standard abbreviations, and postcodes retain leading zeroes. A clearly punctuation-separated duplicate suburb is removed. Text that might be part of a legitimate street name is kept, so some eBay layouts may require a manual address check. Unrecognized, foreign or incomplete addresses are refused rather than guessed.

**Do not upload real order data, buyer details, private sender addresses, labels, screenshots, or unredacted page source to an issue tracker.** Use fabricated examples that reproduce the same shape.

## Supported scope and limitations

- Current selector scope is the legacy eBay Australia shipping-address markup inherited from the original script. Other regions, international address formats, seller hub redesigns and additional account configurations are not supported by this candidate.
- Actual eBay DOM, browser extension installation and a physical printer have not yet been verified. RC6 passed 26 synthetic integration tests and all 22 updated Chromium synthetic-page tests, including exact declaration line breaks and country display/collapse, in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51822105069). Previous RC5 passed 25 synthetic integration tests and all 21 updated Chromium synthetic-page tests, including sender print margins and hand-vector bounds, in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51809983606). The previous RC4 passed 25 synthetic integration tests and all 21 Chromium synthetic-page browser tests, including mocked manager storage and a browser PDF rendering test, in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51808291066). Actual userscript-manager storage has not been tested in Tampermonkey. The previous RC3 Chromium synthetic-page browser suite passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51803665517). See [TESTING.md](./TESTING.md).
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

This is an experimental source preview, not a stable release. RC6 synthetic integration and updated browser checks passed in CI. Previous RC5 synthetic integration and browser checks passed in CI. Previous RC4 synthetic browser automation passed in CI; real userscript-manager storage, live eBay integration and physical printing still need verification. See the [release checklist](./RELEASE-CHECKLIST.md).

The published source and project documentation are licensed under the [GNU General Public License v3.0 only](./LICENSE) (GPL-3.0-only).

Suggested future work: validate the live Australian page, support more international address adapters, extend per-paper layout calibration, add address-label templates, and provide install/release assets after the stable release is ready.
