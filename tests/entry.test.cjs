// All order and recipient values below are fabricated test fixtures.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '..', 'ebay-web-assistant.user.js'), 'utf8');
const defaultFields = ['Example McName', 'PO BOX 000', 'Darwin', 'Northern Territory', '0800', 'Australia'];

class EventTarget {
    handlers = new Map();
    addEventListener(type, callback) {
        const handlers = this.handlers.get(type) || [];
        handlers.push(callback);
        this.handlers.set(type, handlers);
    }
    removeEventListener(type, callback) {
        this.handlers.set(type, (this.handlers.get(type) || []).filter(handler => handler !== callback));
    }
    fire(type, event = {}) {
        for (const handler of [...(this.handlers.get(type) || [])]) handler(event);
    }
}
class Element extends EventTarget {
    constructor({ id = '', textContent = '', value = '', hidden = false } = {}) {
        super();
        Object.assign(this, { id, textContent, value, hidden, style: {}, dataset: {}, matches: {}, lists: {}, files: [], pointer: null });
    }
    closest(selector) { return this.matches[selector] || null; }
    querySelectorAll(selector) { return this.lists[selector] || []; }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    removeAttribute(name) { delete this[name]; }
    setPointerCapture(id) { this.pointer = id; }
    hasPointerCapture(id) { return this.pointer === id; }
    releasePointerCapture() { this.pointer = null; }
}
function event(target, options = {}) {
    return { target, prevented: false, stopped: false, preventDefault() { this.prevented = true; },
        stopPropagation() { this.stopped = true; }, ...options };
}
function syntheticEntry({ fields = defaultFields, second = null, phone = '0000 000 000', blocked = false, throwOnOpen = false } = {}) {
    const document = new Element(), first = new Element(), copy = new Element(), unrelated = new Element();
    const selector = '.tooltip__host.clickable', copySelector = 'button[aria-label="Copy address to clipboard."]';
    const createArea = list => {
        const area = new Element();
        area.lists[selector] = list.map(textContent => new Element({ textContent }));
        area.matches['.address'] = area;
        return area;
    };
    Object.assign(first, createArea(fields));
    first.matches['.address'] = first;
    const areas = [first, ...(second ? [createArea(second)] : [])];
    document.lists['.address'] = areas;
    document.lists['.phone.ship-itm ' + selector] = phone ? [new Element({ textContent: phone })] : [];
    copy.matches[copySelector] = copy;
    const calls = { alerts: [], created: [], revoked: [], opened: [], intervals: [], cleared: [] };
    const popup = { closed: false, opener: {} };
    const window = {
        open(url, target, options) {
            calls.opened.push({ url, target, options });
            if (throwOnOpen) throw new Error('synthetic open failure');
            return blocked ? null : popup;
        }
    };
    const sandbox = {
        document, window, Element, Blob, crypto: webcrypto, Object, Set, Array, Number, String,
        alert: text => calls.alerts.push(text),
        URL: {
            createObjectURL(blob) { calls.created.push(blob); return 'blob:synthetic-' + calls.created.length; },
            revokeObjectURL(url) { calls.revoked.push(url); }
        },
        setInterval(fn, wait) { calls.intervals.push({ fn, wait }); return calls.intervals.length; },
        clearInterval(id) { calls.cleared.push(id); }
    };
    // Execute the exact shipped entry point, not an extracted/reimplemented parser.
    vm.runInNewContext(source, sandbox, { filename: 'ebay-web-assistant.user.js' });
    function click(target = copy, type = 'dblclick') {
        const e = event(target); document.fire(type, e); return e;
    }
    return { calls, popup, click, copy, first, areas, unrelated, async html() { return calls.created.at(-1).text(); } };
}

