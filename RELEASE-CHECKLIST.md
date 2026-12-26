# Release checklist

The current candidate is an experimental source preview; it is not a stable release.

- [x] Remove remote branding/image requests; make local raster images opt-in.
- [x] Add English installable source, documentation and synthetic tests.
- [x] Pass Node.js syntax and synthetic entry/controller checks.
- [x] RC1 baseline CI, including Chromium browser tests using synthetic fixtures ([previous passing CI run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51799535113)).
- [x] RC2 neutral layout, opt-in printed content, and position/storage synthetic regression checks.
- [x] Verify RC2 updated Chromium browser suite in clean CI ([passing CI run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51802170308)).
- [x] RC3 identifier-line classification, entire-row hiding, no persistence, and layout synthetic regression checks.
- [x] Verify RC3 updated Chromium browser suite in clean CI ([passing CI run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51803665517)).
- [x] RC4 original default/legacy positioning, sender input and scoped-storage mock, unsigned aviation declaration synthetic regression checks.
- [x] Verify RC4 Chromium browser suite and declaration PDF rendering using synthetic fixtures ([passing CI run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51808291066)).
- [x] RC5 conditional From: label, 10 mm sender insets and signing-hand illustration synthetic regression checks.
- [x] Verify RC5 updated Chromium browser suite in clean CI ([passing CI run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51809983606)).
- [x] RC6 exact declaration line breaks and opt-in validated recipient country synthetic checks.
- [x] Verify RC6 updated Chromium browser suite in clean CI ([passing CI run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51822105069)).
- [x] RC7 grouped toolbar, global identifier toggle, reference-aligned hand and unified automatic manager storage synthetic checks.
- [x] Verify RC7 updated Chromium browser suite in clean CI ([passing CI run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51824998760)).
- [x] RC8 activation/button, hidden-address, ownership, trust and one-opening synthetic regression checks.
- [x] Verify RC8 updated Chromium browser suite in clean CI ([passing CI run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51850246911)).
- [ ] Retest reported Vivaldi no-response behavior in a real userscript manager (Chrome comparison).
- [x] RC9 about:blank DOM-only, native cache identities and original-parent Copy pairing synthetic checks.
- [x] Verify all 29 RC9 Chromium browser cases in clean CI ([passing run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51854141753)).
- [ ] Retest permanent about:blank preview in a real Vivaldi workspace.
- [x] RC10 native Copy tooltip/title association, hint idempotence, no added controls/layout and both prior double-click synthetic checks.
- [x] Verify all 29 RC10 Chromium cases in clean CI ([passing run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51856736198)).
- [ ] Verify live eBay tooltip wording and actual copy/double-click workflow in Chrome/Vivaldi.
- [ ] Verify actual userscript-manager storage permissions/cache lifecycle.
- [ ] Confirm carrier requirements before using the optional unsigned declaration; never present it as verified official approval.
- [ ] Confirm actual eBay Australia selectors and physical-printer output with authorized testing.
- [ ] Recheck source, documentation and fixtures for private data or secrets.
- [ ] Document supported browsers, userscript managers and paper sizes based on verified behavior.
- [ ] Tag and publish a stable release with a verified install link after these checks.

Use fabricated fixtures and never submit real buyer data to the issue tracker.

- [x] Verify RC11 image-fit and optional SVG pictogram browser regressions ([passing run](https://github.com/lawrenceoz/ebay-web-assistant/actions/runs/51858975300)).
- [ ] Check one actual-size scrap print against the carrier's postage, service, address and sorting zones using fabricated sender/logo content (include a wide-logo C6 sample if applicable).
- [ ] Verify the sender-area local image remains inside safe bounds or is explicitly omitted with a warning; both orientations and narrow/custom envelopes, long sender, aviation declaration, replacement/removal and PDF.
- [ ] Verify optional delivery/handling vector pictograms are distinct, printable, non-official and collapse with the entire row.

- [x] RC12 branded DOM synthetic checks for compact toolbar disclosures, accessible icon labels and Escape-first hint dismissal, preserving paper geometry.
- [ ] Verify the full RC12 Chromium suite in clean CI, including persistent Print and 320–850 px viewport layouts, help/disclosure, hover/focus and unchanged print geometry.
