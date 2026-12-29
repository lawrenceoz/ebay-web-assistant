# Changelog

## 1.4.0-rc.13 — experimental preview candidate

- Default recipient typography is Arial Regular (16 pt), not bold. Select six common local font families, 8–30 pt size and Regular/Bold under Address details, with live preview and unchanged visible X/Y. Sender, declaration and optional delivery/handling typography remain independent.
- Remember the selected font and weight with the existing trusted manager settings; older caches retain their valid size and layout and default to Regular. Unknown font and weight choices are rejected. No remote fonts, new permissions or buyer data storage.

## 1.4.0-rc.12 — experimental preview candidate

- Redesign the owned popup screen-only controls as a compact envelope preview with a persistent Print action, reset-position icon, four clear groups (Paper, Address details, From and Extras), and concise native form labels. The printable page, original origins, rotation and underlying native eBay Copy workflow are unchanged.
- Fold advanced layout and longer privacy/help text into native keyboard-operable disclosures; retain visible sender-manager and unsigned-declaration guidance. Invalid position/text-size inputs reveal the relevant advanced controls.
- Draw local line icons for Print, Reset position and Remove image. Secondary icon actions have hover/focus hints and accessible names, touch-size labels, and Escape dismisses a visible hint before restoring position. Keep the destructive Clear saved action explicitly labelled.
- Keep exact printed delivery/handling text, original paper dimensions, cache keys and trusted ownership/gesture checks. Add synthetic and Chromium regressions for narrow viewports, disclosures, persistent Print, icon hints and print geometry. No new grants or external resources.

## 1.4.0-rc.11 — experimental preview candidate

- Place the optional local image in the top-left sender region, below the sender when enabled and nonempty, otherwise at the 10 mm safe inset. Preserve aspect ratio, limit size to available paper and recipient space, and warn/omit when fitting safely is impossible. Images remain temporary and independent of recipient orientation and declaration.
- Add original high-contrast code-drawn parcel/location and careful-handling pictograms before selected delivery and handling text. Right-click continues to collapse the full optional row.
- Extend synthetic entry-point and browser/PDF geometry tests without changing the native Copy tooltip, permanent about:blank preview or manager cache boundary. All 32 synthetic integration and 30 Chromium tests passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51858975300); physical printing remains unverified.

## 1.4.0-rc.10 — experimental preview candidate

- Remove the separate page-level Print preview button, flex-break and wrapper styling in response to hover flicker and unwanted positioning. Keep the original Copy and address-area double-clicks; ordinary Copy single click remains native.
- Append the English “Double-click to print envelope” hint to the exact recognized native Copy tooltip/title only, preserving native markup and accessible name. Follow associated lazy or replaced overlays idempotently; do not modify unrelated, hidden-address or ambiguous tooltips.
- Preserve RC9 permanent about:blank DOM-only preview, cache safeguards and all print controls. All 31 synthetic integration and 29 Chromium tests passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51856736198); actual live-tooltip verification remains pending.

## 1.4.0-rc.9 — experimental preview candidate

- Keep the print window at about:blank for its entire lifetime to address a reported Vivaldi site-workspace grouping issue; never create or navigate to a preview Blob URL.
- Construct the genuine owned blank document with native DOM nodes, restrictive CSP first, literal recipient text nodes and trusted userscript controller callbacks. Use static CSSOM or permitted stylesheet rules; no HTML string sink, inline executable script, alternate opener or new grant. Fail safely if ownership or styling cannot be verified.
- Bind manager cache to exact native WindowProxy, Document, root and original control identities; reject replacement controls/documents even on about:blank.
- Keep the native Copy element in its original parent. Insert a compact sibling action using an isolated existing wrapper or zero-height flex break to stay on the same row where space permits, without overlaying unrelated controls.
- Preserve all prior print layout, sender, ID, country, declaration and local-image controls. All 30 synthetic integration and 29 Chromium tests passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51854141753); real Vivaldi retest remains pending.

## 1.4.0-rc.8 — experimental preview candidate

- Address a reported Vivaldi no-response issue with original idle timing, cross-realm trusted gesture target handling, and one separate Print preview action beside a recognized native Copy control. Preserve native single clicks and both original double-click orientations; no action for hidden addresses.
- Open one fresh owned blank then synchronously navigate to the exact existing CSP-restricted Blob document. If native ownership accessors are unavailable, choose the original direct-Blob route without privileged recall before opening. Never retry blocked/throwing open calls. No new grants.
- Harden native DOM/event validation around privileged settings; reject fake or unowned handles and synthetic write events.
- Move the signing hand and dashed line end left by nine dash periods (67.5 SVG units); retain the exact body line breaks and blank unsigned signature.
- Add synthetic and Chromium regressions for activation, hidden addresses, dynamic controls, one-window routing and privacy. All 30 synthetic integration and 26 updated Chromium tests passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51850246911); actual Vivaldi validation remains pending.

## 1.4.0-rc.7 — experimental preview candidate