function popupHarness(html, { saved } = {}) {
    const ids = ['page', 'addresses', 'dragHandle', 'status', 'paper', 'paper-width', 'paper-height', 'font-size',
        'rotation', 'width-control', 'height-control', 'paper-rule', 'no-bend', 'local-image', 'local-file',
        'remove-image', 'save-settings', 'reset-position', 'print'];
    const e = Object.fromEntries(ids.map(id => [id, new Element({ id })]));
    Object.assign(e['paper'], { value: 'A4' });
    Object.assign(e['paper-width'], { value: '210' });
    Object.assign(e['paper-height'], { value: '297' });
    Object.assign(e['font-size'], { value: '16' });
    e.page.dataset.initialRotation = html.match(/data-initial-rotation="(\d+)"/)[1];
    e['local-image'].hidden = true;
    const scale = 3.78;
    const mm = input => Number.parseFloat(input || '0');
    Object.defineProperty(e.page, 'offsetWidth', { get() { return mm(e.page.style.width) * scale; } });
    e.page.getBoundingClientRect = () => ({ top: 0, left: 0, width: mm(e.page.style.width) * scale, height: mm(e.page.style.height) * scale,
        right: mm(e.page.style.width) * scale, bottom: mm(e.page.style.height) * scale });
    e.addresses.getBoundingClientRect = () => {
        const left = mm(e.addresses.style.left) * scale, top = mm(e.addresses.style.top) * scale;
        const width = 205, height = 100;
        return { left, top, width, height, right: left + width, bottom: top + height };
    };
    const window = new EventTarget(), document = new EventTarget();
    document.getElementById = id => e[id];
    const calls = { print: 0, confirm: 0, created: [], revoked: [] };
    window.print = () => calls.print++;
    window.confirm = () => { calls.confirm++; return true; };
    let stored = saved ? JSON.stringify(saved) : null;
    const localStorage = {
        getItem() { return stored; },
        setItem(key, value) { assert.equal(key, 'ebay-web-assistant:print-settings:v1'); stored = value; }
    };
    const sandbox = {
        window, document, Element, localStorage,
        getComputedStyle(el) { return { left: mm(el.style.left) * scale + 'px', top: mm(el.style.top) * scale + 'px' }; },
        URL: {
            createObjectURL(file) { calls.created.push(file); return 'blob:local-file'; },
            revokeObjectURL(url) { calls.revoked.push(url); }
        }
    };
    const embedded = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
    vm.runInNewContext(embedded, sandbox, { filename: 'generated-popup.js' });
    return { e, window, document, calls, stored: () => JSON.parse(stored || '{}') };
}

test('exact shipped entry opens original normal mode; no change to single clicks or unrelated events', async () => {
    const entry = syntheticEntry();
    entry.click(entry.copy, 'click');
    assert.equal(entry.calls.opened.length, 0);
    assert.equal(entry.click(entry.unrelated).prevented, false);
    assert.equal(entry.calls.opened.length, 0);
    const click = entry.click();
    assert.equal(click.prevented, true); assert.equal(click.stopped, true);
    assert.equal(entry.calls.opened.length, 1); assert.equal(entry.popup.opener, null);
    const html = await entry.html();
    assert.match(html, /data-initial-rotation="0"/);
    assert.match(html, /To: Example McName/); assert.match(html, /PO BOX 000/); assert.match(html, /Darwin, NT 0800/);
    const { e } = popupHarness(html);
    assert.equal(e.addresses.style.left, '26mm'); assert.equal(e.addresses.style.top, '120mm');
    assert.equal(e.addresses.style.transform, 'none'); assert.equal(e['no-bend'].hidden, true);
});

test('original rotated address mode toggles vertical centering and restores on Escape', async () => {
    const entry = syntheticEntry();
    entry.click(entry.first);
    const { e, document } = popupHarness(await entry.html());
    assert.equal(e.addresses.style.left, '26mm'); assert.equal(e.addresses.style.top, '70mm');
    assert.equal(e.addresses.style.transform, 'rotate(90deg)'); assert.equal(e['no-bend'].hidden, false);
    e.addresses.fire('dblclick', event(new Element()));
    assert.notEqual(e.addresses.style.top, '70mm');
    e.addresses.fire('dblclick', event(new Element()));
    assert.equal(e.addresses.style.top, '70mm');
    e.addresses.fire('dblclick', event(new Element()));
    document.fire('keydown', { key: 'Escape' });
    assert.equal(e.addresses.style.top, '70mm');
});

