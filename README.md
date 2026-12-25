# eBay Web Assistant

[![Userscript tests](https://github.com/lawrenceoz/ebay-web-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/lawrenceoz/ebay-web-assistant/actions/workflows/ci.yml)

**Preview release candidate · v1.4.0-rc.7 (experimental)**

A lightweight userscript that turns a shipping address on an eBay Australia order-details page into a printable preview, without copying buyer information into a third-party service.

## What this candidate does

- Double-click the native **Copy address to clipboard** button for a normal print preview, or double-click an address area for a 90-degree rotated preview.
- The default Original layout restores the initial recipient position: A4 CSS origin 26 mm from the left, 120 mm from the top in normal mode, or 70 mm from the top in rotated mode. Centered is an explicit alternative.
- Choose A4, DL, C6, C5, US #10, or a custom paper size and font size.
- Adjust visible X/Y placement in millimetres or drag the recipient. Double-click once to center along the appropriate axis, then again to restore the original or calibrated starting position; Esc restores directly.
- A sender/return address with a From: label can appear independently 10 mm from the top and left edges of the paper. Its checkbox is on by default but an empty address prints nothing. The unified Remember settings control is on by default and automatically recalls your own sender address through the userscript manager.
- Fresh defaults: recipient country, phone, unsigned declaration, delivery note, handling label and local image are off. Remember settings can recall the global country/phone/declaration visibility choices. Notes, handling and local images always start off for each parcel.
- Recognized eBay identifier rows appear separately below the phone (or recipient when the phone is hidden). The eBay ID checkbox controls all identifier rows (on by default); right-click any one to hide only that row. Hidden rows collapse without a gap. Switching the global control off and then on shows all the current order’s identifier rows again.
- Opt into a code-drawn unsigned aviation declaration if it is appropriate for the parcel, or choose your own local PNG, JPEG, or WebP image. No external image is fetched, uploaded or remembered.
- Print from the preview. A warning identifies content likely to extend outside the paper.

This is an independent project and is not affiliated with, endorsed by, or supported by eBay.

## Supported orders

Use the preview for eligible Australian orders where eBay already displays the delivery address in Order Details. When eBay requires its prepaid shipping label, the address can be hidden; use that label instead. The script uses only the visible address and does not buy postage, generate tracking, or bypass the required label workflow. See [eBay Australia's prepaid-label help](https://www.ebay.com.au/help/selling/shipping-items/setting-shipping-options/ship-with-ebay?id=5575).

## Install for evaluation

1. Use a modern desktop Chromium-based browser (for example, Chrome or Edge) and an installed userscript manager such as Tampermonkey. If Tampermonkey requests permission to run userscripts, follow its [official permission instructions](https://www.tampermonkey.net/faq.php?q=Q209) for your browser. On recent Chrome versions, this may be the Allow User Scripts switch in extension settings.
2. Open [ebay-web-assistant.user.js](./ebay-web-assistant.user.js), inspect the source, then create or update the script in your manager. Save and enable it. RC4 and later request the narrow userscript-manager storage grants needed to remember or clear your own sender address and print preferences; review them before updating.
3. **Disable the old “Get Addresses and Print” script first.** The new name and namespace can make the userscript manager treat them as separate scripts; running both may open duplicate previews.
4. On an order-details page at `https://www.ebay.com.au/mesh/ord/details*` with a visible shipping address, double-click the copy-address button or shipping-address area. Allow popups for that page if requested. If there is no preview, first confirm the address is visible and the script is enabled on that page.
5. Review the recipient and layout. Use the **Print** button or the browser print command. Select the matching physical paper/envelope, turn off browser headers/footers, use actual-size/100% scaling where available, and account for printer-specific margins. Test on ordinary paper or scrap stock first.

Ordinary single-click copying remains managed by eBay. Double-click handling does not modify the native button. A user can still use eBay's normal workflow if the preview cannot read an address.

## Settings and privacy

**Starting layout:** Original is the default. It restores the exact original A4 unrotated CSS origin (26 mm left, 120 mm normal top or 70 mm rotated top), scaled proportionally for other paper sizes. The first double-click centers horizontally in normal mode or vertically in rotated mode; the second restores the starting position. Centered is an explicit alternative. The trigger still determines the initial orientation; the Orientation control allows an override. Neither layout itself enables a phone number, delivery note, handling label or declaration. The two triggers retain their initial orientation even when settings are recalled.

**X/Y placement:** X is the visible address block's left offset from the paper edge and Y is its top offset, measured in millimetres even in rotated mode. Values stay synchronized when dragging, centering, changing font or optional content, and resetting. An address outside the paper produces a warning. Review the physical preview rather than relying only on the coordinates.

**Remember settings:** The grouped control panel has Paper and layout, Printed address details, Sender / return address, and Settings and print. Remember settings is checked on a fresh installation. With a compatible manager, trusted changes automatically save paper dimensions, starting layout, font, deliberate numeric/drag calibration for up to two orientations, five global display checkboxes and your own sender address. The native trigger still chooses normal or rotated orientation; choosing another orientation in the current preview does not change the next trigger's default. The most recent calibration for each orientation is associated with its paper size and layout preset; a matching calibration becomes the reset position. Double-click centering and one-order visibility changes are not new calibration. If no matching calibration exists, the original layout defaults remain intact.

Uncheck **Remember settings** or choose **Clear saved settings** to turn remembering off and erase the remembered sender and settings. The current preview remains unchanged; subsequent inputs are not saved. Other already-open previews with stale settings cannot automatically overwrite the newer cache; they report that remembering has stopped locally and can be reopened. Checking Remember settings again explicitly saves your currently entered sender and preferences. An off marker (no address or layout content) is retained so that the next preview respects your choice. For older versions, legacy generic page-storage geometry and the old manager sender value are recalled only when no new manager record exists, and the legacy keys are removed after the first successful trusted new save or clear. Older default Centered preferences still open in Original unless explicitly chosen. There is no fallback that writes to website local storage.

**Sender / return address:** The Show sender checkbox starts checked by default (or recalls your global preference). Type your own sender address (up to 6 lines, 100 characters per line and 420 characters overall); it appears with a printed **From:** prefix at a fixed 10 mm left/top position independent of the recipient rotation or drag. The label is added only to the print preview; enter the address itself. If the input already starts with From:, the preview does not duplicate it. An address containing only a label prints nothing. The 10 mm insets allow breathing room for typical print and cutting margins, but verify your specific printer and envelope setup. Uncheck to omit it, or leave the address empty; the recipient remains visible. A warning flags sender/recipient overlap. Remember settings automatically saves valid sender text using the userscript manager’s GM_getValue, GM_setValue and GM_deleteValue APIs. Verify that recalled sender is current before printing. Clearing the sender textarea while Remember is on saves an empty address; Clear saved settings instead erases all saved preferences and opts out without modifying the current preview. If the manager cannot provide those APIs, the preview remains usable without remembering. Use a trusted browser, enter only your own sender address and review manager backup/sync settings. The open preview displays that text as normal printable page content; it is not a secret or isolated document.

**Optional aviation declaration:** The unchecked Aviation declaration control adds an unsigned, code-drawn black-on-white graphic at approximately the original 391:146 proportions. It contains the supplied generic declaration wording and an empty dashed signature line, with the same five body-text line breaks as the supplied reference and the reference-aligned black, hand-drawn vector pictogram of a hand holding a pen, closely based on the supplied reference. It is not a carrier-branded or verified official form and is not a signed declaration. Confirm current carrier instructions and eligibility before including it; sign it yourself only when the declaration is truthful. It is an approximate recreation, not a pixel-identical reproduction of an original image. The optional local image is still available for an image you are authorized to use. The global checkbox can be recalled when Remember settings is on; no actual signature, declaration document or local image is saved. Always verify the declaration is appropriate for each parcel.

**Recipient country:** The Country checkbox is off by default, or recalls your saved global visibility preference. It adds a separate Australia line after the locality; uncheck or right-click the line to remove it completely. After the existing Australian state and four-digit postcode validation succeeds, an explicit Australia/AU tail maps to Australia; if the tail is omitted, Australia is inferred from that supported Australian order format. Explicit foreign, malformed and ambiguous addresses are still refused rather than mislabelled. The tool does not provide international address support. Only the global display preference may be remembered; the actual country value is never stored.

**Optional content:** Select a delivery-note or handling-label template only if it applies to this parcel. Templates are fixed plain text, not carrier-service guarantees. The phone checkbox is available only when the script has an unambiguous phone field; checking it includes the phone on the current print. The five global checkboxes (eBay ID, Country, Phone, Show sender, Aviation declaration) can be recalled. Right-click hides the corresponding optional item for this preview only; it does not modify the remembered global preference. Delivery-note and handling-label selections and local images always reset. No note content, buyer detail or image is saved.

**eBay identifier rows:** A separate nonempty address-detail row beginning with `eBay:` (case-insensitive; spaces around the colon are allowed) is displayed below the phone. Right-click the identifier itself to hide only that row and collapse the space it occupied. Other recipient/address lines and enabled optional items remain unchanged, and X/Y placement stays synchronized. Ordinary text containing “eBay” or an empty prefix is not treated as a removable identifier. When eBay ID is checked, each new preview shows its own extracted rows. Uncheck it to hide all; rechecking restores all rows, including those individually hidden in this preview. The control is disabled when no identifier is available. Only the global display preference is remembered, never the identifier text or individual hidden state.

Address parsing and preview rendering happen in the browser. There is no remote image, telemetry, external library, upload, or clipboard-reading request in the runtime script. It runs only on the matched Australian order-details page. Buyer names, addresses, countries, phone numbers, eBay IDs, individual hidden states, delivery and handling choices and local image content are never saved by the script. The manager's settings record contains validated generic layout values, five boolean visibility preferences, a non-identifying revision token, and your explicitly entered sender text while Remember is on. An unchecked setting persists only the off marker. Writes and clearing are restricted to trusted events on the exact ready popup; synthetic recall does not save. To prevent stale previews overwriting cleared/replaced data, a revision is checked before saving; separate manager processes or sync mechanisms do not provide a transactional locking guarantee. Review the manager's settings and use a trusted browser. The browser's print system may retain its own data or PDF files; handle those according to your privacy and retention requirements.

The preview preserves names and street casing; recognized Australian states are normalized to their standard abbreviations, and postcodes retain leading zeroes. A clearly punctuation-separated duplicate suburb is removed. Text that might be part of a legitimate street name is kept, so some eBay layouts may require a manual address check. Unrecognized, foreign or incomplete addresses are refused rather than guessed.

**Do not upload real order data, buyer details, private sender addresses, labels, screenshots, or unredacted page source to an issue tracker.** Use fabricated examples that reproduce the same shape.

## Supported scope and limitations

- Current selector scope is the legacy eBay Australia shipping-address markup inherited from the original script. Other regions, international address formats, seller hub redesigns and additional account configurations are not supported by this candidate.
- Actual eBay DOM, browser extension installation and a physical printer have not yet been verified. RC7 passed 27 synthetic integration tests and all 23 updated Chromium synthetic-page tests, including trusted settings recall, identifier toggling and responsive controls, in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51824998760). Previous RC6 passed 26 synthetic integration tests and all 22 updated Chromium synthetic-page tests, including exact declaration line breaks and country display/collapse, in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51822105069). Previous RC5 passed 25 synthetic integration tests and all 21 updated Chromium synthetic-page tests, including sender print margins and hand-vector bounds, in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51809983606). The previous RC4 passed 25 synthetic integration tests and all 21 Chromium synthetic-page browser tests, including mocked manager storage and a browser PDF rendering test, in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51808291066). Actual userscript-manager storage has not been tested in Tampermonkey. The previous RC3 Chromium synthetic-page browser suite passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51803665517). See [TESTING.md](./TESTING.md).
- The layout uses millimetres and CSS paper sizes, but browsers and drivers may override them or have a non-printable margin. Long names, large fonts and rotated layouts can require manual positioning. Do not send a parcel without checking the destination.
- A4 remains the default. Small envelopes may need a smaller font or a normal orientation.
- Delivery notes, handling labels and phone display remain adjustable for each parcel, including in the Original layout. They do not establish or modify a carrier shipping service.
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

This is an experimental source preview, not a stable release. RC7 synthetic integration and updated browser checks passed in CI. Previous RC6 synthetic integration and updated browser checks passed in CI. Previous RC5 synthetic integration and browser checks passed in CI. Previous RC4 synthetic browser automation passed in CI; real userscript-manager storage, live eBay integration and physical printing still need verification. See the [release checklist](./RELEASE-CHECKLIST.md).

The published source and project documentation are licensed under the [GNU General Public License v3.0 only](./LICENSE) (GPL-3.0-only).

Suggested future work: validate the live Australian page, support more international address adapters, extend per-paper layout calibration, add address-label templates, and provide install/release assets after the stable release is ready.
