# Changelog

## 1.4.0-rc.2 — experimental preview candidate

- Neutral centered layout by default, with the original placement available as an explicit alternative. The two double-click triggers retain their initial orientation.
- Phone, delivery note, handling label and local image are disabled by default; predefined plain-text templates are deliberate per-print opt-ins. No wording or optional-content selection persists.
- Numeric visible X/Y millimetre placement for both orientations, synchronized after drag, centering, reset, font and optional-content changes.
- Save a generic placement calibration for the current paper, preset and orientation along with paper/font settings. Prior settings migrate without enabling optional content.
- New regression checks for neutral defaults, storage allowlist, hostile template values, invalid coordinates and placement synchronization; RC2 real-browser run pending.

## 1.4.0-rc.1 — experimental preview candidate

- English-first installable userscript, installation guide and contribution materials.
- Retains the two original A4 double-click modes, dragging, centering/reset, Escape and right-click hiding of optional sections.
- Replaces the hard-coded remote image with a user-selected, temporary local raster image.
- Safer AU address parsing, preservation of leading-zero postcodes and original name/street casing, validation of state and postcode, ambiguity handling.
- Paper presets (A4, DL, C6, C5, US #10), custom sizes, font setting, normal/rotated selection, bounds warning and print button.
- Generic paper and font settings only are stored locally.
- Content Security Policy on generated preview, escaped order text, popup failure reporting and Blob URL cleanup.
- Dependency-free synthetic entry/controller tests plus a separate real-browser test suite.

