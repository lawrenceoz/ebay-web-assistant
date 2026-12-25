# Security and privacy

The userscript is intended to read only shipping information from the active, authorized Australian order-details page. It must not upload, cache or log order contents; fetch remote branding assets; add analytics; or request permissions unrelated to local printing.

The generated preview uses escaped field text and restrictive Content Security Policy. Chosen local raster images are ephemeral. Recipient country, phone, delivery note, handling label and unsigned aviation declaration are off by default for every preview; wording is selected from fixed plain-text options. The built-in declaration is unsigned, non-branded and contains no external resources. Explicit eBay identifier rows are displayed as escaped text and can be hidden independently for one preview. Page-origin local storage contains only generic paper/font/layout preset and numeric placement values, never buyer fields (including country), identifiers or their hidden state, optional-content selections, wording, image bytes or sender text. The seller’s own sender address may be explicitly remembered separately using userscript-manager GM value storage. Cache access is bound to the exact generated popup and writes/deletion require trusted user clicks; no cross-window message bridge or page-origin fallback is used. If scoped cache access fails, the current preview remains usable without remembering the address. Use clear controls on a trusted browser, check manager sync settings, and do not enter buyer information as the sender. Actual manager isolation and browser integration must be independently verified; the open preview is normal printable content. This is not a general guarantee for the browser, eBay, printing system, operating system, browser extension manager, or the printer itself.

Before a stable release:
- Confirm the public repository contains no real buyer or seller-private information, old external asset URLs or secrets.
- Confirm browser and printer behavior under realistic settings.
- Configure a private security-reporting channel or GitHub private vulnerability reporting if offered by the final repository. Do not publish contact credentials or sensitive reports.

For a vulnerability, contact the maintainer privately through GitHub if private vulnerability reporting is available. Do not share exploitable details or real order data in a public issue.
