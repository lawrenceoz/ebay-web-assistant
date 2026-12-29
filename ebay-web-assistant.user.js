// ==UserScript==
// @name         eBay Web Assistant
// @namespace    urn:ebay-web-assistant:lawrenceoz
// @version      1.4.0-rc.13
// @description  Local shipping-address print previews for eBay Australia.
// @author       LawrenceOZ
// @license      GPL-3.0-only
// @match        https://www.ebay.com.au/mesh/ord/details*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @run-at       document-idle
// ==/UserScript==

// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 LawrenceOZ
// Free software under GNU GPL version 3. No warranty; see LICENSE.

(function () {
    'use strict';

    const FIELDS = '.tooltip__host.clickable';
    const COPY_BUTTON = 'button[aria-label="Copy address to clipboard."]';
    const SENDER_CACHE_KEY = 'ebay-web-assistant:sender-address:v1'; // legacy migration only
    const SETTINGS_CACHE_KEY = 'ebay-web-assistant:remembered-settings:v2';
    const LEGACY_LAYOUT_KEY = 'ebay-web-assistant:print-settings:v1';
    // Brand-check the privileged popup/cache boundary with native realm
    // methods. A missing manager DOM interface must not prevent startup.
    const nativeDOM = (() => {
        try {
            return {
                domURL: Object.getOwnPropertyDescriptor(Document.prototype, 'URL')?.get,
                domView: Object.getOwnPropertyDescriptor(Document.prototype, 'defaultView')?.get,
                domRoot: Object.getOwnPropertyDescriptor(Document.prototype, 'documentElement')?.get,
                domHead: Object.getOwnPropertyDescriptor(Document.prototype, 'head')?.get,
                domBody: Object.getOwnPropertyDescriptor(Document.prototype, 'body')?.get,
                domCreate: Document.prototype.createElement, domCreateNS: Document.prototype.createElementNS,
                domText: Document.prototype.createTextNode, domAppend: Node.prototype.appendChild, domInsert: Node.prototype.insertBefore,
                domSetAttr: Element.prototype.setAttribute,
                domById: Document.prototype.getElementById, domCreateEvent: Document.prototype.createEvent,
                domAttribute: Element.prototype.getAttribute, domAdd: EventTarget.prototype.addEventListener,
                domDispatch: EventTarget.prototype.dispatchEvent, domInitEvent: Event.prototype.initEvent,
                domEventType: Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
            };
        } catch (_) { return {}; }
    })();
    const { domURL, domView, domRoot, domHead, domBody, domCreate, domCreateNS, domText, domAppend, domInsert, domSetAttr, domById, domCreateEvent, domAttribute, domAdd,
        domDispatch, domInitEvent, domEventType } = nativeDOM;
    function nativeTrustedEvent(event) {
        try { domEventType.call(event); return event.isTrusted === true; }
        catch (_) { return false; }
    }
    // For ordinary DOM gesture listeners, the browser's own isTrusted flag
    // and popup permission remain decisive even across manager realm wrappers.
    // Privileged GM writes always use the stricter native Event brand above.
    function trustedGesture(event) { return event?.isTrusted === true; }
    function addGestureListener(target, type, listener, options) {
        try { if (typeof domAdd === 'function') { domAdd.call(target, type, listener, options); return; } }
        catch (_) { /* Manager wrapper may not accept a cross-realm native method. */ }
        target.addEventListener(type, listener, options);
    }
    function nativePopupDocument(popup, expectedURL) {
        try {
            const doc = popup.document;
            if (domView.call(doc) !== popup || domURL.call(doc) !== expectedURL) return null;
            return doc;
        } catch (_) { return null; }
    }
    function nativeReady(doc) {
        try { return domAttribute.call(domRoot.call(doc), 'data-sender-ready') === 'true'; }
        catch (_) { return false; }
    }
    function nativeCacheAvailable() {
        return [domURL, domView, domRoot, domById, domCreateEvent, domAttribute, domAdd,
            domDispatch, domInitEvent, domEventType].every(fn => typeof fn === 'function');
    }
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

    // Sender addresses are the seller's own optional text. Validate the same
    // bounded plain-text format in the preview and before any cache write.
    function normalizeSenderAddress(value) {
        if (typeof value !== 'string' || value.length > 1000) return null;
        const lines = value.replace(/\r\n?/g, '\n').replace(/\t/g, ' ')
            .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
            .split('\n').map(line => line.trim()).filter(Boolean);
        const address = lines.join('\n');
        if (lines.length > 6 || lines.some(line => line.length > 100) || address.length > 420) return null;
        return address;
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
        // Only after the existing AU tail validation succeeds: an explicit AU/Australia
        // is normalized; absent country is inferred from the validated AU order format.
        // Unrecognized country tails fail validation above, never relabeled Australia.
        return { recipient, identifiers, addressLines, suburb, state, postcode, country: 'Australia', phone: clean(phoneNumber) };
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
        const fieldNodes = [...area.querySelectorAll(FIELDS)];
        if (!visible(area) || !fieldNodes.length || !fieldNodes.every(visible)) {
            throw new Error('The shipping address is not fully visible. Use eBay’s required shipping label when the address is hidden.');
        }
        const fields = fieldNodes.map(node => node.textContent);
        const phones = [...document.querySelectorAll('.phone.ship-itm ' + FIELDS)].filter(visible);
        // With more than one address on screen, an unscoped phone can belong
        // to another recipient; omit it rather than guessing.
        const populatedAreas = [...document.querySelectorAll('.address')].filter(node => node.querySelector(FIELDS));
        const phone = populatedAreas.length === 1 && phones.length === 1 ? phones[0].textContent : '';
        return parseAddress(fields, phone);
    }

    // Static, compile-time presentation data. Recipient fields never enter an
    // HTML parser, executable string, or attribute. The blank stays about:blank.
    const PREVIEW_CSP = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
    // Local/system font stacks only. Cache and controls store these fixed keys,
    // never free-form CSS, external font URLs, or recipient content.
    const ADDRESS_FONTS = Object.freeze({
        arial: 'Arial, Helvetica, sans-serif',
        calibri: 'Calibri, Carlito, Arial, sans-serif',
        segoe: '"Segoe UI", Arial, sans-serif',
        verdana: 'Verdana, Geneva, sans-serif',
        tahoma: 'Tahoma, Arial, sans-serif',
        times: '"Times New Roman", Times, serif'
    });
    const ADDRESS_WEIGHTS = Object.freeze({ regular: '400', bold: '700' });
    const allowedChoice = (choices, value) => typeof value === 'string' && Object.hasOwn(choices, value);
    const PREVIEW_CSS = `* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; padding: 0; font-family: Arial, sans-serif; }
body { background: #e8edf1; color: #111; }
.toolbar {
    position: sticky; top: 0; z-index: 5; background: #fff; color: #172731;
    border-bottom: 1px solid #b9c6ce; box-shadow: 0 3px 14px #162f4020;
    font: 13px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
}
.toolbar-header { position: relative; z-index: 2; display: flex; justify-content: space-between; align-items: center;
    gap: 9px; padding: 9px 15px; border-bottom: 1px solid #e0e7eb; background: #fff; }
.toolbar-heading { min-width: 0; }
.brand { margin: 0 0 1px; color: #536b78; font-size: 10px; font-weight: 600; letter-spacing: .035em; }
.toolbar h1 { font-size: 18px; line-height: 1.24; letter-spacing: -.025em; margin: 0; font-weight: 700; }
.header-actions, .inline-actions { display: flex; gap: 7px; align-items: center; flex: none; }
.toolbar button, .toolbar select, .toolbar input, .toolbar textarea { font: inherit; color: inherit; }
.toolbar button, .toolbar select, .toolbar input[type=number], .toolbar textarea {
    min-height: 34px; background: #fff; border: 1px solid #aebdc6; border-radius: 6px;
}
.toolbar button { cursor: pointer; font-weight: 600; padding: 5px 10px; }
.toolbar button:enabled:hover { background: #edf4f5; border-color: #59828b; }
.toolbar button:disabled, .toolbar input:disabled { cursor: not-allowed; opacity: .55; }
.toolbar :is(button, input, select, textarea, summary):focus-visible { outline: 2px solid #0b6978; outline-offset: 2px; }
.toolbar .action-primary { display: inline-flex; align-items: center; justify-content: center; gap: 7px;
    min-height: 36px; padding: 6px 14px; color: white; background: #156071; border-color: #156071; }
.toolbar .action-primary:enabled:hover { color: white; background: #104e5c; border-color: #104e5c; }
.toolbar-icon { width: 18px; height: 18px; flex: none; }
.tool-with-tip { position: relative; user-select: none; display: inline-flex; flex: none; }
.toolbar .icon-action { min-width: 36px; min-height: 36px; padding: 7px;
    display: inline-flex; align-items: center; justify-content: center; gap: 5px; }
.tool-tip { position: absolute; right: 0; top: 100%; width: max-content; max-width: min(185px, 70vw);
    border-radius: 5px; background: #253943; color: white; font-size: 12px; font-weight: 500;
    line-height: 1.35; white-space: normal; padding: 6px 8px; z-index: 4;
    opacity: 0; visibility: hidden; pointer-events: none; text-align: left; }
.tool-with-tip[data-tip-active="true"] > .tool-tip { opacity: 1; visibility: visible; pointer-events: auto; }
.image-row .tool-tip { top: auto; bottom: 100%; }
.image-row .tool-with-tip[data-tip-direction="below"] .tool-tip { top: 100%; bottom: auto; }
.touch-label { display: none; }
.controls-pane { overflow: auto; max-height: min(42vh, 380px); padding: 9px 14px 10px;
    overscroll-behavior: contain; scrollbar-gutter: stable; }
.controls { display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
.control-group { min-width: 0; margin: 0; padding: 7px 10px 10px; border: 1px solid #d4e0e5;
    border-radius: 8px; background: #f9fbfc; }
.control-group legend { font-weight: 700; font-size: 13px; line-height: 1.1; padding: 0 4px; color: #274451; }
.field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-items: end; }
.control { display: flex; flex-direction: column; gap: 3px; font-size: 12px; font-weight: 600; min-width: 0; max-width: 100%; }
.control select, .control input[type=number], .control textarea { width: 100%; min-width: 0; max-width: 100%; padding: 5px 7px; }
.control select { text-overflow: ellipsis; }
.typography-grid { grid-template-columns: minmax(0, 1.6fr) minmax(0, .8fr) minmax(0, 1fr); margin-bottom: 6px; }
@media (max-width: 350px) { .field-grid.typography-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .typography-grid .font-family-control { grid-column: 1 / -1; } }
.control select[title] { cursor: pointer; }
#sender-input { min-height: 56px; resize: vertical; }
.checks { display: flex; gap: 2px 14px; flex-wrap: wrap; align-items: center; }
.check { display: inline-flex; gap: 6px; align-items: center; min-height: 29px; font-size: 13px; cursor: pointer; }
.check input { margin: 0; width: 16px; height: 16px; accent-color: #156071; flex: none; }
.sender-control { margin-top: 4px; }
.caption { font-size: 11px; color: #52646f; margin: 4px 0 0; line-height: 1.4; }
.disclosure { border-top: 1px solid #dae3e8; margin-top: 7px; padding-top: 6px; }
.disclosure summary { font-weight: 600; color: #235767; font-size: 12px; cursor: pointer; min-height: 28px;
    padding: 4px 3px; border-radius: 3px; }
.disclosure summary:hover { background: #edf4f5; }
.disclosure[open] summary { margin-bottom: 5px; }
.image-row { display: flex; gap: 7px; align-items: end; margin-top: 8px; }
.image-row .control { flex: 1; }
#local-file { font-size: 11px; min-width: 0; max-width: 100%; width: 100%; min-height: 34px; }
#local-file::file-selector-button { font: inherit; color: #234b57; font-weight: 600; background: #fff;
    min-height: 32px; border: 1px solid #aebdc6; border-radius: 6px; padding: 4px 7px; margin-right: 5px; cursor: pointer; }
.preferences { padding: 6px 0 0; margin-top: 7px; border-top: 1px solid #d4e0e5; }
.preferences-row { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 14px; }
.preferences-row .action { min-height: 32px; font-size: 12px; }
#sender-cache-status { font-size: 12px; color: #465d67; margin: 3px 0 0; }
.help { color: #465d67; font-size: 12px; }
.help p { margin: 5px 0; max-width: 88ch; }
#status { font-size: 13px; margin: 0; line-height: 1.35; overflow-wrap: anywhere; }
#status:not(:empty) { padding: 6px 15px; border-top: 1px solid #dbe4e9; max-height: 18vh; overflow: auto; }
#status[data-warning="true"]:not(:empty) { color: #8b3313; background: #fff7eb; border-top-color: #d5a775; font-weight: 600; }
@media (max-width: 640px) {
    .controls { grid-template-columns: minmax(0, 1fr); }
    .toolbar-header { padding: 8px 10px; }
    .controls-pane { padding: 8px 9px; }
}
@media (max-width: 350px) {
    .toolbar h1 { font-size: 15px; }
    .toolbar .action-primary { padding: 5px 9px; }
    .field-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (pointer: coarse) {
    .touch-label { display: inline; font-size: 12px; }
    .toolbar .icon-action, .toolbar .action-primary { min-height: 44px; }
    .toolbar .check { min-height: 36px; }
    .image-row { flex-wrap: wrap; }
    .toolbar-header { flex-wrap: wrap; }
}
#preview { padding: 15px; overflow: auto; }
#page { position: relative; margin: 0 auto; width: 210mm; height: 297mm; background: white; box-shadow: 0 2px 12px #999; overflow: hidden; }
#sender-address { position: absolute; top: 10mm; left: 10mm; max-width: min(80mm, 45%); font: 10pt/1.35 Arial, Helvetica, sans-serif; white-space: pre-wrap; overflow-wrap: anywhere; }
#addresses { position: absolute; top: 120mm; left: 26mm; width: max-content; max-width: 175mm;
    font-family: Arial, Helvetica, sans-serif; font-size: 16pt; font-weight: 400; color: #111; line-height: 1.5;
    user-select: text; transform-origin: center center; overflow-wrap: anywhere; }
#addresses .street-line, #addresses .phone-number, #addresses .ebay-identifier { padding-left: 1em; }
#addresses .locality, #addresses .country-line { padding-left: 1em; }
#addresses .hideable { font-size: 12pt; }
#handling-label { font-size: 22pt; color: #333; margin: 0 0 0.6em; font-weight: bold; }
#delivery-note { font-size: 12pt; margin-bottom: 0.35em; font-weight: bold; }
#delivery-note, #handling-label { font-family: Arial, Helvetica, sans-serif; }
#dragHandle { position: absolute; top: -29px; left: 0; padding: 4px 12px; background: #444;
    color: white; border: 0; border-radius: 4px; font: 12px Arial, sans-serif; cursor: grab; touch-action: none; user-select: none; }
#dragHandle:active { cursor: grabbing; }
#local-image { position: absolute; top: 10mm; left: 10mm; display: block; max-width: 64mm; max-height: 24mm; object-fit: contain; }
.optional-mark { display: flex; align-items: center; gap: 0.35em; }
.optional-mark svg { flex: none; width: 1.4em; height: 1.4em; color: black; }
#aviation-declaration { width: 64mm; max-width: 100%; margin: 2mm 0 0 1em; color: black; background: white; }
#aviation-declaration svg { display: block; width: 100%; height: auto; }
@media print {
    html, body { margin: 0; padding: 0; background: white; }
    #preview { padding: 0; overflow: visible; }
    #page { margin: 0; box-shadow: none; }
    .toolbar, #dragHandle { display: none !important; }
}`;
    // Original, static SVG line icons. Tooltips are visible on pointer hover
    // and keyboard focus; coarse-pointer controls also show a short label.
    const toolbarIcon = path => ["svg", {"class": "toolbar-icon", "viewBox": "0 0 24 24",
        "aria-hidden": "true", "focusable": "false", "fill": "none", "stroke": "currentColor",
        "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round"},
        [["path", {"d": path}, []]]];
    const iconAction = (id, label, touchLabel, path, hidden = false) => [
        "span", {"class": "tool-with-tip", "id": id + "-wrap", ...(hidden ? {"hidden": ""} : {})}, [
            ["button", {"id": id, "class": "action icon-action", "type": "button",
                "aria-label": label, ...(hidden ? {"hidden": ""} : {})},
                [toolbarIcon(path), ["span", {"class": "touch-label", "aria-hidden": "true"}, [touchLabel]]]],
            ["span", {"class": "tool-tip", "aria-hidden": "true"}, [label]]
        ]
    ];
    const PREVIEW_TREE = [
        ["section", {"class": "toolbar", "aria-label": "Envelope print controls"}, [
            ["header", {"class": "toolbar-header"}, [
                ["div", {"class": "toolbar-heading"}, [
                    ["p", {"class": "brand"}, ["eBay Web Assistant"]],
                    ["h1", {}, ["Envelope preview"]]
                ]],
                ["div", {"class": "header-actions"}, [
                    iconAction("reset-position", "Reset position", "Reset", "M4 11a8 8 0 1 1 2 6 M4 5v6h6"),
                    ["button", {"id": "print", "class": "action action-primary", "type": "button"}, [
                        toolbarIcon("M7 8V3h10v5 M6 16H4V9h16v7h-2 M7 14h10v7H7z M17 11h1"), "Print"
                    ]]
                ]]
            ]],
            ["div", {"class": "controls-pane", "id": "controls-pane"}, [
                ["div", {"class": "controls"}, [
                    ["fieldset", {"class": "control-group"}, [
                        ["legend", {}, ["Paper"]],
                        ["div", {"class": "field-grid"}, [
                            ["label", {"class": "control", "for": "paper"}, [
                                "Size",
                                ["select", {"id": "paper"}, [
                                    ["option", {"value": "A4"}, ["A4 · 210 × 297 mm"]],
                                    ["option", {"value": "DL"}, ["DL · 220 × 110 mm"]],
                                    ["option", {"value": "C6"}, ["C6 · 162 × 114 mm"]],
                                    ["option", {"value": "C5"}, ["C5 · 229 × 162 mm"]],
                                    ["option", {"value": "US10"}, ["US #10 · 241.3 × 104.8 mm"]],
                                    ["option", {"value": "custom"}, ["Custom"]]
                                ]]
                            ]],
                            ["label", {"class": "control", "for": "rotation"}, [
                                "Address angle",
                                ["select", {"id": "rotation"}, [
                                    ["option", {"value": "0"}, ["Normal"]],
                                    ["option", {"value": "90"}, ["Rotated 90°"]]
                                ]]
                            ]],
                            ["label", {"class": "control", "for": "paper-width", "id": "width-control", "hidden": ""}, [
                                "Width (mm)",
                                ["input", {"id": "paper-width", "type": "number", "min": "75", "max": "420", "step": "0.1", "value": "210"}, []]
                            ]],
                            ["label", {"class": "control", "for": "paper-height", "id": "height-control", "hidden": ""}, [
                                "Height (mm)",
                                ["input", {"id": "paper-height", "type": "number", "min": "75", "max": "420", "step": "0.1", "value": "297"}, []]
                            ]]
                        ]],
                        ["details", {"class": "disclosure", "id": "layout-options"}, [
                            ["summary", {}, ["Fine-tune layout"]],
                            ["div", {"class": "field-grid"}, [
                                ["label", {"class": "control", "for": "layout"}, [
                                    "Start position",
                                    ["select", {"id": "layout"}, [
                                        ["option", {"value": "original", "selected": ""}, ["Original"]],
                                        ["option", {"value": "general"}, ["Centered"]]
                                    ]]
                                ]],
                                ["label", {"class": "control", "for": "position-x"}, [
                                    "X · left (mm)",
                                    ["input", {"id": "position-x", "type": "number", "min": "-420", "max": "420", "step": "0.1", "value": "0"}, []]
                                ]],
                                ["label", {"class": "control", "for": "position-y"}, [
                                    "Y · top (mm)",
                                    ["input", {"id": "position-y", "type": "number", "min": "-420", "max": "420", "step": "0.1", "value": "0"}, []]
                                ]]
                            ]]
                        ]]
                    ]],
                    ["fieldset", {"class": "control-group"}, [
                        ["legend", {}, ["Address details"]],
                        ["div", {"class": "field-grid typography-grid"}, [
                            ["label", {"class": "control font-family-control", "for": "font-family"}, [
                                "Font",
                                ["select", {"id": "font-family", "title": "Recipient address font (uses local fonts)"}, [
                                    ["option", {"value": "arial", "selected": ""}, ["Arial"]],
                                    ["option", {"value": "calibri"}, ["Calibri"]],
                                    ["option", {"value": "segoe"}, ["Segoe UI"]],
                                    ["option", {"value": "verdana"}, ["Verdana"]],
                                    ["option", {"value": "tahoma"}, ["Tahoma"]],
                                    ["option", {"value": "times"}, ["Times New Roman"]]
                                ]]
                            ]],
                            ["label", {"class": "control", "for": "font-size"}, [
                                "Size (pt)",
                                ["input", {"id": "font-size", "type": "number", "min": "8", "max": "30", "step": "1", "value": "16"}, []]
                            ]],
                            ["label", {"class": "control", "for": "font-weight"}, [
                                "Weight",
                                ["select", {"id": "font-weight", "title": "Recipient address font weight"}, [
                                    ["option", {"value": "regular", "selected": ""}, ["Regular"]],
                                    ["option", {"value": "bold"}, ["Bold"]]
                                ]]
                            ]]
                        ]],
                        ["div", {"class": "checks"}, [
                            ["label", {"class": "check", "for": "show-id"}, [
                                ["input", {"id": "show-id", "type": "checkbox", "checked": "", "disabled": ""}, []], "eBay ID"
                            ]],
                            ["label", {"class": "check", "for": "show-phone"}, [
                                ["input", {"id": "show-phone", "type": "checkbox", "disabled": ""}, []], "Phone"
                            ]],
                            ["label", {"class": "check", "for": "show-country"}, [
                                ["input", {"id": "show-country", "type": "checkbox"}, []], "Country"
                            ]]
                        ]],
                        ["label", {"class": "check", "for": "show-aviation"}, [
                            ["input", {"id": "show-aviation", "type": "checkbox", "aria-describedby": "declaration-caption"}, []],
                            "Unsigned aviation declaration"
                        ]],
                        ["p", {"class": "caption", "id": "declaration-caption"}, [
                            "Check carrier requirements. Sign by hand only when truthful."
                        ]]
                    ]],
                    ["fieldset", {"class": "control-group"}, [
                        ["legend", {}, ["From"]],
                        ["label", {"class": "check", "for": "show-sender"}, [
                            ["input", {"id": "show-sender", "type": "checkbox", "checked": ""}, []], "Show sender"
                        ]],
                        ["label", {"class": "control sender-control", "for": "sender-input"}, [
                            "Your own return address",
                            ["textarea", {"id": "sender-input", "rows": "2", "autocomplete": "off", "spellcheck": "false",
                                "placeholder": "Enter your return address", "aria-describedby": "sender-caption"}, []]
                        ]],
                        ["p", {"class": "caption", "id": "sender-caption"}, ["Your manager remembers this when enabled."]]
                    ]],
                    ["fieldset", {"class": "control-group"}, [
                        ["legend", {}, ["Extras"]],
                        ["div", {"class": "field-grid"}, [
                            ["label", {"class": "control", "for": "delivery-template"}, [
                                "Delivery note",
                                ["select", {"id": "delivery-template", "title": "Full wording appears on the envelope"}, [
                                    ["option", {"value": "none"}, ["None"]],
                                    ["option", {"value": "safe-place"}, ["Leave in safe place"]],
                                    ["option", {"value": "ring-bell"}, ["Ring the bell"]],
                                    ["option", {"value": "do-not-leave"}, ["Do not leave unattended"]]
                                ]]
                            ]],
                            ["label", {"class": "control", "for": "handling-template"}, [
                                "Handling",
                                ["select", {"id": "handling-template"}, [
                                    ["option", {"value": "none"}, ["None"]],
                                    ["option", {"value": "no-bend"}, ["Do not bend"]],
                                    ["option", {"value": "care"}, ["Handle with care"]],
                                    ["option", {"value": "fragile"}, ["Fragile"]]
                                ]]
                            ]]
                        ]],
                        ["div", {"class": "image-row"}, [
                            ["label", {"class": "control", "for": "local-file"}, [
                                "Image (near sender)",
                                ["input", {"id": "local-file", "type": "file", "accept": "image/png,image/jpeg,image/webp"}, []]
                            ]],
                            iconAction("remove-image", "Remove image", "Remove", "M6 6l12 12M18 6L6 18", true)
                        ]]
                    ]]
                ]],
                ["div", {"class": "preferences"}, [
                    ["div", {"class": "preferences-row"}, [
                        ["label", {"class": "check", "for": "remember-settings"}, [
                            ["input", {"id": "remember-settings", "type": "checkbox", "checked": "", "disabled": ""}, []],
                            "Remember settings"
                        ]],
                        ["button", {"id": "clear-settings", "class": "action", "type": "button", "disabled": "",
                            "aria-label": "Clear saved settings", "title": "Clear saved settings and turn remembering off"}, ["Clear saved"]]
                    ]],
                    ["p", {"id": "sender-cache-status", "role": "status", "aria-live": "polite"}, [
                        "Manager storage unavailable. Printing still works."
                    ]],
                    ["details", {"class": "disclosure help", "id": "preview-help"}, [
                        ["summary", {}, ["Help & privacy"]],
                        ["p", {}, ["Drag the address to move it. Double-click to center or restore; Esc resets. Right-click an optional printed item to hide it."]],
                        ["p", {}, ["Remember settings saves paper, recipient font, size, weight, layout, deliberate X/Y adjustments, address display preferences and your own sender address in your userscript manager. It never saves buyer details, individual hidden ID rows, delivery/handling choices or local images."]],
                        ["p", {}, ["Verify recalled settings and sender before printing; review your manager’s sync settings. Turn Remember off or clear saved settings to erase the cache. Re-enabling saves the sender text currently shown."]],
                        ["p", {}, ["Local images stay near the sender, separate from the recipient. An image that cannot fit safely is omitted with a warning. Verify carrier requirements before using the unsigned declaration and sign it yourself only when truthful."]]
                    ]]
                ]],
                ["input", {"id": "calibration-state", "type": "hidden", "value": "[]"}, []]
            ]],
            ["p", {"id": "status", "role": "status", "aria-live": "polite"}, []]
        ]],
        ["main", {"id": "preview"}, [
            ["div", {"id": "page", "data-initial-rotation": "0"}, [
                ["div", {"id": "sender-address", "hidden": ""}, [
                    ["strong", {"id": "sender-label"}, ["From:"]],
                    " ",
                    ["span", {"id": "sender-text"}, []]
                ]],
                ["img", {"id": "local-image", "alt": "Local print image", "title": "Right-click to remove this image", "hidden": ""}, []],
                ["div", {"id": "addresses"}, [
                    ["button", {"id": "dragHandle", "type": "button", "tabindex": "-1"}, ["Drag"]],
                    ["div", {"id": "handling-label", "class": "hideable optional-mark", "hidden": ""}, [
                        ["svg", {"id": "handling-icon", "viewBox": "0 0 32 32", "aria-hidden": "true", "fill": "none", "stroke": "black", "stroke-width": "2.1", "stroke-linecap": "round", "stroke-linejoin": "round"}, [
                            ["path", {"d": "M10 5h12v13H10z M10 10h12 M16 5v5"}, []],
                            ["path", {"d": "M3 14v8l7 6h5v-5l-5-4-2 2-2-3v-4z M29 14v8l-7 6h-5v-5l5-4 2 2 2-3v-4z"}, []]
                        ]],
                        ["span", {"id": "handling-text"}, []]
                    ]],
                    ["div", {"id": "delivery-note", "class": "hideable optional-mark", "hidden": ""}, [
                        ["svg", {"id": "delivery-icon", "viewBox": "0 0 32 32", "aria-hidden": "true", "fill": "none", "stroke": "black", "stroke-width": "2.1", "stroke-linecap": "round", "stroke-linejoin": "round"}, [
                            ["path", {"d": "M3 17l9-5 9 5v9l-9 4-9-4z M3 17l9 5 9-5 M12 22v8"}, []],
                            ["path", {"fill": "white", "d": "M21 2a7 7 0 0 0-7 7c0 5 7 11 7 11s7-6 7-11a7 7 0 0 0-7-7z"}, []],
                            ["circle", {"cx": "21", "cy": "9", "r": "2.5"}, []]
                        ]],
                        ["span", {"id": "delivery-text"}, []]
                    ]],
                    ["div", {"id": "recipient-name", "class": "recipient"}, []],
                    ["div", {"id": "phone-number", "class": "phone-number", "hidden": ""}, []],
                    ["div", {"id": "recipient-locality", "class": "locality"}, []],
                    ["div", {"id": "recipient-country", "class": "country-line", "hidden": ""}, []],
                    ["div", {"id": "aviation-declaration", "class": "forsign", "hidden": ""}, [
                        ["svg", {"xmlns": "http://www.w3.org/2000/svg", "viewBox": "0 0 391 146", "role": "img", "aria-label": "Unsigned aviation security and dangerous goods declaration"}, [
                            ["rect", {"x": "0", "y": "0", "width": "391", "height": "146", "fill": "white"}, []],
                            ["g", {"font-family": "Arial, Helvetica, sans-serif", "font-weight": "normal", "fill": "black"}, [
                                ["text", {"x": "3", "y": "15", "font-size": "12", "font-weight": "bold"}, ["Aviation Security and Dangerous Goods Declaration*"]],
                                "\n",
                                ["text", {"x": "3", "y": "60", "font-size": "12", "font-weight": "bold"}, ["Sign here:"]],
                                "\n",
                                ["line", {"x1": "73", "y1": "61", "x2": "276.5", "y2": "61", "stroke": "black", "stroke-width": "1.3", "stroke-dasharray": "5 2.5"}, []],
                                ["g", {"id": "signing-hand-icon", "transform": "matrix(1 0 0 0.97 274.5 25.15)", "fill": "black", "aria-hidden": "true"}, [
                                    ["path", {"d": "M3 36.8 C4.2 33 6.3 29.1 10.9 25.4 L21.8 16.4\n                                    L17.4 17.2 L8.4 24.9 Q5.3 27 4.1 24.6 Q3.4 22.5 6.3 19.1\n                                    L12.1 12.4 Q14.5 10.1 19.7 8.5 L22.4 7 Q25.2 5.7 30.2 9\n                                    L35.6 5 Q38.4 2.7 40.3 6.3 Q42 9.1 37.8 11.6 L36.5 12.9\n                                    Q38.5 15 43.2 15 L46 15 Q49 15 49 18 L49 26.4\n                                    Q49 28.8 45.2 29.2 Q41.4 30.3 38.2 32 Q35.2 33.5 32.4 33.5\n                                    L17.2 33.5 Q13.1 33.5 13.4 30.6 Q13.7 27.5 17.9 27.1 L23.7 27.1\n                                    Q29.2 27 29.9 22.9 L30.1 19 L23.2 24.9 Q22 25.8 18.1 25.8\n                                    Q13.7 25.9 12 28.8 Q10.7 31 11.8 33.2 Q12.8 34.8 8.9 35.8\n                                    L3.9 37.2 Q2.9 37.5 3 36.8 Z"}, []]
                                ]],
                                ["text", {"x": "3", "y": "78", "font-size": "11.6"}, [
                                    ["tspan", {"x": "3", "y": "78"}, ["*I, the sender, acknowledge that this article may be carried"]],
                                    "\n",
                                    ["tspan", {"x": "3", "y": "90"}, ["by air and will be subject to aviation security and clearing"]],
                                    "\n",
                                    ["tspan", {"x": "3", "y": "102"}, ["procedures, and I declare that it does not contain any"]],
                                    "\n",
                                    ["tspan", {"x": "3", "y": "114"}, ["dangerous or prohibited goods, explosive or incendiary"]],
                                    "\n",
                                    ["tspan", {"x": "3", "y": "126"}, ["devices. A false declaration is a criminal offence."]]
                                ]],
                                "\n",
                                ["text", {"x": "3", "y": "139", "font-size": "9.8", "font-weight": "bold"}, ["If this declaration is not signed this article cannot be carried by air"]]
                            ]]
                        ]]
                    ]]
                ]]
            ]]
        ]]
    ];

    function appendPreviewNode(doc, parent, descriptor, svg = false) {
        if (typeof descriptor === 'string') {
            domAppend.call(parent, domText.call(doc, descriptor));
            return;
        }
        const [tag, attributes, children] = descriptor;
        svg = svg || tag === 'svg';
        const node = svg ? domCreateNS.call(doc, 'http://www.w3.org/2000/svg', tag) : domCreate.call(doc, tag);
        for (const [name, value] of Object.entries(attributes)) domSetAttr.call(node, name, value);
        domAppend.call(parent, node);
        for (const child of children) appendPreviewNode(doc, node, child, svg);
        return node;
    }
    function previewText(doc, element, value) {
        domAppend.call(element, domText.call(doc, String(value ?? '')));
    }
    function installPreviewStyles(doc, popup, head) {
        const initial = '@page { size: A4 portrait; margin: 0; }';
        // Standard CSSOM for trusted static UI: no inline JS and nothing is
        // interpolated from an order. Never change inherited site policy.
        try {
            const base = new popup.CSSStyleSheet(), paper = new popup.CSSStyleSheet();
            base.replaceSync(PREVIEW_CSS); paper.replaceSync(initial);
            doc.adoptedStyleSheets = [base, paper];
            return css => paper.replaceSync(css);
        } catch (_) { /* Older browser: ordinary stylesheet, subject to all inherited CSP. */ }
        const base = appendPreviewNode(doc, head, ['style', {}, [PREVIEW_CSS]]);
        const paper = appendPreviewNode(doc, head, ['style', {}, [initial]]);
        if (!base.sheet || !paper.sheet) throw new Error('Preview styles unavailable');
        return css => { paper.textContent = css; };
    }
    function buildPreview(doc, popup, root, copyMode, data) {
        const head = domHead.call(doc), body = domBody.call(doc);
        if (!head || !body || head.childNodes.length || body.childNodes.length) throw new Error('Unexpected initial blank content');
        // Install restrictive CSP and no-referrer first. No script tags,
        // document.write/open, HTML string sinks, or popup navigation.
        appendPreviewNode(doc, head, ['meta', {'http-equiv': 'Content-Security-Policy', content: PREVIEW_CSP}, []]);
        appendPreviewNode(doc, head, ['meta', {name: 'referrer', content: 'no-referrer'}, []]);
        appendPreviewNode(doc, head, ['meta', {name: 'viewport', content: 'width=device-width, initial-scale=1'}, []]);
        appendPreviewNode(doc, head, ['title', {}, ['eBay Web Assistant | Print preview']]);
        domSetAttr.call(root, 'lang', 'en');
        const updatePaperRule = installPreviewStyles(doc, popup, head);
        appendPreviewNode(doc, body, ['div', {id: 'paper-rule', hidden: ''}, ['@page { size: A4 portrait; margin: 0; }']]);
        for (const node of PREVIEW_TREE) appendPreviewNode(doc, body, node);
        const $ = id => domById.call(doc, id);
        if (popup.getComputedStyle($('page')).position !== 'relative') throw new Error('Preview stylesheet not applied');
        if (nativePopupDocument(popup, 'about:blank') !== doc || domRoot.call(doc) !== root) throw new Error('Preview changed');
        // All actual order fields are inserted as literal text nodes only,
        // after CSP and the entire static UI are installed successfully.
        domSetAttr.call($('page'), 'data-initial-rotation', copyMode ? '0' : '90');
        previewText(doc, $('recipient-name'), 'To: ' + data.recipient);
        previewText(doc, $('phone-number'), data.phone);
        previewText(doc, $('recipient-locality'), data.suburb + ', ' + data.state + ' ' + data.postcode);
        previewText(doc, $('recipient-country'), data.country);
        $('show-id').disabled = data.identifiers.length === 0;
        $('show-phone').disabled = !data.phone;
        const locality = $('recipient-locality'), block = $('addresses');
        function row(className, text, title) {
            const field = domCreate.call(doc, 'div');
            domSetAttr.call(field, 'class', className);
            if (title) domSetAttr.call(field, 'title', title);
            previewText(doc, field, text);
            domInsert.call(block, field, locality);
        }
        for (const line of data.identifiers) row('ebay-identifier', line, 'Right-click to hide this eBay identifier');
        for (const line of data.addressLines) row('street-line', line);
        popupController(doc, popup, updatePaperRule);
    }

    // Executes in the userscript closure with only the genuine preview DOM
    // and ordinary UI/browser APIs. No privileged storage access here.
    function popupController(document, window, updatePaperRule) {
        'use strict';
        const $ = id => domById.call(document, id);
        const getComputedStyle = element => window.getComputedStyle(element);
        const URL = window.URL;
        const page = $('page'), block = $('addresses'), handle = $('dragHandle');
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
        let startOrigin = null;
        let centered = false, dragging = false, imageUrl = null, imageReady = false, savedCalibrations = [];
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
                $('layout-options').open = true;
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
        // Optional image occupies only the safe top-left paper region. Its
        // position is independent of the recipient and never changes X/Y.
        function layoutImage() {
            const img = $('local-image');
            if (!imageReady) {
                img.hidden = true;
                return imageUrl ? 'Local image is loading. Wait before printing or remove the image.' : '';
            }
            const p = page.getBoundingClientRect(), b = block.getBoundingClientRect(), sender = $('sender-address');
            const margin = 10, gap = 2, x = margin;
            const y = sender.hidden ? margin : Math.max(margin, pxToMm(sender.getBoundingClientRect().bottom - p.top) + gap);
            const desiredWidth = img.naturalWidth * 25.4 / 96, desiredHeight = img.naturalHeight * 25.4 / 96;
            const roomWidth = Math.max(0, Math.min(64, width - margin - x));
            const roomHeight = Math.max(0, Math.min(24, height - margin - y));
            const fit = (w, h) => Math.max(0, Math.min(1, w / desiredWidth, h / desiredHeight));
            let scale = fit(roomWidth, roomHeight);
            // Keep a gap from the transformed recipient bounding box. If the
            // desired rectangle intersects, use the better fit above or left
            // of it; never cross it or move the recipient to fit an image.
            const obstacle = { left: pxToMm(b.left - p.left) - gap, top: pxToMm(b.top - p.top) - gap,
                right: pxToMm(b.right - p.left) + gap, bottom: pxToMm(b.bottom - p.top) + gap };
            if (x < obstacle.right && y < obstacle.bottom &&
                x + desiredWidth * scale > obstacle.left && y + desiredHeight * scale > obstacle.top) {
                scale = Math.max(fit(Math.min(roomWidth, obstacle.left - x), roomHeight),
                    fit(roomWidth, Math.min(roomHeight, obstacle.top - y)));
            }
            // A user-supplied tiny image need not be enlarged, but do not
            // silently reduce a normal image to an unusably small sliver.
            const minimum = Math.min(8, Math.max(desiredWidth, desiredHeight));
            if (!Number.isFinite(scale) || scale <= 0 || Math.max(desiredWidth, desiredHeight) * scale + 0.001 < minimum) {
                img.hidden = true;
                return 'Local image cannot fit safely near the sender; it is omitted. Adjust recipient position, sender text, or paper size, or remove the image.';
            }
            img.style.left = x + 'mm';
            img.style.top = y + 'mm';
            img.style.width = desiredWidth * scale + 'mm';
            img.style.height = desiredHeight * scale + 'mm';
            img.hidden = false;
            return '';
        }
        function geometryWarning() {
            const imageWarning = layoutImage();
            const warnings = [];
            if (isOffPage()) warnings.push('Some content extends outside the selected paper. Adjust position, font, or orientation before printing.');
            const sender = $('sender-address');
            if (!sender.hidden) {
                const p = page.getBoundingClientRect(), s = sender.getBoundingClientRect(), b = block.getBoundingClientRect();
                if (s.left < p.left - 1 || s.right > p.right + 1 || s.top < p.top - 1 || s.bottom > p.bottom + 1) {
                    warnings.push('Sender address extends outside the selected paper. Review the text or paper size before printing.');
                }
                if (s.left < b.right && s.right > b.left && s.top < b.bottom && s.bottom > b.top) {
                    warnings.push('Sender and recipient addresses overlap. Adjust recipient position or paper size before printing.');
                }
            }
            if (imageWarning) warnings.push(imageWarning);
            return warnings.join(' ');
        }
        function checkBounds() {
            const warning = geometryWarning();
            if (warning) message(warning, true);
            else if (status.dataset.warning === 'true') message('');
        }
        function restore() {
            if (startOrigin) setPosition(startOrigin.left, startOrigin.top);
            else moveToVisible(startX, startY);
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
            startOrigin = null;
            const savedCalibration = savedCalibrations.find(item => item.rotation === rotation && item.paper === paper &&
                item.preset === preset && item.width === width && item.height === height);
            if (savedCalibration && savedCalibration.paper === paper && savedCalibration.preset === preset &&
                savedCalibration.width === width && savedCalibration.height === height && savedCalibration.rotation === rotation) {
                moveToVisible(savedCalibration.x, savedCalibration.y);
            } else if (preset === 'original') {
                // Exact old A4 CSS origin, proportionally adapted for other paper.
                startOrigin = { left: round(26 * width / 210), top: round((rotation ? 70 : 120) * height / 297) };
                setPosition(startOrigin.left, startOrigin.top);
            } else {
                // The optional Centered alternative centers the visible address box.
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
            const family = $('font-family').value, weight = $('font-weight').value;
            if (!allowedChoice(ADDRESS_FONTS, family) || !allowedChoice(ADDRESS_WEIGHTS, weight)) {
                message('Choose a supported address font and weight.', true);
                return false;
            }
            [width, height] = dims.map(round);
            rotation = $('rotation').value === '90' ? 90 : 0;
            page.style.width = width + 'mm';
            page.style.height = height + 'mm';
            const paperCSS = '@page { size: ' + width + 'mm ' + height + 'mm; margin: 0; }';
            $('paper-rule').textContent = paperCSS;
            updatePaperRule(paperCSS);
            block.style.fontSize = font + 'pt';
            block.style.fontFamily = ADDRESS_FONTS[family];
            block.style.fontWeight = ADDRESS_WEIGHTS[weight];
            block.style.transform = rotation ? 'rotate(90deg)' : 'none';
            block.style.maxWidth = Math.min(rotation ? height - 12 : width - 12, 175) + 'mm';
            if (reset) setStartingPosition(paper, validPreset($('layout').value) ? $('layout').value : 'original');
            else if (previous && Number.isFinite(previous.x) && Number.isFinite(previous.y)) moveToVisible(previous.x, previous.y);
            else syncPosition();
            message('');
            checkBounds();
            return true;
        }

        // This DOM field conveys generic, validated calibration only to the
        // unprivileged preview. It has no storage access or privileged callback.
        function applyCalibrations() {
            try {
                const items = JSON.parse($('calibration-state').value);
                savedCalibrations = Array.isArray(items) ? items.filter(item => item && validPaper(item.paper) &&
                    validPreset(item.preset) && valid(item.width, 75, 420) && valid(item.height, 75, 420) &&
                    [0, 90].includes(item.rotation) && validCoordinate(item.x) && validCoordinate(item.y)).slice(0, 2) : [];
            } catch (_) { savedCalibrations = []; }
            applyPaper();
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
                $(targetId === 'handling-label' ? 'handling-text' : 'delivery-text').textContent = wording;
                target.hidden = !wording;
            });
        }
        function applyIdentifiers() {
            preservePlacement(() => {
                for (const row of block.querySelectorAll('.ebay-identifier')) row.hidden = !$('show-id').checked;
            });
        }
        function applyCountry() {
            preservePlacement(() => {
                $('recipient-country').hidden = !$('show-country').checked;
            });
        }
        function applyPhone() {
            preservePlacement(() => {
                $('phone-number').hidden = $('show-phone').disabled || !$('show-phone').checked;
            });
        }
        function applySender() {
            const sender = $('sender-address'), input = $('sender-input'), show = $('show-sender').checked;
            const text = normalizeSenderAddress(input.value);
            // The sender is independent of the recipient transform/drag.
            // The label is presentation only: never insert it into the input or cache.
            const senderText = text === null ? '' : text.replace(/^From\s*[:：]\s*/i, '');
            $('sender-text').textContent = senderText;
            sender.hidden = !show || !senderText;
            if (show && text === null) {
                layoutImage();
                message('Sender address: use at most 6 lines, 100 characters per line and 420 characters total.', true);
                return false;
            }
            checkBounds();
            return true;
        }
        function applyAviation() {
            preservePlacement(() => {
                $('aviation-declaration').hidden = !$('show-aviation').checked;
            });
        }
        $('show-sender').addEventListener('change', () => { message(''); applySender(); });
        $('sender-input').addEventListener('input', () => { message(''); applySender(); });
        $('show-aviation').addEventListener('change', applyAviation);

        $('delivery-template').addEventListener('change', () => applyTemplate('delivery-template', 'delivery-note', deliveryTemplates));
        $('handling-template').addEventListener('change', () => applyTemplate('handling-template', 'handling-label', handlingTemplates));
        $('show-id').addEventListener('change', applyIdentifiers);
        $('show-country').addEventListener('change', applyCountry);
        $('show-phone').addEventListener('change', applyPhone);

        // Hover/focus hints are independent of print and storage state. A
        // visible hint consumes the first Escape; otherwise Escape restores
        // address position as before. Hoverable hints stay open while reached.
        const tips = new Map();
        for (const id of ['reset-position', 'remove-image']) {
            const button = $(id), wrap = $(id + '-wrap');
            let hovered = false, focused = false, dismissed = false;
            const showing = () => !button.hidden && !wrap.hidden && !dismissed && (hovered || focused);
            const render = () => {
                wrap.dataset.tipActive = String(showing());
                if (id !== 'remove-image' || !showing()) return;
                // The image control lives inside the independently scrolling
                // pane. Place its hint on the side with enough visible room.
                const pane = $('controls-pane').getBoundingClientRect();
                const anchor = wrap.getBoundingClientRect();
                const height = wrap.querySelector('.tool-tip').getBoundingClientRect().height;
                const above = anchor.top - pane.top, below = pane.bottom - anchor.bottom;
                wrap.dataset.tipDirection = above < height + 3 && below > above ? 'below' : 'above';
            };
            wrap.addEventListener('pointerenter', event => {
                if (event.pointerType === 'touch') return;
                hovered = true; dismissed = false; render();
            });
            wrap.addEventListener('pointerleave', () => { hovered = false; render(); });
            button.addEventListener('focus', () => { focused = true; dismissed = false; render(); });
            button.addEventListener('blur', () => { focused = false; render(); });
            if (id === 'remove-image') $('controls-pane').addEventListener('scroll', render);
            tips.set(id, {
                dismiss() { if (!showing()) return false; dismissed = true; render(); return true; },
                reset() { hovered = focused = dismissed = false; render(); }
            });
        }
        function showImageRemove(show) {
            $('remove-image').hidden = $('remove-image-wrap').hidden = !show;
            if (!show) tips.get('remove-image').reset();
        }
        function removeImage() {
            const img = $('local-image');
            imageReady = false;
            img.hidden = true;
            img.removeAttribute('src');
            if (imageUrl) URL.revokeObjectURL(imageUrl);
            imageUrl = null;
            $('local-file').value = '';
            showImageRemove(false);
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
            const img = $('local-image');
            // Hide the old image while loading, independent of the recipient.
            imageReady = false;
            img.hidden = true;
            img.removeAttribute('src');
            checkBounds();
            const previous = imageUrl;
            if (previous) URL.revokeObjectURL(previous);
            const chosen = URL.createObjectURL(file);
            imageUrl = chosen;
            showImageRemove(true);
            checkBounds();
            img.onload = () => {
                if (imageUrl !== chosen) return;
                if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth > 4096 || img.naturalHeight > 4096) {
                    removeImage(); message('Image dimensions must be at most 4096 × 4096 pixels.', true); return;
                }
                imageReady = true;
                showImageRemove(true);
                checkBounds();
            };
            img.onerror = () => { if (imageUrl === chosen) { removeImage(); message('The selected image could not be opened.', true); } };
            img.src = chosen;
        });
        $('remove-image').addEventListener('click', removeImage);
        $('local-image').addEventListener('contextmenu', event => { event.preventDefault(); removeImage(); });
        window.addEventListener('pagehide', () => { if (imageUrl) URL.revokeObjectURL(imageUrl); });
        block.addEventListener('dblclick', event => {
            if (event.target?.nodeType === 1 && event.target.closest('#dragHandle')) return;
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
            if (event.target?.nodeType !== 1 || typeof event.target.closest !== 'function') return;
            const optional = event.target.closest('.phone-number, .hideable, .forsign, .ebay-identifier, .country-line');
            if (!optional) return;
            event.preventDefault();
            if (optional.id === 'aviation-declaration') {
                $('show-aviation').checked = false;
                applyAviation();
            } else if (optional.id === 'delivery-note') {
                $('delivery-template').value = 'none';
                applyTemplate('delivery-template', 'delivery-note', deliveryTemplates);
            } else if (optional.id === 'handling-label') {
                $('handling-template').value = 'none';
                applyTemplate('handling-template', 'handling-label', handlingTemplates);
            } else if (optional.id === 'recipient-country') {
                $('show-country').checked = false;
                applyCountry();
            } else if (optional.id === 'phone-number') {
                $('show-phone').checked = false;
                applyPhone();
            } else preservePlacement(() => { optional.hidden = true; });
            checkBounds();
        });
        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            let dismissed = false;
            for (const tip of tips.values()) dismissed = tip.dismiss() || dismissed;
            if (dismissed) { event.preventDefault(); return; }
            restore();
        });
        ['paper', 'paper-width', 'paper-height', 'rotation', 'layout'].forEach(id => $(id).addEventListener('change', () => applyPaper()));
        ['position-x', 'position-y'].forEach(id => $(id).addEventListener('change', applyTypedPosition));
        ['font-family', 'font-size', 'font-weight'].forEach(id => $(id).addEventListener('change', () => applyPaper({ reset: false })));
        $('calibration-state').addEventListener('change', applyCalibrations);
        $('reset-position').addEventListener('click', restore);
        $('print').addEventListener('click', () => {
            if (imageUrl && !imageReady) { message('Local image is loading. Wait before printing or remove the image.', true); return; }
            const position = typedPosition();
            if (!position || !applyPaper({ reset: false }) || !applySender()) return;
            moveToVisible(position.x, position.y);
            const warning = geometryWarning();
            if (warning && !window.confirm(warning + ' Print anyway?')) return;
            window.print();
        });
        window.addEventListener('beforeprint', checkBounds);
        document.addEventListener('DOMContentLoaded', checkBounds, { once: true });
        $('rotation').value = page.dataset.initialRotation;
        // Defaults before manager-scoped preferences are recalled.
        $('show-id').checked = true;
        $('show-country').checked = false;
        $('show-phone').checked = false;
        $('show-sender').checked = true;
        $('show-aviation').checked = false;
        $('delivery-template').value = $('handling-template').value = 'none';
        applyTemplate('delivery-template', 'delivery-note', deliveryTemplates);
        applyTemplate('handling-template', 'handling-label', handlingTemplates);
        applyIdentifiers();
        applyCountry();
        applyPhone();
        applyPaper();
        applySender();
        document.documentElement.dataset.senderReady = 'true';
    }

    // The privileged userscript alone owns the cache. The popup can display
    // recalled values, but no synthetic DOM event can authorize a GM write.
    function settingsCacheAvailable() {
        return typeof GM_getValue === 'function' && typeof GM_setValue === 'function' && typeof GM_deleteValue === 'function';
    }

    function bindSettingsCache(popup, doc, root) {
        const exactDocument = () => nativePopupDocument(popup, 'about:blank') === doc &&
            domRoot.call(doc) === root && nativeReady(doc);
        if (!exactDocument()) return false;
        // Capture every privileged read/write control by native DOM identity.
        // A replacement node with the same id cannot supply cache content,
        // even if a real click subsequently occurs on another control.
        const controlIds = ['remember-settings', 'clear-settings', 'sender-cache-status', 'sender-input',
            'calibration-state', 'paper', 'paper-width', 'paper-height', 'font-size', 'font-family', 'font-weight', 'layout',
            'rotation', 'position-x', 'position-y', 'show-id', 'show-sender', 'show-country',
            'show-phone', 'show-aviation', 'dragHandle'];
        const controls = new Map(controlIds.map(id => [id, domById.call(doc, id)]));
        if ([...controls.values()].some(node => !node)) return false;
        const $ = id => controls.get(id);
        const exactControls = () => controlIds.every(id => domById.call(doc, id) === $(id));
        const remember = $('remember-settings'), clear = $('clear-settings'), status = $('sender-cache-status');
        const input = $('sender-input'), calibration = $('calibration-state');
        const sizes = { A4: [210, 297], DL: [220, 110], C6: [162, 114], C5: [229, 162], US10: [241.3, 104.8] };
        const flags = { 'show-id': true, 'show-sender': true, 'show-country': false, 'show-phone': false, 'show-aviation': false };
        const round = n => Math.round(n * 10) / 10;
        const bounded = (n, min, max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
        const paperOK = n => typeof n === 'string' && (Object.hasOwn(sizes, n) || n === 'custom');
        const presetOK = n => n === 'original' || n === 'general';
        const fresh = () => ({ remember: true, paper: 'A4', width: 210, height: 297, font: 16, fontFamily: 'arial', fontWeight: 'regular',
            preset: 'original', placements: [], flags: { ...flags }, sender: '' });
        function placement(value) {
            if (!value || !paperOK(value.paper) || !presetOK(value.preset) ||
                !bounded(value.width, 75, 420) || !bounded(value.height, 75, 420) ||
                ![0, 90].includes(value.rotation) || !bounded(value.x, -420, 420) || !bounded(value.y, -420, 420)) return null;
            return { paper: value.paper, preset: value.preset, width: round(value.width), height: round(value.height),
                rotation: value.rotation, x: round(value.x), y: round(value.y) };
        }
        function sanitize(raw, legacy = false) {
            const result = fresh();
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
            if (!legacy && raw.remember === false) { result.remember = false; return result; }
            if (paperOK(raw.paper)) result.paper = raw.paper;
            if (result.paper === 'custom') {
                if (bounded(raw.width, 75, 420)) result.width = round(raw.width);
                if (bounded(raw.height, 75, 420)) result.height = round(raw.height);
            } else [result.width, result.height] = sizes[result.paper];
            if (bounded(raw.font, 8, 30)) result.font = raw.font;
            if (allowedChoice(ADDRESS_FONTS, raw.fontFamily)) result.fontFamily = raw.fontFamily;
            if (allowedChoice(ADDRESS_WEIGHTS, raw.fontWeight)) result.fontWeight = raw.fontWeight;
            if (presetOK(raw.preset) && (!legacy || raw.preset === 'original' || raw.layoutVersion === 2)) result.preset = raw.preset;
            const candidates = legacy ? [raw.placement && { paper: raw.paper, preset: raw.preset,
                width: raw.width, height: raw.height, rotation: raw.placement.rotation, x: raw.placement.x, y: raw.placement.y }] :
                Array.isArray(raw.placements) ? raw.placements.slice(0, 2) : [];
            for (const candidate of candidates) {
                const item = placement(candidate);
                if (item && !result.placements.some(existing => existing.rotation === item.rotation)) result.placements.push(item);
            }
            if (!legacy) {
                for (const id of Object.keys(flags)) if (typeof raw.flags?.[id] === 'boolean') result.flags[id] = raw.flags[id];
                result.sender = normalizeSenderAddress(raw.sender) || '';
            }
            return result;
        }
        const emit = (el, type = 'change') => {
            const event = domCreateEvent.call(doc, 'Event'); domInitEvent.call(event, type, true, false); domDispatch.call(el, event);
        };
        const trustedCurrent = event => {
            if (!nativeTrustedEvent(event) || popup.closed) return false;
            try { return exactDocument() && exactControls(); }
            catch (_) { return false; }
        };
        let config = fresh();
        // A fresh revision token means even an identical re-enabled cache is
        // distinguishable from an earlier open preview. This is not a user ID.
        function stamp(record) {
            if (!record) return 'absent';
            if (record.remember === false) return 'off';
            if (typeof record.revision === 'string' && /^[0-9a-f]{32}$/.test(record.revision)) return 'revision:' + record.revision;
            return 'legacy:' + JSON.stringify(sanitize(record));
        }
        let cacheReadable = true, lastSeen = null;
        try {
            const existing = GM_getValue(SETTINGS_CACHE_KEY, null);
            lastSeen = stamp(existing);
            if (existing !== null && existing !== undefined) config = sanitize(existing);
            else {
                // Read legacy generic preferences only when the new manager
                // record is absent. No writes to page-origin storage.
                try { config = sanitize(JSON.parse(domView.call(doc).localStorage.getItem(LEGACY_LAYOUT_KEY) || '{}'), true); } catch (_) {}
                config.sender = normalizeSenderAddress(GM_getValue(SENDER_CACHE_KEY, '')) || '';
            }
        } catch (_) { cacheReadable = false; config = fresh(); }
        const applyCalibration = () => { calibration.value = JSON.stringify(config.placements); emit(calibration); };
        function recall() {
            remember.checked = config.remember;
            if (!config.remember) return;
            for (const [id, checked] of Object.entries(config.flags)) {
                $(id).checked = checked; emit($(id));
            }
            if (!input.value.trim()) { input.value = config.sender; emit(input, 'input'); }
            $('paper').value = config.paper;
            $('paper-width').value = String(config.width);
            $('paper-height').value = String(config.height);
            $('font-size').value = String(config.font);
            $('font-family').value = config.fontFamily;
            $('font-weight').value = config.fontWeight;
            $('layout').value = config.preset;
            applyCalibration();
        }
        recall();
        const readLayout = () => {
            const paper = $('paper').value, preset = $('layout').value;
            const fontFamily = $('font-family').value, fontWeight = $('font-weight').value;
            const font = Number($('font-size').value);
            const dims = paper === 'custom' ? [Number($('paper-width').value), Number($('paper-height').value)] : sizes[paper];
            if (!paperOK(paper) || !presetOK(preset) || !dims || !dims.every(n => bounded(n, 75, 420)) ||
                !String($('font-size').value).trim() || !bounded(font, 8, 30) ||
                !allowedChoice(ADDRESS_FONTS, fontFamily) || !allowedChoice(ADDRESS_WEIGHTS, fontWeight)) return false;
            Object.assign(config, { paper, preset, width: round(dims[0]), height: round(dims[1]), font, fontFamily, fontWeight });
            return true;
        };
        function retireLegacy() {
            // Delete obsolete cache only after a trusted successful new write.
            GM_deleteValue(SENDER_CACHE_KEY);
            try { domView.call(doc).localStorage.removeItem(LEGACY_LAYOUT_KEY); } catch (_) {}
        }
        function save(explicitEnable = false) {
            if (!config.remember || !remember.checked) return false;
            try {
                // A different open preview can have disabled remembering. Do
                // not revive its cleared cache without explicit re-enabling.
                const latest = GM_getValue(SETTINGS_CACHE_KEY, null);
                if (!explicitEnable && (latest?.remember === false || stamp(latest) !== lastSeen)) {
                    config.remember = remember.checked = false;
                    status.textContent = 'Saved settings changed in another preview. No changes saved here; reopen or re-enable Remember settings.';
                    return false;
                }
                const sanitized = sanitize(config);
                sanitized.revision = Array.from(crypto.getRandomValues(new Uint8Array(16)),
                    byte => byte.toString(16).padStart(2, '0')).join('');
                GM_setValue(SETTINGS_CACHE_KEY, sanitized);
                lastSeen = stamp(sanitized);
                retireLegacy();
                status.textContent = 'Saved in your userscript manager.';
                return true;
            } catch (_) {
                status.textContent = 'Could not remember settings. Printing still works; check the manager storage.';
                return false;
            }
        }
        function forget() {
            // Keep only a non-sensitive opt-out marker to prevent stale legacy
            // settings/sender from being imported on the next preview.
            config.remember = remember.checked = false;
            config.placements = [];
            try {
                GM_setValue(SETTINGS_CACHE_KEY, { remember: false });
                lastSeen = stamp({ remember: false });
                retireLegacy();
                status.textContent = 'Saved settings cleared. This preview is unchanged; re-enable Remember settings to save again.';
            } catch (_) {
                status.textContent = 'Could not clear all saved settings. Clear this script’s storage in your userscript manager.';
            }
        }
        remember.disabled = clear.disabled = false;
        status.textContent = cacheReadable ? (config.remember ?
            'Changes save automatically. Check your sender and display choices.' :
            'Remembering is off. Changes are not saved.') :
            'Saved settings could not be read. Printing still works.';
        domAdd.call(remember, 'change', event => {
            if (!trustedCurrent(event)) return;
            if (!remember.checked) { forget(); return; }
            config.remember = true;
            const sender = normalizeSenderAddress(input.value);
            if (sender === null || !readLayout()) {
                config.remember = remember.checked = false;
                status.textContent = 'Correct the sender address or paper settings before enabling Remember settings.';
                return;
            }
            config.sender = sender;
            save(true);
        });
        domAdd.call(clear, 'click', event => { if (trustedCurrent(event)) forget(); });
        for (const id of Object.keys(flags)) {
            domAdd.call($(id), 'change', event => {
                if (!trustedCurrent(event) || $(id).disabled) return;
                config.flags[id] = $(id).checked === true;
                save();
            });
        }
        domAdd.call(input, 'input', event => {
            if (!trustedCurrent(event)) return;
            const sender = normalizeSenderAddress(input.value);
            if (sender === null) { status.textContent = 'Invalid sender address; the previous valid cache is unchanged.'; return; }
            config.sender = sender;
            save();
        });
        for (const id of ['paper', 'paper-width', 'paper-height', 'font-size', 'font-family', 'font-weight', 'layout']) {
            domAdd.call($(id), 'change', event => { if (trustedCurrent(event) && readLayout()) save(); });
        }
        function deliberatePlacement(event) {
            if (!trustedCurrent(event) || !readLayout()) return;
            const xField = $('position-x').value, yField = $('position-y').value;
            if (!String(xField).trim() || !String(yField).trim()) return;
            const item = placement({ paper: config.paper, width: config.width, height: config.height,
                preset: config.preset, rotation: Number($('rotation').value), x: Number(xField), y: Number(yField) });
            if (!item) return;
            config.placements = config.placements.filter(existing => existing.rotation !== item.rotation);
            config.placements.push(item);
            // While remembering is off, keep this current preview usable
            // without turning its temporary adjustment into a saved origin.
            if (save()) applyCalibration();
        }
        for (const id of ['position-x', 'position-y']) domAdd.call($(id), 'change', deliberatePlacement);
        // Native pointer events, never page-generated events, authorize drag
        // calibration. The preview's own pointermove updates the X/Y fields.
        let drag = null;
        domAdd.call($('dragHandle'), 'pointerdown', event => {
            if (trustedCurrent(event) && event.button === 0) drag = { id: event.pointerId, moved: false };
        });
        const w = domView.call(doc);
        if (w) {
            domAdd.call(w, 'pointermove', event => {
                if (drag && trustedCurrent(event) && event.pointerId === drag.id) drag.moved = true;
            });
            domAdd.call(w, 'pointerup', event => {
                if (!drag || !trustedCurrent(event) || event.pointerId !== drag.id) return;
                const moved = drag.moved; drag = null;
                if (moved) deliberatePlacement(event);
            });
            domAdd.call(w, 'pointercancel', () => { drag = null; });
            domAdd.call(w, 'blur', () => { drag = null; });
        }
        return true;
    }

    function openPrintPopup(source, copyMode) {
        let data;
        try { data = getAddressData(source); }
        catch (error) {
            alert(error instanceof Error ? error.message : 'Unable to read shipping address.');
            return false;
        }
        // RC9 must remain about:blank. If the manager cannot verify native
        // ownership and construct this document safely, do not open or use a
        // Blob fallback (which can follow a browser's site-workspace rule).
        try {
            if (![domView, domURL, domRoot, domHead, domBody, domCreate, domCreateNS, domText,
                domAppend, domInsert, domSetAttr, domById].every(fn => typeof fn === 'function') ||
                !domView.call(document) || typeof domURL.call(document) !== 'string') throw new Error('Native DOM unavailable');
        } catch (_) {
            alert('The print preview could not be prepared safely in this userscript manager. Check its browser permissions.');
            return false;
        }
        let popup = null;
        try { popup = window.open('about:blank', '_blank', 'width=850,height=900'); }
        catch (_) { /* Denied/throwing call: never retry with another opener. */ }
        if (!popup) {
            alert('Print preview could not open. Check this eBay site’s pop-up permission and the userscript manager, then try again.');
            return false;
        }
        let ownedBlank = false;
        try {
            // Validate actual native Document/WindowProxy, initial blank and
            // opener relationship before writing any content or closing.
            const doc = nativePopupDocument(popup, 'about:blank');
            if (popup === window || popup.closed || !doc || popup.location.href !== 'about:blank') throw new Error('Unexpected popup handle');
            const parent = popup.opener;
            if (parent !== window && parent?.document !== document) throw new Error('Unowned popup');
            ownedBlank = true;
            const root = domRoot.call(doc);
            popup.opener = null;
            if (popup.opener !== null) throw new Error('Cannot detach popup opener');
            buildPreview(doc, popup, root, copyMode, data);
            if (nativePopupDocument(popup, 'about:blank') !== doc || domRoot.call(doc) !== root ||
                popup.location.href !== 'about:blank' || !nativeReady(doc)) throw new Error('Preview changed');
            if (nativeCacheAvailable() && settingsCacheAvailable()) {
                try { bindSettingsCache(popup, doc, root); } catch (_) { /* Ordinary preview remains usable. */ }
            }
            return true;
        } catch (_) {
            if (ownedBlank) { try { popup.close(); } catch (_) {} }
            alert('The print window could not be prepared safely. Check this site’s pop-up permission and userscript manager; inherited browser policy may prevent a local preview.');
            return false;
        }
    }

    // Preserve normal single-click behavior. Only consume successful double clicks.
    addGestureListener(document, 'dblclick', event => {
        if (!trustedGesture(event)) return;
        // Do not depend on instanceof Element across a userscript sandbox.
        const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
        if (!target || typeof target.closest !== 'function') return;
        const copyButton = target.closest(COPY_BUTTON);
        const area = target.closest('.address');
        if (!copyButton && !area) return;
        if (openPrintPopup(copyButton || area, Boolean(copyButton))) {
            event.preventDefault();
            event.stopPropagation();
        }
    }, true);

    function visible(element) {
        try { return element.isConnected && element.getClientRects().length > 0 &&
            !element.closest('[hidden], [aria-hidden="true"]') && !['hidden', 'collapse'].includes(getComputedStyle(element).visibility); }
        catch (_) { return false; }
    }

    // Keep the native Copy action, accessible name, placement and events.
    // Augment only its existing, recognized associated tooltip/title.
    const copyHint = /^Copy full address to clipboard\.?$/i;
    const printHint = ' — Double-click to print envelope';
    const tooltipSelector = '[role="tooltip"], .tooltip__overlay';
    const titleEdits = new Map(), tooltipEdits = new Map();
    const normalizedHint = value => String(value ?? '').trim().replace(/\s+/gu, ' ');
    function recognizedHint(value) { return copyHint.test(normalizedHint(value)); }
    function eligibleCopy(copy) {
        if (!visible(copy) || copy.disabled || copy.getAttribute('aria-disabled') === 'true') return false;
        const area = copy.closest('.address');
        const areas = area ? [area] : [...document.querySelectorAll('.address')].filter(node => node.querySelector(FIELDS));
        if (areas.length !== 1) return false;
        const fields = [...areas[0].querySelectorAll(FIELDS)];
        return visible(areas[0]) && fields.length > 0 && fields.every(visible) &&
            ![...areas[0].querySelectorAll('.address')].some(node => node.querySelector(FIELDS));
    }
    function isTooltip(node) {
        return node?.nodeType === 1 && (node.getAttribute('role') === 'tooltip' || node.closest('.tooltip__overlay') === node);
    }
    function associatedHints(copy) {
        const hosts = new Set([copy]), tips = new Set();
        const host = copy.closest('.tooltip__host');
        if (host) hosts.add(host);
        // eBay's local composite tooltip wrapper may contain the overlay.
        // Detached/lazy overlays are found via the actual host's ARIA relation,
        // never by a global search for the phrase elsewhere on the order page.
        const wrapper = copy.closest('.tooltip');
        const localWrapper = wrapper && wrapper.querySelectorAll(COPY_BUTTON).length === 1 ? wrapper : null;
        if (localWrapper) hosts.add(localWrapper);
        for (const node of hosts) {
            const ids = (node.getAttribute('aria-describedby') || '').trim().split(/\s+/u).filter(Boolean);
            for (const id of ids) {
                const described = document.getElementById(id);
                const tip = isTooltip(described) ? described : described?.closest?.(tooltipSelector) || described;
                // An explicit native description relation is authoritative
                // even if a page variant omits the recommended tooltip role.
                if (tip?.nodeType === 1) tips.add(tip);
            }
        }
        // Explicit host references take precedence. A composite wrapper is
        // only a fallback when exactly one distinct local overlay exists.
        if (!tips.size && localWrapper) {
            const overlays = [...localWrapper.querySelectorAll(tooltipSelector)].filter(isTooltip);
            const distinct = overlays.filter(node => !overlays.some(other => other !== node && other.contains(node)));
            if (distinct.length === 1) tips.add(distinct[0]);
        }
        return { hosts, tips };
    }
    function finalTextNode(node) {
        if (node.nodeType === 3) return node.textContent.trim() ? node : null;
        for (const child of [...node.childNodes].reverse()) {
            const text = finalTextNode(child);
            if (text) return text;
        }
        return null;
    }
    function refreshCopyHints() {
        const titles = new Map(), tooltips = new Map();
        function associate(map, node, copy) {
            if (map.has(node) && map.get(node) !== copy) map.set(node, null); // ambiguous: leave native
            else map.set(node, copy);
        }
        for (const copy of document.querySelectorAll(COPY_BUTTON)) {
            if (!eligibleCopy(copy)) continue;
            const { hosts, tips } = associatedHints(copy);
            for (const host of hosts) associate(titles, host, copy);
            for (const tip of tips) associate(tooltips, tip, copy);
        }
        // Restore only changes still exactly ours. If eBay re-rendered a
        // native title or text node, never overwrite its new content.
        for (const [node, record] of titleEdits) {
            const current = node.getAttribute('title');
            if (titles.get(node) === record.copy && current === record.applied) continue;
            if (current === record.applied) node.setAttribute('title', record.original);
            titleEdits.delete(node);
        }
        for (const [node, record] of tooltipEdits) {
            const current = node.textContent;
            if (tooltips.get(record.tip) === record.copy && record.tip.contains(node) && current === record.applied &&
                normalizedHint(record.tip.textContent) === record.expected) continue;
            if (current === record.applied) node.textContent = record.original;
            tooltipEdits.delete(node);
        }
        for (const [node, copy] of titles) {
            if (!copy || titleEdits.has(node)) continue;
            const original = node.getAttribute('title');
            if (!recognizedHint(original)) continue; // never add a title where none exists
            const applied = original + printHint;
            node.setAttribute('title', applied);
            titleEdits.set(node, { copy, original, applied });
        }
        for (const [tip, copy] of tooltips) {
            if (!copy || !visible(tip) || !recognizedHint(tip.textContent)) continue;
            const node = finalTextNode(tip);
            if (!node || tooltipEdits.has(node) || !node.parentElement || !visible(node.parentElement)) continue;
            const original = node.textContent, applied = original + printHint;
            const expected = normalizedHint(tip.textContent) + printHint;
            // Edit the existing literal text node; preserve all native markup,
            // listeners, aria-labels and tooltip show/hide behavior.
            node.textContent = applied;
            tooltipEdits.set(node, { copy, tip, original, applied, expected });
        }
    }
    try {
        refreshCopyHints();
        let pending = false;
        function scheduleHints() {
            if (pending) return;
            pending = true;
            setTimeout(() => {
                pending = false;
                try { refreshCopyHints(); } catch (_) { /* Native tooltip remains usable. */ }
            }, 30);
        }
        // Lazily rendered native tooltips may mount after hover/focus.
        const copyInteraction = event => {
            const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
            if (target?.closest?.(COPY_BUTTON)) scheduleHints();
        };
        addGestureListener(document, 'pointerover', copyInteraction, true);
        addGestureListener(document, 'focusin', copyInteraction, true);
        if (typeof MutationObserver === 'function' && document.body) {
            const relevantSelector = COPY_BUTTON + ', .tooltip, ' + tooltipSelector + ', .address';
            const relevantNode = (node, includeDescendants = false) => {
                const element = node?.nodeType === 1 ? node : node?.parentElement;
                if (!element) return false;
                return !!(titleEdits.has(element) || [...tooltipEdits.values()].some(item => item.copy === element || item.tip === element || item.tip.contains(element)) ||
                    element.closest?.(relevantSelector) || (includeDescendants && element.querySelector?.(relevantSelector)));
            };
            const observer = new MutationObserver(records => {
                if (!records || records.some(record => relevantNode(record.target, record.type === 'attributes') ||
                    [...(record.addedNodes || []), ...(record.removedNodes || [])].some(node => relevantNode(node, true)))) scheduleHints();
            });
            observer.observe(document.body, { childList: true, subtree: true, characterData: true,
                attributes: true, attributeFilter: ['title', 'aria-label', 'aria-describedby', 'role', 'id', 'hidden',
                    'aria-hidden', 'disabled', 'aria-disabled', 'class', 'style'] });
        }
    } catch (_) { /* The original delegated double-click remains available. */ }
})();