- Align the SVG signing-hand silhouette placement to the supplied reference; retain the exact declaration line breaks and empty signature line.
- Group the responsive toolbar into paper/layout, printed details, sender, and settings/print sections. Add a checked-by-default global eBay ID checkbox while retaining independent row hiding.
- Add a single default-on Remember settings option. Trusted changes automatically recall/save generic layout, deliberate calibration by orientation, global display flags and the seller’s own bounded sender text through userscript-manager storage. Notes, handling, images and buyer fields are never saved.
- Clear or disable remembering to erase the cached settings/sender while keeping the current preview; retain only an off marker. Migrate old generic geometry and the legacy manager sender; block stale open previews from silently overwriting newer settings. No page-origin writes.
- Extend the exact-entry and browser regressions for grouped controls, identifier visibility and full collapse, trusted events, automatic recall, stale-preview protection, opt-out, migration and hand geometry. All 27 synthetic integration tests and 23 updated Chromium tests passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51824998760).

## 1.4.0-rc.6 — experimental preview candidate

- Match the exact five body-text line breaks of the supplied unsigned declaration while keeping the code-drawn hand, empty signature line, full wording and print geometry.
- Add an unchecked Recipient country on this print control. It reveals Australia on a separate line after the locality for a validated Australian address (explicit Australia/AU, or omitted country in the supported Australian state/postcode format). Foreign or ambiguous addresses remain unsupported. Unchecking or right-click removes the entire row; no recipient country or selection is saved.
- Add synthetic and browser regressions for exact declaration lines, country parsing, default-off print behavior, row collapse, placement and privacy. Synthetic and browser checks passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51822105069).

## 1.4.0-rc.5 — experimental preview candidate

- Print a separate From: label only for a visible, nonempty sender address. Do not add it to the input or remembered address; avoid duplicating an already entered prefix.
- Move the independent sender block to fixed 10 mm top and left insets in both orientations. This offers space for print/cutting margins, subject to actual printer capabilities.
- Replace the simple pen with a close hand-drawn SVG pictogram of a hand holding a pen, next to the empty dashed signature line. The supplied declaration wording remains unchanged; no remote or embedded raster is used and it remains unsigned, optional and not verified as an official form.
- Extend synthetic and Chromium tests for conditional sender labeling, 10 mm print geometry and hand-vector bounds. Synthetic and updated Chromium checks passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51809983606).

## 1.4.0-rc.4 — experimental preview candidate

- Original A4 recipient offsets are again the default, with normal/rotated axis-centering followed by exact origin reset on the next double-click. Existing optional centered calibration remains selectable; explicit RC4 layout saves are versioned.
- Add a separate sender/return address at the paper’s top left. Its checkbox is checked by default, but an empty value prints nothing. Plain multiline text can be remembered or cleared explicitly in userscript-manager storage, never eBay-origin local storage; sender/recipient overlap triggers a warning.
- Add an optional unsigned code-drawn aviation declaration with the supplied generic wording, blank dashed signature line and generic pen symbol, no external image. It is off by default and requires carrier verification before truthful hand-signing. The local-image option remains available.
- Add synthetic and browser cases for original positioning, migration, sender cache/privacy, unsigned declaration and print rendering. RC4 synthetic browser checks passed in [GitHub Actions](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51808291066); real-extension checks remain pending.

## 1.4.0-rc.3 — experimental preview candidate

- Explicit, nonempty eBay identifier rows now appear below the phone as individual selectable lines. Right-click any one to hide the entire row; the next address line moves up without a gap.
- Prefix matching is case-insensitive and ignores ordinary address text containing eBay elsewhere. Unrecognized or blank prefixes are not made removable; an identifier alone cannot substitute for a street address.
- The identifier and its hidden state remain local to the current preview. Other printed content, native context menus and visible X/Y calibration are unchanged.
- Added synthetic and browser regression cases for row collapse, independent hiding, escaped text and no persistence.

## 1.4.0-rc.2 — experimental preview candidate

- Neutral centered layout by default, with the original placement available as an explicit alternative. The two double-click triggers retain their initial orientation.
- Phone, delivery note, handling label and local image are disabled by default; predefined plain-text templates are deliberate per-print opt-ins. No wording or optional-content selection persists.
- Numeric visible X/Y millimetre placement for both orientations, synchronized after drag, centering, reset, font and optional-content changes.
- Save a generic placement calibration for the current paper, preset and orientation along with paper/font settings. Prior settings migrate without enabling optional content.
- New regression checks for neutral defaults, storage allowlist, hostile template values, invalid coordinates and placement synchronization; RC2 real-browser checks subsequently passed in CI.

## 1.4.0-rc.1 — experimental preview candidate

- English-first installable userscript, installation guide and contribution materials.
- Retains the two original A4 double-click modes, dragging, centering/reset, Escape and right-click hiding of optional sections.
- Replaces the hard-coded remote image with a user-selected, temporary local raster image.
- Safer AU address parsing, preservation of leading-zero postcodes and original name/street casing, validation of state and postcode, ambiguity handling.
- Paper presets (A4, DL, C6, C5, US #10), custom sizes, font setting, normal/rotated selection, bounds warning and print button.
- Generic paper and font settings only are stored locally.
- Content Security Policy on generated preview, escaped order text, popup failure reporting and Blob URL cleanup.
- Dependency-free synthetic entry/controller tests plus a separate real-browser test suite.

