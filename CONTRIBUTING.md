# Contributing

This project aims to help independent eBay sellers print shipping addresses with minimal scope and no third-party transfer of customer data.

## Changes that are especially useful

- Corrections to Australian eBay address extraction, supported by fabricated fixtures.
- Print-template and printer-calibration improvements.
- Accessibility, keyboard navigation, browser compatibility and documentation.
- Independently verified international adapters (without broadening host permissions unnecessarily).

Keep changes small and reviewable. Add a synthetic regression case, run the syntax check and default test suite, then run the browser suite where available. Explain what was tested and what could not be checked.

Please never submit real buyer names, postal or email addresses, phone numbers, order identifiers, account screenshots, credentials, or unredacted eBay DOM. Recreate the smallest possible HTML fragment using invented values. Describe browser and userscript-manager versions and the affected eBay page type.

Use the repository issue templates to report a problem or suggest an improvement. Contributions are subject to review and the repository's GPL-3.0-only license.