test('layout anchored to Australian state/postcode: optional company, unit and explicit duplicate locality', async () => {
    const entry = syntheticEntry({ fields: ['Example Recipient', 'Ebay: & Example', 'Unit 4', '8 Sample Road, Exampleville', 'Exampleville', 'New South Wales', '2000', 'Australia'] });
    entry.click(); const html = await entry.html();
    assert.match(html, /Ebay: &amp; Example/); assert.match(html, /Unit 4/);
    assert.match(html, /class="street-line">8 Sample Road<\/div>/);
    assert.doesNotMatch(html, /8 Sample Road, Exampleville/); assert.match(html, /Exampleville, NSW 2000/);
});
test('five fields without country; preserve casing and a legitimate locality suffix; optional phone absent', async () => {
    const entry = syntheticEntry({ fields: ['Example McName', '4 Newtown', 'Town', 'NSW', '2000'], phone: '' });
    entry.click(); const html = await entry.html();
    assert.match(html, /Example McName/); assert.match(html, /4 Newtown/);
    assert.match(html, /class="phone-number" hidden/);
});
test('six fields without country retain company and street lines', async () => {
    const entry = syntheticEntry({ fields: ['Example Recipient', 'Example Co', '8 Sample Road', 'Town', 'NSW', '2000'] });
    entry.click(); const html = await entry.html();
    assert.match(html, /Example Co/); assert.match(html, /8 Sample Road/); assert.match(html, /Town, NSW 2000/);
});
test('rejects foreign, missing or unfamiliar layouts before consuming event', () => {
    for (const fields of [
        ['Example', '1 Sample Road', 'Sample City', 'California', '90210', 'United States'],
        ['Example', '1 Sample Road', 'Sample City', 'NSW', '', 'Australia'],
        ['Example', '1 Sample Road', 'Sample City', 'NSW'],
        ['Example', '', 'Sample City', 'NSW', '2000', 'Australia'],
        ['Example', '1 Sample Road', 'Sample City', 'Unknown', '2000']
    ]) {
        const entry = syntheticEntry({ fields });
        assert.equal(entry.click().prevented, false);
        assert.equal(entry.calls.alerts.length, 1); assert.equal(entry.calls.opened.length, 0);
    }
});
test('multi-address global ambiguity, explicit target allowed without unscoped phone', async () => {
    const entry = syntheticEntry({ second: ['Other Example', '123 Example Road', 'Exampleville', 'VIC', '3000', 'Australia'] });
    assert.equal(entry.click().prevented, false);
    assert.match(entry.calls.alerts[0], /single shipping address/);
    assert.equal(entry.click(entry.areas[1]).prevented, true);
    const html = await entry.html();
    assert.match(html, /To: Other Example/); assert.match(html, /class="phone-number" hidden/);
});
test('refuses repeated state/postcode rows and a populated nested shipping address', () => {
    const repeated = syntheticEntry({ fields: ['Name A', 'Street A', 'Town A', 'NSW', '2000', 'Name B', 'Street B', 'Town B', 'VIC', '3000'] });
    assert.equal(repeated.click().prevented, false);
    assert.match(repeated.calls.alerts[0], /Multiple or ambiguous/);
    assert.equal(repeated.calls.opened.length, 0);
    const nested = syntheticEntry({ second: ['Name B', 'Street B', 'Town B', 'VIC', '3000', 'Australia'] });
    nested.first.lists['.address'] = [nested.areas[1]];
    assert.equal(nested.click(nested.first).prevented, false);
    assert.match(nested.calls.alerts[0], /Nested shipping address/);
    assert.equal(nested.calls.opened.length, 0);
});
test('HTML and script injection are escaped; restrictive CSP and no remote asset calls', async () => {
    const entry = syntheticEntry({ fields: ['<img src=x onerror=alert(1)> & Test', '<script>alert(1)</script>', 'Town', 'NSW', '2000', 'Australia'] });
    entry.click(); const html = await entry.html();
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; &amp; Test/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<img src=x|<script>alert\(1\)/);
    assert.match(html, /connect-src 'none'/);
    assert.match(html, /img-src blob: data:/);
    assert.doesNotMatch(source, /googleusercontent|@require|@downloadURL|@updateURL|\bfetch\s*\(|XMLHttpRequest|sendBeacon\s*\(/i);
    assert.doesNotMatch(html, /<img[^>]+src=["']https?:/i);
    assert.match(html, /<img id="local-image"[^>]*hidden>/);
});
test('blocked or throwing window.open returns safe failure, revokes URL, leaves native handler', () => {
    for (const options of [{ blocked: true }, { throwOnOpen: true }]) {
        const entry = syntheticEntry(options);
        assert.equal(entry.click().prevented, false); assert.match(entry.calls.alerts[0], /blocked/);
        assert.deepEqual(entry.calls.revoked, ['blob:synthetic-1']);
    }
});
test('successful popup Blob URL revoked after closure', () => {
    const entry = syntheticEntry(); entry.click();
    assert.equal(entry.calls.intervals[0].wait, 2000); assert.equal(entry.calls.revoked.length, 0);
    entry.popup.closed = true; entry.calls.intervals[0].fn();
    assert.deepEqual(entry.calls.revoked, ['blob:synthetic-1']); assert.deepEqual(entry.calls.cleared, [1]);
});
test('paper presets, custom range validation, save and reload generic settings', async () => {
    const entry = syntheticEntry(); entry.click();
    const html = await entry.html();
    const { e, stored, calls } = popupHarness(html);
    for (const [paper, width, height] of [['DL', 220, 110], ['C6', 162, 114], ['C5', 229, 162], ['US10', 241.3, 104.8]]) {
        e.paper.value = paper; e.paper.fire('change');
        assert.equal(e.page.style.width, width + 'mm'); assert.equal(e.page.style.height, height + 'mm');
        assert.equal(e['paper-rule'].textContent, '@page { size: ' + width + 'mm ' + height + 'mm; margin: 0; }');
    }
    e.paper.value = 'custom'; e.paper.fire('change');
    e['paper-width'].value = '240'; e['paper-height'].value = '110'; e['font-size'].value = '12';
    e['save-settings'].fire('click');
    assert.deepEqual(stored(), { paper: 'custom', width: 240, height: 110, font: 12 });
    const next = popupHarness(html, { saved: stored() });
    assert.equal(next.e.page.style.width, '240mm'); assert.equal(next.e['font-size'].value, 12);
    e['paper-width'].value = '50'; e.print.fire('click');
    assert.equal(calls.print, 0); assert.match(e.status.textContent, /75–420 mm/);
    e['paper-width'].value = '240'; e.print.fire('click'); assert.equal(calls.print, 1);
});
test('normal centering, right-click hide optional, drag arithmetic, pointer mismatch, and blur cleanup', async () => {
    const entry = syntheticEntry(); entry.click();
    const { e, document, window } = popupHarness(await entry.html());
    e.addresses.fire('dblclick', event(new Element())); assert.notEqual(e.addresses.style.left, '26mm');
    e.addresses.fire('dblclick', event(new Element())); assert.equal(e.addresses.style.left, '26mm');
    const note = new Element(); note.matches['.phone-number, .hideable, .forsign'] = note;
    const rightClick = event(note); e.addresses.fire('contextmenu', rightClick);
    assert.equal(note.hidden, true); assert.equal(rightClick.prevented, true);
    e.dragHandle.fire('pointerdown', event(e.dragHandle, { button: 0, pointerId: 4, clientX: 100, clientY: 120 }));
    window.fire('pointermove', { pointerId: 99, clientX: 150, clientY: 150 });
    assert.equal(e.addresses.style.left, '26mm');
    window.fire('pointermove', { pointerId: 4, clientX: 140, clientY: 100 });
    assert.ok(Number.parseFloat(e.addresses.style.left) > 36); assert.ok(Number.parseFloat(e.addresses.style.top) < 116);
    window.fire('blur', {}); assert.equal(e.dragHandle.hasPointerCapture(4), false);
    document.fire('keydown', { key: 'Escape' });
    assert.equal(e.addresses.style.left, '26mm'); assert.equal(e.addresses.style.top, '120mm');
    e.dragHandle.fire('pointerdown', event(e.dragHandle, { button: 0, pointerId: 5, clientX: 100, clientY: 120 }));
    window.fire('pointermove', { pointerId: 5, clientX: 140, clientY: 100 });
    assert.ok(Number.parseFloat(e.addresses.style.left) > 36);
});
test('local image requires opt-in and valid MIME/size; no address or image persists', async () => {
    const entry = syntheticEntry(); entry.click();
    const { e, calls, stored } = popupHarness(await entry.html());
    assert.equal(e['local-image'].hidden, true); assert.equal(calls.created.length, 0);
    e['local-file'].files = [{ type: 'image/svg+xml', size: 100 }];
    e['local-file'].fire('change'); assert.match(e.status.textContent, /Choose a PNG/);
    assert.equal(calls.created.length, 0);
    e['local-file'].files = [{ type: 'image/png', size: 100 }];
    e['local-file'].fire('change'); assert.equal(calls.created.length, 1); assert.equal(e['local-image'].src, 'blob:local-file');
    e['local-image'].naturalWidth = 100; e['local-image'].naturalHeight = 50; e['local-image'].onload();
    assert.equal(e['local-image'].hidden, false); assert.equal(e['remove-image'].hidden, false);
    e['save-settings'].fire('click'); assert.deepEqual(Object.keys(stored()).sort(), ['font', 'height', 'paper', 'width']);
    e['remove-image'].fire('click'); assert.equal(e['local-image'].src, undefined);
    assert.deepEqual(calls.revoked, ['blob:local-file']);
});
