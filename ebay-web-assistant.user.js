// ==UserScript==
// @name         eBay Web Assistant
// @namespace    urn:ebay-web-assistant:lawrenceoz
// @version      1.4.0-rc.1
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
        fields[fields.length - 1] = dedupeLocality(fields.at(-1), suburb);
        if (!fields.at(-1)) throw new Error('Street address is incomplete.');
        return { recipient, addressLines: fields, suburb, state, postcode, phone: clean(phoneNumber) };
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
#addresses .street-line, #addresses .phone-number { padding-left: 1em; }
#addresses .locality { padding-left: 1em; }
#addresses .hideable { font-size: 12pt; }
#no-bend { margin-left: -2cm; font-size: 30pt; color: #717171; margin-bottom: 1.5em; }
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
            <label class="control" for="rotation">Orientation
                <select id="rotation"><option value="0">Normal</option><option value="90">Rotated 90°</option></select>
            </label>
            <label class="control" for="local-file">Optional local image
                <input id="local-file" type="file" accept="image/png,image/jpeg,image/webp">
            </label>
            <button id="remove-image" class="action" type="button" hidden>Remove image</button>
            <button id="save-settings" class="action" type="button">Save paper &amp; font</button>
            <button id="reset-position" class="action" type="button">Reset position</button>
            <button id="print" class="action" type="button">Print</button>
        </div>
        <p class="help">Drag the handle to position the address. Double-click the address block to center/reset; Esc restores its starting position. Right-click the optional phone, note or image to hide it. Printer margins vary; confirm the preview before printing.</p>
        <p id="status" role="status" aria-live="polite"></p>
    </section>
    <main id="preview">
        <div id="page" data-initial-rotation="${rotated ? 90 : 0}">
            <div id="addresses">
                <button id="dragHandle" type="button" tabindex="-1">Drag</button>
                <div id="no-bend" ${rotated ? '' : 'hidden'}>--PLEASE DO NOT BEND--</div>
                <div class="hideable">*Leave in mailbox or safe place if unattended*</div>
                <div class="recipient">To: ${escapeHTML(data.recipient)}</div>
                <div class="phone-number" ${data.phone ? '' : 'hidden'}>${escapeHTML(data.phone)}</div>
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
        const status = $('status');
        let width = 210, height = 297, rotation = 0, startLeft = 26, startTop = 120;
        let centered = false, dragging = false, imageUrl = null;

        function message(text, warning = false) {
            status.textContent = text;
            status.dataset.warning = String(warning);
        }
        function mmToPx() { return page.offsetWidth / width; }
        function pxToMm(px) { return px / mmToPx(); }
        function currentLeft() { return parseFloat(getComputedStyle(block).left); }
        function currentTop() { return parseFloat(getComputedStyle(block).top); }
        function setPosition(left, top) {
            block.style.left = left + 'mm';
            block.style.top = top + 'mm';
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
            setPosition(startLeft, startTop);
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
        function valid(n, min, max) {
            return Number.isFinite(n) && n >= min && n <= max;
        }
        function round(n) { return Math.round(n * 10) / 10; }

        function applyPaper({ reset = true } = {}) {
            const paper = $('paper').value;
            const custom = paper === 'custom';
            $('width-control').hidden = $('height-control').hidden = !custom;
            let dims = custom ? [Number($('paper-width').value), Number($('paper-height').value)] : sizes[paper];
            const font = Number($('font-size').value);
            if (!dims || !dims.every(n => valid(n, 75, 420)) || !valid(font, 8, 30)) {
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
            $('no-bend').hidden = rotation === 0;
            // Original A4 defaults: 26mm left; 120mm normal, 70mm rotated.
            startLeft = round(26 * width / 210);
            startTop = round((rotation ? 70 : 120) * height / 297);
            if (reset) restore();
            message('');
            checkBounds();
            return true;
        }

        function loadSettings() {
            try {
                const saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {};
                if (Object.hasOwn(sizes, saved.paper) || saved.paper === 'custom') $('paper').value = saved.paper;
                if (valid(saved.width, 75, 420)) $('paper-width').value = saved.width;
                if (valid(saved.height, 75, 420)) $('paper-height').value = saved.height;
                if (valid(saved.font, 8, 30)) $('font-size').value = saved.font;
            } catch (_) { /* Preview must still work if storage is unavailable. */ }
        }
        function saveSettings() {
            if (!applyPaper({ reset: false })) return;
            try {
                // Persist generic layout only: no order fields or image bytes.
                localStorage.setItem(storageKey, JSON.stringify({
                    paper: $('paper').value, width, height, font: Number($('font-size').value)
                }));
                if (!isOffPage()) message('Paper and font saved on this browser.');
            } catch (_) {
                message('Settings could not be saved in this browser; printing still works.', true);
            }
        }

        function removeImage() {
            const img = $('local-image');
            img.hidden = true;
            img.removeAttribute('src');
            if (imageUrl) URL.revokeObjectURL(imageUrl);
            imageUrl = null;
            $('local-file').value = '';
            $('remove-image').hidden = true;
            checkBounds();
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
            const previous = imageUrl;
            if (previous) URL.revokeObjectURL(previous);
            const chosen = URL.createObjectURL(file);
            imageUrl = chosen;
            const img = $('local-image');
            img.onload = () => {
                if (imageUrl !== chosen) return;
                if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth > 4096 || img.naturalHeight > 4096) {
                    removeImage(); message('Image dimensions must be at most 4096 × 4096 pixels.', true); return;
                }
                img.hidden = false;
                $('remove-image').hidden = false;
                checkBounds();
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
            const optional = event.target.closest('.phone-number, .hideable, .forsign');
            if (!optional) return;
            event.preventDefault();
            if (optional.id === 'local-image') removeImage();
            else optional.hidden = true;
            checkBounds();
        });
        document.addEventListener('keydown', event => { if (event.key === 'Escape') restore(); });
        ['paper', 'paper-width', 'paper-height', 'rotation'].forEach(id => $(id).addEventListener('change', () => applyPaper()));
        $('font-size').addEventListener('change', () => applyPaper({ reset: false }));
        $('save-settings').addEventListener('click', saveSettings);
        $('reset-position').addEventListener('click', restore);
        $('print').addEventListener('click', () => {
            if (!applyPaper({ reset: false })) return;
            if (isOffPage() && !window.confirm('Some content lies outside the selected paper. Print anyway?')) return;
            window.print();
        });
        window.addEventListener('beforeprint', checkBounds);
        document.addEventListener('DOMContentLoaded', checkBounds, { once: true });
        $('rotation').value = page.dataset.initialRotation;
        loadSettings();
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
