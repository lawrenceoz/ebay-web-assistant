// ==UserScript==
// @name         eBay Web Assistant
// @namespace    urn:ebay-web-assistant:lawrenceoz
// @version      1.4.0-rc.3
// @description  Local shipping-address print previews for eBay Australia.
// @author       LawrenceOZ
// @license      GPL-3.0-only
// @match        https://www.ebay.com.au/mesh/ord/details*
// @grant        none
// @run-at       document-end
// ==/UserScript==

// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 LawrenceOZ
// Free software under GNU GPL version 3. No warranty; see LICENSE.

(function () {
    'use strict';

    const FIELDS = '.tooltip__host.clickable';
    const COPY_BUTTON = 'button[aria-label="Copy address to clipboard."]';
    const STORAGE_KEY = 'ebay-web-assistant:print-settings:v1';
    const AU_STATES = {
        'new south wales': 'NSW', nsw: 'NSW',
        victoria: 'VIC', vic: 'VIC',
        queensland: 'QLD', qld: 'QLD',
        'western australia': 'WA', wa: 'WA',
        'south australia': 'SA', sa: 'SA',
        tasmania: 'TAS', tas: 'TAS',
        'northern territory': 'NT', nt: 'NT',
        'australian capital territory': 'ACT', act: 'ACT'
    };

    function clean(value) {
        return String(value ?? '').trim().replace(/\s+/gu, ' ');
    }

    function escapeHTML(value) {
        return String(value ?? '').replace(/&/g, '&amp;')
            .replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // Only deduplicate when the eBay street text clearly contains a separated
    // trailing locality. Never remove a suffix inside a word (e.g. Newtown/Town).
    function dedupeLocality(street, suburb) {
        if (!street || !suburb) return street;
        const escaped = suburb.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&');
        // Require an explicit punctuation separator; spaces can be part of a
        // legitimate street address, so leave ambiguous cases intact.
        return street.replace(new RegExp('(?:,\\s*|\\s+[–—-]\\s+)' + escaped + '$', 'iu'), '').trim();
    }

    // The known AU order-page structure places state and postcode at the end,
    // optionally followed by Australia. Anchor to those fields rather than
    // counting the entire collection, and retain all address lines.
    function parseAddress(rawFields, phoneNumber) {
        const fields = rawFields.map(clean);
        if (fields.length < 5 || fields.length > 12 || !fields[0]) {
            throw new Error('Shipping address is incomplete or its layout is unsupported. Check the order address before printing.');
        }
        if (/^(australia|au)$/i.test(fields.at(-1))) fields.pop();
        // A repeated state/postcode pair before the final tail is evidence of
        // more than one address. Refuse to mix a recipient from one with the
        // locality of another, even if an outer element looks like one block.
        for (let i = 1; i < fields.length - 2; i++) {
            if (Object.hasOwn(AU_STATES, fields[i].toLowerCase()) && /^\d{4}$/.test(fields[i + 1])) {
                throw new Error('Multiple or ambiguous shipping addresses detected. Double-click one complete address only.');
            }
        }
        const postcode = fields.pop();
        const rawState = fields.pop();
        const suburb = fields.pop();
        const recipient = fields.shift();
        const stateKey = String(rawState || '').toLowerCase();
        const state = Object.hasOwn(AU_STATES, stateKey) ? AU_STATES[stateKey] : null;
        if (!recipient || !suburb || !state || !/^\d{4}$/.test(postcode || '') ||
            !fields.length || fields.some(line => !line)) {
            throw new Error('Unable to validate an Australian shipping address. International and unfamiliar layouts are not supported in this preview.');
        }
        // Classify only standalone, explicitly labelled identifier rows after
        // the recipient. Never inspect the recipient or locality for identifiers,
        // and never hide an ordinary row merely because it mentions eBay.
        const identifiers = [];
        const addressLines = [];
        for (const field of fields) {
            if (/^ebay\s*:\s*\S/iu.test(field)) identifiers.push(field);
            else addressLines.push(field);
        }
        if (!addressLines.some(line => !/^ebay\s*:\s*$/iu.test(line))) throw new Error('Street address is incomplete.');
        addressLines[addressLines.length - 1] = dedupeLocality(addressLines.at(-1), suburb);
        if (!addressLines.at(-1)) throw new Error('Street address is incomplete.');
        return { recipient, identifiers, addressLines, suburb, state, postcode, phone: clean(phoneNumber) };
    }

    function getAddressData(source) {
        let area = source.closest('.address');
        if (!area) {
            const candidates = [...document.querySelectorAll('.address')].filter(node => node.querySelector(FIELDS));
            if (candidates.length !== 1) {
                throw new Error('Could not identify a single shipping address. Double-click the intended address area instead.');
            }
            area = candidates[0];
        }
        if ([...area.querySelectorAll('.address')].some(node => node.querySelector(FIELDS))) {
            throw new Error('Nested shipping address blocks detected. Double-click the intended individual address.');
        }
        const fields = [...area.querySelectorAll(FIELDS)].map(node => node.textContent);
        const phones = [...document.querySelectorAll('.phone.ship-itm ' + FIELDS)];
        // With more than one address on screen, an unscoped phone can belong
        // to another recipient; omit it rather than guessing.
        const populatedAreas = [...document.querySelectorAll('.address')].filter(node => node.querySelector(FIELDS));
        const phone = populatedAreas.length === 1 && phones.length === 1 ? phones[0].textContent : '';
        return parseAddress(fields, phone);
    }

    function createPrintHTML(copyMode, data) {
        const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
        const streetLines = data.addressLines.map(line => '<div class="street-line">' + escapeHTML(line) + '</div>').join('');
        const identifierLines = data.identifiers.map(line => '<div class="ebay-identifier" title="Right-click to hide this eBay identifier">' + escapeHTML(line) + '</div>').join('');
        const rotated = !copyMode;
        return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>eBay Web Assistant | Print preview</title>
<style id="paper-rule">@page { size: A4 portrait; margin: 0; }</style>
<style>
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; padding: 0; font-family: Arial, sans-serif; }
body { background: #ddd; color: #111; }
.toolbar { position: sticky; top: 0; z-index: 5; background: #fff; box-shadow: 0 1px 4px #777; padding: 10px 12px; }
.toolbar h1 { font-size: 17px; margin: 0 0 8px; }
.controls { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: end; }
.control { display: flex; flex-direction: column; gap: 3px; font-size: 12px; }
.control select, .control input, .control button, .action { font: 14px Arial, sans-serif; min-height: 30px; }
input[type=number] { width: 80px; }
input[type=file] { max-width: 250px; }
.help { font-size: 12px; margin: 8px 0 0; color: #444; }
#status { min-height: 1.2em; font-size: 13px; margin: 4px 0; }
#status[data-warning="true"] { color: #a12816; font-weight: bold; }
#preview { padding: 15px; overflow: auto; }
#page { position: relative; margin: 0 auto; width: 210mm; height: 297mm; background: white; box-shadow: 0 2px 12px #999; overflow: hidden; }
#addresses { position: absolute; top: 120mm; left: 26mm; width: max-content; max-width: 175mm;
    font-family: Arial, Helvetica, sans-serif; font-size: 16pt; font-weight: bold; color: #111; line-height: 1.5;
    user-select: text; transform-origin: center center; overflow-wrap: anywhere; }
#addresses .street-line, #addresses .phone-number, #addresses .ebay-identifier { padding-left: 1em; }
#addresses .locality { padding-left: 1em; }
#addresses .hideable { font-size: 12pt; }
#handling-label { font-size: 22pt; color: #333; margin: 0 0 0.6em; font-weight: bold; }
#delivery-note { font-size: 12pt; margin-bottom: 0.35em; }
#dragHandle { position: absolute; top: -29px; left: 0; padding: 4px 12px; background: #444;
    color: white; border: 0; border-radius: 4px; font: 12px Arial, sans-serif; cursor: grab; touch-action: none; user-select: none; }
#dragHandle:active { cursor: grabbing; }
#local-image { display: block; max-width: 64mm; max-height: 24mm; width: auto; height: auto; object-fit: contain; margin: 2mm 0 0 1em; }
@media print {
    html, body { margin: 0; padding: 0; background: white; }
    #preview { padding: 0; overflow: visible; }
    #page { margin: 0; box-shadow: none; }
    .toolbar, #dragHandle { display: none !important; }
}
</style>
</head>
<body>
    <section class="toolbar">
        <h1>eBay Web Assistant · Print preview</h1>
        <div class="controls">
            <label class="control" for="paper">Paper
                <select id="paper">
                    <option value="A4">A4 · 210 × 297 mm</option>
                    <option value="DL">DL · 220 × 110 mm</option>
                    <option value="C6">C6 · 162 × 114 mm</option>
                    <option value="C5">C5 · 229 × 162 mm</option>
                    <option value="US10">US #10 · 241.3 × 104.8 mm</option>
                    <option value="custom">Custom</option>
                </select>
            </label>
            <label class="control" for="paper-width" id="width-control" hidden>Width (mm)
                <input id="paper-width" type="number" min="75" max="420" step="0.1" value="210">
            </label>
            <label class="control" for="paper-height" id="height-control" hidden>Height (mm)
                <input id="paper-height" type="number" min="75" max="420" step="0.1" value="297">
            </label>
            <label class="control" for="font-size">Font (pt)
                <input id="font-size" type="number" min="8" max="30" step="1" value="16">
            </label>
            <label class="control" for="layout">Starting layout
                <select id="layout">
                    <option value="general">General · centered</option>
                    <option value="original">Original · legacy offsets</option>
                </select>
            </label>
            <label class="control" for="rotation">Orientation
                <select id="rotation"><option value="0">Normal</option><option value="90">Rotated 90°</option></select>
            </label>
            <label class="control" for="position-x">X · from left (mm)
                <input id="position-x" type="number" min="-420" max="420" step="0.1" value="0">
            </label>
            <label class="control" for="position-y">Y · from top (mm)
                <input id="position-y" type="number" min="-420" max="420" step="0.1" value="0">
            </label>
            <label class="control" for="show-phone">Phone on this print
                <input id="show-phone" type="checkbox" ${data.phone ? '' : 'disabled'}>
            </label>
            <label class="control" for="delivery-template">Delivery note (optional)
                <select id="delivery-template">
                    <option value="none">None</option>
                    <option value="safe-place">Leave in mailbox or safe place if unattended</option>
                    <option value="ring-bell">Please ring the bell</option>
                    <option value="do-not-leave">Please do not leave unattended</option>
                </select>
            </label>
            <label class="control" for="handling-template">Handling label (optional)
                <select id="handling-template">
                    <option value="none">None</option>
                    <option value="no-bend">Please do not bend</option>
                    <option value="care">Handle with care</option>
                    <option value="fragile">Fragile</option>
                </select>
            </label>
            <label class="control" for="local-file">Optional local image
                <input id="local-file" type="file" accept="image/png,image/jpeg,image/webp">
            </label>
            <button id="remove-image" class="action" type="button" hidden>Remove image</button>
            <button id="save-settings" class="action" type="button">Save layout</button>
            <button id="reset-position" class="action" type="button">Reset position</button>
            <button id="print" class="action" type="button">Print</button>
        </div>
        <p class="help">X and Y are the visible address block’s left/top offsets on the paper, including rotation. Drag to adjust; double-click the address block to center/reset; Esc restores the starting position. Phone, note, label and image are off until selected for this print. Right-click an eBay identifier line or another optional printed item to hide that item only. Save layout saves only generic paper, font and placement settings. Printer margins vary; confirm the preview before printing.</p>
        <p id="status" role="status" aria-live="polite"></p>
    </section>
    <main id="preview">
        <div id="page" data-initial-rotation="${rotated ? 90 : 0}">
            <div id="addresses">
                <button id="dragHandle" type="button" tabindex="-1">Drag</button>
                <div id="handling-label" class="hideable" hidden></div>
                <div id="delivery-note" class="hideable" hidden></div>
                <div class="recipient">To: ${escapeHTML(data.recipient)}</div>
                <div id="phone-number" class="phone-number" hidden>${escapeHTML(data.phone)}</div>
                ${identifierLines}
                ${streetLines}
                <div class="locality">${escapeHTML(data.suburb)}, ${escapeHTML(data.state)} ${escapeHTML(data.postcode)}</div>
                <img id="local-image" class="forsign" alt="Local print image" hidden>
            </div>
        </div>
    </main>
<script nonce="${nonce}">(${popupController.toString()})();</script>
</body>
</html>`;
    }

    // This function is serialized into a CSP-restricted Blob document. Keep it
    // self-contained; do not interpolate raw order fields into its source.
    function popupController() {
        'use strict';
        const $ = id => document.getElementById(id);
        const page = $('page'), block = $('addresses'), handle = $('dragHandle');
        const storageKey = 'ebay-web-assistant:print-settings:v1';
        const sizes = { A4: [210, 297], DL: [220, 110], C6: [162, 114], C5: [229, 162], US10: [241.3, 104.8] };
        const allowedImages = new Set(['image/png', 'image/jpeg', 'image/webp']);
        // Fixed, plain-text options. Never accept arbitrary HTML or save
        // wording/optional content between orders.
        const deliveryTemplates = {
            none: '', 'safe-place': 'Leave in mailbox or safe place if unattended',
            'ring-bell': 'Please ring the bell', 'do-not-leave': 'Please do not leave unattended'
        };
        const handlingTemplates = {
            none: '', 'no-bend': 'PLEASE DO NOT BEND', care: 'HANDLE WITH CARE', fragile: 'FRAGILE'
        };
        const status = $('status');
        let width = 210, height = 297, rotation = 0, startX = 0, startY = 0;
        let centered = false, dragging = false, imageUrl = null, savedCalibration = null;
        const round = n => Math.round(n * 10) / 10;
        const valid = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
        const validPreset = value => value === 'general' || value === 'original';
        const validPaper = value => typeof value === 'string' && (Object.hasOwn(sizes, value) || value === 'custom');
        const validCoordinate = value => valid(value, -420, 420);

        function message(text, warning = false) {
            status.textContent = text;
            status.dataset.warning = String(warning);
        }
        function mmToPx() { return page.getBoundingClientRect().width / width; }
        function pxToMm(px) { return px / mmToPx(); }
        function currentLeft() { return parseFloat(getComputedStyle(block).left); }
        function currentTop() { return parseFloat(getComputedStyle(block).top); }
        function visiblePosition() {
            const p = page.getBoundingClientRect(), b = block.getBoundingClientRect();
            return { x: pxToMm(b.left - p.left), y: pxToMm(b.top - p.top) };
        }
        function syncPosition() {
            const { x, y } = visiblePosition();
            if (Number.isFinite(x) && Number.isFinite(y)) {
                $('position-x').value = String(round(x));
                $('position-y').value = String(round(y));
            }
        }
        // Internal CSS origin is unrotated; X/Y displayed to the seller refer
        // to the visible transformed bounding box, independent of orientation.
        function setPosition(left, top) {
            block.style.left = left + 'mm';
            block.style.top = top + 'mm';
            syncPosition();
        }
        function moveToVisible(x, y) {
            const current = visiblePosition();
            setPosition(pxToMm(currentLeft()) + x - current.x, pxToMm(currentTop()) + y - current.y);
        }
        function typedPosition() {
            const xText = String($('position-x').value).trim(), yText = String($('position-y').value).trim();
            const x = Number(xText), y = Number(yText);
            if (!xText || !yText || !validCoordinate(x) || !validCoordinate(y)) {
                message('Enter X and Y between -420 and 420 mm.', true);
                return null;
            }
            return { x: round(x), y: round(y) };
        }
        function applyTypedPosition() {
            const position = typedPosition();
            if (!position) return false;
            moveToVisible(position.x, position.y);
            centered = false;
            message('');
            checkBounds();
            return true;
        }
        function isOffPage() {
            const p = page.getBoundingClientRect(), b = block.getBoundingClientRect();
            // Allow for sub-pixel millimetre rounding; ignore the drag handle.
            return b.left < p.left - 1 || b.right > p.right + 1 || b.top < p.top - 1 || b.bottom > p.bottom + 1;
        }
        function checkBounds() {
            if (isOffPage()) message('Some content extends outside the selected paper. Adjust position, font, or orientation before printing.', true);
            else if (status.dataset.warning === 'true') message('');
        }
        function restore() {
            moveToVisible(startX, startY);
            centered = false;
            checkBounds();
        }
        function center() {
            const p = page.getBoundingClientRect(), b = block.getBoundingClientRect();
            if (rotation === 90) {
                setPosition(pxToMm(currentLeft()), pxToMm(currentTop() + (p.top + p.height / 2) - (b.top + b.height / 2)));
            } else {
                setPosition(pxToMm(currentLeft() + (p.left + p.width / 2) - (b.left + b.width / 2)), pxToMm(currentTop()));
            }
            centered = true;
            checkBounds();
        }
        function setStartingPosition(paper, preset) {
            if (savedCalibration && savedCalibration.paper === paper && savedCalibration.preset === preset &&
                savedCalibration.width === width && savedCalibration.height === height && savedCalibration.rotation === rotation) {
                moveToVisible(savedCalibration.x, savedCalibration.y);
            } else if (preset === 'original') {
                // Exact old A4 CSS origin, proportionally adapted for other paper.
                setPosition(round(26 * width / 210), round((rotation ? 70 : 120) * height / 297));
            } else {
                // Neutral preview starts centered on the visible address box.
                // Clamp to a small margin when content is too large to fit; the
                // bounds warning stays visible, never silently auto-shrink.
                const p = page.getBoundingClientRect(), b = block.getBoundingClientRect();
                moveToVisible(Math.max(5, pxToMm(p.width - b.width) / 2), Math.max(5, pxToMm(p.height - b.height) / 2));
            }
            ({ x: startX, y: startY } = visiblePosition());
            centered = false;
        }

        function applyPaper({ reset = true } = {}) {
            const previous = reset ? null : visiblePosition();
            const paper = $('paper').value;
            const custom = paper === 'custom';
            $('width-control').hidden = $('height-control').hidden = !custom;
            let dims = custom ? [Number($('paper-width').value), Number($('paper-height').value)] : sizes[paper];
            const font = Number($('font-size').value);
            if (!validPaper(paper) || !dims || !dims.every(n => valid(n, 75, 420)) || !valid(font, 8, 30)) {
                message('Enter a paper width/height of 75–420 mm and a font size of 8–30 pt.', true);
                return false;
            }
            [width, height] = dims.map(round);
            rotation = $('rotation').value === '90' ? 90 : 0;
            page.style.width = width + 'mm';
            page.style.height = height + 'mm';
            $('paper-rule').textContent = '@page { size: ' + width + 'mm ' + height + 'mm; margin: 0; }';
            block.style.fontSize = font + 'pt';
            block.style.transform = rotation ? 'rotate(90deg)' : 'none';
            block.style.maxWidth = Math.min(rotation ? height - 12 : width - 12, 175) + 'mm';
            if (reset) setStartingPosition(paper, validPreset($('layout').value) ? $('layout').value : 'general');
            else if (previous && Number.isFinite(previous.x) && Number.isFinite(previous.y)) moveToVisible(previous.x, previous.y);
            else syncPosition();
            message('');
            checkBounds();
            return true;
        }

        function loadSettings() {
            try {
                const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
                if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;
                // Migrate old paper/font safely; never infer note or phone
                // consent even if unknown fields are present in stored JSON.
                if (validPaper(saved.paper)) $('paper').value = saved.paper;
                if (valid(saved.width, 75, 420)) $('paper-width').value = saved.width;
                if (valid(saved.height, 75, 420)) $('paper-height').value = saved.height;
                if (valid(saved.font, 8, 30)) $('font-size').value = saved.font;
                if (validPreset(saved.preset)) $('layout').value = saved.preset;
                if (validPaper(saved.paper) && validPreset(saved.preset) &&
                    valid(saved.width, 75, 420) && valid(saved.height, 75, 420) &&
                    saved.placement && [0, 90].includes(saved.placement.rotation) &&
                    validCoordinate(saved.placement.x) && validCoordinate(saved.placement.y)) {
                    savedCalibration = {
                        paper: saved.paper, preset: saved.preset, width: round(saved.width), height: round(saved.height),
                        rotation: saved.placement.rotation, x: round(saved.placement.x), y: round(saved.placement.y)
                    };
                }
            } catch (_) { /* Preview must still work if storage is unavailable. */ }
        }
        function saveSettings() {
            const position = typedPosition();
            if (!position || !applyPaper({ reset: false })) return;
            moveToVisible(position.x, position.y);
            const preset = validPreset($('layout').value) ? $('layout').value : 'general';
            const paper = $('paper').value;
            try {
                // Whitelist generic numbers and layout enums ONLY. The per-print
                // phone, note/label selections and image are never persisted.
                localStorage.setItem(storageKey, JSON.stringify({
                    paper, width, height, font: Number($('font-size').value), preset,
                    placement: { x: position.x, y: position.y, rotation }
                }));
                savedCalibration = { paper, preset, width, height, rotation, ...position };
                ({ x: startX, y: startY } = visiblePosition());
                centered = false;
                if (!isOffPage()) message('Paper, font and placement saved for this orientation on this browser.');
                else checkBounds();
            } catch (_) {
                message('Settings could not be saved in this browser; printing still works.', true);
            }
        }

        function preservePlacement(mutate) {
            const previous = visiblePosition();
            mutate();
            if (Number.isFinite(previous.x) && Number.isFinite(previous.y)) moveToVisible(previous.x, previous.y);
            else syncPosition();
            checkBounds();
        }
        function applyTemplate(selectId, targetId, templates) {
            const select = $(selectId), target = $(targetId);
            if (!Object.hasOwn(templates, select.value)) select.value = 'none';
            const wording = templates[select.value];
            preservePlacement(() => {
                target.textContent = wording;
                target.hidden = !wording;
            });
        }
        function applyPhone() {
            preservePlacement(() => {
                $('phone-number').hidden = $('show-phone').disabled || !$('show-phone').checked;
            });
        }

        $('delivery-template').addEventListener('change', () => applyTemplate('delivery-template', 'delivery-note', deliveryTemplates));
        $('handling-template').addEventListener('change', () => applyTemplate('handling-template', 'handling-label', handlingTemplates));
        $('show-phone').addEventListener('change', applyPhone);

        function removeImage() {
            const img = $('local-image');
            preservePlacement(() => {
                img.hidden = true;
                img.removeAttribute('src');
            });
            if (imageUrl) URL.revokeObjectURL(imageUrl);
            imageUrl = null;
            $('local-file').value = '';
            $('remove-image').hidden = true;
        }
        $('local-file').addEventListener('change', () => {
            const file = $('local-file').files[0];
            if (!file) return;
            if (!allowedImages.has(file.type) || file.size > 2 * 1024 * 1024 || file.size < 1) {
                removeImage();
                message('Choose a PNG, JPEG or WebP file no larger than 2 MB.', true);
                return;
            }
            // Read only the selected local file; it is never uploaded or saved.
            const img = $('local-image');
            // Hide the old image before changing its intrinsic dimensions.
            // In rotated mode that dimension change would otherwise move
            // the visible address box before the new image's load event.
            preservePlacement(() => { img.hidden = true; img.removeAttribute('src'); });
            const previous = imageUrl;
            if (previous) URL.revokeObjectURL(previous);
            const chosen = URL.createObjectURL(file);
            imageUrl = chosen;
            img.onload = () => {
                if (imageUrl !== chosen) return;
                if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth > 4096 || img.naturalHeight > 4096) {
                    removeImage(); message('Image dimensions must be at most 4096 × 4096 pixels.', true); return;
                }
                preservePlacement(() => { img.hidden = false; });
                $('remove-image').hidden = false;
            };
            img.onerror = () => { if (imageUrl === chosen) { removeImage(); message('The selected image could not be opened.', true); } };
            img.src = chosen;
        });
        $('remove-image').addEventListener('click', removeImage);
        window.addEventListener('pagehide', () => { if (imageUrl) URL.revokeObjectURL(imageUrl); });
        block.addEventListener('dblclick', event => {
            if (event.target instanceof Element && event.target.closest('#dragHandle')) return;
            centered ? restore() : center();
        });
        handle.addEventListener('pointerdown', event => {
            if (event.button !== 0 || dragging) return;
            event.preventDefault();
            event.stopPropagation();
            dragging = true;
            const pointerId = event.pointerId, x = event.clientX, y = event.clientY;
            const left = currentLeft(), top = currentTop();
            try { handle.setPointerCapture(pointerId); } catch (_) { /* No capture: window fallback remains active. */ }
            function move(ev) {
                if (!dragging || ev.pointerId !== pointerId) return;
                setPosition(pxToMm(left + ev.clientX - x), pxToMm(top + ev.clientY - y));
                centered = false;
                checkBounds();
            }
            function stop(ev) {
                if (ev && typeof ev.pointerId === 'number' && ev.pointerId !== pointerId) return;
                dragging = false;
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', stop);
                window.removeEventListener('pointercancel', stop);
                handle.removeEventListener('lostpointercapture', stop);
                window.removeEventListener('blur', stop);
                try { if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId); } catch (_) { /* Already released. */ }
            }
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', stop);
            window.addEventListener('pointercancel', stop);
            handle.addEventListener('lostpointercapture', stop);
            window.addEventListener('blur', stop);
        });
        block.addEventListener('contextmenu', event => {
            if (!(event.target instanceof Element)) return;
            const optional = event.target.closest('.phone-number, .hideable, .forsign, .ebay-identifier');
            if (!optional) return;
            event.preventDefault();
            if (optional.id === 'local-image') removeImage();
            else if (optional.id === 'delivery-note') {
                $('delivery-template').value = 'none';
                applyTemplate('delivery-template', 'delivery-note', deliveryTemplates);
            } else if (optional.id === 'handling-label') {
                $('handling-template').value = 'none';
                applyTemplate('handling-template', 'handling-label', handlingTemplates);
            } else if (optional.id === 'phone-number') {
                $('show-phone').checked = false;
                applyPhone();
            } else preservePlacement(() => { optional.hidden = true; });
            checkBounds();
        });
        document.addEventListener('keydown', event => { if (event.key === 'Escape') restore(); });
        ['paper', 'paper-width', 'paper-height', 'rotation', 'layout'].forEach(id => $(id).addEventListener('change', () => applyPaper()));
        ['position-x', 'position-y'].forEach(id => $(id).addEventListener('change', applyTypedPosition));
        $('font-size').addEventListener('change', () => applyPaper({ reset: false }));
        $('save-settings').addEventListener('click', saveSettings);
        $('reset-position').addEventListener('click', restore);
        $('print').addEventListener('click', () => {
            const position = typedPosition();
            if (!position || !applyPaper({ reset: false })) return;
            moveToVisible(position.x, position.y);
            if (isOffPage() && !window.confirm('Some content lies outside the selected paper. Print anyway?')) return;
            window.print();
        });
        window.addEventListener('beforeprint', checkBounds);
        document.addEventListener('DOMContentLoaded', checkBounds, { once: true });
        $('rotation').value = page.dataset.initialRotation;
        loadSettings();
        // Per-print phone, label, note and image start off, even when migrating settings.
        // Explicit eBay identifier rows remain visible until individually hidden.
        $('show-phone').checked = false;
        $('delivery-template').value = $('handling-template').value = 'none';
        applyTemplate('delivery-template', 'delivery-note', deliveryTemplates);
        applyTemplate('handling-template', 'handling-label', handlingTemplates);
        applyPhone();
        applyPaper();
    }

    function openPrintPopup(source, copyMode) {
        let data;
        try { data = getAddressData(source); }
        catch (error) {
            alert(error instanceof Error ? error.message : 'Unable to read shipping address.');
            return false;
        }
        const blob = new Blob([createPrintHTML(copyMode, data)], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        let popup;
        try { popup = window.open(url, '_blank', 'width=850,height=900'); }
        catch (_) { popup = null; }
        if (!popup) {
            URL.revokeObjectURL(url);
            alert('Print preview was blocked. Allow popups for this eBay page and try again.');
            return false;
        }
        try { popup.opener = null; } catch (_) { /* Some browser policies already isolate popups. */ }
        const cleanup = setInterval(() => {
            if (popup.closed) {
                clearInterval(cleanup);
                URL.revokeObjectURL(url);
            }
        }, 2000);
        return true;
    }

    // Preserve normal single-click behavior. Only consume successful double clicks.
    document.addEventListener('dblclick', event => {
        if (!(event.target instanceof Element)) return;
        const copyButton = event.target.closest(COPY_BUTTON);
        const area = event.target.closest('.address');
        if (!copyButton && !area) return;
        if (openPrintPopup(copyButton || area, Boolean(copyButton))) {
            event.preventDefault();
            event.stopPropagation();
        }
    }, true);
})();
