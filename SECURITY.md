# Security and privacy

The userscript is intended to read only shipping information from the active, authorized Australian order-details page. It must not upload, cache or log order contents; fetch remote branding assets; add analytics; or request permissions unrelated to local printing.

The generated preview uses escaped field text and restrictive Content Security Policy. The built-in unsigned non-branded declaration contains no external resources. Local raster images, delivery notes and handling labels are ephemeral and reset for every parcel. Explicit eBay identifier rows are escaped and may be hidden independently; the global eBay ID checkbox can show/hide them all.

Remember settings starts on for a fresh installation. While on, the privileged userscript manager stores only validated generic paper/font/layout/placement values, five global boolean display preferences, the seller's own bounded sender text, and a non-identifying record revision. Buyer fields (including country, phone and ID), individual hide states, shipping instructions and local image data are never stored. No page-origin storage is written. Legacy generic origin values and old manager sender may be read once when the new record is absent; they are retired after a successful trusted save/clear.

Cache access binds to the exact ready Blob document and writes/deletion require trusted native control or drag events; no cross-window message or privileged global write bridge is exposed. Synthetic recall updates the ordinary printable popup only. Before an automatic write, verify the latest manager record revision; if another preview changed or cleared it, the stale preview refuses to overwrite it. An explicit trusted opt-out/clear replaces the record with an off marker and deletes the legacy sender key. An explicit re-enable intentionally saves the currently entered sender and trusted settings. This is not an atomic cross-process locking guarantee and cannot control the manager’s backup/sync behavior. If storage is unavailable or a write fails, the preview remains usable; inspect/clear manager storage if deletion is reported unsuccessful. Use a trusted browser and never enter buyer information as the sender.

Actual manager isolation and browser integration must be independently verified; the open preview is normal printable content, not an isolated secret document. This is not a general guarantee for the browser, eBay, printing system, operating system, browser extension manager, or printer itself.

Before a stable release:
- Confirm the public repository contains no real buyer or seller-private information, old external asset URLs or secrets.
- Confirm browser and printer behavior under realistic settings.
- Configure a private security-reporting channel or GitHub private vulnerability reporting if offered by the final repository. Do not publish contact credentials or sensitive reports.

For a vulnerability, contact the maintainer privately through GitHub if private vulnerability reporting is available. Do not share exploitable details or real order data in a public issue.
