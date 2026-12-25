# Security and privacy

The userscript is intended to read only shipping information from the active, authorized Australian order-details page. It must not upload, cache or log order contents; fetch remote branding assets; add analytics; or request permissions unrelated to local printing.

The generated preview uses escaped field text and restrictive Content Security Policy. Chosen local raster images are ephemeral. Phone, delivery note and handling label are off by default for every preview; wording is selected from fixed plain-text options. Explicit eBay identifier rows are displayed as escaped text and can be hidden independently for one preview. Only generic paper/font/layout preset and numeric placement options are persisted, never buyer fields, identifiers or their hidden state, optional-content selections, wording or image bytes. This is not a general guarantee for the browser, eBay, printing system, operating system, browser extension manager, or the printer itself.

Before a stable release:
- Confirm the public repository contains no real buyer or seller-private information, old external asset URLs or secrets.
- Confirm browser and printer behavior under realistic settings.
- Configure a private security-reporting channel or GitHub private vulnerability reporting if offered by the final repository. Do not publish contact credentials or sensitive reports.

For a vulnerability, contact the maintainer privately through GitHub if private vulnerability reporting is available. Do not share exploitable details or real order data in a public issue.
